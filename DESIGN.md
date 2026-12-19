---
name: Bostadsradarn
description: Every vacant apartment in Linköping on one map, each one a queue ticket that says how you apply.
colors:
  red: "#a3122a"
  red-deep: "#7d0b1f"
  red-ink: "#fbe3e6"
  red-soft: "#f3c7cd"
  ground: "#efebea"
  paper: "#ffffff"
  ink: "#1a1413"
  ink-2: "#5a4f4d"
  line: "#ddd5d3"
  focus: "#ffcc33"
  m-queue: "#c4152f"
  m-first: "#1d7547"
  m-lottery: "#2551a3"
  m-sublet: "#a35f00"
  m-sale: "#34333b"
typography:
  display:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 68"
    fontFeature: "'tnum'"
  headline:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "36px"
    fontWeight: 800
    lineHeight: 1
    fontVariation: "'wdth' 75"
  title:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "23px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 75"
  numeral:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 1
    fontVariation: "'wdth' 75"
    fontFeature: "'tnum'"
  band:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 800
    letterSpacing: "0"
    fontVariation: "'wdth' 85"
  body:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  ticket-top: "4px"
  pin: "5px"
  control: "8px"
  card: "10px"
  pill: "99px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "10px"
  ticket-inset: "14px"
  list-gap: "14px"
  lg: "18px"
  rail-inset: "22px"
components:
  button-primary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.red}"
    rounded: "{rounded.control}"
    padding: "11px 16px"
  button-primary-hover:
    backgroundColor: "{colors.red-ink}"
    textColor: "{colors.red}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.red-soft}"
    padding: "6px 0"
  input-rail:
    backgroundColor: "{colors.red-deep}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
  select-sort:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "7px 30px 7px 10px"
  ticket:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  ticket-band:
    backgroundColor: "{colors.m-queue}"
    textColor: "{colors.paper}"
    typography: "{typography.band}"
    padding: "9px 14px 7px"
  badge-new:
    backgroundColor: "{colors.focus}"
    textColor: "{colors.ink}"
    rounded: "{rounded.ticket-top}"
    padding: "1px 6px"
  map-pin:
    backgroundColor: "{colors.m-queue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pin}"
    padding: "3px 6px"
  tab-count:
    backgroundColor: "rgb(255 255 255 / .16)"
    textColor: "{colors.red-soft}"
    rounded: "{rounded.pill}"
    padding: "1px 7px"
---

# Design System: Bostadsradarn

## Overview

**Creative North Star: "Nummerlappen"**

The system is a ticket dispenser. A deep machine-red shell holds the controls; white paper tickets come out of it, one per apartment. Each ticket is headed by how you apply for it (queue, first come, lottery, sublet, for sale), printed in that method's color across the top, and its big number is the monthly cost set in condensed tabular numerals. The map pin for the same apartment carries the same number in the same color, so map and list read as one object.

Density is that of a working tool: a calm desktop review with filters, map and list side by side, and a single-column stack on the phone. Black print on white paper and white print on red are the only two text situations; color beyond the shell red is reserved for the five method colors and the one yellow signal for focus and "new". The map itself is desaturated so that pins and the red radius circle are the only saturated things on it.

