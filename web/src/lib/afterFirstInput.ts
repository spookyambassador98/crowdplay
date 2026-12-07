/**
 * Runs `start` on the first sign of a person (pointer move, touch, scroll, key)
 * or after `fallbackMs` once the page has loaded, whichever comes first.
 * Keeps heavy, decorative work (WebGL crowd, scroll motion) off the critical
 * path, so it never competes with first paint and first input.
 */
export function afterFirstInput(start: () => void, fallbackMs = 6000): () => void {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const events = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'] as const;
  const fire = () => {
    if (done) return;
    done = true;
    cleanup();
    start();
  };
  const arm = () => {
    timer = setTimeout(fire, fallbackMs);
  };
  const cleanup = () => {
    events.forEach((e) => removeEventListener(e, fire));
    removeEventListener('load', arm);
    if (timer) clearTimeout(timer);
  };
  events.forEach((e) => addEventListener(e, fire, { once: true, passive: true }));
  if (document.readyState === 'complete') arm();
  else addEventListener('load', arm, { once: true });
  return () => {
    done = true;
    cleanup();
  };
}
