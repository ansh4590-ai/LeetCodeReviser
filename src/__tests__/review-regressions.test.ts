import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProblems } from '../lib/parser';
import { isSnapshotCurrent, selectNewProblems, spreadImports } from '../lib/scheduler';
import {
  IndexedDBDataService,
  validateBackup,
  clampLegacyDailyCapAndValidate,
  LegacyDailyCapError,
  StaleRatingError,
} from '../lib/db/indexed-db';
import {
  DEFAULT_SETTINGS,
  isValidProblemNumber,
  type ExportData,
  type Review,
  type Settings,
  type UserProblem,
} from '../lib/types';

const today = '2026-12-28';
const numbered = '1. Two Sum Easy';
const link = 'https://leetcode.com/problems/two-sum/';
const parse = (text: string) => parseProblems(text).problems;

function backup(): ExportData {
  return {
    ...spreadImports(parse(numbered), 1, false, today),
    version: 1,
    settings: structuredClone(DEFAULT_SETTINGS),
    exportedAt: new Date().toISOString(),
    reviews: [],
  };
}

/**
 * Minimal transactional in-memory IDB harness that mirrors IndexedDB's readwrite
 * serialization, rollback on tx.abort(), and rejected tx.done AbortError semantics.
 */
function createFakeTransactionalDB(
  initialUserProblems: UserProblem[],
  initialReviews: Review[] = [],
  initialSettings: Settings = structuredClone(DEFAULT_SETTINGS)
) {
  const userProblems = new Map(initialUserProblems.map(u => [u.id, structuredClone(u)]));
  const reviews = new Map(initialReviews.map(r => [r.id, structuredClone(r)]));
  const settings = new Map<string, Settings>([['current', structuredClone(initialSettings)]]);
  let queue: Promise<void> = Promise.resolve();
  let txSeq = 0;

  return {
    getState() {
      return {
        userProblems: Array.from(userProblems.values()),
        reviews: Array.from(reviews.values()),
        settings: settings.get('current'),
      };
    },
    transaction() {
      const id = ++txSeq;
      let release!: () => void;
      const myTurn = queue;
      queue = new Promise<void>(resolve => {
        release = resolve;
      });

      const stagedUserProblems = new Map<string, UserProblem>();
      const stagedReviews = new Map<string, Review>();
      const stagedSettings = new Map<string, Settings>();
      let aborted = false;
      let finished = false;
      let resolveDone!: () => void;
      let rejectDone!: (err: Error) => void;

      const done = new Promise<void>((res, rej) => {
        resolveDone = res;
        rejectDone = rej;
      });

      const finalize = (err?: Error) => {
        if (finished) return;
        finished = true;
        if (!err && !aborted) {
          for (const [k, v] of stagedUserProblems) userProblems.set(k, v);
          for (const [k, v] of stagedReviews) reviews.set(k, v);
          for (const [k, v] of stagedSettings) settings.set(k, v);
          resolveDone();
        } else {
          const abortErr = err ?? Object.assign(new Error(`Transaction ${id} aborted`), { name: 'AbortError' });
          rejectDone(abortErr);
        }
        release();
      };

      let pendingWrites = 0;
      let commitTimer: ReturnType<typeof setImmediate> | null = null;
      const scheduleAutoCommit = () => {
        if (aborted || finished) return;
        if (commitTimer) clearImmediate(commitTimer);
        commitTimer = setImmediate(() => {
          if (pendingWrites === 0 && !aborted && !finished) {
            finalize();
          }
        });
      };

      const settingsStore = {
        async get(key: string) {
          await myTurn;
          if (aborted) throw new Error('Transaction aborted');
          scheduleAutoCommit();
          const value = stagedSettings.get(key) ?? settings.get(key);
          return value ? structuredClone(value) : undefined;
        },
        async put(value: Settings, key: string) {
          await myTurn;
          if (aborted) throw new Error('Transaction aborted');
          pendingWrites++;
          stagedSettings.set(key, structuredClone(value));
          pendingWrites--;
          scheduleAutoCommit();
        },
      };

      return {
        done,
        store: settingsStore,
        abort() {
          if (finished || aborted) return;
          aborted = true;
          stagedUserProblems.clear();
          stagedReviews.clear();
          stagedSettings.clear();
          if (commitTimer) clearImmediate(commitTimer);
          finalize();
        },
        objectStore(name: 'userProblems' | 'reviews' | 'settings') {
          if (name === 'settings') {
            return settingsStore;
          }
          if (name === 'userProblems') {
            return {
              async get(key: string) {
                await myTurn;
                if (aborted) throw new Error('Transaction aborted');
                scheduleAutoCommit();
                const value = stagedUserProblems.get(key) ?? userProblems.get(key);
                return value ? structuredClone(value) : undefined;
              },
              async put(value: UserProblem) {
                await myTurn;
                if (aborted) throw new Error('Transaction aborted');
                pendingWrites++;
                stagedUserProblems.set(value.id, structuredClone(value));
                pendingWrites--;
                scheduleAutoCommit();
              },
            };
          }
          return {
            async add(value: Review) {
              await myTurn;
              if (aborted) throw new Error('Transaction aborted');
              if (reviews.has(value.id) || stagedReviews.has(value.id)) {
                const err = Object.assign(new Error('ConstraintError'), { name: 'ConstraintError' });
                finalize(err);
                throw err;
              }
              pendingWrites++;
              stagedReviews.set(value.id, structuredClone(value));
              pendingWrites--;
              scheduleAutoCommit();
            },
          };
        },
      };
    },
  };
}

