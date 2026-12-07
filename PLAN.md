# Plan: farm inventory service

Read AGENTS.md first. This plan matches the Firestore security rules that the user publishes by hand in the Firebase Console. The code must write exactly what those rules accept. Never edit firestore.rules or firebase.json and never run `firebase deploy`. If a real-Firestore check fails with PERMISSION_DENIED, stop and report the exact error. Do not change the rules and do not loosen the code to work around it.

The rules enforce that no item can be created, updated or deleted without its matching history event in the same transaction or batch (they read the event with getAfter). Code and tests must therefore always write the item operation and its event together.

## Firestore contract (what the code must satisfy)

Database: the one exported as `db` by src/services/firebaseConfig.js (the named database `inventory`).
Accounts are identified by UID inside the rules, each with per-operation permissions: read, create, edit, restock, dispense, adjust, delete. Integration tests sign in as the root account, which has all of them.

Categories: seeds, seedlings, medicines, pesticides, fertilizers, equipment, agricultural_supplies.
Identity fields: seeds and seedlings: type, strain. medicines: tradeName, activeIngredient, concentration. pesticides and fertilizers: specialty, activeIngredient. equipment: type, model. agricultural_supplies: type, property. Each is a non-empty string of at most 120 characters. Identity fields never change after creation.
Units: seeds kg; seedlings seedling; medicines g, pack or l; pesticides and fertilizers kg or l; equipment eq; agricultural_supplies piece.
Numbers (quantity, cost, minimumQuantity, and every number in history events except delta): a real finite number between 0 and 1,000,000,000 inclusive. Strings, symbols and negative values are rejected.

### Items: /{category}/{itemId}
- Allowed fields: the identity fields plus quantity, unit, cost, minimumQuantity, searchText (optional, at most 1000 characters), updatedAt, previousDates, lastOp, lastEventId. No other field, ever: no id, name, categoryId, ownerUid, createdAt (createdAt may exist on legacy items; the code never writes it).
- Required on every write: the identity fields, quantity, unit, cost, minimumQuantity, updatedAt, previousDates, and lastEventId (on create and on every update).
- updatedAt is always serverTimestamp().
- lastEventId: a non-empty string of at most 1500 characters, equal to the id of the history event written in the SAME transaction or batch as the item write. The code creates the event reference first (`doc(collection(db, 'inventoryHistory', category, 'events'))` gives an auto id before any write), puts `ref.id` in the item's lastEventId, and writes the item and the event together. The rules read that event and reject the item write if it is missing or does not match the item change. Every item write uses a NEW event; an event id is never reused.
- Create (needs the create permission): previousDates is an empty array and lastOp is absent. The event must be a `purchase` with itemId equal to the item id, occurredAt serverTimestamp(), quantityAdded equal to the item's quantity, unitCost equal to the item's cost, and after equal to the item's quantity.
- Update: lastOp is required and is one of restock, dispense, adjust, edit. previousDates must equal the old previousDates with the old updatedAt appended at the end. The event must have itemId equal to the item id and occurredAt serverTimestamp(), and must match the change:
  - restock (needs restock): quantity strictly increases. Allowed only when the old quantity is less than or equal to the old minimumQuantity. Only quantity and cost change. Event type `restock` with before = old quantity, after = new quantity, quantityAdded = new quantity minus old quantity, unitCost = new cost.
  - dispense (needs dispense): quantity strictly decreases. Only quantity changes. Event type `dispense` with before = old quantity, after = new quantity, quantityDispensed = old quantity minus new quantity.
  - adjust (needs adjust): quantity changes in either direction. Only quantity changes. Event type `adjustment` with before = old quantity, after = new quantity, delta = new quantity minus old quantity.
  - edit (needs edit): quantity is unchanged. Exactly one of cost, minimumQuantity, unit changes. The unit may change only when the old quantity is 0, and the new unit must be valid for the category. Event type `edit` with field = the changed field, oldValue = its old value, newValue = its new value.
  - updatedAt, previousDates, lastOp and lastEventId are bookkeeping fields and do not count as changed fields.
