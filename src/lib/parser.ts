import { Difficulty, ParsedProblem, ParseResult, isValidProblemNumber } from './types';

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
const PERCENTAGE_REGEX = /^\d+(?:\.\d+)?%$/;

/**
 * Strips leading checkmarks, brackets, whitespace, and list bullets (`-` only when followed by whitespace)
 * so negative numbers like `-1. Two Sum` or `#-1. Two Sum` are preserved and rejected instead of turning into `1`.
 */
export function stripLeadingMarkers(line: string): string {
  return line
    .trim()
    .replace(/^(?:[✓✔☑[\]()]+|\s+|-(?=\s))+/g, '')
    .trim();
}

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
 * Matches standalone combined percentage + difficulty lines (e.g. "58.1% Easy", "100% Med.", "Easy 58.1%")
 * so they are handled before numbered-problem matching in both main parsing and lookahead.
 */
function parseStandaloneRateAndDifficulty(line: string): Difficulty | undefined {
  const match =
    line.match(/^\d+(?:\.\d+)?%\s+(easy|med\.?|medium|hard)$/i) ??
    line.match(/^(easy|med\.?|medium|hard)\s+\d+(?:\.\d+)?%$/i);
  return match ? normalizeDifficulty(match[1]) : undefined;
}

function isNextProblemBoundary(line: string): boolean {
  return /^#?-?\d+[.\s:-]/.test(line) || /leetcode\.com\/problems\//i.test(line);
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
    const line = stripLeadingMarkers(rawLines[i]);
    if (!line) continue;

    // Check if line is pure noise, standalone difficulty, or combined percentage + difficulty
    const lower = line.toLowerCase();
    if (
      NOISE_WORDS.has(lower) ||
      RELATIVE_DATE_REGEX.test(line) ||
      PERCENTAGE_REGEX.test(line) ||
      normalizeDifficulty(line) ||
      parseStandaloneRateAndDifficulty(line)
    ) {
      continue;
    }

    // Reject negative numbered problem lines explicitly (e.g. "-1. Two Sum", "#-1. Two Sum")
    if (/^#?-\d+[.\s:-]/.test(line)) {
      continue;
    }

    // Case 1: Standalone URL (e.g., https://leetcode.com/problems/two-sum/)
    const standaloneUrlMatch = line.match(/(?:https?:\/\/)?(?:www\.)?leetcode\.com\/problems\/([a-z0-9-]+)\/?/i);
    if (standaloneUrlMatch && (line.startsWith('http') || line.startsWith('leetcode.com'))) {
      const slug = standaloneUrlMatch[1].toLowerCase();
      rawParsed.push({
        slug,
        title: slugToTitle(slug),
        url: `https://leetcode.com/problems/${slug}/`,
      });
      continue;
    }

    // Case 2: Numbered problem line: e.g. "3693. Climbing Stairs II ..." or "#1 Two Sum"
    const numberedMatch = line.match(/^#?(\d+)[\.\s\-:]+\s*(.*)$/);
    if (numberedMatch) {
      const num = Number(numberedMatch[1]);
      if (!isValidProblemNumber(num)) {
        // Reject 0 and unsafe integers consistently with validateBackup
        continue;
      }
      let rest = numberedMatch[2].trim();

      let directUrl: string | undefined;
      let slug: string | undefined;
      let difficulty: Difficulty | undefined;

      // Check for URL or slug at the end of the line
      const endUrlMatch = rest.match(/(?:https?:\/\/)?(?:www\.)?leetcode\.com\/problems\/([a-z0-9-]+)\/?$/i);
      if (endUrlMatch) {
        slug = endUrlMatch[1].toLowerCase();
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

      // If title is empty but we have next line, check next line (ignoring noise/rates/difficulties/next problem)
      if (!title && i + 1 < rawLines.length) {
        const candidateTitle = stripLeadingMarkers(rawLines[i + 1]);
        if (
          candidateTitle &&
          !NOISE_WORDS.has(candidateTitle.toLowerCase()) &&
          !PERCENTAGE_REGEX.test(candidateTitle) &&
          !RELATIVE_DATE_REGEX.test(candidateTitle) &&
          !normalizeDifficulty(candidateTitle) &&
          !parseStandaloneRateAndDifficulty(candidateTitle) &&
          !isNextProblemBoundary(candidateTitle)
        ) {
          title = candidateTitle;
          i++;
        }
      }

      // Lookahead: if difficulty wasn't on the same line, inspect subsequent lines (up to 6)
      if (!difficulty) {
        for (let look = 1; look <= 6 && i + look < rawLines.length; look++) {
          const nextL = stripLeadingMarkers(rawLines[i + look]);
          if (!nextL) continue;

          // Handle combined percentage + difficulty (e.g. "58.1% Easy") before problem-boundary checks
          const nextDiff = normalizeDifficulty(nextL) ?? parseStandaloneRateAndDifficulty(nextL);
          if (nextDiff) {
            difficulty = nextDiff;
            break;
          }

          // Skip noise lines so percentages, relative dates, and status labels never stop lookahead
          if (
            NOISE_WORDS.has(nextL.toLowerCase()) ||
            PERCENTAGE_REGEX.test(nextL) ||
            RELATIVE_DATE_REGEX.test(nextL)
          ) {
            continue;
          }

          if (isNextProblemBoundary(nextL)) {
            // Reached next problem (even if checkmarked, negative, #-prefixed, or a URL)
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
      const slug = embeddedUrlMatch[1].toLowerCase();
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
    // Only accept if line is not noise or pure number (including negative numbers)
    if (line.length > 2 && !/^-?\d+$/.test(line)) {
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
        if (!slug) continue;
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
