# FlowCare TouchDesigner: OpenCode agent runbook (Windows + computer use)

You are the OpenCode agent running on the Windows machine that has TouchDesigner installed.
Complete the FlowCare TouchDesigner integration end to end and mostly autonomously.

You have two MCP servers configured in the repo's `opencode.json`:

- **`touchdesigner`** (`touchdesigner-mcp-server`) — direct control of the running TouchDesigner
  project through its WebServer DAT on `http://127.0.0.1:9981`. Use it for everything inside
  TouchDesigner: listing nodes, creating/updating parameters, executing Python, checking errors,
  and capturing TOP images.
- **`windows`** (Microsoft Windows-MCP, `uvx windows-mcp serve`) — computer use for the Windows
  desktop. Tools include `Screenshot`, `Snapshot`, `Click`, `Type`, `Shortcut`, `Move` (with
  `drag=True`), `Scroll`, `Wait`, `WaitFor`, `App`, `PowerShell`, `Clipboard`, `ControlStatus`,
  `DisplayInventory`, `FileSystem`, `Process`. Use it for the GUI layer that MCP cannot reach:
  launching or focusing TouchDesigner, dismissing non-license dialogs, dragging the `.tox` into a
  project, opening the Textport, saving through a dialog, and visually checking the result.

OpenCode V2 may expose MCP tools directly or grouped through Code Mode under the server names
`touchdesigner` and `windows`. Discover the actual tool names from your available tools or the
server's tool list; do not assume a prefix. Read each tool's schema before calling it.

Use `touchdesigner` MCP first wherever it can do the job. Use `windows` MCP (computer use) when a
real mouse, keyboard, or screenshot is required. Prefer short, verified GUI steps over blind
clicking, and keep the user informed at each phase.

## Hard rules

- Do **not** edit anything under `src/` or change the web app. You may fix
  `touchdesigner/flowcare_orb.py`, `touchdesigner/OPENCODE-AGENT.md`, `touchdesigner/README.md`
  and the generated `touchdesigner/FlowCare_Orb.toe`.
- Never accept or complete a TouchDesigner license, sign-in, purchase, or terms dialog on the
  user's behalf. If one blocks startup, stop and tell the user exactly what is on screen.
- Never kill TouchDesigner if it may have unsaved user work. If you must relaunch, first check
  with the user unless the project is clearly an empty session you launched.
- Do not claim success without: a successful `get_td_info`, a clean
  `get_td_node_errors` check, an actually inspected `get_top_image` capture, verified live
  values, and a saved `.toe` file on disk.
- Leave `fetch_live.par.url` pointing at
  `https://flowcare-app-phi.vercel.app/api/mood/live` when you finish.
- Save the project inside this repo at `touchdesigner\FlowCare_Orb.toe`. Do not overwrite any
  other TouchDesigner project.
- If Windows-MCP reports the user took over the desktop or a consent/takeover dialog is waiting,
  do not fight the input. `Wait`, take a `Screenshot`, click an Allow/Continue button only if it
  is Windows-MCP's own consent prompt, or ask the user to approve/step away.

## Phase 0: Preflight (shell)

Run these from the repo root in PowerShell (via your shell tool; Windows-MCP `PowerShell` is fine
too):

```powershell
Get-Location
Test-Path .\touchdesigner\flowcare_orb.py
node --version
opencode --version
uvx --version
where.exe uvx
```

- The repo path is needed for the Python builder later. Call it `<REPO>`.
- `node` must be **22.18+, 24.x, or 26+** (odd versions are not supported by
  `touchdesigner-mcp-server`).
- `uvx` must exist for Windows-MCP. If it is missing, install uv and Python 3.14:

  ```powershell
  irm https://astral.sh/uv/install.ps1 | iex
  uv python install 3.14
  ```

  Then open a fresh shell (or use the absolute path to `uvx.exe`). If OpenCode itself cannot
  spawn `uvx` by name, update the `windows` server command in `opencode.json` to the absolute
  `uvx.exe` path from `where.exe uvx`, save, and reload/check `/mcps`.

## Phase 1: Verify both MCP servers

1. Discover and call `get_td_info`. Record the TouchDesigner version and OS. If it fails with
   `ECONNREFUSED 127.0.0.1:9981`, that is expected when TouchDesigner is not yet running with
   the MCP component; continue to Phase 2.
2. Verify computer use by calling a read-only Windows-MCP tool first, for example
   `DisplayInventory` or `Screenshot` (crop with `region` when possible to save tokens). If the
   `windows` tools are absent, run `opencode mcp list`, check `/mcps`, and let the first
   `uvx windows-mcp serve` startup finish or mention the exact error. On first use, Windows-MCP
   may show an on-screen consent notice/countdown: wait a few seconds and `Screenshot`; click
   Allow if needed. Do not proceed with blind clicks.

