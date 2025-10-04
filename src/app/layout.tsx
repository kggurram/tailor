import "./globals.css";
import type { Metadata } from "next";
import AuthStatus from "@/components/auth/AuthStatus";
import BillingButtons from "@/components/billing/BillingButtons";
import Link from "next/link";
import Footer from "@/components/layout/Footer";
import Analytics from "@/components/Analytics";

export const metadata: Metadata = {
  title: "Tailor AI",
  description:
    "Tailor your resume & cover letters to job descriptions using AI.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <div className="mx-auto max-w-5xl px-4 py-6">
          <header className="mb-6 flex items-center justify-between">
            <h1 className="text-lg font-semibold tracking-tight">
              AI Resume Tailor
            </h1>
            <Link
              href="/history"
              className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40"
            >
              History
            </Link>
            <Link
              href="/pricing"
              className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40"
            >
              Pricing
            </Link>
            <BillingButtons />
            <AuthStatus />
          </header>
          {children}
          <Footer />
          <Analytics />
        </div>
      </body>
    </html>
  );
}
