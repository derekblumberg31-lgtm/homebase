---
name: Homebase
description: A house logbook in graphite, with open lists, one ballpoint-blue accent and stamped mono figures.
colors:
  blue: "#1f4fb0"
  blue-deep: "#173d8a"
  blue-dark: "#8fb0f2"
  red: "#b3361f"
  red-dark: "#ec6a5e"
  done-green: "#16794a"
  due-amber: "#835710"
  ink: "#171717"
  ink-secondary: "#525252"
  ink-tertiary: "#6b6b6b"
  ground: "#fafafa"
  surface: "#ffffff"
  sidebar: "#f4f4f5"
  fill: "#efeff0"
  fill-strong: "#e4e4e6"
  dark-ground: "#141415"
  dark-surface: "#19191b"
typography:
  display:
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontFeature: "'tnum' 1"
  large:
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  title:
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.22
    letterSpacing: "-0.016em"
  headline:
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "-0.01em"
  subhead:
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0"
  footnote:
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0"
  caption:
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.01em"
rounded:
  xs: "6px"
  sm: "10px"
  sm-inner: "8px"
  md: "14px"
  lg: "14px"
  xl: "20px"
  sheet: "24px"
  round: "50%"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
  10: "40px"
  12: "48px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.lg}"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "48px"
  round-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.round}"
    size: "44px"
  open-list:
    backgroundColor: "transparent"
    rounded: "0"
  form-chip:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "44px"
  form-chip-active:
    backgroundColor: "rgba(31, 79, 176, 0.09)"
    textColor: "{colors.blue}"
  segmented:
    backgroundColor: "{colors.fill}"
    rounded: "{rounded.sm}"
    height: "48px"
  tab-item-active:
    textColor: "{colors.blue}"
  sheet:
    backgroundColor: "{colors.ground}"
    rounded: "{rounded.sheet}"
  alert:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    width: "300px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.lg}"
---

# Design System: Homebase

## Overview

**Creative North Star: "The House Logbook"**

Homebase is the binder every homeowner means to keep: what needs doing, what they own, where the paperwork is, and what to do when something breaks. Its world is the utility room: the service tag wired to the water heater, the label on the breaker panel, a date written in ballpoint.

- **Character:** steady, exact, hand-kept.
- **Surfaces** are graphite neutrals. They carry no hue, so content does.
- **One accent,** ballpoint blue, for links, the selection and focus. Buttons are ink.
- **One moment per screen.** On Home the most urgent job is a service tag: a raised card with its countdown at 56px in the mono face.
- **Signature:** figures are stamped. Countdowns, counts, key codes and dates-as-data are set in IBM Plex Mono.

Two signatures carry over from the apps Homebase replaces: the largest-unit countdown ("3 months", "Today", "4 days over") with its day strip, and the rimmed code tag that names a key's blank.

The tokens in `src/styles/app.css` are the source of truth for every value here.

## Colors

Defined in `src/styles/app.css` (`:root` and `[data-theme='dark']`).

- **Light:** ground #fafafa, surface #ffffff, sidebar #f4f4f5, ink #171717.
- **Dark:** ground #141415, surface #19191b, sidebar #0f0f10, ink #ededed.
- **Blue** (`--accent`): #1f4fb0 in light, #8fb0f2 in dark. Links, the active tab, the active sidebar icon, focus rings, switches and selected chips. Never a button fill.
- **Ink buttons** (`--button-bg`): the primary button is the text colour with the ground colour on it, in both themes.
- **Red** (`--red`, alias `--overdue`): #b3361f in light, #ec6a5e in dark. Only overdue, destructive and emergency.
- **Green** (`--green`): #16794a in light, #4cc38a in dark. Only done.
- **Amber** (`--amber`): #835710 in light, #d9b16e in dark. Due soon or "check this".
- **Hairlines** (`--line`) are the text colour at 8 to 9 percent. Control borders (`--control-line`) are 3:1 or better.

The rules:

- **The Rare Blue Rule.** Blue covers a few percent of a screen. If two blue things compete, one of them is wrong.
- **The Status Hue Rule.** Green means done, amber means due soon, red means overdue. None is used for category colour, and overdue never relies on colour alone: the word "over" says it too.
- **Open by default.** A block is a surface only if you type into it, it floats, or it is the one service tag on Home.
- **No gradients between hues, no glows, no coloured shadows.**

