'use client';

import React, { useState, useRef } from 'react';
import { useData } from '@/lib/db/data-context';
import {
  validateBackup,
  clampLegacyDailyCapAndValidate,
  LegacyDailyCapError,
} from '@/lib/db/indexed-db';
import { useTheme } from '@/components/layout/theme-provider';
import { ExportData } from '@/lib/types';
import { getLocalToday } from '@/lib/scheduler';

/** Counts extracted from a validated backup for the confirmation dialog. */
interface BackupPreview {
  data: ExportData;
  problemCount: number;
  scheduleCount: number;
  reviewCount: number;
  legacyDailyCap?: number;
}

export default function SettingsPage() {
  const { isReady, storageError, retryLoad, settings, updateSettings, exportBackup, importBackup, resetAllData } =
    useData();
  const { theme, setTheme } = useTheme();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draftCap, setDraftCap] = useState<string | null>(null);
  const dailyCap = draftCap ?? String(settings.dailyCap);
  const validCap = Number.isInteger(Number(dailyCap)) && Number(dailyCap) >= 1 && Number(dailyCap) <= 50;
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [importStatus, setImportStatus] = useState<{ text: string; isError: boolean } | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  // Backup preview state for the confirmation step
  const [restorePreview, setRestorePreview] = useState<BackupPreview | null>(null);
  const [clampLegacyCap, setClampLegacyCap] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);

  const handleSaveDailyCap = async () => {
    if (!validCap) return;
    await updateSettings({ dailyCap: Number(dailyCap) });
    setDraftCap(null);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleExportBackup = async () => {
    try {
      const data = await exportBackup();
      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reviser-backup-${getLocalToday()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export backup', err);
      setImportStatus({ text: 'Failed to export backup file.', isError: true });
      setTimeout(() => setImportStatus(null), 3500);
    }
  };

  /**
   * HIGH fix: Parse and VALIDATE the file entirely before showing anything.
   * On success, show a confirmation dialog with counts — do not write yet.
   * Only the confirmed "Yes, replace" button actually calls importBackup.
   */
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setRestorePreview(null);
    setClampLegacyCap(false);
    setImportStatus({ text: 'Reading backup file…', isError: false });

    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('The file is not valid JSON.');
      }

      try {
        validateBackup(parsed);
        setRestorePreview({
          data: parsed,
          problemCount: parsed.problems.length,
          scheduleCount: parsed.userProblems.length,
          reviewCount: parsed.reviews.length,
        });
      } catch (validationErr) {
        if (validationErr instanceof LegacyDailyCapError) {
          // Validate all other fields strictly before offering explicit clamp-to-50 correction
          validateBackup(parsed, { allowLegacyDailyCap: true });
          setRestorePreview({
            data: parsed,
            problemCount: parsed.problems.length,
            scheduleCount: parsed.userProblems.length,
            reviewCount: parsed.reviews.length,
            legacyDailyCap: validationErr.dailyCap,
          });
        } else {
          throw validationErr;
        }
      }
      setImportStatus(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportStatus({ text: `Error: ${msg}`, isError: true });
      setTimeout(() => setImportStatus(null), 4000);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  /** Called when user clicks "Yes, replace my data" in the confirmation dialog. */
  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    if (restorePreview.legacyDailyCap !== undefined && !clampLegacyCap) return;
    setIsRestoring(true);
    try {
      const payload =
        restorePreview.legacyDailyCap !== undefined
          ? clampLegacyDailyCapAndValidate(restorePreview.data)
          : restorePreview.data;
      await importBackup(payload);
      setDraftCap(null);
      setClampLegacyCap(false);
      setRestorePreview(null);
      setImportStatus({
        text: `Restored ${restorePreview.problemCount} problems and ${restorePreview.reviewCount} reviews.`,
        isError: false,
      });
      setTimeout(() => setImportStatus(null), 4000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setClampLegacyCap(false);
      setRestorePreview(null);
      setImportStatus({ text: `Restore failed: ${msg}`, isError: true });
      setTimeout(() => setImportStatus(null), 5000);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleResetData = async () => {
    await resetAllData();
    setDraftCap(null);
    setConfirmReset(false);
  };

  // ── Storage error state ──────────────────────────────────────────────────
  if (isReady && storageError) {
    return (
      <div className="w-full max-w-[720px] mx-auto px-4 py-16 flex flex-col items-center text-center gap-4">
        <span className="material-symbols-outlined text-[36px] text-red-500">error</span>
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">Storage error</h1>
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

  if (!isReady) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center">
        <div className="w-8 h-8 rounded-md bg-[var(--accent-primary-container)] animate-pulse mb-3" />
        <span className="text-xs text-[var(--text-muted)]">Loading settings…</span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[720px] mx-auto px-4 py-6 flex flex-col gap-6">
      {/* Title */}
      <div className="pb-4 border-b border-[var(--border-hairline)]/40">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
          Settings &amp; backups
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Manage your daily revision capacity, visual theme, and local browser data.
        </p>
      </div>

      {/* Review Cadence Settings */}
      <section className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Daily review quota</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            The target number of due problems presented on your Today screen each morning.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="number"
            min={1}
            max={50}
            value={dailyCap}
            aria-label="Daily quota, 1 to 50 problems"
            aria-invalid={!validCap}
            onChange={e => setDraftCap(e.target.value)}
            className="w-24 px-3 py-1.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <span className="text-xs text-[var(--text-muted)]">problems per day (1–50)</span>
          <button
            onClick={handleSaveDailyCap}
            disabled={!validCap}
            className="px-3.5 py-1.5 rounded bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            {savedNotice ? 'Saved!' : 'Save changes'}
          </button>
        </div>
      </section>

      {/* Appearance Settings */}
      <section className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Appearance</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Select light, dark, or system preference.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(['system', 'light', 'dark'] as const).map(mode => (
            <button
              key={mode}
              onClick={() => setTheme(mode)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors capitalize border ${
                theme === mode
                  ? 'bg-[var(--accent-primary-container)] text-white border-[var(--accent-primary-container)] shadow-xs'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </section>

      {/* Backup and Restore */}
      <section className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Data backups</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Browsers can clear IndexedDB when storage is tight. Export a JSON backup to keep your schedule safe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleExportBackup}
            className="px-3.5 py-2 rounded-md bg-[var(--bg-surface-low)] hover:bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] font-medium flex items-center gap-2 transition-colors shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]">file_download</span>
            <span>Export backup (JSON)</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-md bg-[var(--bg-surface-low)] hover:bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] font-medium flex items-center gap-2 transition-colors shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]">file_upload</span>
            <span>Import backup (JSON)</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {importStatus && (
          <div
            className={`p-2.5 rounded border text-xs font-medium ${
              importStatus.isError
                ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                : 'bg-[var(--bg-surface-low)] border-[var(--border-hairline)] text-[var(--accent-primary)]'
            }`}
          >
            {importStatus.text}
          </div>
        )}

        {/* HIGH fix: Confirmation dialog shown before any data is replaced */}
        {restorePreview && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-dialog-title"
            className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-3"
          >
            <div className="flex items-start gap-2">
              <span className="material-symbols-outlined text-[20px] text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                warning
              </span>
              <div>
                <p id="restore-dialog-title" className="text-xs font-semibold text-[var(--text-primary)]">
                  Replace your current data?
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                  This backup contains{' '}
                  <strong>{restorePreview.problemCount} problems</strong>,{' '}
                  <strong>{restorePreview.scheduleCount} schedules</strong>, and{' '}
                  <strong>{restorePreview.reviewCount} review records</strong>. Your existing data
                  will be permanently replaced.
                </p>
                {restorePreview.legacyDailyCap !== undefined && (
                  <label className="mt-2.5 flex items-start gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clampLegacyCap}
                      onChange={e => setClampLegacyCap(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      This backup has a daily quota of{' '}
                      <strong>{restorePreview.legacyDailyCap}</strong> (above the current max of 50).
                      Clamp it to <strong>50</strong> and restore.
                    </span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleConfirmRestore}
                disabled={
                  isRestoring ||
                  (restorePreview.legacyDailyCap !== undefined && !clampLegacyCap)
                }
                className="px-3.5 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {isRestoring ? 'Restoring…' : 'Yes, replace my data'}
              </button>
              <button
                onClick={() => {
                  setClampLegacyCap(false);
                  setRestorePreview(null);
                }}
                disabled={isRestoring}
                className="px-3.5 py-1.5 rounded bg-[var(--bg-surface-low)] text-xs text-[var(--text-muted)] border border-[var(--border-hairline)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Danger Zone: Clear Data */}
      <section className="p-5 rounded-xl bg-[var(--bg-surface)] border border-red-500/20 shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-red-600 dark:text-red-400">Danger zone</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Permanently delete all problems, reviews, and scheduling history from this browser.
          </p>
        </div>

        {!confirmReset ? (
          <button
            onClick={() => setConfirmReset(true)}
            className="px-3.5 py-1.5 rounded-md bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/30 text-xs font-medium transition-colors"
          >
            Delete all data
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs text-red-600 font-semibold">Are you sure?</span>
            <button
              onClick={handleResetData}
              className="px-3 py-1 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
            >
              Yes, delete everything
            </button>
            <button
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1 rounded bg-[var(--bg-surface-low)] text-xs text-[var(--text-muted)] border border-[var(--border-hairline)]"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}


