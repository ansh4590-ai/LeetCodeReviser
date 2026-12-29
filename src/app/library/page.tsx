'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useData } from '@/lib/db/data-context';
import { INTERVALS } from '@/lib/types';
import { ProblemNoteEditor } from '@/components/problems/problem-note-editor';

export default function LibraryPage() {
  const {
    isReady,
    problems,
    userProblems,
    service,
    refresh,
    noteDrafts,
    setNoteDraft,
    clearNoteDraft,
    saveProblemNote,
  } = useData();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;

  // Tag & note edit state
  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState<string>('');
  const [noteProblemId, setNoteProblemId] = useState<string | null>(null);

  const userProblemsMap = useMemo(() => {
    return new Map(userProblems.map(up => [up.problemId, up]));
  }, [userProblems]);

  // Stage distribution
  const stageDistribution = useMemo(() => {
    const dist = new Array(INTERVALS.length).fill(0);
    for (const up of userProblems) {
      if (up.step >= 0 && up.step < dist.length) {
        dist[up.step]++;
      }
    }
    return dist;
  }, [userProblems]);

  // Filtered & sorted problems
  const filteredProblems = useMemo(() => {
    return problems.filter(p => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = p.title.toLowerCase().includes(q);
        const matchesNumber = p.number ? String(p.number).includes(q) : false;
        const matchesTag = p.topics?.some(t => t.toLowerCase().includes(q));
        const up = userProblemsMap.get(p.id);
        const matchesNote = Boolean(
          up?.note &&
            (up.note.intuition.toLowerCase().includes(q) ||
              up.note.mistakes.toLowerCase().includes(q) ||
              up.note.complexity.toLowerCase().includes(q))
        );
        if (!matchesTitle && !matchesNumber && !matchesTag && !matchesNote) return false;
      }

      // Difficulty
      if (difficultyFilter !== 'all') {
        if (difficultyFilter === 'Unknown') {
          if (p.difficulty) return false;
        } else {
          if (p.difficulty !== difficultyFilter) return false;
        }
      }

      // Stage
      if (stageFilter !== 'all') {
        const up = userProblemsMap.get(p.id);
        if (!up) return false;
        if (up.step !== parseInt(stageFilter, 10)) return false;
      }

      return true;
    });
  }, [problems, searchQuery, difficultyFilter, stageFilter, userProblemsMap]);

  // Pagination (clamped so filtering or removing items never strands the user on an empty page)
  const totalPages = Math.max(1, Math.ceil(filteredProblems.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedProblems = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredProblems.slice(start, start + pageSize);
  }, [filteredProblems, safeCurrentPage, pageSize]);

  // Add tag manually (Rule 4)
  const handleAddTag = async (problemId: string) => {
    if (!newTagInput.trim()) return;
    const prob = problems.find(p => p.id === problemId);
    if (!prob) return;

    const existingTags = prob.topics || [];
    if (!existingTags.includes(newTagInput.trim())) {
      const updated = {
        ...prob,
        topics: [...existingTags, newTagInput.trim()],
      };
      await service.upsertProblem(updated);
      await refresh();
    }
    setNewTagInput('');
    setEditingProblemId(null);
  };

  const handleRemoveTag = async (problemId: string, tagToRemove: string) => {
    const prob = problems.find(p => p.id === problemId);
    if (!prob || !prob.topics) return;

    const updated = {
      ...prob,
      topics: prob.topics.filter(t => t !== tagToRemove),
    };
    await service.upsertProblem(updated);
    await refresh();
  };

  if (!isReady) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center">
        <div className="w-8 h-8 rounded-md bg-[var(--accent-primary-container)] animate-pulse mb-3" />
        <span className="text-xs text-[var(--text-muted)]">Loading library...</span>
      </div>
    );
  }

  if (problems.length === 0) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center text-center">
        <div className="w-14 h-14 rounded-full bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-primary)] mb-4">
          <span className="material-symbols-outlined text-[28px]">library_books</span>
        </div>
        <h1 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
          Your library is empty
        </h1>
        <p className="text-xs text-[var(--text-muted)] max-w-sm mb-6 leading-relaxed">
          Import your solved LeetCode problems to track retention across your problem library.
        </p>
        <Link
          href="/import"
          className="px-5 py-2.5 rounded-md bg-[var(--accent-primary-container)] text-white text-xs font-medium flex items-center gap-2 shadow-xs"
        >
          <span className="material-symbols-outlined text-[16px]">sync</span>
          <span>Import problems</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 py-6 flex flex-col gap-6">
      {/* Title & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]/40">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
            Problem library
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {problems.length} tracked {problems.length === 1 ? 'problem' : 'problems'} across the 7-stage retention ladder.
          </p>
        </div>

        <Link
          href="/import"
          className="px-3.5 py-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] font-medium flex items-center gap-1.5 self-start sm:self-auto shadow-xs"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          <span>Import more</span>
        </Link>
      </div>

      {/* Memory Stage Distribution Bar */}
      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-primary)]">
            Memory stage distribution
          </span>
          <span className="text-[var(--text-muted)] text-[11px]">
            {userProblems.length} total active items
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center">
          {INTERVALS.map((days, idx) => {
            const count = stageDistribution[idx];
            return (
              <button
                key={days}
                onClick={() => {
                  setStageFilter(stageFilter === String(idx) ? 'all' : String(idx));
                  setCurrentPage(1);
                }}
                className={`p-2 rounded-md border text-center transition-all ${
                  stageFilter === String(idx)
                    ? 'border-[var(--accent-primary)] bg-[var(--bg-surface-low)] ring-1 ring-[var(--accent-primary)]'
                    : 'border-[var(--border-hairline)]/60 bg-[var(--bg-surface-low)]/40 hover:bg-[var(--bg-surface-low)]'
                }`}
              >
                <span className="text-[10px] text-[var(--text-muted)] block">
                  Stage {idx + 1}
                </span>
                <span className="text-xs font-bold font-mono text-[var(--text-primary)] block">
                  {days}d
                </span>
                <span className="text-[11px] font-semibold text-[var(--accent-primary)] block mt-0.5">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters & Search Row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <span className="material-symbols-outlined absolute left-2.5 top-2.5 text-[18px] text-[var(--text-subtle)]">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={e => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by title, number, or tag..."
            className="w-full pl-9 pr-3 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 text-xs">
          <select
            value={difficultyFilter}
            onChange={e => {
              setDifficultyFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-2.5 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none"
          >
            <option value="all">All difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
            <option value="Unknown">Unknown difficulty</option>
          </select>

          {stageFilter !== 'all' && (
            <button
              onClick={() => {
                setStageFilter('all');
                setCurrentPage(1);
              }}
              className="px-2 py-1 rounded bg-[var(--bg-surface-low)] text-xs text-[var(--accent-primary)] flex items-center gap-1 border border-[var(--border-hairline)]"
            >
              <span>Stage {parseInt(stageFilter, 10) + 1}</span>
              <span className="material-symbols-outlined text-[14px]">close</span>
            </button>
          )}
        </div>
      </div>

      {/* Problem Data Table */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-surface-low)] text-[var(--text-muted)] border-b border-[var(--border-hairline)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold w-16">#</th>
                <th className="py-2.5 px-3 font-semibold">Problem title</th>
                <th className="py-2.5 px-3 font-semibold w-28">Difficulty</th>
                <th className="py-2.5 px-3 font-semibold w-32">Stage</th>
                <th className="py-2.5 px-3 font-semibold w-28">Next due</th>
                <th className="py-2.5 px-3 font-semibold w-20">Reviews</th>
                <th className="py-2.5 px-3 font-semibold w-36 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]/30">
              {paginatedProblems.length > 0 ? (
                paginatedProblems.map(p => {
                  const up = userProblemsMap.get(p.id);
                  const isEditing = editingProblemId === p.id;
                  const isEditingNote = noteProblemId === p.id;

                  return (
                    <React.Fragment key={p.id}>
                    <tr className="hover:bg-[var(--bg-surface-low)]/40 transition-colors">
                      <td className="py-2.5 px-3 font-mono text-[var(--text-muted)]">
                        {p.number ?? '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-1">
                          <span className="font-medium text-[var(--text-primary)]">
                            {p.title}
                          </span>
                          {/* Topics / Tags (Rule 4: manual tags allowed) */}
                          <div className="flex flex-wrap items-center gap-1">
                            {p.topics?.map(t => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] text-[10px] text-[var(--text-muted)]"
                              >
                                <span>{t}</span>
                                <button
                                  onClick={() => handleRemoveTag(p.id, t)}
                                  className="hover:text-red-500 leading-none"
                                  title="Remove tag"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="text"
                                  value={newTagInput}
                                  onChange={e => setNewTagInput(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') handleAddTag(p.id);
                                    if (e.key === 'Escape') setEditingProblemId(null);
                                  }}
                                  placeholder="Tag name..."
                                  className="w-20 px-1 py-0.5 text-[10px] rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                                  autoFocus
                                />
                                <button
                                  onClick={() => handleAddTag(p.id)}
                                  className="text-[10px] text-[var(--accent-primary)] font-semibold"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setEditingProblemId(p.id);
                                  setNewTagInput('');
                                }}
                                className="text-[10px] text-[var(--text-subtle)] hover:text-[var(--accent-primary)] transition-colors"
                                title="Add tag"
                              >
                                + tag
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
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
                      <td className="py-2.5 px-3 text-[var(--text-muted)]">
                        {up ? (
                          <span>
                            Step {up.step + 1} ({INTERVALS[up.step]}d)
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[var(--text-muted)] text-[11px]">
                        {up?.dueDate || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-muted)] font-mono">
                        {up?.reviewCount ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          {up && (
                            <button
                              type="button"
                              aria-expanded={isEditingNote}
                              onClick={() =>
                                setNoteProblemId(prev => (prev === p.id ? null : p.id))
                              }
                              className={`inline-flex items-center gap-1 whitespace-nowrap text-xs transition-colors ${
                                up.note
                                  ? 'text-[var(--accent-primary)] font-medium'
                                  : 'text-[var(--text-muted)] hover:text-[var(--accent-primary)]'
                              }`}
                              title={up.note ? 'View or edit note' : 'Add note'}
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                {up.note ? 'sticky_note_2' : 'note_add'}
                              </span>
                              <span>{up.note ? 'Note' : noteDrafts[p.id] ? 'Draft' : '+ note'}</span>
                            </button>
                          )}
                          <a
                            href={
                              p.url ||
                              (p.number
                                ? `https://leetcode.com/problemset/?search=${p.number}`
                                : `https://leetcode.com/problemset/?search=${encodeURIComponent(p.title)}`)
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5 whitespace-nowrap text-xs"
                          >
                            <span>Solve</span>
                            <span className="material-symbols-outlined text-[13px]">arrow_outward</span>
                          </a>
                        </div>
                      </td>
                    </tr>
                    {up && isEditingNote && (
                      <tr className="bg-[var(--bg-surface-low)]/30">
                        <td colSpan={7} className="px-3 pb-3 pt-1">
                          <ProblemNoteEditor
                            key={p.id}
                            note={up.note}
                            initialDraft={noteDrafts[p.id]}
                            onDraftChange={value => setNoteDraft(p.id, value)}
                            onCancel={() => {
                              clearNoteDraft(p.id);
                              setNoteProblemId(prev => (prev === p.id ? null : prev));
                            }}
                            onSave={async (draft, expectedUpdatedAt) => {
                              await saveProblemNote(p.id, draft, expectedUpdatedAt);
                              setNoteProblemId(prev => (prev === p.id ? null : prev));
                            }}
                          />
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[var(--text-muted)]">
                    No problems match your current search and filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="p-3 bg-[var(--bg-surface-low)]/50 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>
              Page {safeCurrentPage} of {totalPages} ({filteredProblems.length} results)
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(Math.max(1, safeCurrentPage - 1))}
                disabled={safeCurrentPage === 1}
                className="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                onClick={() => setCurrentPage(Math.min(totalPages, safeCurrentPage + 1))}
                disabled={safeCurrentPage === totalPages}
                className="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

