'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { INTERVALS, Rating } from '@/lib/types';
import { getNextStep, getIntervalLabel } from '@/lib/scheduler';

interface DemoProblem {
  id: string;
  number: number;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  topics: string[];
  step: number;
  url: string;
}

const INITIAL_DEMO_PROBLEMS: DemoProblem[] = [
  {
    id: 'demo-33',
    number: 33,
    title: 'Search in Rotated Sorted Array',
    difficulty: 'Medium',
    topics: ['Binary Search', 'Array'],
    step: 2, // 7 days
    url: 'https://leetcode.com/problems/search-in-rotated-sorted-array/',
  },
  {
    id: 'demo-206',
    number: 206,
    title: 'Reverse Linked List',
    difficulty: 'Easy',
    topics: ['Linked List'],
    step: 3, // 14 days
    url: 'https://leetcode.com/problems/reverse-linked-list/',
  },
  {
    id: 'demo-42',
    number: 42,
    title: 'Trapping Rain Water',
    difficulty: 'Hard',
    topics: ['Two Pointers', 'Stack'],
    step: 1, // 3 days
    url: 'https://leetcode.com/problems/trapping-rain-water/',
  },
];

export function LandingView() {
  // Demo Sandbox State
  const [demoProblems, setDemoProblems] = useState<DemoProblem[]>(INITIAL_DEMO_PROBLEMS);
  const [reviewedCount, setReviewedCount] = useState<number>(0);
  const [lastActionMessage, setLastActionMessage] = useState<string | null>(null);

  // Interval Ladder Simulator State (calling real scheduling functions)
  const [simStep, setSimStep] = useState<number>(1); // Step 1 = 3 days
  const [simRatingHistory, setSimRatingHistory] = useState<Rating[]>([]);

  const handleDemoRating = (problemId: string, rating: Rating) => {
    const prob = demoProblems.find(p => p.id === problemId);
    if (!prob) return;

    const newStep = getNextStep(prob.step, rating);
    const intervalDays = INTERVALS[newStep];

    setLastActionMessage(
      `Rated "${prob.title}" as ${rating.toUpperCase()} → Next review in ${intervalDays} ${
        intervalDays === 1 ? 'day' : 'days'
      } (Step ${newStep + 1} of ${INTERVALS.length})`
    );

    setDemoProblems(prev => prev.filter(p => p.id !== problemId));
    setReviewedCount(prev => prev + 1);
  };

  const resetDemo = () => {
    setDemoProblems(INITIAL_DEMO_PROBLEMS);
    setReviewedCount(0);
    setLastActionMessage(null);
  };

  const handleSimRating = (rating: Rating) => {
    const next = getNextStep(simStep, rating);
    setSimStep(next);
    setSimRatingHistory(prev => [...prev.slice(-4), rating]);
  };

  const resetSim = () => {
    setSimStep(1);
    setSimRatingHistory([]);
  };

  return (
    <div className="flex flex-col w-full">
      {/* Hero Section */}
      <section className="w-full py-12 md:py-16">
        <div className="max-w-[960px] mx-auto px-4 flex flex-col items-center text-center">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-semibold text-[var(--text-primary)] max-w-[780px] tracking-tight leading-tight mb-4">
            Stop re-solving problems you’ve already solved.
          </h1>

          <p className="text-base sm:text-lg text-[var(--text-muted)] max-w-[660px] mb-8 leading-relaxed">
            Reviser automates scheduled revision for your solved LeetCode problems across a 7-step expanding interval ladder. Never forget an algorithm pattern before a technical interview again.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-3 mb-6 w-full sm:w-auto">
            <Link
              href="/import"
              className="w-full sm:w-auto px-6 py-2.5 rounded-md bg-[var(--accent-primary-container)] text-white font-medium hover:bg-[var(--accent-primary-hover)] transition-all flex items-center justify-center gap-2 shadow-xs"
            >
              <span>Import my problems</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </Link>
            <a
              href="#demo"
              className="w-full sm:w-auto px-5 py-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-medium hover:bg-[var(--bg-surface-low)] transition-all flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px] text-[var(--accent-primary)]">play_circle</span>
              <span>Try interactive demo</span>
            </a>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-subtle)]">
            <span className="material-symbols-outlined text-[14px]">lock</span>
            <span>No LeetCode password or session cookie required</span>
            <span>•</span>
            <span>Stored privately in your browser</span>
          </div>
        </div>
      </section>

      {/* Interactive Sandbox Session Preview */}
      <section className="w-full pb-16" id="demo">
        <div className="max-w-[960px] mx-auto px-4">
          <div className="rounded-xl bg-[var(--bg-surface)] p-6 md:p-8 shadow-xs border border-[var(--border-hairline)]">
            {/* Header with explicit Demo Label */}
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-[var(--border-hairline)]/40">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  Interactive demo sandbox
                </span>
                <span className="text-xs text-[var(--text-subtle)] hidden sm:inline">
                  Click Forgot / Hard / Easy below to test card transitions
                </span>
              </div>
              <button
                onClick={resetDemo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-surface-low)] hover:bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] text-xs transition-colors"
              >
                <span className="material-symbols-outlined text-[15px]">restart_alt</span>
                <span>Reset demo</span>
              </button>
            </div>

            {/* Session stats header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <span className="text-xs uppercase tracking-wider text-[var(--text-subtle)] block mb-1">
                  Daily review queue
                </span>
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                  Good morning, Candidate
                </h2>
              </div>
              <div className="min-w-[200px]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[var(--text-muted)]">Session progress</span>
                  <span className="font-semibold text-[var(--accent-primary)]">
                    {reviewedCount} of {INITIAL_DEMO_PROBLEMS.length} reviewed
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-primary-container)] transition-all duration-300"
                    style={{ width: `${(reviewedCount / INITIAL_DEMO_PROBLEMS.length) * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {lastActionMessage && (
              <div className="mb-4 p-3 rounded-md bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] text-xs text-[var(--accent-primary)] flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">info</span>
                <span>{lastActionMessage}</span>
              </div>
            )}

            {/* Queue Cards */}
            {demoProblems.length > 0 ? (
              <div className="space-y-4">
                {demoProblems.map(p => {
                  const borderColor =
                    p.difficulty === 'Easy'
                      ? 'border-l-[var(--diff-easy)]'
                      : p.difficulty === 'Medium'
                      ? 'border-l-[var(--diff-med)]'
                      : 'border-l-[var(--diff-hard)]';

                  return (
                    <article
                      key={p.id}
                      className={`relative bg-[var(--bg-surface)] rounded-md border border-[var(--border-hairline)] border-l-4 ${borderColor} p-4 sm:p-5 transition-all`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h3 className="font-semibold text-base text-[var(--text-primary)]">
                              {p.number}. {p.title}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                p.difficulty === 'Easy'
                                  ? 'bg-[var(--diff-easy-bg)] text-[var(--diff-easy)] border border-[var(--diff-easy-border)]'
                                  : p.difficulty === 'Medium'
                                  ? 'bg-[var(--diff-med-bg)] text-[var(--diff-med)] border border-[var(--diff-med-border)]'
                                  : 'bg-[var(--diff-hard-bg)] text-[var(--diff-hard)] border border-[var(--diff-hard-border)]'
                              }`}
                            >
                              {p.difficulty}
                            </span>
                            {p.topics.map(t => (
                              <span
                                key={t}
                                className="px-2 py-0.5 rounded text-[11px] bg-[var(--bg-surface-low)] text-[var(--text-muted)] border border-[var(--border-hairline)]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <span>Step {p.step + 1} of {INTERVALS.length}</span>
                            <span>•</span>
                            <span className="text-[var(--accent-primary)] font-medium">
                              Current interval: {INTERVALS[p.step]}d
                            </span>
                          </div>
                        </div>

                        <a
                          href={p.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline shrink-0"
                        >
                          <span>Open on LeetCode</span>
                          <span className="material-symbols-outlined text-[14px]">arrow_outward</span>
                        </a>
                      </div>

                      {/* Rating Buttons (all neutral by default so none biases the choice; semantic color on hover) */}
                      <div className="pt-2.5 border-t border-[var(--border-hairline)]/30 space-y-2">
                        <p className="text-[11px] text-[var(--text-subtle)]">
                          How well did you recall it? The number shows when it comes back (1d = tomorrow).
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleDemoRating(p.id, 'forgot')}
                            title="Forgot — reset to step 1 and review again tomorrow"
                            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-hard-bg)] hover:text-[var(--diff-hard)] hover:border-[var(--diff-hard-border)] focus-visible:bg-[var(--diff-hard-bg)] focus-visible:text-[var(--diff-hard)] focus-visible:border-[var(--diff-hard-border)] text-xs font-medium transition-colors"
                          >
                            {getIntervalLabel(p.step, 'forgot')}
                          </button>
                          <button
                            onClick={() => handleDemoRating(p.id, 'hard')}
                            title="Hard — stay on this step and repeat the same gap"
                            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-med-bg)] hover:text-[var(--diff-med)] hover:border-[var(--diff-med-border)] focus-visible:bg-[var(--diff-med-bg)] focus-visible:text-[var(--diff-med)] focus-visible:border-[var(--diff-med-border)] text-xs font-medium transition-colors"
                          >
                            {getIntervalLabel(p.step, 'hard')}
                          </button>
                          <button
                            onClick={() => handleDemoRating(p.id, 'easy')}
                            title="Easy — move up one step to space out the next review"
                            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-easy-bg)] hover:text-[var(--diff-easy)] hover:border-[var(--diff-easy-border)] focus-visible:bg-[var(--diff-easy-bg)] focus-visible:text-[var(--diff-easy)] focus-visible:border-[var(--diff-easy-border)] text-xs font-medium transition-colors"
                          >
                            {getIntervalLabel(p.step, 'easy')}
                          </button>
                          <span className="text-[11px] text-[var(--text-subtle)] hidden sm:inline ml-auto">
                            Shortcuts: 1 • 2 • 3
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-10 px-4 bg-[var(--bg-surface-low)] rounded-md">
                <span className="material-symbols-outlined text-3xl text-[var(--accent-primary)] mb-2">
                  check_circle
                </span>
                <h3 className="font-semibold text-lg text-[var(--text-primary)] mb-1">
                  All demo cards completed!
                </h3>
                <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto mb-4">
                  In the real app, extra due problems roll over and your backlog schedule automatically shifts.
                </p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={resetDemo}
                    className="px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-medium"
                  >
                    Reset demo
                  </button>
                  <Link
                    href="/import"
                    className="px-3 py-1.5 rounded bg-[var(--accent-primary-container)] text-white text-xs font-medium"
                  >
                    Import your own problems
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* INTERVAL LADDER SIMULATOR (CALLING REAL SCHEDULING LOGIC) */}
      <section className="w-full py-16 bg-[var(--bg-surface)] border-y border-[var(--border-hairline)]/30" id="simulator">
        <div className="max-w-[960px] mx-auto px-4">
          <div className="text-center max-w-[620px] mx-auto mb-10">
            <span className="text-xs uppercase tracking-wider text-[var(--text-subtle)] block mb-1">
              Deterministic Scheduling Algorithm
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] mb-2">
              The 7-step expanding interval ladder
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              Rather than unpredictable heuristics, Reviser advances problems through a fixed interval ladder:
              [1, 3, 7, 14, 30, 60, 120] days. Ratings adjust your step position immediately.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[var(--bg-canvas)] p-6 rounded-xl border border-[var(--border-hairline)]">
            {/* Controls */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-2">
                  Current position on interval ladder
                </label>
                <div className="p-3 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between">
                  <div>
                    <span className="text-xs text-[var(--text-muted)] block">Current Step</span>
                    <span className="text-lg font-bold text-[var(--accent-primary)]">
                      Step {simStep + 1} of {INTERVALS.length}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-[var(--text-muted)] block">Current Interval</span>
                    <span className="text-lg font-mono font-bold text-[var(--text-primary)]">
                      {INTERVALS[simStep]} days
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-2">
                  Simulate next review rating
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => handleSimRating('forgot')}
                    className="group p-2.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-hard-bg)] hover:border-[var(--diff-hard-border)] hover:text-[var(--diff-hard)] focus-visible:bg-[var(--diff-hard-bg)] focus-visible:border-[var(--diff-hard-border)] focus-visible:text-[var(--diff-hard)] text-center transition-colors"
                  >
                    <span className="block font-semibold text-xs">Forgot</span>
                    <span className="text-[11px] text-[var(--text-subtle)] group-hover:text-[var(--diff-hard)]">
                      Resets to 1d
                    </span>
                  </button>
                  <button
                    onClick={() => handleSimRating('hard')}
                    className="group p-2.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-med-bg)] hover:border-[var(--diff-med-border)] hover:text-[var(--diff-med)] focus-visible:bg-[var(--diff-med-bg)] focus-visible:border-[var(--diff-med-border)] focus-visible:text-[var(--diff-med)] text-center transition-colors"
                  >
                    <span className="block font-semibold text-xs">Hard</span>
                    <span className="text-[11px] text-[var(--text-subtle)] group-hover:text-[var(--diff-med)]">
                      Repeat {INTERVALS[simStep]}d
                    </span>
                  </button>
                  <button
                    onClick={() => handleSimRating('easy')}
                    className="group p-2.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-easy-bg)] hover:border-[var(--diff-easy-border)] hover:text-[var(--diff-easy)] focus-visible:bg-[var(--diff-easy-bg)] focus-visible:border-[var(--diff-easy-border)] focus-visible:text-[var(--diff-easy)] text-center transition-colors"
                  >
                    <span className="block font-semibold text-xs">Easy</span>
                    <span className="text-[11px] text-[var(--text-subtle)] group-hover:text-[var(--diff-easy)]">
                      Advance to {INTERVALS[Math.min(INTERVALS.length - 1, simStep + 1)]}d
                    </span>
                  </button>
                </div>
              </div>

              {simRatingHistory.length > 0 && (
                <div className="text-xs text-[var(--text-muted)] flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]/30">
                  <span>Recent ratings: {simRatingHistory.map(r => r.toUpperCase()).join(' → ')}</span>
                  <button onClick={resetSim} className="text-[var(--accent-primary)] hover:underline text-xs">
                    Reset
                  </button>
                </div>
              )}
            </div>

            {/* Visual Ladder Display */}
            <div className="lg:col-span-7 bg-[var(--bg-surface)] p-5 rounded-lg border border-[var(--border-hairline)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                    Ladder progression (7 stages)
                  </h4>
                  <span className="text-[11px] text-[var(--accent-primary)] bg-[var(--bg-surface-low)] px-2 py-0.5 rounded border border-[var(--border-hairline)]">
                    Real scheduler logic
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center mb-6">
                  {INTERVALS.map((days, idx) => {
                    const isCurrent = idx === simStep;
                    const isPassed = idx < simStep;

                    return (
                      <div
                        key={days}
                        className={`p-2 rounded-md border text-center transition-all ${
                          isCurrent
                            ? 'bg-[var(--accent-primary-container)] text-white border-[var(--accent-primary-container)] shadow-xs scale-105'
                            : isPassed
                            ? 'bg-[var(--bg-surface-low)] text-[var(--accent-primary)] border-[var(--border-hairline)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-subtle)] border-[var(--border-hairline)]/50'
                        }`}
                      >
                        <span className="text-[10px] block opacity-80">S{idx + 1}</span>
                        <span className="text-sm font-bold font-mono block">{days}d</span>
                        <span className="text-[9px] block">
                          {idx === 0
                            ? 'Day 1'
                            : idx === 1
                            ? 'Day 3'
                            : idx === 6
                            ? 'Mastered'
                            : `+${days}d`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--border-hairline)]/30 text-xs text-[var(--text-muted)] space-y-1">
                <p>
                  <strong>Forgot:</strong> Drops back to Step 1 (interval 1d) so forgotten patterns are consolidated before re-advancing.
                </p>
                <p>
                  <strong>Hard:</strong> Retains the current interval without advancing, ensuring stability before scaling up.
                </p>
                <p>
                  <strong>Easy:</strong> Steps up to the next interval, capping at 120 days for permanent pattern maintenance.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="w-full py-16" id="how-it-works">
        <div className="max-w-[960px] mx-auto px-4">
          <div className="text-center max-w-[600px] mx-auto mb-12">
            <span className="text-xs uppercase tracking-wider text-[var(--text-subtle)] block mb-1">
              Simple protocol
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] mb-2">
              How Reviser works
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              Designed to fit into your morning routine. No complex flashcard writing or calendar juggling.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <div className="w-8 h-8 rounded-md bg-[var(--bg-surface-low)] text-[var(--accent-primary)] font-bold text-sm flex items-center justify-center mb-4">
                01
              </div>
              <h3 className="font-semibold text-base text-[var(--text-primary)] mb-2">
                Import in 10 seconds
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Filter LeetCode to Solved, run our 1-line safe console snippet, and paste. No passwords or tokens required.
              </p>
            </div>

            <div className="p-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <div className="w-8 h-8 rounded-md bg-[var(--bg-surface-low)] text-[var(--accent-primary)] font-bold text-sm flex items-center justify-center mb-4">
                02
              </div>
              <h3 className="font-semibold text-base text-[var(--text-primary)] mb-2">
                Review your daily quota
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Each morning, Reviser presents a disciplined quota (default 5 problems). Rate your recall with 1, 2, or 3.
              </p>
            </div>

            <div className="p-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <div className="w-8 h-8 rounded-md bg-[var(--bg-surface-low)] text-[var(--accent-primary)] font-bold text-sm flex items-center justify-center mb-4">
                03
              </div>
              <h3 className="font-semibold text-base text-[var(--text-primary)] mb-2">
                Long-term pattern mastery
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Problems move from daily reviews to weekly, monthly, and quarterly reinforcement. Backlogs never overwhelm you.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section className="w-full py-16 bg-[var(--bg-surface)] border-t border-[var(--border-hairline)]/30" id="faq">
        <div className="max-w-[760px] mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] mb-2">
              Frequently asked questions
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Everything you need to know about privacy and spaced revision.
            </p>
          </div>

          <div className="space-y-4">
            <details className="p-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] group">
              <summary className="font-semibold text-sm text-[var(--text-primary)] cursor-pointer list-none flex items-center justify-between">
                <span>Does Reviser need my LeetCode login credentials?</span>
                <span className="material-symbols-outlined text-sm group-open:rotate-180 transition-transform">
                  expand_more
                </span>
              </summary>
              <p className="mt-3 text-xs text-[var(--text-muted)] leading-relaxed">
                No. Never. Reviser never asks for, accepts, or stores your LeetCode password or session cookies. You simply copy problem titles that are already visible in your browser.
              </p>
            </details>

            <details className="p-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] group">
              <summary className="font-semibold text-sm text-[var(--text-primary)] cursor-pointer list-none flex items-center justify-between">
                <span>Where is my revision data stored?</span>
                <summary className="sr-only">Toggle answer</summary>
                <span className="material-symbols-outlined text-sm group-open:rotate-180 transition-transform">
                  expand_more
                </span>
              </summary>
              <p className="mt-3 text-xs text-[var(--text-muted)] leading-relaxed">
                In Phase 1, all your data is stored locally in your browser using IndexedDB. You can export a full JSON backup anytime from Settings. In Phase 2, optional Supabase cloud sync will be available with row-level security.
              </p>
            </details>

            <details className="p-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] group">
              <summary className="font-semibold text-sm text-[var(--text-primary)] cursor-pointer list-none flex items-center justify-between">
                <span>What happens if I miss a few days?</span>
                <span className="material-symbols-outlined text-sm group-open:rotate-180 transition-transform">
                  expand_more
                </span>
              </summary>
              <p className="mt-3 text-xs text-[var(--text-muted)] leading-relaxed">
                Reviser does not penalize you or dump 100 problems at once. Overdue items come first in the queue, capped at your daily limit (e.g. 5). The rest smoothly roll over without overwhelming you.
              </p>
            </details>
          </div>

          <div className="mt-12 text-center">
            <Link
              href="/import"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-[var(--accent-primary-container)] text-white text-sm font-medium hover:bg-[var(--accent-primary-hover)] transition-all shadow-xs"
            >
              <span>Get started now</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

