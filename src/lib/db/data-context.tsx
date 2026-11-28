'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { IndexedDBDataService } from './indexed-db';
import {
  DataService,
  Problem,
  UserProblem,
  Review,
  Settings,
  DEFAULT_SETTINGS,
  Rating,
  ParsedProblem,
  ExportData,
  ImportResult,
} from '../types';
import { applyRating, spreadImports, getLocalToday } from '../scheduler';

interface DataContextType {
  service: DataService;
  isReady: boolean;
  storageError: string | null;
  retryLoad: () => void;
  problems: Problem[];
  userProblems: UserProblem[];
  reviews: Review[];
  settings: Settings;
  refresh: () => Promise<void>;
  rateProblem: (userProblem: UserProblem, rating: Rating) => Promise<void>;
  /**
   * Saves imported problems, skipping those that already exist.
   * Returns inserted/skipped counts so the UI can show an informative message.
   */
  saveImports: (
    parsed: ParsedProblem[],
    reviewsPerDay: number,
    newestFirst: boolean
  ) => Promise<ImportResult>;
  updateSettings: (settings: Partial<Settings>) => Promise<void>;
  exportBackup: () => Promise<ExportData>;
  importBackup: (data: ExportData) => Promise<void>;
  resetAllData: () => Promise<void>;
}

const DataContext = createContext<DataContextType | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [service] = useState<DataService>(() => new IndexedDBDataService());
  const [isReady, setIsReady] = useState<boolean>(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [userProblems, setUserProblems] = useState<UserProblem[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const refresh = useCallback(async () => {
    try {
      const [probs, ups, revs, sets] = await Promise.all([
        service.getAllProblems(),
        service.getAllUserProblems(),
        service.getAllReviews(),
        service.getSettings(),
      ]);
      setProblems(probs);
      setUserProblems(ups);
      setReviews(revs);
      setSettings(sets);
      // Clear any previous error on successful read
      setStorageError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Failed to load data from IndexedDB:', err);
      // Surface the error to the UI; do NOT mark ready so we show an error state
      setStorageError(msg);
    }
  }, [service]);

  const load = useCallback(async () => {
    setIsReady(false);
    setStorageError(null);
    try {
      await refresh();
    } finally {
      setIsReady(true);
    }
  }, [refresh]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await load();
      if (!mounted) return;
    })();
    return () => {
      mounted = false;
    };
  }, [load]);

  /**
   * HIGH: Use atomic write (schedule + review log in one transaction).
   */
  const rateProblem = useCallback(
    async (up: UserProblem, rating: Rating) => {
      const updated = applyRating(up, rating, getLocalToday());
      const review: Review = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        problemId: up.problemId,
        rating,
        previousStep: up.step,
        newStep: updated.step,
        reviewedAt: new Date().toISOString(),
      };
      // Single atomic write — both succeed or both fail
      await service.rateProblemAtomic(updated, review);
      await refresh();
    },
    [service, refresh]
  );

  /**
   * HIGH: Skip problems that already exist. Never overwrites existing schedules.
   */
  const saveImports = useCallback(
    async (parsed: ParsedProblem[], reviewsPerDay: number, newestFirst: boolean): Promise<ImportResult> => {
      const { problems: newProbs, userProblems: newUps } = spreadImports(
        parsed,
        reviewsPerDay,
        newestFirst,
        getLocalToday()
      );

      const result = await service.insertNewProblems(newProbs, newUps);
      await refresh();
      return result;
    },
    [service, refresh]
  );

  const handleUpdateSettings = useCallback(
    async (newSettings: Partial<Settings>) => {
      await service.updateSettings(newSettings);
      await refresh();
    },
    [service, refresh]
  );

  const exportBackup = useCallback(async (): Promise<ExportData> => {
    return service.exportAllData();
  }, [service]);

  const importBackup = useCallback(
    async (data: ExportData) => {
      await service.importAllData(data);
      await refresh();
    },
    [service, refresh]
  );

  const resetAllData = useCallback(async () => {
    await service.deleteAllData();
    await refresh();
  }, [service, refresh]);

  return (
    <DataContext.Provider
      value={{
        service,
        isReady,
        storageError,
        retryLoad: load,
        problems,
        userProblems,
        reviews,
        settings,
        refresh,
        rateProblem,
        saveImports,
        updateSettings: handleUpdateSettings,
        exportBackup,
        importBackup,
        resetAllData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextType {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
}
