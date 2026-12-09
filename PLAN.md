# Implementation Execution Plan (`PLAN.md`)

> **Authority:** Strictly governed by [`PROJECT_SPECS.md`](./PROJECT_SPECS.md), [`DESIGN.md`](./DESIGN.md), and [`AGENTS.md`](./AGENTS.md). Execute **strictly one atomic task at a time** (Step A -> Step B -> Step C -> Step D -> Step E) with zero scope creep and mandatory Fail-Fast Stop-on-Error enforcement.

## Task Status Legend
- `[ ]` Pending
- `[-]` In Progress
- `[!]` Stopped on Error (must note failed step & resume point)
- `[x]` Verified, Reviewed & Committed

## Explicit Role & Model Routing
- **Orchestrator (Main Session):** `Gemini 4 Carbon` — owns `PLAN.md`, delegates tasks, enforces gates, performs per-task Git commits.
- **Implementer:** `Hydrogen High (Antigravity — production code only; tests, verification, review & git handled by Orchestrator)`
- **Code Reviewer (`code-reviewer`):** `Gemini 4 Carbon` (or `Sonnet 5.5` when switched manually at major gates) — mandatory on every task diff.
- **Security Auditor (`security-auditor`):** `Gemini 4 Carbon` (or `Opus` / `GPT-6.2 Sol` on OpenCode at security gates) — mandatory on every task touching `firestore.rules`, `firestore.indexes.json`, auth, RBAC, or transactions.

---

# Release 1 — Core Operations, RBAC & Audit Baseline

## Phase 1 — Foundation, Config & Security Contracts

- [x] **R1-P1-T1:** Configure dependencies (`react-router`, `@firebase/rules-unit-testing`), emulator test scripts, `firebase.json` emulators, `.gitignore`, and `.env.example`
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `package.json` (edit), `package-lock.json` (edit), `firebase.json` (edit), `.gitignore` (edit), `.env.example` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §1.1, §4.1, §9.2
  - **Implementation Scope:** Install `react-router` and `@firebase/rules-unit-testing`; add `"test:unit"`, `"test:rules"`, `"test:integration"`, and `"test"` scripts using `firebase emulators:exec --project demo-mazra3a --only auth,firestore`; add `"emulators"` block (`auth: 9099`, `firestore: 8080`, `singleProjectMode: true`) to `firebase.json`; un-ignore `firestore.rules` and `!.env.example` in `.gitignore`; remove `VITE_ROOT_AUTH_EMAIL` and add `VITE_USE_FIREBASE_EMULATOR=false` in `.env.example`.
  - **Verification Command:** `node -e 'const fs=require("node:fs"); const p=JSON.parse(fs.readFileSync("package.json","utf8")); const f=JSON.parse(fs.readFileSync("firebase.json","utf8")); const env=fs.readFileSync(".env.example","utf8"); if(!p.dependencies["react-router"]||!p.devDependencies["@firebase/rules-unit-testing"]||!p.scripts["test:unit"]||!p.scripts["test:rules"]||!p.scripts["test:integration"]||!p.scripts.test||!f.emulators?.firestore||!f.emulators?.auth||env.includes("VITE_ROOT_AUTH_EMAIL")) process.exit(1);' && ! git check-ignore -q firestore.rules`
  - **Commit Message Template:** `chore(R1-P1-T1): configure test scripts, emulator settings, and git hygiene`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P1-T2:** Refactor `firebaseConfig.js` to env-only configuration with Emulator wiring and hard-guard `tests/helpers/test-client.js`
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/services/firebaseConfig.js` (edit), `tests/helpers/test-client.js` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §1.1, §9.2
  - **Implementation Scope:** Remove all hardcoded Firebase config literals from `src/services/firebaseConfig.js`; resolve `VITE_FIREBASE_*` via dual Vite/Node `readEnv(key)` (`import.meta.env?.[key] ?? globalThis.process?.env?.[key] ?? ""`); connect Auth (`127.0.0.1:9099`) and named `"inventory"` Firestore (`127.0.0.1:8080`) emulators when `VITE_USE_FIREBASE_EMULATOR === "true"` or `FIRESTORE_EMULATOR_HOST` is set (supplying safe `demo-mazra3a` defaults only under emulator mode); enforce a hard guard in `tests/helpers/test-client.js` throwing immediately if neither `FIRESTORE_EMULATOR_HOST` nor `VITE_USE_FIREBASE_EMULATOR=true` is active.
  - **Verification Command:** `! grep -rnE "AIza|firebaseapp\.com" src/services/firebaseConfig.js && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build && node -e 'import("./tests/helpers/test-client.js").then(m => m.assertEmulatorActive ? (m.assertEmulatorActive(), process.exit(1)) : process.exit(1)).catch(e => { if (!/emulator/i.test(e.message)) process.exit(1); })'`
  - **Commit Message Template:** `feat(R1-P1-T2): wire env-based firebaseConfig and enforce emulator-only test guard`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P1-T3:** Clean up `authService.js` (remove `"root"` alias / `VITE_ROOT_AUTH_EMAIL` and add `sendPasswordReset`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/services/authService.js` (edit), `src/controllers/useAuthController.js` (edit transitional import until retired in Phase 4)
  - **Spec Reference:** `PROJECT_SPECS.md` §3.1, §9.1
  - **Implementation Scope:** Remove `"root"` username mapping, `VITE_ROOT_AUTH_EMAIL`, `app/unsupported-username`, and `app/root-auth-email-not-configured`; export `observeAuthState`, `signInWithEmail(email, password)` (trimming email, requiring `"@"` and non-empty untrimmed password), `sendPasswordReset(email)` (`sendPasswordResetEmail`), and `signOutUser()`; update `src/controllers/useAuthController.js` import to `signInWithEmail` so builds pass cleanly prior to Phase 4.
  - **Verification Command:** `! grep -rnE "VITE_ROOT_AUTH_EMAIL|unsupported-username|root-auth-email" src/ && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R1-P1-T3): enforce email-only authService and add password reset`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P1-T4:** Author Firestore Enterprise dense index manifest (`firestore.indexes.json`) and bind in `firebase.json`
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `firestore.indexes.json` (create), `firebase.json` (edit to add `"indexes": "firestore.indexes.json"`)
  - **Spec Reference:** `PROJECT_SPECS.md` §4.1, §4.2
  - **Implementation Scope:** Create `firestore.indexes.json` defining all **37** `"density": "DENSE"` indexes: 4 `COLLECTION`-scope index patterns across each of the 7 item collections (`28` indexes), 1 `COLLECTION`-scope `(itemId ASC, occurredAt DESC)` index on `"events"`, and all 8 `COLLECTION_GROUP`-scope `{category, type, actorUid}` + `occurredAt DESC` combinations on `"events"`. Add `"indexes": "firestore.indexes.json"` under `"firestore"` in `firebase.json`.
  - **Verification Command:** `node -e 'const fs=require("node:fs"); const idx=JSON.parse(fs.readFileSync("firestore.indexes.json","utf8")); const f=JSON.parse(fs.readFileSync("firebase.json","utf8")); if(f.firestore.indexes!=="firestore.indexes.json"||idx.indexes.length!==37||idx.indexes.some(i=>i.density!=="DENSE")) process.exit(1);'`
  - **Commit Message Template:** `feat(R1-P1-T4): add 37 dense Firestore Enterprise indexes manifest`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P1-T5:** Author complete `firestore.rules` (fail-closed `/users/{uid}`, anti-spoofing, bidirectional coupling & `Rules v2` event read boundary)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `firestore.rules` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §2.3–§2.5, §3.2, §3.3
  - **Implementation Scope:** Rewrite `firestore.rules` (`rules_version = '2'`) with zero hardcoded UIDs/emails: fail-closed `/users/{uid}` RBAC (`get` self or `can('reports')`, `list` `can('reports')`, `write: false`, `read` required for all `can(op)`), `actorName == /users/$(uid).displayName`, all 7 category item schemas with immutable identity + `groupKey`/`sortKey`/`searchText`, unit step checks (`1` vs `0.01`), `<= 0.005` `movementTotal` tolerance, `Edit` preserving `n.updatedAt == o.updatedAt` with 4-key `before`/`after` maps, `Stocktake` locking `unit`/`cost`/`minimumQuantity`, deterministic `del_${lastEventId}` + bounded 7-key `itemSnapshot`, reverse item mutation coupling on `/inventoryHistory/{category}/events/{eventId}`, and `match /{path=**}/events/{eventId}` read boundary (`can('reports')` vs self `actorUid == request.auth.uid`).
  - **Verification Command:** `! grep -E "ks9K|@" firestore.rules && firebase emulators:exec --project demo-mazra3a --only auth,firestore "node -e 'console.log(\"Emulator rules+indexes boot OK\")'"`
  - **Commit Message Template:** `feat(R1-P1-T5): enforce fail-closed RBAC and bidirectional audit coupling in firestore.rules`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

