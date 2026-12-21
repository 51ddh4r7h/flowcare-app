# FlowCare (POC)

A quiet, mobile-first weekly companion for students. FlowCare notices when sleep and load drift from your
usual week, explains why in plain words, and makes it easier to reach a real person — a friend or a
counsellor — without turning support into a chat app.

This is a proof of concept. **All student data is synthetic, and every threshold shown is a demo value, not a
clinical limit.** FlowCare does not diagnose anything.

**Live demo:** <https://flowcare-app-phi.vercel.app> — deployed on Vercel, with profiles and check-ins stored
in Neon Postgres.

## Stack

| Layer | Choice |
|---|---|
| App | TanStack Start 1.x + Vite 8 + Nitro (Vercel Build Output API) |
| Routing / data | TanStack Router (file routes, view transitions), TanStack Query, TanStack Form |
| Validation | Zod on every server function and API input |
| Database | Postgres via Drizzle ORM + drizzle-kit migrations (`pg`) |
| Charts | Hand-built SVG drift chart + Recharts for the Lab bandit simulation |
| Fonts | Bricolage Grotesque (display) and Literata (body), self-hosted from Fontsource |
| Tests | Vitest (`src/lib/drift.test.ts`) |

## Quick start

Requires Node 22+ (developed on Node 26) and npm.

```bash
npm install
npm run dev          # http://localhost:3000
```

That is enough to run the whole app. If `.env.local` contains `DATABASE_URL`, FlowCare stores profiles,
check-ins, consents and history in Postgres; without it, it runs on an in-process store mirrored into
chunked cookies so a serverless demo still keeps state across cold starts.

Then follow the **demo walkthrough** below.

## Environment

Required server variable:

```bash
# .env.local  (git-ignored; see .env.example)
DATABASE_URL=postgresql://user:password@host/database?sslmode=require
```

`npm run dev`, `drizzle.config.ts` and `scripts/seed.ts` all load `.env.local` / `.env` automatically via
Node's built-in `loadEnvFile`. Real environment variables always take precedence (hosting providers
inject them directly).

Optional build-time client variable:

```bash
# A video URL / file for the Orb ambient layer (for example a rendered TouchDesigner loop).
# VITE_* values are embedded in the client bundle, so rebuild/redeploy after changing it.
# Leave unset to keep the Orb working with no video and no network.
VITE_AMBIENT_SRC=
```

## Database

Any hosted Postgres works; this project was set up with **Neon** (free plan).

1. Create a project at [neon.tech](https://neon.tech) and copy the **connection string** (branch
   `production`, database `flowcare`, pooled endpoint, `sslmode=require`).
2. Put it in `.env.local` as `DATABASE_URL` (or add the same variable in Vercel → Project → Settings →
   Environment Variables).
3. Apply the migration and seed the synthetic participants:

```bash
npm run db:migrate     # drizzle-kit migrate — creates the 11 tables in drizzle/0000_init.sql
npm run db:seed        # loads 10 synthetic participants + 100 weeks from src/generated/seed.json
```

Only `participants` and `participant_weeks` are seeded. Profiles, check-ins, imports, nudges, consents,
drift events and replay sessions start empty and are written by the app.

### Tables (`src/lib/db/schema.ts`)

| Table | Purpose |
|---|---|
| `profiles` | One row per FlowCare profile: first name, mode (`own` / `demo`), onboarding state, baseline survey, prep note, prompt dismissal |
| `participants` | Seeded synthetic participants `p01`–`p10` (external id, source, archetype) |
| `participant_weeks` | Seeded weekly sleep / load values per participant (`sleep`, `load`, `exam_week`, raw signal inputs) |
| `checkins` | Weekly 6-question check-ins (answers JSON, heaviness, exam week) |
| `baseline_prior` | The prior used for the first weeks: means/SDs and where it came from (`survey` / `history` / `dataset`) |
| `imported_history` | Bring-your-own-history: short form, free-text notes, CSV logs, with an optional soft delete |
| `drift_events` | Reserved for drift history; the detector is computed live from check-ins today |
| `nudges` | Weekly nudge shown with the check-in card, and its response (`done` / `not_today`) |
| `buddies` | The one person the student chooses to reach (name + contact label) |
| `consents` | What the student agreed to share with a counsellor, when, and when it was revoked |
| `replay_sessions` | The shared Lab replay cursor (`participant_id`, `week_index`, `playing`, `speed`) |