- Delete (needs the delete permission): the same batch must also create a `delete` event whose id is `del_<seconds>_<nanos>_<itemId>`, where seconds and nanos are the `seconds` and `nanoseconds` of the item's own updatedAt exactly as read (no rounding, no conversion). The event must have itemId equal to the item id and occurredAt serverTimestamp(). An item without an updatedAt timestamp cannot be deleted by the code: the service fails with `inventory/item-needs-migration`. If the item changed between the read and the commit, the rules reject the batch and nothing in it is deleted.
- Legacy items (they have createdAt, or lack previousDates or minimumQuantity) cannot be updated. The service fails with the error code `inventory/item-needs-migration` instead of attempting the write. Legacy data on the old path inventoryItems/... is not migrated by this plan.
- Rules limit: at most 20 document-access calls per batch or transaction, and every item write costs one. So one batch contains at most 20 item operations.

### History events: /inventoryHistory/{category}/events/{eventId}
- The event id is auto-generated for purchase, restock, dispense, adjustment and edit events. For `delete` events it is `del_<seconds>_<nanos>_<itemId>` (see Delete above). Events are immutable: code never updates or deletes them.
- Allowed fields: category, itemId, type, actorUid, actorName, occurredAt, before, after, quantityAdded, quantityDispensed, unitCost, movementTotal, delta, reason, field, oldValue, newValue, itemSnapshot. No other field.
- Required: category (equal to the path category), itemId (non-empty string, at most 1500 characters), type, actorUid (equal to the signed-in uid), actorName (non-empty string, at most 120 characters), occurredAt (serverTimestamp()).
- Additionally required per type:
  - purchase (opening stock): quantityAdded (zero is allowed), unitCost, movementTotal, after.
  - restock: before, after, quantityAdded (greater than 0), unitCost, movementTotal.
  - dispense: before, after, quantityDispensed (greater than 0).
  - adjustment: before, after, delta (may be negative), reason (non-empty string, at most 500 characters).
  - edit: field (string, at most 100 characters), oldValue, newValue.
  - delete: itemSnapshot (a map).
- Every item write and its history event are written in the same transaction (or the same batch), so both happen or neither does. The rules enforce this for items. They do not stop an event written alone, but the code never writes an event without its item operation (the only exception is the integration check of task 3). The signed-in user needs the permission that matches the event type.

## Service API (src/services/inventoryService.js)

- `listInventoryItems()`: all items from the seven category collections. No owner filter.
- `listInventoryTypes()`: the static category definitions from the model. No Firestore read.
- `createItem({ category, identity, unit, quantity, cost, minimumQuantity })` returns the item id.
- `restockItem({ category, itemId, quantityToAdd, unitCost })`
- `dispenseItem({ category, itemId, quantityToDispense })`
- `editItemField({ category, itemId, field, value })` where field is one of cost, minimumQuantity, unit.
- `adjustItemQuantity({ category, itemId, newQuantity, reason })`
- `deleteItems({ category, itemIds })`
- `getCategoryHistory({ category, pageSize = 50, cursor = null })`
- Keep `getCategoryGroups`, `getGroupItems`, `searchCategory`, `searchAll` working on the direct category collections.
- To be removed by the tasks below: `addOrCreateItem`, `updateItem`, `addInventoryItem`, `removeInventoryItem`, `LOGS_COLLECTION`, `UI_ITEMS_COLLECTION`.

Shared pieces:
- `src/models/inventoryHistoryModel.js` exports a pure function `buildHistoryEvent(...)` and a pure function `buildDeleteEventId(itemId, seconds, nanos)` that returns `del_<seconds>_<nanos>_<itemId>`, both with no Firestore access (task 3).
- The service has a helper `newEventRef(category)` returning `doc(collection(db, 'inventoryHistory', category, 'events'))` and a helper `getDeleteEventRef(category, itemId, updatedAt)` returning the reference with the delete event id (task 3).
- Actor: uid from auth.currentUser.uid. actorName from auth.currentUser.displayName, falling back to the email, trimmed and cut to at most 120 characters. If neither exists, fail with `inventory/actor-name-missing`.
- Every service function validates its input before any read or write and throws InventoryModelError with a code (the existing `fail(code, details)` helper).