class TestableIndexedDBService extends IndexedDBDataService {
  constructor(private readonly fakeDb: ReturnType<typeof createFakeTransactionalDB>) {
    super();
  }
  protected override async getDB() {
    return this.fakeDb as unknown as Awaited<ReturnType<IndexedDBDataService['getDB']>>;
  }
}

test('a difficulty after a decimal percentage belongs to the preceding title', () => {
  const items = parse('1. Two Sum\n58.1%\nEasy\n2. Add Two Numbers\n43.5%\nMedium');
  assert.deepEqual(items.map(p => p.difficulty), ['Easy', 'Medium']);
});

test('combined percentage and difficulty lines attach to the preceding problem and never parse as problem #58', () => {
  const items = parse('1. Two Sum\n58.1% Easy\n2. Add Two Numbers\n43.5% Med.\n✓ 100% Hard');
  assert.equal(items.length, 2);
  assert.deepEqual(
    items.map(p => [p.number, p.title, p.difficulty]),
    [
      [1, 'Two Sum', 'Easy'],
      [2, 'Add Two Numbers', 'Medium'],
    ]
  );

  const standalone = parse('58.1% Easy\n71.3% Med.\n48.0% Hard');
  assert.deepEqual(standalone, []);
});

test('relative dates do not stop difficulty lookahead', () => {
  const items = parse('1. Two Sum\nAccepted\n2 months ago\n58.1%\nEasy');
  assert.equal(items.length, 1);
  assert.equal(items[0].difficulty, 'Easy');
});

test('checkmarked next problem cannot leak its difficulty to the previous problem', () => {
  const items = parse('1. Two Sum\n58.1%\n✓ 2. Add Two Numbers\nHard');
  assert.equal(items.length, 2);
  assert.equal(items[0].difficulty, undefined);
  assert.equal(items[1].number, 2);
  assert.equal(items[1].difficulty, 'Hard');
});

test('supports optional # prefix and preserves bullet markers while rejecting 0 and negative numbers', () => {
  const hashItems = parse('#1 Two Sum\n#2. Add Two Numbers 43.5% Med.\n- 3. Longest Substring Easy');
  assert.deepEqual(
    hashItems.map(p => [p.number, p.title, p.difficulty]),
    [
      [1, 'Two Sum', undefined],
      [2, 'Add Two Numbers', 'Medium'],
      [3, 'Longest Substring', 'Easy'],
    ]
  );

  assert.equal(isValidProblemNumber(0), false);
  assert.equal(isValidProblemNumber(-1), false);
  assert.equal(isValidProblemNumber(1), true);

  const invalidNumbers = parse('0. Zero Problem\n#0 Zero Hash\n-1. Two Sum\n#-2. Negative Hash');
  assert.deepEqual(invalidNumbers, []);

  const data = backup();
  assert.throws(() =>
    validateBackup({ ...data, problems: [{ ...data.problems[0], number: 0 }] })
  );
  assert.throws(() =>
    validateBackup({ ...data, problems: [{ ...data.problems[0], number: -1 }] })
  );
});

test('number, URL and title identify the same problem across separate imports', () => {
  for (const [first, second] of [
    [numbered, link],
    [link, numbered],
    [numbered, 'Two Sum'],
  ]) {
    const existing = spreadImports(parse(first), 1, false, today).problems;
    assert.deepEqual(selectNewProblems(parse(second), existing), []);
  }
});

test('existing rows do not consume slots when scheduling a new batch', () => {
  const batch = parse(numbered + '\n2. Add Two Numbers\n3. Longest Substring');
  const fresh = selectNewProblems(batch, backup().problems);
  const { userProblems } = spreadImports(fresh, 1, false, today);
  assert.deepEqual(
    userProblems.map(p => [p.id, p.dueDate]),
    [
      ['2', today],
      ['3', '2026-12-29'],
    ]
  );
});

test('a valid backup survives JSON serialization and validation', () => {
  assert.doesNotThrow(() => validateBackup(JSON.parse(JSON.stringify(backup()))));
});

test('reject invalid steps, impossible dates and broken settings before replacing data', () => {
  const data = backup();
  const original = data.userProblems[0];
  for (const change of [{ step: 99 }, { step: -1 }, { step: 1.5 }, { dueDate: '2026-02-30' }]) {
    assert.throws(() => validateBackup({ ...data, userProblems: [{ ...original, ...change }] }));
  }
  assert.throws(() => validateBackup({ ...data, settings: { ...data.settings, dailyCap: 0 } }));
  assert.throws(() => validateBackup({ ...data, settings: { ...data.settings, dailyCap: -5 } }));
  assert.throws(() => validateBackup({ ...data, settings: { ...data.settings, dailyCap: 12.5 } }));
});

