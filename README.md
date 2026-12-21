# VOQEA AI — Predictive Public Safety Intelligence

**Xavfni oldindan aniqlash va oldini olish platformasi.**
Built by Fusion for the Jamoat Xavfsizligi 2026 Hackathon (Uzbekistan).

**Live demo:** https://xray.86-106-181-114.sslip.io/ (pick a demo role on the
login screen; no password needed).

> **Simulyatsiya rejimi.** This MVP runs entirely on a deterministic, simulated
> crowd-flow model of the Amir Temur xiyoboni area in Tashkent. Every number
> on screen (occupancy, flows, forecasts, alerts, evaluation metrics) is
> computed from simulated sensor observations. None of it is real camera telemetry.
> No real-world video analysis or computer vision runs in this build.

## What it does

VOQEA AI turns camera-derived crowd counts into **forecasts with uncertainty**,
**early warnings before a threshold is crossed**, and **what-if intervention
simulations** for operators. Every intervention requires human authorization.

| Workspace | Uzbek | What you can do |
|---|---|---|
| Command Center | Boshqaruv markazi | Live map of Tashkent with zones, camera status, flows, incident markers and a contextual inspector |
| Future View | Kelajak prognozi | Drag the timeline from *Hozir* to *+5 daqiqa*; the map shows predicted occupancy, intervals and risk; compare CURRENT vs PREDICTED |
| Camera Intelligence | Kameralar | Synthetic (simulated) camera feeds, analysis overlays, grid layouts, recorded playback, calibration tools |
| Predictive Intelligence | Prognoz | Per-zone fan charts (80/95% intervals), time-to-threshold, explanation factors, model card, blind predictions vs outcomes |
| Digital Twin | Simulyatsiya | Agent-based 3D venue; Scenario A vs B intervention comparison with computed metrics |
| Incident Center | Hodisalar | Incidents with evidence, event timeline, lead time, operator decisions |
| Analytics | Tahlil | Forecast accuracy per horizon, alert performance, flow distributions, exportable evaluation report |
| Settings | Sozlamalar | Thresholds per zone, simulation scenario, privacy, language (uz/ru/en), theme, roles, audit log |

## Quick start

Requirements: Node 20+ (tested with Node 26) and npm or bun.

```bash
cd frontend
bun install        # or: npm install
npm run dev        # http://127.0.0.1:5173
```

Sign in by choosing a demo role (admin / operator / analyst). This is demo authentication for simulation mode, not a security boundary.

Other commands:

```bash
npm test           # vitest: forecast math, engine conservation, blind evaluation, twin simulator
npm run build      # typecheck + production build into frontend/dist
npm run preview    # serve the production build
```

## How the simulation and forecasts work

```
scenario drivers (ground truth, hidden from the model)
  → zone network flow model (conserved flow, capacity-limited, spill-back)
  → simulated cameras: noisy counts, occlusion under-count, offline/degraded states
  → per-zone Kalman flow-balance forecaster   N(t+h) = N + (Qin − Qout)·h  (+ damped trend)
  → risk levels, early-warning rules, incidents + event timeline
  → blind evaluation: predictions are recorded first, then scored when the outcome is observed
```

* **Engine:** `frontend/src/data/engine.ts`. Zones drain at `N/τ` along their links, limited by link capacity and by free space downstream, so congestion propagates upstream. Walking speed follows Weidmann's density relation. People are conserved exactly; a test checks this.
* **Forecaster:** `frontend/src/data/forecast.ts`, model `flow-kalman 1.0.0`. It is a constant-velocity Kalman filter on `[N, q]`, fed by noisy occupancy and entry/exit counts. Forecast variance combines propagated state uncertainty, integrated process noise, trend uncertainty and the measurement noise of the future observation. It reports confidence (`high`/`medium`/`low`/`insufficient`) with reasons, contributing factors, time to threshold, and the probability of exceeding the warn and critical thresholds within 120 s.
* **No LLM generates any number.** Thresholds can be configured per zone.
* **Scenarios:** `navruz-evening` (a concert ends, the crowd heads to the metro), `normal-day` (false-alarm check), `metro-disruption` (train headways lengthen). The seed is configurable. The default is seed `20260321` on `navruz-evening`.

## Project structure