All tables use snake_case columns with an `id` and `created_at`. Schema changes: edit
`src/lib/db/schema.ts`, then `npm run db:generate` and `npm run db:migrate`.

## Demo walkthrough (about 5 minutes)

1. Open `/`. You land on onboarding step 1. Enter a first name, choose **Load a demo student** (`p08` is
   preselected, the "slow decline" arc), and continue.
2. Skip or add history on step 3 (free), then add a buddy's name on step 4 and finish.
3. **Today** shows the Orb, the week number, drift state and two signal cards (Sleep, Load) against the
   student's usual range. Try the **Need someone now** button in the header — it opens the urgent sheet
   with Tele-MANAS **14416** and emergency **112**.
4. Go to **Weeks** for the drift chart across all 10 weeks. Tap any week to open its sheet (deep-links to
   `/weeks/$week`; Escape or back closes it).
5. Do a check-in at `/checkin`: six tap questions, about 40 seconds. The draft survives reloads; saving
   updates Today and the Week.
6. **Support**: read the buddy guide, write a **prep card** at `/support/prep-card` (print or save as PDF),
   then use **Share with counsellor** at `/support/consent` — pick what to share and confirm. The record
   lands in `/you/ledger`, where you can revoke it at any time.
7. **You**: change your name or buddy, switch theme (system / light / night), open **My history** to add a
   short form, notes or a CSV log (with an example), and delete everything.
8. **Lab** (`/lab`, or the dock on screens ≥1024px): replay any synthetic participant week by week (play,
   step, speed, jump to week), move the demo detector cut-offs, watch `/api/mood/live` change, and run the
   simulated bandit comparison. All Lab numbers are synthetic and labelled as such.
9. **TouchDesigner** (Windows machine): TouchDesigner polls `/api/mood/live` with a Web Client DAT,
   converts the flat JSON through JSON DAT → Select DAT → DAT to CHOP → CHOPs → Circle/Composite TOPs,
   and mirrors the replay cursor in its own orb. See [`touchdesigner/README.md`](touchdesigner/README.md)
   and run OpenCode's `/touchdesigner-orb` command (the agent follows
   [`touchdesigner/OPENCODE-AGENT.md`](touchdesigner/OPENCODE-AGENT.md) using `touchdesigner` MCP and
   Windows-MCP computer use).

To try the **own data** path instead, pick **Start with my own weeks** on onboarding step 1: you fill in a
baseline survey, can import past history, and your own check-ins build the baseline from there.

## Routes

| Route | What it is |
|---|---|
| `/` | Today: drift state, signal ranges, check-in card, weekly nudge |
| `/weeks` | Drift chart + week list |
| `/weeks/$week` | Week sheet over the weeks list (deep-linkable) |
| `/checkin` | Six-question weekly check-in (resumable draft) → saved summary |
| `/support` | Support hub: urgent sheet, buddy guide, prep card, consent |
| `/support/buddy` | Draft a low-pressure message for your buddy, copy to clipboard |
| `/support/prep-card` | Print-friendly prep card for a counsellor conversation |
| `/support/consent` | Choose what is shared, confirm, see the demo handoff |
| `/you` | Name, buddy, theme, data links, delete everything |
| `/you/ledger` | Privacy ledger of consents with revoke |
| `/you/history` | Imported history list, baseline card, add (form / notes / CSV) |
| `/onboarding/$step` | Steps 1–4 (name + mode, baseline survey, history, buddy) |
| `/lab` | Replay, detector controls, live API preview, bandit test, cohort, dataset note |
| `/api/health` | `{ "ok": 1 }` |
| `/api/mood` | Weekly synthetic payload for a participant and week |
| `/api/mood/live` | Payload at the current Lab replay cursor |

