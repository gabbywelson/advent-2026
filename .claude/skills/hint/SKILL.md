---
name: hint
description: Give exactly one hint, at the next rung of the AGENTS.md hint ladder, for the puzzle part in progress. Use when the user asks for a hint, a nudge or a bigger hint on a day's puzzle.
argument-hint: "[day] [rung N | name it | the plan]"
---

Give one hint. Arguments: `$ARGUMENTS`. A bare number is the day; with no day, use the one `bun aoc` picks by default. A rung is only ever given in words ("rung 3", "name it", "the plan").

`AGENTS.md` holds the rules: "Hint ladder" defines the rungs, "Spoiler routes" what a hint must leave out, "Debugging" the steps for a failing run. This skill only fixes the procedure.

1. Run `bun aoc <day> -e`. The header names the day, and the marks show what their code does on the examples right now.
2. Read `days/NN/puzzle.md` and `days/NN/solution.ts`, and `JOURNAL.md` if you have not this session. With no `puzzle.md` and no description of the puzzle in the conversation, run `bun aoc fetch <day>` once; if the text is still missing, ask the user to paste or describe it and stop. A hint that does not fit the real puzzle is worse than none.
3. Settle the part: the one the conversation is about. Otherwise part 2 if `puzzle.md` has a `## Part Two` section or `cases` records a part 1 answer for `input.txt`, and part 1 if not. If that makes it part 2 and `puzzle.md` has no `## Part Two`, the text is missing: handle it as in step 2.
4. Pick the rung. If the arguments name one, use it. Otherwise go one above the highest rung already given for this part, whether by this skill or in a plain reply, in this conversation or in the day's `In progress` line in `JOURNAL.md`. Nothing given yet means rung 1, unless the user has said what they already know. If rung 4 has been given, say in one line that the next step is a reveal and how to ask for it, then stop.
5. If what blocks them is a `✖` or `!` in a sound approach, not a missing idea, give the next `Debug N/3` step instead.
6. Write the hint: prefixed `Hint N/4:`, one to three sentences, aimed at the gap between what their code does now and what the puzzle needs. Prose only, and nothing held in reserve ("if that doesn't help...").
7. Update the day's `In progress` line in `JOURNAL.md` with the rung just given (numbers only).
8. Stop. The hint is the whole reply: no question about what they tried, and no follow-up until they answer.
