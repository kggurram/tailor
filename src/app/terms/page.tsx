import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tailor AI — Terms",
  description: "Terms of Service for AI Resume Tailor.",
};

export default function TermsPage() {
  return (
    <main className="font-light prose prose-invert max-w-3xl mt-16">
      <h1 className="text-4xl font-bold text-slate-300">Terms of Service</h1>
      <p>
        <em>Last updated: {new Date().toISOString().slice(0, 10)}</em>
      </p>
      <h2 className="text-slate-300">1. Acceptance</h2>
      <p>By using this service, you agree to these Terms.</p>
      <h2 className="text-slate-300">2. Use of Service</h2>
      <p>You may not abuse, reverse engineer, or interfere with the service.</p>
      <h2 className="text-slate-300">3. Billing</h2>
      <p>
        Subscriptions are handled by Stripe. You can cancel anytime from the
        billing portal.
      </p>
      <h2 className="text-slate-300">4. Disclaimer</h2>
      <p>This service is provided “as is”, without warranty of any kind.</p>
      {/* <h2>5. Contact</h2>
      <p>
        Questions? Email{" "}
        <a href="mailto:founder@example.com">kggurram@gmail.com</a>.
      </p> */}
    </main>
  );
}
