# Homebase

Your intelligent homeowner assistant. One local-first app for what needs doing, what you own, where the paperwork is, and help when something breaks.

Homebase replaces two earlier apps and keeps everything they did:

- **Replacely** became the **Maintenance Planner**, which lives in Tasks: countdowns, the day strip, presets, Schedule, Costs and completion history.
- **KeyFinder** became **Keys and locks** inside Property: identify a key from a photo, match it against saved keys, train it with more photos, and see the replacement blank and where to get it cut.

## Areas

| Area | What's there |
|---|---|
| Home | Needs attention (overdue, urgent, ending warranties, aging systems), Due this month, the starter Home Health Check, quick actions, your home's records, backup reminder, recent activity |
| Property | Home details, rooms, systems (with typical lifespans), Home Inventory, Keys and locks, Identify a key |
| Tasks | Maintenance Planner, Schedule and Costs; maintenance, repairs and projects |
| Assistant | Offline guided help: emergency limits, safe homeowner steps vs professional-only work, follow-up questions, facts from your home, and actions (repair task, note, warranty, contractor, shopping list, damage report, follow-up, resolve to Service History) |
| Records | Warranty Vault, receipts, manuals and other documents with attached files, Service History |
| Settings | Household members, property, appearance, notifications, integrations, data and privacy, backup and restore, privacy policy, terms of use and licences |

## Data

- Everything is stored on the device in IndexedDB (`homebase`). There's no account and no server unless you turn on optional sign-in and sync (below).
- **Settings → Data and privacy → Save a backup** saves one JSON file, including attached files.
- **Restore from a backup** (in Settings, or on the welcome screen when moving to a new device) restores a Homebase backup.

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

`npm run build` type-checks, then builds to `dist/`. The key engine in `public/engine/` (OpenCV + Tesseract, about 21 MB) is left out of the precache. It loads on first use of Identify a key and is cached after that.

## Deploy

Every push to `main` deploys to **GitHub Pages** at https://derekblumberg31-lgtm.github.io/homebase/ (`.github/workflows/deploy.yml`). The workflow:
- runs the tests
- builds with `BASE_PATH=/homebase/`
- copies `index.html` to `404.html` so deep links work

The older Netlify site (`./deploy.sh`, homebase-derek.netlify.app) still works if you ever want it. It builds for the root path.

## Optional sign-in and sync

Off by default. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`; on GitHub, as repository Variables) and Settings gains an "Account and sync" section. With neither set, the app is exactly the local-only app and the Supabase library is never loaded. The SQL is in `supabase/sql/`, and `docs/CLOUD-SETUP.md` is the owner's step-by-step guide.

## Docs

- `PRODUCT.md`: who it's for and the product principles
- `DESIGN.md`: the design system
- `ROADMAP.md`: future features and where each one plugs in
