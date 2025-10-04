"use client";

import Link from "next/link";

export default function Footer() {
  return (
    <footer className="mt-12 border-t border-gray-800/60 py-8 text-sm text-gray-400">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-gray-300">
          <span className="font-medium text-gray-200">AI Resume Tailor</span> ·
          <span className="ml-2">© {new Date().getFullYear()}</span>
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
          <a href="mailto:founder@example.com" className="hover:text-gray-200">
            Contact
          </a>
        </nav>
      </div>
    </footer>
  );
}
