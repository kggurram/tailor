// src/app/api/stripe/webhook/route.ts
import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";

export const runtime = "nodejs"; // ❗ not "edge"
export const dynamic = "force-dynamic"; // good practice for webhooks

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  if (!sig)
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!whSecret)
    return NextResponse.json(
      { error: "Missing STRIPE_WEBHOOK_SECRET" },
      { status: 500 }
    );

  // ❗ RAW BODY — do NOT use req.json()
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, whSecret);
  } catch (err) {
    // Helpful, safe logging (first chars only)
    console.error("Stripe webhook invalid signature.", {
      hasSig: Boolean(sig),
      whPrefix: whSecret.slice(0, 7) + "...",
    });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    async function setProByUid(uid: string, customerId: string) {
      await adminDb.collection("users").doc(uid).set(
        {
          isPro: true,
          stripeCustomerId: customerId,
          stripeUpdatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
    async function setProByCustomer(customerId: string, isPro: boolean) {
      const q = await adminDb
        .collection("users")
        .where("stripeCustomerId", "==", customerId)
        .limit(1)
        .get();
      if (!q.empty)
        await q.docs[0].ref.set(
          { isPro, stripeUpdatedAt: new Date().toISOString() },
          { merge: true }
        );
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const customerId = (s.customer as string) ?? "";
        const uid =
          (s.client_reference_id as string | null) ||
          (s.metadata?.uid as string | undefined) ||
          null;
        if (customerId && uid) await setProByUid(uid, customerId);
        break;
      }
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const active = sub.status === "active" || sub.status === "trialing";
        const customerId = (sub.customer as string) ?? "";
        if (customerId) await setProByCustomer(customerId, active);
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = (sub.customer as string) ?? "";
        if (customerId) await setProByCustomer(customerId, false);
        break;
      }
      default:
        // ignore others
        break;
    }

    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("Webhook handler error:", e);
    return NextResponse.json(
      { error: "Webhook handler error" },
      { status: 500 }
    );
  }
}

// (Optional: so visiting in a browser returns 200)
export async function GET() {
  return NextResponse.json({ ok: true });
}
