/**
 * Server-only clock read.
 *
 * The floor board seeds its timer from this value so the server-rendered HTML and
 * the first client render show the same numbers (React hydration), then the
 * component ticks locally. Calling Date.now() inline in a component would be
 * flagged as impure render behaviour.
 */
export function serverNowMs(): number {
  return Date.now();
}
