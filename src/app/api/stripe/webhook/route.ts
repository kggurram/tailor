import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import type Stripe from "stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic"; // no caching; required for raw body

function need(name: string, v?: string | null): string {
  const s = (v ?? "").trim();
  if (!s) throw new Error(`Missing env: ${name}`);
  return s;
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  if (!sig)
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const webhookSecret = need(
    "STRIPE_WEBHOOK_SECRET",
    process.env.STRIPE_WEBHOOK_SECRET
  );

  let event: Stripe.Event;
  try {
    // Raw body is required for signature verification
    const raw = await req.text();
    event = stripe.webhooks.constructEvent(raw, sig, webhookSecret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid signature";
    console.error("Webhook signature verification failed:", msg);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const uid = (session.client_reference_id as string) || null;
        const customerId = (session.customer as string) || null;
        if (uid && customerId) {
          await adminDb.collection("users").doc(uid).set(
            {
              isPro: true,
              stripeCustomerId: customerId,
              stripeUpdatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = sub.customer as string;
        const status = sub.status; // active, trialing, past_due, canceled, etc.

        const users = await adminDb
          .collection("users")
          .where("stripeCustomerId", "==", customerId)
          .limit(1)
          .get();

        const doc = users.docs[0];
        if (doc) {
          await doc.ref.set(
            {
              isPro: status === "active" || status === "trialing",
              stripeUpdatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = sub.customer as string;

        const users = await adminDb
          .collection("users")
          .where("stripeCustomerId", "==", customerId)
          .limit(1)
          .get();

        const doc = users.docs[0];
        if (doc) {
          await doc.ref.set(
            { isPro: false, stripeUpdatedAt: new Date().toISOString() },
            { merge: true }
          );
        }
        break;
      }

      default:
        // not handling other events
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Webhook handler error", err);
    return NextResponse.json({ error: "Webhook error" }, { status: 500 });
  }
}
