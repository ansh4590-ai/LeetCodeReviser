import { Review } from './types';
import { getLocalToday, addDays } from './scheduler';

/**
 * Calculates current active streak in days from real review log.
 * Returns 0 if no reviews or if streak was broken.
 */
export function calculateStreak(reviews: Review[], todayStr: string = getLocalToday()): number {
  if (!reviews || reviews.length === 0) return 0;

  // Collect unique review dates (YYYY-MM-DD in local time)
  const uniqueDates = new Set<string>();
  for (const r of reviews) {
    if (r.reviewedAt) {
      uniqueDates.add(getLocalToday(new Date(r.reviewedAt)));
    }
  }

  // Check if today was reviewed
  let streak = 0;
  let checkDate = todayStr;

  if (uniqueDates.has(checkDate)) {
    streak = 1;
    checkDate = addDays(checkDate, -1);
  } else {
    // If today is not yet reviewed, check if yesterday was reviewed (streak still active today!)
    checkDate = addDays(checkDate, -1);
    if (!uniqueDates.has(checkDate)) {
      return 0;
    }
  }

  while (uniqueDates.has(checkDate)) {
    streak++;
    checkDate = addDays(checkDate, -1);
  }

  return streak;
}