## API

Flat JSON, synthetic data only, `Cache-Control: no-store`, `Access-Control-Allow-Origin: *` (demo CORS),
`OPTIONS` returns 204.

```bash
curl "http://localhost:3000/api/mood?participant=p07&week=7"
```

```json
{ "participant": "p07", "week": 7, "sleep": 0.4, "stress": 0.8, "drift": 0.78, "state": 1, "exam_week": 1, "synthetic": 1 }
```

```bash
curl "http://localhost:3000/api/mood/live"
curl "http://localhost:3000/api/health"           # { "ok": 1 }
curl -i "http://localhost:3000/api/mood?participant=zz&week=1"   # 400 with a hint
```

`state` is `0` steady, `1` drifting, `2` sustained. `exam_week` is `1` when the week has an exam. Invalid or
missing `participant` / `week` returns 400. The live endpoint always uses the demo detector values and the
replay cursor, so it never depends on a browser session.

## TouchDesigner integration (Windows machine)

A deployed web app cannot call TouchDesigner on another machine, but TouchDesigner can call the deployed
web app. The integration is: TouchDesigner polls the public `GET /api/mood/live` endpoint over HTTPS,
follows the shared Lab replay cursor, and reacts visually. The app never calls TouchDesigner.

- **Network:** `touchdesigner/flowcare_orb.py` builds `flowcare` (auto-detecting `/project1/flowcare`
  or `/flowcare`) using native operators: Web Client DAT → JSON DAT → Select DAT → DAT to CHOP →
  Select/Lag/Math CHOPs → Circle + Composite TOPs (neel `#3140B8` and genda `#FFB000` discs multiplied
  where they overlap) → Text TOP HUD → Null TOP `out`; parallel Select CHOPs → Merge CHOP
  `merge_dashboard` → Null CHOP `null_dashboard` for the dashboard readout. An Execute DAT pulses the
  fetch every 0.4 s. No Python HTTP polling is used.
- **Agentic build via OpenCode + computer use:** `opencode.json` registers two local MCP servers:
  `touchdesigner` (`touchdesigner-mcp-server`) for direct TouchDesigner node/Python/TOP control, and
  `windows` (Windows-MCP, `uvx windows-mcp serve`) for Windows computer use — screenshots, clicks,
  drag-and-drop, keyboard, app launch, dialogs and save fallback. `touchdesigner/OPENCODE-AGENT.md` is
  the full instructable runbook for the agent, and `.opencode/commands/touchdesigner-orb.md` binds it
  to `/touchdesigner-orb`. On the Windows machine install Node 22.18+/24+/26+ and uv + Python 3.14+,
  run `touchdesigner/setup-windows.ps1`, then run `opencode` in the repo and invoke
  `/touchdesigner-orb` (or say “read `touchdesigner/OPENCODE-AGENT.md` and follow it”). The agent can
  launch TouchDesigner with `mcp_webserver_base.tox` opened as a document or drag the `.tox` in with
  Windows-MCP, builds and repairs the network through MCP, inspects `get_top_image`/screenshots,
  proves the live values react to a different participant/week, and saves
  `touchdesigner/FlowCare_Orb.toe`.
- **Manual fallback:** run `exec(open(r"C:\path\to\touchdesigner\flowcare_orb.py", encoding="utf-8").read())`
  in TouchDesigner's Textport.
- **Lab helper:** the Lab's live JSON panel has a **Copy endpoint** button for the deployed
  `/api/mood/live` URL.
- **Optional ambient layer:** `<Orb ambientSrc="..." />` accepts an optional video layer behind the SVG
  discs (skipped for reduced motion/data). Point `VITE_AMBIENT_SRC` at a rendered TouchDesigner loop or
  hosted video and rebuild; it is unset by default.

