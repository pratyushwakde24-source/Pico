# OrbitWeaver

![OrbitWeaver](https://img.shields.io/badge/OrbitWeaver-SGP4%20Orbital%20Workbench-3B82F6?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square)
![Tests](https://img.shields.io/badge/Vitest-Passing-10B981?style=flat-square)
![Mock Mode](https://img.shields.io/badge/Demo%20Mode-Zero%20API%20Keys-8B5CF6?style=flat-square)

Launching a satellite used to cost $500M and a decade. Today a PocketQube fits in your palm and costs $5,000 — but designing the mission still requires a PhD in astrodynamics. **OrbitWeaver** puts mission design in every browser: describe your goal in plain English (*"Monitor Amazon deforestation with daily revisit"*), and OrbitWeaver synthesizes a physics-validated constellation rendered in real-time 3D with genuine **SGP4 orbital propagation**, live engineering constraint budgets, debris conjunction screening, a 2D coverage heatmap, and one-click PDF mission proposal exports.

---

## Architecture

```mermaid
flowchart LR
    U[Mission Goal / Sliders] --> UI[Mission Control UI]
    UI --> API[Express Server /api/*]
    API -->|GEMINI_API_KEY set| GM[Gemini via @google/genai]
    API -->|Zero keys / DEMO_MODE=mock| MK[Deterministic Rule Architect]
    UI --> ORB[Orbital Core: satellite.js SGP4]
    ORB --> KEP[Keplerian → Mod-10 TLE Generator]
    ORB --> COV[24h Coverage & Heatmap Engine]
    ORB --> CON[Power / Link / Mass / Debris / Cost]
    ORB --> GLB[Three.js 3D Globe + Custom Shaders]
    COV --> MAP[d3-geo + Canvas Coverage Heatmap]
    CON --> DASH[Constraint Dashboard + Recharts]
    CON --> PDF[jsPDF Proposal Exporter]
```

### Architectural Decisions
- **Runtime**: React 19 + Vite 8 + Express (`server.ts`) for fast development and clean server-side Gemini proxy routes without exposing credentials to the browser.
- **3D Rendering**: Direct `Three.js` inside a dedicated React container ref (`OrbitGlobe.tsx`) with `InstancedMesh` debris/Starlink rendering, pre-allocated math objects, software-WebGL detection (`afterDraw` pacing), and 100% offline procedural Earth textures generated from bundled `world-atlas` TopoJSON coastlines (zero external texture 404s).
- **PDF Export**: `jsPDF` for reliable client-side multi-page PDF generation on React 19.
- **AI Mode**: Zero-config deterministic **Mock Mode** runs every feature without API keys. When `GEMINI_API_KEY` is provided server-side (and `DEMO_MODE` is not set to `mock`), `/api/design` and `/api/proposal` seamlessly upgrade mission reasoning and proposal prose via `@google/genai` (`gemini-helium`).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | React 19, TypeScript, Tailwind CSS v4, Framer Motion |
| 3D Globe & Shaders | Three.js (custom GLSL terminator, Fresnel atmosphere, starfield shader) |
| Orbital Mechanics | `satellite.js` (SGP4/SDP4 propagator, ECI → ECF → Geodetic) |
| 2D World Map | `d3-geo`, `topojson-client`, `world-atlas`, HTML5 Canvas |
| Charts & Gauges | Recharts + custom SVG radial gauges |
| AI Integration | `@google/genai` (server-side) + deterministic rule engine (mock fallback) |
| Validation & Tests | Zod + Vitest |
| PDF Export | jsPDF |
| Fonts | Space Grotesk + JetBrains Mono (tabular numerals) |

---

## Quickstart

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. No database, Docker container, or API key is required.

```bash
npm test      # Run Vitest orbital mechanics & AI architect test suite
npm run build # Build production client bundle
```

---

## 3-Minute Demo Script

1. **Load Amazon Preset** — Open `Load Example` in the top bar and select **Amazon Deforestation Watch** (6 sats, SSO 550 km, 97.4° inc). Observe the 3D globe with real SGP4 orbits, amber sensor FOV cones, and surface swaths.
2. **Design via AI** — In the left `Mission` tab, click a sample goal (e.g., *Global IoT LoRa telemetry relay constellation*) and hit **Generate Constellation** to watch the architecture rationale and constellation planes reconfigure live.
3. **Tune Orbital Parameters** — Switch to the `Configure` tab, drag Altitude / Satellites / Sensor FOV sliders, and click **Apply Parameters**. Verify power, S-band link margin, mass, coverage, and cost update immediately in the right sidebar.
4. **Inspect 2D Heatmap** — Open the right `Coverage` tab to explore the equirectangular revisit-time heatmap. Click any cell to inspect exact revisit hours, coverage %, and pass count.
5. **Activate Debris Cloud** — In the left `Reference` tab, toggle **Debris Cloud** (200 tracked LEO fragments). Observe the red debris cloud and crimson conjunction warning lines connecting satellites to close-approach fragments.
6. **Generate & Export PDF** — Open the right `Proposal` tab, review all 8 sections, and click **Export PDF** to download a formatted mission proposal document.

---

## Technical Deep Dive

- **SGP4 Propagation & Synthetic TLEs** (`src/lib/orbital/kepler.ts`, `sgp4.ts`): Computes mean motion from Kepler's Third Law, formats 69-character NORAD lines with exact Mod-10 checksums, and propagates via `satellite.js`.
- **Walker Delta / Star Constellations** (`src/lib/orbital/constellation.ts`): Places `T` satellites across `P` orbital planes with inter-plane phasing `F`. Polar/SSO constellations (`82°–98°`) span RAAN across `180°` (Walker Star) to prevent polar seam crowding; inclined constellations span `360°` (Walker Delta).
- **Coverage Algorithm** (`src/lib/orbital/coverage.ts`): Computes exact conical sensor central half-angle `λ = arcsin(((R_E + h)/R_E) · sin(η)) − η` clamped to the horizon, simulates 24 hours via SGP4 across a latitude/longitude grid, and computes area-weighted global coverage, average revisit gaps, and max gap per band.
- **Engineering Constraints** (`src/lib/orbital/constraints.ts`):
  - **Power Budget**: Cylindrical-Earth eclipse fraction `f_ecl = (1/π) arcsin(R_E / (R_E + h))`, 30% triple-junction GaAs solar cells, `1361 W/m²` solar constant.
  - **S-Band Link Budget (2.4 GHz)**: Free-space path loss `20 log₁₀(d_km) + 20 log₁₀(f_GHz) + 92.45` at 10° elevation slant range vs thermal noise floor (`kTB + 2.5 dB NF`).
  - **Debris Screening**: Coarse-to-fine 72-hour SGP4 closest-approach screening flagging conjunctions under 5 km (critical) and 12 km (moderate).

---

## Data Attribution & Roadmap

Reference orbital shells are bundled as deterministic offline fixtures modeled on **CelesTrak** GP catalogs (ISS Zarya NORAD 25544, Hubble 20580, Starlink Shell-1, and 200 tracked debris fragments across Cosmos 1408, Fengyun-1C, Iridium 33, Cosmos 2251, and SL-16 R/B).

- **Next**: Cached server-side CelesTrak GP/OMM live proxy, Web Worker propagation for 500+ satellites, and differential-drag conjunction avoidance maneuver simulation.
