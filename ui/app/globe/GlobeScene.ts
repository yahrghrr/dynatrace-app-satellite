import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildEarthCanvas, buildOutlines } from "./earthTexture";
import { HEALTH_COLOR, healthOf, type MetricKey, type TerminalPoint } from "../data/transform";

export const HUB = { lat: 2.92, lon: 101.65, label: "Cyberjaya Hub" };
export const SATELLITE = { lon: 91.5, label: "GEO 91.5°E" };
const FOOTPRINT = { lat: 4.0, lon: 109.0 };
const SAT_R = 1.75;
const MAX_BEAMS = 10;
const BEAM_SEGMENTS = 40;

export type Focus = "world" | "malaysia";

export interface HoverInfo {
  terminal: TerminalPoint;
  x: number;
  y: number;
}

/** lat/lon (deg) → position matching three's SphereGeometry UV layout. */
export function latLonToVec3(lat: number, lon: number, r = 1): THREE.Vector3 {
  const theta = ((90 - lat) * Math.PI) / 180;
  const phi = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.sin(theta) * Math.cos(phi), r * Math.cos(theta), r * Math.sin(theta) * Math.sin(phi));
}

const pointVertex = /* glsl */ `
  attribute vec3 color;
  attribute float size;
  attribute float pulse;
  attribute float phase;
  uniform float uTime;
  uniform float uScale;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float p = 1.0 + pulse * 0.5 * (0.5 + 0.5 * sin(uTime * 3.0 + phase));
    gl_PointSize = clamp(size * uScale / -mv.z, 3.0 * uPixelRatio, 9.0 * uPixelRatio) * p;
    // fade points on the far side of the globe
    vec3 n = normalize((modelMatrix * vec4(position, 1.0)).xyz);
    vec3 toCam = normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);
    vAlpha = smoothstep(-0.05, 0.25, dot(n, toCam));
    gl_Position = projectionMatrix * mv;
  }
`;

const pointFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float edge = smoothstep(0.5, 0.42, d);
    float rim = smoothstep(0.30, 0.38, d);
    vec3 col = mix(vColor, vColor * 0.35, rim);
    gl_FragColor = vec4(col, edge * vAlpha);
  }
`;

const atmosphereVertex = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const atmosphereFragment = /* glsl */ `
  varying vec3 vNormal;
  uniform vec3 uColor;
  uniform float uPower;
  void main() {
    float intensity = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), uPower);
    gl_FragColor = vec4(uColor, 1.0) * intensity;
  }
`;

const beamVertex = /* glsl */ `
  attribute float t;
  attribute float phase;
  attribute vec3 color;
  varying float vT;
  varying float vPhase;
  varying vec3 vColor;
  void main() {
    vT = t; vPhase = phase; vColor = color;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const beamFragment = /* glsl */ `
  uniform float uTime;
  varying float vT;
  varying float vPhase;
  varying vec3 vColor;
  void main() {
    float head = fract(uTime * 0.45 + vPhase);
    float d = vT - head;
    float pulse = exp(-pow(d * 14.0, 2.0)) + exp(-pow((d + 1.0) * 14.0, 2.0));
    float base = 0.1;
    gl_FragColor = vec4(vColor * (base + pulse * 0.7), (base + pulse * 0.6) * 0.8);
  }
`;

const coneVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const coneFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float y = vUv.y; // 0 = base (ground), 1 = apex (satellite)
    float bands = 0.5 + 0.5 * sin((y * 30.0) + uTime * 4.0);
    float a = (1.0 - y) * 0.07 + bands * 0.015 * (1.0 - y);
    gl_FragColor = vec4(uColor, a);
  }
