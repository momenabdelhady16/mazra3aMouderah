---
name: Farm Manager's Inventory
description: An English-only LTR farm inventory with a photo-led field workspace supporting Unicode and Arabic inventory data.
colors:
  primary: "#173D32"
  secondary: "#4E8064"
  activeGreen: "#315D48"
  tertiary: "#B7D69C"
  mintHover: "#C9E5B1"
  mist: "#F2F5EE"
  page: "#E8EEE7"
  surface: "#F8FAF7"
  surfaceClean: "#FBFCFA"
  surfaceHover: "#F1F6ED"
  skeleton: "#E3EAE1"
  ink: "#26372F"
  muted: "#627267"
  divider: "#D5DFD5"
  honey: "#C38A38"
  danger: "#A8493D"
typography:
  display:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(27px, 4.1vw, 48px)"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(20px, 2vw, 25px)"
    fontWeight: 800
    lineHeight: 1.3
  title:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 1.3
  body:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.5
rounded:
  sm: "8px"
  md: "10px"
  lg: "14px"
  xl: "18px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    rounded: "{rounded.md}"
    padding: "8px 15px"
    height: "42px"
  button-primary-hover:
    backgroundColor: "{colors.secondary}"
  input-search:
    backgroundColor: "#FFFFFF17"
    textColor: "#FFFFFF"
    rounded: "9px"
    padding: "8px 13px 8px 39px"
    height: "44px"
  category-row:
    backgroundColor: "#FBFCFA"
    textColor: "{colors.ink}"
    padding: "11px 16px"
    height: "66px"
---

# Design System: Farm Manager's Inventory

## Styling Implementation Standard

Tailwind CSS, installed in `package.json`, is the required styling system for the entire project. All current and future interface styling must be implemented with Tailwind utility classes and its supported theme/configuration mechanisms. Do not introduce separate styling systems or standalone CSS rules for interface presentation.

## Overview

**Creative North Star: “The Field Atlas”**

The farm photograph identifies the workspace; a calm, precise inventory surface makes its contents easy to find. Deep field green anchors navigation and actions, while mist-toned panels keep English UI labels and Unicode/Arabic inventory data legible. Translucent controls belong over photography, where they preserve the field as context and maintain contrast.

The system supports a farm manager moving between seven stock categories, on-demand server counts (`getCountFromServer`, no realtime listeners), contextual Unicode/Arabic+English substring search, and item entry. The interface is an English-only LTR workspace (`lang="en"`, `dir="ltr"`), while stored item names and reasons support Unicode and Arabic text. Cairo is used throughout so English UI chrome and Unicode/Arabic inventory data share a coherent typographic voice.

**Key Characteristics:**
- Real farm photography carries product identity.
- A deep green rail and clear, divided category rows organize the inventory.
- Glass is reserved for controls placed over imagery.
- Responsive layouts retain readable counts and comfortable touch targets.

## Colors

The palette pairs deep field green and irrigated leaf green with survey mint, cool mist, and warm neutral surfaces.

### 60/30/10 balance
- **60% neutral surfaces:** page sage, field mist, raised panels, and clean rows carry most of the screen and keep inventory content easy to scan.
- **30% field greens:** deep field, irrigated, and active greens anchor navigation, primary actions, and image overlays.
- **10% survey mint:** survey mint marks the main add action, focus, and selected states; its hover shade and surface tint stay within this accent share.
- Honey and danger colors remain reserved for semantic notices and errors.

### Primary
- **Deep Field Green**: Workspace rail, main headings, and primary actions.

### Secondary
- **Irrigated Green**: Hover and active emphasis, selected data, and focus treatment.

### Tertiary
- **Survey Mint**: High-visibility add actions and selected text highlights.
- **Harvest Honey**: Small emphasis only; keep it subordinate to the greens.

### Neutral
- **Field Mist**: Quiet loading and supporting surfaces.
- **Page Sage**: Outer page background around the application frame.
- **Soft Surface**: Main panels, dialogs, and inventory content.
- **Inventory Ink**: Primary text.
- **Muted Leaf**: Supporting labels and counts.
- **Divider Green**: Row separators and input borders.

### Status
- **Error Red**: Validation and inventory error states, paired with a pale red wash.

**The Photo Glass Rule.** Use translucent blur only for readable controls over farm imagery; keep ordinary content surfaces opaque.

## Typography

**Display Font:** Self-hosted Cairo variable font (with the system sans-serif stack)  
**Body Font:** Self-hosted Cairo variable font (with the system sans-serif stack)  
**Label/Mono Font:** Cairo for labels; system sans-serif for the account email.

**Character:** Cairo keeps English UI copy and stored Unicode/Arabic inventory data in one family. Weight and size establish hierarchy; tabular numerals keep category counts aligned.

