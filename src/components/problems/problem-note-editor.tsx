'use client';

import React, { useId, useState } from 'react';
import {
  MAX_COMPLEXITY_LENGTH,
  MAX_NOTE_TEXT_LENGTH,
  ProblemNote,
  ProblemNoteDraft,
} from '@/lib/types';

interface ProblemNoteEditorProps {
  note?: ProblemNote;
  onSave: (draft: ProblemNoteDraft) => Promise<void>;
  onCancel: () => void;
}

export function ProblemNoteEditor({ note, onSave, onCancel }: ProblemNoteEditorProps) {
  const intuitionId = useId();
  const mistakesId = useId();
  const complexityId = useId();

  const [intuition, setIntuition] = useState(note?.intuition ?? '');
  const [mistakes, setMistakes] = useState(note?.mistakes ?? '');
  const [complexity, setComplexity] = useState(note?.complexity ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasAnyContent = Boolean(intuition.trim() || mistakes.trim() || complexity.trim());

  const handleSave = async (draft: ProblemNoteDraft) => {
    setIsSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note. Please try again.');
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
          value={intuition}
          onChange={e => setIntuition(e.target.value)}
          placeholder="Core idea or pattern to recall next time..."
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none resize-y"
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
          value={mistakes}
          onChange={e => setMistakes(e.target.value)}
          placeholder="Edge cases, off-by-one bugs, or traps you hit..."
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none resize-y"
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
          value={complexity}
          onChange={e => setComplexity(e.target.value)}
          placeholder="e.g. Time O(n log n), Space O(n)"
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:border-[var(--accent-primary)] focus:outline-none font-mono"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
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
