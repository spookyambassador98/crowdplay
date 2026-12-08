/**
 * Shared motion state for the inner pages: scroll speed (v, about -1..1) and a
 * one-off "fold" kick fired on every route change. PageMotion writes it, the
 * backdrop reads it.
 */
export const warp = { v: 0, kick: 0 };
