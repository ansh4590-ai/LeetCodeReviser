'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useData } from '@/lib/db/data-context';
import { calculateStreak } from '@/lib/streak';
import { INTERVALS } from '@/lib/types';
import { getLocalToday, addDays } from '@/lib/scheduler';

export default function StatsPage() {
  const { isReady, reviews, userProblems, problems } = useData();

  const todayStr = getLocalToday();

  // 1. Streak
  const streak = useMemo(() => calculateStreak(reviews, todayStr), [reviews, todayStr]);

  // 2. Total reviews
  const totalReviews = reviews.length;

  // 3. Retention rate (Easy / total reviews)
  const retentionRate = useMemo(() => {
    if (reviews.length === 0) return 0;
    const recalled = reviews.filter(r => r.rating === 'easy' || r.rating === 'hard').length;
    return Math.round((recalled / reviews.length) * 100);
  }, [reviews]);

  // 4. Mastered problems (Step 6 = 120 days)
  const masteredCount = useMemo(() => {
    return userProblems.filter(up => up.step >= 6).length;
  }, [userProblems]);

  // 5. Daily review volume over past 14 days
  const dailyHistory = useMemo(() => {
    const days: { dateStr: string; label: string; count: number }[] = [];
    const countMap = new Map<string, number>();

    for (const r of reviews) {
      if (r.reviewedAt) {
        const d = getLocalToday(new Date(r.reviewedAt));
        countMap.set(d, (countMap.get(d) || 0) + 1);
      }
    }

    for (let i = 13; i >= 0; i--) {
      const dStr = addDays(todayStr, -i);
      const dObj = new Date(dStr + 'T00:00:00');
      const label = dObj.toLocaleDateString(undefined, { weekday: 'narrow', day: 'numeric' });
      days.push({
        dateStr: dStr,
        label,
        count: countMap.get(dStr) || 0,
      });
    }

    return days;
  }, [reviews, todayStr]);

  const maxDailyCount = useMemo(() => {
    return Math.max(5, ...dailyHistory.map(d => d.count));
  }, [dailyHistory]);

  // 6. Stage distribution across the 7-step ladder
  const stageDistribution = useMemo(() => {
    const counts = new Array(INTERVALS.length).fill(0);
    for (const up of userProblems) {
      if (up.step >= 0 && up.step < counts.length) {
        counts[up.step]++;
      }
    }
    return counts;
  }, [userProblems]);

  // 7. Check if difficulty data exists (Rule 4)
  const hasDifficultyData = useMemo(() => {
    return problems.some(p => p.difficulty !== undefined);
  }, [problems]);

  const difficultyCounts = useMemo(() => {
    const counts = { Easy: 0, Medium: 0, Hard: 0, Unknown: 0 };
    for (const p of problems) {
      if (p.difficulty) {
        counts[p.difficulty]++;
      } else {
        counts.Unknown++;
      }
    }
    return counts;
  }, [problems]);

  // 8. Check if topic data exists (Rule 4: hide until topics exist)
  const topicStats = useMemo(() => {
    const topicMap = new Map<string, { total: number; forgot: number }>();

    // Map problem id to topics
    const probTopicMap = new Map<string, string[]>();
    for (const p of problems) {
      if (p.topics && p.topics.length > 0) {
        probTopicMap.set(p.id, p.topics);
      }
    }

    for (const r of reviews) {
      const topics = probTopicMap.get(r.problemId);
      if (topics) {
        for (const t of topics) {
          const entry = topicMap.get(t) || { total: 0, forgot: 0 };
          entry.total++;
          if (r.rating === 'forgot') entry.forgot++;
          topicMap.set(t, entry);
        }
      }
    }

    const result: { topic: string; total: number; forgotRate: number }[] = [];
    topicMap.forEach((val, topic) => {
      if (val.total > 0) {
        result.push({
          topic,
          total: val.total,
          forgotRate: Math.round((val.forgot / val.total) * 100),
        });
      }
    });

    return result.sort((a, b) => b.forgotRate - a.forgotRate);
  }, [problems, reviews]);

  if (!isReady) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center">
        <div className="w-8 h-8 rounded-md bg-[var(--accent-primary-container)] animate-pulse mb-3" />
        <span className="text-xs text-[var(--text-muted)]">Loading analytics...</span>
      </div>
    );
  }

  if (userProblems.length === 0) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-12">
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-8 sm:p-12 shadow-xs flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-full bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-primary)] mb-4">
            <span className="material-symbols-outlined text-[28px]">query_stats</span>
          </div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
            No analytics data yet
          </h1>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mb-6 leading-relaxed">
            Import your solved LeetCode problems and complete revision sessions to populate retention analytics.
          </p>
          <Link
            href="/import"
            className="px-5 py-2.5 rounded-md bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium flex items-center gap-2 shadow-xs transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">sync</span>
            <span>Import problems</span>
          </Link>

          <div className="w-full max-w-xl mt-8 pt-6 border-t border-dashed border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
            {[
              { icon: 'local_fire_department', title: 'Daily streak', desc: 'Computed from your real review log' },
              { icon: 'bar_chart', title: '14-day activity', desc: 'Counts ratings logged each day' },
              { icon: 'verified', title: 'Ladder maturity', desc: 'Tracks problems across all 7 steps' },
            ].map(item => (
              <div
                key={item.title}
                className="rounded-lg bg-[var(--bg-surface-low)]/60 border border-[var(--border-hairline)]/60 p-3 space-y-1"
              >
                <span className="material-symbols-outlined text-[16px] text-[var(--accent-primary)]">
                  {item.icon}
                </span>
                <p className="text-xs font-semibold text-[var(--text-primary)]">{item.title}</p>
                <p className="text-[11px] text-[var(--text-subtle)] leading-snug">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 py-6 flex flex-col gap-6">
      {/* Header */}
      <div className="pb-4 border-b border-[var(--border-hairline)]/40">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
          Retention analytics
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Real metrics computed strictly from your local revision activity and schedule.
        </p>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Streak */}
        <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1">
            <span>Review streak</span>
            <span className="material-symbols-outlined text-[18px] text-[var(--diff-med)]">
              local_fire_department
            </span>
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)]">
            {streak} <span className="text-sm font-normal text-[var(--text-muted)]">days</span>
          </div>
          <span className="text-[11px] text-[var(--text-subtle)] mt-1 block">
            {streak > 0 ? 'Consistent practice' : 'Review today to build'}
          </span>
        </div>

        {/* Total Reviews */}
        <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1">
            <span>Total reviews</span>
            <span className="material-symbols-outlined text-[18px] text-[var(--accent-primary)]">
              checklist
            </span>
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
            {totalReviews}
          </div>
          <span className="text-[11px] text-[var(--text-subtle)] mt-1 block">
            Logged repetitions
          </span>
        </div>

        {/* Retention Rate */}
        <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1">
            <span>Retention rate</span>
            <span className="material-symbols-outlined text-[18px] text-[var(--accent-primary)]">
              psychology
            </span>
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
            {totalReviews > 0 ? `${retentionRate}%` : '—'}
          </div>
          <span className="text-[11px] text-[var(--text-subtle)] mt-1 block">
            {totalReviews > 0 ? 'Target benchmark: 85%+' : 'Pending reviews'}
          </span>
        </div>

        {/* Mastered Problems */}
        <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1">
            <span>Mastered</span>
            <span className="material-symbols-outlined text-[18px] text-[var(--diff-easy)]">
              verified
            </span>
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
            {masteredCount}
          </div>
          <span className="text-[11px] text-[var(--text-subtle)] mt-1 block">
            At 120-day interval
          </span>
        </div>
      </div>

      {/* Two-Column Section: 14-Day Activity Bar Chart + Stage Maturity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Real Daily Reviews Bar Chart (7 cols) */}
        <div className="lg:col-span-7 p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Daily review volume
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">Last 14 days of activity</span>
            </div>
            <span className="text-xs font-mono font-medium text-[var(--accent-primary)]">
              {dailyHistory.reduce((acc, d) => acc + d.count, 0)} reviews
            </span>
          </div>

          {/* Bar Chart Visualization */}
          <div className="h-44 flex items-end justify-between gap-1 pt-6 px-1 border-b border-[var(--border-hairline)]/40">
            {dailyHistory.map(d => {
              const heightPct =
                d.count > 0 ? Math.max(12, Math.round((d.count / maxDailyCount) * 100)) : 4;
              const isToday = d.dateStr === todayStr;

              return (
                <div
                  key={d.dateStr}
                  className="flex-1 flex flex-col items-center h-full justify-end group relative"
                >
                  {/* Tooltip */}
                  <div className="absolute -top-7 opacity-0 group-hover:opacity-100 transition-opacity bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded pointer-events-none whitespace-nowrap z-10">
                    {d.dateStr}: {d.count} reviews
                  </div>

                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full max-w-[20px] rounded-t transition-all ${
                      d.count > 0
                        ? isToday
                          ? 'bg-[var(--accent-primary-container)]'
                          : 'bg-[var(--accent-primary)] opacity-80'
                        : 'bg-[var(--bg-surface-subtle)]'
                    }`}
                  />
                  <span className="text-[10px] text-[var(--text-subtle)] mt-1.5 font-mono">
                    {d.label.slice(0, 3)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 7-Step Maturity Ladder Grid (5 cols) */}
        <div className="lg:col-span-5 p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Retention stage maturity
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              Problems distributed across expanding intervals
            </span>
          </div>

          <div className="space-y-2">
            {INTERVALS.map((days, idx) => {
              const count = stageDistribution[idx];
              const pct = userProblems.length > 0 ? Math.round((count / userProblems.length) * 100) : 0;

              return (
                <div key={days} className="text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[var(--text-muted)]">
                      Stage {idx + 1} ({days}d)
                    </span>
                    <span className="font-semibold text-[var(--text-primary)] font-mono">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent-primary-container)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Difficulty Breakdown (Only shown if difficulty data exists - Rule 4) */}
      {hasDifficultyData && (
        <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Difficulty distribution
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="p-3 rounded-md bg-[var(--diff-easy-bg)] border border-[var(--diff-easy-border)]">
              <span className="text-xs text-[var(--diff-easy)] font-medium block">Easy</span>
              <span className="text-lg font-bold font-mono text-[var(--diff-easy)]">
                {difficultyCounts.Easy}
              </span>
            </div>
            <div className="p-3 rounded-md bg-[var(--diff-med-bg)] border border-[var(--diff-med-border)]">
              <span className="text-xs text-[var(--diff-med)] font-medium block">Medium</span>
              <span className="text-lg font-bold font-mono text-[var(--diff-med)]">
                {difficultyCounts.Medium}
              </span>
            </div>
            <div className="p-3 rounded-md bg-[var(--diff-hard-bg)] border border-[var(--diff-hard-border)]">
              <span className="text-xs text-[var(--diff-hard)] font-medium block">Hard</span>
              <span className="text-lg font-bold font-mono text-[var(--diff-hard)]">
                {difficultyCounts.Hard}
              </span>
            </div>
            {difficultyCounts.Unknown > 0 && (
              <div className="p-3 rounded-md bg-[var(--diff-neutral-bg)] border border-[var(--diff-neutral-border)]">
                <span className="text-xs text-[var(--diff-neutral)] font-medium block">Unknown</span>
                <span className="text-lg font-bold font-mono text-[var(--diff-neutral)]">
                  {difficultyCounts.Unknown}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Topic Forgot Rates (Rule 4: ONLY rendered if topic reviews exist) */}
      {topicStats.length > 0 && (
        <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Forgot rate by topic
          </h2>
          <div className="space-y-2">
            {topicStats.map(item => (
              <div key={item.topic} className="text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-[var(--text-primary)]">{item.topic}</span>
                  <span className="font-mono text-[var(--diff-hard)] font-semibold">
                    {item.forgotRate}% forgot ({item.total} reviews)
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-red-500/80"
                    style={{ width: `${item.forgotRate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

