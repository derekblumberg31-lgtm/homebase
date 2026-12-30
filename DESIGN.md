---
name: Homebase
description: A calm paper-white app that wears the color of your front door, with one drawn house on Home and stamped mono figures.
colors:
  door-blue: "#1f5fbf"
  door-green: "#1c6b4f"
  door-plum: "#7a3468"
  door-yellow: "#f0b429"
  door-black: "#1b2330"
  red: "#b3361f"
  red-dark: "#ff8f7d"
  done-green: "#16794a"
  due-amber: "#7d520c"
  ink: "#16202e"
  ink-secondary: "#4c596b"
  ink-tertiary: "#5d6a7d"
  ground: "#f6f9fb"
  surface: "#ffffff"
  sidebar: "#eaf1f6"
  fill: "#e6edf3"
  fill-strong: "#d6e0e9"
  sky: "#cfe4f5"
  lit-window: "#ffcf5c"
  dark-ground: "#0f1727"
  dark-surface: "#162035"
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
    backgroundColor: "{colors.door-blue}"
    textColor: "#ffffff"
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
    backgroundColor: "rgba(31, 95, 191, 0.1)"
    textColor: "{colors.door-blue}"
  segmented:
    backgroundColor: "{colors.fill}"
    rounded: "{rounded.sm}"
    height: "48px"
  tab-item-active:
    textColor: "{colors.door-blue}"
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

**Creative North Star: "Your Front Door"**

People choose the color of their front door, and the app wears it. Home opens on a small drawing of a house with that door, under a sky that follows the clock and the season. A dark window is a job that's overdue or due this week, so finishing one turns its light on.

- **Character:** warm, steady, a little proud of the place.
- **The house is the one picture.** It is on Home and the welcome screen, and nowhere else. Every other screen is calm: open lists on a cool paper white, or a night blue in the dark theme.
- **One accent,** the door's color: buttons, links, the selection, focus and the person's own chat bubbles.
- **One moment per screen.** On Home the most urgent job is a card at the end of the front path, with its countdown at 56px in the mono face.
- **Signature:** figures are stamped. Countdowns, counts, key codes and dates-as-data are set in IBM Plex Mono.

Two signatures carry over from the apps Homebase replaces: the largest-unit countdown ("3 months", "Today", "4 days over") with its day strip, and the rimmed code tag that names a key's blank.

The tokens in `src/styles/app.css` are the source of truth for every value here.

## Colors

Defined in `src/styles/app.css` (`:root`, `[data-door]`, `[data-theme='dark']` and `.scene`). `src/app/theme.test.ts` fails if any pair of text and ground below drops under 4.5:1.

- **Light:** ground #f6f9fb, surface #ffffff, sidebar #eaf1f6, ink #16202e.
- **Dark:** ground #0f1727, surface #162035, sidebar #0b1120, ink #e9eef6.
- **The five doors.** Each has four values: its paint (`--door-paint`), what is readable on it (`--door-text`), the ink for links on a light page (`--door-ink`), and its shade on a dark page (`--door-night`).

| Door | Paint and text on it | Ink | Night |
|---|---|---|---|
| Blue (default) | #1f5fbf, white | the paint | #8fb8ff |
| Green | #1c6b4f, white | the paint | #74d1a9 |
| Plum | #7a3468, white | the paint | #e6a1d4 |
| Yellow | #f0b429, #2b2000 | #7a5600 | #f7c65a |
| Black | #1b2330, white | the paint | #e9eef6 |

- **`--accent`** is for text, thin lines and focus. **`--button-bg` and `--button-text`** are for anything filled: buttons, the round +, a ticked circle. Use the pair, never the accent, behind text.
- **Red** (`--red`, alias `--overdue`): #b3361f in light, #ff8f7d in dark. Only overdue, destructive and emergency.
- **Green** (`--green`): #16794a in light, #55cc95 in dark. Only done.
- **Amber** (`--amber`): #7d520c in light, #e0b872 in dark. Due soon or "check this".
- **Hairlines** (`--line`) are the text color at 10 percent. Control borders (`--control-line`) are 3:1 or better.