## Test conventions
- Plain unit tests run with `node tests/<file>` (no Firebase needed). Integration tests also run with `node tests/<file>`.
- Integration tests use a helper `tests/helpers/test-client.js` that imports `auth` and `db` from src/services/firebaseConfig.js and signs in with the root account using the environment variables TEST_AUTH_EMAIL and TEST_AUTH_PASSWORD. Never print, log or commit these values. If they are missing, the integration checks are reported as NOT RUN (never as passed).
- Every test document uses an identity whose first field starts with `zz_test_` followed by a timestamp, so its document id starts with `zz_test_`. Tests never delete anything, except the items that task 9 deletes as part of its own check. After each run, report the full path of every document created, items and events (see rule 12 in AGENTS.md).
- An integration test never writes an item without its matching event in the same batch or transaction, because the rules reject it.

## Tasks

### 1. Unify categories and identity rules (DONE, commit 9781e9b)

### 1b. Fix the equipment unit (DONE, commit 7c9cbaa)

### 2. Read paths: listing, types, grouping, search on direct category collections

**Goal:** All reads use `/{category}/{itemId}`. Category definitions are static. The legacy path inventoryItems and the ownerUid filter disappear from the read functions. Creation, restock, dispense, edit, adjustment and deletion are NOT touched here. Each of them moves to the direct path in its own task below. The existing addInventoryItem and removeInventoryItem stay until tasks 4 and 9 replace them.

**Files:** src/services/inventoryService.js, src/models/inventoryModel.js, src/controllers/useInventoryController.js (only the calls to listInventoryItems and listInventoryTypes), tests/helpers/test-client.js, tests/inventory-paths.integration.test.js.

**Details:**
- `listInventoryItems()` reads `getDocs(collection(db, category))` for each of the seven categories and maps every row with mapInventoryItemDocument plus `categoryId`.
- `mapInventoryItemDocument` also maps minimumQuantity, previousDates, lastOp and lastEventId, and tolerates legacy documents.
- `listInventoryTypes()` returns the static definitions from the model.

**Acceptance checks:**
- Reading listInventoryItems, listInventoryTypes, getCategoryGroups, getGroupItems and searchCategory shows each one addresses only the direct category collection (`collection(db, category)` or `db.pipeline().collection(category)`), with no `inventoryItems` and no `ownerUid` inside them.
- Run `rg -n 'collection\(db, category' src/services/inventoryService.js`. Expected: matches exist.
- Integration check: the test writes one item into `seeds` together with its opening `purchase` event in ONE writeBatch, following the Firestore contract. Item: identity type and strain starting with `zz_test_`, quantity 1, unit kg, cost 0, minimumQuantity 0, searchText, updatedAt serverTimestamp(), previousDates empty array, lastEventId equal to the event id. Event (built by hand per the contract, since task 3 comes later): auto id, category `seeds`, the item id, type `purchase`, actorUid, actorName, occurredAt serverTimestamp(), quantityAdded 1, unitCost 0, movementTotal 0, after 1. Then the test calls listInventoryItems(). Expected: the item is returned with categoryId `seeds`, the same id and the same lastEventId.
- Run `npm run build`. Expected: exit code 0.
- **Real Firestore:** Yes, for the integration check.

### 3. Category history event format

**Goal:** One pure event builder that produces exactly the shape the rules accept, a pure builder for the delete event id, and helpers that give the event references.

**Files:** src/models/inventoryHistoryModel.js (new), src/services/inventoryService.js (the helpers `newEventRef(category)` and `getDeleteEventRef(category, itemId, updatedAt)`), tests/inventory-history.test.js, tests/inventory-history.integration.test.js.

**Details:** `buildHistoryEvent` takes the type and the inputs, derives the computed fields, and rejects invalid input:
- restock: from before, quantityAdded, unitCost it derives movementTotal = quantityAdded * unitCost and after = before + quantityAdded.
- purchase: from quantityAdded and unitCost it derives movementTotal and after = quantityAdded.
- dispense: from before and quantityDispensed it derives after = before - quantityDispensed.
- adjustment: from before, after and reason it derives delta = after - before.
- edit: field, oldValue, newValue. delete: itemSnapshot.
- It always includes category, itemId, type, actorUid, actorName, and occurredAt (passed in by the caller; the service passes serverTimestamp()).
- `buildDeleteEventId(itemId, seconds, nanos)` returns `del_<seconds>_<nanos>_<itemId>`. It rejects a missing or empty itemId, and a seconds or nanos value that is not a non-negative integer.
- `getDeleteEventRef` takes `seconds` and `nanoseconds` from the item's updatedAt exactly as read (no rounding, no conversion), passes them to `buildDeleteEventId`, and returns the reference at `inventoryHistory/<category>/events/<that id>`.

