/**
 * The single source of truth between the page and the WebGL button. The page
 * (preloader, scroll, the hold toy) only ever writes `target`; the render loop
 * eases `current` toward it with frame-rate-independent damping, so a fast
 * flick of the wheel still reads as one smooth move.
 */
export interface SceneValues {
  /** Loading ring around the button, 0..1. */
  load: number;
  /** The button pushed in, 0..1 (the preloader's hand-off press). */
  press: number;
  /** 0 = one big button, 1 = split into a field of 1,000 small ones. */
  split: number;
  /** Fraction of the small buttons still lit (Last One Standing). */
  lit: number;
  /** Lean of the field toward the winning vote, -1..1 (Crowd vs Host). */
  twist: number;
  /** 1 while the vote colours are on (Crowd vs Host). */
  vote: number;
  /** Held down, 0..1 (the Million Button). */
  pulse: number;
  /** Where the button sits: -1 left .. 1 right of the frame. */
  x: number;
  /** Button size multiplier. */
  zoom: number;
  /** Extra glow, 0..1. */
  glow: number;
  /** 0 = the 1,000 sit on the floor, 1 = they form a 4D torus turning through the fourth axis. */
  hyper: number;
  /** Scroll velocity, about -1..1: bends the camera and speeds up the 4D turn. */
  warp: number;
}

const initial: SceneValues = { load: 0, press: 0, split: 0, lit: 1, twist: 0, vote: 0, pulse: 0, x: 0, zoom: 1, glow: 0, hyper: 0, warp: 0 };

export const scene = {
  target: { ...initial },
  current: { ...initial },
  ready: false,
  /** Bumped to fire one shockwave from the button. */
  shock: 0,
};

export function setTarget(patch: Partial<SceneValues>): void {
  Object.assign(scene.target, patch);
}
