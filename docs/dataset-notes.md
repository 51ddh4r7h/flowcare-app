# Dataset notes

Findings from inspecting the Dryad weekly survey file, the derived-signal formulas, and the
synthetic fallback that the app replays. Reproduce the inspection with `npm run inspect:dataset`
and rebuild the seed with `npm run synthesize`.

## 1. Source and how to get the file

- Dataset: **Data from: Aim high, stay private: Differentially private synthetic data enables
  public release of behavioral health information with high utility**
  (Ghasemizade et al., Dryad, 2026). DOI `10.5061/dryad.zgmsbcct8`.
- Files: `survey_syn_5.csv`, `survey_codebook.xlsx`, `README.md`.
- **Download note (verified 20 Dec 2026):** Dryad's `/downloads/file_stream/...` endpoints now
  redirect to a Dryad login page, and the Dryad API download endpoint answers `401 Unauthorized`
  without a bearer token. The paper's data-availability statement points to the authors' public
  GitHub repository, so the same three files were fetched from
  <https://github.com/mghasemizade/lemurs_dp> (`survey_syn_5.csv` there is 1,235,748 bytes; Dryad
  lists 1.34 MB for the same file name).
- Files kept in the repo: `data/survey_syn_5.csv`, `data/survey_codebook.xlsx`,
  `data/dryad-README.md`. All of it is **synthetic / differential-privacy synthetic data**. No real
  personal data is in this repo.

## 2. What the file actually contains

Output of `scripts/inspect-dataset.ts`:

| Question | Finding |
|---|---|
| Rows | **3,852** weekly survey responses |
| Columns | **90** (the README says the original had 108; qualitative text columns were dropped) |
| Jagged rows | 0 |
| Participant identifier | **None.** The README names `record_id`, but no column matches `record_id` / `participant` / `subject` / `pid` / `id`. |
| Week column | `week` (last column, index 90): study week, values **1–8** plus 11 empty cells (0.3%). Distribution: 1→598, 2→573, 3→519, 4→506, 5→496, 6→491, 7→386, 8→272, empty→11. |
| Weeks per participant | **Not computable** — without an identifier, rows cannot be linked across weeks. The file is a set of i.i.d. synthetic responses, not trajectories. |
| Duplicate rows | 34 exact duplicates across all 90 columns (consistent with independent sampling). |
| Columns with nulls | 71 of 90. Only 19 columns have no missing values. Two columns are more than 50% null. |
| Highest null rates | `F1_Stress_stressacademic` 66.6% (2,564), `F1_Stress_stresspaper` 65.8% (2,536), `F1_Stress_describeevent` 45.0% (1,734), `F1_Social_howmmanyinperson` 12.2% (471), `F1_Social_videocall` 12.2% (471), `F1_Social_phone` 12.1% (468), `F1_GAD_annoyed` 11.6% (445), `F1_PSS_stressontop` 11.3% (437), `F1_Stress_stressevent` 11.2% (430). |
| Columns without nulls | 19 `F1_App_*` / `F1_Caffeine_*`-style columns, for example `F1_App_breathwork`, `F1_App_meditation`, `F1_App_numtakeoff` has 1.4% null. |

### Key columns

| Column | Nulls | Values |
|---|---|---|
| `F1_Sleep_sleepquality` | 9.3% | 1 very good (276), 2 fairly good (2,032), 3 fairly bad (1,000), 4 very bad (186) |
| `F1_Sleep_sleepamount` | 10.2% | 1 too little (1,586), 2 adequate (1,425), 3 ideal (359), 4 too much (88) |
| `F1_Sleep_sleephours` | 10.3% | 4.6 (215), 5.8 (653), 7.0 (1,527), 8.2 (802), 9.4 (199), 10.6 (44), 11.8 (17) — synthetic, rounded to 1.2 h steps |
| `F1_Stress_stressevent` | 11.2% | 0 (1,299), 1 (2,123) |
| `F1_Stress_stressacademic` | 66.6% | 0 (311), 1 (977) — academic test this week |
| `F1_Stress_stresspaper` | 65.8% | 0 (365), 1 (951) — paper / project due |
| `F1_Stress_describeevent` | 45.0% | codes 1–7 |

