import { titleToSlug } from './parser';
import {
  INTERVALS,
  Rating,
  RatingSnapshot,
  UserProblem,
  Problem,
  TodayQueue,
  ParsedProblem,
} from './types';

/**
 * Returns today's date formatted as YYYY-MM-DD in the local timezone.
 */
export function getLocalToday(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds N days to a local YYYY-MM-DD date string and returns the new YYYY-MM-DD.
 */
export function addDays(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year, month - 1, day);
  d.setDate(d.getDate() + days);
  return getLocalToday(d);
}

/**
 * Calculates the next step index and interval for a given rating.
 * Intervals: [1, 3, 7, 14, 30, 60, 120]
 * Ratings:
 * - Easy: step + 1 (capped at max index 6)
 * - Hard: repeats current step
 * - Forgot: goes back to step 0
 */
export function getNextStep(currentStep: number, rating: Rating): number {
  if (rating === 'forgot') return 0;
  if (rating === 'hard') return currentStep;
  if (rating === 'easy') {
    return Math.min(INTERVALS.length - 1, currentStep + 1);
  }
  return currentStep;
}

/**
 * Returns the human interval label for rating buttons (e.g. "Forgot 1d", "Hard 3d", "Easy 7d")
 */
export function getIntervalLabel(currentStep: number, rating: Rating): string {
  const nextStep = getNextStep(currentStep, rating);
  const days = INTERVALS[nextStep];
  const capRating = rating.charAt(0).toUpperCase() + rating.slice(1);
  return `${capRating} ${days}d`;
}

/**
 * Applies a rating to a user problem, updating its step, due date, review count,
 * and recording last rating and review timestamp.
 */
export function applyRating(
  userProblem: UserProblem,
  rating: Rating,
  todayStr: string = getLocalToday()
): UserProblem {
  const newStep = getNextStep(userProblem.step, rating);
  const intervalDays = INTERVALS[newStep];
  const nextDueDate = addDays(todayStr, intervalDays);

  return {
    ...userProblem,
    step: newStep,
    dueDate: nextDueDate,
    reviewCount: userProblem.reviewCount + 1,
    lastRating: rating,
    lastReviewedAt: new Date().toISOString(),
  };
}

/**
 * Returns true when the latest persisted UserProblem still matches the snapshot
 * that a tab started rating from (prevents duplicate review logs across tabs).
 */
export function isSnapshotCurrent(
  current: Pick<UserProblem, 'reviewCount' | 'lastReviewedAt'>,
  expected: RatingSnapshot
): boolean {
  return (
    current.reviewCount === expected.reviewCount &&
    current.lastReviewedAt === expected.lastReviewedAt
  );
}

/**
 * Match a pasted title or URL against the same problem imported by number.
 * Prefer known numbers when both entries have one. Never rewrite saved IDs.
 */
export function selectNewProblems(parsed: ParsedProblem[], existing: Problem[]): ParsedProblem[] {
  const ids = new Set(existing.map(p => p.id));
  const numbers = new Set<number>();
  const allAliases = new Set<string>();
  const unnumberedAliases = new Set<string>();
  function aliases(p: ParsedProblem) {
    return [p.slug?.toLowerCase(), titleToSlug(p.title)].filter((x): x is string => !!x);
  }
  function remember(p: ParsedProblem) {
    if (p.number !== undefined) numbers.add(p.number);
    for (const alias of aliases(p)) {
      allAliases.add(alias);
      if (p.number === undefined) unnumberedAliases.add(alias);
    }
  }
  existing.forEach(remember);
  return parsed.filter(p => {
    const id = p.number !== undefined ? String(p.number) : p.slug?.toLowerCase();
    if (id && ids.has(id)) return false;
    if (p.number !== undefined && numbers.has(p.number)) return false;
    const known = p.number === undefined ? allAliases : unnumberedAliases;
    if (aliases(p).some(alias => known.has(alias))) return false;
    if (id) ids.add(id);
    remember(p);
    return true;
  });
}

/**
 * Spreads imported problems across days.
 * Imported problems start at internal step index 1 (displayed as Step 2, 3d).
 * Distributes 'reviewsPerDay' items per day, starting today.
 * If newestFirst is true, the pasted input order is reversed.
 */
