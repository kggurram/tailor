"use client";

export default function Spinner({ label }: { label?: string }) {
  return (
    <div
      className="inline-flex items-center gap-2"
      role="status"
      aria-live="polite"
    >
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-transparent" />
      {label ? <span className="text-xs text-gray-300">{label}</span> : null}
    </div>
  );
}
