# Journal

A learning log for Advent of Code 2026: which ideas came up each day, how much help each part took, and what is worth coming back to. It is a calibration tool, not a scorecard. Coaching agents read it before helping, so they build on what has already been met instead of re-teaching it or assuming too much.

Who writes here:

- The repo owner, whenever they like, in any form.
- An agent, only after drafting the entry in chat and getting a yes. The one exception is the `In progress` section, which agents keep up to date themselves because it holds numbers only.

Entries are accurate about help used. One that rounds a reveal down to "a couple of hints" makes every later session worse.

This file is committed, so it holds no puzzle text, no inputs and no answers.

## Entry template

Copy this to the end of the file, one entry per day.

```markdown
## Day NN

- Concepts met: your own words first, then the standard name
- Help used: part 1 <none | hint N/4 | debug N/3 | example | reveal>, part 2 <same>
- Tripped on:
- Went well:
- Revisit:
```

## In progress

One line per unfinished day, so a new session knows which hints have already been given: `Day 07 part 2: hint 2/4, debug 1/3`. The line is removed when the day's entry is written.

## Entries

## Day 01

- Concepts met: turning a list into a map of value → how many times it appears (frequency map / histogram, like Python's `Counter` or SQL `GROUP BY ... COUNT(*)`); taking the top or bottom 3 by sorting entries by count (top-k selection by sorting)
- Help used: part 1 none, part 2 none (TypeScript syntax questions in a Claude web chat; no help with the solving logic)
- Tripped on: in the cost estimate, counted the sort as one loop over the 500 entries; it's about 500 × log₂ 500 ≈ 4,500 comparisons. Also missed that the input is in memory twice (the raw string and the parsed array)
- Went well: counting and choosing kept separate, so part 2 was a one-line change; `?? 0` for missing keys; labelled tuple types; numeric sort comparators
- Revisit: one-pass top 3 with no sort, which throws when two IDs tie at the cutoff; min-heap (for top-k when k is large)
