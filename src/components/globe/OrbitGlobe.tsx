import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { computeSwathHalfAngleRad } from '../../lib/orbital/coverage';
import { computeActiveContacts } from '../../lib/orbital/groundStations';
import {
  createSatRec,
  geodeticToScene,
  getOrbitPath,
  getSatRecPeriodMin,
  getSunDirectionScene,
  propagateSgp4,
} from '../../lib/orbital/sgp4';
import type {
  ConjunctionEvent,
  GroundStation,
  PropagationState,
  TleRecord,
} from '../../lib/orbital/types';
import { createEarthTextures } from './earthTextures';
import {
  createAtmosphereMaterial,
  createEarthShaderMaterial,
  createGlowSpriteTexture,
  createStarfield,
} from './shaders';

export interface ReferenceLayerFlags {
  orbits: boolean;
  iss: boolean;
  hubble: boolean;
  starlink: boolean;
  debris: boolean;
  groundTracks: boolean;
  swaths: boolean;
  groundStations: boolean;
}

export interface OrbitGlobeProps {
  constellationTles: TleRecord[];
  issTle: TleRecord;
  hubbleTle: TleRecord;
  starlinkTles: TleRecord[];
  debrisTles: TleRecord[];
  groundStations: GroundStation[];
  conjunctions: ConjunctionEvent[];
  layers: ReferenceLayerFlags;
  sensorFOV: number;
  simTimeMs: number;
  isPlaying: boolean;
  timeWarp: number;
  selectedSatId: string | null;
  cameraResetNonce: number;
  cameraZoomCmd?: { nonce: number; factor: number };
  targetRegion?: 'amazon' | 'polar' | 'none';
  onSelectObject: (selection: {
    type: 'satellite' | 'station';
    id: string;
    name: string;
  }) => void;
  onSimTimeTick: (newSimTimeMs: number) => void;
  onTelemetrySample: (sample: {
    selectedState: PropagationState | null;
    activeContactCount: number;
    fps: number;
  }) => void;
}

// Module-scope reusable math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();

