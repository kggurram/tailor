import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const user = await requireUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);
  const snap = await adminDb.collection("users").doc(user.uid).get();

  const isPro = !!snap.get("isPro");
  const stripeCustomerIdRaw = snap.get("stripeCustomerId");
  const hasCustomer =
    typeof stripeCustomerIdRaw === "string" && stripeCustomerIdRaw.length > 0;

  return NextResponse.json({ isPro, hasCustomer });
}
