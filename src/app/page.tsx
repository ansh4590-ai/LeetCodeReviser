'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useData } from '@/lib/db/data-context';
import { LandingView } from '@/components/landing/landing-view';

export default function RootPage() {
  const router = useRouter();
  const { isReady, userProblems } = useData();

  useEffect(() => {
    if (isReady && userProblems.length > 0) {
      router.replace('/today');
    }
  }, [isReady, userProblems.length, router]);

  // Loading skeleton while checking local IndexedDB
  if (!isReady) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 rounded-md bg-[var(--accent-primary-container)] animate-pulse mb-4 flex items-center justify-center text-white font-bold">
          R
        </div>
        <div className="h-4 w-32 bg-[var(--bg-surface-subtle)] rounded animate-pulse" />
      </div>
    );
  }

  // If problems exist, user will be redirected to /today
  if (userProblems.length > 0) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center min-h-[50vh]">
        <div className="w-6 h-6 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin mb-3" />
        <span className="text-xs text-[var(--text-muted)]">Loading today&apos;s queue...</span>
      </div>
    );
  }

  // If no problems imported, show Landing
  return <LandingView />;
}
