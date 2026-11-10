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

export class IndexedDBDataService implements DataService {
  private dbPromise: Promise<IDBPDatabase<ReviserDB>> | null = null;

  private async getDB(): Promise<IDBPDatabase<ReviserDB>> {
    if (typeof window === 'undefined') {
      throw new Error('IndexedDB is only accessible in the browser');
    }

    if (!this.dbPromise) {
      this.dbPromise = openDB<ReviserDB>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          // Problems store
          if (!db.objectStoreNames.contains('problems')) {
            const problemStore = db.createObjectStore('problems', { keyPath: 'id' });
            problemStore.createIndex('by-number', 'number', { unique: false });
          }

          // User problems store
          if (!db.objectStoreNames.contains('userProblems')) {
            const upStore = db.createObjectStore('userProblems', { keyPath: 'id' });
            upStore.createIndex('by-dueDate', 'dueDate', { unique: false });
          }

          // Reviews store
          if (!db.objectStoreNames.contains('reviews')) {
            const reviewStore = db.createObjectStore('reviews', { keyPath: 'id' });
            reviewStore.createIndex('by-reviewedAt', 'reviewedAt', { unique: false });
          }

          // Settings store
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings');
          }
        },
      });
    }

    return this.dbPromise;
  }

  // Problems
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

  // User problems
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

  // Reviews
  async getAllReviews(): Promise<Review[]> {
    const db = await this.getDB();
    return db.getAll('reviews');
  }

  async addReview(review: Review): Promise<void> {
    const db = await this.getDB();
    await db.put('reviews', review);
  }

  // Settings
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

  // Bulk operations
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

  async importAllData(data: ExportData): Promise<void> {
    if (!data || data.version !== 1) {
      throw new Error('Unsupported backup file format or version');
    }

    const db = await this.getDB();
    const tx = db.transaction(['problems', 'userProblems', 'reviews', 'settings'], 'readwrite');

    await tx.objectStore('problems').clear();
    await tx.objectStore('userProblems').clear();
    await tx.objectStore('reviews').clear();

    for (const p of data.problems || []) {
      await tx.objectStore('problems').put(p);
    }
    for (const up of data.userProblems || []) {
      await tx.objectStore('userProblems').put(up);
    }
    for (const r of data.reviews || []) {
      await tx.objectStore('reviews').put(r);
    }

    if (data.settings) {
      await tx.objectStore('settings').put(data.settings, 'current');
    }

    await tx.done;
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

