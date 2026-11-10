import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProblems } from '../lib/parser';

test('parses official sample correctly with difficulty and numbers', () => {
  const sample = `3693. Climbing Stairs II 71.3% Med.
1. Two Sum 58.1% Easy
4. Median of Two Sorted Arrays 48.0% Hard`;

  const result = parseProblems(sample);

  assert.equal(result.problems.length, 3);
  assert.equal(result.duplicatesRemoved, 0);

  assert.deepEqual(result.problems[0], {
    number: 3693,
    title: 'Climbing Stairs II',
    difficulty: 'Medium',
    slug: undefined,
    url: 'https://leetcode.com/problemset/?search=3693',
  });

  assert.deepEqual(result.problems[1], {
    number: 1,
    title: 'Two Sum',
    difficulty: 'Easy',
    slug: undefined,
    url: 'https://leetcode.com/problemset/?search=1',
  });

  assert.deepEqual(result.problems[2], {
    number: 4,
    title: 'Median of Two Sorted Arrays',
    difficulty: 'Hard',
    slug: undefined,
    url: 'https://leetcode.com/problemset/?search=4',
  });
});

test('handles lines with checkmarks and noise', () => {
  const input = `
    ✔ 1. Two Sum 58.1% Easy
    Accepted
    2 months ago
    ✓ 2. Add Two Numbers 43.5% Medium
    ☑ 3. Longest Substring Without Repeating Characters 35.1% Med.
  `;

  const result = parseProblems(input);
  assert.equal(result.problems.length, 3);
  assert.equal(result.problems[0].number, 1);
  assert.equal(result.problems[0].title, 'Two Sum');
  assert.equal(result.problems[1].number, 2);
  assert.equal(result.problems[1].title, 'Add Two Numbers');
  assert.equal(result.problems[2].number, 3);
  assert.equal(result.problems[2].title, 'Longest Substring Without Repeating Characters');
});

test('handles URLs at the end of lines and standalone URLs', () => {
  const input = `1. Two Sum 58.1% Easy https://leetcode.com/problems/two-sum/
https://leetcode.com/problems/trapping-rain-water/
15. 3Sum 34.0% Med. leetcode.com/problems/3sum`;

  const result = parseProblems(input);
  assert.equal(result.problems.length, 3);

  assert.equal(result.problems[0].number, 1);
  assert.equal(result.problems[0].slug, 'two-sum');
  assert.equal(result.problems[0].url, 'https://leetcode.com/problems/two-sum/');

  assert.equal(result.problems[1].slug, 'trapping-rain-water');
  assert.equal(result.problems[1].title, 'Trapping Rain Water');
  assert.equal(result.problems[1].url, 'https://leetcode.com/problems/trapping-rain-water/');

  assert.equal(result.problems[2].number, 15);
  assert.equal(result.problems[2].slug, '3sum');
  assert.equal(result.problems[2].url, 'https://leetcode.com/problems/3sum/');
});

test('parses plain titles when no numbered lines exist', () => {
  const input = `LRU Cache Hard
Valid Anagram Easy
Invert Binary Tree`;

  const result = parseProblems(input);
  assert.equal(result.problems.length, 3);
  assert.equal(result.problems[0].title, 'LRU Cache');
  assert.equal(result.problems[0].difficulty, 'Hard');
  assert.equal(result.problems[1].title, 'Valid Anagram');
  assert.equal(result.problems[1].difficulty, 'Easy');
  assert.equal(result.problems[2].title, 'Invert Binary Tree');
  assert.equal(result.problems[2].difficulty, undefined);
});

test('deduplicates by problem number, slug, and title', () => {
  const input = `1. Two Sum 58.1% Easy
1. Two Sum (duplicate)
https://leetcode.com/problems/two-sum
4. Median of Two Sorted Arrays
4. Median of Two Sorted Arrays Hard`;

  const result = parseProblems(input);
  assert.equal(result.problems.length, 2);
  assert.equal(result.duplicatesRemoved, 3);
  assert.equal(result.problems[0].number, 1);
  assert.equal(result.problems[1].number, 4);
});

test('handles empty input gracefully', () => {
  assert.deepEqual(parseProblems(''), { problems: [], duplicatesRemoved: 0, totalParsed: 0 });
  assert.deepEqual(parseProblems('   \n\n  '), { problems: [], duplicatesRemoved: 0, totalParsed: 0 });
});

