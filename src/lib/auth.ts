// src/lib/auth.ts
import { NextRequest } from "next/server";

// Only import firebase-admin AFTER we know we have a token.
// This prevents crashing the route during module load for signed-out users.
export async function requireUser(req: NextRequest) {
  const authz = req.headers.get("authorization");
  if (!authz?.startsWith("Bearer ")) return null;

  const token = authz.slice("Bearer ".length);

  try {
    // Lazy import admin only when we actually need to verify
    const { adminAuth } = await import("@/lib/firebase/admin");
    const decoded = await adminAuth.verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email ?? null } as const;
  } catch {
    return null;
  }
}
