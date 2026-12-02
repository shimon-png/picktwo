/**
 * Native push for the iPhone app (Apple Push Notification service, token auth). Needs APNS_KEY (the .p8 file's
 * text; "\n" escapes are fine), APNS_KEY_ID and APPLE_TEAM_ID (+ APNS_TOPIC, default the bundle id ai.crowdpick.app).
 * Without them it's off. Tokens live in `push_subscription` with endpoint `apns:<token>` and `auth` = the APNs
 * environment that accepted them ("production" for TestFlight/App Store, "sandbox" for Xcode debug builds).
 */
import { connect } from "node:http2";
import { createPrivateKey, sign } from "node:crypto";

export const APNS_PREFIX = "apns:";
export type ApnsEnv = "production" | "sandbox";
export type PushMsg = { title: string; body: string; url: string; tag?: string };

export const apnsConfigured = () => !!(process.env.APNS_KEY && process.env.APNS_KEY_ID && process.env.APPLE_TEAM_ID);

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** ES256 provider token. Apple wants it reused for 20–60 minutes, so it's cached for 40. */
export function apnsJwt(keyPem: string, keyId: string, teamId: string, nowSec: number): string {
  const head = b64url(JSON.stringify({ alg: "ES256", kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: nowSec }));
  const key = createPrivateKey(keyPem.replace(/\\n/g, "\n"));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64url(sig)}`;
}

/** Pure: the APNs JSON body. `url` rides along so a tap opens the right screen in the app. */
export function apnsPayload(msg: PushMsg) {
  return { aps: { alert: { title: msg.title, body: msg.body }, sound: "default", "thread-id": msg.tag ?? "crowdpick" }, url: msg.url };
}

let cached: { token: string; at: number } | null = null;
function providerToken() {
  const now = Math.floor(Date.now() / 1000);
  if (!cached || now - cached.at > 40 * 60) cached = { token: apnsJwt(process.env.APNS_KEY!, process.env.APNS_KEY_ID!, process.env.APPLE_TEAM_ID!, now), at: now };
  return cached.token;
}

const HOST: Record<ApnsEnv, string> = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" };

/** One push. Resolves { status, reason } (200 = delivered to Apple). Never throws. */
export function sendApns(deviceToken: string, msg: PushMsg, env: ApnsEnv): Promise<{ status: number; reason?: string }> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: { status: number; reason?: string }) => {
      if (done) return;
      done = true;
      try {
        client.close();
      } catch {}
      resolve(r);
    };
    const client = connect(HOST[env]);
    client.on("error", (e) => finish({ status: 0, reason: e.message }));
    client.setTimeout(10_000, () => finish({ status: 0, reason: "timeout" }));
    try {
      const req = client.request({
        ":method": "POST",
        ":path": `/3/device/${deviceToken}`,
        authorization: `bearer ${providerToken()}`,
        "apns-topic": process.env.APNS_TOPIC || "ai.crowdpick.app",
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400),
        ...(msg.tag ? { "apns-collapse-id": msg.tag.slice(0, 64) } : {}),
        "content-type": "application/json",
      });
      let status = 0;
      let data = "";
      req.on("response", (h) => (status = Number(h[":status"]) || 0));
      req.setEncoding("utf8");
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        let reason: string | undefined;
        try {
          reason = data ? (JSON.parse(data) as { reason?: string }).reason : undefined;
        } catch {}
        finish({ status, reason });
      });
      req.on("error", (e) => finish({ status: 0, reason: e.message }));
      req.end(JSON.stringify(apnsPayload(msg)));
    } catch (e) {
      finish({ status: 0, reason: (e as Error).message });
    }
  });
}

/** Pure: what to do after Apple answers. Gone tokens are removed; a sandbox token sent to production is retried there. */
export function apnsOutcome(r: { status: number; reason?: string }, env: ApnsEnv): "sent" | "remove" | "retry_sandbox" | "error" {
  if (r.status === 200) return "sent";
  if (r.status === 410 || r.reason === "Unregistered") return "remove";
  if (r.reason === "BadDeviceToken") return env === "production" ? "retry_sandbox" : "remove";
  return "error";
}
