import "server-only";
import { getApps, initializeApp, cert, App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT is missing. Add it to .env.local and Vercel env vars."
  );
}

// Accept raw JSON string from env
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

const adminApp: App = getApps().length
  ? (getApps()[0] as App)
  : initializeApp({ credential: cert(serviceAccount) });

export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);
