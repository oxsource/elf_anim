export type OrbitView = {
  /** Horizontal orbit angle around +Y, radians. */
  theta: number;
  /** Polar angle from +Y, radians. */
  phi: number;
  /** Zoom factor: > 1 moves the camera closer. */
  zoom: number;
  panX: number;
  panY: number;
};

export type Vec3 = [number, number, number];

export const ORBIT_TARGET_Y = 0.2;
export const ORBIT_BASE_Y = 6.6;
export const ORBIT_BASE_Z = 21.5;
export const ORBIT_DEFAULT_DISTANCE = Math.hypot(ORBIT_BASE_Y - ORBIT_TARGET_Y, ORBIT_BASE_Z);
export const ORBIT_DEFAULT_PHI = Math.atan2(ORBIT_BASE_Z, ORBIT_BASE_Y - ORBIT_TARGET_Y);

export const ORBIT_PHI_MIN = 0.16;
export const ORBIT_PHI_MAX = 1.82;
export const ORBIT_ZOOM_MIN = 0.55;
export const ORBIT_ZOOM_MAX = 2.4;
export const ORBIT_PAN_X_LIMIT = 18;
export const ORBIT_PAN_Y_LIMIT = 10;

const ROTATE_SPEED = 0.0062;
const PAN_SPEED = 0.0017;
const ZOOM_SPEED = 0.0012;
const WORLD_UP: Vec3 = [0, 1, 0];

export const DEFAULT_ORBIT_VIEW: OrbitView = {
  theta: 0,
  phi: ORBIT_DEFAULT_PHI,
  zoom: 1,
  panX: 0,
  panY: 0,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function wrapAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let next = ((((angle + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  if (next <= -Math.PI) next += twoPi;
  return next;
}

/** Clamp orbit state to useful limits (keeps the scene reachable and avoids flipping). */
export function clampOrbitView(view: OrbitView): OrbitView {
  return {
    theta: wrapAngle(view.theta),
    phi: clamp(view.phi, ORBIT_PHI_MIN, ORBIT_PHI_MAX),
    zoom: clamp(view.zoom, ORBIT_ZOOM_MIN, ORBIT_ZOOM_MAX),
    panX: clamp(view.panX, -ORBIT_PAN_X_LIMIT, ORBIT_PAN_X_LIMIT),
    panY: clamp(view.panY, -ORBIT_PAN_Y_LIMIT, ORBIT_PAN_Y_LIMIT),
  };
}

export function resetOrbitView(): OrbitView {
  return { ...DEFAULT_ORBIT_VIEW };
}

/** Wider aspect needs less distance; narrow viewports back the camera up to fit all four columns. */
export function fitDistanceForAspect(aspect: number): number {
  const safe = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return ORBIT_DEFAULT_DISTANCE * clamp(1.5 / safe, 1, 2.6);
}

export function orbitCameraTarget(view: OrbitView): Vec3 {
  return [view.panX, ORBIT_TARGET_Y + view.panY, 0];
}

export function orbitCameraPosition(view: OrbitView, fitDistance: number): Vec3 {
  const [tx, ty, tz] = orbitCameraTarget(view);
  const distance = fitDistance / view.zoom;
  const horizontal = distance * Math.sin(view.phi);
  return [
    tx + horizontal * Math.sin(view.theta),
    ty + distance * Math.cos(view.phi),
    tz + horizontal * Math.cos(view.theta),
  ];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** Drag with the left mouse button: orbit horizontally and vertically. */
export function applyOrbitRotate(view: OrbitView, dx: number, dy: number): OrbitView {
  return clampOrbitView({
    ...view,
    theta: view.theta - dx * ROTATE_SPEED,
    phi: view.phi - dy * ROTATE_SPEED,
  });
}

/** Drag with the right mouse button (or Shift + left): pan the camera target in the view plane. */
export function applyOrbitPan(
  view: OrbitView,
  dx: number,
  dy: number,
  fitDistance: number,
): OrbitView {
  const position = orbitCameraPosition(view, fitDistance);
  const forward = normalize(subtract(orbitCameraTarget(view), position));
  const right = normalize(cross(forward, WORLD_UP));
  const up = normalize(cross(right, forward));
  const scale = (fitDistance / view.zoom) * PAN_SPEED;
  return clampOrbitView({
    ...view,
    panX: view.panX - right[0] * dx * scale + up[0] * dy * scale,
    panY: view.panY - right[1] * dx * scale + up[1] * dy * scale,
  });
}

/** Mouse wheel / trackpad scroll: dolly in or out by changing the zoom factor. */
export function applyOrbitZoom(view: OrbitView, deltaY: number): OrbitView {
  return clampOrbitView({
    ...view,
    zoom: view.zoom * Math.exp(-deltaY * ZOOM_SPEED),
  });
}
