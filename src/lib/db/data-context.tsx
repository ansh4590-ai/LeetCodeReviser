'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { IndexedDBDataService } from './indexed-db';
import {
  DataService,
  Problem,
  ProblemNoteDraft,
  UserProblem,
  Review,
  Settings,
  DEFAULT_SETTINGS,
  Rating,
  UndoRatingPayload,
  ParsedProblem,
  ExportData,
  ImportResult,
  StaleRatingError,
  StaleNoteError,
} from '../types';
import { getLocalToday } from '../scheduler';

export interface SavedNoteDraft {
  draft: ProblemNoteDraft;
  expectedUpdatedAt?: string;
}

interface DataContextType {
  service: DataService;
  isReady: boolean;
  storageError: string | null;
  retryLoad: () => void;
  problems: Problem[];
  userProblems: UserProblem[];
  reviews: Review[];
  settings: Settings;
  noteDrafts: Record<string, SavedNoteDraft>;
  setNoteDraft: (problemId: string, value: SavedNoteDraft | null) => void;
  clearNoteDraft: (problemId: string) => void;
  refresh: () => Promise<void>;
  rateProblem: (userProblem: UserProblem, rating: Rating) => Promise<UndoRatingPayload>;
  undoRating: (payload: UndoRatingPayload) => Promise<void>;
  saveProblemNote: (
    problemId: string,
    draft: ProblemNoteDraft,
    expectedUpdatedAt?: string
  ) => Promise<void>;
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
  const [noteDrafts, setNoteDrafts] = useState<Record<string, SavedNoteDraft>>({});

  const setNoteDraft = useCallback((problemId: string, value: SavedNoteDraft | null) => {
    setNoteDrafts(prev => {
      if (value === null) {
        if (!(problemId in prev)) return prev;
        const next = { ...prev };
        delete next[problemId];
        return next;
      }
      return { ...prev, [problemId]: value };
    });
  }, []);

  const clearNoteDraft = useCallback(
    (problemId: string) => {
      setNoteDraft(problemId, null);
    },
    [setNoteDraft]
  );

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
   * Atomically reads the latest schedule inside IndexedDB, rejects stale ratings
   * (refreshing once here so callers never double-refresh), and writes both records.
   */
  const rateProblem = useCallback(
    async (up: UserProblem, rating: Rating): Promise<UndoRatingPayload> => {
      try {
        const { previous, updated, review } = await service.rateProblemAtomic(
          up.problemId,
          rating,
          getLocalToday(),
          {
            reviewCount: up.reviewCount,
            lastReviewedAt: up.lastReviewedAt,
          }
        );
        await refresh();
        return {
          problemId: up.problemId,
          rating,
          previous,
          applied: {
            reviewCount: updated.reviewCount,
            lastReviewedAt: updated.lastReviewedAt,
          },
          reviewId: review.id,
        };
      } catch (err) {
        if (err instanceof StaleRatingError) {
          await refresh();
        }
        throw err;
      }
    },
    [service, refresh]
  );

  const undoRating = useCallback(
    async (payload: UndoRatingPayload): Promise<void> => {
      try {
        await service.undoRatingAtomic(payload);
      } catch (err) {
        if (err instanceof StaleRatingError) {
          await refresh();
        }
        throw err;
      }
      await refresh();
    },
    [service, refresh]
  );

  const saveProblemNote = useCallback(
    async (
      problemId: string,
      draft: ProblemNoteDraft,
      expectedUpdatedAt?: string
    ): Promise<void> => {
      try {
        await service.updateProblemNote(problemId, draft, expectedUpdatedAt);
      } catch (err) {
        if (err instanceof StaleNoteError) {
          await refresh();
        }
        throw err;
      }
      clearNoteDraft(problemId);
      await refresh();
    },
    [service, refresh, clearNoteDraft]
  );

  /**
   * Filter against the saved library and schedule only new problems inside one transaction.
   */
  const saveImports = useCallback(
    async (parsed: ParsedProblem[], reviewsPerDay: number, newestFirst: boolean): Promise<ImportResult> => {
      const result = await service.insertNewProblems(parsed, { reviewsPerDay, newestFirst });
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
      setNoteDrafts({});
      await refresh();
    },
    [service, refresh]
  );

  const resetAllData = useCallback(async () => {
    await service.deleteAllData();
    setNoteDrafts({});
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
        noteDrafts,
        setNoteDraft,
        clearNoteDraft,
        refresh,
        rateProblem,
        undoRating,
        saveProblemNote,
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
