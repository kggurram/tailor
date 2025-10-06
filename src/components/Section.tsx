"use client";
import React from "react";

export default function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="scrollbar-hidden rounded-2xl border border-gray-700/60 bg-white/5 p-4 space-y-3">
      <h2 className="mb-4 text-lg font-semibold text-gray-100">{title}</h2>
      {children}
    </section>
  );
}
