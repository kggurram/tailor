"use client";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // optional: send to your logger
    // console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-3xl py-16 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-gray-300">Please try again.</p>
      <button
        onClick={() => reset()}
        className="mt-6 rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
      >
        Retry
      </button>
    </main>
  );
}
