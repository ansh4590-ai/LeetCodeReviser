'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useData } from '@/lib/db/data-context';
import { parseProblems } from '@/lib/parser';
import { calculateBacklogDays, selectNewProblems } from '@/lib/scheduler';

const CONSOLE_SNIPPET = `window.__rv = window.__rv || new Map();
document.querySelectorAll('a[href^="/problems/"]').forEach(a => {
  const t = a.innerText.trim().replace(/\\s*\\n\\s*/g, ' ');
  const m = t.match(/^(\\d+)\\.\\s/);
  if (m) window.__rv.set(m[1], t);
});
copy([...window.__rv.values()].join('\\n'));
console.log(window.__rv.size + ' problems copied');`;

const SNIPPET_TOKEN_REGEX =
  /('(?:\\.|[^'])*'|\/(?:\\.|[^/])+\/[gimsuy]*|\b(?:const|new|if)\b|\b(?:window|document|console)\b)/g;

function renderHighlightedLine(line: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  for (const match of line.matchAll(SNIPPET_TOKEN_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      parts.push(line.slice(lastIndex, idx));
    }
    const token = match[0];
    let cls = 'text-[var(--text-primary)]';
    if (token.startsWith("'")) cls = 'text-[var(--diff-easy)]';
    else if (token.startsWith('/')) cls = 'text-[var(--diff-med)]';
    else if (token === 'const' || token === 'new' || token === 'if') cls = 'text-[var(--accent-primary)] font-semibold';
    else if (token === 'window' || token === 'document' || token === 'console') cls = 'text-[var(--diff-hard)]';
    parts.push(
      <span key={idx} className={cls}>
        {token}
      </span>
    );
    lastIndex = idx + token.length;
  }
  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

export default function ImportPage() {
  const router = useRouter();
  const { saveImports, problems, settings, isReady, storageError } = useData();

  // State
  const [activeTab, setActiveTab] = useState<'console' | 'extension'>('console');
  const [rawText, setRawText] = useState<string>('');
  const [newestFirst, setNewestFirst] = useState<boolean>(false);
  const [rate, setRate] = useState<number | null>(null);
  const reviewsPerDay = rate ?? settings.dailyCap;
  const [saveFailed, setSaveFailed] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveResult, setSaveResult] = useState<{ inserted: number; skipped: number } | null>(null);

  // Track edits & pending redirects so editing during an ongoing import or countdown never causes stale redirects.
  const importRevisionRef = useRef(0);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const cancelPendingRedirect = useCallback(() => {
    if (redirectTimerRef.current !== null) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelPendingRedirect();
    };
  }, [cancelPendingRedirect]);

  const handleRawTextChange = (nextText: string) => {
    importRevisionRef.current += 1;
    cancelPendingRedirect();
    setSaveResult(null);
    setSaveFailed(false);
    setRawText(nextText);
  };

  // Live tolerant parser execution
  const parseResult = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseProblems(rawText);
  }, [rawText]);

  const preview = useMemo(() => {
    const fresh = selectNewProblems(parseResult?.problems ?? [], problems);
    return newestFirst ? fresh.reverse() : fresh;
  }, [parseResult, problems, newestFirst]);
  const backlogDays = calculateBacklogDays(preview.length, reviewsPerDay);

  const copyCode = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(CONSOLE_SNIPPET);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = CONSOLE_SNIPPET;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch (err) {
      console.error('Failed to copy to clipboard', err);
    }
  };

  const handleImport = async () => {
    if (!parseResult || parseResult.problems.length === 0) return;
    const startedRevision = importRevisionRef.current;
    cancelPendingRedirect();
    setSaveFailed(false);
    setIsSaving(true);
    try {
      const result = await saveImports(parseResult.problems, reviewsPerDay, newestFirst);
      if (!mountedRef.current || startedRevision !== importRevisionRef.current) {
        return;
      }
      setSaveResult(result);
      redirectTimerRef.current = setTimeout(() => {
        redirectTimerRef.current = null;
        if (mountedRef.current && startedRevision === importRevisionRef.current) {
          router.push('/today');
        }
      }, 1500);
    } catch (err) {
      if (mountedRef.current && startedRevision === importRevisionRef.current) {
        setSaveFailed(true);
      }
      console.error('Failed to save imported problems', err);
    } finally {
      if (mountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 py-6 flex flex-col gap-6">
      {/* Page Title & Method Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]/40">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
            Import solved history
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Synchronize your solved LeetCode problems into your local spaced repetition schedule.
          </p>
        </div>

        {/* Method switcher tabs */}
        <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface-low)] rounded-md border border-[var(--border-hairline)] self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('console')}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              activeTab === 'console'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Browser console
          </button>
          <button
            disabled
            className="px-3 py-1 rounded text-xs font-medium text-[var(--text-subtle)] opacity-60 cursor-not-allowed flex items-center gap-1"
            title="Chrome extension is in active development"
          >
            <span>Chrome extension</span>
            <span className="text-[10px] bg-[var(--bg-surface-subtle)] px-1 rounded">Soon</span>
          </button>
        </div>
      </div>

      {/* Two-Column Setup: Video walkthrough + Stepper */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Video Walkthrough Placeholder (5 cols) */}
        <div className="lg:col-span-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-xs">
          {/* Video Placeholder Area */}
          <div className="relative aspect-video bg-[var(--bg-surface-high)] flex flex-col items-center justify-center p-4 text-center overflow-hidden group">
            <div className="w-12 h-12 rounded-full bg-[var(--accent-primary-container)] text-white flex items-center justify-center shadow-md mb-2">
              <span className="material-symbols-outlined text-[24px]">play_arrow</span>
            </div>
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Video walkthrough (0:45)
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Placeholder — video tutorial coming soon
            </span>

            <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
              00:45
            </div>
          </div>

          {/* Chapter Chips */}
          <div className="p-4 bg-[var(--bg-surface-low)]/50 border-t border-[var(--border-hairline)]/30 space-y-2">
            <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block">
              Quick chapters
            </span>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]">
                <span className="material-symbols-outlined text-[13px] text-[var(--accent-primary)]">play_circle</span>
                <span>0:05 Filter Solved</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                <span className="material-symbols-outlined text-[13px]">play_circle</span>
                <span>0:15 Open Console</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                <span className="material-symbols-outlined text-[13px]">play_circle</span>
                <span>0:25 Paste Snippet</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                <span className="material-symbols-outlined text-[13px]">play_circle</span>
                <span>0:35 Paste & Import</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: 4-Step Stepper (7 cols) */}
        <div className="lg:col-span-7 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hairline)] p-5 shadow-xs space-y-6">
          {/* Step 1 */}
          <div className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <div className="w-6 h-6 rounded-full bg-[var(--bg-surface-high)] text-[var(--accent-primary)] text-xs flex items-center justify-center font-bold">
                1
              </div>
              <div className="w-px h-full bg-[var(--border-hairline)]/60 my-1" />
            </div>
            <div className="pb-4 space-y-1">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Show only your solved problems
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                On LeetCode’s Problems page, open the filter and set <strong>Status</strong> to <strong>Solved</strong>. Scroll all the way down to the very bottom (the last page) until every problem you have solved up to today has loaded, then run the snippet in the <strong>Console</strong> tab so it captures your full list.
              </p>
            </div>
          </div>

          {/* Step 2 */}
          <div className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <div className="w-6 h-6 rounded-full bg-[var(--bg-surface-high)] text-[var(--accent-primary)] text-xs flex items-center justify-center font-bold">
                2
              </div>
              <div className="w-px h-full bg-[var(--border-hairline)]/60 my-1" />
            </div>
            <div className="pb-4 space-y-1">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Open the browser console
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Press <code className="px-1 py-0.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] font-mono text-[11px]">F12</code> or <code className="px-1 py-0.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] font-mono text-[11px]">Ctrl+Shift+J</code> (or <code className="px-1 py-0.5 rounded bg-[var(--bg-surface-low)] text-[var(--text-primary)] font-mono text-[11px]">Cmd+Option+J</code> on Mac). Switch to the <strong>Console</strong> tab.
              </p>
            </div>
          </div>

          {/* Step 3 */}
          <div className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <div className="w-6 h-6 rounded-full bg-[var(--bg-surface-high)] text-[var(--accent-primary)] text-xs flex items-center justify-center font-bold">
                3
              </div>
              <div className="w-px h-full bg-[var(--border-hairline)]/60 my-1" />
            </div>
            <div className="pb-4 space-y-2.5 w-full min-w-0">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Run the copy snippet
                </h2>
                <button
                  onClick={copyCode}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent-primary-container)] text-white text-xs font-medium hover:bg-[var(--accent-primary-hover)] transition-colors shadow-xs"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {copiedSnippet ? 'check' : 'content_copy'}
                  </span>
                  <span>{copiedSnippet ? 'Copied!' : 'Copy snippet'}</span>
                </button>
              </div>

              {/* Exact code snippet required by prompt, rendered with lightweight syntax tinting and non-selectable line numbers */}
              <div className="relative rounded-lg bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden border border-[var(--border-hairline)]">
                <div className="px-3 py-1.5 bg-[var(--bg-surface-low)] border-b border-[var(--border-hairline)]/60 flex items-center justify-between text-[10px] font-mono text-[var(--text-subtle)]">
                  <span>Console snippet · JavaScript</span>
                  <span>8 lines</span>
                </div>
                <pre className="p-3 font-mono text-[11px] leading-relaxed overflow-x-auto">
                  {CONSOLE_SNIPPET.split('\n').map((line, idx) => (
                    <div key={idx} className="flex">
                      <span
                        aria-hidden="true"
                        className="select-none w-5 pr-2 text-right text-[var(--text-subtle)] shrink-0"
                      >
                        {idx + 1}
                      </span>
                      <code className="flex-1">{renderHighlightedLine(line)}</code>
                    </div>
                  ))}
                </pre>
              </div>

              {/* Expandable "What does this code do?" panel */}
              <details className="rounded-md bg-[var(--bg-surface-low)] p-2.5 border border-[var(--border-hairline)] text-xs text-[var(--text-muted)] group">
                <summary className="font-medium text-[var(--text-primary)] cursor-pointer flex items-center justify-between select-none">
                  <span>What does this code do?</span>
                  <span className="material-symbols-outlined text-[16px] transition-transform group-open:rotate-180">
                    expand_more
                  </span>
                </summary>
                <div className="pt-2 space-y-1.5 leading-relaxed text-[11px]">
                  <p>
                    It only reads titles already on the page and copies them to the clipboard. It does not send anything to external servers.
                  </p>
                  <p className="font-medium text-[var(--diff-med)] flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">security</span>
                    <span>Only paste code you understand. Read it first.</span>
                  </p>
                </div>
              </details>
            </div>
          </div>

          {/* Step 4 */}
          <div className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <div className="w-6 h-6 rounded-full bg-[var(--accent-primary-container)] text-white text-xs flex items-center justify-center font-bold">
                4
              </div>
            </div>
            <div className="space-y-2 w-full min-w-0">
              <div className="flex items-center justify-between">
                <label htmlFor="paste-box" className="text-sm font-semibold text-[var(--text-primary)]">
                  Paste here
                </label>
                {parseResult && (
                  <span className="text-[11px] text-[var(--accent-primary)] bg-[var(--bg-surface-low)] px-2 py-0.5 rounded border border-[var(--border-hairline)]">
                    {parseResult.totalParsed} lines detected
                  </span>
                )}
              </div>

              <textarea
                id="paste-box"
                rows={5}
                value={rawText}
                onChange={e => handleRawTextChange(e.target.value)}
                placeholder="Paste your copied problems here (e.g. 1. Two Sum 58.1% Easy)..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)] leading-relaxed resize-y"
              />

              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Accepts numbers, titles, difficulties, acceptance rates, and links.</span>
                {rawText && (
                  <button
                    onClick={() => handleRawTextChange('')}
                    className="text-red-500 hover:underline text-[11px]"
                  >
                    Clear text
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Parsing Feedback & Preview Table */}
      {rawText.trim() && parseResult && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5 shadow-xs space-y-5">
          {parseResult.problems.length === 0 ? (
            /* Explicit "No problems found" required message */
            <div className="p-4 rounded-md bg-red-500/10 border border-red-500/30 flex items-start gap-3">
              <span className="material-symbols-outlined text-red-500 text-[20px] shrink-0 mt-0.5">
                error
              </span>
              <div>
                <h2 className="text-xs font-semibold text-red-600 dark:text-red-400">
                  No problems found
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Check that the Status filter is set to Solved and all rows are loaded, then run the snippet again.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Summary and Options Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]/30">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Preview before importing
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    <strong>{parseResult.problems.length} problems found</strong>,{' '}
                    <span>{parseResult.duplicatesRemoved} duplicates removed</span>.{' '}
                    {preview.length} new, {parseResult.problems.length - preview.length} already saved.
                  </p>
                </div>

                {/* Live Backlog clearance message */}
                <div className="px-3 py-1.5 rounded-md bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] text-xs text-[var(--accent-primary)] font-medium">
                  First reviews span <strong>{backlogDays} {backlogDays === 1 ? 'day' : 'days'}</strong>
                </div>
              </div>

              {/* Import Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-[var(--bg-surface-low)] border border-[var(--border-hairline)]">
                {/* New problems per day for this import input */}
                <div>
                  <label htmlFor="daily-cap-input" className="text-xs font-semibold text-[var(--text-primary)] block mb-1">
                    New problems per day for this import
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="daily-cap-input"
                      type="number"
                      min={1}
                      max={50}
                      value={reviewsPerDay}
                      onChange={e => {
                        importRevisionRef.current += 1;
                        cancelPendingRedirect();
                        setSaveResult(null);
                        setRate(Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 1)));
                      }}
                      className="w-24 px-3 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    <span className="text-xs text-[var(--text-muted)]">problems / day</span>
                  </div>
                </div>

                {/* Reverse pasted order toggle */}
                <div className="flex items-center justify-between sm:justify-start sm:gap-4">
                  <div>
                    <span className="text-xs font-semibold text-[var(--text-primary)] block">
                      Reverse pasted order
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Schedule the last entries first
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Reverse pasted order"
                      checked={newestFirst}
                      onChange={e => {
                        importRevisionRef.current += 1;
                        cancelPendingRedirect();
                        setSaveResult(null);
                        setNewestFirst(e.target.checked);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-[var(--border-hairline)] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-primary-container)]" />
                  </label>
                </div>
              </div>

              {/* Preview Table */}
              <div className="overflow-x-auto max-h-72 border border-[var(--border-hairline)] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-surface-low)] text-[var(--text-muted)] sticky top-0 border-b border-[var(--border-hairline)]">
                    <tr>
                      <th className="py-2 px-3 font-semibold w-16">#</th>
                      <th className="py-2 px-3 font-semibold">Title</th>
                      <th className="py-2 px-3 font-semibold w-28">Difficulty</th>
                      <th className="py-2 px-3 font-semibold w-24">Starts at</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]/30">
                    {preview.slice(0, 50).map((p, idx) => (
                      <tr key={idx} className="hover:bg-[var(--bg-surface-low)]/40">
                        <td className="py-2 px-3 font-mono text-[var(--text-muted)]">
                          {p.number ?? '—'}
                        </td>
                        <td className="py-2 px-3 font-medium text-[var(--text-primary)] truncate max-w-xs">
                          {p.title}
                        </td>
                        <td className="py-2 px-3">
                          {p.difficulty ? (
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
                          ) : (
                            <span className="text-[var(--text-subtle)] text-[11px]">
                              Difficulty unknown
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[var(--text-muted)] font-mono text-[11px]">
                          Step 2 (3d)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {preview.length > 50 && (
                <p className="text-[11px] text-[var(--text-muted)] text-center">
                  Showing the first 50 of {preview.length} new problems.
                </p>
              )}

              {(storageError || saveFailed) && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  Could not access your library. Check browser storage and retry.
                </p>
              )}
              {/* Action Button */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={handleImport}
                  disabled={!isReady || !!storageError || isSaving || !!saveResult || !preview.length}
                  className="px-6 py-2.5 rounded-md bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {isSaving ? 'sync' : 'calendar_add_on'}
                  </span>
                  <span>
                    {isSaving
                      ? 'Building schedule...'
                      : saveResult !== null
                      ? `Added ${saveResult.inserted} new${saveResult.skipped > 0 ? `, skipped ${saveResult.skipped} existing` : ''}!`
                      : !preview.length
                      ? 'No new problems'
                      : `Build schedule for ${preview.length} new problems`}
                  </span>
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

