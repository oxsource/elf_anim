import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { hexPad } from '../../lib/format';
import {
  applyOrbitPan,
  applyOrbitRotate,
  applyOrbitZoom,
  fitDistanceForAspect,
  orbitCameraPosition,
  orbitCameraTarget,
  resetOrbitView,
  type OrbitView,
} from './cameraModel';
import { TABLE_LEVELS, type LoaderMapping, type LoaderSnapshot } from './loaderModel';

export type MemoryTheater3DProps = {
  snapshot: LoaderSnapshot;
  selectedMappingId: string | null;
  onSelectMapping: (id: string) => void;
  animate: boolean;
  onFail: (reason: string) => void;
};

const COLORS = {
  ink: 0x071016,
  paper: '#e8f1f2',
  muted: '#8aa3ad',
  code: '#45c6f0',
  rodata: '#67d99a',
  data: '#f2b45c',
  bss: '#a48cf7',
  dyn: '#e66fd0',
  danger: '#ff7a6b',
  line: '#1e3a47',
  lineStrong: '#2b5263',
};

const FILE_X = -10.2;
const VA_X = -3.4;
const MMU_X = 3.4;
const PHYS_X = 10.2;
const TITLE_Y = 4.15;
const ROW_STEP = 1.0;
const rowY = (index: number) => 2.7 - index * ROW_STEP;

function hexColor(value: string): number {
  return Number.parseInt(value.replace('#', ''), 16);
}

function mappingTone(mapping: LoaderMapping): string {
  if (mapping.kind === 'interp') return COLORS.dyn;
  if (mapping.kind === 'stack') return COLORS.bss;
  if (mapping.kind === 'vdso') return COLORS.muted;
  if (mapping.severity === 'rwx') return COLORS.danger;
  if (mapping.perms.includes('x')) return COLORS.code;
  if (mapping.perms.includes('w')) return COLORS.data;
  return COLORS.rodata;
}

function loadTone(flags: number): string {
  if ((flags & 7) === 7) return COLORS.danger;
  if (flags & 1) return COLORS.code;
  if (flags & 2) return COLORS.data;
  return COLORS.rodata;
}

type LabelSpec = {
  id: string;
  text: string;
  sub?: string;
  anchor: [number, number, number];
  tone: string;
  title?: boolean;
};

