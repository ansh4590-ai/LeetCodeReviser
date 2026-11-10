import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getNextStep,
  applyRating,
  getIntervalLabel,
  spreadImports,
  getTodayQueue,
  getLocalToday,
  addDays,
} from '../lib/scheduler';
import { calculateStreak } from '../lib/streak';
import { UserProblem, Problem, ParsedProblem, Review } from '../lib/types';

test('transitions: Easy increases step, Hard repeats, Forgot resets to 0', () => {
  // Step 0 -> Easy = 1, Hard = 0, Forgot = 0
  assert.equal(getNextStep(0, 'easy'), 1);
  assert.equal(getNextStep(0, 'hard'), 0);
  assert.equal(getNextStep(0, 'forgot'), 0);

  // Step 1 -> Easy = 2, Hard = 1, Forgot = 0
  assert.equal(getNextStep(1, 'easy'), 2);
  assert.equal(getNextStep(1, 'hard'), 1);
  assert.equal(getNextStep(1, 'forgot'), 0);

  // Step 4 -> Easy = 5, Hard = 4, Forgot = 0
  assert.equal(getNextStep(4, 'easy'), 5);
  assert.equal(getNextStep(4, 'hard'), 4);
  assert.equal(getNextStep(4, 'forgot'), 0);
});

test('transitions: cap at the last step (step 6 = 120 days)', () => {
  assert.equal(getNextStep(6, 'easy'), 6);
  assert.equal(getNextStep(6, 'hard'), 6);
  assert.equal(getNextStep(6, 'forgot'), 0);
});

test('interval labels match the exact next gap', () => {
  // At step 1 (current interval 3d)
  // Forgot -> step 0 (1d) => "Forgot 1d"
  // Hard -> step 1 (3d) => "Hard 3d"
  // Easy -> step 2 (7d) => "Easy 7d"
  assert.equal(getIntervalLabel(1, 'forgot'), 'Forgot 1d');
  assert.equal(getIntervalLabel(1, 'hard'), 'Hard 3d');
  assert.equal(getIntervalLabel(1, 'easy'), 'Easy 7d');

  // At step 6 (current interval 120d)
  assert.equal(getIntervalLabel(6, 'forgot'), 'Forgot 1d');
  assert.equal(getIntervalLabel(6, 'hard'), 'Hard 120d');
  assert.equal(getIntervalLabel(6, 'easy'), 'Easy 120d');
});

test('applyRating updates dueDate, reviewCount, and step correctly', () => {
  const up: UserProblem = {
    id: '1',
    problemId: '1',
    step: 1,
    dueDate: '2026-11-10',
    reviewCount: 0,
    importedAt: '2026-11-10T00:00:00.000Z',
  };

  const ratedEasy = applyRating(up, 'easy', '2026-11-10');
  assert.equal(ratedEasy.step, 2);
  // Step 2 interval is 7 days: 2026-11-10 + 7 = 2026-11-17
  assert.equal(ratedEasy.dueDate, '2026-11-17');
  assert.equal(ratedEasy.reviewCount, 1);
  assert.equal(ratedEasy.lastRating, 'easy');

  const ratedForgot = applyRating(up, 'forgot', '2026-11-10');
  assert.equal(ratedForgot.step, 0);
  // Step 0 interval is 1 day: 2026-11-10 + 1 = 2026-11-11
  assert.equal(ratedForgot.dueDate, '2026-11-11');
  assert.equal(ratedForgot.reviewCount, 1);
  assert.equal(ratedForgot.lastRating, 'forgot');
});

test('spreadImports spreads imported problems starting today at step 1', () => {
  const parsed: ParsedProblem[] = [
    { number: 1, title: 'One' },
    { number: 2, title: 'Two' },
    { number: 3, title: 'Three' },
    { number: 4, title: 'Four' },
    { number: 5, title: 'Five' },
    { number: 6, title: 'Six' },
    { number: 7, title: 'Seven' },
  ];

  const { problems, userProblems } = spreadImports(parsed, 3, false, '2026-11-10');

  assert.equal(problems.length, 7);
  assert.equal(userProblems.length, 7);

  // All imported start at step 1
  for (const up of userProblems) {
    assert.equal(up.step, 1);
  }

  // First 3 due today (2026-11-10)
  assert.equal(userProblems[0].dueDate, '2026-11-10');
  assert.equal(userProblems[1].dueDate, '2026-11-10');
  assert.equal(userProblems[2].dueDate, '2026-11-10');

  // Next 3 due tomorrow (2026-11-11)
  assert.equal(userProblems[3].dueDate, '2026-11-11');
  assert.equal(userProblems[4].dueDate, '2026-11-11');
  assert.equal(userProblems[5].dueDate, '2026-11-11');

  // 7th due in 2 days (2026-11-12)
  assert.equal(userProblems[6].dueDate, '2026-11-12');
});

