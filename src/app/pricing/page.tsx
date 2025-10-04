import type { Metadata } from "next";
import BillingButtons from "@/components/billing/BillingButtons";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Pricing — AI Resume Tailor",
  description: "Simple pricing. Free tier to get started, Pro for unlimited.",
};

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4">
      <path
        d="M20 7L9 18l-5-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function PricingPage() {
  return (
    <main className="mx-auto max-w-5xl">
      <section className="mb-10 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">
          Simple pricing
        </h1>
        <p className="mt-2 text-gray-300">
          Start free. Upgrade to Pro for unlimited tailoring and priority
          processing.
        </p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        {/* Free */}
        <div className="rounded-2xl border border-gray-800 bg-black/30 p-6">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xl font-semibold">Free</h2>
            <div className="text-right">
              <div className="text-3xl font-bold">$0</div>
              <div className="text-xs text-gray-400">forever</div>
            </div>
          </div>
          <ul className="grid gap-2 text-sm">
            <li className="flex items-center gap-2">
              <span className="text-blue-400">
                <Check />
              </span>
              3 AI tailoring runs per day
            </li>
            <li className="flex items-center gap-2">
              <span className="text-blue-400">
                <Check />
              </span>
              Resume bullet suggestions
            </li>
            <li className="flex items-center gap-2">
              <span className="text-blue-400">
                <Check />
              </span>
              Cover letter drafts
            </li>
            <li className="flex items-center gap-2">
              <span className="text-blue-400">
                <Check />
              </span>
              Basic ATS keyword check
            </li>
          </ul>
          <div className="mt-6">
            <Link
              href="/signup"
              className="inline-flex w-full items-center justify-center rounded-xl border border-gray-700 px-4 py-2 text-sm text-gray-200 hover:bg-gray-700/40"
            >
              Get started free
            </Link>
          </div>
        </div>

        {/* Pro */}
        <div className="relative rounded-2xl border border-emerald-800/70 bg-emerald-900/10 p-6 ring-1 ring-inset ring-emerald-500/20">
          <div className="absolute right-4 top-4 rounded-full border border-emerald-500/30 px-3 py-1 text-[10px] uppercase tracking-wide text-emerald-300">
            Most Popular
          </div>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xl font-semibold text-emerald-300">Pro</h2>
            <div className="text-right">
              <div className="text-3xl font-bold">$5</div>
              <div className="text-xs text-gray-400">per month</div>
            </div>
          </div>
          <ul className="grid gap-2 text-sm">
            <li className="flex items-center gap-2">
              <span className="text-emerald-400">
                <Check />
              </span>
              Unlimited tailoring runs
            </li>
            <li className="flex items-center gap-2">
              <span className="text-emerald-400">
                <Check />
              </span>
              Priority model & faster queue
            </li>
            <li className="flex items-center gap-2">
              <span className="text-emerald-400">
                <Check />
              </span>
              Richer ATS analysis & metrics
            </li>
            <li className="flex items-center gap-2">
              <span className="text-emerald-400">
                <Check />
              </span>
              Email support
            </li>
          </ul>
          <div className="mt-6">
            {/* Reuse your auth-aware checkout/portal logic */}
            <BillingButtons />
          </div>
          <p className="mt-3 text-xs text-gray-400">
            Cancel anytime from your billing portal.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section className="mt-12">
        <h3 className="mb-4 text-lg font-semibold">FAQ</h3>
        <div className="grid gap-3">
          <details className="rounded-xl border border-gray-800 bg-black/30 p-4">
            <summary className="cursor-pointer select-none font-medium">
              Can I use the Free plan forever?
            </summary>
            <p className="mt-2 text-sm text-gray-300">
              Yes. The Free plan includes 3 runs per day. Upgrade to Pro for
              unlimited runs and priority processing.
            </p>
          </details>
          <details className="rounded-xl border border-gray-800 bg-black/30 p-4">
            <summary className="cursor-pointer select-none font-medium">
              What happens when I upgrade?
            </summary>
            <p className="mt-2 text-sm text-gray-300">
              Stripe handles checkout. After payment, your account is marked Pro
              instantly, and your daily cap is lifted.
            </p>
          </details>
          <details className="rounded-xl border border-gray-800 bg-black/30 p-4">
            <summary className="cursor-pointer select-none font-medium">
              Can I cancel anytime?
            </summary>
            <p className="mt-2 text-sm text-gray-300">
              Yes—use the “Manage Billing” button to cancel or update. Your Pro
              access remains through the current period.
            </p>
          </details>
        </div>
      </section>
    </main>
  );
}
