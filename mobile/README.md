# Crowd Pick iPhone app

A Capacitor 9 shell that opens https://crowdpick.ai in a native app (bundle id `ai.crowdpick.app`), plus native
extras the website reaches through `window.Capacitor` (`src/lib/native.ts`, `src/components/app/NativeBridge.tsx`):
push notifications (APNs), haptics on a pick, the iPhone share sheet, universal links / `crowdpick://` links, an
offline screen, splash and the bright A/B eyes icon (`resources/`). The app adds `CrowdPickApp/1` to the user-agent;
the site uses it to hide Google sign-in (Google blocks it in app web views; Apple would require Sign in with Apple).

## Build (needs a Mac with Xcode 26+)

```bash
cd mobile
npm install            # Capacitor CLI 9 needs Node 24+
npx cap sync ios       # copies www/ + config, resolves Swift packages (no CocoaPods)
npx cap open ios       # opens Xcode: pick your team under Signing & Capabilities, then Product → Archive
```

Archive → Distribute App → App Store Connect uploads to TestFlight. Bump `CURRENT_PROJECT_VERSION` per upload.
`CAP_SERVER_URL=https://<preview>.vercel.app npx cap sync ios` points a test build at a preview deployment.

## Server settings (Vercel env)

- `APPLE_TEAM_ID`: 10-character Team ID (developer.apple.com → Membership). Turns on
  `/.well-known/apple-app-site-association` (universal links) and is used for APNs.
- `APNS_KEY` (the .p8 file's text), `APNS_KEY_ID`: an APNs auth key (Certificates, Identifiers & Profiles → Keys).
  Native tokens are saved in `push_subscription` as `apns:<token>`; `sendPush()` sends to them through
  `services/apns.ts`, retrying the sandbox for Xcode debug builds.
- `APNS_TOPIC` (optional): defaults to `ai.crowdpick.app`.

## Icons

`resources/icon.png` (1024, bright, used) and `resources/icon-night.png` (the old dark one) are rendered from the SVGs
next to them. Replace `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` to change the icon.
