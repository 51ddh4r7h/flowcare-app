# FlowCare TouchDesigner integration

TouchDesigner runs on a separate Windows machine. The deployed FlowCare web app never calls it: the
browser on the laptop cannot reach TouchDesigner, but **TouchDesigner can call the deployed FlowCare
API**. TouchDesigner polls the public `GET /api/mood/live` endpoint, which follows the Lab replay cursor
stored by the app.

```
FlowCare Lab replay cursor
  -> replay_sessions (Postgres)
  -> GET https://flowcare-app-phi.vercel.app/api/mood/live   (flat JSON, no auth, CORS *)
  -> TouchDesigner on Windows
       Web Client DAT -> JSON DAT -> Select DAT -> DAT to CHOP
       -> Select CHOP -> Lag CHOP -> Math CHOPs -> Transform/Circle TOPs
       -> Select CHOPs -> Merge CHOP -> dashboard
```

The response shape is intentionally flat so TouchDesigner operators can read it without nesting:

```json
{ "participant": "p07", "week": 7, "sleep": 0.4, "stress": 0.8, "drift": 0.68, "state": 1, "exam_week": 1, "synthetic": 1 }
```

## What gets built

`flowcare_orb.py` creates `flowcare` inside the currently open TouchDesigner project. It resolves the
root automatically: `/project1/flowcare` in a normal saved project, or `/flowcare` when TouchDesigner
was launched with `mcp_webserver_base.tox` opened as a document.

| Part | Operators | Purpose |
|---|---|---|
| Fetch | Web Client DAT `fetch_live`, JSON DAT `mood_json`, Select DAT `sel_live_metrics` | Polls `/api/mood/live` as JSON, converts the flat object to a two-row table (headers + values), selects the numeric columns `week`..`synthetic` |
| Channels | DAT to CHOP `metrics_to_chop` | One CHOP channel per column: `week`, `sleep`, `stress`, `drift`, `state`, `exam_week`, `synthetic` |
| Motion | Select CHOP `sel_drift` → Lag CHOP `lag_drift` → Math CHOPs `math_offset_x` / `math_offset_y` | Smooths drift (about 0.9 s spring) and maps it to the genda disc offset `tx` / `ty` on Transform TOP `genda_move` |
| Dashboard | Select CHOPs → Merge CHOP `merge_dashboard` → Null CHOP `null_dashboard` | One CHOP holding all seven values for inspection and for the HUD |
| Visuals | Constant TOP `bg`, Circle TOP `disc_neel` (`#3140B8`), Circle TOP `disc_genda` (`#FFB000`), Transform TOP `genda_move`, Composite TOPs `lens_mask` / `comp_base` / `comp_genda` / `comp_lens` / `comp_final`, Text TOP `hud`, Null TOP `out` | Two-ink orb on paper; the `multiply` Composite TOP creates the darker third ink where the discs overlap; HUD shows participant, week, state, drift, sleep, load, exam week and the synthetic-data note |
| Control | Execute DAT `poll_exec` | Pulses `fetch_live.par.request.pulse()` every 0.4 s and updates the HUD text from `null_dashboard` |

The web app never calls TouchDesigner. The optional `<Orb ambientSrc="..." />` video layer is documented
at the bottom of this page.

## Option A: let OpenCode drive TouchDesigner (recommended)

The repo ships:

