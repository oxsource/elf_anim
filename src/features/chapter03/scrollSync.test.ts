// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { centeredScrollTop } from './scrollSync';

describe('scrollSync · keep selected rows inside their own column', () => {
  it('centres a target below the viewport and never returns a negative scrollTop', () => {
    // Container occupies y=100..600; target currently at y=900..920 while scrollTop=0.
    expect(
      centeredScrollTop(0, { top: 100, height: 500 }, { top: 900, height: 20 }),
    ).toBe(560);

    // A target above the container clamps to the top.
    expect(
      centeredScrollTop(0, { top: 100, height: 500 }, { top: 50, height: 20 }),
    ).toBe(0);
  });

  it('accounts for the current scroll position when the target is already scrolled', () => {
    // scrollTop=200 shifts the target's content position to 200 + (400 - 100) = 500.
    // Centring a 20px row in a 500px viewport puts it at content y=240 -> scrollTop 260.
    expect(
      centeredScrollTop(200, { top: 100, height: 500 }, { top: 400, height: 20 }),
    ).toBe(260);
  });
});
