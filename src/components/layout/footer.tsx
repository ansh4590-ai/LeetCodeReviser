'use client';

import React from 'react';
import Link from 'next/link';

export function Footer() {
  return (
    <footer className="w-full border-t border-[var(--border-hairline)]/40 py-6 bg-[var(--bg-surface)] mt-auto transition-colors">
      <div className="max-w-[960px] mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span>Unofficial tool, not affiliated with LeetCode.</span>
        <div className="flex items-center gap-4">
          <Link href="/privacy" className="hover:text-[var(--text-primary)] transition-colors">
            Privacy
          </Link>
          <span>•</span>
          <Link href="/landing" className="hover:text-[var(--text-primary)] transition-colors">
            About Reviser
          </Link>
          <span>•</span>
          <a
            href="https://github.com/ansh4590-ai/LeetCodeReviser"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            Open source
          </a>
        </div>
      </div>
    </footer>
  );
}

