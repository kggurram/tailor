import "./globals.css";
import type { Metadata } from "next";
import AuthStatus from "@/components/auth/AuthStatus";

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
            <AuthStatus />
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
