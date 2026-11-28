import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy — Reviser',
  description: 'Reviser operates on local-first privacy principles.',
};

export default function PrivacyPage() {
  return (
    <div className="w-full max-w-[720px] mx-auto px-4 py-8 space-y-6">
      <div className="pb-4 border-b border-[var(--border-hairline)]/40">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
          Privacy Policy
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Last updated: November 2026
        </p>
      </div>

      <div className="space-y-4 text-xs text-[var(--text-muted)] leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            1. Zero LeetCode Credentials
          </h2>
          <p>
            Reviser never requests, accesses, intercepts, or stores your LeetCode password, session token, or login cookies.
            You do not log into LeetCode through Reviser. The import mechanism only copies plain-text problem titles that are already rendered publicly in your browser window.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            2. Local-First Browser Storage
          </h2>
          <p>
            In Phase 1, all your revision schedules, ratings, intervals, and problem lists are stored directly on your personal device using your web browser’s built-in IndexedDB engine. No data is transmitted to external servers.
          </p>
          <p>
            You can export your complete data at any time via Settings in open JSON format.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            3. Disclaimer & Trademark Attribution
          </h2>
          <p>
            Reviser is an independent, unofficial study tool and is not affiliated with, endorsed by, or associated with LeetCode or LeetCode LLC in any way. LeetCode is a registered trademark of LeetCode LLC.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            4. Analytics & Tracking
          </h2>
          <p>
            Reviser does not include tracking pixels, behavioral advertising scripts, or cross-site fingerprinting mechanisms.
          </p>
        </section>
      </div>

      <div className="pt-4 border-t border-[var(--border-hairline)]/40">
        <Link
          href="/"
          className="text-xs text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1 font-medium"
        >
          <span className="material-symbols-outlined text-[15px]">arrow_back</span>
          <span>Back to Reviser</span>
        </Link>
      </div>
    </div>
  );
}