export function spreadImports(
  problems: ParsedProblem[],
  reviewsPerDay: number,
  newestFirst: boolean = false,
  todayStr: string = getLocalToday()
): { problems: Problem[]; userProblems: UserProblem[] } {
  const safeReviewsPerDay = Math.max(1, reviewsPerDay);
  const ordered = newestFirst ? [...problems].reverse() : [...problems];
  const nowIso = new Date().toISOString();

  const domainProblems: Problem[] = [];
  const userProblems: UserProblem[] = [];

  ordered.forEach((p, index) => {
    const dayOffset = Math.floor(index / safeReviewsPerDay);
    const dueDate = addDays(todayStr, dayOffset);
    const id = p.number ? String(p.number) : (p.slug || `prob-${index + 1}`);

    const problem: Problem = {
      id,
      number: p.number,
      slug: p.slug,
      title: p.title,
      difficulty: p.difficulty,
      url: p.url,
      topics: [],
    };

    const userProblem: UserProblem = {
      id,
      problemId: id,
      step: 1, // Imported problems start at step 1 per specification
      dueDate,
      reviewCount: 0,
      importedAt: nowIso,
    };

    domainProblems.push(problem);
    userProblems.push(userProblem);
  });

  return { problems: domainProblems, userProblems };
}

/**
 * Calculates how many days until backlog clears given total problems and reviews/day.
 */
export function calculateBacklogDays(totalCount: number, reviewsPerDay: number): number {
  if (totalCount <= 0) return 0;
  return Math.ceil(totalCount / Math.max(1, reviewsPerDay));
}

/**
 * Compiles the queue of problems for the Today screen.
 * - Filters for items where dueDate <= todayStr AND not yet reviewed today
 * - Sorts with overdue items first (earliest dueDate first)
 * - Limits to (dailyCap - reviewedToday + additionalQuota), minimum 0
 * - Returns totalDue (unreviewed), reviewedCount (today), and active queue
 *
 * MEDIUM fix: "reviewed today" items are excluded from the visible queue and
 * subtracted from the allowance, so completing the 5th review actually empties
 * the queue without exposing extra items automatically.
 */
export function getTodayQueue(
  userProblems: UserProblem[],
  problemsMap: Map<string, Problem> | Problem[],
  dailyCap: number,
  additionalQuota: number = 0,
  todayStr: string = getLocalToday()
): TodayQueue {
  const probMap =
    problemsMap instanceof Map
      ? problemsMap
      : new Map(problemsMap.map(p => [p.id, p]));

  // Split into reviewed-today vs not-yet-reviewed-today
  const reviewedTodaySet = new Set<string>();
  for (const up of userProblems) {
    if (!up.lastReviewedAt) continue;
    const reviewedDate = getLocalToday(new Date(up.lastReviewedAt));
    if (reviewedDate === todayStr) {
      reviewedTodaySet.add(up.id);
    }
  }
  const reviewedToday = reviewedTodaySet.size;

  // Due items that have NOT already been reviewed today (dueDate <= todayStr)
  const dueItems = userProblems.filter(
    up => up.dueDate <= todayStr && !reviewedTodaySet.has(up.id)
  );

  // Sort: overdue first (earliest dueDate first), then by problem id
  dueItems.sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    return a.problemId.localeCompare(b.problemId, undefined, { numeric: true });
  });

  // Remaining allowance = cap - already done today + any extra quota requested
  const remainingAllowance = Math.max(0, dailyCap - reviewedToday + additionalQuota);
  const queuedItems = dueItems.slice(0, remainingAllowance);

  const mappedQueue = queuedItems.map(up => {
    const prob = probMap.get(up.problemId) || {
      id: up.problemId,
      title: `Problem ${up.problemId}`,
    };
    return {
      ...up,
      problem: prob,
    };
  });

  return {
    problems: mappedQueue,
    totalDue: dueItems.length,
    reviewed: reviewedToday,
    dailyCap: dailyCap + additionalQuota,
  };
}

/**
 * Returns problems due on a specific calendar date (for Schedule screen).
 */
export function getProblemsForDate(
  userProblems: UserProblem[],
  problemsMap: Map<string, Problem> | Problem[],
  targetDate: string
): (UserProblem & { problem: Problem })[] {
  const probMap =
    problemsMap instanceof Map
      ? problemsMap
      : new Map(problemsMap.map(p => [p.id, p]));

  const matching = userProblems.filter(up => up.dueDate === targetDate);

  return matching.map(up => ({
    ...up,
    problem: probMap.get(up.problemId) || {
      id: up.problemId,
      title: `Problem ${up.problemId}`,
    },
  }));
}

