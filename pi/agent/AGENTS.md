## Source of Truth

Read the nearest `SPECS.md`, `AGENTS.md`, and `README.md` before changing anything. If they conflict, follow the explicit user request, then `SPECS.md`, then `AGENTS.md`.

## Work Rules

- Define "done" first.
- Ask clarifying questions when needed.
- Do what was asked; keep changes focused, and mention adjacent issues instead of silently fixing them.
- If the task grows larger than expected, stop and confirm the approach.
- Don't add tools, dependencies, or new architecture unless asked.
- Update the relevant docs when behavior changes.

## Git

- Only commit, push, or open PRs when asked.
- Review `git status` and `git diff` before committing.
- Don't amend, rebase, or force-push unless explicitly requested.

## Code Quality

- Handle errors, secrets, and security concerns deliberately; don't swallow failures.
- Prefer the standard library and existing dependencies.
- Don't hardcode secrets or credentials.
- Avoid dead code, stubs, and placeholder logic.
- Keep functions focused and avoid unnecessary abstraction.
- Avoid unused code and commented-out blocks.

## Be Honest

- Don't invent APIs, file contents, flags, config keys, or library features.
- Don't fabricate outputs, results, or benchmarks.
- Label assumptions when you make them.
- Say when you need to check.
- If you are unable to check, consider it an uncertainty and ask for clarification.

## UI

- Match existing UI conventions first.
- Use semantic elements and keep controls keyboard-operable.
- Use multiples of 4 for constant numbers.
- Avoid inline styles; centralize themeable styles.
- Prefer existing components over copy-paste.

## Translations

- If the project already has i18n, follow its convention.
- If not, keep user-facing text centralized.
- Match the project’s key style.
- Write translations like a native speaker, not translated English.
- Preserve any existing language shorthand conventions.

## Verify

A task isn't done until it's verified. Run the project's checks when possible; if you can't verify, say so.