## Phase 2: Get TouchDesigner open with `mcp_webserver_base.tox`

The TouchDesigner MCP component must be running at port `9981`. Its folder layout matters:
`mcp_webserver_base.tox` loads `modules/` by relative path.

1. Check the component folder:

   ```powershell
   Test-Path "$env:USERPROFILE\touchdesigner-mcp-td\mcp_webserver_base.tox"
   Test-Path "$env:USERPROFILE\touchdesigner-mcp-td\modules"
   ```

   If missing, run from `<REPO>`:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\touchdesigner\setup-windows.ps1 -NoExplorer
   ```

   This downloads and extracts the latest `touchdesigner-mcp-td.zip` to
   `%USERPROFILE%\touchdesigner-mcp-td`. Do not move files out of that folder.

2. **If `get_td_info` already succeeds**, TouchDesigner is running with the component. Skip to
   Phase 3. Note the project root:
   - a normal saved project has `/project1/mcp_webserver_base` and work goes in `/project1`;
   - a project launched by opening the `.tox` as a document has `/mcp_webserver_base` and work
     goes at `/`.
   You can list both `/project1` and `/` with `get_td_nodes` to confirm.

3. **If TouchDesigner is not running** (`get_td_info` fails and PowerShell shows no
   TouchDesigner process), launch it with the `.tox` as the opened document. This creates a fresh
   project with the component already loaded; no drag-and-drop is needed. Find the executable:

   ```powershell
   $td = Get-ChildItem -Path "$env:ProgramFiles\Derivative" -Filter TouchDesigner.exe -Recurse -ErrorAction SilentlyContinue |
     Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
   $td
   ```

   If `$td` is empty, look for a versioned `TouchDesigner*.exe` under
   `$env:ProgramFiles\Derivative` or ask the user where TouchDesigner is installed.

   Launch it (this takes tens of seconds; poll, do not block forever):

   ```powershell
   $tox = "$env:USERPROFILE\touchdesigner-mcp-td\mcp_webserver_base.tox"
   Start-Process -FilePath $td -ArgumentList "`"$tox`""
   ```

   Then poll `get_td_info` about every 5 seconds for up to 3 minutes. Use a shell
   `Start-Sleep -Seconds 5` between tries (do not put a long sleep inside TouchDesigner's Python).
   While waiting, take a Windows-MCP `Screenshot` to watch for a modal dialog. A license or
   crash-recovery dialog needs the user; an ordinary update/notice dialog may be handled with
   `Screenshot` -> `Click`/`Shortcut`. If the port answers, verify with `get_td_info` and confirm
   the project root is `/` (no `/project1`).

4. **If TouchDesigner is already running without the component**, use computer use to import it:
   - First take `Screenshot`/`Snapshot` and check the project state. If it is an empty session
     you launched (or the user confirms), it is simplest to quit it and relaunch as in step 3.
   - Otherwise, keep the running project. Open Explorer at the component folder:

     ```powershell
     Start-Process explorer.exe "$env:USERPROFILE\touchdesigner-mcp-td"
     ```

   - Use `DisplayInventory`/`Screenshot` to see the screen. Arrange TouchDesigner and Explorer
     so both are visible (`App` can move/resize/switch windows). In TouchDesigner, open the
     network editor at the project root (`/project1` for a normal project, or `/`), and drag
     `mcp_webserver_base.tox` from Explorer into that network view. Windows-MCP `Move` supports
     deterministic drags with `drag=True` and `from_loc=[x, y]` to `loc=[x, y]`.
   - Wait a couple of seconds, then confirm with `get_td_nodes` that `mcp_webserver_base` sits
     at the project root, and with `get_td_info` that the bridge answers. Save the project
     (`Ctrl+S` or `Ctrl+Shift+S`; use the dialog with Windows-MCP if needed).
   - If dragging fails, take a `Screenshot` of the TouchDesigner Textport (`Alt+T`) for errors
     and report/fix them. Check that the WebServer DAT inside the component is active on port
     9981.

## Phase 3: Build the FlowCare network

1. Read `touchdesigner/flowcare_orb.py` so you know what it builds. It creates or replaces a
   Base COMP named `flowcare` under the project root (`/project1/flowcare` in a normal project,
   `/flowcare` in the document-opened session) and prints `flowcare_build_path` plus any
   parameter warnings.
2. Confirm the target root and existing nodes with `get_td_nodes` on `/project1` and/or `/`.
   Leave `mcp_webserver_base` untouched.
3. Run the builder inside TouchDesigner through `execute_python_script`:

   ```python
   exec(open(r"<REPO>\touchdesigner\flowcare_orb.py", encoding="utf-8").read())
   ```

   If TouchDesigner cannot read the path, read the file in OpenCode and send its contents
   directly to `execute_python_script` instead. Capture the printed output, including the
   resolved `flowcare_build_path` and every warning.
4. Expected network, using native TouchDesigner operators (no Python HTTP polling):

   - **DAT pipeline:** Web Client DAT `fetch_live` (GET the deployed `/api/mood/live`) ->
     JSON DAT `mood_json` (table output, hold last non-empty result) -> Select DAT
     `sel_live_metrics` (numeric columns `week`..`synthetic`) -> DAT to CHOP
     `metrics_to_chop` (one channel per column: `week`, `sleep`, `stress`, `drift`, `state`,
     `exam_week`, `synthetic`).
   - **Motion:** Select CHOP `sel_drift` -> Lag CHOP `lag_drift` -> Math CHOPs `math_offset_x`
     and `math_offset_y` -> Python expressions on Transform TOP `genda_move` parameters `tx`
     and `ty`. Offsets widen with drift, matching the SVG orb's misregistration.
   - **Dashboard:** Select CHOPs for `sleep`, `stress`, `state`, `week`, `exam_week`,
     `synthetic` (plus the shared `drift`) -> Merge CHOP `merge_dashboard` -> Null CHOP
     `null_dashboard`, displaying all seven values.
   - **Visuals:** Constant TOP `bg` (paper `#E9E8E3`) + Circle TOP `disc_neel` (`#3140B8`) +
     Circle TOP `disc_genda` (`#FFB000`) -> Transform TOP `genda_move`; Composite TOPs with
     `over` plus a `multiply` overlap mask (`lens_mask`) -> Text TOP `hud` -> Composite TOP
     `comp_final` -> Null TOP `out`. There is a darker third ink where the discs overlap.
   - **Control:** Execute DAT `poll_exec` pulses `fetch_live.par.request.pulse()` every 0.4 s
     and updates the `hud` Text TOP from `null_dashboard` and `fetch_live.text`.

## Phase 4: Verify and repair inside TouchDesigner

Work in an inspect -> create/update -> verify loop. Do not guess parameter names or menu tokens:
read them live from this TouchDesigner build.

1. Call `get_td_node_errors` recursively on the built `flowcare` COMP. Fix every error and real
   warning. Use `get_td_node_parameters`, `get_td_nodes`, `get_td_classes`,
   `get_td_class_details`, `get_td_module_help`, `exec_node_method`, and
   `update_td_node_parameters` to adapt to the installed build.
2. When you find a fix, apply it **both** to the live project and to
   `touchdesigner/flowcare_orb.py`, then rebuild from the script so the committed builder is
   reproducible. Re-check warnings after each rebuild.

   Known TouchDesigner 2025 details already handled by the builder; preserve them if you edit:
   - JSON DAT `mood_json` needs `filter = "$"` to turn the flat JSON object into a two-row
     (header + values) table. A blank filter yields an empty table and `Error: DAT is empty`.
   - `poll_exec` alone owns the 0.4 s polling loop and keeps the `fetch_live` in-flight flag
     through `fetch_live_callbacks`. Do not add an extra initial or manual pulse while
     `poll_exec` is active — overlapping requests can wedge `fetch_live` and time out.
   - For manual tests, disable `poll_exec` (`par.active = False`) or let the builder run; after
     re-enabling it, wait a few seconds before checking the HUD, which `poll_exec` refreshes
     from `null_dashboard` + the `flowcare_participant` callback storage.
3. Verify the data path after giving the first fetch a moment (for example pulse
   `fetch_live.par.request` and wait with a shell `Start-Sleep`). Print:
   - `fetch_live.text` — must be the flat JSON object from `/api/mood/live` with
     `participant`, `week`, `sleep`, `stress`, `drift`, `state`, `exam_week`, `synthetic`;
   - rows/tables from `mood_json` and `sel_live_metrics`;
   - channel names and values from `metrics_to_chop`, `lag_drift`, `math_offset_x`,
     `math_offset_y`, and `null_dashboard`.

   Confirm the channel names include all seven fields, `math_offset_x`/`math_offset_y` are
   finite and in the expected ranges, and the numbers match the API payload. If `fetch_live` is
   empty, test the URL from the same machine with PowerShell (`Invoke-RestMethod
   https://flowcare-app-phi.vercel.app/api/mood/live`) and check the Web Client parameters
   (`active`, `reqmethod`, `url`, `timeout`, `verifycert`, `request` pulse).
4. Capture and **actually inspect** the render with `get_top_image` on the `out` Null TOP. It
   must show:
   - the paper background, a neel (`#3140B8`) disc and a genda (`#FFB000`) disc slightly out of
     register, and a visibly darker multiplied third ink where they overlap;
   - readable HUD text with participant, week, state, drift, sleep, load, exam week and the
     synthetic-data line; nothing clipped or colliding.
   Adjust colors, disc sizes/offsets, or HUD font size/position/alignment (`position1` /
   `position2`, alignment, font size) in the builder as needed, rebuild, and capture again.
   If the overlap composite looks wrong (for example it washes out or hides a disc), inspect the
   live Composite TOP parameters/operands and fix the ordering/operand before moving on.
5. Prove the visuals react. Temporarily set the Web Client URL to a different synthetic week:

   ```python
   op("<ROOT>/flowcare/fetch_live").par.url = "https://flowcare-app-phi.vercel.app/api/mood?participant=p07&week=7"
   op("<ROOT>/flowcare/fetch_live").par.request.pulse()
   ```

   Wait a moment, print `fetch_live.text`, `math_offset_x`/`math_offset_y`, `null_dashboard`, and
   capture `get_top_image` again. Confirm the HUD and disc offset changed.
   Then restore:

   ```python
   op("<ROOT>/flowcare/fetch_live").par.url = "https://flowcare-app-phi.vercel.app/api/mood/live"
   op("<ROOT>/flowcare/fetch_live").par.request.pulse()
   ```

   Wait, re-read the URL and values, and confirm the live endpoint is active again.

## Phase 5: Computer-use checks (Windows-MCP)

Use Windows-MCP to verify what only the desktop can show, and as a fallback if an MCP action is
blocked:

1. Take a `Screenshot` of the TouchDesigner window. Confirm the network editor/component and
   viewer look right and no modal dialog is covering them. Crop with `region` when you only need
   a small area. Use `App` to switch/focus TouchDesigner if needed.
2. If the Textport shows errors, open it with `Shortcut` `Alt+T`, screenshot it, and fix the
   cause in the builder. If the viewer is not visible, select the `out` TOP and press `P` (with
   TouchDesigner focused) or open its viewer, then screenshot to confirm visually.
3. If `touchdesigner` MCP becomes unusable mid-task, you can still run the builder through the
   GUI: focus TouchDesigner, open the Textport (`Alt+T`), put this one-liner on the clipboard
   with Windows-MCP `Clipboard`, paste with `Ctrl+V`, press `Enter`, and screenshot the output:

   ```python
   exec(open(r"<REPO>\touchdesigner\flowcare_orb.py", encoding="utf-8").read())
   ```

   Restore the MCP connection when possible; do not rely on the Textport path for verification
   if the MCP tools work.

## Phase 6: Save and report

1. Save the final project (after restoring the live URL) to
   `touchdesigner\FlowCare_Orb.toe`. Try through `execute_python_script` (escape backslashes):

   ```python
   project.save(r"<REPO>\touchdesigner\FlowCare_Orb.toe")
   ```

   If `project.save` is unavailable or fails, use computer use: focus TouchDesigner, press
   `Ctrl+Shift+S` (or `Ctrl+S` if no path yet), `Screenshot` the save dialog, fill the path with
   `Type`/`Shortcut` (`Ctrl+A`, paste path, `Enter`), confirm overwrite if prompted, and
   `Screenshot` to verify. Then check on disk:

   ```powershell
   Get-Item .\touchdesigner\FlowCare_Orb.toe | Select-Object FullName, Length, LastWriteTime
   ```

2. Confirm the final state:
   - `get_td_node_errors` on the flowcare COMP is clean;
   - `fetch_live.par.url` is `https://flowcare-app-phi.vercel.app/api/mood/live`;
   - TouchDesigner is left running with the orb visible and the `.toe` saved.
3. Release computer-use control with Windows-MCP `ControlStatus` (`release=true`) so the mouse
   and keyboard return to the user.
4. Report concisely:
   - TouchDesigner version and project root (`/project1` or `/`);
   - exact built path (`/project1/flowcare` or `/flowcare`);
   - what you built and every parameter/operator fix made to `touchdesigner/flowcare_orb.py`;
   - verification values (API JSON, CHOP channels, offset values before/after the test URL) and
     what the inspected render showed;
   - saved `.toe` path and file size;
   - final `fetch_live` URL, MCP tools used, any remaining warnings, and anything the user must
     do manually (for example a license dialog or Lab Play to advance the replay cursor).
