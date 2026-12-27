export default function DocsView() {
  return (
    <div className="h-full overflow-y-auto ow-cosmic-bg">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10 space-y-10 sm:space-y-12">
        <header className="border-b border-violet-300/12 pb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
            Astrodynamics & Architecture Reference
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            OrbitWeaver pairs real SGP4/SDP4 orbital propagation with deterministic engineering
            budgets and optional Gemini mission synthesis. Every orbit rendered on the globe is
            computed from Keplerian elements and valid NORAD two-line element sets.
          </p>
        </header>

        {/* SGP4 Pipeline */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-100">01. Real SGP4 Propagation Pipeline</h2>
          <p className="text-sm leading-relaxed text-slate-300">
            User constellation parameters are converted into synthetic NORAD two-line elements
            with exact Mod-10 checksums. Both synthetic spacecraft and bundled reference fixtures
            (ISS, Hubble, Starlink Shell-1, and 200 tracked debris fragments) are propagated using{' '}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-blue-300">
              satellite.js
            </code>
            .
          </p>
          <div className="ow-card rounded-2xl p-5 font-mono text-xs leading-relaxed text-slate-300">
            Keplerian Elements (a, e, i, Ω, ω, M₀) → Valid NORAD TLE (Mod-10) → SGP4 ECI (km, km/s)
            → GMST Rotation → ECF (Earth-fixed) → Geodetic (lat, lon, alt) & Three.js Scene Coords
          </div>
        </section>

        {/* Walker Delta Diagram */}
        <section className="grid grid-cols-1 gap-8 md:grid-cols-2 items-center">
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">02. Walker Delta / Star Geometry</h2>
            <p className="text-sm leading-relaxed text-slate-300">
              A constellation denoted <span className="ow-tabular text-blue-400">T / P / F</span> places{' '}
              <strong>T</strong> total satellites uniformly across <strong>P</strong> circular orbital
              planes with inter-plane phasing parameter <strong>F</strong>.
            </p>
            <ul className="space-y-2 text-xs text-slate-300 ow-tabular">
              <li>• Walker Delta (i &lt; 82°): Ω_p = p · (360° / P)</li>
              <li>• Walker Star (82° ≤ i ≤ 98°): Ω_p = p · (180° / P)</li>
              <li>• Mean Anomaly: M_(p,s) = s · (360° / (T/P)) + p · F · (360° / T)</li>
            </ul>
          </div>
          <div className="ow-card flex items-center justify-center rounded-2xl p-6">
            <svg viewBox="0 0 280 220" className="h-52 w-full max-w-xs">
              {/* Earth */}
              <circle cx="140" cy="110" r="46" fill="#0b1e36" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.6" />
              <text x="140" y="114" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="JetBrains Mono">
                EARTH
              </text>
              {/* Three orbital planes */}
              <ellipse cx="140" cy="110" rx="98" ry="34" transform="rotate(-32 140 110)" fill="none" stroke="#3b82f6" strokeWidth="1.4" strokeOpacity="0.85" />
              <ellipse cx="140" cy="110" rx="98" ry="34" transform="rotate(28 140 110)" fill="none" stroke="#60a5fa" strokeWidth="1.4" strokeOpacity="0.7" strokeDasharray="4 3" />
              <ellipse cx="140" cy="110" rx="98" ry="34" transform="rotate(88 140 110)" fill="none" stroke="#f59e0b" strokeWidth="1.4" strokeOpacity="0.7" />
              {/* Satellites */}
              <circle cx="62" cy="158" r="4.5" fill="#3b82f6" />
              <circle cx="218" cy="62" r="4.5" fill="#3b82f6" />
              <circle cx="226" cy="152" r="4.5" fill="#60a5fa" />
              <circle cx="54" cy="68" r="4.5" fill="#60a5fa" />
              <circle cx="140" cy="13" r="4.5" fill="#f59e0b" />
              <circle cx="140" cy="207" r="4.5" fill="#f59e0b" />
              <text x="140" y="216" textAnchor="middle" fill="#64748b" fontSize="8" fontFamily="JetBrains Mono">
                3 Planes · Uniform RAAN Spacing
              </text>
            </svg>
          </div>
        </section>

        {/* Engineering Equations */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-100">03. Engineering Budget Equations</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="ow-card rounded-2xl p-4 space-y-1.5">
              <h3 className="text-xs font-semibold text-blue-400">Orbital Period & SSO Inclination</h3>
              <p className="ow-tabular text-xs text-slate-200">T = 2π · √((R_E + h)³ / μ)</p>
              <p className="text-xs text-slate-400">
                Sun-synchronous inclination solves J₂ nodal precession = 360° / 365.242 days so
                solar lighting remains repeatable across passes.
              </p>
            </div>
            <div className="ow-card rounded-2xl p-4 space-y-1.5">
              <h3 className="text-xs font-semibold text-amber-400">Sensor Swath Geometry</h3>
              <p className="ow-tabular text-xs text-slate-200">λ = arcsin(((R_E + h)/R_E) · sin(η)) − η</p>
              <p className="text-xs text-slate-400">
                Ground swath width = 2 · R_E · λ, clamped strictly to the geometric horizon angle
                arccos(R_E / (R_E + h)).
              </p>
            </div>
            <div className="ow-card rounded-2xl p-4 space-y-1.5">
              <h3 className="text-xs font-semibold text-emerald-400">Power & Eclipse Budget</h3>
              <p className="ow-tabular text-xs text-slate-200">f_ecl = (1/π) · arcsin(R_E / (R_E + h))</p>
              <p className="text-xs text-slate-400">
                Average generation scales triple-junction GaAs efficiency (30%) × 1361 W/m² solar
                flux × sunlit fraction (1 − f_ecl).
              </p>
            </div>
            <div className="ow-card rounded-2xl p-4 space-y-1.5">
              <h3 className="text-xs font-semibold text-red-400">S-Band Link Budget (2.4 GHz)</h3>
              <p className="ow-tabular text-xs text-slate-200">FSPL = 20·log₁₀(d_km) + 20·log₁₀(f_GHz) + 92.45</p>
              <p className="text-xs text-slate-400">
                Evaluates received power at minimum 10° elevation slant range against thermal noise
                floor (kTB + 2.5 dB NF) and 10.5 dB QPSK requirement.
              </p>
            </div>
          </div>
        </section>

        {/* Data Sources & Roadmap */}
        <section className="space-y-3 border-t border-violet-300/12 pt-8">
          <h2 className="text-lg font-semibold text-slate-100">04. TLE Sources & Live Integration Roadmap</h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Offline demo fixtures model authentic orbital shells inspired by{' '}
            <strong className="text-slate-100">CelesTrak</strong> public GP catalogs (ISS Zarya
            NORAD 25544, Hubble 20580, Starlink Shell-1, and 200 tracked LEO debris fragments across
            Cosmos 1408, Fengyun-1C, Iridium 33, Cosmos 2251, and SL-16 R/B).
          </p>
          <ul className="space-y-1.5 text-xs text-slate-400">
            <li>• Phase 1: Cached server-side proxy fetching live CelesTrak GP/OMM JSON every 6 hours.</li>
            <li>• Phase 2: Full Web Worker SGP4 propagation for 500+ active constellation planes and 20,000+ Space-Track objects.</li>
            <li>• Phase 3: Automated differential-drag station-keeping maneuver planning for conjunction avoidance.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