### Hierarchy
- **Display** (800, responsive 27–48px, 1.2): Main farm headline over the photograph.
- **Headline** (800, responsive 20–25px, 1.3): Inventory section headings.
- **Title** (800, 22px, 1.3): Dialog titles and prominent labels.
- **Body** (400, 15px, 1.55): Default interface copy and category names.
- **Label** (700, 12px, 1.5): Form labels, metadata, and compact actions.

**The Shared Script Rule.** Use Cairo across the English LTR UI so stored Unicode/Arabic item names and reasons share a cohesive typographic voice.

## Layout

At wide widths, a 78px navigation rail sits beside a flexible workspace inside a 1540px maximum frame. The dashboard content is centered up to 1390px. A masthead leads into the farm image, then search and actions sit in a bounded overlay at its lower edge; the seven-category index starts directly below in two columns. Below 700px, the rail becomes a top strip, category rows use one column, and actions can wrap without hiding search. The sign-in page uses a two-panel composition on wide screens and stacks below 700px. Use an 8px spacing rhythm, with fluid page gutters where implemented. The interface remains fixed in English LTR (`lang="en"`, `dir="ltr"`), preserving inline alignment, actions, and data meaning.

## Elevation & Depth

The interface uses a restrained hybrid: dividers and tonal surfaces organize inventory, while soft shadows lift the outer application frame and dialogs. The photo hero uses dark overlays for text contrast. Frosted glass appears only inside the hero and the modal scrim; it is not a default card treatment.

### Shadow Vocabulary
- **Workspace Frame** (`0 18px 54px #18392a16`): Separates the application shell from the page background.
- **Sign-in Panel** (`0 22px 64px #0b261e33`): Lifts the complete login composition.
- **Item Dialog** (`0 22px 70px #0a1f193b`): Separates item entry from the dimmed workspace.

**The Contextual Glass Rule.** Blur belongs to image overlays and modal scrims; keep category rows and form fields solid for reliable contrast.

## Shapes

Controls use softly rounded corners (8–10px); hero imagery and large panels use broader radii (16–22px). Category rows remain square and meet at thin dividers, creating a stable index rather than a stack of cards. White borders define the application frame and image overlays. Focus stays clearly visible with a 3px green outline.

## Components

### Buttons
- **Shape:** Gently rounded corners (10px); 42px minimum height in the shared button style.
- **Primary:** Deep field green with white text; the add action uses survey mint for contrast over the dark hero strip.
- **Hover / Focus:** Hover shifts primary actions to irrigated green; keyboard focus uses a visible green outline. Press feedback scales slightly.
- **Secondary / Quiet:** White or mist fill with a divider border and deep green text.
- **Glass:** White translucent fill and border, used for secondary hero actions over photography.

### Badges
- **Style:** Compact inventory context sits in a pill with a thin white border and translucent dark-green fill over photography.
- **State:** Keep the label short and high contrast; this is a contextual badge, not a selectable category control.

### Cards / Containers
- **Corner Style:** 16–22px for hero, shell, and major panels; 8–16px for dialogs and compact regions.
- **Background:** Soft surface for work areas; dark green translucent material only over the farm photo.
- **Shadow Strategy:** Use soft elevation for the app frame and modal, not ordinary list rows.
- **Border:** Thin neutral dividers for rows and fields; light white borders for image overlays.
- **Internal Padding:** 10–32px for compact controls and dialog content; responsive gutters for page sections.

### Inputs / Fields
- **Style:** 8–10px corners, thin divider border, white fill on light panels. Search uses a 44px translucent field in the hero toolbar.
- **Focus:** Green border or visible green focus ring.
- **Error / Disabled:** Pale red wash and red text for errors; disabled actions lower emphasis and retain legible labels.

### Navigation
- **Style:** Deep-green vertical rail with a distinct active item and compact account identity; the account masthead sits above the workspace.
- **Mobile:** Rail becomes a top strip. Maintain 44px touch targets and keep labels and action order clear in the English LTR layout.

### Category Index
Rows show a category name and an on-demand Firestore server count (`getCountFromServer`) aligned to the trailing edge. A two-column grid becomes a single column on mobile. Thin dividers and tabular count numerals create scanning rhythm; rows remain flat.

## Do's and Don'ts

### Do:
- **Do** keep farm photography paired with a dark enough overlay for readable white copy.
- **Do** preserve seven category names, on-demand server counts (`getCountFromServer`, no realtime listeners), and Unicode/Arabic+English substring search.
- **Do** use tabular numerals for counts and keep their alignment stable.
- **Do** keep translucent blur to image overlays and modal scrims.
- **Do** respect reduced-motion preferences and retain a visible keyboard focus state.

### Don't:
- **Don't** add field-health, yield, soil, or weather measurements; they are outside this inventory product.
- **Don't** turn category rows into a repeated stack of rounded cards.
- **Don't** add decorative gradients or illustrations over the farm image.
- **Don't** use honey as a second primary color.
