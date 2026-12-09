# Farm Manager's Inventory — Master Project Specification (`PROJECT_SPECS.md`)

> **Authority & Status:** Authoritative Single Source of Truth superseding `FIREBASE_SPECS.md`, `FIREBASE_SPECS_FROM_NEON.md`, `ARCH_SPECS.md`, `UI_SPECS_FROM_SONNET.md`, `ui_rebuild_plan_specifications.md`, and all prior audit drafts (`sol_phase_1_audit.md`, `redteam_audit.md`, `carbon_redteam_audit.md`).

---

## 1. System Overview & Release Phasing (Release 1 vs. Release 2)

### 1.1 Architectural Baseline & Ground Truth
- **Tenancy & Domain:** Single-farm, single-tenant shared inventory web application for **Al-Moudira Farm** (`Farm Manager's Inventory`), pricing all unit costs and spend totals in Egyptian Pounds (`EGP`).
- **Database Platform:** Named Cloud Firestore database **`"inventory"`** running **Firestore Enterprise Edition** (Native mode on the Spark plan), enabling **Firestore Pipelines** (`firebase/firestore/pipelines`) alongside standard ACID transactions (`runTransaction`), server count aggregations (`getCountFromServer`), and collection-group queries (`collectionGroup('events')`).
- **Backend Boundary:** Serverless client-direct architecture using Firebase Web SDK `^13.4.0` (`firebase/app`, `firebase/auth`, `firebase/firestore`, `firebase/firestore/pipelines`). **Zero Cloud Functions** and **zero Firebase Auth Custom Claims** are used. Authorization and audit invariants are enforced server-side strictly through `firestore.rules` and `/users/{uid}` documents.
- **Frontend Stack:** Clean-slate frontend rebuild on **React `^19.3.1` + Vite `^8.4.0` + Tailwind CSS `^4.3.5` (`@tailwindcss/vite`) + `react-router` (`BrowserRouter`)**, plain ES Modules (`.js` / `.jsx`), English-only LTR interface (`lang="en"`, `dir="ltr"`).
- **Data Migration Policy:** **Zero production migration.** Existing database contents consist solely of dummy/test documents (`zz_test_*`, legacy `createdAt`/`previousDates` records, and uncoupled test events) and will be wiped completely via IAM/Admin privileges before go-live.

### 1.2 Phased Delivery Roadmap

| Capability Area | Release 1 (Core Operations & Audit Baseline) | Release 2 (Batch Stocktake & Executive Reporting) |
| :--- | :--- | :--- |
| **Auth & Session** | Admin-provisioned `Email/Password` sign-in, `sendPasswordResetEmail` flow, standard browser session persistence, rebuilt `AuthView` preserving exact visual baseline, clean state wipe on sign-out. | Unchanged from Release 1. |
| **RBAC & Security** | Fail-closed `/users/{uid}` permission context (`usePermissions`), immediate UI block on missing/disabled user doc, UI-only `viewCost` hiding, complete R1+R2 `firestore.rules` and `firestore.indexes.json` deployed. | Enforces `adjust` permission on Stocktake mode and `reports` permission on `/reports` + Print/PDF export. |
| **Navigation & Browsing** | 3-level hierarchy (`/` Home -> `/category/:categoryId` Groups -> `/category/:categoryId?group=...` Items), `getCountFromServer` badges, empty-group red outline, low-stock yellow outline, `Show out-of-stock (N)` toggle, alphabetical `sortKey` pagination (`Load More`), `sessionStorage` item-count + `window.scrollY` restoration. | Adds Stocktake mode toggle/view per category and `/reports` top-level route. |
| **Contextual Search** | Debounced (300–400ms) Firestore Pipeline substring search (`searchAll`, `searchCategory`, `searchGroup`), min 2 chars post-normalization, `%`/`_` escaping, stale-response cancellation, out-of-stock inclusion (`Out of Stock` badge), partial-failure resilience. | Unchanged from Release 1. |
| **Inventory Mutations** | Atomic `runTransaction` commands with bidirectional `firestore.rules` coupling: **Purchase (`createItem`)**, **Duplicate-Create Resolution**, **Restock (`restockItem`)**, **Dispense (`dispenseItem` & `Dispense All`)**, **Single-Item Corrective `Edit` (`editItem`)**, and **Single-Item Hard `Delete` (`deleteItem`)**. | **Batch Stocktake (`submitStocktakeBatch`)**: inline tile quantity inputs (`quantity` + mandatory `reason` only; `unit` locked), pre-commit batch validation (max 100 rows), independent per-item transactions linked by `stocktakeSessionId`, per-row conflict retry. |
| **Audit & History Views** | **Per-User Activity Log** (`/activity`, own events for standard users; all/filtered users for `reports` role) + **Admin Single-Item History** (tile slide-over/modal gated by `reports` permission). | **Reports & Print/PDF Export (`/reports`)**: `collectionGroup('events')` multi-filter table, `Africa/Cairo` DST-safe date presets/ranges, server `Pipeline aggregate` Spend KPIs (`purchase` + `restock`), and capped Print/PDF table export (no CSV). |

### 1.3 Mandatory Release 1 -> Release 2 Forward-Compatibility Contract
Because `/inventoryHistory/{category}/events/{eventId}` documents are strictly immutable (`allow update, delete: if false;`) and no server migration jobs exist:
1. **Every history event written in Release 1 MUST populate the complete Release 2 reporting header** (`category`, `itemId`, `itemLabel`, `unit`, `type`, `actorUid`, `actorName`, `occurredAt`, plus `movementTotal` on `purchase` and `restock`).
2. `firestore.rules` and `firestore.indexes.json` deployed in Release 1 MUST already include the `stocktake` event schema/update branch and all 8 `COLLECTION_GROUP` report indexes so Release 2 ships with zero schema or index rewrites.

---

## 2. Domain Model & Exact Firestore Schemas

All paths below reside inside the named Firestore database **`"inventory"`**. Any path not listed in §§2.2–2.4 is unconditionally denied (`allow read, write: if false;`).

### 2.1 The Seven Fixed Inventory Categories
Categories are static domain constants (never stored as Firestore category-definition documents). Each category maps 1-to-1 to a top-level item collection `/{category}/{itemId}` and a history subcollection `/inventoryHistory/{category}/events/{eventId}`:

