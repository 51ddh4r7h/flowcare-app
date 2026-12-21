"""FlowCare TouchDesigner orb builder.

Builds the reactive TouchDesigner network in /project1/flowcare.

Data path (native TouchDesigner operators):
    Web Client DAT (fetch_live)
      -> JSON DAT (mood_json, table output)
      -> Select DAT (sel_live_metrics: numeric columns week..synthetic)
      -> DAT to CHOP (metrics_to_chop: one channel per column)
      -> Select CHOP -> Lag CHOP -> Math CHOPs -> Transform TOP (genda disc offset)
      -> Select CHOPs -> Merge CHOP (merge_dashboard) -> Null CHOP (null_dashboard)

Visual path:
    Constant TOP (paper)
    Circle TOP (neel disc) + Circle TOP (genda disc) -> Transform TOP (genda_move)
    Composite TOP (over, multiply overlap mask) -> Text TOP HUD -> Null TOP (out)

An Execute DAT (poll_exec) pulses the Web Client DAT every POLL_SECONDS and refreshes the
HUD text from null_dashboard. The API is public and read-only; the deployed web app never
calls TouchDesigner.

Run inside TouchDesigner's Textport:
    exec(open(r"C:\\path\\to\\flowcare-app\\touchdesigner\\flowcare_orb.py", encoding="utf-8").read())

Or let the OpenCode agent follow touchdesigner/OPENCODE-AGENT.md (also bound to
/touchdesigner-orb) and run it through touchdesigner-mcp. The builder finds the project root
automatically: `/project1` in a normal project, or `/` when TouchDesigner was launched with
mcp_webserver_base.tox as the opened document. If the installed TouchDesigner build renamed a
parameter, the agent resolves it live with get_td_node_parameters and re-runs.
"""

API_URL = "https://flowcare-app-phi.vercel.app/api/mood/live"
POLL_SECONDS = 0.4
CANVAS = 960
COMP_NAME = "flowcare"

# Palette (sRGB 0..1) from the FlowCare spec §4.2, light paper.
PAPER = (0xE9 / 255.0, 0xE8 / 255.0, 0xE3 / 255.0)
INK = (0x11 / 255.0, 0x14 / 255.0, 0x3A / 255.0)
INK_SOFT = (0x4A / 255.0, 0x4D / 255.0, 0x6E / 255.0)
NEEL = (0x31 / 255.0, 0x40 / 255.0, 0xB8 / 255.0)
GENDA = (0xFF / 255.0, 0xB0 / 255.0, 0x00 / 255.0)

_PROBLEMS = []


def _warn(message):
    _PROBLEMS.append(str(message))
    print("FlowCare TD warning:", message)


def _set(node, key, value, required=False):
    """Set a parameter, logging any name/token mismatch instead of aborting the build."""
    try:
        setattr(node.par, key, value)
        return True
    except Exception as exc:
        if required:
            _warn("{} .par.{} = {!r}: {}".format(node.name, key, value, exc))
        else:
            _warn("optional {} .par.{} = {!r}: {}".format(node.name, key, value, exc))
        return False


def _expr(node, key, expression, required=False):
    try:
        getattr(node.par, key).expr = expression
        return True
    except Exception as exc:
        if required:
            _warn("{} .par.{}.expr: {}".format(node.name, key, exc))
        return False


def _place(node, x, y):
    try:
        node.nodeX = x
        node.nodeY = y
    except Exception:
        pass


def _wire(dest, sources):
    """Connect a list of source OPs to dest's inputs, newest API first."""
    try:
        dest.setInputs(sources)
        return True
    except Exception:
        pass
    try:
        for i, src in enumerate(sources):
            dest.inputConnectors[i].connect(src.outputConnectors[0])
        return True
    except Exception as exc:
        _warn("wire {} <- {}: {}".format(dest.name, [s.name for s in sources], exc))
        return False


def _colors(node, prefix, rgb):
    _set(node, prefix + "r", rgb[0])
    _set(node, prefix + "g", rgb[1])
    _set(node, prefix + "b", rgb[2])


def _size_top(node):
    _set(node, "outputresolution", "custom")
    _set(node, "resolutionw", CANVAS)
    _set(node, "resolutionh", CANVAS)


def _create(parent, op_type, name, x=0, y=0):
    node = parent.create(op_type, name)
    _place(node, x, y)
    return node


def _resolve_root(root=None):
    """Find the network root: /project1 in a normal project, / when a .tox was opened directly."""
    if root is not None:
        return root
    for path in ("/project1", "/"):
        try:
            node = op(path)
        except Exception:
            node = None
        if node is not None and hasattr(node, "create"):
            return node
    try:
        parent = op("/mcp_webserver_base").parent()
        if parent is not None and hasattr(parent, "create"):
            return parent
    except Exception:
        pass
    raise RuntimeError(
        "Could not find a TouchDesigner network root to build in "
        "(tried /project1, /, and the parent of /mcp_webserver_base)."
    )