function buildLabels(snapshot: LoaderSnapshot, selectedMappingId: string | null): LabelSpec[] {
  const { layout, mappedIds, activeMappingIds } = snapshot;
  const mapped = new Set(mappedIds);
  const active = new Set(activeMappingIds);
  const labels: LabelSpec[] = [
    {
      id: 'title-file',
      text: 'ELF 文件与段',
      sub: '真实 program header',
      anchor: [FILE_X, TITLE_Y, 0],
      tone: COLORS.code,
      title: true,
    },
    {
      id: 'title-va',
      text: '虚拟地址空间',
      sub: '内核 VMA（非等比）',
      anchor: [VA_X, TITLE_Y, 0],
      tone: COLORS.rodata,
      title: true,
    },
    {
      id: 'title-mmu',
      text: 'MMU · 页表 / TLB',
      sub: '教学模拟',
      anchor: [MMU_X, TITLE_Y, 0],
      tone: COLORS.dyn,
      title: true,
    },
    {
      id: 'title-phys',
      text: '物理帧与 CPU',
      sub: '教学模拟',
      anchor: [PHYS_X, TITLE_Y, 0],
      tone: COLORS.data,
      title: true,
    },
  ];

  labels.push({
    id: 'file-header',
    text: 'ELF 头 + 程序头',
    sub: `${hexPad(layout.realPhoff)} + ${layout.realPhnum}×${layout.realPhentsize}`,
    anchor: [FILE_X, rowY(0), 0.55],
    tone: COLORS.muted,
  });
  layout.loads.forEach((load, index) => {
    labels.push({
      id: `file-load-${load.index}`,
      text: `LOAD[${load.index}] ${load.perms}`,
      sub: `off ${hexPad(load.offset)} · ${load.filesz.toString(10)} B`,
      anchor: [FILE_X, rowY(index + 1), 0.55],
      tone: active.has(load.mappingId) ? COLORS.paper : loadTone(load.flags),
    });
  });
  if (layout.interp) {
    labels.push({
      id: 'file-interp',
      text: 'PT_INTERP',
      sub: layout.interp.path,
      anchor: [FILE_X, rowY(layout.loads.length + 1), 0.55],
      tone: COLORS.dyn,
    });
  }

  const visibleMappings = layout.mappings.filter((mapping) => mapped.has(mapping.id));
  visibleMappings.forEach((mapping, index) => {
    const selected = selectedMappingId === mapping.id;
    labels.push({
      id: `va-${mapping.id}`,
      text: `${mapping.shortLabel} ${mapping.perms}`,
      sub: `${hexPad(mapping.start, 12)}–${hexPad(mapping.end, 12)}`,
      anchor: [VA_X, rowY(index), 0.58],
      tone: selected || active.has(mapping.id) ? COLORS.paper : mappingTone(mapping),
    });
  });
  if (visibleMappings.length === 0) {
    labels.push({
      id: 'va-empty',
      text: '尚未建立 VMA',
      anchor: [VA_X, rowY(0), 0],
      tone: COLORS.muted,
    });
  }

  const { walk, pageState, trace } = snapshot;
  TABLE_LEVELS.forEach((level, index) => {
    const step = walk?.steps[index];
    let sub = '尚无走查';
    let tone = COLORS.muted;
    if (step) {
      if (step.skipped) sub = '跳过';
      else if (!step.entry) {
        sub = `[${step.entryIndex}] 不存在 P=0`;
        tone = COLORS.danger;
      } else if (step.entry.kind === 'branch') {
        sub = `[${step.entryIndex}] → 表 ${hexPad(step.entry.child.physBase)}`;
        tone = COLORS.code;
      } else {
        sub = `[${step.entryIndex}] → 帧 #${step.entry.frameIndex}`;
        tone = COLORS.code;
      }
    }
    labels.push({ id: `mmu-${level}`, text: level, sub, anchor: [MMU_X, rowY(index), 0.55], tone });
  });
  labels.push({
    id: 'mmu-tlb',
    text: 'TLB',
    sub: pageState.tlb.length ? `${pageState.tlb.length} 项 · VPN→帧` : '空',
    anchor: [MMU_X, rowY(4), 0.55],
    tone: pageState.tlb.length ? COLORS.rodata : COLORS.muted,
  });

  pageState.frames.forEach((frame, index) => {
    const frameIndex =
      trace && trace.kind !== 'tlb-miss'
        ? trace.kind === 'fault-handled'
          ? trace.frame.index
          : trace.frameIndex
        : undefined;
    labels.push({
      id: `frame-${frame.index}`,
      text: `帧 #${frame.index} ${hexPad(frame.physBase, 12)}`,
      sub: frame.label,
      anchor: [PHYS_X, rowY(index), 0.55],
      tone:
        frameIndex === frame.index
          ? COLORS.paper
          : frame.source === 'stack'
            ? COLORS.bss
            : COLORS.code,
    });
  });
  const cpuRow = Math.max(pageState.frames.length, 2) + 0.25;
  labels.push({
    id: 'cpu',
    text: snapshot.registers.ready
      ? `CPU rip=${hexPad(snapshot.registers.rip, 12)}`
      : 'CPU（等待寄存器）',
    sub: snapshot.registers.ready
      ? `rsp=${hexPad(snapshot.registers.rsp, 12)} · 缺页 ${snapshot.faults}`
      : '先完成前面的阶段',
    anchor: [PHYS_X, rowY(cpuRow), 0.55],
    tone: COLORS.data,
  });

  return labels;
}

