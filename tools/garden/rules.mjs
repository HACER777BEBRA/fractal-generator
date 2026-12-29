// Игрок по простым правилам — неподвижная мерка для обеих сетей и один из соперников в обучении.
export const rules = (H) => (G, side, can) => {
  const lanes = Array.from({ length: H.ROWS }, (_, r) => ({ r, n: [[0, 0, 0, 0], [0, 0, 0, 0]], near: 9 }));
  for (const u of G.units) { lanes[u.row].n[u.side][u.kind]++; if (u.k.speed) lanes[u.row].near = Math.min(lanes[u.row].near, u.x); }
  const count = (s, k) => lanes.reduce((a, l) => a + l.n[s][k], 0), pick = (kind, score, fore) => { let best = null, top = -1e9; for (const l of lanes) if (can(kind, l.r) && score(l) > top) { top = score(l); best = { kind, row: l.r, fore }; } return best; };
  const foes = (l) => l.n[1][1] + 3 * l.n[1][2] + 1.5 * l.n[1][3];
  if (side === 0) {
    const hot = lanes.filter((l) => foes(l) > 0).sort((a, b) => a.near - b.near)[0];
    if (hot && hot.near < 6 && !hot.n[0][2] && can(2, hot.r)) return { kind: 2, row: hot.r, fore: 0.8 };
    if (hot && hot.n[0][1] < Math.min(4, foes(hot) + 1) && can(1, hot.r)) return { kind: 1, row: hot.r, fore: 0.3 };
    if (hot && foes(hot) >= 3 && !hot.n[0][3] && can(3, hot.r)) return { kind: 3, row: hot.r, fore: 0.4 };
    if (count(0, 0) < 5) return pick(0, (l) => -l.n[0][0], 0);
    return pick(1, (l) => foes(l) - 2 * l.n[0][1], 0.3);
  }
  if (count(1, 0) < 4) return pick(0, (l) => -l.n[1][0] - l.n[0][1], 0);
  const soft = (l) => -l.n[0][1] - l.n[0][2] - l.n[0][3] + 0.4 * foes(l), t = Math.floor(G.clock / 12) % 3;
  return pick([1, 2, 3][t], soft, 0);
};
