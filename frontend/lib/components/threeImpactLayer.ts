import * as THREE from 'three';
import mapboxgl from 'mapbox-gl';

export interface ImpactPoint {
  lng: number;
  lat: number;
  /** 0..1, drives beam height and brightness */
  intensity?: number;
}

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uPhase;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    float fade = pow(1.0 - vUv.y, 1.6);
    // slow breathing plus a thin scan line travelling up the beam
    float breathe = 0.75 + 0.25 * sin(uTime * 1.4 + uPhase);
    float scan = smoothstep(0.04, 0.0, abs(fract(uTime * 0.18 + uPhase) - vUv.y)) * 0.6;
    float a = (fade * breathe + scan * fade) * uStrength;
    gl_FragColor = vec4(uColor, a);
  }
`;

const RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    // vUv.x of RingGeometry runs around; use radial distance from centre instead
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float t = fract(uTime * 0.35 + uPhase);
    float band = smoothstep(0.035, 0.0, abs(r - t));
    float core = smoothstep(0.08, 0.0, r);
    float a = band * (1.0 - t) * 0.9 + core * 0.9;
    if (r > 1.0) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

/**
 * Mapbox custom layer that renders three.js impact beacons (light beams +
 * expanding ground pulses) sharing the map's WebGL context and depth buffer,
 * so buildings occlude them correctly.
 */
export function createThreeImpactLayer(id = 'three-impact') {
  let map: mapboxgl.Map | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  const camera = new THREE.Camera();
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);

  let origin = mapboxgl.MercatorCoordinate.fromLngLat([-122.4194, 37.7749], 0);
  let scale = origin.meterInMercatorCoordinateUnits();
  const clock = new THREE.Clock();
  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const materials: THREE.ShaderMaterial[] = [];
  const beamGeo = new THREE.CylinderGeometry(7, 7, 1, 24, 1, true);
  beamGeo.translate(0, 0.5, 0);
  beamGeo.rotateX(Math.PI / 2); // y-up -> z-up
  const ringGeo = new THREE.PlaneGeometry(1, 1);

  const color = new THREE.Color('#f4f4f5');

  // Ambient motes: slow-drifting points over the city, anchored to the viewed area
  const MOTES = 1400;
  const SPREAD = 3200; // metres
  const moteGeo = new THREE.BufferGeometry();
  const seeds = new Float32Array(MOTES * 4);
  for (let i = 0; i < MOTES; i++) {
    seeds[i * 4] = (Math.random() - 0.5) * SPREAD;
    seeds[i * 4 + 1] = (Math.random() - 0.5) * SPREAD;
    seeds[i * 4 + 2] = 20 + Math.random() * 380;
    seeds[i * 4 + 3] = Math.random();
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
  moteGeo.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const moteMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSpread: { value: SPREAD } },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      uniform float uSpread;
      varying float vA;
      void main() {
        float h = mod(seed.z + uTime * (6.0 + seed.w * 10.0), 420.0);
        vec3 p = vec3(seed.x + sin(uTime * 0.2 + seed.w * 6.28) * 18.0,
                      seed.y + cos(uTime * 0.17 + seed.w * 6.28) * 18.0, h);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = 1.5 + seed.w * 1.5;
        float edge = 1.0 - smoothstep(0.35, 0.5, max(abs(seed.x), abs(seed.y)) / uSpread);
        vA = edge * smoothstep(0.0, 60.0, h) * (1.0 - smoothstep(320.0, 420.0, h)) * (0.25 + 0.35 * seed.w);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(c)) * vA;
        gl_FragColor = vec4(vec3(0.92), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  scene.add(motes);
  let moteAnchor = origin;

  function placeMotes() {
    motes.position.set((moteAnchor.x - origin.x) / scale, -(moteAnchor.y - origin.y) / scale, 0);
  }

  function reanchor() {
    if (!map) return;
    const c = map.getCenter();
    const mc = mapboxgl.MercatorCoordinate.fromLngLat(c, 0);
    const dist = Math.hypot(mc.x - moteAnchor.x, mc.y - moteAnchor.y) / scale;
    if (dist > SPREAD * 0.35) {
      moteAnchor = mc;
      if (!group.children.length) {
        origin = mc;
        scale = origin.meterInMercatorCoordinateUnits();
      }
      placeMotes();
    }
  }

  function clear() {
    group.children.slice().forEach((c) => group.remove(c));
    materials.forEach((m) => m.dispose());
    materials.length = 0;
  }

  // Reused per-frame scratch objects (avoid allocating in the render loop)
  const projMatrix = new THREE.Matrix4();
  const originMatrix = new THREE.Matrix4();
  const originScaleVec = new THREE.Vector3();

  // Self-driven animation frames are capped near 30fps and only requested while
  // beacons exist, so an idle map stops re-rendering entirely.
  let repaintTimer: ReturnType<typeof setTimeout> | null = null;
  function queueRepaint() {
    if (repaintTimer !== null) return;
    repaintTimer = setTimeout(() => {
      repaintTimer = null;
      map?.triggerRepaint();
    }, 33);
  }

  function setPoints(points: ImpactPoint[]) {
    clear();
    if (!points.length) return;
    const lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    origin = mapboxgl.MercatorCoordinate.fromLngLat([lng, lat], 0);
    scale = origin.meterInMercatorCoordinateUnits();
    placeMotes();

    points.slice(0, 80).forEach((p, i) => {
      const mc = mapboxgl.MercatorCoordinate.fromLngLat([p.lng, p.lat], 0);
      const x = (mc.x - origin.x) / scale;
      const y = -(mc.y - origin.y) / scale;
      const k = Math.max(0.15, Math.min(1, p.intensity ?? 0.6));
      const phase = (i * 0.6180339) % 1;

      const beamMat = new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT,
        fragmentShader: BEAM_FRAG,
        uniforms: {
          uColor: { value: color },
          uTime: { value: 0 },
          uPhase: { value: phase * Math.PI * 2 },
          uStrength: { value: 0.35 + 0.45 * k },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(x, y, 0);
      beam.scale.set(1, 1, 120 + 380 * k);
      group.add(beam);

      const ringMat = new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT,
        fragmentShader: RING_FRAG,
        uniforms: { uColor: { value: color }, uTime: { value: 0 }, uPhase: { value: phase } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const size = 140 + 220 * k;
      ring.position.set(x, y, 1.5);
      ring.scale.set(size, size, 1);
      group.add(ring);

      materials.push(beamMat, ringMat);
    });
    map?.triggerRepaint();
  }

  const layer: mapboxgl.CustomLayerInterface = {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      moteAnchor = origin = mapboxgl.MercatorCoordinate.fromLngLat(m.getCenter(), 0);
      scale = origin.meterInMercatorCoordinateUnits();
      placeMotes();
      m.on('moveend', reanchor);
    },
    onRemove() {
      if (repaintTimer !== null) {
        clearTimeout(repaintTimer);
        repaintTimer = null;
      }
      map?.off('moveend', reanchor);
      clear();
      moteGeo.dispose();
      moteMat.dispose();
      beamGeo.dispose();
      ringGeo.dispose();
      renderer = null;
      map = null;
    },
    render(_gl, matrix) {
      if (!renderer || !map) return;
      const t = reduceMotion ? 0 : clock.getElapsedTime();
      for (const mat of materials) mat.uniforms.uTime.value = t;
      moteMat.uniforms.uTime.value = t;

      projMatrix.fromArray(matrix as unknown as number[]);
      originMatrix
        .makeTranslation(origin.x, origin.y, origin.z)
        .scale(originScaleVec.set(scale, -scale, scale));
      camera.projectionMatrix = projMatrix.multiply(originMatrix);
      renderer.resetState();
      renderer.render(scene, camera);
      if (!reduceMotion && materials.length > 0) queueRepaint();
    },
  };

  return { layer, setPoints };
}

/** Collect representative points (centroids) from GeoJSON layers. */
export function pointsFromLayers(layers: Record<string, any> | undefined): ImpactPoint[] {
  if (!layers) return [];
  const out: ImpactPoint[] = [];
  for (const fc of Object.values(layers)) {
    for (const f of fc?.features ?? []) {
      const g = f?.geometry;
      if (!g) continue;
      let coords: number[][] = [];
      if (g.type === 'Point') coords = [g.coordinates];
      else if (g.type === 'Polygon') coords = g.coordinates[0];
      else if (g.type === 'MultiPolygon') coords = g.coordinates[0]?.[0] ?? [];
      else if (g.type === 'LineString') coords = g.coordinates;
      if (!coords.length) continue;
      const lng = coords.reduce((s, c) => s + c[0], 0) / coords.length;
      const lat = coords.reduce((s, c) => s + c[1], 0) / coords.length;
      const w = Number(f.properties?.intensity ?? f.properties?.weight ?? f.properties?.value);
      out.push({ lng, lat, intensity: Number.isFinite(w) ? Math.min(1, w > 1 ? w / 100 : w) : 0.6 });
    }
  }
  return out;
}