The rules:

- **No red door.** Red means overdue, so a door can't be red.
- **The door isn't a status.** The accent never says that something is good, late or done. Words and the three status colors do.
- **The Status Hue Rule.** Green means done, amber means due soon, red means overdue. None is used for category color, and overdue never relies on color alone: the word "over" says it too.
- **Open by default.** A block is a surface only if you type into it, it floats, or it is the top job on Home.
- **The sky is the only gradient.** No glows and no colored shadows.

### The house

`features/home/HouseDrawing.tsx`, drawn inside a `.scene`, which holds the palette.

- **Sky:** dawn, day, dusk or night from the device's clock (`skyAt`). At night the scene is dark in the light theme too, and its words and buttons change over with it.
- **Season:** the tree, the grass, and snow on the roof in winter.
- **Windows:** five, dark in a fixed order, one for each job the status line counts. The drawing is hidden from screen readers because the line beside it says the same.
- **Motion:** only a window's fill, 600ms, when its job is done. Nothing loops.
- On phones the scene fills the top of the page, and the browser's bar takes the sky's color. From 768px it is a rounded panel. With very large text the house moves under the words.

## Typography

IBM Plex Sans for the interface and IBM Plex Mono for figures, both bundled with the app (`@fontsource`) so they work offline and nothing is fetched from a font service. Sizes are rem. Weights are 400, 500 and 600.

| Role | Spec | Used for |
|---|---|---|
| Display | Mono 500, 3.5rem, tabular | Home service-tag countdown |
| Large | 500, 2.125rem, -0.015em | Page titles, onboarding titles |
| Home title | 500, 1.75rem | The home's name, in the scene |
| Title | 600, 1.375rem | Empty-state titles, detail page titles |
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
  - A bottom tab bar shows five areas (Home, Property, Tasks, Homie, Records). The tab bar is solid (no blur). The active tab's icon and label take the door's color, with a 4px dot under the label.
  - Count badges: overdue tasks on Tasks, warranties ending soon on Records.
  - The main areas show two header buttons: Search, and Settings (the sidebar has Settings from 768px). A round + in the door's color sits in the thumb zone above the tab bar on Home, Property, Tasks and Records only. On the pages inside them it covered values and Save buttons.
- **Header:** the back link and the actions share a 44px row above the title, which gets the full width. From 768px the actions sit beside the title.
- **Tablet (768–1099px):** an 88px icon rail with small labels, a round fill + button, and Settings below a rule. Badges become dots. Every page title starts at the same left edge.
- **Desktop (1100px and up):**
  - A 232px sidebar: brand (the name only), an Add row, the five areas, and Settings set apart at the bottom.
  - The rail and sidebar are one step darker than the page, with a 0.5px right border. The active item has a fill, and its icon takes the door's color.
  - Pages are max 720px, or 1040px for `Page wide`. From 1100px Home becomes two columns: the jobs on the left, the More list at 320px on the right.
- **Home** is for a few seconds in front of the thing that needs doing:
  - the house, with the home's name and one status line saying whether anything is overdue
  - the next three jobs: the first is a card over the edge of the grass, with its countdown at 56px and the check on the trailing edge; swipe to mark done
  - alert rows under a "Needs a look" label: a warranty ending, a system to check, a backup that is due, and the install row. Each is one row with an icon, a title of up to two lines, a detail line and a chevron, with its own 44px hide button at the right. Hiding one offers Undo and leaves the item in its own list. Two rows show at first; "Show 3 more" opens the rest in place.
  - on a new home with no jobs, the starter block (below) in place of the list
  - a "More" list: Coming up, This season, Home Health Check and Activity, each on its own page one tap away
  - Each of those pages is its title, one sentence and its list. It never repeats its own title as a heading, or what another screen already shows.
