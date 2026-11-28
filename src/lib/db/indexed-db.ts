import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  DataService,
  Problem,
  UserProblem,
  Review,
  Settings,
  DEFAULT_SETTINGS,
  ExportData,
} from '../types';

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

function isValidProblem(p: unknown): p is Problem {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return typeof o.id === 'string' && typeof o.title === 'string';
}

function isValidUserProblem(u: unknown): u is UserProblem {
  if (!u || typeof u !== 'object') return false;
  const o = u as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.problemId === 'string' &&
    typeof o.step === 'number' &&
    typeof o.dueDate === 'string' &&
    typeof o.reviewCount === 'number' &&
    typeof o.importedAt === 'string'
  );
}

function isValidReview(r: unknown): r is Review {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.problemId === 'string' &&
    typeof o.rating === 'string' &&
    typeof o.previousStep === 'number' &&
    typeof o.newStep === 'number' &&
    typeof o.reviewedAt === 'string'
  );
}

function validateBackup(data: unknown): asserts data is ExportData {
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

  // Validate every record so a corrupt file is caught before we wipe anything
  const badProblem = (d.problems as unknown[]).findIndex(p => !isValidProblem(p));
  if (badProblem !== -1) {
    throw new Error(`"problems[${badProblem}]" is missing required fields (id, title).`);
  }
  const badUp = (d.userProblems as unknown[]).findIndex(u => !isValidUserProblem(u));
  if (badUp !== -1) {
    throw new Error(
      `"userProblems[${badUp}]" is missing required fields (id, problemId, step, dueDate, reviewCount, importedAt).`
    );
  }
  const badRev = (d.reviews as unknown[]).findIndex(r => !isValidReview(r));
  if (badRev !== -1) {
    throw new Error(
      `"reviews[${badRev}]" is missing required fields (id, problemId, rating, previousStep, newStep, reviewedAt).`
    );
  }
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class IndexedDBDataService implements DataService {
  private dbPromise: Promise<IDBPDatabase<ReviserDB>> | null = null;

  private async getDB(): Promise<IDBPDatabase<ReviserDB>> {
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
   * HIGH: Write updated schedule AND the review log entry in one transaction
   * so neither can succeed without the other.
   */
  async rateProblemAtomic(updated: UserProblem, review: Review): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction(['userProblems', 'reviews'], 'readwrite');
    await tx.objectStore('userProblems').put(updated);
    await tx.objectStore('reviews').put(review);
    await tx.done;
  }

  // ── Settings ──────────────────────────────────────────────────────────────

  async getSettings(): Promise<Settings> {
    const db = await this.getDB();
    const settings = await db.get('settings', 'current');
    return settings || DEFAULT_SETTINGS;
  }

  async updateSettings(settings: Partial<Settings>): Promise<void> {
    const db = await this.getDB();
    const current = await this.getSettings();
    const updated: Settings = { ...current, ...settings };
    await db.put('settings', updated, 'current');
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
   * HIGH: Validates every record in the backup BEFORE clearing anything.
   * If validation fails, existing data is left completely untouched.
   * Only after successful validation does it open a write transaction.
   */
  async importAllData(data: ExportData): Promise<void> {
    // This throws with a descriptive message if anything is wrong.
    // No write has happened yet, so existing data is safe.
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

  /**
   * HIGH: Insert only NEW problems. Problems whose id already exists in
   * userProblems are skipped so existing schedules and history are preserved.
   * All inserts happen in one transaction.
   */
  async insertNewProblems(
    problems: Problem[],
    userProblems: UserProblem[]
  ): Promise<{ inserted: number; skipped: number }> {
    const db = await this.getDB();

    // Read existing ids outside the write transaction (read-only is cheaper)
    const existingIds = new Set((await db.getAll('userProblems')).map(u => u.id));

    const newProblems = problems.filter(p => !existingIds.has(p.id));
    const newUserProblems = userProblems.filter(u => !existingIds.has(u.id));
    const skipped = userProblems.length - newUserProblems.length;

    if (newProblems.length === 0) {
      return { inserted: 0, skipped };
    }

    const tx = db.transaction(['problems', 'userProblems'], 'readwrite');
    for (const p of newProblems) {
      await tx.objectStore('problems').put(p);
    }
    for (const u of newUserProblems) {
      await tx.objectStore('userProblems').put(u);
    }
    await tx.done;

    return { inserted: newUserProblems.length, skipped };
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
