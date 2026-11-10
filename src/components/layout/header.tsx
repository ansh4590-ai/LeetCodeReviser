'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useData } from '@/lib/db/data-context';
import { calculateStreak } from '@/lib/streak';
import { useTheme } from './theme-provider';

export function Header() {
  const pathname = usePathname();
  const { reviews, userProblems } = useData();
  const { theme, resolvedTheme, setTheme } = useTheme();

  const streak = calculateStreak(reviews);
  const hasProblems = userProblems.length > 0;
  const homeHref = hasProblems ? '/today' : '/';

  const navItems = [
    { label: 'Today', href: '/today' },
    { label: 'Schedule', href: '/schedule' },
    { label: 'Library', href: '/library' },
    { label: 'Stats', href: '/stats' },
    { label: 'Import', href: '/import' },
  ];

  const toggleTheme = () => {
    if (resolvedTheme === 'dark') {
      setTheme('light');
    } else {
      setTheme('dark');
    }
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]/50 transition-colors">
      <div className="h-14 max-w-[960px] mx-auto px-4 flex items-center justify-between">
        {/* Brand */}
        <div className="flex items-center gap-2">
          <Link href={homeHref} className="flex items-center gap-2 group">
            <div className="w-7 h-7 rounded-md bg-[var(--accent-primary-container)] flex items-center justify-center text-white font-semibold text-sm tracking-tight shadow-xs">
              R
            </div>
            <span className="font-semibold text-base text-[var(--text-primary)] tracking-tight group-hover:text-[var(--accent-primary)] transition-colors">
              Reviser
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-6 h-full">
          {navItems.map(item => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`h-full inline-flex items-center px-1 text-sm transition-colors ${
                  isActive
                    ? 'text-[var(--accent-primary)] font-semibold border-b-2 border-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right tools: Streak, Theme Toggle, Settings */}
        <div className="flex items-center gap-3">
          {/* Dynamic real streak */}
          <div
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-low)] text-[var(--diff-med)] text-xs font-medium"
            title={streak > 0 ? `${streak} day review streak` : 'Start a review to build your streak'}
          >
            <span className="material-symbols-outlined text-[15px] leading-none">local_fire_department</span>
            <span>{streak}d streak</span>
          </div>

          {/* Theme switcher */}
          <button
            onClick={toggleTheme}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-low)] transition-colors"
            title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode (currently ${theme})`}
            aria-label="Toggle theme"
          >
            <span className="material-symbols-outlined text-[19px]">
              {resolvedTheme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          {/* Settings */}
          <Link
            href="/settings"
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
              pathname === '/settings'
                ? 'bg-[var(--bg-surface-subtle)] text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-low)]'
            }`}
            title="Settings"
            aria-label="Settings"
          >
            <span className="material-symbols-outlined text-[19px]">settings</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