Full setup, endpoint override for local development, demo flow and troubleshooting:
[`touchdesigner/README.md`](touchdesigner/README.md).

## Drift detector

Signals are derived from a handful of weekly raw inputs (`src/lib/signals.ts`):

- **sleep** = 0.6 × (1 − (quality − 1)/3) + 0.4 × clamp((hours − 4.5)/5.5, 0, 1), with a small penalty when
  the student reports sleeping "too little".
- **load** = (academic + paper + 0.5 × event)/2.5, where the terms are the 0/1 flags for an academic test,
  a paper/project due and a stressful event.
- **check-in heaviness** combines sleep, exhaustion, distance, efficacy, people and exams from the weekly
  check-in.

The detector (`src/lib/drift.ts`) builds a baseline from the first 3 weeks (SD floors 0.06 / 0.06 / 0.08),
blends in a prior with weight `n / (n + 3)`, and computes a harmful z per signal (clamped 0–6). Mean harmful
z is turned into a drift in [0, 1) with `1 − exp(−meanZ / 1.5)`.

| Demo threshold | Value |
|---|---|
| Baseline weeks | 3 |
| Prior strength | 3 |
| Drift scale | 1.5 |
| Steady below | 0.35 |
| Sustained at / above | 0.65 |
| Sustained needs | 2 non-exam drifting weeks in a row (an exam week pauses the count) |
| Exam guard | On (exam weeks are not counted toward the sustained run) |
| Prompt mute | 7 days |
| Replay speed | 1500 ms per week |
| Cohort minimum group size | 5 |

These are demo values, adjustable in the Lab and not clinical limits. `npx vitest run` covers the detector
(baseline building, prior blending, exam pause, sustained run, thresholds, edge cases) and the pinned
Asia/Kolkata date helpers.

## Data and provenance

- Reference dataset: **Ghasemizade et al., Dryad (2026), DOI 10.5061/dryad.zgmsbcct8** — *Aim high, stay
  private: Differentially private synthetic data enables public release of behavioral health information
  with high utility* (weekly student survey, 3,852 rows × 90 columns, DP synthetic, ε = 5). Files were
  obtained from the paper's public mirror `github.com/mghasemizade/lemurs_dp` because Dryad's download
  endpoints are login-walled. Details and inspection findings: [`docs/dataset-notes.md`](docs/dataset-notes.md).
- The published file has **no participant identifier**, so its rows cannot form per-participant series. It
  is used as a population prior and as the Lab's reference panel (defaults shown in the Lab match its
  derived signal means/SDs).
- The app replays a **synthetic fallback cohort** generated by `scripts/synthesize.ts` (seed `20261010`,
  term start `2026-08-31`): 10 participants × 10 weeks — `p01`–`p04` steady, `p05`–`p07` exam spike,
  `p08`–`p10` slow decline — derived through the same signal functions and written to
  `src/generated/seed.json` and `data/synthetic-participants.json`.
- Scripts: `npm run inspect:dataset`, `npm run synthesize`.

## Design notes

- Two-ink risograph feel with CSS design tokens only (`src/styles/app.css`): light paper `#E9E8E3`, ink
  `#11143A`, neel `#3140B8`, genda `#FFB000` (fill only); night paper `#10122E`, ink `#ECEAE2`, neel
  `#7C89FF`, genda `#FFC233`. Overlap via `mix-blend-mode: multiply` (light) / `screen` (night). No red,
  no shadows or glass.
- Bricolage Grotesque (display, width axis; narrow for numerals and tabs) and Literata (body, 1.6
  line-height) are self-hosted in `public/fonts/`; two files preloaded.
- 24px gutter, 8px baseline, type scale 13/15/17/22/32/52, 48px minimum tap targets, 2px control radii,
  square full-bleed sheets, circle Orb. Press states shift the second ink 1–2px (no scale/ripple).
