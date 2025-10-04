import "server-only";
import { headers as nextHeaders } from "next/headers";
import { adminAuth } from "@/lib/firebase/admin";

export type AuthedUser = {
  uid: string;
  email?: string;
};

export async function requireUser(req?: Request): Promise<AuthedUser | null> {
  // Read Authorization: Bearer <ID_TOKEN>
  let authz: string | null = null;

  if (req) {
    authz =
      req.headers.get("authorization") ?? req.headers.get("Authorization");
  } else {
    const h = await nextHeaders(); // Next 15: async, returns ReadonlyHeaders
    authz = h.get("authorization") ?? h.get("Authorization");
  }

  if (!authz || !authz.toLowerCase().startsWith("bearer ")) return null;
  const token = authz.slice(7).trim();
  if (!token) return null;

  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    return {
      uid: decoded.uid,
      email: decoded.email ?? undefined,
    };
  } catch {
    return null;
  }
}
