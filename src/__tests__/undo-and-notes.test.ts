import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IndexedDBDataService,
  validateBackup,
  StaleRatingError,
  StaleNoteError,
} from '../lib/db/indexed-db';
import { spreadImports } from '../lib/scheduler';
import { parseProblems } from '../lib/parser';
import {
  DEFAULT_SETTINGS,
  MAX_COMPLEXITY_LENGTH,
  MAX_NOTE_TEXT_LENGTH,
  type ExportData,
  type Review,
  type UndoRatingPayload,
  type UserProblem,
} from '../lib/types';

const today = '2026-12-28';

function createFakeDB(initialUserProblems: UserProblem[], initialReviews: Review[] = []) {
  const userProblems = new Map(initialUserProblems.map(u => [u.id, structuredClone(u)]));
  const reviews = new Map(initialReviews.map(r => [r.id, structuredClone(r)]));
  let queue: Promise<void> = Promise.resolve();
  let txSeq = 0;

  return {
    getState() {
      return {
        userProblems: Array.from(userProblems.values()),
        reviews: Array.from(reviews.values()),
      };
    },
    transaction(stores: string | string[]) {
      const storeList = Array.isArray(stores) ? stores : [stores];
      const id = ++txSeq;
      let release!: () => void;
      const myTurn = queue;
      queue = new Promise<void>(resolve => {
        release = resolve;
      });

      const stagedUserProblems = new Map<string, UserProblem>();
      const stagedReviews = new Map<string, Review>();
      const deletedReviews = new Set<string>();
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
          for (const k of deletedReviews) reviews.delete(k);
          for (const [k, v] of stagedReviews) reviews.set(k, v);
          resolveDone();
        } else {
          const abortErr =
            err ?? Object.assign(new Error(`Transaction ${id} aborted`), { name: 'AbortError' });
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
          if (pendingWrites === 0 && !aborted && !finished) finalize();
        });
      };

      const userStore = {
        async get(key: string) {
          await myTurn;
          if (aborted) throw new Error('Transaction aborted');
          scheduleAutoCommit();
          const val = stagedUserProblems.get(key) ?? userProblems.get(key);
          return val ? structuredClone(val) : undefined;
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

      const reviewStore = {
        async get(key: string) {
          await myTurn;
          if (aborted) throw new Error('Transaction aborted');
          scheduleAutoCommit();
          if (deletedReviews.has(key)) return undefined;
          const val = stagedReviews.get(key) ?? reviews.get(key);
          return val ? structuredClone(val) : undefined;
        },
        async add(value: Review) {
          await myTurn;
          if (aborted) throw new Error('Transaction aborted');
          if ((!deletedReviews.has(value.id) && reviews.has(value.id)) || stagedReviews.has(value.id)) {
            const err = Object.assign(new Error('ConstraintError'), { name: 'ConstraintError' });
            finalize(err);
            throw err;
          }
          pendingWrites++;
          stagedReviews.set(value.id, structuredClone(value));
          deletedReviews.delete(value.id);
          pendingWrites--;
          scheduleAutoCommit();
        },
        async delete(key: string) {
          await myTurn;
          if (aborted) throw new Error('Transaction aborted');
          pendingWrites++;
          stagedReviews.delete(key);
          deletedReviews.add(key);
          pendingWrites--;
          scheduleAutoCommit();
        },
      };

      return {
        done,
        store: storeList[0] === 'reviews' ? reviewStore : userStore,
        abort() {
          if (finished || aborted) return;
          aborted = true;
          stagedUserProblems.clear();
          stagedReviews.clear();
          deletedReviews.clear();
          if (commitTimer) clearImmediate(commitTimer);
          finalize();
        },
        objectStore(name: 'userProblems' | 'reviews') {
          return name === 'reviews' ? reviewStore : userStore;
        },
      };
    },
  };
}

class TestableService extends IndexedDBDataService {
  constructor(private readonly fakeDb: ReturnType<typeof createFakeDB>) {
    super();
  }
  protected override async getDB() {
    return this.fakeDb as unknown as Awaited<ReturnType<IndexedDBDataService['getDB']>>;
  }
}

function makeProblem(id = '516'): UserProblem {
  return {
    id,
    problemId: id,
    step: 1,
    dueDate: today,
    reviewCount: 0,
    importedAt: new Date(`${today}T08:00:00.000`).toISOString(),
  };
}

