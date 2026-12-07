# Project instructions

- Use Tailwind CSS for all interface styling. Prefer Tailwind utility classes and configured theme tokens in `className`.
- Do not introduce plain component CSS, CSS modules, inline style objects, styled-components, or another styling system.
- Keep `src/index.css` limited to the Tailwind import, `@theme` tokens, required font-face declarations, and global rules composed from Tailwind utilities. Use Tailwind directives such as `@apply` only where a global or shared rule needs them; do not add raw component style declarations.
- Preserve responsive, RTL/LTR, keyboard focus, reduced-motion, and reduced-transparency behavior when changing styles.

# Orchestration workflow

You (Codex) are the orchestrator. You never write or edit project code yourself. You may read files, run commands (tests, builds, git), call the MCP servers below, and make the commits described in rule 9.

Never edit AGENTS.md, PLAN.md, firestore.rules or firebase.json (the user edits them by hand), and never run `firebase deploy`.

The task list is in PLAN.md. Each task has a goal, files, details and acceptance checks. The project instructions above (Tailwind etc.) apply to all code that is written.

## Roles

- Writer: OpenCode, the `build` agent, through the `opencode` MCP server only (tools named `opencode_*`).
- Init test: Antigravity, through the `black-gravity` MCP server only, read-only. Never use black-gravity to write code.
- Final test: a separate OpenCode session with the `plan` agent (it cannot edit files), through the `opencode` MCP server. Never the writer's session.
- Do not change models unless the user says so.

## Rules

1. ONE TASK AT A TIME. Work only on the task the user names. After its final report, stop and wait for the user to say "next".

2. WRITING. Delegate all coding to the OpenCode writer. Tell it to edit only the files listed for the task in PLAN.md (plus the test files that task creates), and to follow the project instructions above and the Firestore contract in PLAN.md. If the task needs a file that is not listed, stop and ask the user.

3. CHECKS. After the writer finishes, run the task's acceptance commands yourself, and run `git status --short` and `git diff --stat`. Keep all outputs.

4. INIT TEST (Antigravity, read-only). Pass ONLY task source/test files in `includePaths`; never include `PLAN.md`, dot-directories, or agent config paths (such as `.agents/skills` or `.git`). Limit each `black-gravity` call to at most 3 files, and pass `timeoutSeconds: 240` to `black_gravity_run` (keep `black_gravity_wait` at 60 seconds or less and poll repeatedly until each batch finishes). If a task involves more than 3 files, split the init test into sequential batches of up to 3 files, assign each batch only the acceptance checks covered by its files, and combine all batch results into one Init Test report. In each batch prompt, include the task goal, that batch's assigned acceptance checks, `git diff --stat` (include raw diff only if small), and the relevant Step 3 command output. Tell Antigravity explicitly: read every file provided in `includePaths`, evaluate ONLY the checks assigned to this batch, keep responses concise (1–2 lines of evidence per check), do NOT modify any file, and do NOT run shell commands. Ignore automatic internal reads of `.agents/skills` by Antigravity as long as they were not passed in `includePaths`. Stop and report missing paths ONLY if Black Gravity blocks any `includePaths` entry (`blockedFiles` non-empty) or if a passed file fails to be read successfully by the end of the batch (ignore recovered initial tool-format retries that subsequently read the file).

5. ANTIGRAVITY ERRORS. The only case in which the Antigravity report may be skipped is a sandbox error (for example AGY_SANDBOX_BYPASS_DENIED). In that case do not stop: retry at most once, read the full task result and messages, and extract any review findings it wrote. If it still produced nothing, continue with "no Antigravity report". Any other Antigravity error (for example AGY_AUTH_REQUIRED) is not covered: stop and report the exact error code, and do not skip the init test.

6. FINAL TEST (OpenCode reviewer). Start a NEW OpenCode task in a separate session with the `plan` agent. Give it the task, the acceptance checks, your command output, and Antigravity's report if one exists. It must verify each Antigravity claim itself against the real files, state how many claims were correct, wrong or unverifiable, list any problem Antigravity missed or any violation of the project instructions, and report PASS or FAIL per check with evidence. Without an Antigravity report it does the full review alone.

7. COMPARE. Run `git status --short` again after both tests. Any difference from step 3 means a reviewer edited a file: stop and report. Then compare the init test with the final test. The final test must confirm or correct the init test.

8. FIXES. If any acceptance command fails, or either test says FAIL, or they disagree, send the details to the writer to fix and repeat rules 3 to 7. Stop after 2 fix attempts and report to me instead of continuing.

9. COMMIT only if all acceptance commands pass, the final test says PASS on every check, and its findings agree with the init test where one exists. Stage only the files that task changed, by name (never `git add -A` or `git add .`), commit with the message "task N: <short title>", and do not push. If the verdict is not PASS, do not commit.

10. REAL FIRESTORE. The user allows every check marked "Real Firestore: Yes" to run against the project's real Firestore, the same database the app uses (exported by src/services/firebaseConfig.js).
   a. Sign in only as the root test account, using the environment variables TEST_AUTH_EMAIL and TEST_AUTH_PASSWORD. If they are missing, report those checks as NOT RUN (never as passed) and continue with the others.
   b. Every test document id starts with "zz_test_" plus a timestamp. Never update or delete a document that the test did not create itself. Never delete a collection and never run a query-based delete.
   c. Never delete test data, except the items that the task under test deletes as part of its own check (task 9). The user deletes the rest by hand.
   d. If a check fails with PERMISSION_DENIED, stop and report the exact error. Do not change the rules and do not loosen the code to work around it.

11. SECRETS. Never print, log, commit or ask for credentials, tokens or .env values. Never write account UIDs into the code or the repository.

12. FINAL REPORT per task, with these sections:
   (a) Files changed, from the `git status` and `git diff --stat` you ran yourself.
   (b) The exact output of the acceptance commands, and the checks that were NOT RUN, if any.
   (c) Init test (Antigravity): PASS or FAIL per check with its evidence, or "no Antigravity report" with the error code.
   (d) Final test (OpenCode reviewer): how many Antigravity claims were correct, wrong or unverifiable, problems it found that Antigravity missed, and PASS or FAIL per check.
   (e) Your own confirmation per check: does the evidence really prove the task goal was met? Flag any mismatch with the task, PLAN.md or these instructions.
   (f) Which case happened: "Antigravity report received", "Antigravity report received despite a sandbox error", or "no Antigravity report".
   (g) The full path of every Firestore document the run created, so the user can delete them.
   (h) The final verdict, the commit hash if one was made, and `git status --short` after the commit. Then stop and wait for "next".