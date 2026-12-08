/**
 * The single source of truth between scroll and WebGL. Scroll (and the
 * preloader, and the hold button) only ever write `target`; the render loop
 * eases `current` toward it with frame-rate-independent damping, so a fast
 * flick of the wheel still reads as one smooth move.
 */
export interface SceneValues {
  /** 0 = a single point, 1 = the whole crowd born (preloader exit). */
  birth: number;
  /** Fraction of the crowd still lit (Last One Standing). */
  lit: number;
  /** Sideways lean of the whole crowd, -1..1 (Crowd vs Host). */
  twist: number;
  /** Extra brightness and size, 0..1 (the Million Button). */
  pulse: number;
  /** 0 = stadium bowl, 1 = folded into one point (finale). */
  collapse: number;
  /** Camera distance multiplier, 1 = default. */
  dolly: number;
  /** 0 = sky/hot palette, 1 = volt-heavy. */
  hue: number;
  /** Camera position along the crane path, 0 (aerial) .. 5 (inside the host's screen). */
  cam: number;
  /** Floodlight towers switched on, 0..4. */
  lights: number;
}

const initial: SceneValues = { birth: 0, lit: 1, twist: 0, pulse: 0, collapse: 0, dolly: 1, hue: 0, cam: 0, lights: 0 };

export const scene = {
  target: { ...initial },
  current: { ...initial },
  ready: false,
};

export function setTarget(patch: Partial<SceneValues>): void {
  Object.assign(scene.target, patch);
}

/** What the big screen on the stage shows. Writers set it; the scene redraws when `v` changes. */
export const screen = { kicker: 'CROWDPLAY LIVE', big: 'ONE HOST', sub: 'A MILLION THUMBS · SAME SECOND', v: 0 };
export function setScreen(patch: Partial<Omit<typeof screen, 'v'>>): void {
  const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => screen[k] !== patch[k]);
  if (!changed) return;
  Object.assign(screen, patch);
  screen.v++;
}
