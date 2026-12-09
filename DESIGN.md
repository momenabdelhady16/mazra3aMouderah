---
name: Farm Mouderah's Inventory
description: An English-only LTR farm inventory with a photo-led field workspace supporting Unicode and Arabic inventory data.
colors:
  primary: "#254936"
  secondary: "#6A8A5B"
  tertiary: "#D4E2C7"
  mist: "#E8ECDF"
  page: "#F3F2E8"
  surface: "#FBFBF6"
  ink: "#26342B"
  muted: "#68756A"
  divider: "#DCE1D5"
  honey: "#B98252"
  danger: "#A8493D"
typography:
  display:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(30px, 4.2vw, 52px)"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Cairo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(22px, 2.2vw, 29px)"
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
  xl: "19px"
  hero: "24px"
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
    backgroundColor: "#FFFFFF"
    textColor: "{colors.ink}"
    borderColor: "{colors.divider}"
    rounded: "10px"
    padding: "8px 12px 8px 40px"
    height: "46px"
  category-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    padding: "14px 0"
    height: "72px"
---

# Design System: Farm Mouderah's Inventory

<!-- impeccable:design-map -->
Name: Farm Mouderah's Inventory
Colors: primary: primary #254936; secondary: secondary #6A8A5B; tertiary: tertiary #D4E2C7; neutral: mist #E8ECDF; tertiary: honey #B98252; tertiary: danger #A8493D; neutral: page #F3F2E8 (+4 more in the sidecar)
Fonts: Cairo (display, headline, title, body, label)
Spacing: sm 8px, md 16px, lg 24px
Radius: sm 8px, md 10px, lg 14px, xl 19px, hero 24px
North Star: “The Field Atlas”
Rules:
- The Farm Image Rule. Use one solid, dark olive overlay over farm photography; keep controls opaque so text and input states stay legible.
- The Shared Script Rule. Use Cairo across the English LTR UI so stored Unicode/Arabic item names and reasons share a cohesive typographic voice.
- The Contextual Material Rule. Keep category rows and form fields solid for reliable contrast; reserve translucency for modal scrims.
Elevation:
- Farm Hero: 0 20px 48px #25493624
- Sign-in Panel: 0 22px 64px #0b261e33
- Item Dialog: 0 22px 70px #0a1f193b
Don't:
- Don't add field-health, yield, soil, or weather measurements; they are outside this inventory product.
- Don't turn category rows into a repeated stack of rounded cards.
- Don't add decorative gradients or illustrations over the farm image.
- Don't use honey as a second primary color.
Do:
- Do keep farm photography paired with a dark enough overlay for readable white copy.
- Do preserve seven category names, on-demand server counts (`getCountFromServer`, no realtime listeners), and Unicode/Arabic+English substring search.
- Do use tabular numerals for counts and keep their alignment stable.
- Do keep the image treatment restrained, using a solid overlay without decorative gradients.
- Do keep ordinary content and input surfaces opaque.
- Do respect reduced-motion preferences and retain a visible keyboard focus state.
Map: package.json
Full: .impeccable/design-full.md (read a section when you need its detail)