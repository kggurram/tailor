"use client";
import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged, signOut } from "firebase/auth";
import Link from "next/link";

export default function AuthStatus() {
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setEmail(u?.email ?? null));
    return () => unsub();
  }, []);

  if (email) {
    return (
      <div className="flex items-center gap-4 text-sm">
        <span className="text-gray-300">{email}</span>
        <button
          onClick={() => signOut(auth)}
          className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <Link
        href="/signin"
        className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
      >
        Sign in
      </Link>
      <Link
        href="/signup"
        className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
      >
        Sign up
      </Link>
    </div>
  );
}
