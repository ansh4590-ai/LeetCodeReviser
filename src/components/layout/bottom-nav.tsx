'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function BottomNav() {
  const pathname = usePathname();

  const navItems = [
    { label: 'Today', href: '/today', icon: 'calendar_today' },
    { label: 'Schedule', href: '/schedule', icon: 'event' },
    { label: 'Library', href: '/library', icon: 'inventory_2' },
    { label: 'Stats', href: '/stats', icon: 'bar_chart' },
    { label: 'Import', href: '/import', icon: 'sync' },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] px-2 py-1 flex items-center justify-around transition-colors">
      {navItems.map(item => {
        const isActive = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-md text-[11px] font-medium transition-colors ${
              isActive
                ? 'text-[var(--accent-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="material-symbols-outlined text-[20px] mb-0.5">{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