## Typography

IBM Plex Sans for the interface and IBM Plex Mono for figures, both bundled with the app (`@fontsource`) so they work offline and nothing is fetched from a font service. Sizes are rem. Weights are 400, 500 and 600.

| Role | Spec | Used for |
|---|---|---|
| Display | Mono 500, 3.5rem, tabular | Home service-tag countdown |
| Large | 500, 2.125rem, -0.015em | Page titles, onboarding titles |
| Title | 600, 1.375rem | Home title, empty-state titles, detail page titles |
| Headline | 600, 1.0625rem | Sheet titles, legal section heads |
| Body | 400, 1.0625rem, tracking 0 | Row titles, inputs, chat |
| Subhead | 400, 0.9375rem; 500 to 600 for buttons | Row subtitles, page subtitle |
| Footnote | 400, 0.8125rem | Hints, captions, footers |
| Count | Mono 500, 1.25rem, tabular | Right side of a task row, sidebar counts, badges |

- **The Sentence Case Rule.** Nothing is uppercased or letter-spaced into a label.
- **No negative tracking under 20px.** Only titles and the display figure tighten.
- **The One Big Line Rule.** Each screen has one large line: the page title, or the countdown on Home, task detail and a warranty.
- **Home is titled with the home's own name,** not a greeting.
- **The reader's text size wins.** Sizes are in rem, and every screen holds at 200% on a 375px phone. Only what has a fixed place stops growing: tab labels and badges at 14px, the segmented control at 18px, and page titles at 11% of the screen width.

## Layout

- **Phone (below 768px):**
  - The page column has a 20px gutter (32px from 768px) and `--page-max` 720px.
  - A bottom tab bar shows five areas (Home, Property, Tasks, Homie, Records). The tab bar is solid (no blur). The active tab's icon and label are blue, with a 4px dot under the label.
  - Count badges: overdue tasks on Tasks, warranties ending soon on Records.
  - The main areas show two header buttons: Search, and Settings (the sidebar has Settings from 768px). A round ink + sits in the thumb zone above the tab bar on Home, Property, Tasks and Records only. On the pages inside them it covered values and Save buttons.
- **Header:** the back link and the actions share a 44px row above the title, which gets the full width. From 768px the actions sit beside the title.
- **Tablet (768–1099px):** an 88px icon rail with small labels, a round fill + button, and Settings below a rule. Badges become dots. Every page title starts at the same left edge.
- **Desktop (1100px and up):**
  - A 232px sidebar: brand (the name only), an Add row, the five areas, and Settings set apart at the bottom.
  - The rail and sidebar share the page ground with a 0.5px right border. The active item has a grey fill and a blue icon.
  - Pages are max 720px, or 1040px for `Page wide`. From 1100px Home becomes two columns: the jobs on the left, the More list at 320px on the right.
- **Home** is for a few seconds in front of the thing that needs doing:
  - one status line saying whether anything is overdue
  - the next three jobs: the first is an unboxed hero with its countdown at 48px and the check on the trailing edge; swipe to mark done
  - alert rows under a "Needs a look" label: a warranty ending, a system to check, a backup that is due, and the install row. Each is one row with an icon, a title of up to two lines, a detail line and a chevron, with its own 44px hide button at the right. Hiding one offers Undo and leaves the item in its own list. Two rows show at first; "Show 3 more" opens the rest in place.
  - on a new home with no jobs, the starter block (below) in place of the list
  - a "More" list: Coming up, This season, Home Health Check and Activity, each on its own page one tap away
  - Each of those pages is its title, one sentence and its list. It never repeats its own title as a heading, or what another screen already shows.
- **Launcher lane:** from 768px the main column keeps a 72px lane on the right for the Ask Homie launcher, so it never covers content. The launcher sits 72px above the bottom edge.
- **Starter block** (`features/home/StarterJobs.tsx`): the first thing on an empty Home.
  - A heading, one sentence saying nothing is saved until the jobs are added, and five tick rows at least 56px tall.
  - Ticking a row opens its "last done" choices under it: radios you move through with the arrow keys, with "Not sure" chosen by default. The tick fills blue with a white check.
  - One Add button, and quiet links to add your own or leave it. Nothing is saved before Add.
