"use client";

import Link from "next/link";

export default function Footer() {
  return (
    <footer
      style={{ background: "var(--bg)" }}
      className="fixed bottom-0 py-4 z-40 bg-gray-700/60 max-w-6xl w-full border-t border-gray-800/60 text-sm text-gray-400"
    >
      <div
        className="mx-auto flex max-w-5xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between"
        // style={{ height: "var(--footer-h)" }}
      >
        <div className="text-gray-300 flex gap-2">
          <span className="font-medium text-gray-200">Tailor AI</span>
          <p>·</p>
          <span className="">© {new Date().getFullYear()}</span>
        </div>
        <div className="flex space-x-2">
          <p className="my-auto">
            Built with Next.js, Tailwind, Zod, OpenAI, & unemployment. Shortcut:{" "}
          </p>
          <kbd className="rounded bg-gray-700 p-1">Ctrl/⌘</kbd>{" "}
          <p className="my-auto">+</p>
          <kbd className="rounded bg-gray-700 p-1">Enter</kbd>
        </div>
        <nav className="flex flex-wrap items-center gap-4">
          <Link href="/pricing" className="hover:text-gray-200">
            Pricing
          </Link>
          <Link href="/terms" className="hover:text-gray-200">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-gray-200">
            Privacy
          </Link>
          {/* <a href="mailto:kggurram@gmail.com" className="hover:text-gray-200">
            Contact
          </a> */}
        </nav>
      </div>
    </footer>
  );
}
