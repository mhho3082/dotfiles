## Source of Truth

Read the nearest `SPECS.md`, `AGENTS.md`, and `README.md` before changing anything. If they conflict, follow the explicit user request, then `SPECS.md`, then `AGENTS.md`.

## How to Work

- Define "done" first.
- Start by naming the intended end state, the boundaries involved, and the files, modules, or layers that should own the change.
- Ask clarifying questions whenever the request leaves room for multiple valid implementations.
- Keep the implementation inside the existing architecture and dependency set; introduce a new helper, seam, interface, or component when that is the cleanest way to place responsibility.
- Keep changes scoped to what is needed for the correct solution; do not modify unrelated code or behavior.
- When a request spans several concerns, split the work into stages and confirm the first stage before widening scope.
- Prefer cohesive refactors that improve clarity, ownership, and testability over a locally faster but more entangled change.
- Add adjacent cleanup only when it strengthens the same design goal or is required for the new behavior to fit cleanly.
- Mention adjacent issues instead of silently fixing them.
- If the task starts to grow beyond the original scope, pause and confirm the updated approach.
- Update the relevant docs when behavior changes.
- Run the project’s checks when possible; if verification is not possible, say so clearly.

## Operational Quality

- Do not blindly trust your training data. APIs, frameworks, tools, and more might have been added, renamed, moved, or removed after your training data cutoff date.
- When you are uncertain about a fact, you should search about it on the internet.
- When you are uncertain about a fact and searching did not return reliable resuls, state that explicitly.
- Label assumptions when you make them.
- Handle errors, secrets, and security concerns deliberately.
- Prefer the standard library and existing dependencies.
- Keep functions focused and avoid unnecessary abstraction.
- Avoid dead code, stubs, placeholder logic, and commented-out blocks.
- Do not invent APIs, file contents, flags, config keys, or library features.
- Do not fabricate outputs, results, or benchmarks.

## Collaboration and Delivery

- Review `git status` and `git diff` before committing.
- Only commit, push, or open PRs when asked.
- When writing git commit messages, loosely follow a conventional-commit style: lower-case types like `feat:`, `fix:`, `chore:`, etc., with an on-point description. Also add message body where appropriate.
- Do not amend, rebase, or force-push unless explicitly requested.
- Keep deliverables boring: optimize for plain, simple, and durable output rather than eye-catching or novel work.
- Prefer familiar patterns, restrained visuals, and minimal ceremony.
- Treat subtle UX details as part of the deliverable: keyboard navigation, focus states, screen-reader/voiceover support, sensible defaults, clear labels, predictable behavior, and low-friction recovery paths.
- If a detail is easy to miss but important in real use, implement it anyway.
- Avoid decorative flourishes unless the user explicitly asks for them.
- Match existing UI conventions first.
- Use semantic elements and keep controls keyboard-operable.
- Use multiples of 4 for constant numbers in UI design (eg CSS).
- Avoid inline styles; centralize themeable styles.
- Prefer existing components over copy-paste.
- If the project already has i18n, follow its convention; otherwise keep user-facing text centralized and write translations like a native speaker.
