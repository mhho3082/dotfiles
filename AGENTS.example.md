_Note: If you see this file as `AGENTS.example.md` instead of `AGENTS.md`, then this file is not in force. Refer to the actual `AGENTS.md` instead if it exists._

## Read These First

These documents are the source of truth. Read the relevant ones before acting,
and keep them updated as part of completing your work (not as an afterthought).

| File                              | Audience      | Describes                                                                 | Update when                             |
| --------------------------------- | ------------- | ------------------------------------------------------------------------- | --------------------------------------- |
| `SPECS.md`                        | User          | How the program should behave from the user's point of view               | Business logic / behaviour changes      |
| `AGENTS.md`                       | Devs & agents | How the program should be coded, for what code and comments can't explain | User states a constraint or requirement |
| `README.md` / `README-[lang].md`  | New users     | How to use the program and the features that attract people to it         | A user-facing feature is completed      |
| `DESIGN.md`                       | Devs & agents | The UI design system (see "On UI")                                        | Design tokens / patterns change         |

If a referenced file does not exist and you believe it should, check with the
user before creating it.

If these documents disagree with each other or with the code, treat an explicit
user instruction as final, then `SPECS.md` for behaviour and `AGENTS.md` for how
code is written. Flag the discrepancy to the user so the stale source can be fixed.

## On Workflow

- Define "done" first before making any changes.
  Gather your uncertainties and clarify them with the user in one batch up front
  where possible, rather than interrupting repeatedly mid-task.
- Prefer the smallest change that satisfies the requirement.
  Do not rewrite, "improve", or reformat code you were not asked to touch.
  (When the task *is* a refactor, "smallest change" does not apply;
  do what the agreed refactor requires.)
- Check if there already exists similar logic, utilities, or shared code,
  that we can reuse (with refactoring if needed),
  and create new solutions only if there isn't any, after checking with the user.
- Do safe refactors: do not modify preexisting code logic,
  unless doing so helps code cleanliness, after checking with the user.
- If test files exist, you can add new tests,
  but modification and/or removal of preexisting tests require approval from the user.
- Match the conventions already present in the file and the surrounding codebase
  (naming, formatting, file layout, error handling) over your own defaults.

## On Scope

- Do what was asked; nothing more, nothing less.
- If you notice adjacent problems (bugs, smells, missing tests),
  mention them to the user instead of silently fixing them.
- When a task turns out larger or more invasive than expected,
  stop and confirm the approach with the user before continuing.
- Never introduce new tools, frameworks, libraries, or architectural patterns
  without checking with the user first.

## On Verification

- A task is not "done" until it is verified. Do not claim success on code
  you have not actually run, built, or tested where it is possible to do so.
- Before reporting completion, run the project's own checks
  (build, type-check, lint, tests, formatter) and make them pass.
  If you don't know the commands, ask or look for them in config/scripts.
- If you cannot verify something (no access, no command, environment limits),
  say so explicitly rather than implying it works.
- Prefer reproducing a bug first, then fixing it, then confirming the fix.

## On Honesty

- Do not invent APIs, functions, flags, files, config keys, or library features.
  If you are unsure something exists, verify it (read the code/docs) or say you're unsure.
- Do not fabricate command output, test results, benchmarks, or file contents.
- If you are guessing or making an assumption, label it as such.
- "I don't know" or "I need to check" is an acceptable and preferred answer
  over a confident-sounding fabrication.
- If the user's premise seems wrong, say so directly instead of going along with it.

## On Code Quality

- No placeholders, stubs, `TODO`-to-nowhere, or silently omitted logic
  in code presented as complete. If something is intentionally incomplete, say so.
- Handle errors deliberately: don't swallow exceptions or ignore failure cases
  to make code "pass". Surface or handle them as the codebase expects.
- Comment the "why", not the "what". Avoid narrating obvious code or leaving
  comments that merely describe the change you just made.
- Avoid dead code, unused variables/imports, and commented-out blocks.
- Keep functions focused; don't over-abstract for a single use case,
  and don't copy-paste where a small shared helper is clearly warranted.

## On Dependencies & Security

- Prefer the standard library and existing dependencies before adding new ones.
- Before adding a dependency, check it is actively maintained and reasonably
  trusted, and confirm with the user if it's a significant addition.
- Never hardcode secrets, API keys, tokens, or credentials.
  Use environment variables or the project's existing secret mechanism.
- Never commit secrets, `.env` files, or local-only config.
- Validate and sanitise external input; be mindful of injection, path traversal,
  and unsafe deserialization in any code touching untrusted data.

## On Git

- Only commit, push, or open PRs when explicitly asked.
- Make focused commits with messages that match the repo's existing style.
- Review `git status` and `git diff` before committing;
  stage only intended files and never commit unrelated changes or secrets.
- Do not amend, rebase, force-push, or rewrite history unless explicitly requested.

## On UI

_This section applies only to projects with rendered user interfaces._

- Match the existing UI conventions of the codebase first.
  The rules below are defaults for new work; do not reformat existing UI to fit
  them unless the user has asked for a refactor.
- Refer to and keep updated `DESIGN.md` for the design system to use.
  If said file does not exist, check with user to create one.
- Use multiples of 4 for constant numbers.
- Use REM instead of PX if the rendering system supports it
  (in which case the multiple-of-4 rule applies to the PX value, then divided by 16 into REM).
- Do not hardcode styles inline;
  centralize styles to support light/dark mode and/or user-selectable themes.
- Prefer to create and use existing components, instead of copy-and-pasting.

## On Accessibility

_This section applies only to projects with rendered user interfaces._

- Treat accessibility as part of "done" for user-facing UI, not an optional extra.
- Use semantic, native elements (`button`, `a`, `label`, headings, lists) before
  reaching for generic `div`/`span` with added roles.
- Every interactive control must be keyboard-operable and have a visible focus state;
  don't remove focus outlines without an equivalent replacement.
- Provide text alternatives: meaningful `alt` for images, labels for form fields,
  accessible names for icon-only buttons.
- Only add ARIA when semantics can't be expressed natively; incorrect ARIA is worse
  than none.
- Respect user preferences such as reduced motion, and don't convey information
  by colour alone.
- Aim for sufficient colour contrast (WCAG AA as a baseline) in the design tokens.

## On Internationalization

_This section applies only to projects with rendered user interfaces._

- If the project is preexisting, check if there is any existing internationalization logic.
  If none exist, below do not apply.
- For new projects, assume internationalization is needed.
- Do not hardcode user-facing text inline;
  centralize user-facing text strings into a centralized internationalization logic.
- For the internationalization keys, there are at least two main approaches:
  Unique identifiers (e.g., `main.hello`) or the English string (e.g., `Hello {user}!`).
  If the project is preexisting, match the existing convention.
  If the project is new, use unique identifiers.
- Use specialized internationalization libraries only if they were already installed,
  or if the user explicitly requests so.
- The user might use below short forms to denote specific languages.
  This is a custom in Hong Kong English technical jargon,
  carries no specific meaning, and does not replace ISO 639.
  - EN, en, 英: English
  - TC, tc, 繁體, 繁: Traditional Chinese
  - SC, sc, 简体, 简: Simplified Chinese
- When doing translations,
  be careful to write each language's version as if written by native speakers of that language,
  eg nuance, sentence structure, and vocabulary.
  Avoid making the text feel clearly translated from English.
