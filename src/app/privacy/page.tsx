import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy — AI Resume Tailor",
  description: "Privacy Policy for AI Resume Tailor.",
};

export default function PrivacyPage() {
  return (
    <main className="prose prose-invert max-w-3xl">
      <h1>Privacy Policy</h1>
      <p>
        <em>Last updated: {new Date().toISOString().slice(0, 10)}</em>
      </p>
      <h2>What we collect</h2>
      <p>
        Account email (for sign-in) and minimal usage metrics (counts/lengths).
        We do not store your resume or job description text.
      </p>
      <h2>How we use data</h2>
      <p>
        To operate the service, enforce free-tier limits, and improve
        reliability. Payments are processed by Stripe.
      </p>
      <h2>Third parties</h2>
      <p>
        Stripe (billing) and OpenAI (AI generation). Each has its own policies
        and security.
      </p>
      <h2>Contact</h2>
      <p>
        Questions? Email{" "}
        <a href="mailto:founder@example.com">founder@example.com</a>.
      </p>
    </main>
  );
}