| `categoryId` (Collection) | Display Title | Icon Component | `identityFields` (Ordered) | `groupField` | Tile Title Field | Tile Subtitle Field | Canonical `itemLabel` Format | Allowed `unit` Enum (`step`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `seeds` | `Seeds` | `SproutIcon` | `["type", "strain"]` | `type` | `strain` | — | `${type} — ${strain}` | `kg` (`0.01`) |
| `seedlings` | `Seedlings` | `SeedlingIcon` | `["type", "strain"]` | `type` | `strain` | — | `${type} — ${strain}` | `seedling` (`1`) |
| `medicines` | `Medicines` | `DropIcon` | `["tradeName", "activeIngredient", "concentration"]` | `activeIngredient` | `tradeName` | `concentration` | `${tradeName} (${concentration}) — ${activeIngredient}` | `g` (`0.01`), `pack` (`1`), `l` (`0.01`) |
| `pesticides` | `Pesticides` | `SprayIcon` | `["specialty", "activeIngredient"]` | `specialty` | `activeIngredient` | — | `${specialty} — ${activeIngredient}` | `kg` (`0.01`), `l` (`0.01`) |
| `fertilizers` | `Fertilizers` | `LeafIcon` | `["specialty", "activeIngredient"]` | `specialty` | `activeIngredient` | — | `${specialty} — ${activeIngredient}` | `kg` (`0.01`), `l` (`0.01`) |
| `equipment` | `Equipment` | `WrenchIcon` | `["type", "model"]` | `type` | `model` | — | `${type} — ${model}` | `eq` (`1`) |
| `agricultural_supplies` | `Agricultural Supplies` | `PlantIcon` | `["type", "property"]` | `type` | `property` | — | `${type} — ${property}` | `piece` (`1`) |

#### Centralized Shared Label Maps (Exported from `src/models/inventoryModel.js`)
- **Unit Display Labels (`UNIT_LABELS`):**
  - `kg`: `{ short: "kg", singular: "kilogram", plural: "kilograms", step: 0.01, isInteger: false }`
  - `seedling`: `{ short: "seedling", singular: "seedling", plural: "seedlings", step: 1, isInteger: true }`
  - `g`: `{ short: "g", singular: "gram", plural: "grams", step: 0.01, isInteger: false }`
  - `pack`: `{ short: "pack", singular: "pack", plural: "packs", step: 1, isInteger: true }`
  - `l`: `{ short: "L", singular: "liter", plural: "liters", step: 0.01, isInteger: false }`
  - `eq`: `{ short: "eq", singular: "equipment unit", plural: "equipment units", step: 1, isInteger: true }`
  - `piece`: `{ short: "piece", singular: "piece", plural: "pieces", step: 1, isInteger: true }`
- **Identity Field Display Labels (`IDENTITY_FIELD_LABELS`):**
  - `type`: `"Type"`, `strain`: `"Variety"`, `tradeName`: `"Trade Name"`, `activeIngredient`: `"Active Ingredient"`, `concentration`: `"Concentration"`, `specialty`: `"Specialty"`, `model`: `"Model"`, `property`: `"Property"`.

### 2.2 Text Normalization, Derived Keys & Collision-Safe `toSafeDocId`
Stored text and `reason` fields accept Unicode letters, numbers, spaces, and standard agricultural/chemical symbols (e.g., `"NPK 20/20/20"`, `"pH"`, `"2,4-D"`, `"Copper 50% WP"`, `"Café"`).

1. **Display Text Sanitizer (`cleanDisplayText(raw)`):**
   - Applies `String(raw).normalize("NFC").trim().replace(/\s+/g, " ")`.
   - Preserves original casing and symbols for UI display.
   - Bounds: `1..120` UTF-16 code units for each `identityFields` entry; `1..500` UTF-16 code units for `reason`. Empty or whitespace-only strings are rejected.
2. **Canonical Match Normalizer (`normalizeText(raw)`):**
   - Applies `String(raw).normalize("NFC")`, maps Eastern Arabic (`٠-٩`) and Persian (`۰-۹`) digits to ASCII `0-9`, maps `٫` to `.`, strips Arabic diacritics (`[\u064B-\u065F\u0670\u0640]`), folds `أإآٱ -> ا`, `ة -> ه`, `ى -> ي`, removes whitespace before `%` (`/\s*%/g -> "%"`), and applies `.toLowerCase().trim().replace(/\s+/g, " ")`.
3. **Derived Item Keys (Computed on `createItem`, Immutable Thereafter):**
   - `groupKey`: `normalizeText(identity[config.groupField])` (`1..120` chars). Guarantees `"NPK"`, `"npk"`, and `"NPK "` resolve to one group while preserving `"NPK"` for display.
   - `sortKey`:
     - Categories without subtitle: `normalizeText(identity[config.tileTitleField])` (`1..120` chars).
     - `medicines`: `` `${normalizeText(identity.tradeName)} :: ${normalizeText(identity.concentration)}` `` (`1..250` chars).
   - `searchText`: `config.identityFields.map((f) => normalizeText(identity[f])).join(" ")` (`1..400` chars).
4. **Collision-Free Document ID (`toSafeDocId(orderedIdentityValues)`):**
   - For each part in `orderedIdentityValues`:
     1. Compute `norm = normalizeText(part)`. If `!norm`, throw `InventoryModelError("inventory/item-key-fields-required")`.
     2. Percent-encode delimiter and path-reserved characters: `norm.replace(/%/g, "%25").replace(/\//g, "%2F").replace(/:/g, "%3A")`.
   - Join encoded parts with `"::"` (`let docId = encodedParts.join("::")`).
   - Escape Firestore-reserved IDs: if `docId === "." || docId === ".."` (impossible with `"::"` join across $\ge 2$ fields, kept as defensive guard) or `/^__.*__$/.test(docId)`, rewrite leading underscore to `"%5F" + docId.slice(1)`.
   - Verify UTF-8 byte length: if `new TextEncoder().encode(docId).length > 1500`, throw `InventoryModelError("inventory/item-key-invalid")`.
   - Guarantees 1-to-1 collision resistance (`"20/20/20"` vs. `"20-20-20"`, `"a::b"` + `"c"` vs. `"a"` + `"b::c"`) and zero reserved-ID commit failures.

### 2.3 Item Document Schema (`/{category}/{itemId}`)

| Field | Firestore Type | Mutability | Constraints & Invariants |
| :--- | :--- | :--- | :--- |
| `<identityFields>` (2 or 3 fields) | `string` | **Immutable** | Required per §2.1; trimmed non-whitespace string, `1 <= size() <= 120`. |
| `groupKey` | `string` | **Immutable** | Required; `normalizeText(identity[groupField])`, `1 <= size() <= 120`. |
| `sortKey` | `string` | **Immutable** | Required; normalized alphabetical sort key (§2.2), `1 <= size() <= 250`. |
| `searchText` | `string` | **Immutable** | Required; normalized space-joined identity tokens (§2.2), `1 <= size() <= 400`. |
| `quantity` | `number` | Mutable (`restock`, `dispense`, `edit`, `stocktake`) | Required finite number; on `create`: `0 < quantity <= 1_000_000_000`; on `update`: `0 <= quantity <= 1_000_000_000`; conforms to `unit` step (`1` or `0.01`). |
| `unit` | `string` | Mutable (**`edit` only**) | Required; must belong to category's `allowedUnits` (§2.1). **Never mutable in `stocktake`.** |
| `cost` | `number` | Mutable (`restock`, `edit`) | Required finite number (latest unit cost in `EGP`); `0 <= cost <= 1_000_000_000`, max 2 decimal places (`0.01`). |
| `minimumQuantity` | `number` | Mutable (`edit` only) | Required finite number in `unit`; `0 <= minimumQuantity <= 1_000_000_000`; conforms to `unit` step (`1` or `0.01`). |
| `updatedAt` | `timestamp` | Conditional | Required; `== request.time` on `create`, `restock`, `dispense`, and `stocktake`. **Strictly unchanged (`== resource.data.updatedAt`) on `edit`.** |
| `lastEventId` | `string` | Updated on every write | Required; `1 <= size() <= 120`; exact document ID of the transaction's paired history event. |
| `lastOp` | `string` | Omitted on `create`; required on `update` | Forbidden on `create` (`!('lastOp' in data)`); required on `update`, enum: `'restock' \| 'dispense' \| 'edit' \| 'stocktake'`. |

- **Retired Fields:** `previousDates` and `createdAt` are permanently retired and forbidden by `allowedItemKeys(category)`.
- **In-Memory Read Decoration Only:** Client mappers attach `id` (`snapshot.id`) and `categoryId` (`category`); neither property is persisted in Firestore.

### 2.4 User Access Document Schema (`/users/{uid}`)
Provisioned exclusively out-of-band via Firebase Console / IAM Admin tooling (`allow write: if false;` for all client SDK requests).

| Field | Firestore Type | Required | Constraints & Semantics |
| :--- | :--- | :--- | :--- |
| `displayName` | `string` | **Yes** | Non-empty trimmed string (`1 <= size() <= 120`). Enforced by `firestore.rules` as the canonical `actorName` on every history event written by `uid`. |
| `email` | `string` | **Yes** | Provisioned login email (`1 <= size() <= 254`), displayed in user pickers on `/reports` and `/activity`. |
| `disabled` | `bool` | **Yes** | Must be `false` for active access. Missing document, missing `disabled`, or `disabled == true` fails closed immediately in both `firestore.rules` and UI. |
| `isRoot` | `bool` | Optional | If `true` (and `disabled == false`), grants all permissions implicitly (`read`, `create`, `restock`, `dispense`, `edit`, `adjust`, `delete`, `reports`, `viewCost`). |
| `permissions` | `list<string>` | **Yes** | Subset of `['read', 'create', 'restock', 'dispense', 'edit', 'adjust', 'delete', 'reports', 'viewCost']`. Every operational permission requires `'read'` to also be present (or `isRoot == true`). |

### 2.5 Audit History Event Schema (`/inventoryHistory/{category}/events/{eventId}`)
- **Parent Document `/inventoryHistory/{category}`:** Virtual container only; never created, read, or written.
- **Event Document ID Contract:**
  - **Non-delete events (`purchase`, `restock`, `dispense`, `edit`, `stocktake`):** `YYYYMMDDTHHMMSSZ_<rand8>` in UTC (e.g., `20261209T011530Z_k9m4p2x7`, generated via `crypto.getRandomValues` over lowercase alphanumeric `[a-z0-9]`, total length `25` chars). Chronologically sortable by ID and collision-safe across concurrent transactions.
  - **Delete events (`delete`):** Deterministic `del_${preDeleteItem.lastEventId}` (e.g., `del_20261209T011530Z_k9m4p2x7`, ~`29` chars). Enables `allow delete` on `/{category}/{itemId}` (where `request.resource == null`) to look up the exact delete event via `getAfter()`, updates after every mutation (including `Edit`), and stays well below Firestore's 1,500-byte ID ceiling.
  - **Query Ordering:** All chronological queries sort and filter on `occurredAt` (`Timestamp`), never on string ID prefixes.

#### Common Required Header (Present on All 6 Event Types in R1 & R2)
| Field | Type | Rule Enforcement |
| :--- | :--- | :--- |
| `category` | `string` | Must equal path `{category}` and satisfy `isCategory(category)`. |
| `itemId` | `string` | `1 <= size() <= 1500`; matches target item's document ID. |
| `itemLabel` | `string` | `1 <= size() <= 400`; human-readable item identity formatted per §2.1. |
| `unit` | `string` | Valid `unit` for `category` (`validUnit(category, unit)`); equals item's active `unit` (post-edit `unit` on `edit`, pre-delete `unit` on `delete`). |
| `type` | `string` | Enum: `'purchase' \| 'restock' \| 'dispense' \| 'edit' \| 'stocktake' \| 'delete'`. |
| `actorUid` | `string` | `== request.auth.uid`. |
| `actorName` | `string` | `1 <= size() <= 120` AND `== get(/databases/$(database)/documents/users/$(request.auth.uid)).data.displayName`. |
| `occurredAt` | `timestamp` | `== request.time` (`serverTimestamp()`). |

#### Per-Type Exclusive Payload Schemas (Strict `hasOnly` + `hasAll` per Type)

| Event `type` | Allowed & Required Extra Fields (Beyond Common 8) | Exact Value & Arithmetic Invariants |
| :--- | :--- | :--- |
| `purchase` | `quantityAdded`, `unitCost`, `movementTotal`, `after` | `quantityAdded > 0` (`== item.quantity`), `unitCost >= 0` (`== item.cost`), `after == quantityAdded`, `movementTotal` rounded to `0.01` (`<= 1e9`), `abs(movementTotal - (quantityAdded * unitCost)) <= 0.005`. |
| `restock` | `before`, `quantityAdded`, `after`, `unitCost`, `movementTotal` | `before == o.quantity`, `after == n.quantity`, `quantityAdded > 0`, `abs((after - before) - quantityAdded) < 1e-6`, `unitCost == n.cost`, `movementTotal` rounded to `0.01` (`<= 1e9`), `abs(movementTotal - (quantityAdded * unitCost)) <= 0.005`. |
| `dispense` | `before`, `quantityDispensed`, `after` | `before == o.quantity`, `after == n.quantity`, `quantityDispensed > 0`, `abs((before - after) - quantityDispensed) < 1e-6`. |
| `edit` | `before`, `after`, `reason` | `before` is a 4-key map `{ quantity, cost, minimumQuantity, unit }` `==` old item values; `after` is a 4-key map `{ quantity, cost, minimumQuantity, unit }` `==` new item values; `before != after`; `reason` trimmed non-empty string (`1 <= size() <= 500`). |
| `stocktake` | `before`, `after`, `delta`, `reason`, `stocktakeSessionId` | `before == o.quantity`, `after == n.quantity`, `after != before`, `abs(delta - (after - before)) < 1e-6`, `reason` non-empty string (`1 <= size() <= 500`), `stocktakeSessionId` non-empty string (`1 <= size() <= 80`). |
| `delete` | `deletedQuantity`, `unitCost`, `reason`, `itemSnapshot` | `deletedQuantity == o.quantity`, `unitCost == o.cost`, `reason` non-empty string (`1 <= size() <= 500`), `itemSnapshot` is a bounded 7-key map `{ category, itemId, itemLabel, unit, quantity, cost, reason }` matching `o` and `e.reason`. |

---

## 3. Authentication, RBAC & Security Rules Contract

### 3.1 Authentication Contract (`src/services/authService.js`)
- **Supported Sign-In Method:** Email and Password only (`signInWithEmailAndPassword(auth, normalizedEmail, password)`).
- **Retire Legacy `"root"` Alias:** Remove `VITE_ROOT_AUTH_EMAIL`, `"root"` username mapping, `app/unsupported-username`, and `app/root-auth-email-not-configured` completely so zero admin emails are embedded in Vite client bundles.
- **Input Pre-Validation:** Trim `email`; require non-empty `email` containing `"@"` and non-empty `password` (untrimmed); otherwise throw `app/missing-credentials` or `auth/invalid-email`.
- **Password Reset:** Export `sendPasswordReset(email)` calling `sendPasswordResetEmail(auth, trimmedEmail)`. Surface neutral success feedback (`"If an account exists for this email, a password reset link has been sent."`) on user-enumeration-sensitive codes while surfacing actionable errors for `auth/invalid-email`, `auth/too-many-requests`, and `auth/network-request-failed`.
- **Session Persistence:** Default Firebase browser `browserLocalPersistence` (no custom token storage in `localStorage`).
- **Sign-Out:** `signOutUser()` wraps `signOut(auth)` with `try/catch`, clearing all in-memory React contexts (inventory items, counts, groups, permissions, search results, and `sessionStorage` scroll cache) before navigating to `/login`.

### 3.2 Role-Based Access Control (`RBAC`) & Read Boundary
- **Fail-Closed Hydration:** On `onAuthStateChanged(user)` with a non-null `user`, `PermissionsProvider` reads `/users/${user.uid}` once via `getDoc` (with a manual Retry / Sign Out fallback on network failure).
  - While loading: render `<AuthLoadingScreen />` (do NOT evaluate route redirects yet, preserving deep links).
  - If `/users/${user.uid}` does not exist, `disabled !== false`, or user lacks `read` (and `isRoot !== true`): immediately render a dedicated **Access Restricted** screen (`"Your account does not have active access to this inventory. Contact the administrator."`) with a `Sign Out` button, blocking all Firestore queries and UI routes.
- **Document-Level Cost Read Boundary (`viewCost`):**
  - Firestore Security Rules authorize reads at the **whole-document** level (`/{category}/{itemId}` and readable history events). Consequently, `cost` and `movementTotal` fields exist inside network payloads returned to any authenticated user with `read` permission.
  - `viewCost` is explicitly accepted as a **UI-layer confidentiality control**: when `can('viewCost')` is `false`, the UI hides unit costs, `movementTotal`, and spend figures across item tiles, modals, and activity logs, and prevents opening `Edit` (which requires `can('edit')`).

#### Complete Permission Matrix

| Permission Token | Server (`firestore.rules`) Enforcement | UI Surfaces & Controls Gated |
| :--- | :--- | :--- |
| `read` | Mandatory prerequisite for **all** `can(op)` checks; allows `get, list` on `/{category}/{itemId}` and reading own events (`actorUid == request.auth.uid`). | Access to `/`, `/category/:categoryId`, search, and `/activity` (own logs). |
| `viewCost` | UI-only flag stored in `/users/{uid}.permissions` (implied by `isRoot == true`). | Displays `Unit Cost (EGP)` on tiles/search/modals and `movementTotal` in logs. |
| `create` | Allows `create` on `/{category}/{itemId}` + coupled `purchase` event. | Top-bar **Purchase** (`New Item`) button and modal. |
| `restock` | Allows `update` (`lastOp == 'restock'`) when `o.quantity <= o.minimumQuantity` + coupled `restock` event. | Tile-level **Restock** button (enabled when `quantity <= minimumQuantity`) and duplicate-create restock confirmation. |
| `dispense` | Allows `update` (`lastOp == 'dispense'`) + coupled `dispense` event. | Top-bar **Dispense** button, tile-level **Dispense** button, and **Dispense All**. |
| `edit` | Restricted to Root / explicit admin role (never `dispense`-only); allows `update` (`lastOp == 'edit'`) + coupled `edit` event. | Tile-level **Edit** button and multi-field corrective Edit modal. |
| `adjust` | Allows `update` (`lastOp == 'stocktake'`) + coupled `stocktake` event (R2). | Release 2 **Stocktake** button / inline category stocktake mode. |
| `delete` | Restricted to Root / explicit admin role (never `dispense`-only); allows `delete` on `/{category}/{itemId}` + coupled `delete` event. | Tile-level **Delete** action and confirmation dialog. |
| `reports` | Allows `get, list` on `/users/{uid}` and unrestricted `get, list` across all `/inventoryHistory/{category}/events/{eventId}` and `collectionGroup('events')`. | Tile-level **History** (`Item History`), user selector in `/activity`, and Release 2 **`/reports`** + Print/PDF export. |

### 3.3 Complete `firestore.rules` Specification (`rules_version = '2'`)
`firestore.rules` MUST be tracked in Git with **zero hardcoded UIDs or emails** and implement the exact invariants below:

1. **User Lookup & `can(op)` Helper:**
   - `userPath(uid)`: `/databases/$(database)/documents/users/$(uid)`
   - `activeUser()`: `request.auth != null && exists(userPath(request.auth.uid)) && get(userPath(request.auth.uid)).data.get('disabled', true) == false && get(userPath(request.auth.uid)).data.get('displayName', '') is string && get(userPath(request.auth.uid)).data.displayName.size() > 0`
   - `hasPerm(u, p)`: `u.get('isRoot', false) == true || p in u.get('permissions', [])`
   - `can(op)`: `activeUser() && hasPerm(get(userPath(request.auth.uid)).data, 'read') && hasPerm(get(userPath(request.auth.uid)).data, op)`
2. **Numeric & Step Validators:**
   - `isNum(v)`: `v is number && v >= 0 && v <= 1000000000`
   - `isNonBlankStr(v, maxLen)`: `v is string && v.size() > 0 && v.size() <= maxLen && v.matches('^.*\\S.*$')` *(note: use `[\\s\\S]*\\S[\\s\\S]*` if multi-line `reason` is allowed; single-line trimmed strings match `^\\S(.*\\S)?$`)*.
   - `isIntegerUnit(u)`: `u in ['seedling', 'pack', 'eq', 'piece']`
   - `validStep(v, u)`: `isNum(v) && (isIntegerUnit(u) ? math.abs(v - math.round(v)) < 0.000001 : math.abs((v * 100) - math.round(v * 100)) < 0.0001)`
   - `validMoney(v)`: `isNum(v) && math.abs((v * 100) - math.round(v * 100)) < 0.0001`
3. **`match /users/{uid}`:**
   - `allow get: if (request.auth != null && request.auth.uid == uid) || can('reports');` *(Note: `request.auth.uid == uid` lets a newly signed-in user inspect their own `/users/{uid}` document even if `disabled == true` so the client can display the disabled-account message; if missing, `get` returns non-existent snapshot safely).*
   - `allow list: if can('reports');`
   - `allow create, update, delete: if false;`
4. **Forward Coupling (`/{category}/{itemId}` -> `events/{eventId}` via `getAfter`):**
   - **`allow get, list`:** `isCategory(category) && can('read')`
   - **`allow create`:** `isCategory(category) && can('create') && validItem(category, request.resource.data) && request.resource.data.quantity > 0 && !('lastOp' in request.resource.data) && request.resource.data.updatedAt == request.time && createHasEvent(category, itemId, request.resource.data)`
     - `createHasEvent`: reads `e = evAfter(category, d.lastEventId)`; verifies `e.type == 'purchase' && e.itemId == itemId && e.unit == d.unit && e.occurredAt == request.time && e.quantityAdded == d.quantity && e.unitCost == d.cost && e.after == d.quantity && math.abs(e.movementTotal - (d.quantity * d.cost)) <= 0.005`.
   - **`allow update`:** `isCategory(category) && validItem(category, request.resource.data) && validUpdate(category, itemId)`
     - Immobility of identity & derived keys: `!request.resource.data.diff(resource.data).affectedKeys().hasAny(identityFields(category).concat(['groupKey', 'sortKey', 'searchText']))`
     - `n.lastEventId != o.lastEventId` and `e = evAfter(category, n.lastEventId)` with `e.itemId == itemId && e.occurredAt == request.time && e.unit == n.unit`
     - Branch `n.lastOp == 'restock'`: `can('restock') && n.updatedAt == request.time && o.quantity <= o.minimumQuantity && n.quantity > o.quantity && ch.hasOnly(['quantity', 'cost', 'updatedAt', 'lastOp', 'lastEventId']) && e.type == 'restock' && e.before == o.quantity && e.after == n.quantity && math.abs((n.quantity - o.quantity) - e.quantityAdded) < 0.000001 && e.unitCost == n.cost && math.abs(e.movementTotal - (e.quantityAdded * e.unitCost)) <= 0.005`
     - Branch `n.lastOp == 'dispense'`: `can('dispense') && n.updatedAt == request.time && n.quantity < o.quantity && ch.hasOnly(['quantity', 'updatedAt', 'lastOp', 'lastEventId']) && e.type == 'dispense' && e.before == o.quantity && e.after == n.quantity && math.abs((o.quantity - n.quantity) - e.quantityDispensed) < 0.000001`
     - Branch `n.lastOp == 'edit'`: `can('edit') && n.updatedAt == o.updatedAt && ch.hasOnly(['quantity', 'cost', 'minimumQuantity', 'unit', 'lastOp', 'lastEventId']) && ch.difference(['lastOp', 'lastEventId'].toSet()).size() >= 1 && e.type == 'edit' && e.before == {'quantity': o.quantity, 'cost': o.cost, 'minimumQuantity': o.minimumQuantity, 'unit': o.unit} && e.after == {'quantity': n.quantity, 'cost': n.cost, 'minimumQuantity': n.minimumQuantity, 'unit': n.unit} && e.before != e.after`
     - Branch `n.lastOp == 'stocktake'`: `can('adjust') && n.updatedAt == request.time && n.quantity != o.quantity && ch.hasOnly(['quantity', 'updatedAt', 'lastOp', 'lastEventId']) && e.type == 'stocktake' && e.before == o.quantity && e.after == n.quantity && math.abs(e.delta - (n.quantity - o.quantity)) < 0.000001`
   - **`allow delete`:** `isCategory(category) && can('delete') && deleteHasEvent(category, itemId)`
     - `deleteHasEvent`: reads `e = evAfter(category, 'del_' + resource.data.lastEventId)`; verifies `e.type == 'delete' && e.itemId == itemId && e.occurredAt == request.time && e.unit == resource.data.unit && e.deletedQuantity == resource.data.quantity && e.unitCost == resource.data.cost && e.itemSnapshot.keys().hasOnly(['category', 'itemId', 'itemLabel', 'unit', 'quantity', 'cost', 'reason']) && e.itemSnapshot.category == category && e.itemSnapshot.itemId == itemId && e.itemSnapshot.itemLabel == e.itemLabel && e.itemSnapshot.unit == resource.data.unit && e.itemSnapshot.quantity == resource.data.quantity && e.itemSnapshot.cost == resource.data.cost && e.itemSnapshot.reason == e.reason`.
5. **Reverse Coupling & Read Boundary on Events:**
   - **`match /{path=**}/events/{eventId}` (Read-Only Collection-Group & Subcollection Authorization):**
     - `allow get: if isCategory(resource.data.category) && (can('reports') || (can('read') && resource.data.actorUid == request.auth.uid));`
     - `allow list: if can('reports') || (can('read') && resource.data.actorUid == request.auth.uid);` *(Omits unconstrained `resource.data.category` check on `list` so Firestore's static query analyzer permits `collectionGroup('events')` queries across all categories when `category == 'all'`, while write rules make non-category `events` documents impossible to create).*
   - **`match /inventoryHistory/{category}/events/{eventId}` (Write-Once Reverse-Coupled Audit Log):**
     - `allow create: if isCategory(category) && validHistory(category, eventId, request.resource.data);`
     - `allow update, delete: if false;`
     - Inside `validHistory(c, eventId, d)`:
       - Enforces common header (§2.5), `d.actorUid == request.auth.uid`, `d.actorName == get(userPath(request.auth.uid)).data.displayName`, `d.occurredAt == request.time`, per-type exact `hasOnly`/`hasAll` keys, and **reverse item mutation coupling**:
         - `itemPath = /databases/$(database)/documents/$(c)/$(d.itemId)`
         - `d.type == 'purchase'`: `can('create') && eventId.matches('^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$') && !exists(itemPath) && existsAfter(itemPath) && getAfter(itemPath).data.lastEventId == eventId`
         - `d.type in ['restock', 'dispense', 'edit', 'stocktake']`: corresponding `can(...)` && `eventId.matches('^[0-9]{8}T[0-9]{6}Z_[a-z0-9]{8}$') && exists(itemPath) && existsAfter(itemPath) && get(itemPath).data.lastEventId != eventId && getAfter(itemPath).data.lastEventId == eventId`
         - `d.type == 'delete'`: `can('delete') && exists(itemPath) && !existsAfter(itemPath) && eventId == 'del_' + get(itemPath).data.lastEventId`
6. **Rules Document-Access Budget Audit:**
   - Each single-item transaction touches 1 item doc + 1 history event doc. Unique rule reads per transaction: `users/{uid}` (cached per evaluation context), `events/{eventId}` (`getAfter`), and `/{category}/{itemId}` (`exists`/`get` + `existsAfter`/`getAfter`) = **4–6 calls**, strictly below Firestore's **10-per-operation / 20-per-transaction** ceiling.

---

## 4. Firestore Enterprise Indexing Manifest (`firestore.indexes.json`)

> **Critical Enterprise Edition Rule:** Firestore Enterprise Edition creates **zero** single-field or composite indexes automatically and **never throws missing-index errors**—any unindexed query silently degrades into a **Full Collection Scan**, inflating latency and exhausting Spark free-tier read quotas. `firebase.json` MUST point `"firestore.indexes"` to `"firestore.indexes.json"` and commit it to Git.

### 4.1 `firebase.json` Configuration
```json
{
  "firestore": {
    "database": "inventory",
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "auth": {
    "providers": {
      "emailPassword": true
    }
  },
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "singleProjectMode": true
  }
}
```

### 4.2 Exact Index Matrix (`37` Dense Indexes Total — Well Within 200-Index Limit)
Every entry in `firestore.indexes.json` MUST set `"density": "DENSE"`.

#### A. Per-Category Item Indexes (`4` Patterns × `7` Categories = `28` `COLLECTION`-Scope Indexes)
Repeat the following 4 index definitions for each `collectionGroup` in `["seeds", "seedlings", "medicines", "pesticides", "fertilizers", "equipment", "agricultural_supplies"]` with `"queryScope": "COLLECTION"` and `"density": "DENSE"`:

| # | Indexed Fields (Exact Order & Direction) | Backed Queries (`O(log N + k)`) |
| :--- | :--- | :--- |
| 1 | `quantity ASC` | Home category badge (`getCountFromServer` with `where("quantity", ">", 0)`) and `getCategoryGroups` Pipeline scan optimization. |
| 2 | `groupKey ASC`, `sortKey ASC`, `quantity ASC` | Level-3 active items (`where("groupKey", "==", gk), where("quantity", ">", 0), orderBy("sortKey", "asc"), orderBy("__name__", "asc")`) and R2 category-wide Stocktake (`orderBy("groupKey", "asc"), orderBy("sortKey", "asc")`). |
| 3 | `groupKey ASC`, `quantity ASC`, `sortKey ASC` | Level-3 `Show out-of-stock (N)` badge (`getCountFromServer` with `where("groupKey", "==", gk), where("quantity", "==", 0)`) and out-of-stock item list (`where("groupKey", "==", gk), where("quantity", "==", 0), orderBy("sortKey", "asc"), orderBy("__name__", "asc")`). |
| 4 | `groupKey ASC`, `searchText ASC` | Level-3 group-scoped search (`searchGroup` filtering `groupKey == gk` before evaluating `like(field("searchText"), pattern)`). |

*(Note: Firestore automatically appends `__name__ ASC` as the final tie-breaker on ascending index definitions, satisfying `orderBy("__name__", "asc")` without listing `__name__` explicitly in `firestore.indexes.json`.)*

#### B. Single-Item History Index (`1` `COLLECTION`-Scope Index on `"events"`)
| # | `collectionGroup` | `queryScope` | `fields` | Backed Query |
| :--- | :--- | :--- | :--- | :--- |
| 29 | `"events"` | `"COLLECTION"` | `itemId ASC`, `occurredAt DESC` | Admin Single-Item History on `/inventoryHistory/{category}/events` (`where("itemId", "==", id), orderBy("occurredAt", "desc")`). |

#### C. Per-User Log & Reports Indexes (`8` `COLLECTION_GROUP`-Scope Indexes on `"events"`)
Covers all $2^3 = 8$ active filter subsets of `{category, type, actorUid}` paired with `occurredAt DESC` on `collectionGroup('events')` (`"queryScope": "COLLECTION_GROUP"`, `"density": "DENSE"`):

| # | `fields` (Exact Order & Direction) | Backed Filter Subset (`+ occurredAt` Range & `orderBy("occurredAt", "desc")`) |
| :--- | :--- | :--- |
| 30 | `occurredAt DESC` | All categories, all op types, all users. |
| 31 | `category ASC`, `occurredAt DESC` | Specific `category`, all op types, all users. |
| 32 | `type ASC`, `occurredAt DESC` | All categories, specific `type` (`==` or `in [...]`), all users. |
| 33 | `actorUid ASC`, `occurredAt DESC` | **R1 Per-User Activity Log** & R2 specific `user`, all categories, all op types. |
| 34 | `category ASC`, `type ASC`, `occurredAt DESC` | Specific `category` + specific `type` (`==` or `in [...]`), all users. |
| 35 | `category ASC`, `actorUid ASC`, `occurredAt DESC` | Specific `category` + specific `user`, all op types. |
| 36 | `type ASC`, `actorUid ASC`, `occurredAt DESC` | Specific `type` (`==` or `in [...]`) + specific `user`, all categories. |
| 37 | `category ASC`, `type ASC`, `actorUid ASC`, `occurredAt DESC` | Specific `category` + specific `type` (`==` or `in [...]`) + specific `user`. |

---

## 5. Transaction, Concurrency & Business Logic Contracts

### 5.1 Fixed-Point Hundredths Arithmetic & Validation Invariants
All client numeric math MUST run through pure helpers in `src/models/inventoryValidation.js`:
- `toScaledUnits(v)`: `Math.round(v * 100)` (exact integer hundredths).
- `addQty(a, b)`: `(Math.round(a * 100) + Math.round(b * 100)) / 100` (guarantees `0.1 + 0.2 === 0.3`).
- `subQty(a, b)`: `(Math.round(a * 100) - Math.round(b * 100)) / 100` (guarantees `0.3 - 0.3 === 0`, completely eliminating `5.55e-17` residuals).
- `calcMovementTotal(qty, unitCost)`: `Math.round((Math.round(qty * 100) * Math.round(unitCost * 100)) / 100) / 100` (rounds `quantity * unitCost` to exact `0.01 EGP`, satisfying `abs(movementTotal - (qty * cost)) <= 0.005` in `firestore.rules`).
- **Pre-Transaction Cap Checks:** Reject any input where `quantity > 1_000_000_000`, `cost > 1_000_000_000`, `minimumQuantity > 1_000_000_000`, post-restock `after > 1_000_000_000`, or `calcMovementTotal(qty, cost) > 1_000_000_000` (`inventory/movement-total-out-of-range`).
- **Step Enforcement:** Count units (`seedling`, `pack`, `eq`, `piece`) reject non-integers (`!Number.isInteger(v)`). Weight/volume units (`kg`, `g`, `l`) and `cost` reject values with $>2$ decimal places (`Math.abs(v * 100 - Math.round(v * 100)) > 1e-6`).

### 5.2 Actor Attribution Contract
Before entering `runTransaction`, every write command reads the current user's validated profile (`{ uid, displayName }` from the authenticated `/users/{uid}` snapshot; or fetches `/users/{uid}` inside the transaction if uncached) and writes `actorUid: uid`, `actorName: displayName`.

### 5.3 Atomic Command Specifications (`src/services/inventoryCommands.js`)

#### 1. Purchase (New Item — `createItem`) & Duplicate-Create Flow
- **Input:** `{ category, identity, unit, quantity, cost, minimumQuantity }`. Requires `quantity > 0` and `cost >= 0`.
- **Execution:** Allocates `eventId = generateSortableEventId()` outside `runTransaction`. Inside `runTransaction`, calls `transaction.get(itemRef)`:
  - **If `!existing.exists()`:** Writes item document (`updatedAt: serverTimestamp()`, `lastEventId: eventId`, no `lastOp`) and `purchase` event (`occurredAt: serverTimestamp()`). Returns `{ status: "created", itemId, groupValue: cleanedIdentity[groupField] }`.
  - **If `existing.exists()`:** Does **not** mutate inside `createItem`; throws `InventoryModelError("inventory/item-already-exists")` carrying `details.existingItem` (`mapInventoryItemDocument(itemId, existing.data())` + `categoryId`).
- **UI Duplicate Resolution Contract:**
  - **Case A (`existingItem.quantity > existingItem.minimumQuantity`):** Show toast/alert explaining the item already exists above its minimum threshold (`quantity > minimumQuantity`, restock blocked) and **auto-redirect** to `/category/${category}?group=${encodeURIComponent(existingItem[groupField])}` highlighting the existing tile.
  - **Case B (`existingItem.quantity <= existingItem.minimumQuantity`):** Keep modal open in a **Duplicate -> Restock Confirmation** step displaying:
    - Existing balance, unit, current cost, and minimum threshold (noting if the existing `unit` differs from the user's selected unit; if units differ, block combined restock and offer redirect to the item instead!).
    - Preview of combined state: `New Quantity = addQty(existingItem.quantity, quantity)`, `New Latest Unit Cost = cost`, `Movement Total = calcMovementTotal(quantity, cost)`.
    - On user confirm (requires `can('restock')`), invoke `restockItem` passing `expectedLastEventId: existingItem.lastEventId`.

#### 2. Restock (`restockItem`)
- **Input:** `{ category, itemId, quantityToAdd, unitCost, expectedLastEventId = null }`.
- **Transaction Checks:**
  1. Item must exist (`inventory/item-not-found`).
  2. If `expectedLastEventId !== null && item.lastEventId !== expectedLastEventId`, fail with `inventory/concurrency-conflict` (`details.liveItem`) so the UI refreshes the preview and asks the user to re-confirm.
  3. **Strict Minimum Gate:** If `item.quantity > item.minimumQuantity`, fail with `inventory/restock-above-minimum` (UI blocks and alerts user).
  4. Validate `quantityToAdd > 0` against `item.unit` step, `after = addQty(item.quantity, quantityToAdd) <= 1e9`, and `movementTotal = calcMovementTotal(quantityToAdd, unitCost) <= 1e9`.
  5. Update item (`quantity: after`, `cost: unitCost`, `updatedAt: serverTimestamp()`, `lastOp: "restock"`, `lastEventId: eventId`) and create `restock` event.

#### 3. Dispense (`dispenseItem` & `Dispense All`)
- **Input:** `{ category, itemId, quantityToDispense, isDispenseAll = false, expectedLastEventId = null }`.
  - For **`Dispense All`**, callers MUST pass `isDispenseAll: true` and non-null `expectedLastEventId` (captured when the user opened the modal/clicked `Dispense All`).
- **Transaction Checks:**
  1. Item must exist (`inventory/item-not-found`).
  2. If `(isDispenseAll || expectedLastEventId !== null) && item.lastEventId !== expectedLastEventId` (or `isDispenseAll && quantityToDispense !== item.quantity`), fail with `inventory/concurrency-conflict` (`details.liveItem`), prompting the user to review the updated live balance and re-confirm.
  3. Validate `quantityToDispense > 0` against `item.unit` step and `quantityToDispense <= item.quantity` (`inventory/insufficient-stock`).
  4. Compute `after = subQty(item.quantity, quantityToDispense)`. Update item (`quantity: after`, `updatedAt: serverTimestamp()`, `lastOp: "dispense"`, `lastEventId: eventId`) and create `dispense` event.
  5. When `after === 0`, the document remains in Firestore, transitions out of the active in-stock list, and increments the `Show out-of-stock (N)` counter.

#### 4. Single-Item Corrective `Edit` (`editItem`)
- **Input:** `{ category, itemId, updates: { quantity, cost, minimumQuantity, unit }, reason, expectedLastEventId }` (`expectedLastEventId` is **mandatory**).
- **Authorization:** Root or explicit `edit` permission only.
- **Transaction Checks:**
  1. Validate `unit` in `allowedUnits`, `quantity` ($0 \le q \le 10^9$) and `minimumQuantity` ($0 \le m \le 10^9$) against the **target `unit`'s step** (`1` vs `0.01`), `cost` ($0 \le c \le 10^9$, `0.01` step), and trimmed `reason` (`1..500` chars).
  2. Read live item; if `item.lastEventId !== expectedLastEventId`, fail with `inventory/concurrency-conflict` (`details.liveItem`) — prevents overwriting concurrent dispenses or restocks!
  3. Construct `before = { quantity: item.quantity, cost: item.cost, minimumQuantity: item.minimumQuantity, unit: item.unit }` and `after = { quantity, cost, minimumQuantity, unit }`. If all 4 fields are identical, fail with `inventory/no-change`.
  4. Update item with `{ ...after, lastOp: "edit", lastEventId: eventId }` — **explicitly omitting `updatedAt` so `item.updatedAt` remains untouched** — and create `edit` event with `occurredAt: serverTimestamp()`, `unit: after.unit`, `before`, `after`, and `reason`.

#### 5. Single-Item Hard `Delete` (`deleteItem`)
- **Retire `deleteItems` Batch:** Bulk 20-item deletion (`deleteItems`, `DELETE_BATCH_SIZE`, `chunkDeleteItems`) is retired. Only single-item deletion is permitted.
- **Input:** `{ category, itemId, reason, expectedLastEventId }` (`expectedLastEventId` and `reason` are **mandatory**).
- **Authorization:** Root or explicit `delete` permission; allowed at **any** `quantity` ($\ge 0$).
- **Transaction Checks:**
  1. Validate trimmed `reason` (`1..500` chars).
  2. Inside `runTransaction`, read `itemRef`. If missing, fail `inventory/item-not-found`.
  3. If `item.lastEventId !== expectedLastEventId`, fail `inventory/concurrency-conflict` (`details.liveItem`) so the admin re-confirms if stock changed while the dialog was open.
  4. Compute deterministic delete event ref `doc(db, "inventoryHistory", category, "events", "del_" + item.lastEventId)` and `itemLabel = formatItemLabel(category, item)`.
  5. Call `transaction.delete(itemRef)` and `transaction.set(deleteEventRef, { category, itemId, itemLabel, unit: item.unit, type: "delete", actorUid, actorName, occurredAt: serverTimestamp(), deletedQuantity: item.quantity, unitCost: item.cost, reason: trimmedReason, itemSnapshot: { category, itemId, itemLabel, unit: item.unit, quantity: item.quantity, cost: item.cost, reason: trimmedReason } })`.

#### 6. Batch `Stocktake` (`submitStocktakeBatch` — Release 2)
- **UI Mode:** Triggered per category (or active group within a category) by users with `adjust` permission. Switches visible item tiles in-place into inline `Actual Quantity` numeric inputs pre-filled with each tile's current `quantity`, paired with a global mandatory **Stocktake Reason** input (with optional per-row reason override), a single **Save Stocktake** button, and a **Cancel** button. **`unit`, `cost`, and `minimumQuantity` are strictly read-only in Stocktake.**
- **Pre-Commit All-or-Nothing Validation:**
  1. Filter rows where `actualQuantity !== recordedQuantity`. If 0 rows changed, alert `"No quantity changes to save."`
  2. Enforce batch cap: **at most `100` changed rows** per submission (`inventory/stocktake-batch-limit-exceeded`).
  3. Validate **every** changed row (`0 <= actualQuantity <= 1e9`, step matching row's locked `unit`, non-empty trimmed `reason` `1..500` chars) **before** starting any transaction. If **any** row is invalid, abort commit completely, keep the user in Stocktake view, and render inline field validation errors on offending rows.
- **Per-Item Execution & Partial Conflict Handling:**
  1. Generate one shared `stocktakeSessionId = "stk_" + generateSortableEventId()`.
  2. Execute independent `runTransaction` calls per changed item (bounded concurrency pool of `10` concurrent transactions to avoid browser WebChannel saturation).
  3. Inside each item's `runTransaction`, read live `item`:
     - Verify `item.lastEventId === row.expectedLastEventId`, `item.quantity === row.expectedQuantity`, and `item.unit === row.expectedUnit`. On mismatch, reject **only that row** with `inventory/concurrency-conflict` (`details.liveItem`).
     - Compute `delta = subQty(actualQuantity, item.quantity)`.
     - Update item (`quantity: actualQuantity`, `updatedAt: serverTimestamp()`, `lastOp: "stocktake"`, `lastEventId: eventId`) and create `stocktake` event (`before: item.quantity`, `after: actualQuantity`, `delta`, `reason`, `stocktakeSessionId`, `occurredAt: serverTimestamp()`).
  4. **Post-Submit UX:** If all rows succeed, exit Stocktake mode, show success toast (`"Updated N items"`), and refresh view. If $k$ rows fail due to concurrency conflicts, remain in Stocktake mode showing ONLY the $k$ failed rows updated with their latest live balances/units, conflict badges, and a **Retry Failed Rows** action.

---

## 6. Querying, Search, Freshness, Routing & Scroll Restoration

### 6.1 Routing Table (`react-router` `BrowserRouter`)
Legacy `#` hash routing (`#categories`, `#category/<id>`) is completely dropped. Group names are passed via the `?group=` query parameter so `/` and `%` inside chemical/product names never break route matching.

| Route Pattern | View / Mode | Required Permission | Release |
| :--- | :--- | :--- | :--- |
| `/login` | `AuthView` (Sign-In + Forgot Password mode); redirects authenticated active users to `location.state?.from` or `/` via `replace`. | Public (Unauthenticated) | R1 |
| `/` | Home Overview: Global Action Bar + 7 Category Cards with available (`quantity > 0`) counts + inline global search results. | `read` | R1 |
| `/category/:categoryId` (no `?group`) | Category Groups View: Breadcrumb (`Home / <Category>`) + category-scoped search + Group Tiles (`getCategoryGroups`). Invalid `:categoryId` redirects to `/` with `replace`. | `read` | R1 |
| `/category/:categoryId?group=<encodedGroupValue>` | Group Items View: Breadcrumb (`Home / <Category> / <Group>`) + group-scoped search + available item tiles (`quantity > 0`) + `Load More` + `Show out-of-stock (N)` toggle (+ inline Stocktake mode in R2 when `can('adjust')`). | `read` (`adjust` for Stocktake toggle in R2) | R1 (+ R2 Stocktake) |
| `/activity` | Per-User Activity Log: reverse-chronological list of the signed-in user's own operations (or user-filterable across all staff when `can('reports')`). | `read` | R1 |
| `/reports` | Executive Reports & Print/PDF Table Export. | `reports` | R2 |
| `*` | Fallback catch-all -> `<Navigate to="/" replace />` (never pushes history loops). | — | R1 |

- **SPA Hosting Fallback Requirement:** Deployment stays hosting-agnostic. Whichever static host is chosen at deployment time (Vercel, Firebase Hosting, Cloudflare Pages, Nginx) MUST configure a single-page application history fallback rewrite (`/* -> /index.html` with HTTP `200`) so hard refreshes on `/category/...`, `/activity`, and `/reports` resolve cleanly.

### 6.2 Browsing & Server-Count Queries (`src/services/inventoryQueries.js`)
1. **Home Category Available Counts (`getAllCategoryAvailableCounts()`):**
   - Runs `Promise.all` across the 7 categories executing `getCountFromServer(query(collection(db, category), where("quantity", ">", 0)))` (backed by Index #1).
2. **Level-2 Category Groups (`getCategoryGroups(category)`):**
   - Executes an **unfiltered** Firestore Pipeline aggregation so zero-stock groups remain visible:
     ```javascript
     db.pipeline()
       .collection(category)
       .aggregate({
         accumulators: [
           first(field(config.groupField)).as("title"),
           countIf(greaterThan(field("quantity"), 0)).as("availableCount"),
           countAll().as("totalCount"),
         ],
         groups: [field("groupKey").as("groupKey")],
       })
       .sort(ascending(field("groupKey")))
     ```
   - Maps each row to `{ groupKey, title, availableCount, totalCount, outOfStockCount: totalCount - availableCount }`.
   - When `availableCount === 0 && totalCount > 0`, the group tile stays visible on screen rendered with a **red outline** (`border-2 border-danger`) and `"0 available"` badge.
3. **Level-3 Group Items (`getGroupItems({ category, groupValue, stockFilter = "available", pageSize = 50, cursor = null })`):**
   - Computes `gk = normalizeText(groupValue)`.
   - `stockFilter === "available"`: `where("groupKey", "==", gk), where("quantity", ">", 0), orderBy("sortKey", "asc"), orderBy(documentId(), "asc"), limit(pageSize)` (backed by Index #2).
   - `stockFilter === "outOfStock"`: `where("groupKey", "==", gk), where("quantity", "==", 0), orderBy("sortKey", "asc"), orderBy(documentId(), "asc"), limit(pageSize)` (backed by Index #3).
   - `getGroupOutOfStockCount({ category, groupValue })`: `getCountFromServer(query(collection(db, category), where("groupKey", "==", gk), where("quantity", "==", 0)))` (backed by Index #3) to render the `Show out-of-stock (N)` toggle label even before out-of-stock tiles are expanded.

### 6.3 Three-Scope Contextual Substring Search (Firestore Pipelines)
- **Trigger & Debounce Rules:**
  - Debounce input by **`350ms`** (within 300–400ms spec window).
  - Normalize raw input via `normalized = normalizeText(rawQuery)` **before** length checking. If `normalized.length < 2`, perform **zero** network calls and show normal browse view (showing a subtle hint if 1 non-space char is typed).
  - Escape SQL `LIKE` wildcards via `escapeLikePattern(normalized)` (`value.replace(/([\\_%])/g, "\\$1")`), forming `pattern = `%${escaped}%``.
  - Track a monotonic `requestSeq` (or `AbortController` token) per search hook so out-of-order responses from slower earlier keystrokes are discarded immediately.
- **Out-of-Stock Inclusion:** Search queries NEVER filter out `quantity == 0`. Matching items with `quantity === 0` are included and clearly badged **`Out of Stock`** (`border-danger text-danger bg-dangerSoft`).
- **Three Search Scopes:**
  1. **Home (`/` — `searchAll({ rawQuery, limitPerCategory = 25 })`):** Runs `Promise.allSettled` across all 7 categories' `searchCategory`. Renders grouped results per category and displays a non-blocking warning banner with per-category retry if `failedCategories.length > 0` while still showing all succeeded categories.
  2. **Category (`/category/:categoryId` — `searchCategory({ category, rawQuery, limitCount = 50 })`):**
     `db.pipeline().collection(category).where(like(field("searchText"), pattern)).sort(ascending(field("sortKey")), ascending(documentId())).limit(limitCount)`.
  3. **Group (`/category/:categoryId?group=...` — `searchGroup({ category, groupValue, rawQuery, limitCount = 50 })`):**
     `db.pipeline().collection(category).where(and(equal(field("groupKey"), normalizeText(groupValue)), like(field("searchText"), pattern))).sort(ascending(field("sortKey")), ascending(documentId())).limit(limitCount)` (backed by Index #4).

### 6.4 Freshness Policy & `sessionStorage` Scroll Restoration
- **No Realtime (`onSnapshot` Forbidden):** Zero persistent Firestore listeners. Data refreshes occur strictly on:
  1. Successful local mutation (targeted in-place item/counter update or silent active-query re-fetch without blanking the screen to full-page skeletons).
  2. Hard page load / route entry.
  3. Explicit **Refresh** icon/button in the workspace action bar.
  4. Browser `visibilitychange` (`document.visibilityState === "visible"`) / window `focus` when the active view's `lastFetchedAt` timestamp is older than **`60_000 ms` (60 seconds)** and no modal or Stocktake edit session is currently dirty/open.
- **Deterministic Scroll & Pagination Restoration (`sessionStorage`):**
  - Keyed per full route (`pathname + search`, e.g., `mazra3a:view:/category/seeds?group=Tomato`), persisting `{ loadedCount, outOfStockExpanded, scrollY, updatedAt }` in `sessionStorage` (wrapped in `try/catch`).
  - Save `window.scrollY` (throttled via `requestAnimationFrame`) and current `loadedCount` (`items.length`, capped at `MAX_RESTORE_ITEMS = 250` to protect Spark read quota) before route transitions or page unload.
  - On remounting a route with a cached entry: issue the initial `getGroupItems` query with `limit(Math.max(DEFAULT_PAGE_SIZE, Math.min(cached.loadedCount, 250)))`, wait until `isLoading === false` and the rendered item list DOM commits (`useLayoutEffect` + `requestAnimationFrame`), then call `window.scrollTo({ top: cached.scrollY, behavior: "instant" })` once before re-enabling scroll tracking.

---

## 7. Reports & Print/PDF Export Specification (Release 2)

### 7.1 Filter Model & `Africa/Cairo` DST-Safe Boundaries
Accessible at `/reports` strictly when `can('reports') === true`.
- **Filter Dimensions:**
  1. **Operation Types (`types`):** `"All Operations"` (omits `type` filter) OR multi-select subset of `['purchase', 'restock', 'dispense', 'edit', 'stocktake', 'delete']` (uses `where("type", "==", t)` for 1 type or `where("type", "in", selectedTypes)` for 2–5 types; selecting all 6 normalizes to `"All"`).
  2. **Category (`category`):** `"All Categories"` or one of the 7 category IDs.
  3. **User (`actorUid`):** `"All Users"` or a specific `uid` selected from a dropdown populated via `getDocs(collection(db, "users"))` (displaying `${displayName} (${email})`).
  4. **Date Range (`occurredAt`):**
     - Presets: **Specific Month** (`YYYY-MM`), **Last 30 Days**, **Last 3 Months**, **Last 6 Months**, and **Custom Month-to-Month** (`startMonth YYYY-MM` through `endMonth YYYY-MM`, max span 24 months).
     - **DST-Safe `Africa/Cairo` Boundary Calculation:** Egypt observes Daylight Saving Time (`UTC+2` winter / `UTC+3` summer). Never hardcode `+02:00`. Convert `(year, month, day, 00:00:00.000)` in IANA timezone **`"Africa/Cairo"`** to exact UTC `Timestamp` boundaries (`startTimestamp <= occurredAt < endExclusiveTimestamp`) using `Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", hour12: false, ... })` offset resolution so every month boundary aligns to `00:00:00` Cairo local time across DST transitions.

### 7.2 `O(log N + k)` Table Query & Server-Side Spend Aggregation
1. **Paginated On-Page Results Table (`getReportEventsPage`):**
   - Queries `collectionGroup(db, "events")` with active equality/`in` filters on `{category, type, actorUid}`, `where("occurredAt", ">=", startTs)`, `where("occurredAt", "<", endExclusiveTs)`, `orderBy("occurredAt", "desc")`, `limit(50)`, and optional `startAfter(cursor)`.
   - Every possible combination of `{category, type, actorUid}` hits one of **Indexes #30–#37** (§4.2.C) in `O(log N + k)` with zero collection scans.
2. **Server-Side Summary KPIs (`getReportSummaryKpis` via Firestore Pipeline `aggregate`):**
   - **Never** derive KPIs from currently paginated table rows. Run a matching `db.pipeline().collectionGroup("events").where(...)` `.aggregate(...)` query over the identical filter window:
     - **Total Movements:** `countAll().as("totalMovements")`.
     - **Total Spend (`EGP`):** `sum(conditional(equalAny(field("type"), ["purchase", "restock"]), field("movementTotal"), 0)).as("totalSpendEgp")`. **Strictly includes `purchase` + `restock` ONLY (excludes `edit` and `delete`).**
     - **Purchased/Restocked & Dispensed Quantities by Unit:** Secondary Pipeline `.aggregate` grouped by `field("unit")` accumulating `sum(conditional(equalAny(field("type"), ["purchase", "restock"]), field("quantityAdded"), 0)).as("totalIn")` and `sum(conditional(equal(field("type"), "dispense"), field("quantityDispensed"), 0)).as("totalOut")`.

### 7.3 Print / PDF Table Export (No CSV)
- **No CSV export** is included anywhere in the application.
- **Capped Full-Range Fetch for Print/PDF (`MAX_EXPORT_ROWS = 2000`):**
  - Clicking **Print / Save as PDF** fetches up to `2,000` matching events across the active filter window (if total movements from the KPI query exceed `2,000`, displays a clear banner instructing the user to narrow the month range or category filter before printing so no rows are silently truncated).
  - Renders a dedicated print-optimized `@media print` table layout (hiding app chrome, navigation, action buttons, and backgrounds; printing report title, active filter summary, generation timestamp in `Africa/Cairo`, Spend & Unit KPI summary cards, and full multi-page bordered table with `thead { display: table-header-group }` and `tr { break-inside: avoid }`) and triggers `window.print()`.

---

## 8. UI/UX Architecture, Design System & Visual Baselines (`DESIGN.md` + `AuthView`)

### 8.1 Design System Tokens (`DESIGN.md` & `src/index.css`)
- **North Star:** *"The Field Atlas"* — real farm photography (`public/farm-courtyard.jpg`) paired with a solid dark-olive overlay (`bg-greenDeep/65`), opaque high-contrast data surfaces, self-hosted variable **`Cairo`** typography (`public/fonts/cairo-latin.woff2` & `cairo-arabic.woff2`), and tabular numerals (`tabular-nums`) for all quantities, counts, and currency figures.
- **Preserved `@theme` Palette (`src/index.css`):**
  - Surfaces: `--color-page: #f3f2e8`, `--color-surface: #e8ecdf`, `--color-surface2: #dce5d4`, `--color-surface3: #d4e2c7`, `--color-surface-raised: #fbfbf6`, `--color-surface-clean: #ffffff`, `--color-surface-hover: #f1f4eb`, `--color-skeleton: #e7eae1`.
  - Text & Borders: `--color-ink: #26342b`, `--color-muted: #68756a`, `--color-line: #dce1d5`.
  - Brand Greens: `--color-greenDeep: #254936` (primary), `--color-green: #6a8a5b` (secondary/hover), `--color-green-active: #41664b`, `--color-mint-hover: #dce8d1`.
  - Semantic Alerts: `--color-honey: #b98252` (low-stock warning), `--color-honeySoft: #f3f2e8` (plus amber/yellow warning tint `#fef9c3`/`#eab308` or `border-honey` outline), `--color-danger: #a8493d` (out-of-stock / destructive), `--color-dangerSoft: #f7e4df`.
- **Standardized Responsive Breakpoint (`640px` / Tailwind `sm:`):**
  - Replace all legacy arbitrary breakpoints (`max-[700px]`, `min-[701px]`, `max-[980px]`, `max-[440px]`, `max-[390px]`) with Tailwind's standard **`sm:` (`640px`)** mobile/desktop threshold (using `lg:` `1024px` only where wide multi-column desktop grids expand from 2 to 3+ columns).
- **Reusable Tailwind UI Primitives (`src/components/ui/`):**
  - Encapsulate all inline Tailwind utility strings into small accessible primitives: `Button`, `Input`, `Select`, `Modal` (with keyboard focus trap, initial focus, focus restoration on close, `aria-modal="true"`, and **dismissal lock while `isSaving === true`**), `Badge`, `Toast`, `Breadcrumb`, and `EmptyState`.
  - Enforce minimum `44px` (`min-h-11`) touch targets on mobile, visible `3px` `#4e8064` `:focus-visible` outlines, `prefers-reduced-motion` compliance, and custom desktop leaf cursor (`public/leaf-cursor.svg` via `@custom-variant desktop-pointer`).
  - Dynamic `document.title` synchronized on every route (`"Sign In — Farm Manager's Inventory"`, `"Seeds — Farm Manager's Inventory"`, etc.); `index.html` updated to `<html lang="en" dir="ltr">` and `<title>Farm Manager's Inventory</title>`.

### 8.2 Exact `AuthView` Visual Baseline (Clean Rebuild, Identical Visual Appearance)
`AuthView` MUST be rebuilt cleanly using the new `src/components/ui/` primitives, locked to **English LTR (`lang="en"`, `dir="ltr"`)**, with `LanguageToggle` and `localStorage["mazra3a-language"]` removed, while preserving the **exact visual appearance and layout** of the existing sign-in screen:
1. **Outer Backdrop:** Full-viewport `min-h-screen` container with `bg-greenDeep`, `bg-[image:url('/farm-courtyard.jpg')] bg-cover bg-center sm:bg-fixed`, dark olive overlay `before:bg-greenDeep/65` (`reduce-transparency:before:bg-greenDeep`), centered shell `max-w-[1320px]`.
2. **Masthead (`AuthHeader`):** `min-h-16 sm:min-h-[78px]` bottom-bordered (`border-white/22`) white header displaying `"Farm Manager's Inventory"` (`strong`) and `"Farm inventory"` (`small`, `#d6e2d6`), with no language toggle button.
3. **Frosted Two-Column Card (`main`):** `rounded-[14px] sm:rounded-[19px]`, `border border-emerald-900`, `bg-white/20 backdrop-blur-[28px]` (`reduce-transparency:bg-surface-raised`), shadow `0 22px 64px #0b261e55`, `grid-cols-1 sm:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]`, `sm:min-h-[min(740px,calc(100vh-154px))]`:
   - **Left Column (`LoginPanel`, max inner width `400px` centered):**
     - Semantic `<h1 id="welcome" className="text-white font-extrabold text-[clamp(28px,3.6vw,36px)] leading-tight tracking-[-0.03em]">Welcome back</h1>` + subtitle `"Sign in to manage the farm inventory."` (fixes the legacy missing heading and dangling `aria-labelledby="welcome"`).
     - **Email Input** (`type="email"`, `autoComplete="email"`, `UserIcon` leading icon, `min-h-[46px]`, white fill, `rounded-[9px]`, LTR alignment—removing the legacy `text-right` RTL artifact).
     - **Password Input** (`LockIcon` leading icon, `EyeIcon` show/hide toggle button with `aria-pressed`, `autoComplete="current-password"`) + compact **`Forgot password?`** button switching the panel inline into Password Reset mode (`Email` input + `Send Reset Link` + `Back to Sign In`).
     - Informational note (`"Authorized farm staff accounts only."`), accessible error alert (`role="alert"`, mapping `app/missing-credentials`, `auth/invalid-credential`, `auth/invalid-email`, `auth/user-disabled`, `auth/too-many-requests`, `auth/network-request-failed`, `auth/unauthorized-domain`, `auth/operation-not-allowed`, plus `generic`), and primary `bg-greenDeep hover:bg-green` submit button (`min-h-[46px]`) with spinner.
   - **Right Column (`FarmStoryPanel`):** Centered stack (`max-w-[502px]`, `gap-12`) rendering `/al-moudira-logo-ar.webp` (`w-5/6`) and `/al-moudira-logo-en.webp` (`h-15 w-2/3 scale-x-[1.3]`) via public URL paths (not `/public/...` ES imports) with the preserved white emboss drop-shadow filter.
4. **Footer (`AuthPageFooter`):** `"© 2026 Farm Manager's Inventory. All rights reserved."` and `"Farm inventory portal"` in `#e0e9df`.

### 8.3 Tile Visual Outlines & Responsive Mobile/Desktop Actions
- **Visual Status Outlines:**
  - **Empty Group Tile (`availableCount === 0 && totalCount > 0`):** Remains visible in `/category/:categoryId` with a **red outline** (`border-2 border-danger bg-surface-clean`) and `"0 available"` badge.
  - **Low-Stock Item Tile (`0 < quantity <= minimumQuantity`):** Renders with a **yellow warning outline** (`border-2 border-amber-500` / `#eab308` + `Low Stock` warning badge).
  - **Out-of-Stock Item Tile (`quantity === 0`, shown via `Show out-of-stock (N)` or Search):** Renders with `Out of Stock` danger badge (`bg-dangerSoft text-danger border border-danger/40`).
- **Item Tile Information:** Primary title (`tileTitleField`), optional subtitle (`concentration` for `medicines`), formatted `quantity` + unit label (`tabular-nums`), minimum threshold (`Min: X unit`), and **Latest Unit Cost (`EGP`)** (rendered **only** when `can('viewCost')` is `true`).
- **Responsive Tile Actions (`sm:` `640px` Split):**
  - **Desktop (`>= 640px`, `sm:`):** Permitted action buttons render inline on the tile (`Dispense`, `Restock` [disabled with tooltip when `quantity > minimumQuantity`], and secondary `Edit`, `History`, `Delete`).
  - **Mobile (`< 640px`):** Item tiles render cleanly with **zero visible action buttons**; tapping a tile smoothly expands an inline action drawer beneath the row containing `min-h-11` (`44px`) touch-target buttons for the user's permitted operations.

---

## 9. Service Modularization, Environment Configuration & Testing Gates

### 9.1 Clean Backend/Domain Module Layout
Retire all legacy v1 dead code (`name__type`, `ownerUid`, `collectionName`, `getInventorySubcollectionName`, `mapInventoryTypeDocument`, `deleteInventoryItem`, `assertMigratedItem`, `deleteItems` 20-item batch, `BrandMark.jsx`, empty `src/data/`). Refactor `src/models/` and `src/services/` into single-responsibility modules:

```text
src/
├── models/
│   ├── inventoryModel.js          # 7 category schemas, UNIT_LABELS, IDENTITY_FIELD_LABELS, itemLabel formatter, doc mapper
│   ├── inventoryValidation.js     # Pure NFC/normalizeText, toSafeDocId, scaled hundredths math, input & step validators
│   └── inventoryHistoryModel.js   # Pure buildHistoryEvent (all 6 R1+R2 event types) & event ID generators
├── services/
│   ├── firebaseConfig.js          # Env-driven Firebase App, Auth, named "inventory" Firestore, & Emulator wiring
│   ├── authService.js             # observeAuthState, signInWithEmail, sendPasswordReset, signOutUser
│   ├── userService.js             # getUserProfile(uid), listUsersForReports()
│   ├── inventoryCommands.js       # Atomic runTransaction writes: createItem, restockItem, dispenseItem, editItem, deleteItem, submitStocktakeBatch
│   └── inventoryQueries.js        # Server counts, getCategoryGroups, getGroupItems, searchCategory/Group/All, getUserActivity, getItemHistory, getReportEventsPage, getReportSummaryKpis
├── contexts/
│   ├── AuthContext.jsx            # Auth session lifecycle & clean sign-out reset
│   └── PermissionsContext.jsx     # Fail-closed /users/{uid} hydration & can(op) hook
├── components/
│   ├── ui/                        # Button, Input, Select, Modal, Badge, Toast, Breadcrumb, EmptyState, Icons
│   ├── auth/                      # Rebuilt English LTR AuthView primitives preserving exact visual design
│   ├── layout/                    # AppShell, Header (compact/truncated mobile email), ActionBar
│   ├── inventory/                 # CategoryCard, GroupTile, ItemTile, PurchaseModal, RestockModal, DispenseModal, EditModal, DeleteConfirmModal, ItemHistoryDrawer, StocktakeBar (R2)
│   └── reports/                   # ReportFilters, ReportKpiBar, ReportTable, PrintableReportTable (R2)
└── pages/
    ├── LoginPage.jsx              # /login
    ├── HomePage.jsx               # /
    ├── CategoryPage.jsx           # /category/:categoryId (Groups view & ?group= Items/Stocktake view)
    ├── ActivityPage.jsx           # /activity
    └── ReportsPage.jsx            # /reports (R2)
```

### 9.2 Environment Configuration & Emulator Isolation (`src/services/firebaseConfig.js`)
- **Zero Hardcoded Config Literals:** Read configuration via a dual Vite/Node resolver `readEnv(key)` returning `import.meta.env?.[key] ?? globalThis.process?.env?.[key] ?? ""` for:
  - `VITE_FIREBASE_API_KEY`
  - `VITE_FIREBASE_AUTH_DOMAIN`
  - `VITE_FIREBASE_PROJECT_ID`
  - `VITE_FIREBASE_STORAGE_BUCKET`
  - `VITE_FIREBASE_MESSAGING_SENDER_ID`
  - `VITE_FIREBASE_APP_ID`
  - Optional `VITE_USE_FIREBASE_EMULATOR` (`"true"` connects `connectAuthEmulator(auth, "http://127.0.0.1:9099")` and `connectFirestoreEmulator(db, "127.0.0.1", 8080)`).
- **Hard Guard Against Live DB Contamination in Tests:** `tests/helpers/test-client.js` MUST refuse to run unless `FIRESTORE_EMULATOR_HOST` (or `VITE_USE_FIREBASE_EMULATOR=true`) is active—**never** connecting automated integration/rules tests to the live `"inventory"` cloud database.
- **Git Hygiene (`.gitignore` & `package.json`):**
  - Remove `firestore.rules` from `.gitignore`; commit both `firestore.rules` and `firestore.indexes.json` to Git with zero UIDs, emails, or keys.
  - Update `.env.example` to list only the 6 `VITE_FIREBASE_*` keys plus `VITE_USE_FIREBASE_EMULATOR=false` (remove `VITE_ROOT_AUTH_EMAIL`).
  - Add `@firebase/rules-unit-testing` (devDependency), `react-router` (dependency), and explicit `package.json` scripts:
    - `"test:unit": "node --test 'tests/unit/*.test.js'"`
    - `"test:rules": "firebase emulators:exec --only auth,firestore \"node --test 'tests/rules/*.test.js'\""`
    - `"test:integration": "firebase emulators:exec --only auth,firestore \"node --test 'tests/integration/*.test.js'\""`
    - `"test": "npm run test:unit && npm run test:rules && npm run test:integration"`

### 9.3 Mandatory Automated Verification Gates
1. **Pure Unit Tests (`tests/unit/`):**
   - All 7 category schemas, `UNIT_LABELS` steps, `formatItemLabel`, `cleanDisplayText` vs. `normalizeText` (`NFC`, symbols `"NPK 20/20/20"`, `"50% WP"`), `toSafeDocId` collision freedom (`/` vs `-`, `::`, `^__.*__$`, 1,500-byte UTF-8 cap), integer-hundredths math (`0.1 + 0.2 === 0.3`, `0.3 - 0.3 === 0`, `calcMovementTotal` `0.01` rounding & `1e9` cap), `Africa/Cairo` winter (`UTC+2`) and summer DST (`UTC+3`) month boundaries, and `buildHistoryEvent` across all 6 event types.
2. **Firestore Emulator Security Rules & Integration Gates (`tests/rules/` & `tests/integration/`):**
   - **Fail-Closed `/users/{uid}` RBAC:** Unauthenticated, missing `/users/{uid}`, `disabled: true`, missing `read`, and unauthorized role attempts (`dispense`-only attempting `edit`, `delete`, `create`, `restock`, `adjust`, or `/users` listing) all fail with `permission-denied`; client `/users/{uid}` write attempts (`create`, `update`, `delete`) all fail.
   - **`actorName` Anti-Spoofing:** Any event whose `actorName` differs by even 1 character from `/users/${uid}.displayName` is rejected.
   - **Bidirectional Event Coupling & Immutability:** Standalone `events/{eventId}` creation (without mutating `/{category}/{itemId}`), item writes without a matching event, `update`/`delete` on existing events, and `delete` with mismatched `del_${lastEventId}` or tampered `itemSnapshot` all fail with `permission-denied`.
   - **Event Read Boundary (`collectionGroup('events')`):** Regular user (`read` only) succeeds on `collectionGroup('events')` with `where("actorUid", "==", ownUid)` and fails on unfiltered `collectionGroup('events')`, another user's `actorUid`, or item-wide history; `reports` user succeeds across all 8 filter combinations.
   - **Numeric Tolerance & `Edit` Timestamp Preservation:** Fractional purchase/restock (`1.25 kg * 10.25 EGP -> movementTotal = 12.81`) passes `<= 0.005` tolerance while tampered `movementTotal` (`12.80` or `0`) fails; `Edit` succeeds only when `n.updatedAt == o.updatedAt` and updates all 4 fields atomically; `Stocktake` rejects any attempt to modify `unit`, `cost`, or `minimumQuantity`.
   - **Optimistic Concurrency:** Stale `expectedLastEventId` aborts `editItem`, `deleteItem`, `dispenseItem` (`Dispense All`), and duplicate-create `restockItem`; `submitStocktakeBatch` commits non-conflicting rows and reports per-row `inventory/concurrency-conflict` on mutated rows.

---

## 10. `LIVE_VERIFY_REQUIRED` Pre-Launch Checklist

Because static code and the local Firebase Emulator cannot verify remote Firebase Console settings or Enterprise Edition query planner behavior, the following 3 gates MUST be executed against the live cloud project before production go-live:

1. **`[LIVE_VERIFY_REQUIRED]` Disable Self-Signup & Provision `/users/{uid}` in Firebase Console:**
   - In Firebase Console -> Authentication -> Settings -> User actions, disable client-side **Enable create (sign-up)** so only Admin-provisioned accounts can exist (confirming unauthenticated `accounts:signUp` REST calls are rejected).
   - Provision the initial Root `/users/{uid}` document in the live `"inventory"` database with non-empty `displayName`, `email`, `disabled: false`, `isRoot: true`, and full `permissions` array before deploying the new `firestore.rules`.
2. **`[LIVE_VERIFY_REQUIRED]` Verify Enterprise Pipelines, `LIKE` Escaping, Rules & Zero Full Scans on Live `"inventory"` DB:**
   - Deploy `firestore.rules` and `firestore.indexes.json` (`firebase deploy --only firestore`) targeting `"inventory"`.
   - Confirm all **37 indexes** reach `READY` state and run live smoke queries for `getCategoryGroups` (`countIf` + `countAll`), `searchCategory` / `searchGroup` (`like` with `\%` and `\_` literals), `getGroupItems`, `getCountFromServer`, and all 8 `collectionGroup('events')` filter combinations, verifying via Firestore query explain/metrics that **zero queries fall back to Full Collection Scans** and Enterprise Pipeline Rules authorize `can('read')` / `can('reports')` as expected.
3. **`[LIVE_VERIFY_REQUIRED]` Wipe Dummy Test Data Before Go-Live:**
   - Using privileged IAM / Firebase Admin tooling (bypassing client `allow delete: if false` on `events`), purge all test item documents across the 7 category collections (`zz_test_*` and legacy test rows) and all test documents under `/inventoryHistory/{category}/events/*`, leaving only active `/users/{uid}` documents in a clean `"inventory"` database.
