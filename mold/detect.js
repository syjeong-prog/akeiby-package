/* 사진에서 용기 윤곽을 대략 찾는다 (Claude 없이 브라우저만으로). 단색 배경 제품 사진용 */
const Detect = (() => {
const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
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
  let sh = n - 1; for (let i = n - 1; i >= 0; i--) if (sm[i] > mx * .85) { sh = i; break; } while (sh > 0 && sm[sh - 1] > mx * .62) sh--;
  const H = n - sh, prof = []; for (const f of [0, .25, .5, .75, 1]) { const i = Math.round(n - 1 - Math.min(Math.max(f, .1), .86) * (H - 1)); prof.push([f, sm[Math.max(0, Math.min(n - 1, i))]]); }
  const hw = prof[0][1] / 2, P = prof.map(p => [p[0], +(p[1] / 2 / hw).toFixed(3)]), line = P.every(p => Math.abs(p[1] - (P[0][1] + (P[4][1] - P[0][1]) * p[0])) < .035), segs = [];
  let i = sh - 1; while (i >= 0) { let j = i, vals = []; while (j >= 0 && (vals.length < 3 || Math.abs(sm[j] - med(vals)) < Math.max(3, mx * .05))) vals.push(sm[j--]); if (vals.length > n * .02) segs.push([med(vals), vals.length]); else if (segs.length) segs[segs.length - 1][1] += vals.length; i = j; }
  while (segs.length > 3) { const m = segs.reduce((a, s, q) => q && s[1] < segs[a][1] ? q : a, 1); segs[m - 1][1] += segs[m][1]; segs.splice(m, 1); }
  const u = v => v / k; return {cx: u(cx), bottom: u(top.y0 + n), top: u(top.y0 + sh), hw: u(hw), prof: line ? [P[0], P[4]] : P, stack: segs.map(s => [u(s[0]), u(s[1])]), conf: segs.length && H / mx > .5 && H / mx < 4.5 && top.n / (mx * n) > .5};
}
return {run};
})();
