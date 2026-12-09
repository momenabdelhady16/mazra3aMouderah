# Project Agent Rules (`AGENTS.md`)

## 1. Single Source of Truth
- `PROJECT_SPECS.md` is the authoritative specification for all architecture, data models, Firestore rules, indexes, transactions, querying, routing, reporting, and testing.
- `DESIGN.md` and `.impeccable/design-full.md` are authoritative for visual design tokens, typography, surfaces, elevation, and UI baselines.
- Never contradict these documents, re-introduce retired v1 patterns, or invent unrequested features. If a requirement is ambiguous or contradictory, stop and escalate via the Fail-Fast protocol.

## 2. Ignored Paths & Zero Secrets
- **Never** read, reference, search, or modify `_archive/`, `node_modules/`, `dist/`, or `.git/`.
- **Never** write, print, hardcode, or commit real UIDs, user emails, API keys, service account files, or legacy admin aliases (`VITE_ROOT_AUTH_EMAIL`, `"root"` username mapping). All Firebase config must come from environment variables (`VITE_FIREBASE_*`), and tests must refuse to run without the Firebase Emulator active.

## 3. Hard Architecture Invariants
- **Firestore Enterprise Edition (`"inventory"` named DB):** Zero Cloud Functions and zero Auth Custom Claims. Every query must match an explicit `"density": "DENSE"` index in `firestore.indexes.json` (zero silent Full Collection Scans). Zero `onSnapshot` realtime listeners; use on-demand queries, `getCountFromServer`, and Firestore Pipelines.
- **Fail-Closed `/users/{uid}` RBAC:** Missing doc, `disabled !== false`, or missing `'read'` (unless `isRoot === true`) denies all access in both `firestore.rules` and UI. On `/users/{uid}`: `get` allows self (`request.auth.uid == uid`) or `can('reports')`, `list` allows `can('reports')` only, and `create, update, delete` are unconditionally `false`.
- **Immutable Bidirectional-Coupled History Events:** Every item write in `/{category}/{itemId}` must be paired in a single `runTransaction` with an immutable event in `/inventoryHistory/{category}/events/{eventId}` (`allow update, delete: if false;`), enforced in both directions by `firestore.rules`. Enforce `actorUid == request.auth.uid`, `actorName == /users/$(uid).displayName`, deterministic `del_${lastEventId}` IDs on deletes, self-only event reads (`actorUid == request.auth.uid`) for regular `read` users, and full event reads for Root/`reports`.
- **Numeric Precision & Bounds:** All quantity and currency arithmetic must use integer-hundredths (`0.01`) helpers. Enforce `0..1_000_000_000` (`1e9`) caps (`quantity > 0` on create), strict unit step validation (`1` for integer units, `0.01` for decimal units), and `movementTotal` rounded to `0.01` with `<= 0.005` tolerance in `firestore.rules`.
- **Mutation & Concurrency Contracts:** `Edit` must preserve item `updatedAt` unchanged (`n.updatedAt == o.updatedAt`). `Stocktake` modifies `quantity` + `reason` only (never `unit`, `cost`, or `minimumQuantity`). Enforce optimistic `expectedLastEventId` concurrency checks on `edit`, `delete`, `Dispense All`, duplicate-create `restock`, and per-row `stocktake`.
- **Frontend Baseline:** English-only LTR UI (`lang="en"`, `dir="ltr"`), Tailwind `sm:` (`640px`) mobile/desktop breakpoint, and `react-router` `BrowserRouter` passing group names via `?group=` query params.

## 4. Role & Explicit Model Routing
Switch models explicitly via the Model Picker at manual handoff/gate boundaries:
- **Orchestrator (Main Session):** `Gemini 4 Carbon` — owns `PLAN.md`, delegates one atomic task at a time, enforces verification and review gates, and performs per-task Git commits.
- **Implementer (`implementer`):** `Gemini 4 Neon` for routine tasks (scaffolding, models, tests, standard UI); `Gemini 4 Carbon` or `Sonnet 5.5` for complex rules, transactions, or sensitive `DESIGN.md` UI.
- **Code Reviewer (`code-reviewer`):** `Sonnet 5.5` — independent cross-family diff and spec review.
- **Security Auditor (`security-auditor`):** `Opus` (or external `GPT-6.2 Sol` on OpenCode at security gates).

## 5. Strict Per-Task Execution & Commit Cycle (One Atomic Task at a Time)
Execute strictly one task from `PLAN.md` end-to-end before touching the next:
- **Step A (Start):** Pick the next `[ ]` task (or resume a `[!]` task from its recorded stop point) in `PLAN.md` and mark it `[-]`.
- **Step B (Implement):** Delegate execution to `implementer` for that single task ID only. `implementer` **NEVER** runs `git commit` or `git push`.
- **Step C (Verify):** Run the task's exact Verification Command(s) and capture exact verbatim output.
- **Step D (Gate Review):** Run `code-reviewer` on the task diff, **AND** run `security-auditor` whenever the task touches `firestore.rules`, `firestore.indexes.json`, auth, RBAC, or transactions.
- **Step E (Per-Task Commit):** Proceed **ONLY** when Step C verification passes **AND** all required reviewers return `APPROVE` / `PASS`:
  1. Mark the task `[x]` in `PLAN.md`.
  2. Stage **ONLY** the task's changed files plus `PLAN.md` (**NEVER** `git add -A` or `git add .` blindly; **NEVER** touch `_archive/`).
  3. Commit using the exact format: `<type>(<task-id>): <concise summary of what was completed>` (e.g., `feat(R1-P1-T1): configure env-based firebaseConfig and emulator isolation`).
  4. Record the short commit hash next to the task in `PLAN.md` (amending the task commit cleanly) and verify `git status --short` is clean before starting the next task.

## 6. Fail-Fast Stop-on-Error & Resume Protocol (MANDATORY)
If **ANY** error occurs mid-cycle (runtime/command error, failing test, build error, spec contradiction/ambiguity, unexpected file conflict, `CHANGES_REQUESTED`, or `BLOCK`):
1. **HALT IMMEDIATELY.** Do **NOT** auto-retry blindly, do **NOT** skip the task, do **NOT** start the next task, and do **NOT** run `git commit`.
2. Mark the task `[!]` in `PLAN.md` with the exact failed step (e.g., `[!] Failed at Step C: emulator test`).
3. Return a structured **Error Report** to the user with **exact** 5 fields:
   - **Task ID & Failed Step:** e.g., `R1-P1-T4` — Step D `security-auditor`
   - **Exact Failure / Output:** verbatim error, failing test output, or blocking finding with `file:line`
   - **Current Working Tree:** exact output of `git status --short`
   - **Concrete Fix Options:** 1–2 minimal, actionable options
   - **Resume Point:** exact step to resume from once the user resolves/approves the fix (never redo already-passing steps unless files changed)