- `opencode.json` — registers two local MCP servers:
  - `touchdesigner` (`npx -y touchdesigner-mcp-server@latest`, from
    <https://github.com/8beeeaaat/touchdesigner-mcp>) for programmatic node/parameter/Python/TOP
    control inside TouchDesigner;
  - `windows` (`uvx windows-mcp serve`, from <https://github.com/CursorTouch/Windows-MCP>) for
    **computer use** on Windows: screenshots, mouse clicks/drags, typing, shortcuts, app
    launch/switch, dialogs, and PowerShell. This is the OpenCode equivalent of Codex-style computer
    use, connected as an MCP server.
- `touchdesigner/OPENCODE-AGENT.md` — the complete runbook the agent reads. It covers preflight,
  getting TouchDesigner open with `mcp_webserver_base.tox` (including launching TouchDesigner with
  the `.tox` as the opened document, or dragging it in with computer use), running the builder,
  inspecting errors, rendering/checking `out`, proving the live data reacts, saving the `.toe`, and
  reporting.
- `.opencode/commands/touchdesigner-orb.md` — the `/touchdesigner-orb` command, a thin wrapper that
  tells OpenCode to read and follow `touchdesigner/OPENCODE-AGENT.md`.

Use a vision-capable model in OpenCode: the agent inspects `get_top_image` captures and Windows-MCP
`Screenshot` images to verify the orb and HUD.

### One-time Windows setup

1. Install **Node.js 22.18+, 24.x or 26+** (odd versions are not supported by the MCP server) and make
   sure `node` and `npx` are on `PATH`. Install OpenCode if it is not already installed.
2. Install **uv** and Python 3.14+ for Windows-MCP computer use, then warm the package once:

   ```powershell
   irm https://astral.sh/uv/install.ps1 | iex
   uv python install 3.14
   uvx windows-mcp --help
   ```

   If OpenCode cannot find `uvx`, run `where.exe uvx` and put the absolute `uvx.exe` path in the
   `windows` server command in `opencode.json`.
3. Download the TouchDesigner MCP component and extract it. From PowerShell in the repo root:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\touchdesigner\setup-windows.ps1
   ```

   This checks Node, OpenCode and uvx, downloads the latest `touchdesigner-mcp-td.zip` to
   `%USERPROFILE%\touchdesigner-mcp-td`, and opens that folder in Explorer. **Do not move files inside
   that folder** — `mcp_webserver_base.tox` loads `modules/` by relative path.
4. Import the component once, either:
   - let the agent do it: when TouchDesigner is not running, the agent can launch
     `TouchDesigner.exe` with `mcp_webserver_base.tox` as the opened document (fresh project, no
     `/project1`, component at `/mcp_webserver_base`); if TouchDesigner is already open without the
     component, the agent can drag the `.tox` into `/project1` with Windows-MCP; or
   - drag `mcp_webserver_base.tox` into `/project1` yourself, confirm the WebServer DAT runs on port
     `9981`, and save your project (for example `touchdesigner\FlowCare_Orb.toe`).
5. Run `opencode mcp list` and confirm both `touchdesigner` and `windows` are configured.

### Run the agent

1. Open a terminal in this repo folder on Windows and run:

   ```powershell
   opencode
   ```

   `opencode.json` starts both MCP servers automatically. If OpenCode is already open, use `/reload`
   or `/mcps` to confirm `touchdesigner` and `windows` are connected (the repo config reloads live).
   The first Windows-MCP launch can take 1–2 minutes while uvx downloads dependencies. Windows-MCP
   may ask for desktop-control consent with a short on-screen countdown; approve it (or set
   `consent_countdown_seconds = 0` under `[control]` in `~/.windows-mcp/config.toml` if you want no
   prompt). You can also create `~/.windows-mcp/config.toml` with `[control]\nenabled = true` to
   keep the defaults.
2. In OpenCode run:

   ```text
   /touchdesigner-orb
   ```

   or paste:

   ```text
   Read touchdesigner/OPENCODE-AGENT.md and follow it end to end.
   ```

3. The agent uses `touchdesigner` MCP and Windows-MCP computer use to verify connections, get
   TouchDesigner open with the component, run `touchdesigner/flowcare_orb.py` via
   `execute_python_script`, fix build-specific parameter names from live inspection, check
   `get_td_node_errors`, inspect the rendered `out` image, prove the discs move by switching the API
   URL to another participant/week and back, save `touchdesigner/FlowCare_Orb.toe`, and hand control
   back to you.

A TouchDesigner license or sign-in dialog still needs you to complete it; the agent stops there and
reports what is on screen. If Windows-MCP is unavailable, the agent can fall back to the
`touchdesigner` MCP alone, and you can run the builder by hand (Option B).

## Option B: run the builder by hand in the Textport

If the MCP server is not available, paste this into TouchDesigner's Textport (Alt+T), replacing the path
with your clone location:

```python
exec(open(r"C:\path\to\flowcare-app\touchdesigner\flowcare_orb.py", encoding="utf-8").read())
```

The builder prints any parameter warnings and the resolved `flowcare` path. Select `flowcare/out` and
press `P` (or open its viewer) to see the orb and HUD. `flowcare` sits under `/project1` in a normal
project or at the root (`/flowcare`) when `mcp_webserver_base.tox` was opened as a document.

## Endpoint and local development

`API_URL` at the top of `touchdesigner/flowcare_orb.py` defaults to the deployed Vercel URL:

```text
https://flowcare-app-phi.vercel.app/api/mood/live
```

Change it if you deploy the app at another URL. For local development you can also set the URL directly
on the Web Client DAT after building:

```python
root = '/project1' if op('/project1') else '/'
op(root + '/flowcare/fetch_live').par.url = 'http://127.0.0.1:3000/api/mood/live'
op(root + '/flowcare/fetch_live').par.request.pulse()
```

From the Windows machine, `127.0.0.1` means the Windows machine itself. If FlowCare is running on another
computer on the same network, use that computer's LAN IP (for example
`http://192.168.1.20:3000/api/mood/live`) and allow the port through the firewall.

The endpoint is public demo data only. Never expose a real user's check-ins through it.

## Demo flow

1. Open the deployed FlowCare app on the laptop and finish/enter onboarding with a demo student.
2. Open the Lab (the dock on screens ≥1024px, or `/lab` on smaller screens).
3. Pick a participant (for example `p08`, the slow-decline arc) and press **Play** (or step/jump weeks).
4. TouchDesigner polls every 0.4 s: `fetch_live` receives the new flat JSON, the HUD updates, and the
   genda disc slips further out of register as drift rises; the multiplied overlap changes with it.
5. On the laptop, the Lab's **Live `/api/mood/live`** panel shows the same JSON and has a **Copy endpoint**
   button for pasting the URL on the Windows machine.

The public `/api/mood/live` response follows the shared replay session stored in Postgres. If no replay
has been set yet, it returns the default demo participant at week 1. All values are synthetic and every
threshold is a demo value.

## Optional: TouchDesigner video behind the web Orb

The Orb component accepts an optional `ambientSrc` prop and renders it as a circular muted looping
`<video>` behind the two SVG discs (skipped automatically when the visitor prefers reduced motion or
reduced data). This is separate from the live polling integration: a deployed browser still cannot call
TouchDesigner, so any ambient video has to be a normal URL the browser can load.

To use one:

1. In TouchDesigner, add a **Movie File Out TOP** after `flowcare/out` and record a short loop
   (or serve a stream from the Windows machine through a tunnel/static host).
2. Put the reachable URL (or a path under `public/`) in `.env.local` / Vercel as `VITE_AMBIENT_SRC` and
   rebuild/redeploy. `VITE_*` values are embedded at build time.
3. Leave `VITE_AMBIENT_SRC` unset to keep the orb working with no video and no network, as specified.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `opcode ECONNREFUSED 127.0.0.1:9981` | TouchDesigner is closed, the project lacks `mcp_webserver_base.tox`, or the WebServer DAT is not running on port 9981. Let the agent launch TouchDesigner with the `.tox` as the opened document, or import it once. |
| `windows` MCP tools missing | Run `opencode mcp list`; install uv (`irm https://astral.sh/uv/install.ps1 \| iex`), `uv python install 3.14`, and warm `uvx windows-mcp serve`. If OpenCode cannot find `uvx`, use the absolute `uvx.exe` path from `where.exe uvx` in `opencode.json`. First launch can take 1–2 minutes. If OpenCode logs `connection is serving the 2026-07-28 protocol`, keep `"protocol": "2026-07-28"` on the `windows` server and run `opencode reload`. |
| Orb HUD stays on “Waiting for /api/mood/live” | Confirm `poll_exec.par.active` is on and no manual `fetch_live.par.request.pulse()` is firing at the same time. Rebuild from the latest `touchdesigner/flowcare_orb.py` (JSON DAT filter `$`, in-flight guard + callbacks, single polling loop); wait ~3 s, then inspect `null_dashboard` and `hud.par.text`. |
| Computer-use clicks do nothing / “user took over” | Windows-MCP is waiting on its consent notice or the user is using the mouse/keyboard. `Wait`, `Screenshot`, approve the consent prompt, or keep hands off until the agent finishes. |
| A TouchDesigner license/sign-in/update dialog blocks startup | The user must complete a license or sign-in dialog; the agent should stop and report it. Ordinary notice dialogs can be dismissed with a screenshot and click. |
| Agent cannot tell if the visual is correct | Use a vision-capable OpenCode model; the agent inspects `get_top_image` and Windows-MCP `Screenshot` results. |
| `fetch_live` stays empty or shows an error | Pulse `fetch_live.par.request.pulse()`, check internet access, and open the same URL in a browser on the Windows machine; verify `fetch_live.par.url` |
| HUD stuck on “Waiting for /api/mood/live” | `mood_json`/`sel_live_metrics`/`metrics_to_chop` produced no channels; inspect errors and the Web Client output with `get_td_node_errors` / `get_top_image` |
| Discs do not move | Check `null_dashboard` channels change, `genda_move.par.tx.expr` / `ty.expr` are set, and `math_offset_x` / `math_offset_y` are cooking |
| Icons/preview missing | Capture `flowcare/out` with MCP `get_top_image`, or open its viewer; check the display flag on `out` |