- `prefers-reduced-motion` and `prefers-reduced-data` respected (grain, orb spin, ambient video,
  animations). The Orb works with no video and no network; an optional `ambientSrc` video layer sits
  behind the SVG discs. Night mode
  follows the system or the choice in You. `lang="en-IN"`, INR-style dates and numbers. Dates, times, day
  keys and week starts are pinned to Asia/Kolkata so server (UTC on Vercel) and browser render identically.
- PWA: web manifest, icons (any + maskable), and a tiny service worker that caches only static assets
  (fonts, icons, hashed build files) — never HTML, API responses or server functions.

## Tests and checks

```bash
npm test            # vitest: drift detector + date helper tests (13 tests)
npm run typecheck   # tsc --noEmit
npm run build       # vite build + typecheck
```

The production build emits Nitro's `.output/server/index.mjs` (`npm start`), and `VERCEL=1 npx vite build`
emits Vercel Build Output API v3 in `.vercel/output`.

The POC was checked in a headless browser at 360/390px and 1280px in light and night themes: no console
errors, no horizontal scroll, all text pairs pass WCAG AA, all tap targets ≥48px, and the full demo flow
(including print/PDF of the prep card) completes.

## Deploy to Vercel

The repo is already wired for Vercel through Nitro (Build Output API v3). Import `51ddh4r7h/flowcare-app`
at [vercel.com/new](https://vercel.com/new), then:

1. Framework preset: **Vite** (or Other). Build command `npm run build`, output handled automatically
   (Nitro writes `.vercel/output`; leave Output Directory at its default).
2. Settings → Environment Variables → add **`DATABASE_URL`** with your Neon connection string for
   Production (and Preview if you want). Optionally add **`VITE_AMBIENT_SRC`** if you have a hosted
   TouchDesigner ambient video; leave it unset otherwise. `DATABASE_URL` is the only required variable.
3. Deploy. The database is already migrated and seeded; if you start a fresh database, run
   `npm run db:migrate && npm run db:seed` once from your machine with that `DATABASE_URL` in `.env.local`.

Without `DATABASE_URL`, the deploy still works on the cookie-mirrored fallback store — handy for a quick
preview, but profiles live in the visitor's cookies and vanish when it is full. With `DATABASE_URL`, state
is shared per profile id in Postgres.

## Project structure

```
.opencode/commands/   touchdesigner-orb.md (OpenCode /touchdesigner-orb command)
opencode.json          OpenCode project config: touchdesigner + windows (computer use) MCP servers
touchdesigner/         OPENCODE-AGENT.md (agent runbook), flowcare_orb.py (TD builder), README.md,
                       setup-windows.ps1, FlowCare_Orb.toe
data/                  Dryad reference files + synthetic-participants.json
docs/dataset-notes.md  Dataset inspection and fallback rationale
drizzle/               SQL migration 0000_init.sql + drizzle meta
public/                fonts, icons (SVG + PNG), manifest, sw.js, favicon
scripts/               inspect-dataset.ts, synthesize.ts, seed.ts
src/generated/seed.json
src/lib/               signals, drift (+ tests), csv, synth, seed-data, format, config,
                       strings, survey, nudges, prepcard, history, bandit, explain, app-model,
                       db/schema.ts, queries.ts
src/server/            db, persistence (Postgres), store (fallback + cache), fns (server functions), mood (API)
src/components/        Orb, DriftChart, WeeksPage, WeekSheet, Sheet, UrgentSheet, Nav, LabPanel,
                       BanditChart, HistoryForms, AnimatedNumber, providers
src/routes/            file routes for every screen and /api/*
src/styles/app.css     full design system
```

## Scope and safety notes

- No clinical or diagnostic claims, no chat UI, no medical history intake. FlowCare is a noticing and
  reaching-out aid.
- Helplines shown in the urgent sheet: **Tele-MANAS 14416** (alt. 1800-891-4416), free and open 24 hours
  across India; **112** for immediate danger. Verify before any real use.
- The counsellor handoff in `/support/consent` is a clearly labelled demo: it writes to the local privacy
  ledger and sends nothing over the network.
- Delete everything in **You** removes the profile and its child rows from the store.
