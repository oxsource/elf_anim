import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORBIT_VIEW,
  ORBIT_DEFAULT_DISTANCE,
  ORBIT_PAN_X_LIMIT,
  ORBIT_PHI_MAX,
  ORBIT_PHI_MIN,
  ORBIT_ZOOM_MAX,
  ORBIT_ZOOM_MIN,
  applyOrbitPan,
  applyOrbitRotate,
  applyOrbitZoom,
  clampOrbitView,
  fitDistanceForAspect,
  orbitCameraPosition,
  orbitCameraTarget,
  resetOrbitView,
  wrapAngle,
} from './cameraModel';

describe('memory theater 3D camera', () => {
  it('starts at the original camera pose and keeps the target centered', () => {
    const position = orbitCameraPosition(DEFAULT_ORBIT_VIEW, ORBIT_DEFAULT_DISTANCE);
    expect(position[0]).toBeCloseTo(0, 6);
    expect(position[1]).toBeCloseTo(6.6, 6);
    expect(position[2]).toBeCloseTo(21.5, 6);
    expect(orbitCameraTarget(DEFAULT_ORBIT_VIEW)).toEqual([0, 0.2, 0]);
  });

  it('orbits with drag, clamps polar angle and wraps theta', () => {
    const rotated = applyOrbitRotate(DEFAULT_ORBIT_VIEW, 60, 0);
    expect(rotated.theta).toBeLessThan(0);
    expect(rotated.phi).toBe(DEFAULT_ORBIT_VIEW.phi);
    const up = applyOrbitRotate(DEFAULT_ORBIT_VIEW, 0, -1000);
    expect(up.phi).toBe(ORBIT_PHI_MAX);
    const down = applyOrbitRotate(DEFAULT_ORBIT_VIEW, 0, 1000);
    expect(down.phi).toBe(ORBIT_PHI_MIN);
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 6);
    expect(Math.abs(applyOrbitRotate(DEFAULT_ORBIT_VIEW, 100000, 0).theta)).toBeLessThanOrEqual(
      Math.PI,
    );
  });

  it('zooms in/out within limits and lets narrow aspect back the camera off', () => {
    const inView = applyOrbitZoom(DEFAULT_ORBIT_VIEW, -500);
    expect(inView.zoom).toBeGreaterThan(1);
    const closer = orbitCameraPosition(inView, ORBIT_DEFAULT_DISTANCE);
    expect(Math.hypot(closer[1] - 0.2, closer[2])).toBeLessThan(ORBIT_DEFAULT_DISTANCE);
    expect(applyOrbitZoom(DEFAULT_ORBIT_VIEW, -100000).zoom).toBe(ORBIT_ZOOM_MAX);
    expect(applyOrbitZoom(DEFAULT_ORBIT_VIEW, 100000).zoom).toBe(ORBIT_ZOOM_MIN);
    expect(fitDistanceForAspect(2.2)).toBeCloseTo(ORBIT_DEFAULT_DISTANCE, 6);
    expect(fitDistanceForAspect(0.9)).toBeGreaterThan(fitDistanceForAspect(1.5));
    expect(fitDistanceForAspect(0.2)).toBeCloseTo(ORBIT_DEFAULT_DISTANCE * 2.6, 6);
  });

  it('pans the camera target and clamps it within reachable bounds', () => {
    const panned = applyOrbitPan(DEFAULT_ORBIT_VIEW, 80, 50, ORBIT_DEFAULT_DISTANCE);
    expect(panned.panX).not.toBe(0);
    expect(panned.panY).not.toBe(0);
    const clamped = clampOrbitView({
      ...DEFAULT_ORBIT_VIEW,
      panX: 999,
      panY: -999,
    });
    expect(clamped.panX).toBe(ORBIT_PAN_X_LIMIT);
    expect(clamped.panY).toBe(-10);
    expect(applyOrbitPan(DEFAULT_ORBIT_VIEW, 1000000, -1000000, ORBIT_DEFAULT_DISTANCE).panX).toBe(
      -ORBIT_PAN_X_LIMIT,
    );
  });

  it('resets to the default view without mutating the constant', () => {
    const view = resetOrbitView();
    view.zoom = 2;
    expect(DEFAULT_ORBIT_VIEW.zoom).toBe(1);
    expect(resetOrbitView()).toEqual(DEFAULT_ORBIT_VIEW);
  });
});