**Acceptance checks:**
- Run `node tests/inventory-history.test.js`. Expected: all pass, covering: a restock with before 5, quantityAdded 2, unitCost 3 gives before 5, quantityAdded 2, unitCost 3, movementTotal 6, after 7 plus category, itemId, type, actorUid, actorName, occurredAt; dispense before 8 and quantityDispensed 3 gives after 5; adjustment 10 to 8 gives delta -2 with the reason; purchase with quantityAdded 0 is accepted; edit and delete events have their required fields; `buildDeleteEventId("abc", 1700000000, 123456789)` returns `del_1700000000_123456789_abc`.
- The same test rejects: missing actorName; actorName longer than 120 characters; a negative number; restock with quantityAdded 0; adjustment without a reason; an unknown type; `buildDeleteEventId` with an empty itemId, or a seconds or nanos value that is negative or not an integer.
- The test asserts every key of every built event belongs to the allowed field list of the contract.
- Integration check: the test writes one purchase event built with buildHistoryEvent (occurredAt serverTimestamp()) under `inventoryHistory/seeds/events`, then reads it back from the same path. Expected: the event is read from that path with the same values. (This is the only place where an event is written without its item.)
- **Real Firestore:** No for the unit test. Yes for the integration check.

### 4. Create items with a validated minimum and opening stock

**Goal:** `createItem` writes an item that satisfies the rules and an opening `purchase` event in the same transaction. The UI form collects minimumQuantity.

**Files:** src/components/inventory/AddItemModal.jsx, src/controllers/useInventoryController.js, src/models/inventoryModel.js (a pure `validateNewItemInput(category, input)`), src/services/inventoryService.js, tests/inventory-create.test.js, tests/inventory-create.integration.test.js.

**Details:**
- Validation: identity fields per category; unit valid for the category (defaulted when only one unit is allowed); quantity is the opening balance (zero allowed); cost is required (zero allowed); minimumQuantity is required (zero allowed). All numbers must be real numbers within the contract. Numeric strings are rejected: the form parses its inputs to numbers, and an empty input counts as missing.
- Creating an item whose identity already exists fails with `inventory/item-already-exists` and writes nothing.
- The service creates the event reference with `newEventRef(category)` first. The transaction writes the item (identity fields, quantity, unit, cost, minimumQuantity, searchText, updatedAt serverTimestamp(), previousDates empty array, lastEventId = the event reference id; nothing else) and one `purchase` event (quantityAdded = quantity, unitCost = cost, movementTotal, after = quantity).
- Remove addOrCreateItem and addInventoryItem. The controller calls createItem.
- AddItemModal: the minimum input is numeric, required and has minimum value 0. The unit choices follow the category. Follow the Tailwind rules in AGENTS.md.

**Acceptance checks:**
- Run `node tests/inventory-create.test.js`. Expected: minimumQuantity 0 is accepted and kept as a number; -1, "abc", NaN, Infinity, a numeric string and a missing value are rejected; opening quantity 0 and cost 0 are accepted; a missing cost is rejected; a value above 1,000,000,000 is rejected; for equipment the unit must be `eq`.
- Read AddItemModal.jsx. Expected: the minimum input is numeric, required and has min 0.
- Run `rg -n "addOrCreateItem|addInventoryItem|inventoryItems|ownerUid|createdAt" src/services src/controllers src/components`. Expected: no matches.
- Integration check: createItem with minimumQuantity 5, opening quantity 0, unit cost 0. Expected: the item document has numeric minimumQuantity 5, quantity 0, previousDates empty, a lastEventId, and none of the fields id, name, categoryId, ownerUid, createdAt. Exactly one event for this itemId exists under inventoryHistory/<category>/events, its id equals the item's lastEventId, of type purchase, with quantityAdded 0 and movementTotal 0.
- Integration check: createItem again with the same identity. Expected: rejected with `inventory/item-already-exists`, and no new event for that itemId.
- Run `npm run build`. Expected: exit code 0.
- **Real Firestore:** Yes, for the integration checks.