```
frontend/
  src/data/        simulation engine, forecaster, scenarios, venue, zustand store (shared contract)
  src/sim/         digital-twin agent simulator (pure TS, tested)
  src/features/    command, forecast, cameras, incidents, analytics, settings, auth, twin
  src/ui/ shell/   design-system primitives, nav rail, top controls
  src/styles/      design tokens (dark + light), type scale, materials
  licenses/fonts/  OFL licences for self-hosted fonts
```

## Licences

* Fonts (self-hosted WOFF2 via Fontsource): Onest, Sora, IBM Plex Mono, all SIL Open Font License 1.1 (`frontend/licenses/fonts`).
* Map data: © OpenStreetMap contributors (ODbL), © OpenMapTiles; tiles served by OpenFreeMap.
* Libraries: React (MIT), MapLibre GL JS (BSD-3), three.js (MIT), React Three Fiber (MIT), Motion (MIT), Zustand (MIT), d3 (ISC), Tailwind CSS (MIT), Vite (MIT), Vitest (MIT).
* No video datasets and no detection models are bundled in this build.

## Honest limitations

* **Everything is simulated.** There is no real video ingestion or person detection yet. Camera feeds are synthetic renderings driven by the simulator.
* **Forecast intervals run narrow.** On the default Navruz run (seed 7), the 80% interval contains the observed value 68–78% of the time, versus 80% nominal.
* **No backend.** There is no backend (FastAPI/PostgreSQL), RTSP or webcam ingestion, server-side auth or persistent audit storage. Settings and the audit log live in browser localStorage.
* **The map needs network access** to OpenFreeMap tiles. Without it, an explicitly labelled local demonstration environment is shown.
* **Approximate geography.** Zone geometry around Amir Temur xiyoboni is approximate and only illustrative.

## Verification (21 Dec 2026)

* `npx vitest run`: **40 tests passed** in 3 files. They cover the forecast maths, exact conservation of people, determinism, blind evaluation, offline cameras, density only when calibrated, camera-calibration validation, and the twin simulator (walls, exit capacity, conservation, metrics).
* `npx tsc -p tsconfig.app.json --noEmit`: 0 errors. `vite build` succeeds.
* All eight workspaces were opened in a browser at 1512×982 with no console errors. The digital twin's 3D view was checked visually by the session that built it; the coordinator's check ran in a background tab, where WebGL frames are paused.
* Not verified: the camera calibration save flow end to end, the 3×3 and main+5 camera layouts, downloading the Markdown/JSON report, and the twin on mobile (it is cramped there).

## Two-minute demo script

1. **0:00 Login.** Pick *Operator* and press **Kirish**. Note the *Simulyatsiya rejimi* label: everything that follows comes from simulated sensors.
2. **0:10 Command Center.** The map of Tashkent around Amir Temur xiyoboni shows zones coloured by load, flows between zones, and camera status. The Yunus Rajabiy exit shows *Ma’lumot yo‘q* because its camera is offline: the system never invents data. Click **Amir Temur xiyoboni**; the inspector shows the simulated camera preview, occupancy, in/out rates, confidence and factors.
3. **0:30 Future View.** Drag the *Kelajak prognozi* timeline from *Hozir* to *+5 daqiqa*. Zones switch to dashed forecast outlines, intervals widen, and the risk explanation updates. Turn on compare mode to see CURRENT and PREDICTED side by side.
4. **0:50 Early warning.** Set the speed to ×30 in the top bar. The concert ends, and the model warns about 1.5–2 minutes before the square actually crosses its threshold. A notification appears.
5. **1:05 Incidents.** Open the new incident. The event timeline only shows events that actually happened: inflow rose, outflow dropped, risk detected, operator alerted. Click an entry to jump to that camera moment. Record a decision such as *Xodimlar yuborildi*: every action is a human decision.
6. **1:25 Digital Twin.** Compare scenario A, the current layout, with scenario B, *Zaxira chiqishni ochish* (open the reserve exit). Peak occupancy, maximum queue, congestion duration and clearance time are all computed by running both simulations.
7. **1:45 Prognoz / Tahlil.** Predictions are recorded before the outcome is known and scored afterwards: MAE per horizon, interval coverage, warning lead time and false alerts. Export the report as Markdown or JSON.
8. **1:58 Close.** Next step: real camera ingestion with on-device person counting. The forecaster, alerting and evaluation pipeline stay the same.