### Phase 1 Regression Check
- **Command:** `firebase emulators:exec --project demo-mazra3a --only auth,firestore "node -e 'console.log(\"Phase 1 Emulator Check OK\")'" && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`

---

## Phase 2 — Domain Models & Modular Services

- [x] **R1-P2-T1:** Implement pure validation/normalization/fixed-point math (`inventoryValidation.js`) and refactor 7-category schemas (`inventoryModel.js`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `src/models/inventoryValidation.js` (create), `src/models/inventoryModel.js` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §2.1–§2.3, §5.1, §9.1
  - **Implementation Scope:** Create `src/models/inventoryValidation.js` with `cleanDisplayText` (`NFC`), `normalizeText`, `escapeLikePattern`, collision-free `toSafeDocId` (`%25`/`%2F`/`%3A` encoding, `^__.*__$` escaping, 1,500-byte UTF-8 check), `buildGroupKey`, `buildSortKey`, `buildSearchText`, integer-hundredths helpers (`toScaledUnits`, `addQty`, `subQty`, `calcMovementTotal`), unit step & `1e9` validators, and operation input validators. Refactor `src/models/inventoryModel.js` to export all 7 category definitions (`tileTitleField`, `tileSubtitleField`, icon keys, `allowedUnits`), `UNIT_LABELS`, `IDENTITY_FIELD_LABELS`, `formatItemLabel`, `InventoryModelError`, and `mapInventoryItemDocument`, removing all retired v1 helpers (`name__type`, `ownerUid`, `collectionName`, `previousDates`/`createdAt` defaults).
  - **Verification Command:** `node -e 'import("./src/models/inventoryValidation.js").then(async v => { const m = await import("./src/models/inventoryModel.js"); if(v.addQty(0.1,0.2)!==0.3 || v.subQty(0.3,0.3)!==0 || v.calcMovementTotal(1.25,10.25)!==12.81 || m.inventoryCategoryIds.length!==7) process.exit(1); })'`
  - **Commit Message Template:** `feat(R1-P2-T1): add fixed-point validation helpers and canonical 7-category schemas`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P2-T2:** Refactor `inventoryHistoryModel.js` for all 6 R1+R2 event schemas and sortable/deterministic event IDs
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `src/models/inventoryHistoryModel.js` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §1.3, §2.5, §9.1
  - **Implementation Scope:** Implement `generateSortableEventId()` (`YYYYMMDDTHHMMSSZ_<rand8>` via `crypto.getRandomValues`), `buildDeleteEventId(lastEventId)` (`del_${lastEventId}`), and `buildHistoryEvent` enforcing the mandatory 8-field R1->R2 reporting header (`category`, `itemId`, `itemLabel`, `unit`, `type`, `actorUid`, `actorName`, `occurredAt`) and strict per-type payloads for `purchase`, `restock`, `dispense`, `edit` (4-key `before`/`after` maps + `reason`), `stocktake` (`delta`, `reason`, `stocktakeSessionId`), and `delete` (`deletedQuantity`, `unitCost`, `reason`, 7-key `itemSnapshot`).
  - **Verification Command:** `node -e 'import("./src/models/inventoryHistoryModel.js").then(h => { const id = h.generateSortableEventId(); if(!/^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$/.test(id) || h.buildDeleteEventId(id) !== "del_"+id) process.exit(1); })'`
  - **Commit Message Template:** `feat(R1-P2-T2): implement R1/R2 immutable history event builder and event ID generators`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P2-T3:** Create `userService.js` and `inventoryQueries.js` (server counts, unfiltered group Pipeline, alphabetical pagination, 3-scope search & history queries)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/services/userService.js` (create), `src/services/inventoryQueries.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §2.4, §3.2, §4.2, §6.2, §6.3, §9.1
  - **Implementation Scope:** Create `src/services/userService.js` (`getUserProfile(uid)`, `listUsersForReports()`). Create `src/services/inventoryQueries.js` implementing `getAllCategoryAvailableCounts` (`getCountFromServer`), unfiltered Pipeline `getCategoryGroups` (`first(groupField)`, `countIf(quantity > 0)` as `availableCount`, `countAll()` as `totalCount`), `getGroupItems` (`available` and `outOfStock` modes ordered by `sortKey ASC, documentId() ASC`), `getGroupOutOfStockCount`, Pipeline substring searches (`searchCategory`, `searchGroup`, `searchAll` applying `normalizeText` `>= 2` char minimum and `%`/`_` escaping), `getUserActivity` (`collectionGroup('events')` on `(actorUid ASC, occurredAt DESC)`), and `getItemHistory` (`(itemId ASC, occurredAt DESC)`). Zero `onSnapshot` usage.
  - **Verification Command:** `! grep -rn "onSnapshot" src/services/ && VITE_USE_FIREBASE_EMULATOR=true node -e 'import("./src/services/userService.js").then(() => import("./src/services/inventoryQueries.js")).then(q => { if(!q.getCategoryGroups || !q.searchGroup || !q.getUserActivity || !q.getItemHistory) process.exit(1); })'`
  - **Commit Message Template:** `feat(R1-P2-T3): add userService and Enterprise-indexed inventoryQueries module`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P2-T4:** Create atomic transactional `inventoryCommands.js` and retire legacy `inventoryService.js` & v1 root tests
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/services/inventoryCommands.js` (create), `src/services/inventoryService.js` (delete), `src/controllers/useInventoryController.js` (edit transitional imports until retired in Phase 4), `tests/category-identity.test.js` (delete), `tests/inventory-create.test.js` (delete), `tests/inventory-history.test.js` (delete), `tests/inventory-paths.integration.test.js` (delete), `tests/inventory-create.integration.test.js` (delete), `tests/inventory-restock.integration.test.js` (delete), `tests/inventory-dispense.integration.test.js` (delete), `tests/inventory-edit.integration.test.js` (delete), `tests/inventory-adjustment.integration.test.js` (delete), `tests/inventory-delete.integration.test.js` (delete), `tests/inventory-history.integration.test.js` (delete), `tests/inventory-history-query.integration.test.js` (delete)
  - **Spec Reference:** `PROJECT_SPECS.md` §5.2, §5.3 (#1–#5), §9.1
  - **Implementation Scope:** Implement Release 1 `runTransaction` commands in `src/services/inventoryCommands.js` resolving `actorName` strictly from `/users/{uid}.displayName`: `createItem` (`quantity > 0`, throws `inventory/item-already-exists` with `details.existingItem`), `restockItem` (strict `quantity <= minimumQuantity` gate + optional `expectedLastEventId`), `dispenseItem` (`isDispenseAll` + `expectedLastEventId`), multi-field `editItem` (4 fields + mandatory `reason` + mandatory `expectedLastEventId`, omitting `updatedAt` so `updatedAt` stays unchanged), and single-item `deleteItem` (mandatory `reason` + `expectedLastEventId`, `del_${lastEventId}`, bounded 7-key `itemSnapshot`). Delete legacy `src/services/inventoryService.js` and legacy root test files; minimally adapt `src/controllers/useInventoryController.js` imports so `vite build` passes cleanly until Phase 4.
  - **Verification Command:** `! test -f src/services/inventoryService.js && VITE_USE_FIREBASE_EMULATOR=true node -e 'import("./src/services/inventoryCommands.js").then(c => { if(!c.createItem || !c.restockItem || !c.dispenseItem || !c.editItem || !c.deleteItem || c.deleteItems) process.exit(1); })' && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R1-P2-T4): implement transactional inventoryCommands and retire legacy inventoryService`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

### Phase 2 Regression Check
- **Command:** `VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build && firebase emulators:exec --project demo-mazra3a --only auth,firestore "VITE_USE_FIREBASE_EMULATOR=true node -e 'Promise.all([import(\"./src/models/inventoryModel.js\"),import(\"./src/models/inventoryValidation.js\"),import(\"./src/models/inventoryHistoryModel.js\"),import(\"./src/services/inventoryCommands.js\"),import(\"./src/services/inventoryQueries.js\")]).then(()=>console.log(\"Phase 2 Modules OK\"))'"`

---

## Phase 3 — Automated Verification Gates (Backend)

- [x] **R1-P3-T1:** Author pure unit test suite for schemas, Unicode/NFC normalization, `toSafeDocId`, fixed-point math, and history events (`tests/unit/`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `tests/unit/inventory-model.test.js` (create), `tests/unit/inventory-validation.test.js` (create), `tests/unit/inventory-history.test.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §2.1–§2.5, §5.1, §9.3 (#1)
  - **Implementation Scope:** Write comprehensive `node:test` unit suites asserting all 7 category schemas, `UNIT_LABELS` step rules, `formatItemLabel`, `cleanDisplayText` vs `normalizeText` (`NFC`, `"NPK 20/20/20"`, `"50% WP"`, Arabic/Unicode), `toSafeDocId` collision freedom (`/` vs `-`, `::`, `^__.*__$`, 1,500-byte UTF-8 boundary), integer-hundredths math (`0.1 + 0.2 === 0.3`, `0.3 - 0.3 === 0`, `calcMovementTotal` `0.01` rounding & `1e9` overflow rejection), `generateSortableEventId`, `buildDeleteEventId`, and all 6 `buildHistoryEvent` payloads.
  - **Verification Command:** `npm run test:unit`
  - **Commit Message Template:** `test(R1-P3-T1): add unit tests for schemas, NFC normalization, fixed-point math, and events`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P3-T2:** Author adversarial Firestore Security Rules Emulator test suite (`tests/rules/`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `tests/rules/rbac-and-users.test.js` (create), `tests/rules/bidirectional-audit-and-invariants.test.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §3.2, §3.3, §9.3 (#2)
  - **Implementation Scope:** Use `@firebase/rules-unit-testing` against the Firestore Emulator to test positive and adversarial negative (`permission-denied`) vectors: fail-closed `/users/{uid}` (unauthenticated, missing doc, `disabled: true`, empty `displayName`, missing `'read'`, `dispense`-only attempting `edit`/`delete`/`create`/`restock`/`adjust`/`list users`, client writes to `/users/{uid}`), `actorName` anti-spoofing, standalone event creation denial, uncoupled item write denial, event immutability (`update`/`delete` denied), `collectionGroup('events')` self-only read boundary for `read` users vs full reads for `reports`/Root, `<= 0.005` `movementTotal` tolerance (`1.25 * 10.25 = 12.81` pass, `12.80` fail), `Edit` `n.updatedAt == o.updatedAt` enforcement, `Stocktake` `unit`/`cost`/`minimumQuantity` immutability, and `del_${lastEventId}` + 7-key `itemSnapshot` validation.
  - **Verification Command:** `npm run test:rules`
  - **Commit Message Template:** `test(R1-P3-T2): add adversarial Firestore Emulator security rules test suite`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P3-T3:** Author Auth + Firestore Emulator integration suite for R1 commands, concurrency conflicts, and indexed queries (`tests/integration/`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `tests/helpers/test-client.js` (edit if seeding helpers needed), `tests/integration/inventory-commands.test.js` (create), `tests/integration/inventory-queries.test.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §5.3 (#1–#5), §6.2, §6.3, §9.3 (#2)
  - **Implementation Scope:** Test end-to-end client service modules against Auth + Firestore Emulators (`"inventory"` named DB): `createItem` + duplicate error `details.existingItem`, `restockItem` strict `quantity <= minimumQuantity` gate, `dispenseItem` & `Dispense All` zero-crossing (`0.1 + 0.2 - 0.3 === 0`), multi-field `editItem` preserving exact `updatedAt`, single-item `deleteItem` (`del_${lastEventId}`), stale `expectedLastEventId` concurrency rejections (`inventory/concurrency-conflict` with `details.liveItem`) across `editItem`/`deleteItem`/`dispenseItem`/`restockItem`, `getAllCategoryAvailableCounts`, `getGroupItems` (`available` vs `outOfStock` alphabetical `sortKey`), `getGroupOutOfStockCount`, `getUserActivity`, `getItemHistory`, and Pipeline queries (`getCategoryGroups`, `searchCategory`, `searchGroup`, `searchAll`).
  - **Verification Command:** `npm run test:integration`
  - **Commit Message Template:** `test(R1-P3-T3): add Emulator integration tests for R1 commands, concurrency, and queries`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

### Phase 3 Regression Check
- **Command:** `npm test && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`

---

## Phase 4 — Release 1 UI Rebuild

- [x] **R1-P4-T1 (`41be016`):** Set English LTR HTML/CSS baseline (`index.html`, `src/index.css`) and build accessible Tailwind UI primitives (`src/components/ui/`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `index.html` (edit), `src/index.css` (edit), `src/components/ui/Icons.jsx` (create), `src/components/ui/Button.jsx` (create), `src/components/ui/Input.jsx` (create), `src/components/ui/Select.jsx` (create), `src/components/ui/Modal.jsx` (create), `src/components/ui/Badge.jsx` (create), `src/components/ui/Toast.jsx` (create), `src/components/ui/Breadcrumb.jsx` (create), `src/components/ui/EmptyState.jsx` (create), `src/components/shared/BrandMark.jsx` (delete)
  - **Spec Reference:** `PROJECT_SPECS.md` §8.1, §9.1; `DESIGN.md`; `.impeccable/design-full.md`
  - **Implementation Scope:** Lock `index.html` to `<html lang="en" dir="ltr">` and `<title>Farm Manager's Inventory</title>`; align `src/index.css` `@theme` tokens, `Cairo` `@font-face`, `sm:` (`640px`) responsive typography, `tabular-nums`, `:focus-visible`, and `prefers-reduced-motion`; create reusable accessible primitives in `src/components/ui/` (`Modal` with focus trap, initial focus, focus restoration, and dismissal lock when `isSaving === true`; `44px` `min-h-11` mobile touch targets; `Toast` provider/banner; all 7 category icons + action icons in `ui/Icons.jsx`); delete dead `BrandMark.jsx`.
  - **Verification Command:** `npm run test:unit && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R1-P4-T1): establish English LTR design baseline and accessible Tailwind UI primitives`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P4-T2 (`e934d18`):** Build `AuthContext`, fail-closed `PermissionsContext`, `BrowserRouter` shell, and rebuilt `AuthView` (`/login`) preserving exact visual baseline
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/contexts/AuthContext.jsx` (create), `src/contexts/PermissionsContext.jsx` (create), `src/components/auth/AuthLoadingScreen.jsx` (edit), `src/components/auth/AuthHeader.jsx` (edit), `src/components/auth/LoginPanel.jsx` (edit), `src/components/auth/LoginForm.jsx` (edit), `src/components/auth/UsernameField.jsx` (delete, replaced by email `Input`), `src/components/auth/PasswordField.jsx` (edit), `src/components/auth/AuthAccountNote.jsx` (edit), `src/components/auth/AuthErrorMessage.jsx` (edit), `src/components/auth/AuthSubmitButton.jsx` (edit), `src/components/auth/FarmStoryPanel.jsx` (edit), `src/components/auth/AuthPageFooter.jsx` (edit), `src/components/auth/AuthStatePreview.jsx` (delete), `src/components/shared/LanguageToggle.jsx` (delete), `src/pages/LoginPage.jsx` (create), `src/views/AuthView.jsx` (delete)
  - **Spec Reference:** `PROJECT_SPECS.md` §3.1, §3.2, §6.1, §8.2; `DESIGN.md`
  - **Implementation Scope:** Create `AuthContext` (clean sign-out resetting all in-memory state + `sessionStorage`) and `PermissionsContext` (fail-closed `/users/{uid}` hydration, `can(op)` incl. `viewCost`, dedicated **Access Restricted** blocking screen when `/users/{uid}` is missing/disabled/lacks `read`, deep-link preservation during auth/RBAC loading). Rebuild `/login` (`LoginPage` + `src/components/auth/*`) in English LTR preserving the exact visual design (`/farm-courtyard.jpg` + `bg-greenDeep/65`, frosted two-column `0.94fr / 1.06fr` card collapsing at `sm:` `640px`, semantic `<h1 id="welcome">Welcome back</h1>`, Email + Password inputs, inline `Forgot password?` reset mode via `sendPasswordReset`, complete Firebase error mapping, and public `/al-moudira-logo-ar.webp` + `/al-moudira-logo-en.webp` URLs with white emboss filter).
  - **Verification Command:** `! grep -rn "mazra3a-language" src/components/auth src/contexts src/pages && npm run test:unit`
  - **Commit Message Template:** `feat(R1-P4-T2): implement AuthContext, fail-closed PermissionsContext, and exact-baseline LoginPage`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P4-T3 (`c8bf5d2`):** Build `AppShell`, 3-level browse hierarchy (`/`, `/category/:categoryId`, `?group=`), visual status outlines, 3-scope Pipeline search, scroll restoration, and retire legacy controllers/views
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `src/App.jsx` (edit), `src/hooks/useRouteScrollMemory.js` (create), `src/hooks/useStaleFocusRefresh.js` (create), `src/components/layout/AppShell.jsx` (create), `src/components/layout/Header.jsx` (create), `src/components/layout/ActionBar.jsx` (create), `src/components/inventory/CategoryCard.jsx` (create), `src/components/inventory/GroupTile.jsx` (create), `src/components/inventory/ItemTile.jsx` (create), `src/pages/HomePage.jsx` (create), `src/pages/CategoryPage.jsx` (create), `src/controllers/useAppController.js` (delete), `src/controllers/useAuthController.js` (delete), `src/controllers/useInventoryController.js` (delete), `src/views/InventoryDashboard.jsx` (delete), `src/components/inventory/Header.jsx` (delete), `src/components/inventory/NavBar.jsx` (delete), `src/components/inventory/CategoryTile.jsx` (delete), `src/components/inventory/CategoryInventoryPage.jsx` (delete), `src/components/inventory/AddItemModal.jsx` (delete), `src/components/shared/Icons.jsx` (delete)
  - **Spec Reference:** `PROJECT_SPECS.md` §6.1–§6.4, §8.1, §8.3, §9.1; `DESIGN.md`
  - **Implementation Scope:** Wire `BrowserRouter` in `src/App.jsx` (`/login`, `/`, `/category/:categoryId`, `/activity`, `* -> Navigate to="/" replace`) with dynamic `document.title`; build `Header` (compact/truncated mobile email + pending-safe Sign Out) and `ActionBar` (permission-gated buttons, explicit Refresh, `350ms` debounced contextual search with `normalizeText` `>= 2` char gate, stale-response cancellation, out-of-stock inclusion, partial-failure retry); build `HomePage` (7 `CategoryCard`s with icons + `getCountFromServer` badges) and `CategoryPage` (`GroupTile`s with **red outline** on `availableCount === 0 && totalCount > 0`; `?group=` `ItemTile`s sorted by `sortKey`, `Load More`, `Show out-of-stock (N)` toggle, **yellow warning outline** on `0 < quantity <= minimumQuantity`, `Out of Stock` badge on `quantity === 0`, `viewCost` hiding, and `sm:` `640px` desktop inline buttons vs mobile tap-to-expand `44px` drawer); implement `60s` tab-focus refresh and `sessionStorage` `loadedCount` (`<= 250`) + `window.scrollY` restoration; delete all legacy `controllers/`, `views/`, and v1 `components/`.
  - **Verification Command:** `! grep -rn "window\.location\.hash" src/ && ! grep -rn "mazra3a-language" src/ && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R1-P4-T3): rebuild 3-level BrowserRouter inventory UI, Pipeline search, and scroll restoration`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P4-T4 (`ad1d4e7`):** Build and wire transactional operation modals (Purchase + Duplicate-to-Restock, Restock, Dispense / `Dispense All`, Multi-Field `Edit` & Hard `Delete`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/components/inventory/PurchaseModal.jsx` (create), `src/components/inventory/RestockModal.jsx` (create), `src/components/inventory/DispenseModal.jsx` (create), `src/components/inventory/EditModal.jsx` (create), `src/components/inventory/DeleteConfirmModal.jsx` (create), `src/components/layout/AppShell.jsx` (edit), `src/pages/HomePage.jsx` (edit), `src/pages/CategoryPage.jsx` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §5.1, §5.3 (#1–#5), §8.1, §8.3; `DESIGN.md`
  - **Implementation Scope:** Build `PurchaseModal` (dynamic `identityFields`, unit step `1`/`0.01`, `1e9` & `movementTotal <= 1e9` pre-validation, duplicate auto-redirect when `quantity > minimumQuantity`, and combined-state preview + `expectedLastEventId` confirmation when `quantity <= minimumQuantity` and units match), `RestockModal` (strict `quantity <= minimumQuantity` gate), `DispenseModal` (top-bar item picker & tile-locked modes, partial dispense + `Dispense All` with `expectedLastEventId` conflict re-confirm), `EditModal` (`can('edit')`, edits `quantity`/`cost`/`minimumQuantity`/`unit` + mandatory `reason` + `expectedLastEventId`), and `DeleteConfirmModal` (`can('delete')`, item identity confirmation + mandatory `reason` + `expectedLastEventId`). Lock modal dismissal while `isSaving`, suppress tab-focus refresh while modals are open, and apply targeted in-place UI/count updates with `Toast` notifications (zero full-page skeleton wipes).
  - **Verification Command:** `npm run test:unit && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R1-P4-T4): add transactional Purchase, Restock, Dispense, Edit, and Delete modals`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R1-P4-T5 (`13371ba`):** Build Per-User Activity Log (`/activity`) and Admin Single-Item History slide-over (`ItemHistoryDrawer`)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: implementer -> opencode/deepseek-v4.1-flash-free --variant high (via opencode run)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/pages/ActivityPage.jsx` (create), `src/components/inventory/ItemHistoryDrawer.jsx` (create), `src/App.jsx` (edit), `src/pages/CategoryPage.jsx` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §1.2, §2.5, §3.2, §6.1, §9.1; `DESIGN.md`
  - **Implementation Scope:** Build `ActivityPage` (`/activity`, reverse-chronological `Load More` feed querying `getUserActivity` for `auth.user.uid` on regular `read` accounts, plus user-picker filter via `listUsersForReports()` when `can('reports')` is `true`, hiding `unitCost`/`movementTotal` when `!can('viewCost')`). Build `ItemHistoryDrawer` (accessible slide-over/modal triggered from `ItemTile` `History` action strictly when `can('reports')` is `true`, displaying paginated `getItemHistory` events including structured `edit` `before`/`after` diffs, `restock`/`purchase` costs, `dispense`, and `stocktake` deltas).
  - **Verification Command:** `npm run test:unit && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R1-P4-T5): add Per-User Activity Log page and Admin Item History drawer`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

### Phase 4 Regression Check (Release 1 Completion Gate)
- **Command:** `npm test && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`

---

# Release 2 — Batch Stocktake, Executive Reports & Print/PDF Export

## Phase 5 — Batch Stocktake

- [x] **R2-P5-T1 (`5ea5693`):** Implement `submitStocktakeBatch` transactional command (max 100 rows, shared `stocktakeSessionId`, per-row concurrency isolation) & Emulator tests
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: Hydrogen High (Antigravity — production code only; tests, verification, review & git handled by Orchestrator)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/services/inventoryCommands.js` (edit), `tests/unit/stocktake-validation.test.js` (create), `tests/integration/stocktake-batch.test.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §5.3 (#6), §9.3
  - **Implementation Scope:** Add `submitStocktakeBatch` to `src/services/inventoryCommands.js`: enforce `1..100` changed-row cap (`inventory/stocktake-batch-limit-exceeded`), upfront all-or-nothing validation of every changed row (`quantity` matching locked `unit` step + mandatory trimmed `reason` `1..500` chars; `unit`, `cost`, and `minimumQuantity` never accepted), shared `stocktakeSessionId = "stk_" + generateSortableEventId()`, bounded concurrency pool (`10` parallel `runTransaction` calls) checking `(expectedLastEventId, expectedQuantity, expectedUnit)` per item, updating `updatedAt: serverTimestamp()`, writing `stocktake` events, and returning per-row `{ succeeded, conflicts, errors }`. Add unit and Emulator integration tests verifying `>100` cap, invalid-row upfront abort, partial concurrency conflict isolation, and unit-change rejection.
  - **Verification Command:** `npm run test:unit && npm run test:integration`
  - **Commit Message Template:** `feat(R2-P5-T1): implement submitStocktakeBatch command and Emulator concurrency tests`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R2-P5-T2 (`a70c5f0`):** Build inline Category Stocktake UI mode (`StocktakeBar`, inline tile quantity inputs, upfront validation & conflict retry UX)
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: Hydrogen High (Antigravity — production code only; tests, verification, review & git handled by Orchestrator)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `src/components/inventory/StocktakeBar.jsx` (create), `src/components/inventory/ItemTile.jsx` (edit), `src/components/layout/ActionBar.jsx` (edit), `src/pages/CategoryPage.jsx` (edit)
  - **Spec Reference:** `PROJECT_SPECS.md` §3.2, §5.3 (#6), §6.1, §6.4; `DESIGN.md`
  - **Implementation Scope:** Gate Stocktake mode on `can('adjust')`; switch `ItemTile`s in-place into pre-filled `Actual Quantity` inputs (`unit`, `cost`, and `minimumQuantity` locked read-only) with live `Delta` (`subQty(actual, recorded)`) badge and optional per-row reason override; build `StocktakeBar` with mandatory global `Session Reason`, changed-row counter (`X / 100`), `Save Stocktake`, and `Cancel`; keep user in Stocktake view with inline row errors if pre-commit validation fails; suppress background focus refresh while dirty; surface conflicted rows with live balances and `Retry Failed Rows` on partial concurrency conflicts.
  - **Verification Command:** `npm run test:unit && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R2-P5-T2): add inline Category Stocktake UI mode with validation and conflict retry`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

### Phase 5 Regression Check
- **Command:** `npm test && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`

---

## Phase 6 — Reports, Print/PDF Export & Pre-Launch Gate

- [x] **R2-P6-T1 (`9c828cd`):** Implement `Africa/Cairo` DST-safe date boundaries, `collectionGroup('events')` report queries, `Pipeline aggregate` Spend KPIs & tests
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: Hydrogen High (Antigravity — production code only; tests, verification, review & git handled by Orchestrator)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `src/models/reportDateRange.js` (create), `src/services/inventoryQueries.js` (edit), `tests/unit/report-date-range.test.js` (create), `tests/integration/reports-queries.test.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §4.2 (#30–#37), §7.1–§7.3, §9.3
  - **Implementation Scope:** Create `src/models/reportDateRange.js` using `Intl.DateTimeFormat` pinned to IANA `"Africa/Cairo"` (resolving dynamic `UTC+2` winter / `UTC+3` summer DST offsets, never hardcoded `+02:00`) for specific month, last 30d, 3m, 6m, and custom month-to-month (`<= 24` months). Extend `src/services/inventoryQueries.js` with `getReportEventsPage` (`collectionGroup('events')` hitting Indexes #30–#37), `getReportSummaryKpis` (server `db.pipeline().collectionGroup("events").aggregate(...)` computing `totalMovements`, `totalSpendEgp` strictly over `purchase` + `restock` excluding `edit`/`delete`, and per-`unit` `totalIn`/`totalOut`), and `getReportExportRows` (`MAX_EXPORT_ROWS = 2000`). Add unit tests for DST boundaries and Emulator integration tests across all 8 `{category, type, actorUid}` filter combinations.
  - **Verification Command:** `npm run test:unit && npm run test:integration`
  - **Commit Message Template:** `feat(R2-P6-T1): add Africa/Cairo DST report ranges, collectionGroup queries, and Pipeline Spend KPIs`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R2-P6-T2 (`db8ff16`):** Build Reports page (`/reports`) and `@media print` multi-page Print/PDF table export
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: Hydrogen High (Antigravity — production code only; tests, verification, review & git handled by Orchestrator)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates)`
  - **Target Files:** `src/components/reports/ReportFilters.jsx` (create), `src/components/reports/ReportKpiBar.jsx` (create), `src/components/reports/ReportTable.jsx` (create), `src/components/reports/PrintableReportTable.jsx` (create), `src/pages/ReportsPage.jsx` (create), `src/App.jsx` (edit), `src/components/layout/ActionBar.jsx` (edit), `src/index.css` (edit print styles if needed)
  - **Spec Reference:** `PROJECT_SPECS.md` §6.1, §7.1–§7.3, §8.1; `DESIGN.md`
  - **Implementation Scope:** Gate `/reports` and top-bar `Reports` button strictly on `can('reports')`; build `ReportFilters` (multi-select op types, category, `/users` dropdown via `listUsersForReports()`, `Africa/Cairo` presets & custom month-to-month), `ReportKpiBar` (server-aggregated total movements, `purchase` + `restock` Spend `EGP` respecting `viewCost`, and per-unit totals), `ReportTable` (`occurredAt DESC` + `Load More`), and `PrintableReportTable` (`Print / Save as PDF` fetching up to `2,000` rows, displaying narrow-filter notice if `totalMovements > 2000`, formatting multi-page `@media print` table with repeating `thead`, `break-inside: avoid`, active filter metadata, and hidden app chrome; zero CSV).
  - **Verification Command:** `npm run test:unit && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `feat(R2-P6-T2): build Reports page and print-optimized PDF table export`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

- [x] **R2-P6-T3 (`69feabc`):** Add automated release-readiness audit test (`tests/unit/release-readiness.test.js`) and execute static + Emulator pre-launch verification
  - **Models & Agents:** `Orchestrator: Gemini 4 Carbon` | `Implementer: Hydrogen High (Antigravity — production code only; tests, verification, review & git handled by Orchestrator)` | `Gate: code-reviewer (Gemini 4 Carbon; optional Sonnet 5.5 at major gates) + security-auditor (Gemini 4 Carbon; optional Opus / GPT-6.2 Sol on OpenCode at security gates)`
  - **Target Files:** `tests/unit/release-readiness.test.js` (create)
  - **Spec Reference:** `PROJECT_SPECS.md` §4.2, §9.2, §9.3, §10
  - **Implementation Scope:** Create `tests/unit/release-readiness.test.js` programmatically verifying: (1) all 37 `firestore.indexes.json` indexes exist with `"density": "DENSE"`; (2) zero `onSnapshot` calls, zero `window.location.hash` routing, zero `mazra3a-language` / `VITE_ROOT_AUTH_EMAIL` strings, and zero hardcoded UIDs/emails/API keys exist across `src/`, `firestore.rules`, and `firestore.indexes.json`; and (3) `firestore.rules` is tracked and not gitignored.
  - **Verification Command:** `npm test && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`
  - **Commit Message Template:** `test(R2-P6-T3): add automated release-readiness static and security audit assertions`
  - **Stop-on-Error Rule:** Halt immediately on any failure/rejection, mark `[!]` with exact failed step, emit 5-field Error Report, and resume from exact failed step after user resolution.

### Phase 6 Regression Check (Final Release 2 Gate)
- **Command:** `npm test && VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo.local VITE_FIREBASE_PROJECT_ID=demo-mazra3a VITE_FIREBASE_APP_ID=1:1:web:1 npm run build`

---

## Pre-Launch `LIVE_VERIFY_REQUIRED` Execution Checklist (Manual Cloud Gate — Post-Phase 6)
Execute against the live Firebase project only after all 22 tasks above are `[x]` and before production go-live (`PROJECT_SPECS.md` §10):
- [ ] **LIVE-1 (`Firebase Console Auth & Bootstrap`):** Disable client **Enable create (sign-up)** under Firebase Console -> Authentication -> Settings -> User actions (verify unauthenticated `accounts:signUp` REST call is rejected), and provision the initial Root `/users/{uid}` document (`displayName`, `email`, `disabled: false`, `isRoot: true`, full `permissions`) in the live `"inventory"` database prior to rules deployment.
- [ ] **LIVE-2 (`Enterprise Indexes, Pipelines & Zero Full Scans`):** Deploy `firestore.rules` and `firestore.indexes.json` to `"inventory"` (`firebase deploy --only firestore`), confirm all **37** dense indexes reach `READY`, and run live smoke queries (`getCategoryGroups`, `searchCategory`, `searchGroup`, `getGroupItems`, `getCountFromServer`, `getReportSummaryKpis`, and all 8 `collectionGroup('events')` filter subsets) verifying Enterprise Pipeline Rules authorization and **zero Full Collection Scans** in query explain metrics.
- [ ] **LIVE-3 (`Privileged Dummy Test Data Wipe`):** Purge all legacy/test item documents (`zz_test_*` and dummy rows across all 7 category collections) and all test history events under `/inventoryHistory/{category}/events/*` via IAM / Firebase Admin tooling, leaving only active `/users/{uid}` documents.