function buildFovCircleLine(halfAngleRad: number, segments = 40): THREE.BufferGeometry {
  const pts: number[] = [];
  const r = 1.006;
  const sinA = Math.sin(halfAngleRad);
  const cosA = Math.cos(halfAngleRad);
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push(r * sinA * Math.cos(theta), r * cosA, r * sinA * Math.sin(theta));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function buildFootprintDisc(halfAngleRad: number, segments = 40): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const r = 1.005;
  positions.push(0, r, 0);
  const sinA = Math.sin(halfAngleRad);
  const cosA = Math.cos(halfAngleRad);
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    positions.push(r * sinA * Math.cos(theta), r * cosA, r * sinA * Math.sin(theta));
    if (i > 0) {
      indices.push(0, i, i + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export default function OrbitGlobe(props: OrbitGlobeProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef<OrbitGlobeProps>(props);
  propsRef.current = props;

  // Refs for dynamic Three.js groups rebuilt when props change
  const rebuildConstellationRef = useRef<(() => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const zoomCameraRef = useRef<((factor: number) => void) | null>(null);
  const regionHighlightRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (headless SwiftShader / llvmpipe / WARP)
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x040610, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Procedural studio environment map for metallic satellite accents
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 220);
    // Heroic framing showcasing Americas & Amazon Basin across the illuminated terminator
    const defaultCamPos = new THREE.Vector3(1.55, 0.35, 2.38);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = 1.28;
    controls.maxDistance = 8.5;
    controls.autoRotate = !isSoftwareGl;
    controls.autoRotateSpeed = 0.25;

    // Camera fly-to target state
    let flyToTarget: THREE.Vector3 | null = null;
    controls.addEventListener('start', () => {
      flyToTarget = null;
      controls.autoRotate = false;
    });

    // Subtle directional/hemi lighting for 3D ground station markers and satellite bus
    const hemiLight = new THREE.HemisphereLight('#8cb4f5', '#0f172a', 0.9);
    scene.add(hemiLight);
    const sunLight = new THREE.DirectionalLight('#fff5e4', 2.0);
    scene.add(sunLight);

    // Starfield
    const starfield = createStarfield(10000);
    scene.add(starfield.points);

    // Procedural Earth textures (using bundled world-atlas TopoJSON)
    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const earthTextures = createEarthTextures(maxAniso);
    const sunVec = getSunDirectionScene(new Date(propsRef.current.simTimeMs));
    const sunDirThree = new THREE.Vector3(sunVec.x, sunVec.y, sunVec.z).normalize();
    sunLight.position.copy(sunDirThree).multiplyScalar(12);

    const earthGeo = new THREE.SphereGeometry(1, 72, 48);
    const earthMat = createEarthShaderMaterial(
      earthTextures.dayMap,
      earthTextures.nightMap,
      earthTextures.specularMap,
      sunDirThree
    );
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    scene.add(earthMesh);

    // Subtle semi-transparent rotating cloud layer
    const cloudGeo = new THREE.SphereGeometry(1.008, 48, 32);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: earthTextures.cloudMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    scene.add(cloudMesh);

    // Outer Fresnel atmosphere glow
    const atmosGeo = new THREE.SphereGeometry(1.16, 48, 32);
    const atmosMat = createAtmosphereMaterial(sunDirThree);
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
    scene.add(atmosMesh);

    // Subtle emerald target region indicator ring (Amazon Basin)
    const amazonOutlineCoords: Array<[number, number]> = [
      [-70, 2], [-64, 5], [-52, 2], [-48, -3], [-50, -11], [-58, -15],
      [-65, -13], [-71, -9], [-76, -3], [-74, 1], [-70, 2],
    ];
    const regionGroup = new THREE.Group();
    const regionPts: number[] = [];
    for (const [lon, lat] of amazonOutlineCoords) {
      const p = geodeticToScene(lat, lon, 14);
      regionPts.push(p.x, p.y, p.z);
    }
    const regionGeo = new THREE.BufferGeometry();
    regionGeo.setAttribute('position', new THREE.Float32BufferAttribute(regionPts, 3));
    const regionLine = new THREE.Line(
      regionGeo,
      new THREE.LineBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.78 })
    );
    regionGroup.add(regionLine);
    regionGroup.visible = propsRef.current.targetRegion === 'amazon';
    scene.add(regionGroup);
    regionHighlightRef.current = regionGroup;

    // Subtle equatorial reference ring
    const eqPts: number[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      eqPts.push(Math.cos(a) * 1.003, 0, Math.sin(a) * 1.003);
    }
    const eqGeo = new THREE.BufferGeometry();
    eqGeo.setAttribute('position', new THREE.Float32BufferAttribute(eqPts, 3));
    const eqLine = new THREE.Line(
      eqGeo,
      new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.14 })
    );
    scene.add(eqLine);

    const glowTexture = createGlowSpriteTexture();

    // Dynamic groups
    const constellationGroup = new THREE.Group();
    scene.add(constellationGroup);
    const referenceGroup = new THREE.Group();
    scene.add(referenceGroup);
    const stationGroup = new THREE.Group();
    scene.add(stationGroup);
    const contactLinesGroup = new THREE.Group();
    scene.add(contactLinesGroup);
    const conjunctionLinesGroup = new THREE.Group();
    scene.add(conjunctionLinesGroup);

    // Debris InstancedMesh (200 red tiny points)
    const debrisGeo = new THREE.IcosahedronGeometry(0.0085, 0);
    const debrisMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.85,
    });
    const maxDebris = Math.max(1, propsRef.current.debrisTles.length);
    const debrisInstanced = new THREE.InstancedMesh(debrisGeo, debrisMat, maxDebris);
    debrisInstanced.frustumCulled = false;
    scene.add(debrisInstanced);

    // Starlink InstancedMesh (10 gray-blue satellites)
    const starlinkGeo = new THREE.OctahedronGeometry(0.011, 0);
    const starlinkMat = new THREE.MeshBasicMaterial({ color: '#94a3b8' });
    const maxStarlink = Math.max(1, propsRef.current.starlinkTles.length);
    const starlinkInstanced = new THREE.InstancedMesh(starlinkGeo, starlinkMat, maxStarlink);
    starlinkInstanced.frustumCulled = false;
    scene.add(starlinkInstanced);

    // Cache satrecs for reference objects
    const issRec = createSatRec(propsRef.current.issTle);
    const hubbleRec = createSatRec(propsRef.current.hubbleTle);
    const starlinkRecs = propsRef.current.starlinkTles.map((t) => ({
      tle: t,
      satrec: createSatRec(t),
    }));
    const debrisRecs = propsRef.current.debrisTles.map((t) => ({
      tle: t,
      satrec: createSatRec(t),
    }));

    // Build clickable ground station pyramids
    const stationPyramids: Array<{
      station: GroundStation;
      mesh: THREE.Mesh;
      ring: THREE.Mesh;
    }> = [];
    const pyramidGeo = new THREE.ConeGeometry(0.014, 0.032, 4);
    const ringGeo = new THREE.RingGeometry(0.018, 0.026, 20);
    ringGeo.rotateX(-Math.PI / 2);

    for (const st of propsRef.current.groundStations) {
      const p = geodeticToScene(st.lat, st.lon, 0);
      const pos = new THREE.Vector3(p.x, p.y, p.z);
      const normal = pos.clone().normalize();
      const mat = new THREE.MeshBasicMaterial({ color: '#10b981' });
      const mesh = new THREE.Mesh(pyramidGeo, mat);
      mesh.position.copy(pos).addScaledVector(normal, 0.014);
      mesh.quaternion.setFromUnitVectors(_up, normal);
      mesh.userData = { pickType: 'station', id: st.id, name: st.name };
      stationGroup.add(mesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#10b981',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(pos).addScaledVector(normal, 0.005);
      ring.quaternion.setFromUnitVectors(_up, normal);
      stationGroup.add(ring);

      stationPyramids.push({ station: st, mesh, ring });
    }

    // Build ISS & Hubble hero sprites + orbits
    function buildRefOrbit(
      tle: TleRecord,
      satrec: ReturnType<typeof createSatRec>,
      color: string,
      size: number
    ) {
      const group = new THREE.Group();
      const period = getSatRecPeriodMin(satrec);
      const samples = getOrbitPath(satrec, new Date(propsRef.current.simTimeMs), period, 96, 0.5, 0.5);
      const posArr = new Float32Array(samples.length * 3);
      const colArr = new Float32Array(samples.length * 3);
      const baseColor = new THREE.Color(color);
      samples.forEach((pt, i) => {
        posArr[i * 3] = pt.scenePos.x;
        posArr[i * 3 + 1] = pt.scenePos.y;
        posArr[i * 3 + 2] = pt.scenePos.z;
        const fade = 0.25 + 0.55 * (1 - Math.abs(pt.fraction));
        colArr[i * 3] = baseColor.r * fade;
        colArr[i * 3 + 1] = baseColor.g * fade;
        colArr[i * 3 + 2] = baseColor.b * fade;
      });
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      lineGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72 })
      );
      group.add(line);

      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture,
          color,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sprite.scale.setScalar(size);
      sprite.userData = { pickType: 'satellite', id: tle.id, name: tle.name };
      group.add(sprite);

      return { group, sprite, line, satrec, tle };
    }

    const issObj = buildRefOrbit(propsRef.current.issTle, issRec, '#f8fafc', 0.095);
    const hubbleObj = buildRefOrbit(propsRef.current.hubbleTle, hubbleRec, '#06b6d4', 0.085);
    referenceGroup.add(issObj.group, hubbleObj.group);

    // Pre-build Starlink subtle orbit rings
    const starlinkOrbitLines: THREE.Line[] = [];
    for (const st of starlinkRecs) {
      const samples = getOrbitPath(st.satrec, new Date(propsRef.current.simTimeMs), 95, 64, 0.5, 0.5);
      const pts: number[] = [];
      for (const s of samples) pts.push(s.scenePos.x, s.scenePos.y, s.scenePos.z);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const l = new THREE.Line(
        g,
        new THREE.LineBasicMaterial({ color: '#64748b', transparent: true, opacity: 0.22 })
      );
      starlinkOrbitLines.push(l);
      referenceGroup.add(l);
    }

    // Active constellation runtime objects
    interface ConstellationVisual {
      tle: TleRecord;
      satrec: ReturnType<typeof createSatRec>;
      satGroup: THREE.Group;
      sprite: THREE.Sprite;
      orbitLine: THREE.Line;
      groundTrackLine: THREE.Line;
      coneMesh: THREE.Mesh;
      footprintDisc: THREE.Mesh;
      footprintRing: THREE.Line;
      lastState: PropagationState | null;
    }

    let constellationVisuals: ConstellationVisual[] = [];
    let currentConjunctionLines: THREE.Line[] = [];
    let currentContactLines: THREE.Line[] = [];

    const clearGroup = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      }
    };

    const rebuildConstellation = () => {
      // Dispose previous visuals cleanly
      for (const v of constellationVisuals) {
        constellationGroup.remove(v.satGroup, v.orbitLine, v.groundTrackLine, v.coneMesh, v.footprintDisc, v.footprintRing);
        v.orbitLine.geometry.dispose();
        (v.orbitLine.material as THREE.Material).dispose();
        v.groundTrackLine.geometry.dispose();
        (v.groundTrackLine.material as THREE.Material).dispose();
        v.coneMesh.geometry.dispose();
        (v.coneMesh.material as THREE.Material).dispose();
        v.footprintDisc.geometry.dispose();
        (v.footprintDisc.material as THREE.Material).dispose();
        v.footprintRing.geometry.dispose();
        (v.footprintRing.material as THREE.Material).dispose();
        v.sprite.material.dispose();
      }
      constellationVisuals = [];

      const { constellationTles, sensorFOV, simTimeMs } = propsRef.current;
      const now = new Date(simTimeMs);
      const blueBase = new THREE.Color('#38bdf8');
      const violetHighlight = new THREE.Color('#a855f7');

      for (const tle of constellationTles) {
        const satrec = createSatRec(tle);
        const period = getSatRecPeriodMin(satrec);
        const samples = getOrbitPath(satrec, now, period, 108, 0.5, 0.5);
        const planeTone = (tle.planeIndex ?? 0) % 2 === 0 ? blueBase : violetHighlight;
        const planeAlt = (tle.planeIndex ?? 0) % 2 === 0 ? violetHighlight : blueBase;

        // Orbit path with luminous electric-blue to violet gradient
        const orbPos = new Float32Array(samples.length * 3);
        const orbCol = new Float32Array(samples.length * 3);
        const gtPts: number[] = [];

        samples.forEach((pt, idx) => {
          orbPos[idx * 3] = pt.scenePos.x;
          orbPos[idx * 3 + 1] = pt.scenePos.y;
          orbPos[idx * 3 + 2] = pt.scenePos.z;
          const intensity = 0.34 + 0.66 * Math.pow(1 - Math.abs(pt.fraction), 1.15);
          const col = _vec3A;
          const mix = planeTone.clone().lerp(planeAlt, (pt.fraction + 1) * 0.45);
          col.set(mix.r * intensity, mix.g * intensity, mix.b * intensity);
          orbCol[idx * 3] = col.x;
          orbCol[idx * 3 + 1] = col.y;
          orbCol[idx * 3 + 2] = col.z;

          // Break ground track across antimeridian jumps
          if (idx > 0 && Math.abs(pt.geodetic.lon - samples[idx - 1].geodetic.lon) < 90) {
            gtPts.push(
              samples[idx - 1].surfacePos.x,
              samples[idx - 1].surfacePos.y,
              samples[idx - 1].surfacePos.z,
              pt.surfacePos.x,
              pt.surfacePos.y,
              pt.surfacePos.z
            );
          }
        });

        const orbGeo = new THREE.BufferGeometry();
        orbGeo.setAttribute('position', new THREE.BufferAttribute(orbPos, 3));
        orbGeo.setAttribute('color', new THREE.BufferAttribute(orbCol, 3));
        const orbitLine = new THREE.Line(
          orbGeo,
          new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.88,
          })
        );
        constellationGroup.add(orbitLine);

        const gtGeo = new THREE.BufferGeometry();
        gtGeo.setAttribute('position', new THREE.Float32BufferAttribute(gtPts, 3));
        const groundTrackLine = new THREE.Line(
          gtGeo,
          new THREE.LineDashedMaterial({
            color: '#93c5fd',
            transparent: true,
            opacity: 0.38,
            dashSize: 0.032,
            gapSize: 0.022,
          })
        );
        groundTrackLine.computeLineDistances();
        constellationGroup.add(groundTrackLine);

        // Detailed composite satellite model (silver bus + gold foil cap + crisp solar wings + glow sprite)
        const satGroup = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.024, 0.02, 0.032),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.22 })
        );
        const goldCap = new THREE.Mesh(
          new THREE.BoxGeometry(0.02, 0.008, 0.024),
          new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.9, roughness: 0.25 })
        );
        goldCap.position.y = 0.011;
        const panelMat = new THREE.MeshStandardMaterial({
          color: '#2563eb',
          emissive: '#3b82f6',
          emissiveIntensity: 0.72,
          metalness: 0.65,
          roughness: 0.18,
        });
        const frameMat = new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          metalness: 0.8,
          roughness: 0.3,
        });
        const leftPanel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.004, 0.026), panelMat);
        leftPanel.position.x = -0.052;
        const rightPanel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.004, 0.026), panelMat);
        rightPanel.position.x = 0.052;
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.003, 0.004), frameMat);
        satGroup.add(body, goldCap, boom, leftPanel, rightPanel);

        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTexture,
            color: '#93c5fd',
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        sprite.scale.setScalar(0.11);
        sprite.userData = { pickType: 'satellite', id: tle.id, name: tle.name };
        body.userData = { pickType: 'satellite', id: tle.id, name: tle.name };
        leftPanel.userData = { pickType: 'satellite', id: tle.id, name: tle.name };
        rightPanel.userData = { pickType: 'satellite', id: tle.id, name: tle.name };
        satGroup.add(sprite);
        constellationGroup.add(satGroup);

        // Sensor FOV cone mesh (from sat to Earth surface)
        const state0 = propagateSgp4(satrec, now, tle.id);
        const alt0 = state0.valid ? state0.geodetic.alt : 550;
        const halfAngle = computeSwathHalfAngleRad(alt0, sensorFOV);
        const footprintR = Math.sin(halfAngle) * 1.0;
        const coneHeight = Math.max(0.05, 1 + alt0 / 6378.137 - Math.cos(halfAngle));

        const coneGeo = new THREE.ConeGeometry(footprintR, coneHeight, 28, 1, true);
        // Apex at origin, base pointing -Y toward Earth
        coneGeo.translate(0, -coneHeight / 2, 0);
        const coneMat = new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0.085,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const coneMesh = new THREE.Mesh(coneGeo, coneMat);
        constellationGroup.add(coneMesh);

        // Amber ground swath disc + border ring
        const footprintDisc = new THREE.Mesh(
          buildFootprintDisc(halfAngle, 36),
          new THREE.MeshBasicMaterial({
            color: '#f59e0b',
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        constellationGroup.add(footprintDisc);

        const footprintRing = new THREE.Line(
          buildFovCircleLine(halfAngle, 36),
          new THREE.LineBasicMaterial({
            color: '#fbbf24',
            transparent: true,
            opacity: 0.55,
          })
        );
        constellationGroup.add(footprintRing);

        constellationVisuals.push({
          tle,
          satrec,
          satGroup,
          sprite,
          orbitLine,
          groundTrackLine,
          coneMesh,
          footprintDisc,
          footprintRing,
          lastState: state0.valid ? state0 : null,
        });
      }
    };

    rebuildConstellationRef.current = rebuildConstellation;
    rebuildConstellation();

    resetCameraRef.current = () => {
      flyToTarget = defaultCamPos.clone();
    };

    zoomCameraRef.current = (factor: number) => {
      const currentLen = camera.position.length();
      const targetLen = Math.max(controls.minDistance, Math.min(controls.maxDistance, currentLen * factor));
      flyToTarget = camera.position.clone().normalize().multiplyScalar(targetLen);
    };

    // Raycasting for satellite / ground station click selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const pickables: THREE.Object3D[] = [
        ...constellationVisuals.map((v) => v.sprite),
        ...stationPyramids.map((s) => s.mesh),
      ];
      if (propsRef.current.layers.iss) pickables.push(issObj.sprite);
      if (propsRef.current.layers.hubble) pickables.push(hubbleObj.sprite);

      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0) {
        const hit = hits[0].object;
        const { pickType, id, name } = hit.userData as {
          pickType: 'satellite' | 'station';
          id: string;
          name: string;
        };
        if (pickType && id) {
          propsRef.current.onSelectObject({ type: pickType, id, name });
          const worldPos = new THREE.Vector3();
          hit.getWorldPosition(worldPos);
          flyToTarget = worldPos.normalize().multiplyScalar(2.65);
          controls.autoRotate = false;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // Simulation loop state
    let frameId = 0;
    let simMs = propsRef.current.simTimeMs;
    let lastPerf = performance.now();
    let lastPropMs = 0;
    let lastUiReportMs = 0;
    let frameCount = 0;
    let fpsTimer = performance.now();
    let currentFps = 60;
    let disposed = false;

    const propagateAll = (date: Date) => {
      const { layers, selectedSatId, conjunctions, groundStations } = propsRef.current;

      // Update sun terminator direction
      const sv = getSunDirectionScene(date);
      sunDirThree.set(sv.x, sv.y, sv.z).normalize();
      earthMat.uniforms.sunDirection.value.copy(sunDirThree);
      atmosMat.uniforms.sunDirection.value.copy(sunDirThree);
      sunLight.position.copy(sunDirThree).multiplyScalar(12);

      // Show/hide reference layers
      issObj.group.visible = layers.iss;
      hubbleObj.group.visible = layers.hubble;
      starlinkInstanced.visible = layers.starlink;
      starlinkOrbitLines.forEach((l) => (l.visible = layers.starlink));
      debrisInstanced.visible = layers.debris;
      stationGroup.visible = layers.groundStations;
      contactLinesGroup.visible = layers.groundStations;
      conjunctionLinesGroup.visible = layers.debris;

      const activeStates: Array<{
        id: string;
        ecfPosition: { x: number; y: number; z: number };
        scenePos: { x: number; y: number; z: number };
        valid: boolean;
      }> = [];
      let selectedState: PropagationState | null = null;

      // Constellation satellites
      for (const v of constellationVisuals) {
        const st = propagateSgp4(v.satrec, date, v.tle.id);
        v.lastState = st.valid ? st : null;
        if (!st.valid) continue;

        activeStates.push({
          id: v.tle.id,
          ecfPosition: st.ecfPosition,
          scenePos: st.scenePos,
          valid: true,
        });
        if (selectedSatId === v.tle.id) selectedState = st;

        _vec3A.set(st.scenePos.x, st.scenePos.y, st.scenePos.z);
        v.satGroup.position.copy(_vec3A);
        _vec3B.copy(_vec3A).normalize();
        v.satGroup.quaternion.setFromUnitVectors(_up, _vec3B);

        const isSelected = selectedSatId === v.tle.id;
        v.sprite.scale.setScalar(isSelected ? 0.14 : 0.092);
        (v.sprite.material as THREE.SpriteMaterial).color.set(
          isSelected ? '#c084fc' : '#60a5fa'
        );

        v.orbitLine.visible = layers.orbits;
        v.groundTrackLine.visible = layers.groundTracks;

        // Swath cones and surface footprint discs
        v.coneMesh.visible = layers.swaths;
        v.footprintDisc.visible = layers.swaths;
        v.footprintRing.visible = layers.swaths;
        if (layers.swaths) {
          v.coneMesh.position.copy(_vec3A);
          v.coneMesh.quaternion.setFromUnitVectors(_up, _vec3B);
          v.footprintDisc.quaternion.setFromUnitVectors(_up, _vec3B);
          v.footprintRing.quaternion.setFromUnitVectors(_up, _vec3B);
        }
      }

      // ISS & Hubble
      if (layers.iss) {
        const s = propagateSgp4(issRec, date, propsRef.current.issTle.id);
        if (s.valid) {
          issObj.sprite.position.set(s.scenePos.x, s.scenePos.y, s.scenePos.z);
          if (selectedSatId === propsRef.current.issTle.id) selectedState = s;
        }
      }
      if (layers.hubble) {
        const s = propagateSgp4(hubbleRec, date, propsRef.current.hubbleTle.id);
        if (s.valid) {
          hubbleObj.sprite.position.set(s.scenePos.x, s.scenePos.y, s.scenePos.z);
          if (selectedSatId === propsRef.current.hubbleTle.id) selectedState = s;
        }
      }

      // Starlink instanced mesh
      if (layers.starlink) {
        for (let i = 0; i < starlinkRecs.length; i++) {
          const s = propagateSgp4(starlinkRecs[i].satrec, date, starlinkRecs[i].tle.id);
          if (!s.valid) continue;
          _vec3A.set(s.scenePos.x, s.scenePos.y, s.scenePos.z);
          _quat.identity();
          _scale.setScalar(1);
          _mat4.compose(_vec3A, _quat, _scale);
          starlinkInstanced.setMatrixAt(i, _mat4);
        }
        starlinkInstanced.instanceMatrix.needsUpdate = true;
      }

      // Debris cloud instanced mesh
      const debrisPosMap = new Map<string, THREE.Vector3>();
      if (layers.debris) {
        for (let i = 0; i < debrisRecs.length; i++) {
          const s = propagateSgp4(debrisRecs[i].satrec, date, debrisRecs[i].tle.id);
          if (!s.valid) continue;
          _vec3A.set(s.scenePos.x, s.scenePos.y, s.scenePos.z);
          _quat.identity();
          _scale.setScalar(1);
          _mat4.compose(_vec3A, _quat, _scale);
          debrisInstanced.setMatrixAt(i, _mat4);
          if (conjunctions.some((c) => c.debrisId === debrisRecs[i].tle.id)) {
            debrisPosMap.set(debrisRecs[i].tle.id, _vec3A.clone());
          }
        }
        debrisInstanced.instanceMatrix.needsUpdate = true;

        // Draw crimson conjunction warning lines
        clearGroup(conjunctionLinesGroup);
        currentConjunctionLines = [];
        for (const c of conjunctions.slice(0, 5)) {
          const satVis = constellationVisuals.find((v) => v.tle.id === c.satId);
          const dPos = debrisPosMap.get(c.debrisId);
          if (satVis?.lastState && dPos) {
            const pts = new Float32Array([
              satVis.lastState.scenePos.x,
              satVis.lastState.scenePos.y,
              satVis.lastState.scenePos.z,
              dPos.x,
              dPos.y,
              dPos.z,
            ]);
            const lg = new THREE.BufferGeometry();
            lg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
            const line = new THREE.Line(
              lg,
              new THREE.LineBasicMaterial({
                color: c.severity === 'critical' ? '#ef4444' : '#f59e0b',
                transparent: true,
                opacity: 0.9,
              })
            );
            conjunctionLinesGroup.add(line);
            currentConjunctionLines.push(line);
          }
        }
      }

      // Ground station contacts (> 10° elevation)
      const contacts = computeActiveContacts(activeStates, groundStations, 10);
      const activeStationIds = new Set(contacts.map((c) => c.stationId));

      for (const sp of stationPyramids) {
        const active = activeStationIds.has(sp.station.id);
        (sp.mesh.material as THREE.MeshBasicMaterial).color.set(active ? '#34d399' : '#059669');
        const ringMat = sp.ring.material as THREE.MeshBasicMaterial;
        ringMat.opacity = active ? 0.85 : 0.25;
        sp.ring.scale.setScalar(active ? 1.55 : 1.0);
      }

      clearGroup(contactLinesGroup);
      currentContactLines = [];
      if (layers.groundStations && contacts.length > 0) {
        const limited = contacts.slice(0, 14);
        for (const ct of limited) {
          const stObj = stationPyramids.find((s) => s.station.id === ct.stationId);
          const satState = activeStates.find((a) => a.id === ct.satId);
          if (stObj && satState) {
            const p = geodeticToScene(stObj.station.lat, stObj.station.lon, 0);
            const pts = new Float32Array([
              p.x,
              p.y,
              p.z,
              satState.scenePos.x,
              satState.scenePos.y,
              satState.scenePos.z,
            ]);
            const lg = new THREE.BufferGeometry();
            lg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
            const line = new THREE.Line(
              lg,
              new THREE.LineBasicMaterial({
                color: '#10b981',
                transparent: true,
                opacity: 0.65,
              })
            );
            contactLinesGroup.add(line);
            currentContactLines.push(line);
          }
        }
      }

      // Push live telemetry sample back to React shell gently
      const nowPerf = performance.now();
      if (nowPerf - lastUiReportMs > 400) {
        lastUiReportMs = nowPerf;
        propsRef.current.onTelemetrySample({
          selectedState,
          activeContactCount: contacts.length,
          fps: currentFps,
        });
        propsRef.current.onSimTimeTick(simMs);
      }
    };

    // Initial synchronous propagation before first frame
    propagateAll(new Date(simMs));

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const nowPerf = performance.now();
      const dt = Math.min(0.1, (nowPerf - lastPerf) / 1000);
      lastPerf = nowPerf;

      frameCount++;
      if (nowPerf - fpsTimer >= 1000) {
        currentFps = Math.round((frameCount * 1000) / (nowPerf - fpsTimer));
        frameCount = 0;
        fpsTimer = nowPerf;
      }

      if (propsRef.current.isPlaying) {
        simMs += dt * 1000 * propsRef.current.timeWarp;
      }

      // Subtle cloud drift
      cloudMesh.rotation.y += dt * 0.008;
      starfield.update(nowPerf / 1000);

      // Smooth exponential camera fly-to
      if (flyToTarget) {
        _vec3C.copy(camera.position);
        camera.position.x = THREE.MathUtils.damp(_vec3C.x, flyToTarget.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(_vec3C.y, flyToTarget.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(_vec3C.z, flyToTarget.z, 4.5, dt);
        if (camera.position.distanceTo(flyToTarget) < 0.04) {
          flyToTarget = null;
        }
      }

      // Throttle SGP4 propagation to ~10 Hz (100 ms)
      if (nowPerf - lastPropMs >= 100) {
        lastPropMs = nowPerf;
        propagateAll(new Date(simMs));
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      clearGroup(constellationGroup);
      clearGroup(referenceGroup);
      clearGroup(stationGroup);
      clearGroup(contactLinesGroup);
      clearGroup(conjunctionLinesGroup);
      void currentConjunctionLines;
      void currentContactLines;
      starfield.dispose();
      earthTextures.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      atmosGeo.dispose();
      atmosMat.dispose();
      eqGeo.dispose();
      (eqLine.material as THREE.Material).dispose();
      regionGeo.dispose();
      (regionLine.material as THREE.Material).dispose();
      debrisGeo.dispose();
      debrisMat.dispose();
      starlinkGeo.dispose();
      starlinkMat.dispose();
      pyramidGeo.dispose();
      ringGeo.dispose();
      glowTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild constellation orbit geometry when TLEs or FOV change
  useEffect(() => {
    rebuildConstellationRef.current?.();
  }, [props.constellationTles, props.sensorFOV]);

  // Reset camera trigger
  useEffect(() => {
    if (props.cameraResetNonce > 0) {
      resetCameraRef.current?.();
    }
  }, [props.cameraResetNonce]);

  // Zoom trigger from floating toolbar
  useEffect(() => {
    if (props.cameraZoomCmd && props.cameraZoomCmd.nonce > 0) {
      zoomCameraRef.current?.(props.cameraZoomCmd.factor);
    }
  }, [props.cameraZoomCmd]);

  // Target region outline visibility
  useEffect(() => {
    if (regionHighlightRef.current) {
      regionHighlightRef.current.visible = props.targetRegion === 'amazon';
    }
  }, [props.targetRegion]);

  return (
    <div
      ref={mountRef}
      className="relative h-full w-full touch-none select-none overflow-hidden cursor-grab active:cursor-grabbing"
      aria-label="Interactive 3D Earth Orbital Simulator"
    />
  );
}