### 5. Restock using the item's stored minimum

**Goal:** `restockItem` increases the balance only when the balance is at or below the item's stored minimum, and records the purchase.

**Files:** src/services/inventoryService.js, tests/inventory-restock.integration.test.js.

**Details:**
- Validation before any write: quantityToAdd greater than 0; unitCost required (zero allowed); the item must exist and not be legacy.
- Inside one transaction the service reads the item and its minimumQuantity. The caller never supplies the minimum. If quantity is greater than minimumQuantity it fails with `inventory/restock-above-minimum` and details containing the current balance.
- The service creates the event reference with `newEventRef(category)` first. The item update changes only quantity (old + quantityToAdd) and cost (= unitCost), plus updatedAt, previousDates (old list + the old updatedAt), lastOp `restock` and lastEventId (the new event id). The same transaction writes one `restock` event (before, after, quantityAdded, unitCost, movementTotal) that matches the change as the contract describes.

**Acceptance checks:**
- Integration check A: create an item with opening quantity 5 and minimumQuantity 5. Restock 3 at unit cost 2.50. Expected: balance 8; cost 2.5; previousDates has 1 entry; lastOp `restock`; lastEventId equals the id of the restock event; the restock event records before 5, quantityAdded 3, unitCost 2.5, movementTotal 7.5, after 8.
- Integration check B: create an item with opening quantity 6 and minimumQuantity 5. Request the same restock. Expected: rejected with `inventory/restock-above-minimum` and current balance 6; the item is unchanged; no restock event exists for it.
- Quantity 0 and a missing unitCost are rejected before any write.
- **Real Firestore:** Yes.

### 6. Stock dispensing

**Goal:** `dispenseItem` reduces stock through its own operation.

**Files:** src/services/inventoryService.js, tests/inventory-dispense.integration.test.js.

**Details:** quantityToDispense must be greater than 0 and at most the current balance, otherwise it fails with `inventory/insufficient-stock` and details containing available and requested. The service creates the event reference with `newEventRef(category)` first. The item update changes only quantity, plus updatedAt, previousDates, lastOp `dispense` and lastEventId (the new event id). The same transaction writes one `dispense` event (before, after, quantityDispensed).

**Acceptance checks:**
- Integration check: an item with balance 8, dispense 3. Expected: balance 5; lastEventId equals the id of the dispense event; the event records before 8, quantityDispensed 3, after 5, actorUid, actorName and occurredAt.
- Then dispense 6. Expected: rejected with `inventory/insufficient-stock`; the balance stays 5; no new event.
- Dispensing 0 is rejected before any write.
- **Real Firestore:** Yes.

### 7. Single-field edits and the unit restriction

**Goal:** `editItemField` changes exactly one of cost, minimumQuantity, unit, and records the correction.

**Files:** src/services/inventoryService.js, src/models/inventoryModel.js, tests/inventory-edit.integration.test.js.

**Details:**
- Any field other than cost, minimumQuantity, unit (including quantity and the identity fields) is rejected with `inventory/field-not-editable`.
- A new value equal to the current value is rejected with `inventory/no-change`.
- cost and minimumQuantity must be numbers within the contract. unit must be valid for the category, and it may change only when the balance is 0, otherwise `inventory/unit-change-requires-zero-balance`.
- The service creates the event reference with `newEventRef(category)` first. The item update changes only that field, plus updatedAt, previousDates, lastOp `edit` and lastEventId (the new event id). The same transaction writes one `edit` event with field, oldValue and newValue equal to the changed field and its old and new values.

**Acceptance checks:**
- Integration check: change the cost of an item from 1 to 2. Expected: only cost changed among the data fields; lastEventId equals the id of the edit event; the event records field `cost`, oldValue 1, newValue 2.
- Integration check: in category medicines, an item with balance 1 and unit `g`, change the unit to `pack`. Expected: rejected. Another medicines item with balance 0, same change. Expected: succeeds, with an edit event for field `unit`.
- Editing quantity, editing an identity field, and editing minimumQuantity to -1 or "abc" are all rejected.
- **Real Firestore:** Yes.

