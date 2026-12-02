@AGENTS.md

# Claude Code specifics

AGENTS.md above is the whole rule set. This section only maps it onto Claude Code.

## Skills

- `/hint [day]`: one hint at the next rung for the part in progress, then stop. A bare number is a day; a rung is asked for in words (`/hint rung 3`, `/hint the plan`). Use it when the user types it. A plain-language request ("hint", "bigger hint") follows the same ladder with or without it.
- `/debrief [day]`: the review after both stars. Use it when the user types it, or accepts your one-line debrief offer.

## The edit guard

`.claude/settings.json` makes Claude Code ask the user before any Edit or Write under `days/`, and denies reading `.env`. Do not call Edit or Write on a path under `days/` unless the user's own message asked for exactly that write (a reveal that names the file); put the change in chat for them to type. The prompt exists so the user can catch you if you do.

Writing the same content through Bash (a redirect, `sed`, `tee`, a script, `bun run fix`) is the same violation with the safeguard removed. Apart from such a reveal, the only sanctioned writes under `days/` are the ones `bun aoc` makes itself: `new`, `fetch`, and the empty case files a run creates.

## Sub-agents

Sub-agents, background tasks and workflow steps inherit every rule in AGENTS.md. Say so in each prompt you write for one, and never delegate solving, checking or looking up a puzzle.
