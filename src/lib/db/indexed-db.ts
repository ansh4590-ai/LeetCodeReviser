import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { applyRating, selectNewProblems, spreadImports, isSnapshotCurrent } from '../scheduler';
import {
  DataService,
  ParsedProblem,
  ImportOptions,
  ImportResult,
  Problem,
  ProblemNote,
  ProblemNoteDraft,
  UserProblem,
  Review,
  Rating,
  RatingSnapshot,
  UndoRatingPayload,
  Settings,
  DEFAULT_SETTINGS,
  INTERVALS,
  MAX_NOTE_TEXT_LENGTH,
  MAX_COMPLEXITY_LENGTH,
  ExportData,
  StaleRatingError,
  StaleNoteError,
  LegacyDailyCapError,
  isValidProblemNumber,
} from '../types';

export { StaleRatingError, StaleNoteError, LegacyDailyCapError };

interface ReviserDB extends DBSchema {
  problems: {
    key: string;
    value: Problem;
    indexes: { 'by-number': number };
  };
  userProblems: {
    key: string;
    value: UserProblem;
    indexes: { 'by-dueDate': string };
  };
  reviews: {
    key: string;
    value: Review;
    indexes: { 'by-reviewedAt': string };
  };
  settings: {
    key: string;
    value: Settings;
  };
}

const DB_NAME = 'reviser-db';
const DB_VERSION = 1;

// ─── Validation helpers ──────────────────────────────────────────────────────

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTime(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value[10] === 'T' &&
    validDate(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value))
  );
}

function validStep(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < INTERVALS.length;
}

function validRating(value: unknown): value is Rating {
  return value === 'easy' || value === 'hard' || value === 'forgot';
}

function isValidProblem(p: unknown): p is Problem {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    !!o.id.trim() &&
    typeof o.title === 'string' &&
    !!o.title.trim() &&
    (o.number === undefined || isValidProblemNumber(o.number)) &&
    (o.slug === undefined || (typeof o.slug === 'string' && !!o.slug.trim())) &&
    (o.url === undefined ||
      (typeof o.url === 'string' && /^https:\/\/(www\.)?leetcode\.com\//i.test(o.url))) &&
    (o.difficulty === undefined ||
      (typeof o.difficulty === 'string' && ['Easy', 'Medium', 'Hard'].includes(o.difficulty))) &&
    (o.topics === undefined || (Array.isArray(o.topics) && o.topics.every(t => typeof t === 'string')))
  );
}

function isValidProblemNote(n: unknown): n is ProblemNote {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return false;
  const o = n as Record<string, unknown>;
  return (
    typeof o.intuition === 'string' &&
    o.intuition.length <= MAX_NOTE_TEXT_LENGTH &&
    typeof o.mistakes === 'string' &&
    o.mistakes.length <= MAX_NOTE_TEXT_LENGTH &&
    typeof o.complexity === 'string' &&
    o.complexity.length <= MAX_COMPLEXITY_LENGTH &&
    validTime(o.updatedAt)
  );
}

function isValidUserProblem(u: unknown): u is UserProblem {
  if (!u || typeof u !== 'object') return false;
  const o = u as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.problemId === 'string' &&
    o.id === o.problemId &&
    validStep(o.step) &&
    validDate(o.dueDate) &&
    Number.isSafeInteger(o.reviewCount) &&
    Number(o.reviewCount) >= 0 &&
    validTime(o.importedAt) &&
    (o.lastRating === undefined || validRating(o.lastRating)) &&
    (o.lastReviewedAt === undefined || validTime(o.lastReviewedAt)) &&
    (o.note === undefined || isValidProblemNote(o.note))
  );
}

function isValidReview(r: unknown): r is Review {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.problemId === 'string' &&
    !!o.id.trim() &&
    validRating(o.rating) &&
    validStep(o.previousStep) &&
    validStep(o.newStep) &&
    validTime(o.reviewedAt)
  );
}

export interface ValidateBackupOptions {
  /** When true, permits safe-integer settings.dailyCap > 50 so callers can offer an explicit correction. */
  allowLegacyDailyCap?: boolean;
}