**Key Characteristics:**
- Red shell, white paper, black print: two surfaces, never a third gray card.
- Method color is the ticket's headline band, its link color, its active outline and its map pin.
- Numbers are the loudest type: Archivo at 800 weight, condensed through the width axis, tabular.
- Torn-off perforated top edge on every listing ticket.
- One yellow (#ffcc33 family) for everything that means "look here": focus ring, "Ny" badge, new-pin ring, validation on red.

## Colors

A one-hue shell (automat red) with a five-color method code and one signal yellow, on warm off-white paper.

### Primary
- **Automat Red** (`red`): the shell. Filter rail, brand header, mobile tabs and footer, note pages, status page header, the map's radius circle and center pin, email header, selection highlight, theme-color.
- **Deep Slot Red** (`red-deep`): recessed fields on the red shell: inputs and the watch summary box. Focused inputs go one step deeper still (#6c0919).
- **Ticket Pink** (`red-ink`): primary text on red; also the hover fill of the white primary button.
- **Faded Pink** (`red-soft`): secondary text on red: hints, field labels, inactive tabs, footer, `small` captions.

### Secondary: the method code
Each method color is used only for that application method, never decoratively.
- **Queue Red** (`m-queue`): "kö" (points/queue systems). Default when the method is unknown.
- **Go Green** (`m-first`): first come, first served ("Utan kö").
- **Lottery Blue** (`m-lottery`): lottery allocation.
- **Sublet Amber** (`m-sublet`): second-hand rentals; also the Qasa link in the list footer.
- **Sale Graphite** (`m-sale`): condominiums for sale.

### Tertiary
- **Signal Yellow** (`focus`): focus outline (3px, 2px offset), the "Ny" badge, the ring around new map pins, the "new" legend dot, error text and invalid field borders on the red shell.

### Neutral
- **Counter Ground** (`ground`): the surface behind tickets and the status page body.
- **Ticket Paper** (`paper`): tickets, list header and footer bar, status table, map legend (at 94% opacity).
- **Print Black** (`ink`): primary text on paper.
- **Faded Print** (`ink-2`): secondary text on paper: units, distances, source names, captions.
- **Hairline** (`line`): list borders, ticket dashed rules, sort select border.

### Named Rules
**The Method Owns the Color Rule.** A method color appears only where it identifies that listing's application method: band, link, active outline, pin, legend dot. It is never used as a generic accent.

**The One Signal Rule.** Yellow means "look here" and nothing else: focus, new, invalid. Do not introduce a second highlight color.

**The Two Surfaces Rule.** Text sits either on red (pink/white print) or on white paper (black print). Ground is only a backdrop; it never carries a content card of its own.

## Typography

**Display Font:** Archivo variable (wdth 62–125, wght 400–800, Google Fonts), falling back to system-ui
**Body Font:** Archivo
**Email fallback:** Arial Narrow for numerals and the wordmark, Arial for everything else (mail clients do not load the web font).

**Character:** One family, two voices. Body text is Archivo at normal width; every number and headline is the same family squeezed through the width axis (68–85%) at 800 weight, so figures read like they were stamped by the dispenser.

### Hierarchy
- **Display** (800, 40px, 0.95, wdth 68%, tabular): the ticket number (monthly cost or price); unit as a 15px/600/wdth 85% `small` in Faded Print.
- **Headline** (800, 34–36px, 1–1.05, wdth 75%): page titles on the status page and note pages.
- **Title** (800, 19–23px, wdth 75–85%): the wordmark (23px, 21px on mobile), the watch panel heading (19px, wdth 85%), status section headings (22px, wdth 80%).
- **Numeral** (800, 20–26px, wdth 75%, tabular): radius output, ticket distance (20px), list count (26px, the "800 tickets" figure in the list header).
- **Band** (800, 15px, wdth 85%, no tracking, sentence case): the method band across the top of each ticket; the email band mirrors it at 15px Arial.
- **Body** (400, 15px, 1.45): base text; ticket address at 15.5px bold.
- **Label** (400–700, 12–13.5px): field labels, ticket facts (13.5px, bold values), sub-lines, footer, legend (12px/600).

### Named Rules
**The Stamped Numeral Rule.** Any figure the user compares (cost, price, distance, count, radius) is Archivo 800, condensed, `tabular-nums`. Prose never gets the condensed width.

**The Sentence Case Rule.** Labels and bands are sentence case without letter-spacing. Swedish copy is shown as written ("Ny sedan förra besöket", "Till annonsen").

## Layout

Desktop (1024px and up) is a fixed three-column app at full dynamic viewport height: a 300px red rail on the left, the map filling the middle, and the ticket list on the right at `minmax(380px, 30vw)`. Rail and list scroll independently; the map never scrolls.

Below 1024px the rail dissolves (`display: contents`) into a single column: brand bar, map at 48dvh, sticky red tab strip (Lista / Filter / Bevaka, the list tab only exists here), the active panel, then the red footer. Safe-area insets pad the top brand bar and bottom footer. Inputs on red go to 16px to prevent iOS zoom.

Rhythm is tight and mostly in 2px steps: 4–8px inside controls, a 14px inset inside every ticket and a 14px gap between tickets, 16–18px list and panel padding, 22px rail inset, 20px between filter groups. The status page uses a centered 960px measure (`max(20px, calc(50% - 480px))` side padding) with prose capped at 62–70ch.

The map's OSM tiles are filtered (grayscale .85, contrast .92, brightness 1.04) so only the red radius circle (2px stroke, 6% fill), the center pin and the method-colored pins carry saturation. A legend sits bottom-left on a 94% white plate.

## Elevation & Depth

Depth is soft and warm, used to lift paper off the counter. Shadows are tinted with a dark red-brown (rgb 60 20 20) rather than black, except on map pins, which need neutral contrast against the tiles. Tickets carry their shadow as a `drop-shadow` filter on the list item because the perforation mask would clip a `box-shadow`. Hover or active lifts a ticket 2px and deepens its shadow.

### Shadow Vocabulary
- **Paper rest** (`box-shadow: 0 1px 2px rgb(60 20 20 / .08), 0 6px 18px -8px rgb(60 20 20 / .22)`): map legend, status table.
- **Ticket rest** (`filter: drop-shadow(0 1px 1px rgb(60 20 20 / .1)) drop-shadow(0 6px 10px rgb(60 20 20 / .12))`): every ticket.
- **Ticket lifted** (`filter: drop-shadow(0 2px 2px rgb(60 20 20 / .12)) drop-shadow(0 12px 16px rgb(60 20 20 / .2))`, plus `translateY(-2px)`): hovered or map-selected ticket.
- **Pin** (`box-shadow: 0 1px 2px rgb(0 0 0 / .3), 0 4px 10px -4px rgb(0 0 0 / .4)`): number pins on the map.

### Named Rules
**The Warm Shadow Rule.** Shadows on paper are diffuse and red-brown tinted; no hard offset shadows, no black glows.

## Shapes

Gently rounded, never pill-shaped except for counts and status chips. Controls and plates use 8px; the ticket is asymmetric, 4px at the torn top and 10px at the bottom, with a perforated top edge cut by a repeating radial mask (3.2px holes every 12px). Map pins are 5px-rounded number tags with a rotated-square pointer; at zoom below 16 unlabelled pins collapse to 13px dots with a 2px white ring. Ticket facts are framed by dashed hairlines top and bottom, like a printed receipt. Icons are inline SVG line icons (1.8px stroke, round caps), never text glyphs.

## Components

### Buttons
Plain and stamped: one solid button per panel.
- **Shape:** gently rounded (8px).
- **Primary:** white plate with red 15px/700 text, full width in the rail; 11px 16px padding. Used on red surfaces (watch form, note pages).
- **Hover / Active:** fills to Ticket Pink; presses down 1px. Disabled drops to 60% opacity with a progress cursor.
- **Quiet:** transparent, Faded Pink, underlined (3px offset); turns white on hover. Used for "Återställ filter".

### Chips
- **Tab count:** a translucent white pill (16%) with tabular 12px figures inside the Lista tab.
- **"Ny" badge:** Signal Yellow on Print Black, 4px radius, 11.5px, at the right end of the method band. Means new since the previous visit and not yet clicked.
- **Status chips** (status page only): pale tinted pills, 12.5px/700: ok #dff1e6 on #145c36, warn #fdecc8 on #7a4a00, off #f6d5da on #8a0f24.

### Cards / Containers
- **Corner Style:** see the ticket below; status table and legend use 10px and 8px.
- **Background:** Ticket Paper on Counter Ground.
- **Shadow Strategy:** Paper rest / Ticket rest, see Elevation & Depth.
- **Border:** none; hairlines only as internal dividers.
- **Internal Padding:** 14px.

### Inputs / Fields
- **Style:** on the red rail, fields are recessed Deep Slot Red wells with white tabular text, a transparent 1px border and 8px radius; placeholders in Faded Pink at 85%.
- **Focus:** border turns white and the well darkens to #6c0919 (no outline ring inside the rail; everywhere else the 3px yellow focus ring applies).
- **Error:** border turns Signal Yellow; the message below is yellow too.
- **Range, checkbox, radio:** native controls with `accent-color: #fff` on red; the range value is shown as a 22px Numeral.
- **Sort select:** white with a hairline border and an inline SVG chevron, 13.5px.

### Navigation
Tabs are text buttons on red: 14px/600 Faded Pink, white when selected with a 3px white bar along the bottom edge. On desktop only Filter and Bevaka exist; on mobile the strip is sticky and gains Lista with its count. The rail footer links to "Källor och status" in white.

### Ticket (signature)
The listing card is a queue ticket torn from the dispenser.
- **Band:** full-width method-colored strip with the application method as its headline (Band type), plus the "Ny" badge when relevant.
- **Number:** the monthly cost (or price for sales) in Display type; distance from the chosen point top-right as a 20px Numeral over "från punkten"; a fallback text ("Hyra saknas", "Pris ej satt") at 20px/700 in Faded Print.
- **Facts:** size, rooms, move-in, kind between dashed rules; then address (15.5px bold) and area, optional extra line, and a foot with source name and a method-colored "Till annonsen" link with an external-link SVG.
- **States:** hover and map selection lift the ticket; selection adds a 2px inset outline in the method color. The list's entrance animation ("tear", 0.4s, 6px drop with fade) runs only on first load.

### Map pin
- **Labelled pin:** method-colored tag with white 12.5px/800/wdth 75% tabular figures: cost in thousands ("6,8"), or price in millions ("2,4 M") for sales. Labels are assigned by a collision check and capped by zoom; others show as dots when zoomed out.
- **New:** 2px yellow outline, 1px offset.
- **Active:** scales to 1.25 and rises above all other pins; filtered-out pins drop to 35% opacity.
- **Center pin:** a 28px red disc with the white radar mark, always drawn above the listings.

### Note pages and email
Server-rendered confirmation and unsubscribe pages are a centered 440px column on full Automat Red: wordmark at 22px Numeral style, a 34px Headline, body in Ticket Pink, and an inline primary button. Email templates mirror the world in tables: red header bar with the wordmark, white content plate on Counter Ground, and per-listing tickets with a method-colored band, a 28px Arial Narrow number and a method-colored link; 8px radius throughout, 560px max width.

## Do's and Don'ts

### Do:
- **Do** headline every listing with how you apply, in its method color band; the method is never a footnote.
- **Do** set every compared figure in Archivo 800, condensed (68–75% width), `tabular-nums`, and keep units small and in Faded Print.
- **Do** keep pin and ticket in lockstep: same method color, same number, selecting one highlights the other.
- **Do** use Signal Yellow for focus, new and invalid states only, with the 3px / 2px-offset focus ring outside the rail.
- **Do** carry ticket shadows as `drop-shadow` on the list item so the perforated mask stays intact.
- **Do** honor `prefers-reduced-motion`: all animation and transition is removed. Motion otherwise uses `cubic-bezier(.16, 1, .3, 1)` at 0.15–0.4s.
- **Do** use inline SVG line icons (16px viewBox, 1.8px stroke, round caps) and the three-ring radar mark for the brand.

### Don't:
- **Don't** use a method color as decoration or a generic accent; it always names a method.
- **Don't** put content on the Counter Ground directly as a gray card; content is either on red or on white paper.
- **Don't** introduce uppercase tracked labels; bands and labels stay sentence case with no letter-spacing.
- **Don't** use hard offset or black glow shadows on paper.
- **Don't** saturate the base map; tiles stay filtered gray so the pins and circle carry the color.
- **Don't** use text glyphs (arrows, bullets-as-icons) for icons in the web UI.