test('spreadImports with newestFirst reverses problem order', () => {
  const parsed: ParsedProblem[] = [
    { number: 1, title: 'Oldest' },
    { number: 2, title: 'Newest' },
  ];

  const { userProblems } = spreadImports(parsed, 1, true, '2026-11-10');
  assert.equal(userProblems[0].problemId, '2'); // Newest scheduled first
  assert.equal(userProblems[0].dueDate, '2026-11-10');
  assert.equal(userProblems[1].problemId, '1');
  assert.equal(userProblems[1].dueDate, '2026-11-11');
});

test('getTodayQueue prioritizes overdue items and enforces dailyCap with rollover', () => {
  const mockProblems: Problem[] = [
    { id: '1', number: 1, title: 'Overdue Oldest' },
    { id: '2', number: 2, title: 'Overdue Newer' },
    { id: '3', number: 3, title: 'Due Today 1' },
    { id: '4', number: 4, title: 'Due Today 2' },
    { id: '5', number: 5, title: 'Due Today 3' },
    { id: '6', number: 6, title: 'Due Tomorrow' },
  ];

  const userProblems: UserProblem[] = [
    { id: '3', problemId: '3', step: 1, dueDate: '2026-11-10', reviewCount: 0, importedAt: '' },
    { id: '1', problemId: '1', step: 1, dueDate: '2026-11-08', reviewCount: 0, importedAt: '' }, // Overdue by 2 days
    { id: '4', problemId: '4', step: 1, dueDate: '2026-11-10', reviewCount: 0, importedAt: '' },
    { id: '2', problemId: '2', step: 1, dueDate: '2026-11-09', reviewCount: 0, importedAt: '' }, // Overdue by 1 day
    { id: '5', problemId: '5', step: 1, dueDate: '2026-11-10', reviewCount: 0, importedAt: '' },
    { id: '6', problemId: '6', step: 1, dueDate: '2026-11-11', reviewCount: 0, importedAt: '' }, // Not due
  ];

  // Daily cap of 3
  const queue = getTodayQueue(userProblems, mockProblems, 3, 0, '2026-11-10');

  // Total due should be 5 (items 1, 2, 3, 4, 5)
  assert.equal(queue.totalDue, 5);

  // Active queue should be capped at 3
  assert.equal(queue.problems.length, 3);

  // Oldest overdue must come first!
  assert.equal(queue.problems[0].problemId, '1'); // 2026-11-08
  assert.equal(queue.problems[1].problemId, '2'); // 2026-11-09
  // 3rd item is due today
  assert.equal(queue.problems[2].dueDate, '2026-11-10');

  // Extra quota request ("Review 5 more today"):
  const expanded = getTodayQueue(userProblems, mockProblems, 3, 5, '2026-11-10');
  assert.equal(expanded.problems.length, 5); // All 5 due items now included
});

test('timezone and date math: addDays handles month and leap year boundaries', () => {
  // End of month rollover
  assert.equal(addDays('2026-01-31', 1), '2026-02-01');
  // End of year rollover
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  // Leap year 2028: Feb 28 + 1 = Feb 29
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');

  // getLocalToday returns YYYY-MM-DD
  const today = getLocalToday();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
});

test('calculateStreak correctly computes consecutive review days', () => {
  const reviews: Review[] = [
    { id: '1', problemId: '1', rating: 'easy', previousStep: 1, newStep: 2, reviewedAt: '2026-11-10T10:00:00.000Z' },
    { id: '2', problemId: '2', rating: 'easy', previousStep: 1, newStep: 2, reviewedAt: '2026-11-09T10:00:00.000Z' },
    { id: '3', problemId: '3', rating: 'easy', previousStep: 1, newStep: 2, reviewedAt: '2026-11-08T10:00:00.000Z' },
    { id: '4', problemId: '4', rating: 'easy', previousStep: 1, newStep: 2, reviewedAt: '2026-11-05T10:00:00.000Z' }, // gap here
  ];

  assert.equal(calculateStreak(reviews, '2026-11-10'), 3);

  // If today has no review yet, but yesterday does, streak is still maintained:
  const withoutToday = reviews.slice(1);
  assert.equal(calculateStreak(withoutToday, '2026-11-10'), 2);

  // If empty, streak is 0
  assert.equal(calculateStreak([], '2026-11-10'), 0);
});