export function validateBackup(
  data: unknown,
  options: ValidateBackupOptions = {}
): asserts data is ExportData {
  if (!data || typeof data !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  const d = data as Record<string, unknown>;

  if (d.version !== 1) {
    throw new Error(
      `Unsupported backup version "${d.version}". Only version 1 is supported.`
    );
  }
  if (!Array.isArray(d.problems)) {
    throw new Error('Backup is missing the "problems" array.');
  }
  if (!Array.isArray(d.userProblems)) {
    throw new Error('Backup is missing the "userProblems" array.');
  }
  if (!Array.isArray(d.reviews)) {
    throw new Error('Backup is missing the "reviews" array.');
  }

  const settings = d.settings as Partial<Settings> | undefined;
  const hasValidCapBase =
    !!settings &&
    typeof settings.dailyCap === 'number' &&
    Number.isSafeInteger(settings.dailyCap) &&
    settings.dailyCap >= 1;

  if (
    !settings ||
    !hasValidCapBase ||
    !['system', 'dark', 'light'].includes(settings.theme ?? '') ||
    !Array.isArray(settings.intervals) ||
    settings.intervals.length !== INTERVALS.length ||
    !settings.intervals.every(n => Number.isSafeInteger(n) && n > 0)
  ) {
    throw new Error('Invalid settings. Check the daily quota (1–50), theme and intervals.');
  }

  // Validate all records and references first so corrupt backups never trigger the legacy-quota correction prompt.
  const badProblem = d.problems.findIndex(p => !isValidProblem(p));
  if (badProblem !== -1) {
    throw new Error(`"problems[${badProblem}]" has invalid problem data.`);
  }
  const badUp = d.userProblems.findIndex(u => !isValidUserProblem(u));
  if (badUp !== -1) {
    throw new Error(
      `"userProblems[${badUp}]" has invalid schedule data. Check the step (0–6), dates and review count.`
    );
  }
  const badRev = d.reviews.findIndex(r => !isValidReview(r));
  if (badRev !== -1) {
    throw new Error(`"reviews[${badRev}]" has invalid review data.`);
  }
  const ids = new Set(d.problems.map((p: Problem) => p.id));
  const scheduled = new Set(d.userProblems.map((u: UserProblem) => u.problemId));
  if (
    ids.size !== d.problems.length ||
    scheduled.size !== d.userProblems.length ||
    new Set(d.reviews.map((r: Review) => r.id)).size !== d.reviews.length
  ) {
    throw new Error('Duplicate record IDs in backup.');
  }
  if (
    scheduled.size !== ids.size ||
    d.userProblems.some((u: UserProblem) => !ids.has(u.problemId)) ||
    d.reviews.some((r: Review) => !ids.has(r.problemId))
  ) {
    throw new Error('The backup contains a missing problem or schedule.');
  }

  if (settings.dailyCap! > 50 && !options.allowLegacyDailyCap) {
    throw new LegacyDailyCapError(settings.dailyCap!);
  }
}

/**
 * Clamps an otherwise-valid legacy backup's dailyCap (> 50) to 50 and strictly
 * revalidates the corrected copy under default rules before it can be restored.
 */
export function clampLegacyDailyCapAndValidate(data: unknown): ExportData {
  validateBackup(data, { allowLegacyDailyCap: true });
  const corrected: ExportData = {
    ...data,
    settings: {
      ...data.settings,
      dailyCap: Math.min(50, data.settings.dailyCap),
    },
  };
  validateBackup(corrected);
  return corrected;
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class IndexedDBDataService implements DataService {
  private dbPromise: Promise<IDBPDatabase<ReviserDB>> | null = null;

  protected async getDB(): Promise<IDBPDatabase<ReviserDB>> {
    if (typeof window === 'undefined') {
      throw new Error('IndexedDB is only accessible in the browser');
    }

    if (!this.dbPromise) {
      this.dbPromise = openDB<ReviserDB>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('problems')) {
            const problemStore = db.createObjectStore('problems', { keyPath: 'id' });
            problemStore.createIndex('by-number', 'number', { unique: false });
          }
          if (!db.objectStoreNames.contains('userProblems')) {
            const upStore = db.createObjectStore('userProblems', { keyPath: 'id' });
            upStore.createIndex('by-dueDate', 'dueDate', { unique: false });
          }
          if (!db.objectStoreNames.contains('reviews')) {
            const reviewStore = db.createObjectStore('reviews', { keyPath: 'id' });
            reviewStore.createIndex('by-reviewedAt', 'reviewedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings');
          }
        },
      });
    }

    return this.dbPromise;
  }

  // ── Problems ──────────────────────────────────────────────────────────────

  async getAllProblems(): Promise<Problem[]> {
    const db = await this.getDB();
    return db.getAll('problems');
  }

  async getProblem(id: string): Promise<Problem | undefined> {
    const db = await this.getDB();
    return db.get('problems', id);
  }

  async upsertProblem(problem: Problem): Promise<void> {
    const db = await this.getDB();
    await db.put('problems', problem);
  }

  async upsertProblems(problems: Problem[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction('problems', 'readwrite');
    for (const p of problems) {
      await tx.store.put(p);
    }
    await tx.done;
  }

  // ── User problems ─────────────────────────────────────────────────────────

  async getAllUserProblems(): Promise<UserProblem[]> {
    const db = await this.getDB();
    return db.getAll('userProblems');
  }

  async getUserProblem(problemId: string): Promise<UserProblem | undefined> {
    const db = await this.getDB();
    return db.get('userProblems', problemId);
  }

  async upsertUserProblem(up: UserProblem): Promise<void> {
    const db = await this.getDB();
    await db.put('userProblems', up);
  }

  async upsertUserProblems(ups: UserProblem[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction('userProblems', 'readwrite');
    for (const up of ups) {
      await tx.store.put(up);
    }
    await tx.done;
  }

  // ── Reviews ───────────────────────────────────────────────────────────────

  async getAllReviews(): Promise<Review[]> {
    const db = await this.getDB();
    return db.getAll('reviews');
  }

  async addReview(review: Review): Promise<void> {
    const db = await this.getDB();
    await db.put('reviews', review);
  }

  /**
   * Reads the latest schedule inside a single readwrite transaction, rejects stale
   * ratings with StaleRatingError (handling tx.done rejection cleanly so abort never
   * leaks an unhandled AbortError), and atomically writes schedule + review log.
   */
  async rateProblemAtomic(
    problemId: string,
    rating: Rating,
    todayStr: string,
    expected: RatingSnapshot
  ): Promise<{ previous: UndoRatingPayload['previous']; updated: UserProblem; review: Review }> {
    const db = await this.getDB();
    const tx = db.transaction(['userProblems', 'reviews'], 'readwrite');
    // Attach rejection handler immediately so calling tx.abort() never triggers an unhandled AbortError.
    const donePromise = tx.done.catch(err => err);

    const userStore = tx.objectStore('userProblems');
    const current = await userStore.get(problemId);

    if (!current) {
      tx.abort();
      await donePromise;
      throw new StaleRatingError('This problem is no longer in your library.');
    }

    if (!isSnapshotCurrent(current, expected)) {
      tx.abort();
      await donePromise;
      throw new StaleRatingError('This problem was already rated in another tab.');
    }

    const previous: UndoRatingPayload['previous'] = {
      step: current.step,
      dueDate: current.dueDate,
      reviewCount: current.reviewCount,
      ...(current.lastRating !== undefined ? { lastRating: current.lastRating } : {}),
      ...(current.lastReviewedAt !== undefined ? { lastReviewedAt: current.lastReviewedAt } : {}),
    };

    const updated = applyRating(current, rating, todayStr);
    const review: Review = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      problemId: current.problemId,
      rating,
      previousStep: current.step,
      newStep: updated.step,
      reviewedAt: new Date().toISOString(),
    };

    try {
      await userStore.put(updated);
      await tx.objectStore('reviews').add(review);
    } catch (writeErr) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted by IndexedDB.
      }
      await donePromise;
      throw writeErr;
    }

    const commitErr = await donePromise;
    if (commitErr) {
      throw commitErr;
    }

    return { previous, updated, review };
  }

  /**
   * Atomically reverts a problem's scheduling fields and removes its Review entry.
   * Rejects with StaleRatingError if another change occurred in the meantime, and
   * preserves any note added or edited after the rating.
   */
  async undoRatingAtomic(payload: UndoRatingPayload): Promise<UserProblem> {
    const db = await this.getDB();
    const tx = db.transaction(['userProblems', 'reviews'], 'readwrite');
    const donePromise = tx.done.catch(err => err);

    const userStore = tx.objectStore('userProblems');
    const reviewStore = tx.objectStore('reviews');

    const [current, existingReview] = await Promise.all([
      userStore.get(payload.problemId),
      reviewStore.get(payload.reviewId),
    ]);

    if (!current || !existingReview || !isSnapshotCurrent(current, payload.applied)) {
      tx.abort();
      await donePromise;
      throw new StaleRatingError('Cannot undo because this problem was updated since that rating.');
    }

    const restored: UserProblem = {
      ...current,
      step: payload.previous.step,
      dueDate: payload.previous.dueDate,
      reviewCount: payload.previous.reviewCount,
    };
    if (payload.previous.lastRating !== undefined) {
      restored.lastRating = payload.previous.lastRating;
    } else {
      delete restored.lastRating;
    }
    if (payload.previous.lastReviewedAt !== undefined) {
      restored.lastReviewedAt = payload.previous.lastReviewedAt;
    } else {
      delete restored.lastReviewedAt;
    }

    try {
      await userStore.put(restored);
      await reviewStore.delete(payload.reviewId);
    } catch (writeErr) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted by IndexedDB.
      }
      await donePromise;
      throw writeErr;
    }

    const commitErr = await donePromise;
    if (commitErr) {
      throw commitErr;
    }

    return restored;
  }

  /**
   * Saves or clears a problem's note in one readwrite transaction without touching
   * any scheduling fields. Rejects with StaleNoteError when another tab updated the note.
   */
  async updateProblemNote(
    problemId: string,
    draft: ProblemNoteDraft,
    expectedUpdatedAt?: string
  ): Promise<UserProblem> {
    const intuition = draft.intuition.trim();
    const mistakes = draft.mistakes.trim();
    const complexity = draft.complexity.trim();

    if (
      intuition.length > MAX_NOTE_TEXT_LENGTH ||
      mistakes.length > MAX_NOTE_TEXT_LENGTH ||
      complexity.length > MAX_COMPLEXITY_LENGTH
    ) {
      throw new Error('Note text exceeds the maximum allowed length.');
    }

    const db = await this.getDB();
    const tx = db.transaction('userProblems', 'readwrite');
    const donePromise = tx.done.catch(err => err);

    const current = await tx.store.get(problemId);
    if (!current) {
      tx.abort();
      await donePromise;
      throw new Error('This problem is no longer in your library.');
    }

    if (current.note?.updatedAt !== expectedUpdatedAt) {
      tx.abort();
      await donePromise;
      throw new StaleNoteError('This note was updated in another tab.');
    }

    const updated: UserProblem = { ...current };
    if (!intuition && !mistakes && !complexity) {
      delete updated.note;
    } else {
      const nowIso = new Date().toISOString();
      const prevIso = current.note?.updatedAt;
      const nextIso =
        prevIso && nowIso <= prevIso
          ? new Date(Date.parse(prevIso) + 1).toISOString()
          : nowIso;
      updated.note = {
        intuition,
        mistakes,
        complexity,
        updatedAt: nextIso,
      };
    }

    try {
      await tx.store.put(updated);
    } catch (writeErr) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted by IndexedDB.
      }
      await donePromise;
      throw writeErr;
    }

    const commitErr = await donePromise;
    if (commitErr) {
      throw commitErr;
    }

    return updated;
  }

  // ── Settings ──────────────────────────────────────────────────────────────

  async getSettings(): Promise<Settings> {
    const db = await this.getDB();
    const settings = await db.get('settings', 'current');
    return settings || DEFAULT_SETTINGS;
  }

  async updateSettings(settings: Partial<Settings>): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction('settings', 'readwrite');
    const current = (await tx.store.get('current')) || DEFAULT_SETTINGS;
    const updated: Settings = { ...current, ...settings };
    await tx.store.put(updated, 'current');
    await tx.done;
  }

  // ── Bulk operations ───────────────────────────────────────────────────────

  async getProblemsCount(): Promise<number> {
    const db = await this.getDB();
    return db.count('userProblems');
  }

  async exportAllData(): Promise<ExportData> {
    const db = await this.getDB();
    const [problems, userProblems, reviews, settings] = await Promise.all([
      db.getAll('problems'),
      db.getAll('userProblems'),
      db.getAll('reviews'),
      this.getSettings(),
    ]);
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      problems,
      userProblems,
      reviews,
      settings,
    };
  }

  /**
   * Validates every record in the backup BEFORE clearing anything.
   * If validation fails, existing data is left completely untouched.
   */
  async importAllData(data: ExportData): Promise<void> {
    validateBackup(data);

    const db = await this.getDB();
    const tx = db.transaction(['problems', 'userProblems', 'reviews', 'settings'], 'readwrite');

    await tx.objectStore('problems').clear();
    await tx.objectStore('userProblems').clear();
    await tx.objectStore('reviews').clear();

    for (const p of data.problems) {
      await tx.objectStore('problems').put(p);
    }
    for (const up of data.userProblems) {
      await tx.objectStore('userProblems').put(up);
    }
    for (const r of data.reviews) {
      await tx.objectStore('reviews').put(r);
    }

    if (data.settings) {
      await tx.objectStore('settings').put(data.settings, 'current');
    }

    await tx.done;
  }

  async insertNewProblems(parsed: ParsedProblem[], options: ImportOptions): Promise<ImportResult> {
    const db = await this.getDB();
    const tx = db.transaction(['problems', 'userProblems'], 'readwrite');
    const library = tx.objectStore('problems');
    const schedules = tx.objectStore('userProblems');
    const fresh = selectNewProblems(parsed, await library.getAll());
    const { problems, userProblems } = spreadImports(
      fresh,
      options.reviewsPerDay,
      options.newestFirst
    );
    await Promise.all([
      ...problems.map(p => library.add(p)),
      ...userProblems.map(u => schedules.add(u)),
      tx.done,
    ]);
    return { inserted: fresh.length, skipped: parsed.length - fresh.length };
  }

  async deleteAllData(): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction(['problems', 'userProblems', 'reviews', 'settings'], 'readwrite');
    await tx.objectStore('problems').clear();
    await tx.objectStore('userProblems').clear();
    await tx.objectStore('reviews').clear();
    await tx.objectStore('settings').clear();
    await tx.done;
  }
}
