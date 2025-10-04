import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Read a field tolerating both snake_case and camelCase on Stripe types (no `any`). */
function readField<T = unknown>(
  obj: unknown,
  snake: string,
  camel: string
): T | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const rec = obj as Record<string, unknown>;
  return (rec[snake] as T) ?? (rec[camel] as T);
}

function toIsoFromSeconds(val: unknown): string | null {
  if (typeof val === "number") {
    const ms = val > 10_000_000_000 ? val : val * 1000; // accept sec or ms
    return new Date(ms).toISOString();
  }
  if (typeof val === "string") {
    const t = Date.parse(val);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  return null;
}

/** Always return a full subscription object from Stripe. */
async function ensureSubscription(obj: unknown): Promise<Stripe.Subscription> {
  const maybeId = readField<string>(obj, "id", "id");
  const maybeObject = readField<string>(obj, "object", "object");
  const hasPeriodEnd = readField<number | string>(
    obj,
    "current_period_end",
    "currentPeriodEnd"
  );
  if (maybeObject === "subscription" && hasPeriodEnd !== undefined) {
    return obj as Stripe.Subscription;
  }
  if (!maybeId) throw new Error("Missing subscription id in webhook payload");
  return await stripe.subscriptions.retrieve(maybeId);
}

/** Compute access & scheduling flags, handling flexible billing fallbacks. */
function computeAccess(sub: Stripe.Subscription) {
  const status = sub.status; // 'active' | 'trialing' | 'past_due' | 'canceled' | ...
  const cancelAtPeriodEnd = Boolean(
    readField<boolean>(sub, "cancel_at_period_end", "cancelAtPeriodEnd")
  );

  // Preferred: subscription.current_period_end; Fallbacks: first item period end; then cancel_at
  const subPeriodEndRaw = readField<number | string>(
    sub,
    "current_period_end",
    "currentPeriodEnd"
  );

  let itemPeriodEndRaw: number | string | undefined;
  const itemsList: Stripe.ApiList<Stripe.SubscriptionItem> | undefined =
    sub.items;
  if (itemsList && Array.isArray(itemsList.data) && itemsList.data.length > 0) {
    const firstItemUnknown: unknown = itemsList.data[0];
    itemPeriodEndRaw = readField<number | string>(
      firstItemUnknown,
      "current_period_end",
      "currentPeriodEnd"
    );
  }

  const cancelAtRaw = readField<number | string>(sub, "cancel_at", "cancelAt");
  const canceledAtRaw = readField<number | string>(
    sub,
    "canceled_at",
    "canceledAt"
  );

  const currentPeriodEndIso = toIsoFromSeconds(
    subPeriodEndRaw ?? itemPeriodEndRaw ?? null
  );
  const cancelAtIso = toIsoFromSeconds(cancelAtRaw ?? null);
  const canceledAtIso = toIsoFromSeconds(canceledAtRaw ?? null);

  const nowMs = Date.now();
  const accessUntilMs = Math.max(
    currentPeriodEndIso ? Date.parse(currentPeriodEndIso) : 0,
    cancelAtIso ? Date.parse(cancelAtIso) : 0
  );

  const baseAccess = status === "active" || status === "trialing";
  const hasAccess = baseAccess || accessUntilMs > nowMs;

  // Treat “scheduled cancel” as true if either (a) cancel_at_period_end with a period end, or (b) cancel_at is in the future
  const scheduledCancel =
    (cancelAtPeriodEnd && Boolean(currentPeriodEndIso)) ||
    (Boolean(cancelAtIso) && Date.parse(cancelAtIso as string) > nowMs);

  const subscriptionId = String(readField<string>(sub, "id", "id") ?? "");

  return {
    hasAccess,
    status,
    cancelAtPeriodEnd,
    scheduledCancel,
    currentPeriodEndIso,
    cancelAtIso,
    canceledAtIso,
    subscriptionId,
  };
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig)
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  if (!whSecret)
    return NextResponse.json(
      { error: "Missing STRIPE_WEBHOOK_SECRET" },
      { status: 500 }
    );

  // RAW body for signature verification
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, whSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    async function setFieldsByUid(
      uid: string,
      fields: Record<string, unknown>
    ) {
      await adminDb.collection("users").doc(uid).set(fields, { merge: true });
    }
    async function setFieldsByCustomer(
      customerId: string,
      fields: Record<string, unknown>
    ) {
      const q = await adminDb
        .collection("users")
        .where("stripeCustomerId", "==", customerId)
        .limit(1)
        .get();
      if (!q.empty) {
        await q.docs[0].ref.set(fields, { merge: true });
      }
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const customerId = (s.customer as string) ?? "";
        const uid =
          (s.client_reference_id as string | null) ||
          (s.metadata?.uid as string | undefined) ||
          null;
        if (customerId && uid) {
          await setFieldsByUid(uid, {
            isPro: true, // refined by next subscription.updated
            stripeCustomerId: customerId,
            stripeUpdatedAt: new Date().toISOString(),
            subscriptionStatus: "active",
            cancelAtPeriodEnd: false,
            scheduledCancel: false,
            currentPeriodEnd: null,
            cancelAt: null,
            canceledAt: null,
          });
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = await ensureSubscription(event.data.object);
        const customerId = (sub.customer as string) ?? "";
        if (customerId) {
          const c = computeAccess(sub);
          await setFieldsByCustomer(customerId, {
            isPro: c.hasAccess,
            subscriptionStatus: c.status,
            cancelAtPeriodEnd: c.cancelAtPeriodEnd,
            scheduledCancel: c.scheduledCancel,
            currentPeriodEnd: c.currentPeriodEndIso,
            cancelAt: c.cancelAtIso,
            canceledAt: c.canceledAtIso,
            stripeSubscriptionId: c.subscriptionId,
            stripeUpdatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = await ensureSubscription(event.data.object);
        const customerId = (sub.customer as string) ?? "";
        if (customerId) {
          const c = computeAccess(sub);
          await setFieldsByCustomer(customerId, {
            isPro: false,
            subscriptionStatus: "canceled",
            cancelAtPeriodEnd: false,
            scheduledCancel: false,
            currentPeriodEnd: c.currentPeriodEndIso,
            cancelAt: c.cancelAtIso,
            canceledAt: c.canceledAtIso ?? new Date().toISOString(),
            stripeUpdatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      default:
        // ignore others
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return NextResponse.json(
      { error: "Webhook handler error" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, route: "/api/stripe/webhook" });
}
