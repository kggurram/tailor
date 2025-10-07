"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { auth } from "../../lib/firebase/client";
import { onAuthStateChanged, signOut, User } from "firebase/auth";

/**
 * AuthStatus
 * - Shows History button only when signed in.
 * - Uses requested button styles: text-gray-200 border-gray-700 hover:bg-gray-700/40
 * - Retains initial ready gating and optional signup-pending suppression.
 */
export default function AuthStatus() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [signupPending, setSignupPending] = useState<boolean>(false);

  useEffect(() => {
    const readFlag = () => {
      try {
        const v = localStorage.getItem("tailorai:signup-pending");
        setSignupPending(v === "1");
      } catch {
        setSignupPending(false);
      }
    };
    readFlag();

    const onStorage = (e: StorageEvent) => {
      if (e.key === "tailorai:signup-pending") {
        readFlag();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u ?? null);
      setReady(true);
    });

    auth
      .authStateReady?.()
      .then(() => setReady(true))
      .catch(() => {});

    return () => unsub();
  }, []);

  // Skeleton to avoid layout shift before first auth resolution
  if (!ready) {
    return <div className="h-5 w-40" aria-hidden="true" />;
  }

  // Signed-out (or signup pending) — no History button
  if (signupPending || !user?.email) {
    return (
      <div className="flex items-center gap-3 text-sm">
        <Link
          href="/signin"
          className="rounded-md border px-3 py-1 text-gray-200 border-gray-700 hover:bg-gray-700/40"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="rounded-md border px-3 py-1 text-gray-200 border-gray-700 hover:bg-gray-700/40"
        >
          Sign up
        </Link>
      </div>
    );
  }

  // Signed-in — show History + email + Sign out
  return (
    <div className="flex items-center gap-3 text-sm">
      <span
        className="opacity-80 truncate max-w-[14rem]"
        title={user.email ?? ""}
      >
        {user.email}
      </span>
      <Link
        href="/history"
        className="rounded-md border px-3 py-1 text-gray-200 border-gray-700 hover:bg-gray-700/40"
      >
        History
      </Link>
      <button
        onClick={() => signOut(auth)}
        className="rounded-md border px-3 py-1 text-gray-200 border-gray-700 hover:bg-gray-700/40"
      >
        Sign out
      </button>
    </div>
  );
}