- **Sheets:**
  - Bottom-anchored on phones, with drag to dismiss.
  - Centred panels from 768px.
- **Grids:** every grid declares `minmax(0, 1fr)` columns, so a long row can never widen the page.

## Elevation and depth

| Surface | Shadow |
|---|---|
| Lists, groups and modules | none: lists are open. Form groups carry a 0.5px ring (`--field-ring`, none in dark) |
| Menus, toasts, launcher | `--shadow-float`: `0 1px 2px` and `0 12px 32px` (in dark, plus a 0.5px white hairline) |
| Sheets | `--shadow-sheet`: `0 -8px 40px` |
| Alerts | `--shadow-alert`: `0 24px 64px` |

Only menus, toasts, sheets, alerts, the launcher and the assistant panel carry a shadow.

## Components

All of these live in `src/ui/` and `src/features/*/components`.

- **Page** (`layout.tsx`): large title, optional subtitle, back link, trailing actions, and Search and Settings on the main areas.
- **Section / Group / Row:** the building blocks of every screen. A Row takes a title, sub, value, chevron, `to` or `onClick`, and is keyboard reachable. A title wraps to two lines and a sub to three, then ends in an ellipsis. On a narrow screen or with larger text nothing is cut off. A long value wraps inside its own half of the row, so it never pushes the page sideways.
- **EmptyState:** a title, one plain sentence and at most one action. It has inline and full variants.
- **Skeleton:** a soft pulse with an accessible label, never a spinner.
- **Notice:** an amber or neutral inline note, used for cautions such as "Do not duplicate".
- **Sheet / Confirm / Toast** (`overlays.tsx`):
  - Sheets trap focus, close on Escape and give focus back on close.
  - Confirm is the native-style alert, with Cancel focused by default and the default action in ink text and destructive actions in red text, never a red fill.
  - Toasts stack, at most a few at once, from a region named "Messages" that is always in the page. Two hidden live regions (polite and assertive) carry the announcement, so a toast is not read twice. A toast with Undo, and an error, lives six seconds; a plain one about three. Hovering or focusing the stack pauses the timers. Errors are announced assertively. Each toast leaves in 150ms; under reduced motion it fades.
- **Controls** (`controls.tsx`): TextField, TextArea, SelectField, FormGroup, SearchField, Segmented, Switch, Chips.
- **StatusBar** (`features/tasks/StatusBar.tsx`): the open jobs as one 8px bar, red for overdue, amber for due soon and neutral for on track, never green. Each count under it is a 44px button that filters the list; tapping it again shows everything.
- **TaskRow, Countdown, DayStrip** (`features/tasks/components.tsx`):
  - Task rows swipe left for Done. The round check at the left does the same with a tap, in a 50px-wide target.
  - A task title wraps to two lines, then ends in an ellipsis. The check stays at the first line and the row grows by one line.
  - The day strip appears only on the most urgent task and on task detail: up to 14 squares of 9px. Squares for days past due are red.
- **CodeTag, ReplacementCard, PhotoCanvas** (`features/property/keys`): the key visuals.
  - A result page says in its subtitle whether the key matches. The match gets no colour of its own.
  - The replacement card leads with where to get the copy cut, and ends with one line of caution.
  - When Homebase isn't sure, it lays the photo's outline over the saved key's and asks.
  - A photo takes at most 44% of the screen height and never blocks scrolling, except while you draw on it.
- **Warranties** (`features/records/CoverParts.tsx`): one set of parts wherever a warranty shows.
  - CoverRow has the time left on the right: amber when it ends soon, neutral otherwise, nothing once it has ended. Never green or red.
  - CoverHero is the page's one big line: how long the warranty still runs.
  - ThingCover is the Warranty section on an item's or a system's page. StillCovered is one line on a repair, so nobody pays for something that's covered.
  - ClaimSheet writes the message from what's saved and names what's missing.
- **StarterChecklist, MaintenanceTimeline, SeasonalSection, ActivityFeed** (`features/home`): each page behind Home's More list has its own form, not the same card:
  - health: a progress line, then two lists (Safety first, Then) of steps that explain why, each with one text action
  - timeline: dated entries on a vertical rule, grouped by month
  - seasonal: Plan, plus a menu with Snooze, Already done and Hide
  - activity: a feed, newest first