FETCH_CALLBACKS_CODE = r'''"""FlowCare Web Client callbacks.

Clears the in-flight guard in poll_exec as soon as a response or error arrives so the
next request is only pulsed after the previous one has finished, and caches the
participant id from the response so the runtime never has to read the Web Client text
while a request is in flight.
"""
import json


def onConnect(dat, id):
    return


def onDisconnect(dat, id):
    return


def onResponse(dat, statusCode, headerDict, data, id):
    if statusCode == 200 and data:
        try:
            payload = json.loads(data)
            if isinstance(payload, dict):
                participant = payload.get("participant")
                if participant:
                    dat.store("flowcare_participant", str(participant))
        except Exception:
            pass
    dat.store("flowcare_inflight", False)


def onError(dat, id, url, error):
    dat.store("flowcare_inflight", False)
'''


RUNTIME_CODE = r'''"""FlowCare TouchDesigner runtime (Execute DAT).

Pulses the Web Client DAT at a fixed interval and keeps the HUD Text TOP in step with
null_dashboard. Data parsing, scaling and smoothing are native DAT/CHOP operators.
"""
POLL_SECONDS = __POLL_SECONDS__
_next_poll = -1.0
_last_hud = None


def onFrameStart(*args):
    global _next_poll, _last_hud
    try:
        now = absTime.steady
    except Exception:
        import time
        now = time.time()

    root = me.parent()

    if now >= _next_poll:
        fetch = root.op("fetch_live")
        # Do not pulse while a request is still in flight: pulsing clears the Web Client
        # DAT text, and a 0.4 s pulse can otherwise abort/blank slower responses before
        # the JSON DAT ever receives them. The callbacks clear this flag on response/error.
        if not fetch.fetch("flowcare_inflight", False):
            fetch.store("flowcare_inflight", True)
            _next_poll = now + POLL_SECONDS
            try:
                fetch.par.request.pulse()
            except Exception:
                fetch.store("flowcare_inflight", False)

    dash = root.op("null_dashboard")
    vals = {}
    try:
        for ch in dash.chans():
            try:
                vals[ch.name] = float(ch[0])
            except Exception:
                pass
    except Exception:
        pass

    if vals:
        participant = ""
        try:
            participant = str(root.op("fetch_live").fetch("flowcare_participant", "") or "")
        except Exception:
            pass
        week = int(round(vals.get("week", 0)))
        state = int(max(0, min(2, round(vals.get("state", 0)))))
        word = ("steady", "drifting", "sustained")[state]
        drift = vals.get("drift", 0.0)
        sleep = vals.get("sleep", 0.0)
        stress = vals.get("stress", 0.0)
        exam = int(round(vals.get("exam_week", 0)))
        who = (participant + " \u00b7 ") if participant else ""
        lines = [
            "FlowCare \u00b7 TouchDesigner",
            "{}Week {} \u00b7 {} \u00b7 drift {:.2f}".format(who, week, word, drift),
            "sleep {:.2f}   load {:.2f}   exam week {}".format(sleep, stress, exam),
            "Synthetic replay data \u00b7 demo values",
        ]
    else:
        lines = [
            "FlowCare \u00b7 TouchDesigner",
            "Waiting for /api/mood/live",
            "Open the FlowCare Lab and press Play.",
            "Synthetic replay data \u00b7 demo values",
        ]

    text = "\n".join(lines)
    if text != _last_hud:
        _last_hud = text
        try:
            root.op("hud").par.text = text
        except Exception:
            pass
'''


