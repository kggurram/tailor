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
      <body className="min-h-screen h-full antialiased">
        <div className="mx-auto max-w-6xl py-6">
          <header className="mb-6 flex items-center w-full justify-between">
            <div className="flex gap-4">
              <Link href="/">
                <h1 className="text-lg font-semibold">Tailor AI</h1>
              </Link>

              <div className="flex gap-2">
                <Link
                  href="/history"
                  className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
                >
                  History
                </Link>
                <Link
                  href="/pricing"
                  className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
                >
                  Pricing
                </Link>
              </div>
            </div>
            <div className="">
              <BillingButtons />
            </div>
            <div className="">
              <AuthStatus />
            </div>
          </header>
          {children}
          <Footer />
          <Analytics />
        </div>
      </body>
    </html>
  );
}
