import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

function baseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export async function POST(req: NextRequest) {
  const user = await requireUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);
  const doc = await adminDb.collection("users").doc(user.uid).get();
  const stripeCustomerId = doc.get("stripeCustomerId");

  if (!stripeCustomerId || typeof stripeCustomerId !== "string") {
    // No Stripe customer → nothing to manage
    return NextResponse.json({ error: "NO_CUSTOMER" }, { status: 400 });
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: `${baseUrl()}/pricing`,
  });

  return NextResponse.json({ url: session.url });
}