### 8. Inventory adjustment

**Goal:** `adjustItemQuantity` corrects a counted balance through its own operation and stores the difference with a required reason.

**Files:** src/services/inventoryService.js, tests/inventory-adjustment.integration.test.js.

**Details:** newQuantity must be a valid number and different from the current balance (otherwise `inventory/no-change`). The reason is required (trimmed, non-empty, at most 500 characters). The service creates the event reference with `newEventRef(category)` first. The item update changes only quantity, plus updatedAt, previousDates, lastOp `adjust` and lastEventId (the new event id). The same transaction writes one `adjustment` event with before, after, delta (= after - before) and reason.

**Acceptance checks:**
- Integration check: adjust a balance from 10 to 8 with reason `count correction`. Expected: balance 8; lastEventId equals the id of the adjustment event; the event records before 10, after 8, delta -2, the reason, actorUid, actorName and occurredAt.
- Integration check: adjust from 8 to 9. Expected: delta 1.
- A missing reason and an unchanged quantity are rejected before any write.
- **Real Firestore:** Yes. Purchase-report treatment stays deferred.

### 9. Bulk deletion with one event per item

**Goal:** `deleteItems` deletes several items and keeps a snapshot of each one in its history.

**Files:** src/services/inventoryService.js, src/controllers/useInventoryController.js, tests/inventory-delete.integration.test.js.

**Details:**
- Read every item first. If any item does not exist, fail with `inventory/item-not-found` before deleting anything. If any item has no updatedAt timestamp, fail with `inventory/item-needs-migration` before deleting anything.
- Use writeBatch with at most 20 items per batch (the rules allow 20 document-access calls per batch, one per deleted item; each item needs one delete and one event write). Each batch deletes the items and writes one `delete` event per item, with itemSnapshot = the full document data as read. Each event is written with `getDeleteEventRef(category, itemId, updatedAt)`, using the item's updatedAt as read, so its id is `del_<seconds>_<nanos>_<itemId>` and its path is inventoryHistory/<category>/events/<that id>.
- If an item changed after it was read, the rules reject that batch and nothing in it is deleted; the service reports the error. Batches are atomic one by one, not all together; the service reports which batches were applied.
- Remove removeInventoryItem. The controller calls deleteItems.

**Acceptance checks:**
- Integration check: delete two test items of one category. Expected: both documents are gone, and two separate `delete` events remain, with ids `del_<seconds>_<nanos>_<itemId>`, each with its own itemSnapshot (identity fields, quantity, unit, cost, minimumQuantity), actorUid, actorName and occurredAt.
- Deleting a list that contains a non-existent id is rejected with `inventory/item-not-found` and deletes nothing.
- A list of 25 ids is split into batches of at most 20 (checked by a unit-level assertion or by reading the code; no need to create 25 documents).
- Run `rg -n "removeInventoryItem|inventoryLogs|LOGS_COLLECTION|UI_ITEMS_COLLECTION" src`. Expected: no matches.
- Run `npm run build`. Expected: exit code 0.
- **Real Firestore:** Yes.

### 10. Category history retrieval

**Goal:** `getCategoryHistory` reads the events of one category in chronological order. Purchase reports stay deferred.

**Files:** src/services/inventoryService.js, tests/inventory-history-query.integration.test.js.

**Details:** Query `inventoryHistory/<category>/events` ordered by occurredAt ascending, limited to pageSize, with an optional cursor. Return `{ events: [{ id, ...data }], nextCursor }`.

**Acceptance checks:**
- Integration check: create one test item (and so one event) in `seeds` and one in `fertilizers`, then call getCategoryHistory for `seeds`, following nextCursor page by page (at most 20 pages) until this run's seeds event is found. Expected: every returned event has category `seeds`; none of this run's fertilizers events appears; occurredAt never decreases from one event to the next.
- **Real Firestore:** Yes.

### Final check
Run `npm run build`. Expected: exit code 0.
Run every test file in tests/ with `node tests/<file>`. Expected: all pass, with integration tests either passed or explicitly reported as NOT RUN.