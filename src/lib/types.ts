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

export const MAX_NOTE_TEXT_LENGTH = 10_000;
export const MAX_COMPLEXITY_LENGTH = 200;

export interface ProblemNote {
  intuition: string;
  mistakes: string;
  complexity: string;
  updatedAt: string; // ISO datetime
}

export type ProblemNoteDraft = Pick<ProblemNote, 'intuition' | 'mistakes' | 'complexity'>;

export interface UserProblem {
  id: string; // matches Problem.id
  problemId: string;
  step: number; // index into INTERVALS (0-6)
  dueDate: string; // ISO date string YYYY-MM-DD
  reviewCount: number;
  lastRating?: Rating;
  lastReviewedAt?: string; // ISO datetime
  importedAt: string; // ISO datetime
  note?: ProblemNote;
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

/** Shared validation helper kept in types.ts to avoid circular imports between parser and scheduler. */
export function isValidProblemNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Optimistic concurrency snapshot checked inside IndexedDB before recording or undoing a rating. */
export interface RatingSnapshot {
  reviewCount: number;
  lastReviewedAt?: string;
}

/** Snapshot captured when a rating succeeds so Undo can atomically roll it back without touching notes. */
export interface UndoRatingPayload {
  problemId: string;
  rating: Rating;
  previous: Pick<
    UserProblem,
    'step' | 'dueDate' | 'reviewCount' | 'lastRating' | 'lastReviewedAt'
  >;
  applied: RatingSnapshot;
  reviewId: string;
}

/** Thrown when another tab modified a problem's schedule before a rating transaction committed. */
export class StaleRatingError extends Error {
  constructor(message = 'This problem was already rated in another tab.') {
    super(message);
    this.name = 'StaleRatingError';
  }
}

/** Thrown when another tab modified or cleared a problem's note before a save transaction committed. */
export class StaleNoteError extends Error {
  constructor(message = 'This note was updated in another tab.') {
    super(message);
    this.name = 'StaleNoteError';
  }
}

/** Thrown when a backup is otherwise valid except settings.dailyCap exceeds the current max of 50. */
export class LegacyDailyCapError extends Error {
  readonly dailyCap: number;
  constructor(dailyCap: number) {
    super(`Daily quota ${dailyCap} exceeds the current maximum of 50.`);
    this.name = 'LegacyDailyCapError';
    this.dailyCap = dailyCap;
  }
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
   * Atomically reads the latest UserProblem inside one transaction, rejects stale
   * ratings with StaleRatingError, and writes both the updated schedule and Review log.
   */
  rateProblemAtomic(
    problemId: string,
    rating: Rating,
    todayStr: string,
    expected: RatingSnapshot
  ): Promise<{ previous: UndoRatingPayload['previous']; updated: UserProblem; review: Review }>;
  /**
   * Atomically restores scheduling fields and deletes the Review log entry created by
   * the rating, while preserving any problem note edited after the rating.
   */
  undoRatingAtomic(payload: UndoRatingPayload): Promise<UserProblem>;
  /**
   * Updates or clears the problem note inside one readwrite transaction without
   * modifying scheduling state (step, dueDate, reviewCount, lastRating, lastReviewedAt).
   * Rejects with StaleNoteError if another tab changed note.updatedAt since editing began.
   */
  updateProblemNote(
    problemId: string,
    draft: ProblemNoteDraft,
    expectedUpdatedAt?: string
  ): Promise<UserProblem>;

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
  /** Filter against the saved library before allocating dates, in one transaction. */
  insertNewProblems(parsed: ParsedProblem[], options: ImportOptions): Promise<ImportResult>;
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