type Engine = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  content: THREE.Group;
  boxGeometry: THREE.BoxGeometry;
  cpuGeometry: THREE.BoxGeometry;
  packetGeometry: THREE.SphereGeometry;
  sharedDisposables: Array<{ dispose: () => void }>;
  buildDisposables: Array<{ dispose: () => void }>;
  vaMeshes: THREE.Mesh[];
  curve: THREE.CatmullRomCurve3 | null;
  packet: THREE.Mesh | null;
  animate: boolean;
  visible: boolean;
  raf: number;
  raycaster: THREE.Raycaster;
  view: OrbitView;
  fitDistance: number;
  applyCamera: () => void;
  renderNow: () => void;
  resetView: () => void;
  kick: () => void;
  resize: () => void;
};

/**
 * Lazy-loaded Three.js scene. The renderer and WebGL context are created once on mount;
 * each snapshot rebuild only swaps lightweight meshes, so stepping the timeline never
 * leaks contexts. Rendering is on-demand except while a bus packet is animating.
 */
export default function MemoryTheater3D({
  snapshot,
  selectedMappingId,
  onSelectMapping,
  animate,
  onFail,
}: MemoryTheater3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const labelRefs = useRef(new Map<string, HTMLDivElement>());
  const labelsRef = useRef<LabelSpec[]>([]);
  const onFailRef = useRef(onFail);
  const onSelectRef = useRef(onSelectMapping);
  onFailRef.current = onFail;
  onSelectRef.current = onSelectMapping;

  const labels = buildLabels(snapshot, selectedMappingId);
  labelsRef.current = labels;

  const projectLabels = () => {
    const host = hostRef.current;
    const engine = engineRef.current;
    if (!host || !engine) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width === 0 || height === 0) return;
    const vector = new THREE.Vector3();
    for (const label of labelsRef.current) {
      const element = labelRefs.current.get(label.id);
      if (!element) continue;
      vector.set(label.anchor[0], label.anchor[1], label.anchor[2]);
      vector.project(engine.camera);
      const x = (vector.x * 0.5 + 0.5) * width;
      const y = (-vector.y * 0.5 + 0.5) * height;
      element.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      element.style.opacity = '1';
    }
  };
  const projectLabelsRef = useRef(projectLabels);
  projectLabelsRef.current = projectLabels;

  // Mount: create renderer, scene, camera and persistent objects once.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'default',
      });
    } catch (error) {
      onFailRef.current(error instanceof Error ? error.message : 'WebGL 初始化失败');
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(COLORS.ink);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    const domElement = renderer.domElement;
    domElement.style.display = 'block';
    domElement.style.width = '100%';
    domElement.style.height = '100%';
    domElement.tabIndex = 0;
    domElement.setAttribute(
      'aria-label',
      'Three.js 内存剧场（3D 场景；左键拖动旋转，滚轮缩放，右键或 Shift 拖动平移；详细数值见 2D 视图与表格）',
    );
    host.appendChild(domElement);

    const hemi = new THREE.HemisphereLight(0xcfeaff, 0x0a141c, 1.25);
    scene.add(hemi);
    const directional = new THREE.DirectionalLight(0xffffff, 1.45);
    directional.position.set(7, 13, 11);
    scene.add(directional);
    const fill = new THREE.DirectionalLight(0x45c6f0, 0.5);
    fill.position.set(-9, 4, 8);
    scene.add(fill);

    const sharedDisposables: Array<{ dispose: () => void }> = [];
    const boxGeometry = new THREE.BoxGeometry(2.7, 0.7, 0.9);
    const plateGeometry = new THREE.BoxGeometry(3.05, 0.08, 1.6);
    const cpuGeometry = new THREE.BoxGeometry(2.9, 1.05, 1.2);
    const packetGeometry = new THREE.SphereGeometry(0.14, 16, 12);
    sharedDisposables.push(boxGeometry, plateGeometry, cpuGeometry, packetGeometry);

    // Column base plates are static.
    [FILE_X, VA_X, MMU_X, PHYS_X].forEach((x) => {
      const tone =
        x === FILE_X
          ? COLORS.code
          : x === VA_X
            ? COLORS.rodata
            : x === MMU_X
              ? COLORS.dyn
              : COLORS.data;
      const plateMaterial = new THREE.MeshStandardMaterial({
        color: 0x0c1a23,
        emissive: new THREE.Color(hexColor(tone)),
        emissiveIntensity: 0.08,
        roughness: 0.9,
        metalness: 0.05,
      });
      sharedDisposables.push(plateMaterial);
      const plate = new THREE.Mesh(plateGeometry, plateMaterial);
      plate.position.set(x, rowY(3.25), -0.55);
      scene.add(plate);
    });

    const content = new THREE.Group();
    scene.add(content);

    const initialAspect = host.clientHeight > 0 ? host.clientWidth / host.clientHeight : 1.5;
    const engine: Engine = {
      renderer,
      scene,
      camera,
      content,
      boxGeometry,
      cpuGeometry,
      packetGeometry,
      sharedDisposables,
      buildDisposables: [],
      vaMeshes: [],
      curve: null,
      packet: null,
      animate: false,
      visible: !document.hidden,
      raf: 0,
      raycaster: new THREE.Raycaster(),
      view: resetOrbitView(),
      fitDistance: fitDistanceForAspect(initialAspect),
      applyCamera: () => {},
      renderNow: () => {},
      resetView: () => {},
      kick: () => {},
      resize: () => {},
    };
    engineRef.current = engine;

    engine.renderNow = () => {
      renderer.render(scene, camera);
      projectLabelsRef.current();
    };
    engine.applyCamera = () => {
      const position = orbitCameraPosition(engine.view, engine.fitDistance);
      const target = orbitCameraTarget(engine.view);
      camera.position.set(position[0], position[1], position[2]);
      camera.lookAt(target[0], target[1], target[2]);
      camera.updateProjectionMatrix();
    };
    engine.resetView = () => {
      engine.view = resetOrbitView();
      engine.applyCamera();
      engine.renderNow();
      engine.kick();
    };
    engine.applyCamera();

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width === 0 || height === 0) return;
      const aspect = width / height;
      renderer.setSize(width, height, false);
      camera.aspect = aspect;
      engine.fitDistance = fitDistanceForAspect(aspect);
      engine.applyCamera();
      engine.renderNow();
    };
    engine.resize = resize;

    const loop = (now: number) => {
      engine.raf = 0;
      if (!engine.visible) return;
      if (engine.packet && engine.curve) {
        const t = engine.animate ? (now % 2600) / 2600 : 0.72;
        engine.packet.position.copy(engine.curve.getPoint(t));
      }
      engine.renderNow();
      // Keep rendering only while a packet is animating; otherwise render on demand.
      if (engine.animate && engine.curve) {
        engine.raf = requestAnimationFrame(loop);
      }
    };
    engine.kick = () => {
      if (!engine.raf && engine.visible) engine.raf = requestAnimationFrame(loop);
    };

    resize();
    engine.kick();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => resize());
      resizeObserver.observe(host);
    }
    const handleWindowResize = () => resize();
    window.addEventListener('resize', handleWindowResize);

    const handleVisibility = () => {
      engine.visible = !document.hidden;
      if (engine.visible) engine.kick();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onFailRef.current('WebGL 上下文丢失，已切回 2D 视图');
    };
    domElement.addEventListener('webglcontextlost', handleContextLost);

    // Pointer controls: left-drag orbits, right/shift-drag pans, wheel zooms.
    // A clean left click still raycasts a VA mapping box to focus it in the lens / maps table.
    const pointer = new THREE.Vector2();
    let activePointer: number | null = null;
    let dragMode: 'rotate' | 'pan' | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let dragMoved = false;

    const handlePointerDown = (event: PointerEvent) => {
      if (activePointer !== null) return;
      const mode: 'rotate' | 'pan' | null =
        event.button === 2 || event.button === 1 || event.shiftKey
          ? 'pan'
          : event.button === 0
            ? 'rotate'
            : null;
      if (!mode) return;
      activePointer = event.pointerId;
      dragMode = mode;
      startX = lastX = event.clientX;
      startY = lastY = event.clientY;
      dragMoved = false;
      event.preventDefault();
      try {
        domElement.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best-effort (synthetic events / older browsers).
      }
      domElement.focus({ preventScroll: true });
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== activePointer || !dragMode) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      if (!dragMoved && Math.hypot(event.clientX - startX, event.clientY - startY) > 3) {
        dragMoved = true;
      }
      lastX = event.clientX;
      lastY = event.clientY;
      if (!dragMoved || (dx === 0 && dy === 0)) return;
      engine.view =
        dragMode === 'rotate'
          ? applyOrbitRotate(engine.view, dx, dy)
          : applyOrbitPan(engine.view, dx, dy, engine.fitDistance);
      engine.applyCamera();
      engine.renderNow();
      engine.kick();
    };

    const endPointer = (event: PointerEvent) => {
      if (event.pointerId !== activePointer) return;
      const wasMoved = dragMoved;
      const mode = dragMode;
      const button = event.button;
      activePointer = null;
      dragMode = null;
      dragMoved = false;
      try {
        if (domElement.hasPointerCapture(event.pointerId)) {
          domElement.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors for synthetic events.
      }
      if (wasMoved || button !== 0 || mode !== 'rotate') return;
      const rect = domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      engine.raycaster.setFromCamera(pointer, camera);
      const hits = engine.raycaster.intersectObjects(engine.vaMeshes, false);
      const mappingId = hits[0]?.object.userData.mappingId;
      if (typeof mappingId === 'string') onSelectRef.current(mappingId);
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (event.pointerId !== activePointer) return;
      activePointer = null;
      dragMode = null;
      dragMoved = false;
    };

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      engine.view = applyOrbitZoom(engine.view, delta);
      engine.applyCamera();
      engine.renderNow();
      engine.kick();
    };

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const step = 28;
      if (event.key === 'ArrowLeft') {
        engine.view = applyOrbitRotate(engine.view, step, 0);
      } else if (event.key === 'ArrowRight') {
        engine.view = applyOrbitRotate(engine.view, -step, 0);
      } else if (event.key === 'ArrowUp') {
        engine.view = applyOrbitRotate(engine.view, 0, step);
      } else if (event.key === 'ArrowDown') {
        engine.view = applyOrbitRotate(engine.view, 0, -step);
      } else if (event.key === '+' || event.key === '=') {
        engine.view = applyOrbitZoom(engine.view, -240);
      } else if (event.key === '-' || event.key === '_') {
        engine.view = applyOrbitZoom(engine.view, 240);
      } else if (event.key === 'Home' || event.key === '0') {
        engine.resetView();
        event.preventDefault();
        return;
      } else {
        return;
      }
      event.preventDefault();
      engine.applyCamera();
      engine.renderNow();
      engine.kick();
    };

    domElement.addEventListener('pointerdown', handlePointerDown, { passive: false });
    domElement.addEventListener('pointermove', handlePointerMove, { passive: false });
    domElement.addEventListener('pointerup', endPointer);
    domElement.addEventListener('pointercancel', handlePointerCancel);
    domElement.addEventListener('wheel', handleWheel, { passive: false });
    domElement.addEventListener('contextmenu', handleContextMenu);
    domElement.addEventListener('keydown', handleKeyDown);

    return () => {
      if (engine.raf) cancelAnimationFrame(engine.raf);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      domElement.removeEventListener('webglcontextlost', handleContextLost);
      domElement.removeEventListener('pointerdown', handlePointerDown);
      domElement.removeEventListener('pointermove', handlePointerMove);
      domElement.removeEventListener('pointerup', endPointer);
      domElement.removeEventListener('pointercancel', handlePointerCancel);
      domElement.removeEventListener('wheel', handleWheel);
      domElement.removeEventListener('contextmenu', handleContextMenu);
      domElement.removeEventListener('keydown', handleKeyDown);
      engine.buildDisposables.forEach((item) => item.dispose());
      sharedDisposables.forEach((item) => item.dispose());
      renderer.dispose();
      if (domElement.parentElement === host) host.removeChild(domElement);
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, []);

  // Rebuild only the lightweight content group whenever the snapshot or selection changes.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.buildDisposables.forEach((item) => item.dispose());
    engine.buildDisposables = [];
    engine.content.clear();
    engine.vaMeshes = [];
    engine.curve = null;
    engine.packet = null;

    const { layout, mappedIds, activeMappingIds, pageState, walk, trace } = snapshot;
    const mapped = new Set(mappedIds);
    const active = new Set(activeMappingIds);
    const { content, boxGeometry, cpuGeometry, packetGeometry } = engine;

    const createMaterial = (tone: string, highlighted: boolean, opacity = 1) => {
      const material = new THREE.MeshStandardMaterial({
        color: hexColor(tone),
        emissive: new THREE.Color(hexColor(tone)),
        emissiveIntensity: highlighted ? 0.75 : 0.16,
        roughness: 0.48,
        metalness: 0.18,
        transparent: opacity < 1,
        opacity,
      });
      engine.buildDisposables.push(material);
      return material;
    };
    const addBox = (x: number, y: number, tone: string, highlighted: boolean, opacity = 1) => {
      const mesh = new THREE.Mesh(boxGeometry, createMaterial(tone, highlighted, opacity));
      mesh.position.set(x, y, 0);
      if (highlighted) mesh.scale.set(1.08, 1.1, 1.08);
      content.add(mesh);
      return mesh;
    };

    // File blocks
    addBox(FILE_X, rowY(0), COLORS.muted, snapshot.fileFocus === 'header');
    layout.loads.forEach((load, index) => {
      const highlighted =
        active.has(load.mappingId) ||
        snapshot.fileFocus === load.index ||
        selectedMappingId === load.mappingId;
      addBox(FILE_X, rowY(index + 1), loadTone(load.flags), highlighted);
    });
    if (layout.interp) {
      addBox(
        FILE_X,
        rowY(layout.loads.length + 1),
        COLORS.dyn,
        active.has('interp') || snapshot.fileFocus === 'interp' || selectedMappingId === 'interp',
      );
    }

    // VA mappings (clickable)
    const visibleMappings = layout.mappings.filter((mapping) => mapped.has(mapping.id));
    visibleMappings.forEach((mapping, index) => {
      const highlighted = active.has(mapping.id) || selectedMappingId === mapping.id;
      const mesh = addBox(
        VA_X,
        rowY(index),
        mappingTone(mapping),
        highlighted,
        selectedMappingId && !highlighted ? 0.86 : 1,
      );
      mesh.userData.mappingId = mapping.id;
      engine.vaMeshes.push(mesh);
    });

    // Page table boxes + TLB
    TABLE_LEVELS.forEach((_, index) => {
      const step = walk?.steps[index];
      let tone: string = COLORS.muted;
      let highlighted = false;
      if (step && !step.skipped) {
        tone = step.entry ? COLORS.code : COLORS.danger;
        highlighted = Boolean(step.entry) && Boolean(trace);
      }
      addBox(MMU_X, rowY(index), tone, highlighted);
    });
    addBox(
      MMU_X,
      rowY(4),
      pageState.tlb.length ? COLORS.rodata : COLORS.muted,
      pageState.tlb.length > 0,
    );

    // Physical frames
    const traceFrameIndex =
      trace && trace.kind !== 'tlb-miss'
        ? trace.kind === 'fault-handled'
          ? trace.frame.index
          : trace.frameIndex
        : undefined;
    pageState.frames.forEach((frame, index) => {
      const tone =
        frame.source === 'stack'
          ? COLORS.bss
          : frame.source === 'file'
            ? COLORS.code
            : COLORS.rodata;
      addBox(PHYS_X, rowY(index), tone, traceFrameIndex === frame.index);
    });

    // CPU box
    const cpuRow = Math.max(pageState.frames.length, 2) + 0.25;
    const cpuMesh = new THREE.Mesh(
      cpuGeometry,
      createMaterial(COLORS.data, snapshot.registers.ready),
    );
    cpuMesh.position.set(PHYS_X, rowY(cpuRow), 0);
    content.add(cpuMesh);

    // Bus packet along a path derived from the current trace.
    const vaIndex = visibleMappings.findIndex(
      (mapping) => active.has(mapping.id) || mapping.id === selectedMappingId,
    );
    const vaAnchor = new THREE.Vector3(VA_X, rowY(Math.max(vaIndex, 0)), 0.65);
    const ptAnchor = new THREE.Vector3(MMU_X, rowY(3), 0.65);
    const cpuAnchor = new THREE.Vector3(PHYS_X, rowY(cpuRow), 0.65);
    if (trace) {
      if (trace.kind === 'tlb-miss') {
        engine.curve = new THREE.CatmullRomCurve3([
          vaAnchor,
          new THREE.Vector3(MMU_X, rowY(0), 0.65),
        ]);
      } else if (trace.kind === 'tlb-hit') {
        engine.curve = new THREE.CatmullRomCurve3([
          vaAnchor,
          new THREE.Vector3(0, 0.6, 2.2),
          cpuAnchor,
        ]);
      } else {
        const frameIndex = trace.kind === 'fault-handled' ? trace.frame.index : trace.frameIndex;
        const frameAnchor = new THREE.Vector3(PHYS_X, rowY(frameIndex), 0.65);
        engine.curve = new THREE.CatmullRomCurve3([vaAnchor, ptAnchor, frameAnchor, cpuAnchor]);
      }
    }
    if (engine.curve) {
      const packetMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(
          hexColor(trace?.kind === 'tlb-miss' ? COLORS.danger : COLORS.code),
        ),
        emissiveIntensity: 1.6,
        roughness: 0.2,
      });
      engine.buildDisposables.push(packetMaterial);
      const packet = new THREE.Mesh(packetGeometry, packetMaterial);
      packet.position.copy(engine.curve.getPoint(0.72));
      content.add(packet);
      engine.packet = packet;
    }

    engine.animate = animate;
    engine.renderNow();
    engine.kick();
  }, [snapshot, selectedMappingId, animate]);

  // Reposition DOM labels after labels change or a new camera exists.
  useEffect(() => {
    projectLabelsRef.current();
    const id = requestAnimationFrame(() => projectLabelsRef.current());
    return () => cancelAnimationFrame(id);
  }, [snapshot, selectedMappingId]);

  return (
    <div
      className="relative h-[520px] w-full overflow-hidden rounded-2xl border border-line/80 bg-ink"
      data-testid="theater-3d"
    >
      <div ref={hostRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {labels.map((label) => (
          <div
            key={label.id}
            ref={(element) => {
              if (element) labelRefs.current.set(label.id, element);
              else labelRefs.current.delete(label.id);
            }}
            className={`absolute left-0 top-0 whitespace-nowrap rounded-md border bg-ink/80 px-1.5 py-0.5 text-center backdrop-blur-sm ${
              label.title ? 'border-line-strong px-2 py-1' : 'border-line/70'
            }`}
            style={{ borderLeftColor: label.tone, borderLeftWidth: 3, opacity: 0 }}
            data-3d-label={label.id}
          >
            <span
              className={`block font-mono font-semibold leading-4 ${
                label.title ? 'text-[11px]' : 'text-[10px]'
              }`}
              style={{ color: label.tone }}
            >
              {label.text}
            </span>
            {label.sub && (
              <span className="block max-w-[210px] truncate font-mono text-[9px] leading-3.5 text-muted">
                {label.sub}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3">
        <p
          data-testid="theater-3d-hint"
          className="max-w-[min(100%,390px)] rounded-lg border border-line/70 bg-ink/85 px-2.5 py-1.5 font-mono text-[9.5px] leading-4 text-muted backdrop-blur-sm"
        >
          左键拖动旋转 · 滚轮缩放 · 右键 / Shift 拖动平移 · 方向键也可旋转
        </p>
        <button
          type="button"
          data-testid="theater-3d-reset"
          onClick={() => engineRef.current?.resetView()}
          className="pointer-events-auto rounded-lg border border-line-strong bg-ink/85 px-2.5 py-1.5 text-[11px] text-paper/85 backdrop-blur-sm transition-colors hover:border-code/50 hover:text-code"
        >
          复位视角
        </button>
      </div>
    </div>
  );
}
