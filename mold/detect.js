/* 사진에서 용기 윤곽을 대략 찾는다 (Claude 없이 브라우저만으로). 단색 배경 제품 사진용 */
const Detect = (() => {
const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
/* 줄마다 잰 폭(위 -> 아래)을 본체와 마개로 나눈다 */
function parts(sm) {
  const n = sm.length, so = sm.slice().sort((a, b) => a - b), mx = so[Math.min(n - 1, Math.floor(n * .93))], gap = Math.max(3, Math.round(n * .07));
  let lo = n - 1; while (lo > 0 && sm[lo] <= mx * .85) lo--; let sh = lo; for (let i = lo; i >= 0 && sh - i <= gap; i--) if (sm[i] > mx * .7) sh = i; while (sh > 0 && sm[sh - 1] > mx * .62 && sm[sh - 1] < sm[sh]) sh--;
  // 옆선: 튀는 줄을 무시하는 직선(중앙값 기울기). 직선이 안 맞으면 다섯 점 곡선
  const H = n - sh, t = i => (n - 1 - i) / Math.max(1, H - 1); let I = []; for (let i = sh; i < n; i++) if (t(i) > .12 && t(i) < .84) I.push(i);
  for (const i of I) if (i + 3 < n && Math.abs(sm[i + 3] - sm[i]) > mx * .06) { const a = I.filter(q => q <= i), b = I.filter(q => q > i + 3), v = a.length >= b.length ? a : b; if (v.length > H * .25) I = v; break; }   // 갑자기 튀면 긴 쪽만 믿는다
  const sl = []; for (let a = 0; a < I.length; a += 2) for (let b = a + (I.length >> 2); b < I.length; b += 3) sl.push((sm[I[b]] - sm[I[a]]) / (t(I[b]) - t(I[a]))); const m = sl.length ? med(sl) : 0, c = I.length ? med(I.map(i => sm[i] - m * t(i))) : mx, rs = I.map(i => Math.abs(sm[i] - c - m * t(i))).sort((a, b) => a - b), T3 = (a, b) => { const v = I.filter(i => t(i) >= a && t(i) < b).map(i => sm[i] - c - m * t(i)); return v.length ? med(v) : 0; }, line = !rs.length || rs[Math.floor(rs.length * .5)] < mx * .03 && Math.abs(T3(.36, .6) - (T3(.12, .36) + T3(.6, .84)) / 2) < mx * .04;
  let prof; if (line) prof = [[0, c], [1, c + m]]; else prof = [0, .25, .5, .75, 1].map(f => { const q = Math.min(Math.max(f, .1), .86), w = I.concat([sh, n - 1]).filter(i => Math.abs(t(i) - q) < .06).map(i => sm[i]); return [f, w.length ? med(w) : mx]; });
  const hw = prof[0][1] / 2; prof = prof.map(p => [p[0], +(p[1] / 2 / hw).toFixed(3)]); const segs = [];
  let i = sh - 1; while (i >= 0) { let j = i, vals = []; while (j >= 0 && (vals.length < 3 || Math.abs(sm[j] - med(vals)) < Math.max(3, mx * .05))) vals.push(sm[j--]); if (vals.length > n * .02) segs.push([med(vals), vals.length]); else if (segs.length) segs[segs.length - 1][1] += vals.length; i = j; }
  while (segs.length > 3) { const m = segs.reduce((a, s, q) => q && s[1] < segs[a][1] ? q : a, 1); segs[m - 1][1] += segs[m][1]; segs.splice(m, 1); }
  return {sh, hw, segs: segs.filter(s => s[0] < hw * 2.1 || s[1] > n * .06), prof};
}
function run(img, W0, H0) {
  const k = 320 / Math.max(W0, H0), w = Math.round(W0 * k), h = Math.round(H0 * k), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d', {willReadFrequently: true}); x.drawImage(img, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, N = w * h, bw = Math.max(3, Math.round(w * .03));
  // 배경색: 줄마다 좌우 가장자리 색을 이어서 추정 (위아래로 밝기가 변하는 배경 대응)
  const D = new Float32Array(N), L = [], R = [];
  for (let y = 0; y < h; y++) { const g = (a, b) => [0, 1, 2].map(c => { const v = []; for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) for (let i = a; i < b; i++) v.push(d[(yy * w + i) * 4 + c]); return med(v); }); L.push(g(0, bw)); R.push(g(w - bw, w)); }
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { let s = 0; for (let c = 0; c < 3; c++) { const b = L[y][c] + (R[y][c] - L[y][c]) * i / w, v = d[(y * w + i) * 4 + c] - b; s += v * v; } D[y * w + i] = Math.sqrt(s); }
  const noise = med([...Array(400)].map((_, i) => { const y = Math.floor(i / 400 * h), q = (i % 2) ? i % bw : w - 1 - i % bw; return D[y * w + q]; })), hist = new Array(256).fill(0); for (const v of D) hist[Math.min(255, v | 0)]++;
  let sum = 0, sB = 0, wB = 0, best = 0, th = 20; hist.forEach((n, i) => sum += n * i); hist.forEach((n, i) => { wB += n; if (!wB || wB === N) return; sB += n * i; const a = sB / wB, b = (sum - sB) / (N - wB), v = wB * (N - wB) * (a - b) ** 2; if (v > best) { best = v; th = i; } }); th = Math.max(noise * 3 + 5, Math.min(th * .6, 40), 9);
  let M = new Uint8Array(N); for (let i = 0; i < N; i++) M[i] = D[i] > th ? 1 : 0;
  const mor = (A, v, r) => { const B = A.slice(); for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (A[y * w + i] === v) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const p = y + a, q = i + b; if (p >= 0 && q >= 0 && p < h && q < w) B[p * w + q] = v; } return B; }; M = mor(mor(M, 1, 2), 0, 2);
  // 배경에서 닿지 않는 안쪽 구멍 채우기
  const out = new Uint8Array(N), st = []; for (let i = 0; i < w; i++) st.push(i, (h - 1) * w + i); for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1); while (st.length) { const p = st.pop(); if (out[p] || M[p]) continue; out[p] = 1; const c = p % w; if (c) st.push(p - 1); if (c < w - 1) st.push(p + 1); if (p >= w) st.push(p - w); if (p < N - w) st.push(p + w); }
  const lab = new Int32Array(N); let id = 0, top = null; for (let s = 0; s < N; s++) { if (out[s] || lab[s]) continue; id++; const q = [s]; lab[s] = id; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, edge = 0; while (q.length) { const p = q.pop(), c = p % w, r = (p - c) / w; n++; x0 = Math.min(x0, c); x1 = Math.max(x1, c); y0 = Math.min(y0, r); y1 = Math.max(y1, r); if (!c || c === w - 1 || !r) edge++; for (const t of [c ? p - 1 : -1, c < w - 1 ? p + 1 : -1, p - w, p + w]) if (t >= 0 && t < N && !out[t] && !lab[t]) { lab[t] = id; q.push(t); } } const tall = (y1 - y0) / (x1 - x0 + 1), sc = n * (tall > .9 ? 1 : .4) * (edge > 6 ? .4 : 1); if (!top || sc > top.sc) top = {id, sc, n, x0, x1, y0, y1}; }
  if (!top || top.n < N * .01) return null;
  const rows = []; for (let y = top.y0; y <= top.y1; y++) { let bs = 0, ba = 0, bb = 0, a = -1; for (let i = top.x0; i <= top.x1 + 1; i++) { const on = i <= top.x1 && lab[y * w + i] === top.id; if (on && a < 0) a = i; if (!on && a >= 0) { if (i - a > bs) { bs = i - a; ba = a; bb = i; } a = -1; } } rows.push([bs, (ba + bb) / 2]); }
  const sm = rows.map((_, i) => med(rows.slice(Math.max(0, i - 2), i + 3).map(r => r[0]))), n = sm.length, mx = Math.max(...sm), cx = med(rows.filter((r, i) => sm[i] > mx * .6).map(r => r[1]));
  const u = v => v / k, q = parts(sm), H = n - q.sh; return {cx: u(cx), bottom: u(top.y0 + n), top: u(top.y0 + q.sh), hw: u(q.hw), prof: q.prof, stack: q.segs.map(s => [u(s[0]), u(s[1])]), total: u(n), solid: top.n / (mx * n) > .5 && n / mx > .4 && n / mx < 6 && mx < w * .9, conf: q.segs.length && H / mx > .5 && H / mx < 4.5 && top.n / (mx * n) > .5};
}
/* 사용자가 네모로 감싼 용기 하나의 윤곽. 배경과 색이 비슷해도 좌우 대칭인 경계를 이어서 찾는다 */
function box(img, b) {
  const bw = b[2] - b[0], bh = b[3] - b[1], k = Math.min(260 / bh, 200 / bw), pad = Math.round(Math.max(8, bw * k * .14)), iw = Math.round(bw * k), h = Math.round(bh * k), w = iw + 2 * pad, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d', {willReadFrequently: true}); x.imageSmoothingQuality = 'high'; x.drawImage(img, b[0] - pad / k, b[1], w / k, bh, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, px = (i, y, c) => d[(y * w + i) * 4 + c];
  const G = new Float32Array(w * h), D = new Float32Array(w * h), side = (a, z) => [...Array(h).keys()].map(y => [0, 1, 2].map(c => { const v = []; for (let yy = Math.max(0, y - 5); yy <= Math.min(h - 1, y + 5); yy += 2) for (let i = a; i < z; i++) if (d[(yy * w + i) * 4 + 3]) v.push(px(i, yy, c)); return v.length ? med(v) : null; })), L = side(0, pad - 2), R = side(w - pad + 2, w);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { let g = 0, s = 0; for (let c = 0; c < 3; c++) { const l = L[y][c] == null ? R[y][c] : L[y][c], r = R[y][c] == null ? l : R[y][c]; s += (px(i, y, c) - l - (r - l) * i / w) ** 2; if (i > 1 && i < w - 2) { let t = 0; for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) t += px(i + 1, yy, c) + px(i + 2, yy, c) * .5 - px(i - 1, yy, c) - px(i - 2, yy, c) * .5; g += (t / 4.5) ** 2; } } D[y * w + i] = Math.sqrt(s); G[y * w + i] = Math.sqrt(g); }
  const gs = Array.from(G).sort((a, c) => a - c), cap = Math.max(4, gs[gs.length * .93 | 0]), hi = Math.max(8, Array.from(D).sort((a, c) => a - c)[D.length * .8 | 0]), M = Math.round(iw / 2 * 1.05); let best = null;
  const solve = cx => {
    const E = new Float32Array(h * (M + 1)), B = new Int16Array(h * (M + 1)); let P = null;
    for (let y = 0; y < h; y++) {
      const e = new Float32Array(M + 1), at = (A, i) => i < 0 || i >= w ? 0 : A[y * w + i]; let out = 0; for (let r = M; r >= 2; r--) { const l = cx - r, q = cx + r; e[r] = Math.sqrt(Math.min(at(G, l), cap) / cap) + Math.sqrt(Math.min(at(G, q), cap) / cap) + .35 * r / M - out * 1.6 / M * 6; out += Math.min(1, Math.min(at(D, l), at(D, q)) / hi) / 6; } e[0] = e[1] = -2;
      const N = new Float32Array(M + 1); if (!P) for (let r = 0; r <= M; r++) N[r] = e[r]; else { const jump = 3; let mb = 0; for (let r = 1; r <= M; r++) if (P[r] > P[mb]) mb = r; for (let r = 0; r <= M; r++) { let v = P[mb] - jump, a = mb; for (let t = Math.max(0, r - 3); t <= Math.min(M, r + 3); t++) { const s = P[t] - Math.abs(t - r) * .12; if (s > v) { v = s; a = t; } } N[r] = v + e[r]; B[y * (M + 1) + r] = a; } } P = N;
    }
    let r = 0; for (let i = 1; i <= M; i++) if (P[i] > P[r]) r = i; const s = P[r], W = new Array(h); for (let y = h - 1; y >= 0; y--) { W[y] = r; if (y) r = B[y * (M + 1) + r]; } return {s, W, cx};
  };
  const c0 = pad + iw / 2 | 0, sp = Math.max(2, Math.round(iw * .06)); for (let c = c0 - sp; c <= c0 + sp; c++) { const r = solve(c); if (!best || r.s > best.s) best = r; }
  const sm = best.W.map((_, i, A) => 2 * med(A.slice(Math.max(0, i - 2), i + 3))), q = parts(sm), u = v => v / k; let seam = 0, sv = 0;   // 가장 뚜렷한 가로 경계 (뚜껑과 본체 사이)
  for (let y = Math.round(h * .1); y < h * .6; y++) { let t = 0, m = 0; for (let i = best.cx - best.W[y] * .7 | 0; i < best.cx + best.W[y] * .7; i++) { let g = 0; for (let c = 0; c < 3; c++) g += Math.abs(px(i, Math.min(h - 1, y + 1), c) - px(i, y - 1, c)); t += Math.min(g, 60); m++; } if (t / m > sv) { sv = t / m; seam = y; } }
  return {cx: b[0] + u(best.cx - pad + .5), bottom: b[3], top: b[1] + u(q.sh), hw: u(q.hw), prof: q.prof, stack: q.segs.map(s => [u(s[0]), u(s[1])]), total: bh, seam: b[1] + u(seam), rows: sm.map(u), conf: best.s / h > .55};
}
return {run, box};
})();
