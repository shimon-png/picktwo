import { describe, expect, it } from "vitest";
import { generateKeyPairSync, verify } from "node:crypto";
import { appSiteAssociation, isApnsToken, isAppUserAgent } from "@/lib/native";
import { apnsJwt, apnsOutcome, apnsPayload } from "@/server/services/apns";
import { parseDevice } from "@/server/services/passive-rules";

const APP_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CrowdPickApp/1";
const SAFARI_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

describe("iPhone app detection", () => {
  it("spots the app's user-agent only", () => {
    expect(isAppUserAgent(APP_UA)).toBe(true);
    expect(isAppUserAgent(SAFARI_UA)).toBe(false);
    expect(isAppUserAgent(null)).toBe(false);
  });
  it("tags app visits as an in-app source", () => {
    expect(parseDevice(APP_UA)).toMatchObject({ platform: "ios", inApp: "crowdpick_app" });
    expect(parseDevice(SAFARI_UA).inApp).toBeNull();
  });
});

describe("APNs tokens", () => {
  it("accepts hex device tokens and nothing else", () => {
    expect(isApnsToken("a".repeat(64))).toBe(true);
    expect(isApnsToken("AB12".repeat(40))).toBe(true);
    expect(isApnsToken("a".repeat(63))).toBe(false);
    expect(isApnsToken("g".repeat(64))).toBe(false);
    expect(isApnsToken("a".repeat(201))).toBe(false);
    expect(isApnsToken(42)).toBe(false);
  });
  it("builds the payload with the url for taps", () => {
    expect(apnsPayload({ title: "Results are in", body: "62% picked A", url: "/ask/x", tag: "pickbot" })).toEqual({
      aps: { alert: { title: "Results are in", body: "62% picked A" }, sound: "default", "thread-id": "pickbot" },
      url: "/ask/x",
    });
  });
  it("decides what to do with Apple's answer", () => {
    expect(apnsOutcome({ status: 200 }, "production")).toBe("sent");
    expect(apnsOutcome({ status: 410, reason: "Unregistered" }, "production")).toBe("remove");
    expect(apnsOutcome({ status: 400, reason: "BadDeviceToken" }, "production")).toBe("retry_sandbox");
    expect(apnsOutcome({ status: 400, reason: "BadDeviceToken" }, "sandbox")).toBe("remove");
    expect(apnsOutcome({ status: 403, reason: "InvalidProviderToken" }, "production")).toBe("error");
    expect(apnsOutcome({ status: 0, reason: "timeout" }, "production")).toBe("error");
  });
  it("signs a valid ES256 provider token (escaped newlines ok)", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pem = (privateKey.export({ type: "pkcs8", format: "pem" }) as string).replace(/\n/g, "\\n");
    const jwt = apnsJwt(pem, "KEY123", "TEAM456", 1_800_000_000);
    const [h, b, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY123" });
    expect(JSON.parse(Buffer.from(b, "base64url").toString())).toEqual({ iss: "TEAM456", iat: 1_800_000_000 });
    expect(verify("sha256", Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true);
  });
});

describe("universal links", () => {
  it("links battles and Pickbot to the app, keeps admin/api/go on the web", () => {
    const f = appSiteAssociation("ABCDE12345", "ai.crowdpick.app");
    const d = f.applinks.details[0];
    expect(d.appIDs).toEqual(["ABCDE12345.ai.crowdpick.app"]);
    const excluded = d.components.filter((c) => "exclude" in c).map((c) => c["/"]);
    expect(excluded).toEqual(["/api/*", "/admin*", "/go/*"]);
    expect(d.components.some((c) => c["/"] === "/b/*")).toBe(true);
  });
});