- **Launcher lane:** from 768px the main column keeps a 72px lane on the right for the Ask Homie launcher, so it never covers content. The launcher sits 72px above the bottom edge.
- **Starter block** (`features/home/StarterJobs.tsx`): the first thing on an empty Home.
  - A heading, one sentence saying nothing is saved until the jobs are added, and five tick rows at least 56px tall.
  - Ticking a row opens its "last done" choices under it: radios you move through with the arrow keys, with "Not sure" chosen by default. The tick fills with the door's color.
  - One Add button, and quiet links to add your own or leave it. Nothing is saved before Add.
- **Sheets:**
  - Bottom-anchored on phones, with drag to dismiss.
  - Centred panels from 768px.
- **Grids:** every grid declares `minmax(0, 1fr)` columns, so a long row can never widen the page.

## Elevation and depth

| Surface | Shadow |
|---|---|
| Lists, groups and modules | none: lists are open. Form groups carry a 0.5px ring (`--field-ring`, none in dark) |
| The top job on Home, menus, toasts, launcher | `--shadow-float`: `0 1px 2px` and `0 8px 24px` (in dark, `0 12px 32px` and a 0.5px light hairline) |
| Sheets | `--shadow-sheet`: `0 -8px 40px` |
| Alerts | `--shadow-alert`: `0 24px 64px` |

Only the top job on Home, menus, toasts, sheets, alerts, the launcher and the assistant panel carry a shadow.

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
- **DoorPicker** (`features/settings/DoorPicker.tsx`): five small doors to choose from, native radios with names under them. In Settings under Appearance, and last in the setup form, where the button below takes the color at once.
- **Settings** (`features/settings`): Household, Appearance, Reminders, Your data and privacy, App, Advanced. How data is kept is one row that opens a sheet, not a paragraph on the page.
- **Costs** (Tasks): rows with amounts, no charts. Tasks has no search box of its own; Search in the header covers everything.
- **Printed pages** (`features/report`, `features/sitter`, `features/safety`): the Home report, Insurance inventory, House-sitter sheet and Shutoffs print as plain black tables on white, with headings that repeat on each page and no buttons, arrows or tab bar.
- **Menu** (`ui/menu.tsx`): a popover for quick add and row actions.
  - Arrow keys, Home and End move between items; Escape closes and returns focus.
  - It opens upwards when there's no room below.
- **QuickAdd** (`app/QuickAdd.tsx`): a one-off or repeating task, something already done, a warranty or document, a receipt, a household note, or a key to scan. Each opens the area's own form or screen by link.
- **AssistantLauncher** (`app/AssistantLauncher.tsx`):
  - A 50px docked button with an "Ask Homie" tooltip.
  - A dot and two slow pulses only when there's a new suggestion; it never loops.
  - It opens a 400px panel with the shared `AssistantChat`.
- **Chat** (`features/assistant`), a native tool rather than a chat clone:
  - An empty chat is a left-aligned question over a group of common problems, for the home and the car, each a row with a chevron.
  - Your messages sit in a bubble in the door's color (a soft tint of it in the dark theme). Answers are unboxed, in the app's own type, with sentence-case section heads.
  - AI replies stream in as plain text and lists, with a line saying they can be wrong. Emergencies never wait for the AI: they get the built-in guide at once.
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
- A visible 2px focus outline in the door's color.
- A skip link to main content.
- Reduced motion turns off sheet slides, scales and press-scales, and keeps short fades.

## Do's and Don'ts

**Do:**
- Build screens from Page → Section → Group → Row.
- Keep red for overdue, destructive and emergency. The one filled button takes the door's color, including the round + on phones.
- Show countdowns in the largest whole unit.
- Give every new list an empty, loading and error state.

**Don't:**
- Add dashboards of metric tiles, tallies of what a list already shows, progress rings, ticking seconds or "coming soon" panels.
- Add a second typeface, uppercase labels, colored side stripes, or gradients other than the sky.
- Put the house, or another picture, on more screens. It means something because it is only on Home and the welcome screen.
- Add decorative icon tiles beside rows or extra badges. The only badges are the overdue count on Tasks and the ending-soon count on Records.
- Use bounce or overshoot easing, or give in-page rows more than the group shadow.
