"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";

type UsageData = {
  dateKey: string;
  used: number;
  isPro: boolean;
  limit: number | null; // null = unlimited
};

type ViewState =
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "ok"; data: UsageData }
  | { kind: "error"; message: string };

function pct(used: number, limit: number) {
  if (limit <= 0) return 0;
  const v = Math.round((used / limit) * 100);
  return Math.max(0, Math.min(100, v));
}

export default function UsageMeter() {
  const [state, setState] = useState<ViewState>({ kind: "loading" });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setState({ kind: "signedOut" });
        return;
      }
      try {
        const idToken = await user.getIdToken(true);
        const res = await fetch("/api/usage", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json()) as Partial<UsageData> & {
          error?: string;
        };
        if (!res.ok || !data || typeof data.error === "string") {
          throw new Error(data?.error || "Failed to load usage");
        }
        setState({
          kind: "ok",
          data: {
            dateKey: String(data.dateKey),
            used: Number(data.used ?? 0),
            isPro: Boolean(data.isPro),
            limit: data.limit === null ? null : Number(data.limit ?? 0),
          },
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Unknown error";
        setState({ kind: "error", message: msg });
      }
    });
    return () => unsub();
  }, []);

  if (state.kind === "loading") {
    return (
      <div className="flex items-center gap-3">
        <div className="h-3 w-40 animate-pulse rounded bg-gray-700/50" />
        <div className="h-3 w-10 animate-pulse rounded bg-gray-700/50" />
      </div>
    );
  }

  if (state.kind === "signedOut") {
    return (
      <div className="text-sm text-gray-300">
        <Link href="/signin" className="underline">
          Sign in
        </Link>{" "}
        to track daily usage
      </div>
    );
  }

  if (state.kind === "error") {
    return <div className="text-xs text-red-300">{state.message}</div>;
  }

  // ok
  const { isPro, used, limit, dateKey } = state.data;

  if (isPro) {
    return (
      <div className="flex items-center gap-2 text-sm text-emerald-300">
        <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        Pro • Unlimited • {dateKey}
      </div>
    );
  }

  const percentage = limit ? pct(used, limit) : 0;
  const label = limit ? `${used}/${limit} today` : `${used} today`;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-sm text-gray-300">
        <span>Free usage:</span>
        <span>
          {label}
          {/* • {state.data.dateKey} */}
        </span>
      </div>
      <div className="h-2 mt-1 w-64 rounded-full bg-gray-800">
        <div
          className="h-2 rounded-full bg-blue-600 transition-all"
          style={{ width: `${percentage}%` }}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
          role="progressbar"
        />
      </div>
    </div>
  );
}
