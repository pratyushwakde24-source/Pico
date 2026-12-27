import { BarChart3, Flame, Globe, Leaf, Play, Radio, Snowflake, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AnalysisView from './components/AnalysisView';
import DocsView from './components/DocsView';
import OrbitGlobe, { type ReferenceLayerFlags } from './components/globe/OrbitGlobe';
import { GlobeToolbar, SimulationControls } from './components/GlobeToolbar';
import MissionAnalyticsPanel, {
  type AnalyticsTab,
} from './components/MissionAnalyticsPanel';
import MissionArchitectPanel from './components/MissionArchitectPanel';
import MissionsView from './components/MissionsView';
import TelemetryBar from './components/TelemetryBar';
import TopNavigation, { type RoutePath } from './components/TopNavigation';
import {
  DEBRIS_CATALOG_TLES,
  GROUND_STATIONS,
  HUBBLE_TLE,
  ISS_TLE,
  STARLINK_SHELL_TLES,
} from './fixtures';
import { PRESET_MISSIONS } from './fixtures/presets';
import { designConstellationMock } from './lib/ai/architect';
import { generateProposalMarkdownMock } from './lib/ai/proposal';
import { evaluateConstraints } from './lib/orbital/constraints';
import { buildConstellationFromMission } from './lib/orbital/constellation';
import { computeCoverage } from './lib/orbital/coverage';
import { computeNextGroundPass } from './lib/orbital/groundStations';
import type {
  MissionConfig,
  PropagationState,
  SavedMission,
} from './lib/orbital/types';

const STORAGE_KEY = 'orbitweaver_saved_missions_v1';
const INITIAL_EPOCH_MS = Date.UTC(2026, 11, 25, 18, 0, 0);

export default function App() {
  const [route, setRoute] = useState<RoutePath>(() => {
    const p = window.location.pathname;
    if (p === '/missions') return '/missions';
    if (p === '/analysis') return '/analysis';
    if (p === '/docs') return '/docs';
    return '/';
  });

  const navigate = useCallback((next: RoutePath) => {
    setRoute(next);
    window.history.pushState({}, '', next);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname;
      if (p === '/missions') setRoute('/missions');
      else if (p === '/analysis') setRoute('/analysis');
      else if (p === '/docs') setRoute('/docs');
      else setRoute('/');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Detect live Gemini vs local deterministic Mock mode
  const [aiMode, setAiMode] = useState<'live' | 'mock'>('mock');
  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.aiMode === 'live') setAiMode('live');
      })
      .catch(() => setAiMode('mock'));
  }, []);

  // Saved mission library (localStorage)
  const [savedMissions, setSavedMissions] = useState<SavedMission[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedMission[]) : [];
    } catch {
      return [];
    }
  });

  const persistMissions = (next: SavedMission[]) => {
    setSavedMissions(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  // Active mission state (Amazon Deforestation Watch default)
  const [config, setConfig] = useState<MissionConfig>(PRESET_MISSIONS[0].config);
  const [draftConfig, setDraftConfig] = useState<MissionConfig>(PRESET_MISSIONS[0].config);
  const [goalInput, setGoalInput] = useState<string>(PRESET_MISSIONS[0].config.goal);
  const [leftMode, setLeftMode] = useState<'architect' | 'configure'>('architect');
  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('overview');
  const [mobilePane, setMobilePane] = useState<'architect' | 'globe' | 'analytics'>('globe');
  const [isDesigning, setIsDesigning] = useState(false);
  const [designError, setDesignError] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Layer toggles
  const [layers, setLayers] = useState<ReferenceLayerFlags>({
    orbits: true,
    iss: false,
    hubble: false,
    starlink: false,
    debris: false,
    groundTracks: false,
    swaths: true,
    groundStations: true,
  });

  // Simulation playback & camera controls
  const [isPlaying, setIsPlaying] = useState(true);
  const [timeWarp, setTimeWarp] = useState(30);
  const [simTimeMs, setSimTimeMs] = useState(INITIAL_EPOCH_MS);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [cameraZoomCmd, setCameraZoomCmd] = useState<{ nonce: number; factor: number }>({
    nonce: 0,
    factor: 1,
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const globeStageRef = useRef<HTMLElement | null>(null);

  // UTC clock
  const [utcClock, setUtcClock] = useState(() => new Date().toISOString().slice(11, 19));
  useEffect(() => {
    const id = window.setInterval(() => {
      setUtcClock(new Date().toISOString().slice(11, 19));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Fullscreen listener + Escape to exit expanded fallback
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleToggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => setIsExpanded(false));
      return;
    }
    if (isExpanded) {
      setIsExpanded(false);
      return;
    }
    const el = globeStageRef.current;
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => setIsExpanded(true));
    } else {
      setIsExpanded(true);
    }
  };

  // Selection & live telemetry
  const [selectedName, setSelectedName] = useState<string>('');
  const [selectedSatId, setSelectedSatId] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<{
    selectedState: PropagationState | null;
    activeContactCount: number;
    fps: number;
  }>({ selectedState: null, activeContactCount: 0, fps: 60 });

  // Build real SGP4 constellation TLEs
  const constellationTles = useMemo(
    () => buildConstellationFromMission(config, new Date(INITIAL_EPOCH_MS)),
    [config]
  );

  useEffect(() => {
    if (
      !selectedSatId ||
      (!constellationTles.some((t) => t.id === selectedSatId) &&
        selectedSatId !== ISS_TLE.id &&
        selectedSatId !== HUBBLE_TLE.id)
    ) {
      if (constellationTles.length > 0) {
        setSelectedSatId(constellationTles[0].id);
        setSelectedName(constellationTles[0].name);
      }
    }
  }, [constellationTles, selectedSatId]);

  // Real 24h coverage & timeline forecast
  const coverage = useMemo(
    () =>
      computeCoverage(constellationTles, config.altitude, config.sensorFOV, {
        durationHours: 24,
        sampleStepSec: 240,
        cellSizeDeg: 10,
        startDate: new Date(INITIAL_EPOCH_MS),
      }),
    [constellationTles, config.altitude, config.sensorFOV]
  );

  // Real aerospace constraint report & 72h debris conjunction screening
  const constraints = useMemo(
    () =>
      evaluateConstraints(
        config,
        constellationTles,
        DEBRIS_CATALOG_TLES,
        new Date(INITIAL_EPOCH_MS)
      ),
    [config, constellationTles]
  );

  // Target region highlight & dynamic thematic icon on globe
  const targetRegion: 'amazon' | 'polar' | 'none' = useMemo(() => {
    const text = `${config.name} ${config.goal}`.toLowerCase();
    if (/amazon|deforest|rainforest|brazil/.test(text)) return 'amazon';
    if (/polar|arctic|antarctic|ice/.test(text)) return 'polar';
    return 'none';
  }, [config.name, config.goal]);

  const missionTheme = useMemo(() => {
    const text = `${config.name} ${config.goal} ${config.payload}`.toLowerCase();
    if (/amazon|deforest|rainforest|forest|ndvi/.test(text)) {
      return {
        icon: Leaf,
        cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400',
      };
    }
    if (/polar|arctic|antarctic|ice|albedo|glacier/.test(text)) {
      return {
        icon: Snowflake,
        cls: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
      };
    }
    if (/wildfire|fire|thermal|hotspot/.test(text)) {
      return {
        icon: Flame,
        cls: 'border-amber-500/35 bg-amber-500/12 text-amber-400',
      };
    }
    if (/iot|lora|relay|comms|radio|maritime/.test(text)) {
      return {
        icon: Radio,
        cls: 'border-violet-500/35 bg-violet-500/12 text-violet-300',
      };
    }
    return {
      icon: Globe,
      cls: 'border-sky-400/35 bg-sky-500/12 text-sky-300',
    };
  }, [config.name, config.goal, config.payload]);
  const MissionIcon = missionTheme.icon;

  // Mission proposal Markdown
  const [proposalMarkdown, setProposalMarkdown] = useState('');
  const [isGeneratingProposal, setIsGeneratingProposal] = useState(false);

  useEffect(() => {
    setProposalMarkdown(generateProposalMarkdownMock(config, coverage, constraints));
  }, [config, coverage, constraints]);

  const handleRegenerateProposal = async () => {
    setIsGeneratingProposal(true);
    try {
      const res = await fetch('/api/proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, coverage, constraints }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.markdown) setProposalMarkdown(data.markdown);
      } else {
        setProposalMarkdown(generateProposalMarkdownMock(config, coverage, constraints));
      }
    } catch {
      setProposalMarkdown(generateProposalMarkdownMock(config, coverage, constraints));
    } finally {
      setIsGeneratingProposal(false);
    }
  };

  // Next ground station pass countdown
  const nextPass = useMemo(() => {
    const tle =
      constellationTles.find((t) => t.id === selectedSatId) ||
      (selectedSatId === ISS_TLE.id ? ISS_TLE : null) ||
      (selectedSatId === HUBBLE_TLE.id ? HUBBLE_TLE : null) ||
      constellationTles[0];
    if (!tle) return null;
    return computeNextGroundPass(tle, GROUND_STATIONS, new Date(simTimeMs), 10, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [constellationTles, selectedSatId, Math.floor(simTimeMs / 20000)]);

  // Actions
  const loadMission = (next: MissionConfig) => {
    const cloned = { ...next };
    setConfig(cloned);
    setDraftConfig(cloned);
    setGoalInput(cloned.goal);
    setDesignError(null);
    setLeftMode('architect');
    navigate('/');
  };

  const handleNewMission = () => {
    const blank: MissionConfig = {
      id: `mission-${Date.now()}`,
      name: 'New LEO Mission',
      goal: '',
      orbitType: 'SSO',
      altitude: 550,
      inclination: 97.6,
      numSats: 6,
      numPlanes: 3,
      sensorFOV: 35,
      payload: 'Multispectral Optical Imager',
      massPerSat: 8,
      powerPerSat: 24,
      eccentricity: 0.0004,
      phaseFactor: 1,
    };
    setGoalInput('');
    setConfig(blank);
    setDraftConfig(blank);
    setLeftMode('architect');
    setMobilePane('architect');
    setDesignError(null);
    setIsExpanded(false);
    navigate('/');
    window.setTimeout(() => {
      document.getElementById('mission-goal')?.focus();
    }, 60);
  };

  const handleGenerate = async (overrideGoal?: string) => {
    const trimmed = (overrideGoal ?? goalInput).trim();
    if (trimmed.length < 3) {
      setDesignError('Describe your mission goal in at least a few words.');
      return;
    }
    setIsDesigning(true);
    setDesignError(null);
    try {
      const res = await fetch('/api/design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ missionGoal: trimmed }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        if (errData?.error && aiMode === 'live') {
          setDesignError(errData.error);
          return;
        }
        const fallback = designConstellationMock(trimmed);
        setConfig(fallback.config);
        setDraftConfig(fallback.config);
        return;
      }
      const data = await res.json();
      if (data?.config) {
        setConfig(data.config);
        setDraftConfig(data.config);
      }
    } catch {
      const fallback = designConstellationMock(trimmed);
      setConfig(fallback.config);
      setDraftConfig(fallback.config);
    } finally {
      setIsDesigning(false);
    }
  };

  const handleApplyDraft = () => {
    const updated: MissionConfig = {
      ...draftConfig,
      numPlanes: Math.max(1, Math.min(draftConfig.numPlanes, draftConfig.numSats)),
    };
    setConfig(updated);
    setDraftConfig(updated);
  };

  const handleResetDraft = () => {
    setDraftConfig({ ...config });
  };

  const handleSaveCurrentMission = () => {
    const entry: SavedMission = {
      ...config,
      id: config.id.startsWith('preset-') ? `saved-${Date.now()}` : config.id,
      savedAt: new Date().toISOString(),
      coveragePct: coverage.globalCoveragePct,
      avgRevisitHours: coverage.avgRevisitHours,
      riskScore: constraints.debris.riskScore,
    };
    persistMissions([entry, ...savedMissions.filter((m) => m.id !== entry.id)]);
    setSaveToast(`Saved "${config.name}"`);
    window.setTimeout(() => setSaveToast(null), 2200);
  };

  const handleDeleteMission = (id: string) => {
    persistMissions(savedMissions.filter((m) => m.id !== id));
  };

  const toggleLayer = (key: keyof ReferenceLayerFlags) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectGlobeObject = useCallback(
    (sel: { type: 'satellite' | 'station'; id: string; name: string }) => {
      if (sel.type === 'satellite') {
        setSelectedSatId(sel.id);
        setSelectedName(sel.name);
      } else {
        setSelectedName(`Station · ${sel.name}`);
      }
    },
    []
  );

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden ow-cosmic-bg text-slate-100">
      <TopNavigation
        route={route}
        onNavigate={(next) => {
          setIsExpanded(false);
          navigate(next);
        }}
        aiMode={aiMode}
        utcClock={utcClock}
        isPlaying={isPlaying}
        onLoadPreset={(next) => {
          loadMission(next);
          setMobilePane('globe');
        }}
        onNewMission={handleNewMission}
        onOpenAlert={(kind) => {
          setIsExpanded(false);
          navigate('/');
          if (kind === 'validation') {
            setLeftMode('configure');
            setMobilePane('architect');
          } else {
            setAnalyticsTab('constraints');
            setMobilePane('analytics');
          }
        }}
        conjunctions={constraints.debris.conjunctions}
        validation={constraints.validation}
      />

      {/* Mobile Workbench Pane Switcher (hidden on desktop lg+) */}
      {route === '/' && !isExpanded && (
        <div className="flex shrink-0 items-center justify-center border-b border-violet-300/10 bg-[#060919]/95 px-3 py-1.5 lg:hidden">
          <div className="grid w-full max-w-md grid-cols-3 gap-1 rounded-xl border border-white/8 bg-[#0b1024] p-1">
            {([
              { key: 'architect', label: 'Architect', icon: Sparkles },
              { key: 'globe', label: '3D Globe', icon: Globe },
              { key: 'analytics', label: 'Analytics', icon: BarChart3 },
            ] as const).map(({ key, label, icon: Icon }) => {
              const active = mobilePane === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMobilePane(key)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'ow-btn-violet text-white'
                      : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <main className="relative flex-1 min-h-0 overflow-hidden">
        {route === '/missions' && (
          <MissionsView
            currentConfig={config}
            savedMissions={savedMissions}
            saveToast={saveToast}
            onLoadMission={(next) => {
              loadMission(next);
              setMobilePane('globe');
            }}
            onSaveCurrent={handleSaveCurrentMission}
            onDeleteMission={handleDeleteMission}
          />
        )}

        {route === '/analysis' && (
          <AnalysisView
            config={config}
            coverage={coverage}
            constraints={constraints}
          />
        )}

        {route === '/docs' && <DocsView />}

        {route === '/' && (
          <div className="flex h-full w-full flex-col overflow-hidden lg:flex-row">
            {/* LEFT PANEL — AI Mission Architect & Generated Mission */}
            <aside
              className={
                isExpanded
                  ? 'hidden'
                  : `h-full w-full shrink-0 lg:w-[310px] xl:w-[332px] ${
                      mobilePane === 'architect' ? 'block' : 'hidden lg:block'
                    }`
              }
            >
              <MissionArchitectPanel
                mode={leftMode}
                onModeChange={setLeftMode}
                config={config}
                draftConfig={draftConfig}
                onDraftChange={setDraftConfig}
                onApplyDraft={handleApplyDraft}
                onResetDraft={handleResetDraft}
                coverage={coverage}
                validation={constraints.validation}
                goalInput={goalInput}
                onGoalInputChange={setGoalInput}
                onGenerate={handleGenerate}
                isDesigning={isDesigning}
                designError={designError}
                onSaveMission={handleSaveCurrentMission}
                saveToast={saveToast}
                layers={layers}
                onToggleLayer={toggleLayer}
                debrisCount={DEBRIS_CATALOG_TLES.length}
                aiMode={aiMode}
                onViewGlobe={() => setMobilePane('globe')}
              />
            </aside>

            {/* CENTER — Hero 3D Earth Visualization */}
            <section
              ref={globeStageRef}
              className={`overflow-hidden ${
                isExpanded
                  ? 'fixed inset-0 z-50 h-[100dvh] w-screen bg-[#03050e]'
                  : `relative h-full flex-1 min-w-0 ${mobilePane !== 'globe' ? 'hidden lg:block' : 'block'}`
              }`}
            >
              {/* Mission Header Overlay (Top-left of Globe Stage) */}
              <div className="pointer-events-none absolute left-3 sm:left-4 top-3 sm:top-3.5 z-20 flex max-w-[calc(100%-122px)] sm:max-w-[calc(100%-190px)] items-center gap-2 sm:gap-3">
                <div className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border ${missionTheme.cls}`}>
                  <MissionIcon className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-sm sm:text-lg font-bold tracking-tight text-slate-50 leading-tight drop-shadow">
                    {config.name}
                  </h1>
                  <div className="ow-tabular mt-0.5 truncate text-[10px] sm:text-[11px] text-slate-300/90">
                    {config.numSats} Sats
                    <span className="mx-1.5 sm:mx-2 text-slate-500">|</span>
                    {config.altitude} km
                    <span className="hidden sm:inline">
                      <span className="mx-2 text-slate-500">|</span>
                      {config.orbitType} ({config.inclination.toFixed(1)}°)
                    </span>
                  </div>
                </div>
              </div>

              {/* Simulation Status Toggle Pill (Top-right of Globe Stage) */}
              <button
                type="button"
                onClick={() => setIsPlaying((v) => !v)}
                className={`absolute right-3 sm:right-4 top-3.5 sm:top-4 z-20 inline-flex items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-1 text-[10.5px] sm:text-[11px] font-semibold transition-all cursor-pointer ${
                  isPlaying
                    ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-amber-500/45 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                }`}
              >
                <Play className={`h-3 w-3 ${isPlaying ? 'fill-emerald-400' : ''}`} />
                <span className="sm:hidden">{isPlaying ? 'Running' : 'Paused'}</span>
                <span className="hidden sm:inline">
                  {isPlaying ? 'Simulation Running' : 'Simulation Paused'}
                </span>
              </button>

              {/* Real Interactive 3D Globe */}
              <OrbitGlobe
                constellationTles={constellationTles}
                issTle={ISS_TLE}
                hubbleTle={HUBBLE_TLE}
                starlinkTles={STARLINK_SHELL_TLES}
                debrisTles={DEBRIS_CATALOG_TLES}
                groundStations={GROUND_STATIONS}
                conjunctions={constraints.debris.conjunctions}
                layers={layers}
                sensorFOV={config.sensorFOV}
                simTimeMs={simTimeMs}
                isPlaying={isPlaying}
                timeWarp={timeWarp}
                selectedSatId={selectedSatId}
                cameraResetNonce={cameraResetNonce}
                cameraZoomCmd={cameraZoomCmd}
                targetRegion={targetRegion}
                onSelectObject={handleSelectGlobeObject}
                onSimTimeTick={setSimTimeMs}
                onTelemetrySample={setTelemetry}
              />

              {/* Floating Right Toolbar & Bottom-Left Layer Checkboxes */}
              <GlobeToolbar
                layers={layers}
                onToggleLayer={toggleLayer}
                onResetCamera={() => setCameraResetNonce((n) => n + 1)}
                onZoomIn={() =>
                  setCameraZoomCmd((c) => ({ nonce: c.nonce + 1, factor: 0.8 }))
                }
                onZoomOut={() =>
                  setCameraZoomCmd((c) => ({ nonce: c.nonce + 1, factor: 1.25 }))
                }
                onToggleFullscreen={handleToggleFullscreen}
                isFullscreen={isFullscreen || isExpanded}
                onToggleConfigure={() => {
                  setIsExpanded(false);
                  setLeftMode((m) => (m === 'configure' ? 'architect' : 'configure'));
                  setMobilePane('architect');
                }}
                isConfigureOpen={leftMode === 'configure'}
                debrisCount={DEBRIS_CATALOG_TLES.length}
              />

              {/* Bottom-Center Simulation Controls */}
              <SimulationControls
                isPlaying={isPlaying}
                onTogglePlay={() => setIsPlaying((v) => !v)}
                timeWarp={timeWarp}
                onChangeWarp={setTimeWarp}
                onResetCamera={() => setCameraResetNonce((n) => n + 1)}
              />
            </section>

            {/* RIGHT PANEL — Mission Analytics */}
            <aside
              className={
                isExpanded
                  ? 'hidden'
                  : `h-full w-full shrink-0 lg:w-[390px] xl:w-[420px] ${
                      mobilePane === 'analytics' ? 'block' : 'hidden lg:block'
                    }`
              }
            >
              <MissionAnalyticsPanel
                activeTab={analyticsTab}
                onTabChange={setAnalyticsTab}
                config={config}
                constellationTles={constellationTles}
                groundStations={GROUND_STATIONS}
                coverage={coverage}
                constraints={constraints}
                simTimeMs={simTimeMs}
                proposalMarkdown={proposalMarkdown}
                isGeneratingProposal={isGeneratingProposal}
                onRegenerateProposal={handleRegenerateProposal}
              />
            </aside>
          </div>
        )}
      </main>

      <TelemetryBar
        selectedName={selectedName || constellationTles[0]?.name || '—'}
        selectedState={telemetry.selectedState}
        fallbackAltitude={config.altitude}
        fallbackVelocity={constraints.orbitalVelocityKmS}
        orbitalPeriodMin={constraints.orbitalPeriodMin}
        nextPass={nextPass}
        debrisAlertCount={constraints.debris.conjunctions.length}
        criticalCount={constraints.debris.criticalCount}
        onInspectCoverage={() => {
          setIsExpanded(false);
          navigate('/');
          setAnalyticsTab('coverage');
          setMobilePane('analytics');
        }}
        onInspectAlerts={() => {
          setIsExpanded(false);
          navigate('/analysis');
        }}
      />
    </div>
  );
}
