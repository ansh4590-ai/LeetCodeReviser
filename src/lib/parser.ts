import { Difficulty, ParsedProblem, ParseResult } from './types';

const DIFFICULTY_MAP: Record<string, Difficulty> = {
  easy: 'Easy',
  med: 'Medium',
  'med.': 'Medium',
  medium: 'Medium',
  hard: 'Hard',
};

// Patterns to identify noise
const NOISE_WORDS = new Set([
  'accepted',
  'solved',
  'attempted',
  'todo',
  'status',
  'solution',
  'acceptance',
  'difficulty',
  'frequency',
]);

const RELATIVE_DATE_REGEX = /^\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago$/i;
const PERCENTAGE_REGEX = /^\d+(\.\d+)?%$/;

/**
 * Normalizes difficulty string to 'Easy' | 'Medium' | 'Hard' or undefined
 */
function normalizeDifficulty(text: string): Difficulty | undefined {
  const cleaned = text.trim().toLowerCase().replace(/[.,!]/g, '');
  if (DIFFICULTY_MAP[cleaned]) return DIFFICULTY_MAP[cleaned];
  if (DIFFICULTY_MAP[text.trim().toLowerCase()]) return DIFFICULTY_MAP[text.trim().toLowerCase()];
  return undefined;
}

/**
 * Converts a title to a slug (e.g. 'Two Sum' -> 'two-sum')
 */
export function titleToSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Converts a slug (e.g. 'climbing-stairs-ii') into a title (e.g. 'Climbing Stairs II')
 */
