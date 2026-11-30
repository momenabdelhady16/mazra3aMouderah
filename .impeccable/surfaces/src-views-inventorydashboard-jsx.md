---
version: 1
slug: "src-views-inventorydashboard-jsx"
primary_target: "src/views/InventoryDashboard.jsx"
related_targets: []
---

# Inventory dashboard

Scope: authenticated inventory dashboard and its sign-in entry point. Mode: Operate.

The preliminary audience is the farm manager. The app must keep the six inventory categories and their Firestore-derived item counts easy to scan, allow Arabic and English search, and preserve item entry, Firebase sign-in, and sign-out. Keep the product name «مخزن مزرعة المديرة», the Arabic category names, Egyptian-pound cost entry, and RTL/LTR meaning. Do not add field, weather, yield, or soil data; this app does not store those measurements.

## Direction contract

THESIS: Let the farm’s real photograph identify the workspace, then keep category names, live counts, search, and item entry unmistakably useful.

OWN-WORLD: Deep field green `#173D32`, irrigated green `#4E8064`, survey mint `#B7D69C`, mist `#F2F5EE`, and ink `#26372F`. Cairo carries Arabic and English. A single forest rail anchors the app; bright surfaces carry inventory content; translucent glass appears only over the farm photograph. Stable row dividers align category names and count figures.

STORY: The manager recognizes the farm, scans the six named inventory groups and their Firestore counts, filters categories in either language, and opens the add form to save an item with category, type, quantity, unit, and cost.

FIRST VIEWPORT: A narrow left rail anchors the workspace beside an account masthead. The farm photograph spans the content width, with the product title over its lower edge, a glass category total above, and search plus add/view-all actions in a frosted strip. The category index follows immediately in two columns on desktop and one column on mobile. No field zones or agronomy measurements appear.

FORM: Assigned direction, candidate 4 of seven grounded directions, `seed:20516ed9f524ba73`. Signature moment: the real farm image stays visible behind a bounded glass tool strip while the live inventory index begins directly below it. Existing loading, empty, error, sign-in, and item-save states keep the same surfaces and language direction.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