`F1_Stress_*` columns in the file: `F1_Stress_stressevent`, `F1_Stress_describeevent`,
`F1_Stress_stressacademic`, `F1_Stress_stresspaper`. (The spec's example
`F1_Stress_stressacademic` exists; there are no other stress-type flags in this release.)

## 3. Verdict: fallback synthetic generator

The Dryad file **cannot** drive per-participant replay: there is no participant identifier and no
row has a longitudinal link. Per section 6 of the spec the fallback applies:

- The Dryad file is still used, honestly, as:
  1. the **population prior** for the drift detector (sleep and load mean / SD), and
  2. the reference dataset shown in the Lab ("3,852 weekly responses, study weeks 1–8, synthetic,
     ε = 5, no participant column").
- Replay participants come from `scripts/synthesize.ts` (`src/lib/synth.ts`), with the fixed seed
  `20261010`, **10 synthetic students × 10 weeks** (`p01`–`p10`), every row marked
  `source = 'synthetic'`.
- No row from the Dryad file is ever presented as a real student.

## 4. Derived signal formulas (`src/lib/signals.ts`)

These are applied to every survey-shaped row, both Dryad rows (for the prior) and synthetic rows.

**Sleep** — `0..1`, 1 is best:

```
qualityScore = 1 - (sleepquality - 1) / 3            # 1 very good -> 1 … 4 very bad -> 0
hoursScore   = clamp((sleephours - 4.5) / 5.5, 0, 1) # 4.5 h -> 0, 10 h -> 1
sleep        = 0.6 * qualityScore + 0.4 * hoursScore - (0.08 if sleepamount == 1 else 0)
sleep        = clamp(sleep, 0, 1)
```

If one component is missing the other carries the full weight; if both are missing, sleep is
null. The 0.08 nudge for "too little" (`sleepamount == 1`) is deliberately small so it shades the
score without dominating it.

**Load** — `0..1`, 1 is heaviest:

```
rawLoad = 1 * stressacademic + 1 * stresspaper + 0.5 * stressevent   (missing flags count as 0)
load    = rawLoad / 2.5
```

`rawLoad` ranges 0–2.5 across the dataset, so dividing by the dataset maximum 2.5 (the
"normalised across the dataset" step) puts load on 0–1. Load is null when all three flags are
missing. Check-in heaviness (section 8.2) is on the same 0–1 heaviness scale and shares the
load baseline.

**Exam week** — `exam_week = (F1_Stress_stressacademic == 1)`.

### Population prior measured from the Dryad file

| Signal | n | Mean | SD |
|---|---|---|---|
| sleep | 3,515 | **0.4906** | **0.2006** |
| load | 3,428 | **0.3488** | **0.3786** |

`n` is smaller than 3,852 because rows with missing source columns are skipped. These four
numbers are written into `src/generated/seed.json` (`populationPrior`) by `npm run synthesize` and
are the prior used for demo profiles.

## 5. Synthetic fallback participants (`src/lib/synth.ts`)

Each synthetic week is generated in the **same shape** as the survey row
(`F1_Sleep_sleepquality`, `F1_Sleep_sleepamount`, `F1_Sleep_sleephours`, `F1_Stress_stressevent`,
`F1_Stress_stressacademic`, `F1_Stress_stresspaper`, `week`) and then run through the same
`deriveSleep` / `deriveLoad` / `deriveExam` functions, so `participant_weeks.sleep` and `.load`
are true derived signals. Noise comes from a deterministic mulberry32 PRNG seeded from
`SYNTHETIC_SEED + per-participant seed`; re-running produces byte-identical output.

| Archetype | Participants | Shape (weeks 1–10) |
|---|---|---|
| `steady` | p01, p02, p03, p04 | Small noise (±0.03–0.04 sleep) around a stable baseline, one exam week with a mild dip (≈ 0.12 sleep, +0.2 load), back to usual the next week. Exam weeks: p01 w6, p02 w7, p03 w5, p04 w8. |
| `exam_spike` | p05, p06, p07 | Two consecutive exam weeks (p05/p07 w6–7, p06 w5–6): sleep drops ≈ 0.22–0.26, load rises to 0.8, recovery by the week after. No other drift. |
| `slow_decline` | p08, p09, p10 | Steady through week 3. From week 4 sleep slides (≈ −0.04 at w4 → −0.15 at w5 → −0.21 at w6 → −0.25 at w7 → ≈ −0.30 by w10) and load steps up (0.2 → 0.4 → 0.6 → 0.8). Week 6 is an exam week. |

What the detector does with them under demo values and the population prior (see
`src/lib/drift.test.ts`):

- `steady`: every week stays `steady`, except the single exam week which can reach `drifting`
  briefly. Never `sustained`.
- `exam_spike`: weeks 6–7 reach `drifting` (drift ≈ 0.76–0.82), the run stays at 0 because both
  are exam weeks, week 8 is `steady` again. Never `sustained`.
- `slow_decline`: w4 ≈ 0.21 `steady` (inks just start to slip), w5 `drifting` (run 1), w6 is an
  exam week and pauses the run, **w7 `sustained`** (run 2), w8–w10 stay `sustained` as drift
  climbs to ≈ 0.85.

## 6. Drift detector formulas (`src/lib/drift.ts`)

All thresholds are DEMO VALUES in `src/lib/config.ts` and are editable live in the Lab.

1. **Own baseline**: mean and population SD of each signal over the first `baselineWeeks = 3`
   weeks of the series. SD has a floor (`sdFloorSleep = 0.06`, `sdFloorLoad = 0.06`,
   `sdFloorCheckin = 0.08`) so a very flat start cannot turn noise into drift.
2. **Shrinkage with a prior** (population prior, baseline survey or imported history):
   `w = n / (n + priorStrength)` with `n` = own weeks seen so far and `priorStrength = 3`;
   `baselineMean = w * ownMean + (1 - w) * priorMean`;
   `baselineSd = max(floor, w * ownSd + (1 - w) * priorSd)`. No prior → `w = 1`.
3. **Harmful z per signal** (helpful direction contributes 0; z capped at 6):
   `sleepZ = (mean - sleep) / sd`, `loadZ = (load - mean) / sd`,
   `checkinZ = (heaviness - mean) / sd`.
4. **Drift**: `drift = 1 - exp(-mean(available harmful z) / 1.5)` → 0..1. The smooth cap was
   chosen so strong weeks approach 1 without ever exceeding it, and so that a mean harmful z of
   ≈ 0.65 gives the 0.35 cutoff, ≈ 1.57 gives 0.65.
5. **States**: `steady` if `drift < 0.35`; `drifting` if `drift >= 0.35`; `sustained` once the
   counted run reaches `sustainedWeeks = 2` weeks at or above 0.35.
6. **Exam guard**: a drifting week flagged `exam_week` pauses the run (it does not add to it and
   does not reset it). The run needs 2 non-exam drifting weeks. So drift → exam drift → drift
   becomes `sustained` on the third week ("after the extra week"), and two exam weeks followed
   by one drifting week is still only `drifting`.
7. **Prompt mute**: "Not now" silences the prompt for 7 days unless drift has worsened by at
   least `worsenDelta = 0.1` since the dismissal (handled where the prompt is shown).

## 7. Assumptions checked (spec section 18)

| Assumption | Result (20 Dec 2026) |
|---|---|
| Dryad file has enough weeks per participant | **No.** No participant identifier; 10-week replays use the synthetic fallback. |
| Tele-MANAS **14416** is correct and current | **Yes.** MoHFW / PIB releases (Feb 2026, Mar 2026, Oct 2026) list 14416 and 1800-891-4416, free, 24×7. |
| Emergency number **112** | **Yes.** India's Emergency Response Support System; listed as 112 by the National Task Force on student mental health (education.gov.in) and state police advisories. |
| Bricolage Grotesque and Literata variable on Fontsource | **Yes.** `@fontsource-variable/bricolage-grotesque` 5.3.2 ships `wght` 200–800 + `wdth` 75–100; `@fontsource-variable/literata` 5.3.1 ships `wght` 200–900. Only the latin subset files are bundled. |
| Dryad direct download works without an account | **No.** Login wall; files taken from the authors' GitHub mirror of the same synthetic release. |
