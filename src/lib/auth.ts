import { headers } from "next/headers";
import { adminAuth } from "./firebase/admin";

export type AuthedUser = {
  uid: string;
  email?: string;
};

function bearerTokenFromAuthHeader(h?: string | null): string | null {
  if (!h) return null;
  const [scheme, token] = h.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

/**
 * Server-side auth guard. Verifies a Firebase ID token and
 * now REQUIRES email_verified === true to return a user.
 */
export async function requireUser(req?: Request): Promise<AuthedUser | null> {
  try {
    const authHeader =
      req?.headers?.get("authorization") ??
      (await headers()).get("authorization");
    const token = bearerTokenFromAuthHeader(authHeader);
    if (!token) return null;

    const decoded = await adminAuth.verifyIdToken(token, true);

    // Enforce email verification across the backend
    if (decoded.email && decoded.email_verified !== true) {
      return null;
    }

    return { uid: decoded.uid, email: decoded.email ?? undefined };
  } catch {
    return null;
  }
}