export function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .map(word => {
      if (/^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Parses raw text copied from LeetCode into structured ParsedProblem objects.
 * Tolerant to:
 * - "3693. Climbing Stairs II 71.3% Med."
 * - Multi-line entries (Title on line 1, difficulty or rate on subsequent lines)
 * - Standalone leetcode.com/problems/<slug> URLs
 * - URLs or slugs at the end of lines
 * - Plain titles when no numbered lines exist
 * - Leading check marks (✓, ✔, ☑) and noise like "Accepted" or dates
 */
export function parseProblems(rawInput: string): ParseResult {
  if (!rawInput || typeof rawInput !== 'string') {
    return { problems: [], duplicatesRemoved: 0, totalParsed: 0 };
  }

  // Split into raw lines, trim and filter completely empty
  const rawLines = rawInput.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (rawLines.length === 0) {
    return { problems: [], duplicatesRemoved: 0, totalParsed: 0 };
  }

  const rawParsed: ParsedProblem[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];

    // Strip leading checkmarks and brackets
    line = line.replace(/^[✓✔☑\s\-[\]()]+/, '').trim();
    if (!line) continue;

    // Check if line is pure noise
    const lower = line.toLowerCase();
    if (NOISE_WORDS.has(lower) || RELATIVE_DATE_REGEX.test(line) || PERCENTAGE_REGEX.test(line)) {
      continue;
    }

    // Case 1: Standalone URL (e.g., https://leetcode.com/problems/two-sum/)
    const standaloneUrlMatch = line.match(/(?:https?:\/\/)?(?:www\.)?leetcode\.com\/problems\/([a-z0-9-]+)\/?/i);
    if (standaloneUrlMatch && (line.startsWith('http') || line.startsWith('leetcode.com'))) {
      const slug = standaloneUrlMatch[1];
      rawParsed.push({
        slug,
        title: slugToTitle(slug),
        url: `https://leetcode.com/problems/${slug}/`,
      });
      continue;
    }

    // Case 2: Numbered problem line: e.g. "3693. Climbing Stairs II ..."
    const numberedMatch = line.match(/^(\d+)[\.\s\-:]+\s*(.*)$/);
    if (numberedMatch) {
      const num = parseInt(numberedMatch[1], 10);
      let rest = numberedMatch[2].trim();

      let directUrl: string | undefined;
      let slug: string | undefined;
      let difficulty: Difficulty | undefined;

      // Check for URL or slug at the end of the line
      const endUrlMatch = rest.match(/(?:https?:\/\/)?(?:www\.)?leetcode\.com\/problems\/([a-z0-9-]+)\/?$/i);
      if (endUrlMatch) {
        slug = endUrlMatch[1];
        directUrl = `https://leetcode.com/problems/${slug}/`;
        rest = rest.replace(endUrlMatch[0], '').trim();
      }

      // Check for trailing difficulty and/or percentage (e.g. "71.3% Med." or "Med." or "58.1% Easy")
      // First, extract difficulty if present (anywhere or at end)
      const diffRegex = /(?:^|\s)(easy|med\.?|medium|hard)(?:\s|$)/i;
      const diffMatch = rest.match(diffRegex);
      if (diffMatch) {
        difficulty = normalizeDifficulty(diffMatch[1]);
        rest = rest.replace(diffMatch[0], ' ').trim();
      }

      // Remove percentage (e.g. 71.3%)
      rest = rest.replace(/(?:^|\s)\d+(\.\d+)?%(?:\s|$)/g, ' ').trim();

      // Remove leftover noise words like 'Accepted', 'Solved', 'Attempted'
      rest = rest.replace(/(?:^|\s)(accepted|solved|attempted)(?:\s|$)/gi, ' ').trim();

      // Clean up title
      let title = rest.replace(/\s+/g, ' ').trim();

      // If title is empty but we have next line, check next lines for title/diff
      if (!title && i + 1 < rawLines.length) {
        title = rawLines[++i].trim();
      }

      // Lookahead: if difficulty wasn't on the same line, check subsequent lines (up to 3)
      if (!difficulty) {
        for (let look = 1; look <= 3 && i + look < rawLines.length; look++) {
          const nextL = rawLines[i + look].trim();
          const nextDiff = normalizeDifficulty(nextL);
          if (nextDiff) {
            difficulty = nextDiff;
            break;
          }
          if (/^\d+[\.\s]/.test(nextL)) {
            // Reached next problem
            break;
          }
        }
      }

      if (title) {
        rawParsed.push({
          number: num,
          title,
          difficulty,
          slug,
          url: directUrl || (slug ? `https://leetcode.com/problems/${slug}/` : `https://leetcode.com/problemset/?search=${num}`),
        });
      }
      continue;
    }

    // Case 3: Line with URL embedded (e.g. "Two Sum leetcode.com/problems/two-sum")
    const embeddedUrlMatch = line.match(/(?:https?:\/\/)?(?:www\.)?leetcode\.com\/problems\/([a-z0-9-]+)\/?/i);
    if (embeddedUrlMatch) {
      const slug = embeddedUrlMatch[1];
      const titlePart = line.replace(embeddedUrlMatch[0], '').replace(/\b(easy|med\.?|medium|hard)\b/gi, '').trim();
      const diffMatch = line.match(/\b(easy|med\.?|medium|hard)\b/i);
      rawParsed.push({
        slug,
        title: titlePart ? titlePart : slugToTitle(slug),
        difficulty: diffMatch ? normalizeDifficulty(diffMatch[1]) : undefined,
        url: `https://leetcode.com/problems/${slug}/`,
      });
      continue;
    }

    // Case 4: Plain title line (when no numbers exist)
    // Only accept if line is not noise or pure number
    if (line.length > 2 && !/^\d+$/.test(line)) {
      let rest = line;
      let difficulty: Difficulty | undefined;
      const diffRegex = /(?:^|\s)(easy|med\.?|medium|hard)(?:\s|$)/i;
      const diffMatch = rest.match(diffRegex);
      if (diffMatch) {
        difficulty = normalizeDifficulty(diffMatch[1]);
        rest = rest.replace(diffMatch[0], ' ').trim();
      }
      rest = rest.replace(/(?:^|\s)\d+(\.\d+)?%(?:\s|$)/g, ' ').trim();
      rest = rest.replace(/(?:^|\s)(accepted|solved|attempted)(?:\s|$)/gi, ' ').trim();
      const title = rest.trim();
      if (title.length > 1) {
        const slug = titleToSlug(title);
        rawParsed.push({
          title,
          slug,
          difficulty,
          url: `https://leetcode.com/problems/${slug}/`,
        });
      }
    }
  }

  // Deduplication logic:
  // Deduplicate by problem number, slug, and normalized title
  const seenNumbers = new Set<number>();
  const seenSlugs = new Set<string>();
  const seenTitles = new Set<string>();
  const uniqueProblems: ParsedProblem[] = [];
  let duplicatesRemoved = 0;

  for (const item of rawParsed) {
    let isDuplicate = false;

    const normSlug = item.slug ? item.slug.toLowerCase() : undefined;
    const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');

    if (item.number !== undefined && seenNumbers.has(item.number)) {
      isDuplicate = true;
    } else if (normSlug && seenSlugs.has(normSlug)) {
      isDuplicate = true;
    } else if (normTitle && seenTitles.has(normTitle)) {
      isDuplicate = true;
    }

    if (isDuplicate) {
      duplicatesRemoved++;
    } else {
      if (item.number !== undefined) seenNumbers.add(item.number);
      if (normSlug) seenSlugs.add(normSlug);
      if (normTitle) seenTitles.add(normTitle);
      uniqueProblems.push(item);
    }
  }

  return {
    problems: uniqueProblems,
    duplicatesRemoved,
    totalParsed: rawParsed.length,
  };
}