`;

export class GlobeScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private earthGroup = new THREE.Group();
  private earth: THREE.Mesh;
  private points: THREE.Points;
  private pointMaterial: THREE.ShaderMaterial;
  private beams: THREE.LineSegments;
  private beamMaterial: THREE.ShaderMaterial;
  private coneMaterial: THREE.ShaderMaterial;
  private hubRings: THREE.Mesh[] = [];
  private satellite = new THREE.Group();
  private orbiters: { mesh: THREE.Object3D; ring: THREE.Object3D; speed: number; r: number }[] = [];
  private raf = 0;
  private timer = new THREE.Timer();
  private resizeObserver: ResizeObserver;
  private terminals: TerminalPoint[] = [];
  private focus: Focus = "world";
  private spinning = true;
  private targetRot: { x: number; y: number } | null = null;
  private targetDist = 3.2;
  private targetFov = 42;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(9, 9);
  private pointerPx = { x: 0, y: 0 };
  private labels: { el: HTMLDivElement; obj: THREE.Object3D; surface: boolean }[] = [];
  private disposed = false;

  constructor(
    private container: HTMLElement,
    private onHover: (h: HoverInfo | null) => void,
  ) {
    const { clientWidth: w, clientHeight: h } = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = "block";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, w / Math.max(h, 1), 0.01, 200);
    this.camera.position.set(0, 0.35, 3.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.35;
    this.controls.maxDistance = 7;
    this.controls.rotateSpeed = 0.5;
    this.controls.addEventListener("start", () => {
      this.targetRot = null;
      this.spinning = false;
    });

    this.scene.add(this.earthGroup);

    // Earth (texture filled in asynchronously)
    const earthMat = new THREE.MeshBasicMaterial({ color: 0x0a2445 });
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 96), earthMat);
    this.earthGroup.add(this.earth);
    void buildEarthCanvas(4096).then((canvas) => {
      if (this.disposed) return;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      earthMat.map = tex;
      earthMat.color.set(0xffffff);
      earthMat.needsUpdate = true;
    });
    void buildOutlines().then((o) => {
      if (this.disposed) return;
      this.earthGroup.add(this.outlineLines(o.world, 1.0012, 0x8a9bb3, 0.28));
      this.earthGroup.add(this.outlineLines(o.malaysia, 1.0018, 0xa9c8ee, 0.95));
    });

    // Atmosphere
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.13, 64, 64),
      new THREE.ShaderMaterial({
        vertexShader: atmosphereVertex,
        fragmentShader: atmosphereFragment,
        uniforms: { uColor: { value: new THREE.Color(0x5b84b5) }, uPower: { value: 3.6 } },
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.scene.add(atmo);
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(1.004, 64, 64),
      new THREE.ShaderMaterial({
        vertexShader: atmosphereVertex,
        fragmentShader: /* glsl */ `
          varying vec3 vNormal;
          void main() {
            float i = pow(1.0 - abs(dot(vNormal, vec3(0.0, 0.0, 1.0))), 4.0);
            gl_FragColor = vec4(0.45, 0.6, 0.8, 1.0) * i * 0.35;
          }`,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.earthGroup.add(rim);

    this.addStars();
    this.addOrbiters();

    // Terminals
    this.pointMaterial = new THREE.ShaderMaterial({
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      uniforms: { uTime: { value: 0 }, uScale: { value: h * 0.5 }, uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(new THREE.BufferGeometry(), this.pointMaterial);
    this.earthGroup.add(this.points);


    // Hub
    const hubPos = latLonToVec3(HUB.lat, HUB.lon, 1.003);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1, 48),
        new THREE.MeshBasicMaterial({ color: 0xd9a53c, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.position.copy(hubPos);
      ring.lookAt(hubPos.clone().multiplyScalar(2));
      ring.userData.offset = i / 3;
      this.hubRings.push(ring);
      this.earthGroup.add(ring);
    }
    const hubCore = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hubCore.position.copy(hubPos);
    this.earthGroup.add(hubCore);
    const hubTower = this.lineBetween(hubPos, latLonToVec3(HUB.lat, HUB.lon, 1.06), 0xd9a53c);
    this.earthGroup.add(hubTower);

    // Satellite (geostationary: rides with the earth group)
    this.buildSatellite();
    const satPos = latLonToVec3(0, SATELLITE.lon, SAT_R);
    this.satellite.position.copy(satPos);
    this.satellite.lookAt(0, 0, 0);
    this.satellite.scale.setScalar(0.7);
    this.earthGroup.add(this.satellite);

    // GEO arc
    const geoPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 256; i++) geoPts.push(latLonToVec3(0, (i / 256) * 360 - 180, SAT_R));
    const geoRing = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(geoPts),
      new THREE.LineDashedMaterial({ color: 0x6a7f9c, dashSize: 0.03, gapSize: 0.025, transparent: true, opacity: 0.35 }),
    );
    geoRing.computeLineDistances();
    this.earthGroup.add(geoRing);

    // Footprint cone
    this.coneMaterial = new THREE.ShaderMaterial({
      vertexShader: coneVertex,
      fragmentShader: coneFragment,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x7d9cc4) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const base = latLonToVec3(FOOTPRINT.lat, FOOTPRINT.lon, 1.0);
    const height = satPos.distanceTo(base);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, height, 64, 1, true), this.coneMaterial);
    cone.position.copy(base.clone().add(satPos).multiplyScalar(0.5));
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), satPos.clone().sub(base).normalize());
    this.earthGroup.add(cone);

    // Beams (filled per update)
    this.beamMaterial = new THREE.ShaderMaterial({
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.beams = new THREE.LineSegments(new THREE.BufferGeometry(), this.beamMaterial);
    this.earthGroup.add(this.beams);

    // Labels
    this.addLabel(HUB.label, hubTower, "#e3c48a", true);
    this.addLabel(SATELLITE.label, this.satellite, "#c3cfdf", false);

    // Initial pose: show Asia
    this.earthGroup.rotation.order = "XYZ";
    this.earthGroup.rotation.y = this.rotationFor(FOOTPRINT.lon) - 0.45;
    this.earthGroup.rotation.x = 0.12;

    this.renderer.domElement.addEventListener("pointermove", this.handlePointer);
    this.renderer.domElement.addEventListener("pointerleave", this.handleLeave);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.animate();
  }

  private lineBetween(a: THREE.Vector3, b: THREE.Vector3, color: number) {
    return new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([a, b]),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
  }

  private outlineLines(lines: number[][][], radius: number, color: number, opacity: number) {
    const pos: number[] = [];
    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = latLonToVec3(line[i][1], line[i][0], radius);
        const b = latLonToVec3(line[i + 1][1], line[i + 1][0], radius);
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  }

  private addLabel(text: string, obj: THREE.Object3D, color: string, surface: boolean) {
    const el = document.createElement("div");
    el.textContent = text;
    Object.assign(el.style, {
      position: "absolute",
      left: "0",
      top: "0",
      pointerEvents: "none",
      font: "500 11px/1.2 system-ui, sans-serif",
      color,
      padding: "2px 6px",
      border: "1px solid #343c49",
      background: "rgba(21,26,33,0.9)",
      borderRadius: "4px",
      whiteSpace: "nowrap",
      transition: "opacity 0.3s",
    } satisfies Partial<CSSStyleDeclaration>);
    this.container.appendChild(el);
    this.labels.push({ el, obj, surface });
  }

  private addStars() {
    const n = 2500;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(40 + Math.random() * 60);
      pos.set([v.x, v.y, v.z], i * 3);
      const c = new THREE.Color().setHSL(0.6, 0.1, 0.55 + Math.random() * 0.35);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.scene.add(
      new THREE.Points(g, new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false })),
    );
  }

  private addOrbiters() {
    const specs = [
      { r: 1.32, tilt: 0.9, rotY: 0.4, speed: 0.35, color: 0x8b95a5 },
      { r: 1.45, tilt: -0.5, rotY: 1.6, speed: 0.25, color: 0x8b95a5 },
    ];
    for (const s of specs) {
      const pivot = new THREE.Group();
      pivot.rotation.set(s.tilt, s.rotY, 0);
      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 160; i++) {
        const a = (i / 160) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * s.r, 0, Math.sin(a) * s.r));
      }
      const ring = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({ color: s.color, transparent: true, opacity: 0.12, depthWrite: false }),
      );
      pivot.add(ring);
      const sat = new THREE.Mesh(new THREE.OctahedronGeometry(0.014), new THREE.MeshBasicMaterial({ color: s.color }));
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: GlobeScene.glowTexture(), color: s.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      glow.scale.setScalar(0.04);
      sat.add(glow);
      pivot.add(sat);
      this.scene.add(pivot);
      this.orbiters.push({ mesh: sat, ring: pivot, speed: s.speed, r: s.r });
    }
  }

  private static glowTex: THREE.Texture | null = null;
  private static glowTexture(): THREE.Texture {
    if (GlobeScene.glowTex) return GlobeScene.glowTex;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    GlobeScene.glowTex = new THREE.CanvasTexture(c);
    return GlobeScene.glowTex;
  }

  private buildSatellite() {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.035, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xbfae86 }),
    );
    this.satellite.add(body);
    const panelMat = new THREE.MeshBasicMaterial({ color: 0x3d5778, side: THREE.DoubleSide });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x9fb3cc });
    for (const dir of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.04), panelMat);
      panel.position.x = dir * 0.105;
      this.satellite.add(panel);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(panel.geometry), edgeMat);
      edges.position.copy(panel.position);
      this.satellite.add(edges);
      for (let k = 1; k < 4; k++) {
        const div = this.lineBetween(
          new THREE.Vector3(dir * (0.025 + k * 0.04), -0.02, 0),
          new THREE.Vector3(dir * (0.025 + k * 0.04), 0.02, 0),
          0x9fb3cc,
        );
        this.satellite.add(div);
      }
    }
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
    );
    dish.rotation.x = -Math.PI / 2;
    dish.position.z = 0.04;
    this.satellite.add(dish);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: GlobeScene.glowTexture(), color: 0x9fb3cc, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.scale.setScalar(0.14);
    this.satellite.add(glow);
  }

  /** earthGroup.rotation.y that brings `lon` to face the camera (+z). */
  private rotationFor(lon: number): number {
    const v = latLonToVec3(0, lon);
    return -Math.atan2(v.x, v.z);
  }

  setFocus(focus: Focus) {
    this.focus = focus;
    if (focus === "malaysia") {
      this.spinning = false;
      this.targetRot = { x: (FOOTPRINT.lat * Math.PI) / 180, y: this.rotationFor(FOOTPRINT.lon) };
      this.targetDist = 2.45;
      this.targetFov = 13;
    } else {
      this.spinning = true;
      this.targetRot = { x: 0.12, y: this.earthGroup.rotation.y };
      this.targetDist = 3.2;
      this.targetFov = 42;
    }
  }

  setSpinning(on: boolean) {
    this.spinning = on;
    if (on) this.targetRot = null;
  }

  setData(terminals: TerminalPoint[], metric: MetricKey) {
    this.terminals = terminals;
    const n = terminals.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const pulse = new Float32Array(n);
    const phase = new Float32Array(n);
    const crit: TerminalPoint[] = [];
    const c = new THREE.Color();

    const rank = { ok: 0, warn: 1, crit: 2 } as const;
    terminals = [...terminals].sort((a, b) => rank[healthOf(a, metric)] - rank[healthOf(b, metric)]);
    this.terminals = terminals;
    terminals.forEach((t, i) => {
      const h = healthOf(t, metric);
      const p = latLonToVec3(t.lat, t.lon, 1.004);
      pos.set([p.x, p.y, p.z], i * 3);
      c.set(HEALTH_COLOR[h]);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = h === "crit" ? 0.05 : h === "warn" ? 0.042 : 0.034;
      pulse[i] = h === "crit" ? 0.4 : 0;
      phase[i] = (i * 2.39996) % (Math.PI * 2);
      if (h === "crit") crit.push(t);
    });

    const g = this.points.geometry;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("size", new THREE.BufferAttribute(size, 1));
    g.setAttribute("pulse", new THREE.BufferAttribute(pulse, 1));
    g.setAttribute("phase", new THREE.BufferAttribute(phase, 1));
    g.computeBoundingSphere();


    this.buildBeams(crit);
  }

  private buildBeams(crit: TerminalPoint[]) {
    const sat = latLonToVec3(0, SATELLITE.lon, SAT_R);
    const targets: { p: THREE.Vector3; color: THREE.Color }[] = [
      { p: latLonToVec3(HUB.lat, HUB.lon, 1.06), color: new THREE.Color(0xd9a53c) },
    ];
    const step = Math.max(1, Math.floor(crit.length / MAX_BEAMS));
    for (let i = 0; i < crit.length && targets.length < MAX_BEAMS + 1; i += step) {
      const t = crit[i];
      targets.push({ p: latLonToVec3(t.lat, t.lon, 1.004), color: new THREE.Color(HEALTH_COLOR.crit) });
    }
    // a few healthy links so the footprint looks busy even when all is well
    const healthy = this.terminals.filter((_, i) => i % 131 === 0).slice(0, 3);
    for (const t of healthy) targets.push({ p: latLonToVec3(t.lat, t.lon, 1.004), color: new THREE.Color(0x7d9cc4) });

    const pos: number[] = [];
    const tt: number[] = [];
    const ph: number[] = [];
    const col: number[] = [];
    targets.forEach((target, bi) => {
      const phase = (bi * 0.618) % 1;
      for (let s = 0; s < BEAM_SEGMENTS; s++) {
        for (const k of [s, s + 1]) {
          const f = k / BEAM_SEGMENTS;
          const p = sat.clone().lerp(target.p, f);
          pos.push(p.x, p.y, p.z);
          tt.push(f);
          ph.push(phase);
          col.push(target.color.r, target.color.g, target.color.b);
        }
      }
    });
    const g = this.beams.geometry;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("t", new THREE.Float32BufferAttribute(tt, 1));
    g.setAttribute("phase", new THREE.Float32BufferAttribute(ph, 1));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
  }

  private handlePointer = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.pointerPx = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    this.pick();
  };

  private handleLeave = () => {
    this.pointer.set(9, 9);
    this.onHover(null);
  };

  private pick() {
    if (!this.terminals.length) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const dist = this.camera.position.length();
    this.raycaster.params.Points = { threshold: 0.012 * dist };
    const earthHit = this.raycaster.intersectObject(this.earth)[0];
    const hits = this.raycaster.intersectObject(this.points);
    const front = hits.find((h) => !earthHit || h.distance <= earthHit.distance + 0.02);
    if (front && front.index !== undefined) {
      this.onHover({ terminal: this.terminals[front.index], ...this.pointerPx });
      this.renderer.domElement.style.cursor = "crosshair";
    } else {
      this.onHover(null);
      this.renderer.domElement.style.cursor = "grab";
    }
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pointMaterial.uniforms.uScale.value = (h * 0.5 * 42) / this.camera.fov;
  }

  private animate = (now?: number) => {
    this.raf = requestAnimationFrame(this.animate);
    this.timer.update(now);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const t = this.timer.getElapsed();

    if (this.spinning) this.earthGroup.rotation.y += dt * 0.06;
    if (this.targetRot) {
      const k = 1 - Math.pow(0.02, dt);
      this.earthGroup.rotation.x += (this.targetRot.x - this.earthGroup.rotation.x) * k;
      if (!this.spinning) {
        // shortest-path lerp on y
        let d = this.targetRot.y - this.earthGroup.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.earthGroup.rotation.y += d * k;
      }
      if (Math.abs(this.camera.fov - this.targetFov) > 0.01) {
        this.camera.fov += (this.targetFov - this.camera.fov) * k;
        this.camera.updateProjectionMatrix();
        this.pointMaterial.uniforms.uScale.value = (this.container.clientHeight * 0.5 * 42) / this.camera.fov;
      }
      const cur = this.camera.position.length();
      const next = cur + (this.targetDist - cur) * k;
      const dir = this.camera.position.clone().normalize();
      if (this.focus === "malaysia") dir.lerp(new THREE.Vector3(0, 0, 1), k).normalize();
      this.camera.position.copy(dir.multiplyScalar(next));
      if (Math.abs(next - this.targetDist) < 0.002 && Math.abs(this.camera.fov - this.targetFov) < 0.05 && this.focus === "world") this.targetRot = null;
    }

    this.pointMaterial.uniforms.uTime.value = t;
    this.beamMaterial.uniforms.uTime.value = t;
    this.coneMaterial.uniforms.uTime.value = t;

    for (const ring of this.hubRings) {
      const f = (t * 0.6 + (ring.userData.offset as number)) % 1;
      ring.scale.setScalar(0.004 + f * 0.04);
      (ring.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.9;
    }
    for (const o of this.orbiters) {
      const a = t * o.speed;
      o.mesh.position.set(Math.cos(a) * o.r, 0, Math.sin(a) * o.r);
      o.mesh.rotation.y = a * 3;
    }
    this.satellite.children.forEach((c) => {
      if (c instanceof THREE.Sprite) c.material.opacity = 0.25 + 0.08 * Math.sin(t * 2);
    });

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
  };

  private updateLabels() {
    const { clientWidth: w, clientHeight: h } = this.container;
    for (const l of this.labels) {
      const world = new THREE.Vector3();
      if (l.obj instanceof THREE.Line && l.surface) {
        const attr = (l.obj.geometry as THREE.BufferGeometry).getAttribute("position");
        world.fromBufferAttribute(attr, 1);
        l.obj.localToWorld(world);
      } else {
        l.obj.getWorldPosition(world);
      }
      // hidden behind the globe?
      const toCam = this.camera.position.clone().sub(world);
      const ray = new THREE.Ray(world, toCam.clone().normalize());
      const occluded = ray.intersectsSphere(new THREE.Sphere(new THREE.Vector3(), 0.99));
      const p = world.clone().project(this.camera);
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (-p.y * 0.5 + 0.5) * h;
      l.el.style.transform = `translate(${x + 10}px, ${y - 26}px)`;
      l.el.style.opacity = occluded || p.z > 1 ? "0" : "1";
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointer);
    this.renderer.domElement.removeEventListener("pointerleave", this.handleLeave);
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.forEach((l) => l.el.remove());
  }
}
