'use client';

import React, { useState, useRef } from 'react';
import { useData } from '@/lib/db/data-context';
import { useTheme } from '@/components/layout/theme-provider';
import { ExportData } from '@/lib/types';
import { getLocalToday } from '@/lib/scheduler';

export default function SettingsPage() {
  const { isReady, settings, updateSettings, exportBackup, importBackup, resetAllData } = useData();
  const { theme, setTheme } = useTheme();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dailyCap, setDailyCap] = useState<number>(settings.dailyCap || 5);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const handleSaveDailyCap = async () => {
    await updateSettings({ dailyCap });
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
      alert('Failed to export backup file.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setImportStatus('Reading backup file...');
      const text = await file.text();
      const parsed = JSON.parse(text) as ExportData;

      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.problems)) {
        throw new Error('Invalid or corrupted backup JSON file.');
      }

      await importBackup(parsed);
      setImportStatus(`Successfully restored ${parsed.problems.length} problems!`);
      setTimeout(() => setImportStatus(null), 3000);
    } catch (err) {
      console.error('Failed to import backup', err);
      setImportStatus('Error: Invalid backup file format.');
      setTimeout(() => setImportStatus(null), 3500);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetData = async () => {
    await resetAllData();
    setConfirmReset(false);
    alert('All local revision data has been deleted.');
  };

  if (!isReady) {
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 py-16 flex flex-col items-center justify-center">
        <div className="w-8 h-8 rounded-md bg-[var(--accent-primary-container)] animate-pulse mb-3" />
        <span className="text-xs text-[var(--text-muted)]">Loading settings...</span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[720px] mx-auto px-4 py-6 flex flex-col gap-6">
      {/* Title */}
      <div className="pb-4 border-b border-[var(--border-hairline)]/40">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
          Settings & backups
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
            onChange={e => setDailyCap(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-24 px-3 py-1.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <span className="text-xs text-[var(--text-muted)]">problems per day</span>
          <button
            onClick={handleSaveDailyCap}
            className="px-3.5 py-1.5 rounded bg-[var(--accent-primary-container)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium transition-colors"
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

      {/* Backup and Restore (Rule 8) */}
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
          <div className="p-2.5 rounded bg-[var(--bg-surface-low)] border border-[var(--border-hairline)] text-xs text-[var(--accent-primary)] font-medium">
            {importStatus}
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

