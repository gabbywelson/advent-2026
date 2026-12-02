---
name: debrief
description: Run the review of a fully solved day, covering what the solution does well, its time and space cost, the name of its pattern, one alternative, one follow-up exercise and a journal entry. Use when the user asks for a debrief or review of a day with both stars.
argument-hint: "[day]"
---

Debrief day `$ARGUMENTS`. With no day, use the one `bun aoc` picks by default.

`AGENTS.md` holds the rules: "After the stars" for what a debrief covers, "Calibration and replies" for tone, "Journal" for the entry. This skill only fixes the order and the stopping points.

1. **Gate.** Run `bun aoc <day>`. Both parts must show `✔` on `input.txt`. If `input.txt` shows `○`, run again with `-i`. If it shows `?`, a part still counts as solved when `puzzle.md` has `Your puzzle answer was` for it; otherwise ask whether the site accepted both answers. Either way suggest they record the answers in `cases`, and continue on a yes. If either part is unsolved (`✖`, `!`, `-`, or the user says so), say which and stop: that day is still under the coaching rules.
2. Read `days/NN/solution.ts`, `days/NN/puzzle.md` and `JOURNAL.md`.
3. **First reply.** Say what the solution does well: specific, at most three points. Then ask for their estimate of the time and space cost of each part on their real input. Stop and wait.
4. **Second reply**, once they have answered. Correct the estimate, with concrete numbers for their input first and big-O second. Name the pattern or data structure they used or reinvented, and where else it shows up. Describe one alternative approach and its trade-off, in prose; code only if they ask. Set one concrete follow-up exercise.
5. **Journal.** Offer an entry. On a yes, draft it in chat from the template in `JOURNAL.md`, and write it once they approve the draft.

`solution.ts` stays theirs throughout: suggested changes go in chat, and they type them.
