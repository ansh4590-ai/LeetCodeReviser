'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useData } from '@/lib/db/data-context';
import { getTodayQueue, getIntervalLabel, getLocalToday } from '@/lib/scheduler';
import {
  Rating,
  UserProblem,
  UndoRatingPayload,
  StaleRatingError,
} from '@/lib/types';
import { ProblemNoteEditor } from '@/components/problems/problem-note-editor';

const UNDO_TIMEOUT_MS = 8000;

interface PendingUndo extends UndoRatingPayload {
  title: string;
  hadUnsavedDraft?: boolean;
  paused?: boolean;
}

export default function TodayPage() {
  const {
    isReady,
    storageError,
    retryLoad,
    userProblems,
    problems,
    settings,
    noteDrafts,
    setNoteDraft,
    clearNoteDraft,
    rateProblem,
    undoRating,
    saveProblemNote,
  } = useData();

  // Additional quota requested for today via "Review 5 more today"
  const [additionalQuota, setAdditionalQuota] = useState<number>(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ratingInProgress, setRatingInProgress] = useState<string | null>(null);
  const [undoInProgress, setUndoInProgress] = useState<boolean>(false);
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null);
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);

  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current !== null) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const dismissUndo = useCallback(() => {
    clearUndoTimer();
    setPendingUndo(null);
  }, [clearUndoTimer]);

  useEffect(() => {
    return () => {
      clearUndoTimer();
    };
  }, [clearUndoTimer]);

  const problemsMap = useMemo(() => {
    return new Map(problems.map(p => [p.id, p]));
  }, [problems]);

  const queue = useMemo(() => {
    return getTodayQueue(
      userProblems,
      problemsMap,
      settings.dailyCap,
      additionalQuota,
      getLocalToday()
    );
  }, [userProblems, problemsMap, settings.dailyCap, additionalQuota]);

  // Active problem is the first problem in queue
  const activeProblem = queue.problems[0] as
    | (UserProblem & { problem: (typeof problems)[0] })
    | undefined;

  const handleRate = useCallback(
    async (rating: Rating, target: UserProblem | undefined = activeProblem) => {
      if (!target || ratingInProgress || undoInProgress) return;
      setRatingInProgress(target.problemId);
      setSaveError(null);
      try {
        const hadUnsavedDraft = Boolean(noteDrafts[target.problemId]);
        const undoPayload = await rateProblem(target, rating);
        const prob = problemsMap.get(target.problemId);
        const label = prob ? `${prob.number ? `${prob.number}. ` : ''}${prob.title}` : `Problem ${target.problemId}`;
        clearUndoTimer();
        setPendingUndo({ ...undoPayload, title: label, hadUnsavedDraft });
        undoTimerRef.current = setTimeout(() => {
          undoTimerRef.current = null;
          setPendingUndo(null);
        }, UNDO_TIMEOUT_MS);
        setExpandedNoteId(prev => (prev === target.problemId ? null : prev));
      } catch (err) {
        if (err instanceof StaleRatingError) {
          // DataProvider already refreshed once for stale ratings.
          setSaveError(`${err.message} Your queue has been refreshed.`);
        } else {
          setSaveError('Could not save your rating. Please try again.');
        }
      } finally {
        setRatingInProgress(null);
      }
    },
    [
      activeProblem,
      ratingInProgress,
      undoInProgress,
      noteDrafts,
      rateProblem,
      problemsMap,
      clearUndoTimer,
    ]
  );

  const handleUndo = useCallback(async () => {
    if (!pendingUndo || undoInProgress || ratingInProgress) return;
    const snapshot = pendingUndo;
    clearUndoTimer();
    setUndoInProgress(true);
    setSaveError(null);
    try {
      await undoRating(snapshot);
      setPendingUndo(null);
      if (snapshot.hadUnsavedDraft && noteDrafts[snapshot.problemId]) {
        setExpandedNoteId(prev => prev ?? snapshot.problemId);
      }
    } catch (err) {
      if (err instanceof StaleRatingError) {
        setPendingUndo(null);
        setSaveError(err.message);
      } else {
        // Retain pendingUndo on recoverable errors so the user can actually retry Undo.
        setPendingUndo(prev => (prev ? { ...prev, paused: true } : null));
        setSaveError('Could not undo the last rating. Please try again.');
      }
    } finally {
      setUndoInProgress(false);
    }
  }, [pendingUndo, undoInProgress, ratingInProgress, noteDrafts, clearUndoTimer, undoRating]);

  // Keyboard shortcuts 1, 2, 3 (with rule 11: do not fire while typing in an input/textarea)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }

      if (e.key === '1') {
        e.preventDefault();
        handleRate('forgot');
      } else if (e.key === '2') {
        e.preventDefault();
        handleRate('hard');
      } else if (e.key === '3') {
        e.preventDefault();
        handleRate('easy');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRate]);

  if (!isReady) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center">
        <div className="w-8 h-8 rounded-md bg-[var(--accent-primary-container)] animate-pulse mb-3" />
        <span className="text-xs text-[var(--text-muted)]">Loading review queue...</span>
      </div>
    );
  }

  // MEDIUM: Surface storage read errors with a Retry action
  if (storageError) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center text-center gap-4">
        <span className="material-symbols-outlined text-[36px] text-red-500">error</span>
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">Could not load your review queue</h1>
        <p className="text-xs text-[var(--text-muted)] max-w-sm leading-relaxed">{storageError}</p>
        <button
          onClick={retryLoad}
          className="px-4 py-2 rounded-md bg-[var(--accent-primary-container)] text-white text-xs font-medium hover:bg-[var(--accent-primary-hover)] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  // Empty state: No problems imported at all
  if (userProblems.length === 0) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-12">
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-8 sm:p-12 shadow-xs flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-full bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-primary)] mb-4">
            <span className="material-symbols-outlined text-[28px]">inventory_2</span>
          </div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
            Your revision queue is empty
          </h1>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mb-6 leading-relaxed">
            Import your solved LeetCode problems to automatically generate your spaced repetition schedule.
          </p>
          <Link
            href="/import"
            className="px-5 py-2.5 rounded-md bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium flex items-center gap-2 shadow-xs transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">sync</span>
            <span>Import solved problems</span>
          </Link>

          <div className="w-full max-w-xl mt-8 pt-6 border-t border-dashed border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
            {[
              { step: '1', title: 'Paste solved list', desc: 'Use the console snippet on Import' },
              { step: '2', title: 'Spread across days', desc: 'Starts at your daily review quota' },
              { step: '3', title: 'Rate recall', desc: 'Forgot / Hard / Easy moves the ladder' },
            ].map(item => (
              <div
                key={item.step}
                className="rounded-lg bg-[var(--bg-surface-low)]/60 border border-[var(--border-hairline)]/60 p-3 space-y-1"
              >
                <span className="inline-flex w-5 h-5 items-center justify-center rounded-full bg-[var(--bg-surface-high)] text-[var(--accent-primary)] text-[10px] font-bold">
                  {item.step}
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

  const rolloverCount = Math.max(0, queue.totalDue - queue.problems.length);
  const totalInSession = queue.reviewed + queue.problems.length;
  const progressPct =
    totalInSession > 0 ? Math.min(100, Math.round((queue.reviewed / totalInSession) * 100)) : 100;

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 py-6 flex flex-col gap-6">
      {/* Header & Session Progress */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-4 border-b border-[var(--border-hairline)]/40 gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] text-xs font-semibold tracking-wider uppercase mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary-container)] animate-pulse" />
            <span>Spaced repetition queue</span>
          </div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
            Today&apos;s reviews
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}
          </p>
        </div>

        {/* Session Progress Meter */}
        <div className="min-w-[220px]">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[var(--text-muted)]">Session progress</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {queue.reviewed} of {totalInSession} reviewed
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent-primary-container)] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Rollover notice banner if more due problems exceed the daily cap */}
      {rolloverCount > 0 && (
        <div className="p-3.5 rounded-lg bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--text-primary)]">
            <span className="material-symbols-outlined text-[18px] text-[var(--accent-primary)]">
              info
            </span>
            <span>
              <strong>{rolloverCount} more problems</strong> due today are rolling over to keep your session focused.
            </span>
          </div>
          <button
            onClick={() => setAdditionalQuota(prev => prev + 5)}
            className="px-3 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-medium text-xs transition-colors self-start sm:self-auto shrink-0"
          >
            Review 5 more today
          </button>
        </div>
      )}

      {pendingUndo && (
        <div
          key={pendingUndo.reviewId}
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-[520px] overflow-hidden rounded-lg bg-[var(--bg-surface)] border border-[var(--accent-primary)]/40 shadow-lg animate-toast-enter"
        >
          <div className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[var(--text-primary)] min-w-0">
              Rated <strong>{pendingUndo.title}</strong> as{' '}
              <strong className="capitalize">{pendingUndo.rating}</strong>.
              {pendingUndo.hadUnsavedDraft && (
                <span className="text-[var(--accent-primary)]">
                  {' '}Unsaved note draft kept — undo or open it in Library.
                </span>
              )}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoInProgress || ratingInProgress !== null}
                className="px-3 py-1 rounded bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white font-semibold transition-colors disabled:opacity-50"
              >
                {undoInProgress ? 'Undoing...' : 'Undo'}
              </button>
              <button
                type="button"
                onClick={dismissUndo}
                disabled={undoInProgress}
                className="px-2 py-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-hairline)] transition-colors disabled:opacity-50"
              >
                Dismiss
              </button>
            </div>
          </div>
          {!pendingUndo.paused && (
            <div className="h-0.5 w-full bg-[var(--bg-surface-subtle)]">
              <div className="h-full bg-[var(--accent-primary)] animate-countdown-bar" />
            </div>
          )}
        </div>
      )}

      {saveError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {saveError}
        </p>
      )}
      {/* Active Queue or All Caught Up State */}
      {queue.problems.length > 0 ? (
        <div className="space-y-4">
          {queue.problems.map((up, idx) => {
            const isFirst = idx === 0;
            const prob = up.problem;

            const isOverdue = up.dueDate < getLocalToday();

            const borderColor =
              prob.difficulty === 'Easy'
                ? 'border-l-[var(--diff-easy)]'
                : prob.difficulty === 'Medium'
                ? 'border-l-[var(--diff-med)]'
                : prob.difficulty === 'Hard'
                ? 'border-l-[var(--diff-hard)]'
                : 'border-l-[var(--diff-neutral)]';

            return (
              <article
                key={up.id}
                className={`relative bg-[var(--bg-surface)] rounded-md border border-[var(--border-hairline)] border-l-4 ${borderColor} p-4 sm:p-5 transition-all duration-200 animate-card-enter ${
                  isFirst
                    ? 'ring-1 ring-[var(--accent-primary)]/35 shadow-sm'
                    : 'opacity-75 hover:opacity-100 shadow-xs'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h2 className="font-semibold text-base text-[var(--text-primary)]">
                        {prob.number ? `${prob.number}. ` : ''}
                        {prob.title}
                      </h2>

                      {/* Difficulty chip */}
                      {prob.difficulty ? (
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            prob.difficulty === 'Easy'
                              ? 'bg-[var(--diff-easy-bg)] text-[var(--diff-easy)] border border-[var(--diff-easy-border)]'
                              : prob.difficulty === 'Medium'
                              ? 'bg-[var(--diff-med-bg)] text-[var(--diff-med)] border border-[var(--diff-med-border)]'
                              : 'bg-[var(--diff-hard-bg)] text-[var(--diff-hard)] border border-[var(--diff-hard-border)]'
                          }`}
                        >
                          {prob.difficulty}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--diff-neutral-bg)] text-[var(--diff-neutral)] border border-[var(--diff-neutral-border)]">
                          Difficulty unknown
                        </span>
                      )}

                      {/* Overdue tag */}
                      {isOverdue && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                          Overdue ({up.dueDate})
                        </span>
                      )}

                      {/* Topics (only if explicitly set - rule 4) */}
                      {prob.topics &&
                        prob.topics.map(t => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded text-[11px] bg-[var(--bg-surface-low)] text-[var(--text-muted)] border border-[var(--border-hairline)]"
                          >
                            {t}
                          </span>
                        ))}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span>Step {up.step + 1} of 7</span>
                      <span>•</span>
                      <span>{up.reviewCount} previous reviews</span>
                      {up.lastReviewedAt && (
                        <>
                          <span>•</span>
                          <span>
                            Last: {new Date(up.lastReviewedAt).toLocaleDateString()}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* LeetCode link */}
                  <a
                    href={
                      prob.url ||
                      (prob.number
                        ? `https://leetcode.com/problemset/?search=${prob.number}`
                        : `https://leetcode.com/problemset/?search=${encodeURIComponent(prob.title)}`)
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline shrink-0"
                  >
                    <span>Open on LeetCode</span>
                    <span className="material-symbols-outlined text-[14px]">arrow_outward</span>
                  </a>
                </div>

                {/* Collapsible Problem Note */}
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={expandedNoteId === up.problemId}
                      onClick={() =>
                        setExpandedNoteId(prev => (prev === up.problemId ? null : up.problemId))
                      }
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition-colors"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        {up.note ? 'sticky_note_2' : 'note_add'}
                      </span>
                      <span>{up.note ? 'Notes' : 'Add note'}</span>
                      {noteDrafts[up.problemId] && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-medium">
                          Unsaved draft
                        </span>
                      )}
                      {up.note?.complexity && expandedNoteId !== up.problemId && (
                        <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                          ({up.note.complexity})
                        </span>
                      )}
                    </button>
                  </div>

                  {expandedNoteId === up.problemId && (
                    <ProblemNoteEditor
                      key={up.problemId}
                      note={up.note}
                      initialDraft={noteDrafts[up.problemId]}
                      onDraftChange={value => setNoteDraft(up.problemId, value)}
                      onCancel={() => {
                        clearNoteDraft(up.problemId);
                        setExpandedNoteId(prev => (prev === up.problemId ? null : prev));
                      }}
                      onSave={async (draft, expectedUpdatedAt) => {
                        await saveProblemNote(up.problemId, draft, expectedUpdatedAt);
                        setExpandedNoteId(prev => (prev === up.problemId ? null : prev));
                      }}
                    />
                  )}
                </div>

                {/* Rating buttons (all neutral by default; semantic color feedback on hover/focus) */}
                <div className="pt-3 mt-3 border-t border-[var(--border-hairline)]/30 space-y-2">
                  {isFirst && (
                    <p className="text-[11px] text-[var(--text-subtle)]">
                      How well did you recall it? The number shows when it comes back (1d = tomorrow).
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <button
                        onClick={() => handleRate('forgot', up)}
                        disabled={ratingInProgress !== null || undoInProgress}
                        className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-hard-bg)] hover:text-[var(--diff-hard)] hover:border-[var(--diff-hard-border)] focus-visible:bg-[var(--diff-hard-bg)] focus-visible:text-[var(--diff-hard)] focus-visible:border-[var(--diff-hard-border)] text-xs font-medium transition-colors disabled:opacity-50"
                        title="Forgot — reset to step 1 and review tomorrow (Shortcut: 1)"
                      >
                        {getIntervalLabel(up.step, 'forgot')}
                      </button>
                      <button
                        onClick={() => handleRate('hard', up)}
                        disabled={ratingInProgress !== null || undoInProgress}
                        className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-med-bg)] hover:text-[var(--diff-med)] hover:border-[var(--diff-med-border)] focus-visible:bg-[var(--diff-med-bg)] focus-visible:text-[var(--diff-med)] focus-visible:border-[var(--diff-med-border)] text-xs font-medium transition-colors disabled:opacity-50"
                        title="Hard — stay on this step and repeat the same gap (Shortcut: 2)"
                      >
                        {getIntervalLabel(up.step, 'hard')}
                      </button>
                      <button
                        onClick={() => handleRate('easy', up)}
                        disabled={ratingInProgress !== null || undoInProgress}
                        className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--diff-easy-bg)] hover:text-[var(--diff-easy)] hover:border-[var(--diff-easy-border)] focus-visible:bg-[var(--diff-easy-bg)] focus-visible:text-[var(--diff-easy)] focus-visible:border-[var(--diff-easy-border)] text-xs font-medium transition-colors disabled:opacity-50"
                        title="Easy — move up one step to space out the next review (Shortcut: 3)"
                      >
                        {getIntervalLabel(up.step, 'easy')}
                      </button>
                    </div>

                    {isFirst && (
                      <span className="text-[11px] text-[var(--text-subtle)] hidden sm:inline">
                        Shortcuts: <strong>1</strong> • <strong>2</strong> • <strong>3</strong>
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* All Caught Up State */
        <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hairline)] p-8 sm:p-12 text-center flex flex-col items-center justify-center my-4 shadow-xs">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-surface-low)] text-[var(--accent-primary)] flex items-center justify-center mb-3 border border-[var(--border-hairline)]">
            <span className="material-symbols-outlined text-[28px]">check_circle</span>
          </div>
          <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
            {queue.totalDue ? 'Daily goal reached!' : 'Nothing due today. Well done!'}
          </h2>
          <p className="text-xs text-[var(--text-muted)] max-w-md mb-6 leading-relaxed">
            You have cleared today&apos;s active revision workload. Take a break, come back tomorrow, or explore your upcoming retention schedule.
          </p>
          <div className="flex items-center gap-3">
            <Link
              href="/schedule"
              className="px-4 py-2 rounded-md bg-[var(--accent-primary-container)] text-white text-xs font-medium hover:bg-[var(--accent-primary-hover)] transition-colors"
            >
              View schedule
            </Link>
            <Link
              href="/library"
              className="px-4 py-2 rounded-md bg-[var(--bg-surface-low)] text-[var(--text-primary)] border border-[var(--border-hairline)] text-xs font-medium hover:bg-[var(--bg-surface-subtle)] transition-colors"
            >
              Browse library
            </Link>
          </div>
        </div>
      )}

      {/* Algorithm footnote */}
      <div className="pt-2 flex items-center justify-between text-[11px] text-[var(--text-subtle)]">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary-container)]" />
          <span>7-step expanding interval ladder [1, 3, 7, 14, 30, 60, 120] days</span>
        </div>
        <span>Local timezone applied</span>
      </div>
    </div>
  );
}