test('legacy dailyCap > 50 requires explicit correction and strict revalidation', () => {
  const data = backup();
  const legacy = { ...data, settings: { ...data.settings, dailyCap: 75 } };

  assert.throws(() => validateBackup(legacy), LegacyDailyCapError);
  assert.doesNotThrow(() => validateBackup(legacy, { allowLegacyDailyCap: true }));

  const corrected = clampLegacyDailyCapAndValidate(legacy);
  assert.equal(corrected.settings.dailyCap, 50);
  assert.doesNotThrow(() => validateBackup(corrected));

  // Corrupt date with legacy dailyCap must still fail immediately as corrupt, not LegacyDailyCapError
  const corruptLegacy = {
    ...legacy,
    userProblems: [{ ...legacy.userProblems[0], dueDate: '2026-02-30' }],
  };
  assert.throws(
    () => validateBackup(corruptLegacy),
    err => !(err instanceof LegacyDailyCapError)
  );
});

test('reject duplicate IDs and schedules without a problem', () => {
  const data = backup();
  assert.throws(() => validateBackup({ ...data, problems: [...data.problems, ...data.problems] }));
  assert.throws(() => validateBackup({ ...data, problems: [] }));
});

test('isSnapshotCurrent detects stale multi-tab review counts and timestamps', () => {
  assert.equal(
    isSnapshotCurrent(
      { reviewCount: 1, lastReviewedAt: '2026-12-28T10:00:00.000Z' },
      { reviewCount: 1, lastReviewedAt: '2026-12-28T10:00:00.000Z' }
    ),
    true
  );
  assert.equal(
    isSnapshotCurrent(
      { reviewCount: 2, lastReviewedAt: '2026-12-28T10:00:05.000Z' },
      { reviewCount: 1, lastReviewedAt: '2026-12-28T10:00:00.000Z' }
    ),
    false
  );
  assert.equal(
    isSnapshotCurrent(
      { reviewCount: 1, lastReviewedAt: '2026-12-28T10:00:05.000Z' },
      { reviewCount: 1, lastReviewedAt: '2026-12-28T10:00:00.000Z' }
    ),
    false
  );
});

test('concurrent IndexedDB rating transactions commit once and abort stale tab without unhandled rejection', async () => {
  const initialUp: UserProblem = {
    id: '516',
    problemId: '516',
    step: 1,
    dueDate: today,
    reviewCount: 0,
    importedAt: new Date(`${today}T08:00:00.000`).toISOString(),
  };

  const fakeDb = createFakeTransactionalDB([initialUp]);
  const svc = new TestableIndexedDBService(fakeDb);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);

  try {
    const snapshot = { reviewCount: 0, lastReviewedAt: undefined };
    const results = await Promise.allSettled([
      svc.rateProblemAtomic('516', 'easy', today, snapshot),
      svc.rateProblemAtomic('516', 'forgot', today, snapshot),
    ]);

    // Give microtasks/setImmediate a tick to surface any stray unhandled AbortError
    await new Promise(resolve => setTimeout(resolve, 25));

    const fulfilled = results.filter(r => r.status === 'fulfilled');
    const rejected = results.filter(r => r.status === 'rejected');

    assert.equal(fulfilled.length, 1, 'exactly one concurrent rating should succeed');
    assert.equal(rejected.length, 1, 'stale rating should reject');
    assert.ok(rejected[0].reason instanceof StaleRatingError);

    const state = fakeDb.getState();
    assert.equal(state.userProblems[0].reviewCount, 1);
    assert.equal(state.reviews.length, 1);
    assert.equal(unhandled.length, 0, 'aborting stale transaction must not leak unhandled rejections');
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('punctuation-only lines like --- are skipped so import -> export -> restore succeeds', () => {
  const parsed = parse('1. Two Sum Easy\n---\n2. Add Two Numbers Medium');
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map(p => [p.number, p.title]), [
    [1, 'Two Sum'],
    [2, 'Add Two Numbers'],
  ]);

  const exported: ExportData = {
    ...spreadImports(parsed, 5, false, today),
    version: 1,
    exportedAt: new Date().toISOString(),
    reviews: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
  assert.doesNotThrow(() => validateBackup(JSON.parse(JSON.stringify(exported))));
});

test('empty numbered line does not consume the next problem as its title', () => {
  const parsed = parse('1.\n2. Add Two Numbers Medium');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].number, 2);
  assert.equal(parsed[0].title, 'Add Two Numbers');
  assert.equal(parsed[0].difficulty, 'Medium');
});

test('concurrent settings updates merge inside one transaction without losing either field', async () => {
  const fakeDb = createFakeTransactionalDB([], [], { ...DEFAULT_SETTINGS, theme: 'light', dailyCap: 5 });
  const svc = new TestableIndexedDBService(fakeDb);

  await Promise.all([
    svc.updateSettings({ theme: 'dark' }),
    svc.updateSettings({ dailyCap: 12 }),
  ]);

  const saved = fakeDb.getState().settings;
  assert.equal(saved?.theme, 'dark');
  assert.equal(saved?.dailyCap, 12);
});