- **Settings** (`features/settings`): Household, Appearance, Reminders, Your data and privacy, App, Advanced. How data is kept is one row that opens a sheet, not a paragraph on the page.
- **Costs** (Tasks): rows with amounts, no charts. Tasks has no search box of its own; Search in the header covers everything.
- **Printed pages** (`features/report`, `features/sitter`, `features/safety`): the Home report, Insurance inventory, House-sitter sheet and Shutoffs print as plain black tables on white, with headings that repeat on each page and no buttons, arrows or tab bar.
- **Menu** (`ui/menu.tsx`): a popover for quick add and row actions.
  - Arrow keys, Home and End move between items; Escape closes and returns focus.
  - It opens upwards when there's no room below.
- **QuickAdd** (`app/QuickAdd.tsx`): a one-off or repeating task, something already done, a warranty or document, a receipt, a household note, or a key to scan. Each opens the area's own form or screen by link.
- **AssistantLauncher** (`app/AssistantLauncher.tsx`):
  - A 50px docked button with an "Ask Homie" tooltip.
  - A blue dot and two slow pulses only when there's a new suggestion; it never loops.
  - It opens a 400px panel with the shared `AssistantChat`.
- **Chat** (`features/assistant`), a native tool rather than a chat clone:
  - An empty chat is a left-aligned "What's going on?" over a group of four common problems, each a row with a chevron.
  - Your messages sit in a quiet fill bubble. Answers are unboxed, in the app's own type, with sentence-case section heads.
  - Callouts are tinted panels with a status icon and no side stripe. What Homebase knows is a group of key and value rows.
  - Next steps are one group of rows, four at a time with a More row. Emergency answers put the Call button first.
  - The composer is a bordered field with a 44px round send button inside it.

## Motion and touch

Following Apple's *Designing Fluid Interfaces* (`ui/physics.ts`):
- **Swipe to done:**
  - The row tracks the finger 1:1 and rubber-bands past both edges.
  - On release it decides from the projected end point (velocity × deceleration), not the release point.
  - A long, fast swipe marks it done straight away, with Undo.
- **Sheets:**
  - Dragging down tracks 1:1; upward drag resists.
  - A flick dismisses on velocity alone.
  - Dismissing by drag, Escape or a tap outside slides the sheet back down from wherever it is, the way it came.
- **Menus and the Ask Homie panel** grow from their trigger (`transform-origin` on the button side), not from their centre.
- **Preferences:**
  - Reduced motion swaps slides and scales for fades.
  - High contrast strengthens lines and secondary text.
- **Tracking follows size:** large titles at -0.02em, body (17px) at -0.01em, text under 16px at 0.
- **Spacing sits on a 4px scale** (4, 8, 12, 16, 20, 24, 32, 40, 48). The only off-scale values are the iOS switch (51 by 31) and 2px nudges inside small controls. Row padding is 16px.

## States

Every list has four states:
- **Empty:** EmptyState with one next step.
- **Loading:** Skeleton.
- **Error:** a plain sentence plus recovery. Storage failure shows a full-screen message with Reload.
- **Confirm:** an alert before anything that can't be undone.

## Accessibility

- 4.5:1 text contrast in both themes.
- 13px minimum text, except tab labels.
- 44px minimum hit areas for buttons, rows, the check, hide buttons and links, even where the drawn shape is smaller.
- Radio groups (the "last done" choices) work like native ones: arrows move and select, wrapping at the ends, and Tab enters on the selected choice or the first.
- A visible 2px blue focus outline.
- A skip link to main content.
- Reduced motion turns off sheet slides, scales and press-scales, and keeps short fades.

## Do's and Don'ts

**Do:**
- Build screens from Page → Section → Group → Row.
- Keep red for overdue, destructive and emergency. The one filled button is ink, including the round + on phones.
- Show countdowns in the largest whole unit.
- Give every new list an empty, loading and error state.

**Don't:**
- Add dashboards of metric tiles, tallies of what a list already shows, progress rings, ticking seconds or "coming soon" panels.
- Add a second typeface, uppercase labels, coloured side stripes, gradients or saturated colour.
- Add decorative icon tiles beside rows or extra badges. The only badges are the overdue count on Tasks and the ending-soon count on Records.
- Use bounce or overshoot easing, or give in-page rows more than the group shadow.
