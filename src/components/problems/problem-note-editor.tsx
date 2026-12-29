'use client';

import React, { useId, useState } from 'react';
import {
  MAX_COMPLEXITY_LENGTH,
  MAX_NOTE_TEXT_LENGTH,
  ProblemNote,
  ProblemNoteDraft,
  StaleNoteError,
} from '@/lib/types';
import type { SavedNoteDraft } from '@/lib/db/data-context';

interface ProblemNoteEditorProps {
  note?: ProblemNote;
  initialDraft?: SavedNoteDraft;
  onDraftChange?: (value: SavedNoteDraft | null) => void;
  onSave: (draft: ProblemNoteDraft, expectedUpdatedAt?: string) => Promise<void>;
  onCancel: () => void;
}

export function ProblemNoteEditor({
  note,
  initialDraft,
  onDraftChange,
  onSave,
  onCancel,
}: ProblemNoteEditorProps) {
  const intuitionId = useId();
  const mistakesId = useId();
  const complexityId = useId();

  const [intuition, setIntuition] = useState(initialDraft?.draft.intuition ?? note?.intuition ?? '');
  const [mistakes, setMistakes] = useState(initialDraft?.draft.mistakes ?? note?.mistakes ?? '');
  const [complexity, setComplexity] = useState(initialDraft?.draft.complexity ?? note?.complexity ?? '');
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | undefined>(
    initialDraft ? initialDraft.expectedUpdatedAt : note?.updatedAt
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isStaleConflict, setIsStaleConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasAnyContent = Boolean(intuition.trim() || mistakes.trim() || complexity.trim());

  const emitDraft = (next: ProblemNoteDraft, expected: string | undefined) => {
    if (!onDraftChange) return;
    const matchesSaved =
      next.intuition === (note?.intuition ?? '') &&
      next.mistakes === (note?.mistakes ?? '') &&
      next.complexity === (note?.complexity ?? '') &&
      expected === note?.updatedAt;
    onDraftChange(matchesSaved ? null : { draft: next, expectedUpdatedAt: expected });
  };

  const handleFieldChange = (field: keyof ProblemNoteDraft, value: string) => {
    const next: ProblemNoteDraft = { intuition, mistakes, complexity, [field]: value };
    if (field === 'intuition') setIntuition(value);
    else if (field === 'mistakes') setMistakes(value);
    else setComplexity(value);
    emitDraft(next, expectedUpdatedAt);
  };

  const handleReloadLatest = () => {
    setIntuition(note?.intuition ?? '');
    setMistakes(note?.mistakes ?? '');
    setComplexity(note?.complexity ?? '');
    setExpectedUpdatedAt(note?.updatedAt);
    setIsStaleConflict(false);
    setError(null);
    onDraftChange?.(null);
  };

  const handleSave = async (draft: ProblemNoteDraft) => {
    setIsSaving(true);
    setError(null);
    setIsStaleConflict(false);
    try {
      await onSave(draft, expectedUpdatedAt);
    } catch (err) {
      if (err instanceof StaleNoteError) {
        setIsStaleConflict(true);
        setError(
          'This note was updated in another tab. Your draft is still here — copy what you need or load the latest note.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Could not save note. Please try again.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="rounded-md bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] p-3 space-y-3 text-xs">
      <div className="space-y-1">
        <label htmlFor={intuitionId} className="font-medium text-[var(--text-primary)] block">
          Intuition
        </label>
        <textarea
          id={intuitionId}
          rows={2}
          maxLength={MAX_NOTE_TEXT_LENGTH}
          disabled={isSaving}
          value={intuition}
          onChange={e => handleFieldChange('intuition', e.target.value)}
          placeholder="Core idea or pattern to recall next time..."
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none resize-y disabled:opacity-60"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor={mistakesId} className="font-medium text-[var(--text-primary)] block">
          Mistakes to avoid
        </label>
        <textarea
          id={mistakesId}
          rows={2}
          maxLength={MAX_NOTE_TEXT_LENGTH}
          disabled={isSaving}
          value={mistakes}
          onChange={e => handleFieldChange('mistakes', e.target.value)}
          placeholder="Edge cases, off-by-one bugs, or traps you hit..."
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none resize-y disabled:opacity-60"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor={complexityId} className="font-medium text-[var(--text-primary)] block">
          Complexity
        </label>
        <input
          id={complexityId}
          type="text"
          maxLength={MAX_COMPLEXITY_LENGTH}
          disabled={isSaving}
          value={complexity}
          onChange={e => handleFieldChange('complexity', e.target.value)}
          placeholder="e.g. Time O(n log n), Space O(n)"
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none font-mono disabled:opacity-60"
        />
      </div>

      {error && (
        <div role="alert" className="space-y-2 text-xs text-red-600 dark:text-red-400">
          <p>{error}</p>
          {isStaleConflict && (
            <button
              type="button"
              onClick={handleReloadLatest}
              className="px-2.5 py-1 rounded bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--accent-primary)] font-medium transition-colors"
            >
              Load latest note
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-[11px] text-[var(--text-subtle)]">
          {note?.updatedAt
            ? `Updated ${new Date(note.updatedAt).toLocaleString()}`
            : 'Saved locally and included in JSON backups'}
        </div>

        <div className="flex items-center gap-2">
          {note && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSave({ intuition: '', mistakes: '', complexity: '' })}
              className="px-2.5 py-1 rounded text-red-600 dark:text-red-400 hover:bg-red-500/10 border border-red-500/30 text-xs font-medium transition-colors disabled:opacity-50"
            >
              Clear note
            </button>
          )}
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="px-2.5 py-1 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-hairline)] text-xs font-medium transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving || (!note && !hasAnyContent)}
            onClick={() => handleSave({ intuition, mistakes, complexity })}
            className="px-3 py-1 rounded bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save note'}
          </button>
        </div>
      </div>
    </div>
  );
}