function makeBackup(userProblemsOverride?: UserProblem[]): ExportData {
  const base = spreadImports(parseProblems('516. Longest Palindromic Subsequence Medium').problems, 1, false, today);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    problems: base.problems,
    userProblems: userProblemsOverride ?? base.userProblems,
    reviews: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

test('undoRatingAtomic restores previous schedule, removes review log, and leaves no unhandled rejections', async () => {
  const fakeDb = createFakeDB([makeProblem('516')]);
  const svc = new TestableService(fakeDb);

  const { previous, updated, review } = await svc.rateProblemAtomic('516', 'easy', today, {
    reviewCount: 0,
    lastReviewedAt: undefined,
  });

  const payload: UndoRatingPayload = {
    problemId: '516',
    rating: 'easy',
    previous,
    applied: { reviewCount: updated.reviewCount, lastReviewedAt: updated.lastReviewedAt },
    reviewId: review.id,
  };

  assert.equal(fakeDb.getState().userProblems[0].reviewCount, 1);
  assert.equal(fakeDb.getState().reviews.length, 1);

  const restored = await svc.undoRatingAtomic(payload);
  assert.equal(restored.step, 1);
  assert.equal(restored.dueDate, today);
  assert.equal(restored.reviewCount, 0);
  assert.equal('lastRating' in restored, false);
  assert.equal('lastReviewedAt' in restored, false);
  assert.equal(fakeDb.getState().reviews.length, 0);
});

test('undoRatingAtomic preserves a note edited after the rating', async () => {
  const fakeDb = createFakeDB([makeProblem('1143')]);
  const svc = new TestableService(fakeDb);

  const { previous, updated, review } = await svc.rateProblemAtomic('1143', 'easy', today, {
    reviewCount: 0,
    lastReviewedAt: undefined,
  });

  await svc.updateProblemNote('1143', {
    intuition: '2D DP table matching prefixes',
    mistakes: 'Forgot base row/col zeros',
    complexity: 'O(m*n) time, O(m*n) space',
  });

  const restored = await svc.undoRatingAtomic({
    problemId: '1143',
    rating: 'easy',
    previous,
    applied: { reviewCount: updated.reviewCount, lastReviewedAt: updated.lastReviewedAt },
    reviewId: review.id,
  });

  assert.equal(restored.reviewCount, 0);
  assert.equal(restored.dueDate, today);
  assert.equal(restored.note?.intuition, '2D DP table matching prefixes');
  assert.equal(restored.note?.mistakes, 'Forgot base row/col zeros');
  assert.equal(restored.note?.complexity, 'O(m*n) time, O(m*n) space');
  assert.equal(fakeDb.getState().reviews.length, 0);
});

test('undoRatingAtomic rejects stale undo without clobbering newer rating or leaking AbortError', async () => {
  const fakeDb = createFakeDB([makeProblem('516')]);
  const svc = new TestableService(fakeDb);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);

  try {
    const first = await svc.rateProblemAtomic('516', 'easy', today, {
      reviewCount: 0,
      lastReviewedAt: undefined,
    });
    // A second rating happens before the user clicks Undo on the first rating
    const second = await svc.rateProblemAtomic('516', 'forgot', today, {
      reviewCount: first.updated.reviewCount,
      lastReviewedAt: first.updated.lastReviewedAt,
    });

    await assert.rejects(
      () =>
        svc.undoRatingAtomic({
          problemId: '516',
          rating: 'easy',
          previous: first.previous,
          applied: {
            reviewCount: first.updated.reviewCount,
            lastReviewedAt: first.updated.lastReviewedAt,
          },
          reviewId: first.review.id,
        }),
      StaleRatingError
    );

    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
    assert.equal(fakeDb.getState().userProblems[0].reviewCount, second.updated.reviewCount);
    assert.equal(fakeDb.getState().userProblems[0].lastRating, 'forgot');
    assert.equal(fakeDb.getState().reviews.length, 2);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('updateProblemNote trims, clears empty notes, enforces bounds, and preserves schedule', async () => {
  const fakeDb = createFakeDB([makeProblem('516')]);
  const svc = new TestableService(fakeDb);

  const saved = await svc.updateProblemNote('516', {
    intuition: '  Reverse and run LCS  ',
    mistakes: '  Off-by-one loop bound  ',
    complexity: '  O(n^2)  ',
  });
  assert.equal(saved.step, 1);
  assert.equal(saved.dueDate, today);
  assert.equal(saved.reviewCount, 0);
  assert.equal(saved.note?.intuition, 'Reverse and run LCS');
  assert.equal(saved.note?.mistakes, 'Off-by-one loop bound');
  assert.equal(saved.note?.complexity, 'O(n^2)');

  const cleared = await svc.updateProblemNote(
    '516',
    {
      intuition: '   ',
      mistakes: '',
      complexity: '  ',
    },
    saved.note?.updatedAt
  );
  assert.equal('note' in cleared, false);

  await assert.rejects(() =>
    svc.updateProblemNote('516', {
      intuition: 'a'.repeat(MAX_NOTE_TEXT_LENGTH + 1),
      mistakes: '',
      complexity: '',
    })
  );
  await assert.rejects(() =>
    svc.updateProblemNote('516', {
      intuition: '',
      mistakes: '',
      complexity: 'x'.repeat(MAX_COMPLEXITY_LENGTH + 1),
    })
  );
});

test('concurrent rating and note update preserve both changes', async () => {
  const fakeDb = createFakeDB([makeProblem('516')]);
  const svc = new TestableService(fakeDb);

  await Promise.all([
    svc.rateProblemAtomic('516', 'easy', today, { reviewCount: 0, lastReviewedAt: undefined }),
    svc.updateProblemNote('516', {
      intuition: 'Palindrome DP',
      mistakes: 'Loop direction',
      complexity: 'O(n^2)',
    }),
  ]);

  const saved = fakeDb.getState().userProblems[0];
  assert.equal(saved.reviewCount, 1);
  assert.equal(saved.lastRating, 'easy');
  assert.equal(saved.note?.intuition, 'Palindrome DP');
});

test('concurrent note edits reject the stale tab with StaleNoteError and preserve the winning note', async () => {
  const fakeDb = createFakeDB([makeProblem('516')]);
  const svc = new TestableService(fakeDb);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);

  try {
    // Seed initial note so both tabs start editing from the same updatedAt
    const seeded = await svc.updateProblemNote('516', {
      intuition: 'Initial',
      mistakes: '',
      complexity: 'O(n)',
    });
    const baseUpdatedAt = seeded.note?.updatedAt;
    assert.ok(baseUpdatedAt);

    const results = await Promise.allSettled([
      svc.updateProblemNote(
        '516',
        { intuition: 'Tab A edit', mistakes: '', complexity: 'O(n)' },
        baseUpdatedAt
      ),
      svc.updateProblemNote(
        '516',
        { intuition: 'Tab B edit', mistakes: '', complexity: 'O(n^2)' },
        baseUpdatedAt
      ),
    ]);

    await new Promise(resolve => setTimeout(resolve, 20));
    const fulfilled = results.filter(r => r.status === 'fulfilled');
    const rejected = results.filter(r => r.status === 'rejected');

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof StaleNoteError);
    assert.equal(unhandled.length, 0);

    const winner = fakeDb.getState().userProblems[0].note;
    assert.equal(winner?.intuition, 'Tab A edit');
    assert.notEqual(winner?.updatedAt, baseUpdatedAt, 'updatedAt must advance monotonically');

    // Clearing with stale expectedUpdatedAt must also fail instead of deleting the winner's note
    await assert.rejects(
      () =>
        svc.updateProblemNote(
          '516',
          { intuition: '', mistakes: '', complexity: '' },
          baseUpdatedAt
        ),
      StaleNoteError
    );
    assert.equal(fakeDb.getState().userProblems[0].note?.intuition, 'Tab A edit');
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('backup validation accepts valid notes and legacy note-free backups, rejects invalid notes', () => {
  // Legacy backup without note
  const legacy = makeBackup();
  assert.doesNotThrow(() => validateBackup(JSON.parse(JSON.stringify(legacy))));

  // Backup with valid note
  const withNote = makeBackup([
    {
      ...legacy.userProblems[0],
      note: {
        intuition: 'Classic DP',
        mistakes: 'Index shift',
        complexity: 'O(n^2)',
        updatedAt: new Date().toISOString(),
      },
    },
  ]);
  assert.doesNotThrow(() => validateBackup(JSON.parse(JSON.stringify(withNote))));

  // Invalid updatedAt
  const badDate = makeBackup([
    {
      ...legacy.userProblems[0],
      note: {
        intuition: 'x',
        mistakes: '',
        complexity: '',
        updatedAt: 'not-a-date',
      },
    },
  ]);
  assert.throws(() => validateBackup(badDate));

  // Oversized complexity
  const badComplexity = makeBackup([
    {
      ...legacy.userProblems[0],
      note: {
        intuition: 'x',
        mistakes: '',
        complexity: 'c'.repeat(MAX_COMPLEXITY_LENGTH + 1),
        updatedAt: new Date().toISOString(),
      },
    },
  ]);
  assert.throws(() => validateBackup(badComplexity));
});