def build(root=None):
    """Create or rebuild flowcare under the project root. Safe to re-run; replaces the old component."""
    global flowcare_build_path
    project_root = _resolve_root(root)
    old = project_root.op(COMP_NAME)
    if old is not None:
        old.destroy()
    comp = project_root.create("baseCOMP", COMP_NAME)
    _place(comp, 0, 0)

    # ------------------------------- DAT pipeline -------------------------------
    fetch_live = _create(comp, "webclientDAT", "fetch_live", -600, 300)
    _set(fetch_live, "active", True)
    _set(fetch_live, "reqmethod", "get")
    _set(fetch_live, "url", API_URL, required=True)
    _set(fetch_live, "timeout", 2500)
    _set(fetch_live, "verifycert", True)
    _set(fetch_live, "includeheader", False)
    try:
        fetch_live.store("flowcare_inflight", False)
        fetch_live.store("flowcare_participant", "")
    except Exception:
        pass
    callbacks = comp.op("fetch_live_callbacks")
    if callbacks is not None:
        callbacks.text = FETCH_CALLBACKS_CODE

    mood_json = _create(comp, "jsonDAT", "mood_json", -350, 300)
    # "$" keeps the flat JSON object as a two-row table (header row + value row) so the
    # Select DAT can pick the named metric columns week..synthetic. A blank filter
    # yields no table in TouchDesigner 2025.
    _set(mood_json, "filter", "$", required=True)
    _set(mood_json, "outputformat", "table")
    _set(mood_json, "holdlast", True)
    _wire(mood_json, [fetch_live])

    sel_live_metrics = _create(comp, "selectDAT", "sel_live_metrics", -100, 300)
    _set(sel_live_metrics, "dat", mood_json.path, required=True)
    _set(sel_live_metrics, "extractrows", "all")
    _set(sel_live_metrics, "extractcols", "byname")
    _set(sel_live_metrics, "colnamestart", "week")
    _set(sel_live_metrics, "colnameend", "synthetic")

    metrics = _create(comp, "dattoCHOP", "metrics_to_chop", 160, 300)
    _set(metrics, "dat", sel_live_metrics.path, required=True)
    _set(metrics, "output", "chanpercol")
    _set(metrics, "firstrow", "names")
    _set(metrics, "firstcolumn", "values")

    # --------------------------- CHOPs: drift motion ----------------------------
    sel_drift = _create(comp, "selectCHOP", "sel_drift", 380, 420)
    _set(sel_drift, "channames", "drift")
    _wire(sel_drift, [metrics])

    lag_drift = _create(comp, "lagCHOP", "lag_drift", 580, 420)
    _set(lag_drift, "lagmethod", "value")
    _set(lag_drift, "lag1", 0.35)
    _set(lag_drift, "lag2", 0.35)
    _set(lag_drift, "lagunit", "seconds")
    _set(lag_drift, "overshoot1", 0.12)
    _set(lag_drift, "overshoot2", 0.12)
    _wire(lag_drift, [sel_drift])

    math_x = _create(comp, "mathCHOP", "math_offset_x", 790, 500)
    _set(math_x, "fromrange1", 0.0)
    _set(math_x, "fromrange2", 1.0)
    _set(math_x, "torange1", 0.085)
    _set(math_x, "torange2", 0.150)
    _wire(math_x, [lag_drift])

    math_y = _create(comp, "mathCHOP", "math_offset_y", 790, 360)
    _set(math_y, "fromrange1", 0.0)
    _set(math_y, "fromrange2", 1.0)
    _set(math_y, "torange1", -0.065)
    _set(math_y, "torange2", -0.125)
    _wire(math_y, [lag_drift])

    # ------------------------- CHOPs: merged dashboard --------------------------
    sel_sleep = _create(comp, "selectCHOP", "sel_sleep", 380, 250)
    _set(sel_sleep, "channames", "sleep")
    _wire(sel_sleep, [metrics])

    sel_stress = _create(comp, "selectCHOP", "sel_stress", 380, 200)
    _set(sel_stress, "channames", "stress")
    _wire(sel_stress, [metrics])

    sel_state = _create(comp, "selectCHOP", "sel_state", 380, 150)
    _set(sel_state, "channames", "state")
    _wire(sel_state, [metrics])

    sel_week = _create(comp, "selectCHOP", "sel_week", 380, 100)
    _set(sel_week, "channames", "week")
    _wire(sel_week, [metrics])

    sel_exam = _create(comp, "selectCHOP", "sel_exam", 380, 50)
    _set(sel_exam, "channames", "exam_week")
    _wire(sel_exam, [metrics])

    sel_synthetic = _create(comp, "selectCHOP", "sel_synthetic", 380, 0)
    _set(sel_synthetic, "channames", "synthetic")
    _wire(sel_synthetic, [metrics])

    merge_dashboard = _create(comp, "mergeCHOP", "merge_dashboard", 620, 150)
    _wire(merge_dashboard, [sel_sleep, sel_stress, sel_drift, sel_state, sel_week, sel_exam, sel_synthetic])

    null_dashboard = _create(comp, "nullCHOP", "null_dashboard", 860, 150)
    _wire(null_dashboard, [merge_dashboard])
    try:
        null_dashboard.display = True
    except Exception:
        pass

    # ------------------------------- TOP visuals --------------------------------
    bg = _create(comp, "constantTOP", "bg", 100, -220)
    _size_top(bg)
    _colors(bg, "color", PAPER)
    _set(bg, "alpha", 1.0)

    disc_neel = _create(comp, "circleTOP", "disc_neel", 100, -380)
    _size_top(disc_neel)
    _set(disc_neel, "radiusx", 0.29)
    _set(disc_neel, "radiusy", 0.29)
    _set(disc_neel, "radiusunit", "fraction")
    _set(disc_neel, "centerx", 0.0)
    _set(disc_neel, "centery", 0.0)
    _set(disc_neel, "centerunit", "fraction")
    _colors(disc_neel, "fillcolor", NEEL)
    _set(disc_neel, "fillalpha", 1.0)
    _set(disc_neel, "bgalpha", 0.0)
    _set(disc_neel, "borderalpha", 0.0)
    _set(disc_neel, "antialias", True)
    _set(disc_neel, "softnessunit", "fraction")
    _set(disc_neel, "softness", 0.003)

    disc_genda = _create(comp, "circleTOP", "disc_genda", 100, -540)
    _size_top(disc_genda)
    _set(disc_genda, "radiusx", 0.29)
    _set(disc_genda, "radiusy", 0.29)
    _set(disc_genda, "radiusunit", "fraction")
    _set(disc_genda, "centerx", 0.0)
    _set(disc_genda, "centery", 0.0)
    _set(disc_genda, "centerunit", "fraction")
    _colors(disc_genda, "fillcolor", GENDA)
    _set(disc_genda, "fillalpha", 1.0)
    _set(disc_genda, "bgalpha", 0.0)
    _set(disc_genda, "borderalpha", 0.0)
    _set(disc_genda, "antialias", True)
    _set(disc_genda, "softnessunit", "fraction")
    _set(disc_genda, "softness", 0.008)

    genda_move = _create(comp, "transformTOP", "genda_move", 360, -540)
    _set(genda_move, "tunit", "fraction")
    _set(genda_move, "bgcolora", 0.0)
    _wire(genda_move, [disc_genda])
    _expr(genda_move, "tx", "op('math_offset_x')['drift']", required=True)
    _expr(genda_move, "ty", "op('math_offset_y')['drift']", required=True)

    lens_mask = _create(comp, "compositeTOP", "lens_mask", 620, -620)
    _set(lens_mask, "operand", "multiply")
    _wire(lens_mask, [disc_neel, genda_move])

    comp_base = _create(comp, "compositeTOP", "comp_base", 620, -220)
    _set(comp_base, "operand", "over")
    _wire(comp_base, [bg, disc_neel])

    comp_genda = _create(comp, "compositeTOP", "comp_genda", 860, -300)
    _set(comp_genda, "operand", "over")
    _wire(comp_genda, [comp_base, genda_move])

    comp_lens = _create(comp, "compositeTOP", "comp_lens", 1100, -380)
    _set(comp_lens, "operand", "over")
    _wire(comp_lens, [comp_genda, lens_mask])

    hud = _create(comp, "textTOP", "hud", 620, -60)
    _size_top(hud)
    initial = "\n".join(
        [
            "FlowCare \u00b7 TouchDesigner",
            "Waiting for /api/mood/live",
            "Open the FlowCare Lab and press Play.",
            "Synthetic replay data \u00b7 demo values",
        ]
    )
    _set(hud, "text", initial)
    _set(hud, "font", "Arial")
    _set(hud, "fontsizex", 26)
    _set(hud, "fontsizey", 26)
    _set(hud, "keepfontratio", True)
    _set(hud, "fontalpha", 1.0)
    _colors(hud, "fontcolor", INK)
    _set(hud, "bgalpha", 0.0)
    _set(hud, "alignx", "left")
    _set(hud, "aligny", "bottom")
    _set(hud, "positionunit", "fraction")
    _set(hud, "position1", 0.055)
    _set(hud, "position2", 0.055)

    comp_final = _create(comp, "compositeTOP", "comp_final", 1340, -300)
    _set(comp_final, "operand", "over")
    _wire(comp_final, [comp_lens, hud])

    out = _create(comp, "nullTOP", "out", 1560, -300)
    _wire(out, [comp_final])
    try:
        out.display = True
    except Exception:
        pass

    # ------------------------- Execute DAT: poll + HUD ---------------------------
    poll_exec = _create(comp, "executeDAT", "poll_exec", -600, 80)
    poll_exec.text = RUNTIME_CODE.replace("__POLL_SECONDS__", repr(float(POLL_SECONDS)))
    _set(poll_exec, "active", True)
    _set(poll_exec, "framestart", True)

    # poll_exec owns the polling loop: its first onFrameStart sends the first request.
    # Do not pulse here as well; two pulses while the in-flight flag is still False can
    # start overlapping Web Client requests and wedge the connection.
    flowcare_build_path = comp.path
    print("FlowCare TouchDesigner network built at {}".format(flowcare_build_path))
    if _PROBLEMS:
        print("FlowCare TD: {} parameter warning(s); review and adjust in TouchDesigner.".format(len(_PROBLEMS)))
        for problem in _PROBLEMS:
            print("  - {}".format(problem))
    else:
        print("FlowCare TD: no parameter warnings.")
    return comp


flowcare_build_path = None
if "op" in globals():
    flowcare_build_result = build()
else:
    print("Open this file inside TouchDesigner (op() is not available in plain Python).")
