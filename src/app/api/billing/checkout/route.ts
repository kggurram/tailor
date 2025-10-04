import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

function need(name: string, v?: string | null): string {
  const s = (v ?? "").trim();
  if (!s) throw new Error(`Missing env: ${name}`);
  return s;
}
function baseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const priceId = need("STRIPE_PRICE_ID", process.env.STRIPE_PRICE_ID);

    // Look up existing customer if any
    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);
    const doc = await adminDb.collection("users").doc(user.uid).get();
    const stripeCustomerId = doc.get("stripeCustomerId");

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      // If the user already has a customer, reuse it; else let Checkout create it.
      ...(typeof stripeCustomerId === "string" && stripeCustomerId.length > 0
        ? { customer: stripeCustomerId }
        : { customer_creation: "always" as const }),
      client_reference_id: user.uid,
      customer_email: user.email, // harmless if customer exists
      metadata: { uid: user.uid },
      success_url: `${baseUrl()}/pricing?checkout=success`,
      cancel_url: `${baseUrl()}/pricing?checkout=cancel`,
    });

    return NextResponse.json({ url: session.url });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Checkout failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
