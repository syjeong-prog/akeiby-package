/* 용기 형상 계산: 사진 비율 + 용량 -> 실제 치수(mm). 길이는 mm, 위쪽이 +z */
const Geom = (() => {
const IN = 25.4, PI = Math.PI, sin = Math.sin, cos = Math.cos, sqrt = Math.sqrt;
// T, E, 400H, 410H, 415H (inch, 허용범위 중간값), 산/인치
const NECK = {13:[.508,.448,0,0,.452,12],15:[.575,.515,0,0,.557,12],18:[.696,.612,.371,.523,.617,8],20:[.775,.691,.371,.554,.742,8],22:[.854,.770,.371,.585,.837,8],24:[.932,.848,.400,.646,.957,8],28:[1.078,.984,.400,.708,1.082,6],33:[1.253,1.159,.403,0,0,6],38:[1.464,1.370,.403,0,0,6],40:[1.565,1.476,.403,0,0,6],43:[1.639,1.545,.403,0,0,6],48:[1.855,1.761,.403,0,0,6],53:[2.050,1.956,.408,0,0,6],58:[2.207,2.113,.408,0,0,6],63:[2.444,2.350,.408,0,0,6],70:[2.719,2.625,.408,0,0,6],89:[3.494,3.374,.535,0,0,5]};
const neckList = () => { const o = []; for (const d in NECK) [400,410,415].forEach((h, i) => { if (NECK[d][2 + i]) o.push(d + '/' + h); }); return o; };
function neckFinish(f) {
  const [d, h] = f.split('/').map(Number), n = NECK[d], r = v => Math.round(v * IN * 10) / 10;
  const T = r(n[0]), E = r(n[1]), H = r(n[{400:2,410:3,415:4}[h]]);
  return {name: f, T, E, H, I: Math.round((E - 3.1) * 10) / 10, pitch: IN / n[5], turns: h === 400 ? 1 : 1.5};
}
/* ---- 다각형 연산: 도형 = 닫힌 경로들의 배열 ---- */
const CS = 1e4, CL = ClipperLib;
const toC = P => P.map(p => p.map(([x, y]) => ({X: Math.round(x * CS), Y: Math.round(y * CS)})));
const orient = P => P.map(p => { if (!CL.Clipper.Orientation(p)) p.reverse(); return p; });
function op(type, A, B) {
  const c = new CL.Clipper(), out = new CL.Paths(), nz = CL.PolyFillType.pftNonZero;
  A.forEach(s => { const p = toC(s); c.AddPaths(s.holes ? p : orient(p), CL.PolyType.ptSubject, true); });
  (B || []).forEach(s => { const p = toC(s); c.AddPaths(s.holes ? p : orient(p), CL.PolyType.ptClip, true); });
  c.Execute(type, out, nz, nz);
  const r = out.map(p => p.map(q => [q.X / CS, q.Y / CS])); r.holes = true; return r;
}
const union = (...a) => op(CL.ClipType.ctUnion, a.filter(s => s && s.length));
const diff = (a, ...b) => op(CL.ClipType.ctDifference, [a], b.filter(s => s && s.length));
const inter = (a, b) => op(CL.ClipType.ctIntersection, [a], [b]);
const box = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
const circle = (x, y, r, n = 96) => [Array.from({length: n}, (_, i) => [x + r * cos(2 * PI * i / n), y + r * sin(2 * PI * i / n)])];
const area = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[i][1] - p[j][1]); return a / 2; };
function hull(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const h = Q => { const s = []; for (const p of Q) { while (s.length > 1 && cr(s[s.length - 2], s[s.length - 1], p) <= 0) s.pop(); s.push(p); } s.pop(); return s; };
  return [h(P).concat(h(P.slice().reverse()))];
}
function fillet(P, R) {   // 꺾인 점마다 반지름 R[i]로 둥글림
  const o = [P[0]]; o.R = P.map(() => 0);   // o.R: 자리가 모자라 줄어든 뒤의 실제 반지름
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const cs = Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1))), an = Math.acos(cs);
    if (R[i] < .05 || an > PI - .02 || an < .05) { o.push(b); continue; }
    const t = Math.min(R[i] / Math.tan(an / 2), lu * .48, lv * .48), p = [b[0] + u[0] / lu * t, b[1] + u[1] / lu * t], q = [b[0] + v[0] / lv * t, b[1] + v[1] / lv * t];
    const r = o.R[i] = t * Math.tan(an / 2), m = [(u[0] / lu + v[0] / lv), (u[1] / lu + v[1] / lv)], lm = Math.hypot(...m), d = r / sin(an / 2), ce = [b[0] + m[0] / lm * d, b[1] + m[1] / lm * d];
    let a0 = Math.atan2(p[1] - ce[1], p[0] - ce[0]), a1 = Math.atan2(q[1] - ce[1], q[0] - ce[0]); if (a1 - a0 > PI) a1 -= 2 * PI; if (a0 - a1 > PI) a1 += 2 * PI;
    for (let k = 0; k <= 18; k++) { const w = a0 + (a1 - a0) * k / 18; o.push([ce[0] + r * cos(w), ce[1] + r * sin(w)]); }
  }
  o.push(P[P.length - 1]); return o;
}
function smooth(P) {   // 폭 점들을 꺾임 없이 잇기 (단조 3차 보간). P = [[x, z], ...]
  const n = P.length, h = [], d = []; for (let i = 0; i < n - 1; i++) { h.push(P[i + 1][1] - P[i][1]); d.push((P[i + 1][0] - P[i][0]) / h[i]); }
  const t = P.map((_, i) => !i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])), o = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 8; k++) { const s = k / 8, a = s * s, b = a * s; o.push([(2 * b - 3 * a + 1) * P[i][0] + (b - 2 * a + s) * h[i] * t[i] + (3 * a - 2 * b) * P[i + 1][0] + (b - a) * h[i] * t[i + 1], P[i][1] + s * h[i]]); }
  o.push(P[n - 1]); return o;
}
class Body {
  constructor(sp, W, H, ringR, ringH, nk) {
    const b = sp.body; Object.assign(this, {W, H, ringR, ringH, nk, t: b.wall_mm || 1, tb: b.bottom_mm || 1.3, push: b.pushup_mm == null ? 1.5 : b.pushup_mm});
    const s = b.section || {type: 'round'}; this.sec = s; this.ty = s.type; this.dr = (s.type === 'oval' || s.type === 'rounded_rect') ? (s.depth_ratio || .6) : s.type === 'tube' ? 2 / PI : 1; this.tube = s.type === 'tube'; if (this.tube) { this.push = 0; this.tb = 5; }
    let pr = (b.profile || [[0, 1], [1, 1]]).slice().sort((a, c) => a[0] - c[0]); const mx = Math.max(...pr.map(p => p[1])); pr = pr.map(p => [p[0], p[1] / mx]); this.sp0 = pr.slice(1, -1);
    const L = Math.min(W * .24, H * .24); this.rb = Math.min((b.bottom_radius_ratio == null ? .08 : b.bottom_radius_ratio) * W, L); this.rs = Math.min((b.shoulder_radius_ratio == null ? .1 : b.shoulder_radius_ratio) * W, L);
    const raw = pr.map(p => [W / 2 * p[1], p[0] * H]); if (raw[0][1] > 0) raw.unshift([raw[0][0], 0]); if (raw[raw.length - 1][1] < H) raw.push([raw[raw.length - 1][0], H]);
    if (s.type === 'fluted' && s.domed && raw.length > 2) raw.splice(0, raw.length, ...smooth(raw));
    this.domed = this.ty === 'fluted' && !!s.domed;
    if (this.tube) this.rs = W / PI * .3;   // 튜브 어깨(원뿔) 높이
    const mkEdge = () => fillet([[0, 0], ...raw, [0, H]], [0, this.rb, ...raw.slice(1, -1).map(() => Math.max(this.rs, W * .12)), this.rs, 0]);
    // 바닥 모서리를 둥글려도 실제 최대 폭이 치수(W)와 같게
    const wide = Math.max(...(this.domed ? [Body.at(raw, this.rb), ...raw.filter(p => p[1] >= this.rb).map(p => p[0])] : mkEdge().slice(1, -1).map(p => p[0]))), fx = W / 2 / wide; raw.forEach(p => { p[0] *= fx; });
    this.raw = raw; const F = mkEdge(); this.edge = F.slice(1, -1); this.rad = F.R.slice(1, -1);   // raw 점마다의 둥글기
    if (this.ty === 'fluted') {
      const n = this.n = Math.max(5, Math.round(s.count || 10)); let d = (s.flute_depth_ratio || .05) * 2;
      const g = d => { const Rv = 1 - d, a = Rv * sin(PI / n), sag = 1 - Rv * cos(PI / n); return [a, sag]; };
      while (g(d)[1] > g(d)[0]) d *= .97; const [a, sag] = g(d); this.k = (a * a + sag * sag) / (2 * sag); this.rt = this.k * this.lin(H);
    }
    this.M = this.ty === 'fluted' ? 2 * this.n * Math.ceil(180 / this.n) : 360;
  }
  lin(z) { return Body.at(this.raw, z); }
  static at(P, z) { for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; if (z >= a[1] && z <= b[1] && b[1] > a[1]) return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); } return z > P[P.length - 1][1] ? P[P.length - 1][0] : P[0][0]; }
  w(z) { return Math.max(Body.at(this.edge, Math.min(Math.max(z, .002), this.H - .002)), .05); }
  lobe(z) {
    const w = this.lin(z); let r = this.k * w; const c = w - r, zc = this.H - this.rt; if (z > zc) r *= sqrt(Math.max(0, 1 - ((z - zc) / this.rt) ** 2));   // 옆선 폭에 맞춰 줄여야 단차가 없음
    const rb = Math.min(this.rb, r * .9); if (z < rb) r -= rb - sqrt(Math.max(0, rb * rb - (rb - z) ** 2)); return [c, Math.max(r, .01)];
  }
  /* 튜브: 끝(z=0)은 납작하게 접합, 어깨는 원. 어느 높이든 둘레는 같다 */
  tubePar(z) {
    const R = this.W / PI, y = Math.min(1, z / (this.H - this.rs)), b = Math.max(R * y, .4), per = a => PI * (3 * (a + b) - sqrt((3 * a + b) * (a + 3 * b))); let lo = b, hi = this.W / 2; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (per(m) < 2 * PI * R) lo = m; else hi = m; }
    const e = Math.min(1, (this.nk.E / 2 + 1.5) / R), k = z > this.H - this.rs ? 1 - (1 - e) * (z - this.H + this.rs) / this.rs : 1; return [(b > R * .999 ? R : lo) * k, b * k, 0];
  }
  par(z) { if (this.tube) return this.tubePar(z); if (this.domed) { const [c, r] = this.lobe(z); return [c, r, c + .02 * this.W]; } const w = this.w(z); if (this.ty === 'fluted') return [(1 - this.k) * w, this.k * w, (1 - this.k) * w + .01 * w]; return [w, w * this.dr, Math.min((this.sec.corner_ratio || .12) * 2 * w, w * this.dr * .98)]; }
  rho(z, th, ins = 0) {   // 극좌표 반지름
    const [a, b, c] = this.par(z);
    if (this.ty === 'fluted') { const st = 2 * PI / this.n, q = th - Math.round(th / st) * st, r = b - ins, s = a * sin(q); let v = Math.max(c - ins, .05); if (r > Math.abs(s)) v = Math.max(v, a * cos(q) + sqrt(r * r - s * s)); return v; }
    const w = Math.max(a - ins, .05), d = Math.max(b - ins, .05); if (this.ty === 'round') return w;
    const cx = Math.abs(cos(th)), sy = Math.abs(sin(th)); if (this.ty === 'oval' || this.tube) return w * d / sqrt((d * cx) ** 2 + (w * sy) ** 2);
    const r = Math.max(Math.min(c - ins, w, d), .01), t = Math.min(cx > 1e-9 ? w / cx : 1e9, sy > 1e-9 ? d / sy : 1e9), X = t * cx, Y = t * sy; if (X <= w - r || Y <= d - r) return t;
    const px = w - r, py = d - r, B = px * cx + py * sy; return B + sqrt(Math.max(0, B * B - (px * px + py * py - r * r)));
  }
  irho(z, th) { if (this.tube) return this.rho(z, th, this.t); const q = Math.min(1, Math.max(0, z / this.H * 2 - .5)), z2 = Math.min(Math.max(z - this.tb + q * (this.t + this.tb), .01), this.H);   // 아래는 바닥, 위는 어깨 두께. 가운데서 이어서 단차 없음
    return Math.min(this.rho(z, th, this.t), this.rho(z2, th, this.t)); }
  ring(z, inner, M = this.M) { const o = []; for (let i = 0; i < M; i++) { const t = 2 * PI * i / M, r = inner ? this.irho(z, t) : this.rho(z, t); o.push([r * cos(t), r * sin(t)]); } return o; }
  ext(z) { const [a, b] = this.par(z); if (this.ty !== 'fluted') return [a, b]; let x = 0, y = 0; for (const p of this.ring(z)) { x = Math.max(x, p[0]); y = Math.max(y, p[1]); } return [x, y]; }
  /* 도면에 적을 높이마다의 폭: 아래, 중간 점(허리는 실제로 가장 가는 곳), 어깨 아래. r은 그 자리의 옆선 둥글기 */
  levels() {
    if (this.tube) return []; const H = this.H, f = z => this.ext(z)[0], L = [], top = H - (this.domed ? this.rt : this.rs);
    if (this.W - 2 * f(this.rb) > 1) L.push({z: this.rb, d: 2 * f(this.rb)});
    if (!this.domed) for (let i = 1; i < this.raw.length - 1; i++) { let z = this.raw[i][1]; const [a, b, c] = [this.raw[i - 1][0], this.raw[i][0], this.raw[i + 1][0]], s = b < a && b < c ? 1 : b > a && b > c ? -1 : 0; if (z <= this.rb || z >= top) continue; if (s) { let v = s * f(z); for (let k = -30; k <= 30; k++) { const q = this.raw[i][1] + k * H / 400, w = s * f(q); if (q > this.rb && q < top && w < v - 1e-6) { v = w; z = q; } } } L.push({z, d: 2 * f(z), r: this.rad[i], p: 1, i}); }
    else for (const q of (this.sp0 || [])) if (q[0] * H > this.rb && q[0] * H < top) L.push({z: q[0] * H, d: 2 * f(q[0] * H), p: 1});
    if (this.W - 2 * f(top) > 1) L.push({z: top, d: 2 * f(top)}); return L;
  }
  footR() { const [a, b, c] = [.06, .35, .85].map(t => { const z = t * Math.min(this.rb, this.par(this.rb)[1] * .9); return [this.ext(z)[0], z]; }), h = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), s = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])); return s > 1e-9 ? h(a, b) * h(b, c) * h(a, c) / 2 / s : 0; }   // 볼륨 바닥의 옆선 둥글기를 그려진 모양에서 잼
  zs(n = 70) { const H = this.H, e = Math.min(.2, 8 / H), m = Math.floor(n / 3), s = new Set(); for (let i = 0; i <= n; i++) s.add(H * i / n); for (let i = 0; i < m; i++) { s.add(H * e * (i / m) ** 2); s.add(H - H * e * (i / m) ** 2); } return [...s].sort((a, b) => a - b); }
  get ztop() { return this.H + this.ringH + this.nk.H; }
  pushR() { return Math.min(13 / 45 * this.W, this.W * this.dr * .32); }
  iarea(z) { if (this.tube) { const [a, b] = this.par(z); return PI * Math.max(a - this.t, .05) * Math.max(b - this.t, .05); } const M = this.ty === 'fluted' ? this.n * 12 : this.ty === 'round' ? 8 : 90; if (this.ty === 'round') return PI * this.irho(z, 0) ** 2; let s = 0; for (let i = 0; i < M; i++) s += this.irho(z, 2 * PI * i / M) ** 2; return s * PI / M; }
  volume(up) {
    const lo = this.tb, hi = this.H - this.t, top = up ? Math.min(hi, up) : hi; let v = 0; const n = 60;
    if (top > lo) { const h = (top - lo) / n; for (let i = 0; i <= n; i++) v += this.iarea(lo + h * i) * (i % n ? h : h / 2); }
    const r = this.pushR(), p = this.push; v -= PI * p / 6 * (3 * r * r + p * p); const nk = PI * (this.nk.I / 2) ** 2, add = (a, b, s) => { v += Math.max(0, (up ? Math.min(b, up) : b) - a) * s; };
    if (this.ringH) { add(this.H - this.t, this.H + this.ringH - 1.2, PI * (this.ringR - 1.2) ** 2); add(this.H + this.ringH - 1.2, this.ztop, nk); } else add(this.H - this.t, this.ztop, nk);
    return v / 1000;
  }
  undercut() {
    if (this.tube) return 0;
    let best = 0;
    for (const f of [.1, .3, .5, .7]) { const P = this.ring(this.H * f).filter(p => p[1] >= -1e-9 && p[0] > -1e-9), D = this.ext(this.H * f)[1]; let mn = 1e9;
      for (let i = 1; i < 200; i++) { const y = D * i / 200; let x = -1; for (let j = 1; j < P.length; j++) { const a = P[j - 1], b = P[j]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) x = Math.max(x, a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])); } if (x < 0) break; best = Math.max(best, x - mn); mn = Math.min(mn, x); } }
    return best > .03 ? best : 0;
  }
}
const STACK = {mist: [['칼라', .46, .30], ['슬리브', .34, .07], ['버튼', .31, .19]], lotion: [['칼라', .5, .3], ['목', .2, .2], ['펌프 헤드', .36, .16]], cap: [['캡', .5, .4]], flip: [['원터치 캡', .5, .42]], foam: [['칼라', .72, .3], ['목', .26, .14], ['펌프 헤드', .52, .24]], jar: [['뚜껑', .98, .34]], tube: [['캡', .6, .3]], dropper: [['칼라', .46, .36], ['고무 벌브', .3, .55]], trigger: [['칼라', .5, .32], ['몸통', .36, .7]]};
class Model {
  constructor(sp) {
    const b = sp.body, sz = sp.size || {}, W0 = +sz.width_mm || 0, H0 = +sz.height_mm || 0, hr = b.height_ratio, self = this;
    this.sp = sp; this.warn = []; this.nk = neckFinish(sp.neck.finish); this.fill = +sp.fill_ml; this.target = this.fill * (1 + (sp.headspace_pct == null ? 14 : sp.headspace_pct) / 100); this.fixed = !!(W0 || H0);
    const mk = (W, H) => self.make(W, H), solve = (f, lo, hi) => { for (let i = 0; i < 22; i++) { const x = (lo + hi) / 2; if (f(x).volume() < self.target) lo = x; else hi = x; } return hi; };
    let W, H; if (W0 && H0) { W = W0; H = H0; } else if (W0) { W = W0; H = solve(h => mk(W, h), W * .25, W * 8); } else if (H0) { H = H0; W = solve(w => mk(w, H), Math.max(12, H * .12), H * 4); } else { W = solve(w => mk(w, w * hr), 12, 400); H = W * hr; }
    const up = x => Math.ceil(x * 2 - 1e-6) / 2; this.b = mk(W0 || up(W), H0 || up(H)); this.W = this.b.W; this.H = this.b.H; this.D = this.W * this.b.dr; this.vol = this.b.volume();
    if (this.vol < this.fill * 1.05) this.warn.push({bad: 1, t: `용량이 부족해요. 정한 크기로는 입구까지 ${this.vol.toFixed(0)}ml인데 ${this.target.toFixed(0)}ml는 필요해요. 폭이나 높이를 키우거나 한쪽을 비워 주세요.`});
    if (!(W0 && H0) && (W0 || H0) && Math.abs(this.H / this.W / hr - 1) > .06) this.warn.push({t: `정한 치수를 지키느라 높이/폭 비율이 사진 ${hr.toFixed(2)}에서 ${(this.H / this.W).toFixed(2)}로 바뀌었어요.`});
    let lo = this.b.tb, hi = this.b.ztop; for (let i = 0; i < 16; i++) { const z = (lo + hi) / 2; if (this.b.volume(z) < this.fill) lo = z; else hi = z; } this.zfill = lo;
    const L = sp.limits || {}; if (+L.max_width_mm && this.W > +L.max_width_mm) this.warn.push({bad: 1, t: `최대 폭이 ${this.W}mm라 제한 ${L.max_width_mm}mm를 넘어요.`}); if (+L.max_total_height_mm && this.top > +L.max_total_height_mm) this.warn.push({bad: 1, t: `전체 높이가 ${this.top.toFixed(1)}mm라 제한 ${L.max_total_height_mm}mm를 넘어요.`});
    { const top = 2 * this.b.par(Math.max(this.b.rb, this.H - this.b.rs - .1))[0] * (this.b.domed ? 1.4 : 1); if (this.nk.T > (this.b.tube ? this.W * 2 / PI : top) + .3 && !this.b.domed) this.warn.push({bad: 1, t: `입구(${this.nk.T}mm)가 본체 위쪽 폭(${(this.b.tube ? this.W * 2 / PI : top).toFixed(1)}mm)보다 커요. 넥 규격을 작게 하거나 본체를 키워 주세요.`}); }
    this.warn.push(...this._w); this.uc = this.b.undercut(); this.doLoop(); this.shapes();
  }
  make(W, H) {
    const s = this.sp, nk = this.nk, c = s.closure || {}, oc = s.overcap || {}, w = []; this.ct = c.type || 'mist'; const st = (c.stack_ratio && c.stack_ratio.length ? c.stack_ratio : STACK[this.ct]).map(([n, d, h]) => [n, d * W, h * W]);
    if (st[0][1] < nk.T + 2.6) st[0][1] = nk.T + 3.3; if (st[0][2] < nk.H + .2) st[0][2] = nk.H + .2 + (st.length === 1 ? 1.2 : 0);
    if (this.ct === 'mist' || this.ct === 'dropper') for (let i = 1; i < st.length; i++) st[i][1] = Math.min(st[i][1], st[i - 1][1]);
    const cap = +c.max_height_mm || 0, tot = st.reduce((a, x) => a + x[2], 0);
    if (cap && tot > cap) { const rest = tot - st[0][2]; let av = cap - st[0][2]; if (st.length === 1 || av < rest * .25 || av < 6) { w.push({bad: 1, t: `${nk.name} 넥 높이 때문에 마개를 ${cap}mm까지 낮추기 어려워요. 더 낮은 400 넥을 골라 보세요.`}); av = Math.max(av, 6); } if (st.length > 1) for (const x of st.slice(1)) x[2] *= av / rest; w.push({t: `마개 높이를 사진 비율 ${tot.toFixed(1)}mm에서 ${st.reduce((a, x) => a + x[2], 0).toFixed(1)}mm로 낮췄어요. 이 높이의 기성품이 있는지 제조사 확인이 필요해요.`}); }
    this.stack = st.map(([n, d, h]) => [n, Math.round(d * 2) / 2, Math.round(h * 10) / 10]); this.ch = this.stack.reduce((a, x) => a + x[2], 0); this.cd = Math.max(...this.stack.map(x => x[1])); this.oc = !!oc.enabled; let rr = 0, rh = 0;
    if (this.oc) { this.cw = 1.2; let od = oc.od_ratio ? oc.od_ratio * W : this.cd + 6; const need = Math.max(this.cd + 1.6, nk.T + 4) + 2 * this.cw + .6; if (od < need) { w.push({t: `마개가 들어가도록 캡 지름을 ${od.toFixed(1)}mm에서 ${need.toFixed(1)}mm로 키웠어요.`}); od = need; }
      this.cod = Math.round(od * 2) / 2; this.cid = this.cod - 2 * this.cw; rr = this.cid / 2 - .5; rh = 2.5; this.clr = .8; this.chh = Math.round((rh + this.ch + this.clr + this.cw) * 2 + .49) / 2; this.cr = .09 * W; this.rr = rr;
      if (oc.height_ratio && Math.abs(this.chh - oc.height_ratio * W) > .06 * this.chh) w.push({t: `캡 높이는 ${this.chh}mm예요. 사진 비율(${(oc.height_ratio * W).toFixed(1)}mm)대로면 마개와 맞지 않아서 조정했어요.`}); }
    this._w = w; const b = new Body(s, W, H, rr, rh, nk); this.z0 = H + rh; this.ptop = this.z0 + this.ch; this.top = Math.max(this.ptop, H + (this.oc ? this.chh : 0)); return b;
  }
  doLoop() {
    const L = this.sp.loop || {}, b = this.b, H = this.H; this.lp = !!L.enabled; if (!this.lp) return; this.ri = (+L.hole_mm || 3.2) / 2; this.ro = this.ri + 1.7; this.lth = +L.thickness_mm || 3;
    const r0 = this.oc ? this.cod / 2 + .6 : this.stack[0][1] / 2 + 1.2; this.lx = Math.round((r0 + this.ro) * 10) / 10; this.lz = H + 1.6; let lo = H - 2 * this.ro; while (b.rho(lo, 0) < this.lx - .5 && lo > H * .4) lo--;
    const pts = [H - 2.5, lo].map(z => [b.rho(z, 0) - .6, z]); let arm = hull([...circle(this.lx, this.lz - .6, this.ro * .8, 32)[0], ...pts]); if (this.oc) arm = diff(arm, box(-500, H - .1, this.cod / 2 + .4, H + 50));
    this.hole = circle(this.lx, this.lz, this.ri, 64); this.loop = diff(union(circle(this.lx, this.lz, this.ro), arm), this.hole); this.lminx = Math.min(...this.loop.flat().map(p => p[0]));
  }
  shapes() {
    const b = this.b, H = this.H, nk = this.nk, zs = b.zs(), E = nk.E / 2, Z = b.ztop, half = (X, zz = zs) => [[...X.map((x, i) => [x, zz[i]]), ...X.map((x, i) => [-x, zz[i]]).reverse()]];
    this.zsv = zs; this.secs = zs.map(z => ({z, p: b.ring(Math.min(Math.max(z, .001), H - .001))})); const ex = this.secs.map(s => [Math.max(...s.p.map(p => p[0])), Math.max(...s.p.map(p => p[1]))]);
    this.front = half(ex.map(e => e[0])); this.side = half(ex.map(e => e[1])); const cut = half(zs.map(z => b.rho(Math.min(Math.max(z, .001), H - .001), 0))), r = this.pr = b.pushR(), h = b.push, R = h ? (r * r + h * h) / (2 * h) : 0;
    const dome = dz => h ? [[[-r, -1 + dz], ...Array.from({length: 61}, (_, i) => { const x = (i - 30) * r / 30; return [x, h - R + sqrt(R * R - x * x) + dz]; }), [r, -1 + dz]]] : [];
    let cavT; if (b.ringH) { const q = this.rr, j = q + .3, rh = b.ringH; this.ringS = [[[-q, H - 1], [q, H - 1], [q, H + 1.4], [j, H + 1.8], [q, H + 2.2], [q - .3, H + rh], [-q + .3, H + rh], [-q, H + 2.2], [-j, H + 1.8], [-q, H + 1.4]]]; cavT = union(box(-(q - 1.2), H - b.t - 1.5, q - 1.2, H + rh - 1.2), box(-nk.I / 2, H, nk.I / 2, Z + 1)); } else { this.ringS = []; cavT = box(-nk.I / 2, H - b.t - 1, nk.I / 2, Z + 1); }
    const iz = [...new Set([...Array.from({length: 91}, (_, i) => b.tb + (H - b.t - b.tb) * i / 90), ...zs.filter(z => z > b.tb && z < H - b.t)])].sort((a, c) => a - c), cav = diff(half(iz.map(z => b.irho(z, 0)), iz), dome(b.tb));
    this.solid = diff(union(cut, this.ringS, box(-E, H - .5, E, Z), this.lp ? this.loop : null), dome(0), this.lp ? this.hole : null); this.cut = diff(this.solid, union(cav, cavT)); this.full = [this.solid.slice().sort((a, c) => Math.abs(area(c)) - Math.abs(area(a)))[0]];
    if (this.oc) { const o = this.cod / 2, ot = o - .3, ih = this.chh - this.cw, f = this.cf = Math.min(this.cr, this.chh * .3, o * .6), i = this.cid / 2, fi = Math.max(f - this.cw, .5), Q = PI / 48, tr = (a, at, hh, f) => [[[-a, H], [a, H], ...Array.from({length: 25}, (_, t) => [at - f + f * cos(t * Q), H + hh - f + f * sin(t * Q)]), ...Array.from({length: 25}, (_, t) => [-at + f - f * sin(t * Q), H + hh - f + f * cos(t * Q)])]];
      this.cap = tr(o, ot, this.chh, f); const bead = s => [[[s * (i + .1), H + .5], [s * (i - .45), H + .9], [s * (i + .1), H + 1.3]]]; this.capcut = diff(this.cap, diff(union(tr(i, i - .3, ih, fi), box(-i, H - 1, i, H + .1)), bead(1), bead(-1))); }
    let z = this.z0; this.parts = this.stack.map(([n, d, hh]) => { const p = [n, d, hh, z]; z += hh; return p; });
  }
  valleys() {
    const b = this.b, H = this.H, L = []; if (b.ty !== 'fluted') return [];
    const n = b.n; let env = null; if (b.domed) { const rt = b.rt, zc = H - rt, c = b.lobe(H - .01)[0], C = []; for (let i = 0; i < n; i++) if (sin(2 * PI * i / n) <= .01) C.push(c * cos(2 * PI * i / n)); env = x => Math.max(0, ...C.filter(q => Math.abs(x - q) < rt).map(q => zc + sqrt(rt * rt - (x - q) ** 2))); }
    const minY = (P, x) => { let m = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], c = P[i]; if ((a[0] - x) * (c[0] - x) <= 0 && a[0] !== c[0]) m = Math.min(m, a[1] + (c[1] - a[1]) * (x - a[0]) / (c[0] - a[0])); } return m; };
    for (let i = 0; i < n; i++) {
      const a = (2 * i + 1) * PI / n, ca = cos(a), sa = sin(a); if (sa > -.02) continue; let cur = []; const vis = new Set();
      for (const {z, p} of this.secs) { const r = b.rho(Math.min(Math.max(z, .001), H - .001), a), x = r * ca, y = r * sa; let ok = y <= minY(p, x) + .12; if (env && z > env(x) + .02) ok = false; if (ok) { cur.push([x, z]); vis.add(z); } else { if (cur.length > 1) L.push(cur); cur = []; } }
      if (cur.length > 1) L.push(cur);
      for (const j of [i, i + 1]) { const t = 2 * j * PI / n, tc = cos(t), ts = sin(t); if (ts >= sa || tc * ca <= 0) continue; const lim = [], sg = Math.sign(ca);
        for (const {z} of this.secs) { if (vis.has(z)) continue; const zz = Math.min(Math.max(z, .001), H - .001), [c, r] = b.par(zz), x = c * Math.abs(tc) + r, vx = Math.abs(b.rho(zz, a) * ca); if (x > vx + .05 && (!env || z < H - b.rt || z <= env(sg * (x - .05)) + .3)) lim.push([sg * x, z]); }
        if (lim.length > 1) L.push(lim); }
    }
    if (env) { const lim = Math.max(this.oc ? this.rr : this.nk.E / 2, b.lobe(H - .01)[0]); L.push(Array.from({length: 241}, (_, i) => { const x = -lim + 2 * lim * i / 240; return [x, env(x)]; })); }
    return L;
  }
}
return {Model, Body, neckList, neckFinish, STACK, union, diff, inter, box, circle, area};
})();
if (typeof module !== 'undefined') module.exports = Geom;
