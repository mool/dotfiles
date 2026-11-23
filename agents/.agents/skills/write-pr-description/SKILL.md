---
name: write-pr-description
description: Rewrites a GitHub PR description from the actual diff and commits, and from the Linear ticket when one is referenced — short, accurate, no boilerplate. Use before requesting review, after a significant rebase, or when the body is auto-generated noise.
---

# Write PR description

Read what changed first, write second. The body is a claim about a diff, so every line in it has to be traceable to that diff.

Formatting follows the `info-design` skill — framing sentence, containers, register, cutting order. This skill adds only what is specific to PRs: the cap, where each section's facts come from, and the guardrails.

## When to invoke

- The body is auto-generated boilerplate, or too long to review.
- Commits were rebased or amended and the description is now stale.
- The user says "update the PR description" or "clean up the PR body".

## Where each section's facts come from

The diff and the ticket answer different questions. Do not let one stand in for the other.

| Section | Sourced from | Answers |
| --- | --- | --- |
| `## Summary` | Linear ticket if referenced, else commits | Why this exists |
| `## Changes` | the diff, only | What actually changed |
| `## Testing` | the diff, only | What a reviewer can't see |

**The diff wins.** Never claim a change that isn't in it. Where the ticket describes something the diff doesn't do — cut scope, a plan that changed mid-implementation — describe the diff and name what was deferred.

A body documenting intent instead of code is worse than none: review is the last cheap place to catch that gap.

## Step 1 — Gather

Run in parallel:

```bash
gh pr view --json number,title,body,headRefName,baseRefName
git log --oneline @{u}..
gh pr diff --name-only                       # which files
gh pr diff | git apply --stat                # how much, per file
gh pr diff > /tmp/pr-diff.txt && wc -l /tmp/pr-diff.txt
```

`gh pr diff` has no `--stat` flag — it prints help and exits, which is easy to mistake for success. Pipe the patch through `git apply --stat` instead.

All of these default to the PR for the current branch; append a number to target another. Over ~500 diff lines, work from the stat and file names rather than reading the whole patch.

**Then resolve the ticket.** Search the branch name, PR title, and body for an identifier matching `[A-Za-z]{2,}-\d+`, and upper-case whatever you find before using it.

Match case-insensitively or you will miss most of them: Linear-generated branches are lower-cased (`jason/se-359-dag-env-registry`, `calvin/ple-360-short-slug`) while hand-made ones often aren't (`DAT-1116-serve-proposal-confidence`). Titles are inconsistent too — some carry `(SE-359)`, some carry nothing — so check all three places and take the first hit.

Found one? Fetch it with the Linear MCP `get_issue`, which accepts the identifier directly, and read it for the problem statement only. No reference anywhere means the Summary comes from the commits — don't go hunting.

## Step 2 — Write

**Default cap: 200 words** in the body, title excluded. The caller may raise it. When they do, the cap moves and **nothing else does** — a longer description means *more bullets*, never longer ones.

- **`## Summary`** — 1–2 sentences on the problem being solved. Not a restatement of the title.
- **`## Changes`** — one bullet per logical change (a migration, a new module, a config var, a fix), not one per file. Lead with the component in backticks, then what it now does.
- **`## Testing`** — only when the strategy is non-obvious. "Unit tests pass" is visible in CI; omit the section entirely rather than saying nothing in it.
- **Describe behaviour, not filenames** — unless the filename is the point, as with a new migration.
- **Group by concern** once a PR spans more than ~5 files across unrelated areas (schema, server, config), rather than enumerating files.
- **Strip `<!-- CURSOR_SUMMARY -->` blocks.** Bot output is not a description.

### Bullets

Good — names the component, says what it does, gives the one non-obvious detail:

> - **`src/event-cleanup.ts`**: batched DELETE under `pg_try_advisory_lock` so only one pod runs cleanup at a time

Too vague — could describe any change:

> - Added cleanup logic to the event store module

## Step 3 — Update

```bash
gh pr edit <NUMBER> --body "$(cat <<'EOF'
## Summary
<1-2 sentences>

## Changes
- **`<component>`**: <what it does>

## Testing
<only if non-obvious>
EOF
)"
```

Defaults to the PR for the current branch and the current repo. Return the PR URL.

Add a generated-by footer only if the repo's merged PRs already carry one — check before assuming either way.

## Guardrails

- **Don't rewrite the title.** Body only, and preserve any ticket reference already in it.
- **Don't paste the ticket.** Its plan, alternatives, and acceptance criteria stay in Linear; the PR says what the diff does. One link is the whole reference.
