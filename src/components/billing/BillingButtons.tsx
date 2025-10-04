"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";

type Me = {
  isPro: boolean;
  hasCustomer: boolean;
  subscriptionStatus: string | null;
  cancelAtPeriodEnd: boolean;
  scheduledCancel: boolean; // derived server-side (true if a future cancel is scheduled)
  currentPeriodEnd: string | null; // ISO
  cancelAt: string | null; // ISO
};

type State =
  | { status: "loading" }
  | { status: "signedOut" }
  | ({ status: "loaded" } & Me);

function getMsg(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unexpected error";
}

export default function BillingButtons() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setState({ status: "signedOut" });
        return;
      }
      try {
        const idToken = await user.getIdToken(true);
        const res = await fetch("/api/me", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json()) as Partial<Me> & { error?: string };
        if (!res.ok) throw new Error(data?.error || "Failed to load plan");

        setState({
          status: "loaded",
          isPro: Boolean(data.isPro),
          hasCustomer: Boolean(data.hasCustomer),
          subscriptionStatus: data.subscriptionStatus ?? null,
          cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
          scheduledCancel: Boolean(data.scheduledCancel),
          currentPeriodEnd: data.currentPeriodEnd ?? null,
          cancelAt: data.cancelAt ?? null,
        });
      } catch {
        // Safe default if API fails
        setState({
          status: "loaded",
          isPro: false,
          hasCustomer: false,
          subscriptionStatus: null,
          cancelAtPeriodEnd: false,
          scheduledCancel: false,
          currentPeriodEnd: null,
          cancelAt: null,
        });
      }
    });
    return () => unsub();
  }, []);

  const accessUntilIso = useMemo(() => {
    if (state.status !== "loaded") return null;
    // Use currentPeriodEnd if present, else cancelAt (covers flexible billing)
    return state.currentPeriodEnd || state.cancelAt || null;
  }, [state]);

  const accessUntil = useMemo(() => {
    if (!accessUntilIso) return null;
    const d = new Date(accessUntilIso);
    return d.toLocaleString("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }, [accessUntilIso]);

  async function upgrade() {
    setBusy(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in.");
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data?.url)
        throw new Error(data?.error || "Checkout failed");
      window.location.assign(data.url);
    } catch (e) {
      alert(getMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function openPortal() {
    setBusy(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in.");
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
      });
      // Parse robustly (some errors may not be JSON)
      let json: { url?: string; error?: string } | null = null;
      let text = "";
      try {
        json = await res.json();
      } catch {
        text = await res.text().catch(() => "");
      }

      if (res.status === 400 && json?.error === "NO_CUSTOMER") {
        // No Stripe customer yet (e.g., Pro manually toggled). Create one via Checkout.
        await upgrade();
        return;
      }

      if (!res.ok || !json?.url) {
        const msg = json?.error || text || `Portal failed (${res.status})`;
        throw new Error(msg);
      }

      window.location.assign(json.url);
    } catch (e) {
      alert(getMsg(e));
    } finally {
      setBusy(false);
    }
  }

  // Loading skeleton
  if (state.status === "loading") {
    return (
      <div
        className="h-7 w-28 animate-pulse rounded bg-gray-700/50"
        aria-hidden
      />
    );
  }

  // Signed out
  if (state.status === "signedOut") {
    return (
      // <Link
      //   href="/signin"
      //   className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
      // >
      //   Sign in to upgrade
      // </Link>
      <></>
    );
  }

  // Loaded
  const { isPro, hasCustomer, scheduledCancel, cancelAtPeriodEnd } =
    state.status === "loaded"
      ? state
      : {
          isPro: false,
          hasCustomer: false,
          scheduledCancel: false,
          cancelAtPeriodEnd: false,
        };

  // Free (or Pro without a real Stripe customer) → take to Checkout
  if (!isPro || !hasCustomer) {
    return (
      <button
        onClick={upgrade}
        disabled={busy}
        className="rounded-lg bg-emerald-600 px-3 py-1 text-sm text-white hover:bg-emerald-500 disabled:opacity-60"
      >
        Upgrade to Pro
      </button>
    );
  }

  // Pro with customer
  const showResume = scheduledCancel || cancelAtPeriodEnd;

  return (
    <div className="flex items-center gap-2">
      {showResume ? (
        <>
          <button
            onClick={openPortal}
            disabled={busy}
            className="rounded-lg bg-emerald-600 px-3 py-1 text-sm text-white hover:bg-emerald-500 disabled:opacity-60"
            title="Resume subscription in Stripe Portal"
          >
            Resume subscription
          </button>
          <button
            onClick={openPortal}
            disabled={busy}
            className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40 disabled:opacity-60"
            title="Manage subscription in Stripe Portal"
          >
            Manage Billing
          </button>
          {accessUntil && (
            <span className="text-sm text-gray-400">
              Access until {accessUntil}
            </span>
          )}
        </>
      ) : (
        <>
          <button
            onClick={openPortal}
            disabled={busy}
            className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40 disabled:opacity-60"
          >
            Manage Billing
          </button>
          {accessUntil && (
            <span className="text-sm text-gray-400">
              Access until {accessUntil}
            </span>
          )}
        </>
      )}
    </div>
  );
}
