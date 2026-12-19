// Small seeded PRNG (mulberry32) so every playthrough is reproducible from its seed.
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => Math.floor(lo + (hi - lo + 1) * next()),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    weighted(entries) { // [[value, weight], ...]
      let total = 0; for (const [, w] of entries) total += w;
      let r = next() * total;
      for (const [v, w] of entries) { if ((r -= w) <= 0) return v; }
      return entries[entries.length - 1][0];
    },
  };
}
export const randomSeed = () => (Math.random() * 2 ** 31) >>> 0;
