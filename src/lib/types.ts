// ─── Core data types for Reviser ───

/** Spaced repetition intervals in days */
export const INTERVALS = [1, 3, 7, 14, 30, 60, 120] as const;

export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type Rating = 'forgot' | 'hard' | 'easy';

export interface Problem {
  id: string; // unique key: problem number or slug
  number?: number;
  slug?: string;
  title: string;
  difficulty?: Difficulty;
  topics?: string[];
  url?: string; // direct leetcode URL if known
}

export interface UserProblem {
  id: string; // matches Problem.id
  problemId: string;
  step: number; // index into INTERVALS (0-6)
  dueDate: string; // ISO date string YYYY-MM-DD
  reviewCount: number;
  lastRating?: Rating;
  lastReviewedAt?: string; // ISO datetime
  importedAt: string; // ISO datetime
}

export interface Review {
  id: string;
  problemId: string;
  rating: Rating;
  previousStep: number;
  newStep: number;
  reviewedAt: string; // ISO datetime
}

export interface Settings {
  dailyCap: number;
  intervals: number[];
  reminderTime?: string; // HH:MM
  theme: 'system' | 'light' | 'dark';
}

export const DEFAULT_SETTINGS: Settings = {
  dailyCap: 5,
  intervals: [...INTERVALS],
  theme: 'system',
};

/** Parsed result from the import parser */
export interface ParsedProblem {
  number?: number;
  slug?: string;
  title: string;
  difficulty?: Difficulty;
  url?: string;
}

export interface ParseResult {
  problems: ParsedProblem[];
  duplicatesRemoved: number;
  totalParsed: number;
}

export interface ImportOptions {
  newestFirst: boolean;
  reviewsPerDay: number;
}

/** What the Today screen needs */
export interface TodayQueue {
  problems: (UserProblem & { problem: Problem })[];
  totalDue: number;
  reviewed: number;
  dailyCap: number;
}

/** Data service abstraction - implemented by IndexedDB (Phase 1) and Supabase (Phase 2) */
export interface DataService {
  // Problems
  getAllProblems(): Promise<Problem[]>;
  getProblem(id: string): Promise<Problem | undefined>;
  upsertProblem(problem: Problem): Promise<void>;
  upsertProblems(problems: Problem[]): Promise<void>;

  // User problems (scheduling state)
  getAllUserProblems(): Promise<UserProblem[]>;
  getUserProblem(problemId: string): Promise<UserProblem | undefined>;
  upsertUserProblem(up: UserProblem): Promise<void>;
  upsertUserProblems(ups: UserProblem[]): Promise<void>;

  // Reviews log
  getAllReviews(): Promise<Review[]>;
  addReview(review: Review): Promise<void>;
  /**
   * Atomically writes an updated UserProblem AND its Review log entry in one transaction.
   * Prevents half-written state if either write fails.
   */
  rateProblemAtomic(updated: UserProblem, review: Review): Promise<void>;

  // Settings
  getSettings(): Promise<Settings>;
  updateSettings(settings: Partial<Settings>): Promise<void>;

  // Bulk operations
  getProblemsCount(): Promise<number>;
  exportAllData(): Promise<ExportData>;
  /**
   * Validates the entire backup structure before touching any existing data.
   * Throws a descriptive error if anything is wrong. Only then clears and writes.
   */
  importAllData(data: ExportData): Promise<void>;
  /**
   * Insert only new problems — those whose id does not already exist.
   * Returns the count of newly inserted records (problems inserted, userProblems inserted).
   * Never overwrites existing UserProblem schedules or review history.
   */
  insertNewProblems(
    problems: Problem[],
    userProblems: UserProblem[]
  ): Promise<{ inserted: number; skipped: number }>;
  deleteAllData(): Promise<void>;
}

/** Summary returned by insertNewProblems / saveImports */
export interface ImportResult {
  inserted: number;
  skipped: number;
}

export interface ExportData {
  version: 1;
  exportedAt: string;
  problems: Problem[];
  userProblems: UserProblem[];
  reviews: Review[];
  settings: Settings;
}

