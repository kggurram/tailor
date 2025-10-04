// src/lib/firebase/client.ts (excerpt)
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY!,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID!,
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// ❗ Only enable the emulator if you *really* want it in local dev
// and only when NEXT_PUBLIC_USE_AUTH_EMULATOR=1
if (
  typeof window !== "undefined" &&
  (location.hostname === "localhost" || location.hostname === "127.0.0.1") &&
  process.env.NEXT_PUBLIC_USE_AUTH_EMULATOR === "1"
) {
  // Lazy import to avoid bundling if not needed
  import("firebase/auth").then(({ connectAuthEmulator }) => {
    connectAuthEmulator(auth, "http://127.0.0.1:9099");
  });
}
