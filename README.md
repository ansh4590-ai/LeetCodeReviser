# Reviser — Spaced Revision for LeetCode

Reviser is a focused, editorial web app for spaced repetition of solved LeetCode problems. Rather than re-solving random problems or suffering cramming backlogs before coding interviews, Reviser schedules disciplined reviews across a 7-step expanding interval ladder.

---

## The 7-Step Expanding Interval Ladder

Problems advance through deterministic interval stages:
- **Intervals (days):** `[1, 3, 7, 14, 30, 60, 120]`
- **Imported problems** start at Step 2 (interval = 3 days, internal index 1).
- **Ratings:**
  - **Easy:** Advances 1 step (capped at Step 7 / 120 days).
  - **Hard:** Repeats the current step.
  - **Forgot:** Resets to Step 1 (interval = 1 day) for consolidation.
- **Import schedule** — Only new problems receive dates. The import rate defaults to your daily quota. Changing it affects this batch only.
- **Rollover queue:** Only your daily quota is shown on the Today queue; extra due problems roll over cleanly with an on-demand "Review 5 more today" option. Overdue items are automatically prioritized first.

---

## Tech Stack & Architecture

- **Framework:** Next.js 16.4.6 (App Router) + TypeScript
- **Styling:** Tailwind CSS 4 with custom editorial tokens ("Quiet Focus / Editorial Repetition")
- **Typography:** IBM Plex Sans + Material Symbols Outlined
- **Storage (Phase 1):** Browser-local IndexedDB via `idb`, with a swappable `DataService` abstraction interface ready for Supabase in Phase 2
- **Privacy:** 100% private, zero LeetCode passwords or cookies required, no backend calls to LeetCode servers

---

## Quick Start & Setup

### 1. Prerequisites
- Node.js 20.9.0 or newer
- npm or pnpm

### 2. Installation
```bash
git clone https://github.com/ansh4590-ai/LeetCodeReviser.git
cd LeetCodeReviser
npm ci
```

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 4. Run Unit Tests
Unit tests run using Node's built-in test runner via `tsx`:
```bash
npm test
```
This tests:
- **Import parser:** official sample, trailing difficulty, slugs, URLs, checkmarks, noise filtering, and deduplication
- **Scheduling engine:** Easy/Hard/Forgot transitions, step caps, spreading imports, overdue ordering, rollover logic, leap years, month boundaries, and streak calculations.

### Check that each card rates the right problem

Use a fresh browser profile with a daily quota of at least two.

1. Import both lines below in one batch.

   ```text
   516. Longest Palindromic Subsequence Medium
   1143. Longest Common Subsequence Medium
   ```

2. On Today, click **Easy** on the second card. Only #516 should remain.
3. Reload Today and check that #516 is still due. In Library, #1143 should have one review and a due date seven days from today.
4. Return to Today and press **1**. In Library, #516 should now be due tomorrow.

### 5. Production Build
```bash
npm run build
npm start
```

---

## Environment Variables

In **Phase 1**, all storage is local in your browser via IndexedDB, so **no environment variables are required**.

In **Phase 2 (Supabase integration)**, the following environment variables will be used:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

---

## Application Routes

- `/`: Smart entry point (shows Landing if no problems imported yet; automatically redirects to Today once imported)
- `/today`: Daily spaced repetition review queue with keyboard shortcuts (`1` = Forgot, `2` = Hard, `3` = Easy)
- `/schedule`: Monthly calendar grid with day inspection panel
- `/library`: Searchable data table with difficulty filtering, manual tag management, and stage distribution
- `/stats`: Real analytics dashboard (streak, retention rate, 14-day bar chart, ladder maturity breakdown)
- `/import`: 4-step import walkthrough with safe console snippet and preview table
- `/landing`: Interactive product overview with live interval ladder simulator
- `/settings`: Daily review quota, light/dark theme switcher, and JSON backup export/import
- `/privacy`: Local-first privacy policy and trademark attribution

---

## Screenshots

| Dark Mode | Light Mode |
| --- | --- |
| ![Landing (Dark)](docs/screenshots/landing-dark.png) | ![Landing (Light)](docs/screenshots/landing-light.png) |
| ![Today Queue (Dark)](docs/screenshots/today-dark.png) | ![Today Queue (Light)](docs/screenshots/today-light.png) |
| ![Import Walkthrough (Dark)](docs/screenshots/import-dark.png) | ![Import Walkthrough (Light)](docs/screenshots/import-light.png) |

---

## Backup & Restore

Because browsers can clear IndexedDB when device storage is constrained, go to **Settings** (`/settings`) to download a timestamped `reviser-backup-YYYY-MM-DD.json` file anytime. You can restore this backup on any browser or device.
