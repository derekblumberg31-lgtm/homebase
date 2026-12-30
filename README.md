# Domora

Your intelligent homeowner assistant. One local-first app for what needs doing, what you own, where the paperwork is, and help when something breaks.

Domora replaces two earlier apps and keeps everything they did:

- **Replacely** became the **Maintenance Planner**, which lives in Tasks: a countdown ring for every job, presets, Calendar, Costs and completion history.
- **KeyFinder** became **Keys and locks** inside Property: scan a key to find out which one it is, add photos so it's recognised more easily, and see which blank to ask for and where to get a copy cut.

## Areas

| Area | What's there |
|---|---|
| Tasks (the opening screen) | Every maintenance job, repair and project with a ring for the time it has left, soonest first or in the order you choose; how many are overdue, due soon and on track; Calendar and Costs |
| Property | Home details, rooms, systems (with typical lifespans), Home Inventory, Cars (mileage, upkeep and what people forget), Keys and locks with Scan a key, a replacement planner, a house-sitter sheet, a belongings list for insurance, and pages for Coming up, This season, the Home Health Check and Activity |
| Homie (the assistant) | Offline guided help for the home and the car, plus optional AI answers for signed-in people who turn them on ([docs/AI-SERVER.md](docs/AI-SERVER.md)): emergency limits, safe homeowner steps vs professional-only work, follow-up questions, facts from your home, and actions (repair task, note, warranty, contractor, shopping list, damage report, follow-up, resolve to Service History) |
| Records | Warranties by what ends next, with a claim message written from what's saved; receipts, manuals and other documents with attached files; Service History |
| Search | One box that finds any job, record, item, car, system, key or room |
| Settings | What needs a look (adding the app to your Home Screen, a backup that's due), household members, appearance and front door color, reminders and calendars, optional sign-in and sync, backup and restore, privacy policy, terms of use and licenses |

## Data

- Everything is stored on the device in IndexedDB (`homebase`). There's no account and no server unless you turn on optional sign-in and sync (below).
- **Settings → Your data and privacy → Save a backup** saves one JSON file, including attached files.
- **Restore from a backup** (in Settings, or on the welcome screen when moving to a new device) restores a Domora backup.
- The app was called Homebase until December 30, 2026. The old name lives on in labels nobody sees: the database name, the `homebase:` settings keys, the marker inside backup files, calendar entry ids and Google event tags. **Never rename those.** Saved homes, backups and calendars are found by them.

## Development

```bash
npm install
```

```bash
npm run dev
```

The dev server runs on http://localhost:5190.

```bash
npm test
```

```bash
npm run build
```

`npm run build` type-checks, then builds to `dist/`. The key engine in `public/engine/` (OpenCV + Tesseract, about 21 MB) is left out of the precache. It loads on first use of Scan a key and is cached after that. The scanner's own scripts are checked for a newer version when online, so a fix reaches people who already used it.

## Deploy

Every push to `main` deploys to **GitHub Pages** at https://derekblumberg31-lgtm.github.io/domora/ (`.github/workflows/deploy.yml`). The workflow:
- runs the tests
- builds with `BASE_PATH=/domora/`
- copies `index.html` to `404.html` so deep links work

The old address, https://derekblumberg31-lgtm.github.io/homebase/, is the separate `homebase` repository: the same code, built with the variable `VITE_MOVED_TO=/domora/`. It sends browsers here (they keep one storage for both addresses, so homes and sign-ins come along). Apps already on an iPhone, iPad or Mac Dock keep their own storage, so they carry on there and Settings shows how to move. Leave that repository in place.

The older Netlify site (`./deploy.sh`, homebase-derek.netlify.app) still works if you ever want it. It builds for the root path.

## Optional sign-in and sync

Off by default. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`; on GitHub, as repository Variables) and Settings gains an "Account and sync" section. With neither set, the app is exactly the local-only app and the Supabase library is never loaded. The SQL is in `supabase/sql/`, and `docs/CLOUD-SETUP.md` is the owner's step-by-step guide.

## Docs

- `PRODUCT.md`: who it's for and the product principles
- `DESIGN.md`: the design system
- `ROADMAP.md`: future features and where each one plugs in
