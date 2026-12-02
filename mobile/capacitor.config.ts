import type { CapacitorConfig } from "@capacitor/cli";

// The iPhone app loads the live site; native plugins (push, haptics, share)
// are reached from the web code through window.Capacitor (src/lib/native.ts).
const config: CapacitorConfig = {
  appId: "ai.crowdpick.app",
  appName: "Crowd Pick",
  webDir: "www",
  server: {
    url: process.env.CAP_SERVER_URL || "https://crowdpick.ai",
    // Shown when the phone is offline or the site can't load.
    errorPath: "offline.html",
    allowNavigation: ["crowdpick.ai", "*.crowdpick.ai"],
  },
  // The site checks for this to hide Google sign-in and web push in the app.
  appendUserAgent: "CrowdPickApp/1",
  backgroundColor: "#F1EEFF",
  ios: {
    contentInset: "never",
    scheme: "Crowd Pick",
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      launchAutoHide: true,
      backgroundColor: "#F1EEFF",
      showSpinner: false,
    },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
