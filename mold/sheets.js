/* 도면 4장을 '그리기 명령' 목록으로 만든다. 화면(canvas)과 PDF가 같은 명령을 쓴다. 단위 mm, 왼쪽 아래가 원점 */
const Sheets = (() => {
const PI = Math.PI, sin = Math.sin, cos = Math.cos, K = [0, 0, 0, 1], DC = [1, .75, 0, .15], RED = [0, .95, .9, 0], GR = [0, 0, 0, .55], WH = [0, 0, 0, 0], BL = [1, .3, 0, 0];
const {box, union, diff, inter} = Geom, f1 = x => x.toFixed(1), g = x => String(+(+x).toFixed(2));
let F = null, cache = {};
const setFonts = f => { F = f; cache = {}; };
function glyph(ch, f) {
  const k = f + ch; if (cache[k]) return cache[k];
  const ft = F[f], gl = ft.charToGlyph(ch), u = ft.unitsPerEm, o = []; let cx = 0, cy = 0;
  for (const c of gl.path.commands) {
    if (c.type === 'M') { o.push(0, c.x / u, c.y / u); cx = c.x; cy = c.y; } else if (c.type === 'L') { o.push(1, c.x / u, c.y / u); cx = c.x; cy = c.y; }
    else if (c.type === 'C') { o.push(2, c.x1 / u, c.y1 / u, c.x2 / u, c.y2 / u, c.x / u, c.y / u); cx = c.x; cy = c.y; }
    else if (c.type === 'Q') { o.push(2, (cx + 2 / 3 * (c.x1 - cx)) / u, (cy + 2 / 3 * (c.y1 - cy)) / u, (c.x + 2 / 3 * (c.x1 - c.x)) / u, (c.y + 2 / 3 * (c.y1 - c.y)) / u, c.x / u, c.y / u); cx = c.x; cy = c.y; } else o.push(3);
  }
  return cache[k] = {o, w: gl.advanceWidth / u, ok: gl.index !== 0 || ch === ' '};
}
const tw = (t, z, f = 'R') => { let w = 0; for (const c of String(t)) w += glyph(c, f).w; return w * z; };
function wrap(t, w, z, f = 'R') {
  const R = []; for (const para of String(t).split('\n')) { let cur = ''; for (let wd of para.split(' ')) { const n = cur ? cur + ' ' + wd : wd; if (tw(n, z, f) <= w) { cur = n; continue; } if (cur) R.push(cur); while (tw(wd, z, f) > w) { let i = wd.length; while (i > 1 && tw(wd.slice(0, i), z, f) > w) i--; R.push(wd.slice(0, i)); wd = wd.slice(i); } cur = wd; } R.push(cur); } return R;
}
class Pg {
  constructor() { this.c = []; this.prob = []; this.st(); }
  st(w = .18, col = K, dash) { this.s = {w, c: col, d: dash || null}; }
  put(p, stroke, fill, eo) { this.c.push({p, s: stroke ? this.s : null, f: fill || null, eo: !!eo}); }
  pl(pts, close, fill) { const p = []; pts.forEach((q, i) => p.push(i ? 1 : 0, q[0], q[1])); if (close) p.push(3); this.put(p, true, fill); }
  rings(rs, fill) { const p = []; rs.forEach(r => { r.forEach((q, i) => p.push(i ? 1 : 0, q[0], q[1])); p.push(3); }); this.put(p, true, fill, true); }
  line(a, b) { this.pl([a, b]); }
  circ(x, y, r) { const k = .5523 * r; this.put([0, x + r, y, 2, x + r, y + k, x + k, y + r, x, y + r, 2, x - k, y + r, x - r, y + k, x - r, y, 2, x - r, y - k, x - k, y - r, x, y - r, 2, x + k, y - r, x + r, y - k, x + r, y, 3], true); }
  rect(x, y, w, h, fill) { this.pl([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, fill); }
  img(src, x, y, w, h) { this.c.push({img: src, x, y, w, h}); }
  text(x, y, t, z = 2.6, o = {}) {
    const f = o.f || 'R', w = tw(t, z, f), dx = o.a === 'c' ? -w / 2 : o.a === 'r' ? -w : 0, r = o.rot ? 1 : 0, p = []; t = String(t);
    if (r ? (x < 9 || x > 411 || y + dx < 8 || y + dx + w > 289) : (x + dx < 8 || x + dx + w > 412)) this.prob.push('도면 틀을 벗어난 글자가 있어요: ' + t);
    const T = (a, b) => r ? [x - b, y + a] : [x + a, y + b];
    if (o.bg) { const q = [[dx - .4, -.5], [dx + w + .4, -.5], [dx + w + .4, z * .95], [dx - .4, z * .95]].map(v => T(...v)); this.put([0, ...q[0], 1, ...q[1], 1, ...q[2], 1, ...q[3], 3], false, WH); }
    let X = dx; for (const ch of t) { const gl = glyph(ch, f); if (!gl.ok) this.prob.push('글꼴에 없는 글자가 있어요: ' + ch); const o2 = gl.o; for (let i = 0; i < o2.length;) { const k = o2[i++]; p.push(k); for (let n = [1, 1, 3, 0][k]; n--;) { p.push(...T(X + o2[i] * z, o2[i + 1] * z)); i += 2; } } X += gl.w * z; }
    if (p.length) this.put(p, false, o.col || K);
  }
  arrow(x, y, a, L = 2.2, w = .36) { const c = cos(a), s = sin(a); this.st(.05, DC); this.pl([[x, y], [x - L * c + w * s, y - L * s - w * c], [x - L * c - w * s, y - L * s + w * c]], true, DC); }
  leader(p, q, lines, a, z = 2.5) { this.st(.13, DC); this.line(p, q); const s = a === 'r' ? -1 : 1, e = q[0] + 2.5 * s; this.line(q, [e, q[1]]); this.arrow(p[0], p[1], Math.atan2(p[1] - q[1], p[0] - q[0])); lines.forEach((t, i) => this.text(e + .8 * s, q[1] - .9 - i * 3.7, t, z, {a: a || 'l', col: DC})); }
  dim(p, q, o, t, z, v) {
    if (p > q) [p, q] = [q, p]; const A = v ? PI / 2 : 0, P = v ? (a, b) => [b, a] : (a, b) => [a, b], sm = q - p < 7, w = tw(t, z); this.st(.13, DC);
    if (sm) { this.line(P(p - 4, o), P(q + 4, o)); this.arrow(...P(p, o), A); this.arrow(...P(q, o), A + PI); } else { this.line(P(p, o), P(q, o)); this.arrow(...P(p, o), A + PI); this.arrow(...P(q, o), A); }
    const mid = q - p > w + 1, m = mid ? (p + q) / 2 : q + (sm ? 4.6 : 1), a = mid ? 'c' : 'l'; if (v) this.text(o - .8, m, t, z, {a, rot: 1, col: DC, bg: 1}); else this.text(m, o + .8, t, z, {a, col: DC, bg: 1});
  }
}
class View {
  constructor(c, x, y, k) { Object.assign(this, {c, x, y, k}); }
  p(u, v) { return [this.x + u * this.k, this.y + v * this.k]; }
  lines(L, w = .28, col = K, d) { this.c.st(w, col, d); L.forEach(l => l.length > 1 && this.c.pl(l.map(q => this.p(...q)))); }
  shape(s, w = .35, col = K, fill) { if (!s || !s.length) return; this.c.st(w, col); const r = s.map(p => p.map(q => this.p(...q))); if (fill) this.c.rings(r, fill); else r.forEach(p => this.c.pl(p, true)); }
  hatch(s, gap = 1.3, ang = 45) {
    if (!s.length) return; this.c.st(.09, [0, 0, 0, .6]); const a = ang * PI / 180, ca = cos(a), sa = sin(a), R = s.map(p => p.map(([x, y]) => [x * ca + y * sa, -x * sa + y * ca])); let lo = 1e9, hi = -1e9; R.forEach(p => p.forEach(q => { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); })); const st = gap / this.k, seg = [];
    for (let y = Math.ceil(lo / st) * st + 1e-5; y < hi; y += st) { const X = []; R.forEach(p => { for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const A = p[j], B = p[i]; if ((A[1] > y) !== (B[1] > y)) X.push(A[0] + (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1])); } }); X.sort((m, n) => m - n); for (let i = 0; i + 1 < X.length; i += 2) seg.push(0, ...this.p(X[i] * ca - y * sa, X[i] * sa + y * ca), 1, ...this.p(X[i + 1] * ca - y * sa, X[i + 1] * sa + y * ca)); }
    if (seg.length) this.c.put(seg, true);
  }
  cl(a, b, e = 5) { const p = this.p(...a), q = this.p(...b), d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / d * e, uy = (q[1] - p[1]) / d * e; this.c.st(.13, RED, [6, 1.2, 1.2, 1.2]); this.c.line([p[0] - ux, p[1] - uy], [q[0] + ux, q[1] + uy]); }
  hd(u1, u2, v, off, t, z = 2.7) { const a = this.p(u1, v), b = this.p(u2, v), y = a[1] + off, s = off > 0 ? 1 : -1; this.c.st(.11, DC); [a, b].forEach(p => this.c.line([p[0], p[1] + s], [p[0], y + s * 1.3])); this.c.dim(a[0], b[0], y, t, z, false); }
  vd(v1, v2, x, t, u1 = 0, u2 = u1, z = 2.7) { const a = this.p(u1, v1), b = this.p(u2, v2), s = x > a[0] ? 1 : -1; this.c.st(.11, DC); [a, b].forEach(p => this.c.line([p[0] + s, p[1]], [x + s * 1.3, p[1]])); this.c.dim(a[1], b[1], x, t, z, true); }
}
const SC = [[5, '5:1'], [4, '4:1'], [3, '3:1'], [2.5, '2.5:1'], [2, '2:1'], [1.5, '1.5:1'], [1.25, '1.25:1'], [1, '1:1'], [.8, '1:1.25'], [1 / 1.5, '1:1.5'], [.5, '1:2'], [.4, '1:2.5'], [1 / 3, '1:3'], [.25, '1:4'], [.2, '1:5'], [.1, '1:10']];
const pick = (w, h, mx = 5) => SC.find(s => s[0] <= mx && w(s[0]) && h(s[0])) || SC[SC.length - 1];
const NM = {mist: '스프레이', lotion: '펌프', cap: '캡', dropper: '스포이드', trigger: '트리거'};
function make(m, sp, photo) {
  const b = m.b, V = m.valleys(), ex0 = m.lp ? m.lx + m.ro : 0, kr = m.lp && sp.loop.keyring !== false, KD = +(sp.loop || {}).ring_od_mm || 23, name = sp.product_name || '용기', proc = sp.body.process || '압출 블로우', rect = m.b.dr < .999, cn = NM[m.ct], nk = m.nk, sym = rect ? '' : 'Ø', cl = sp.closure || {}, tool = cl.tooling || '구매품', isNew = tool.includes('금형'), le = +cl.max_height_mm ? ' 이하' : '', spout = m.ct === 'lotion' || m.ct === 'trigger', SL = spout ? (cl.spout_ratio || .5) * m.W : 0;
  const frame = (c, n, t, sc) => {
    c.st(.5); c.rect(8, 8, 404, 281); const X = 232, Y = 8; c.st(.3); c.rect(X, Y, 180, 21, WH); c.st(.18); [74, 112, 140].forEach(x => c.line([X + x, Y], [X + x, Y + 21])); c.line([X, Y + 10.5], [X + 180, Y + 10.5]);
    const cell = (x, y, l, v, w, z = 3.2) => { while (tw(v, z, 'B') > w - 3 && z > 1.8) z -= .1; c.text(X + x + 1.5, Y + y + 6.6, l, 1.9, {col: GR}); c.text(X + x + 1.5, Y + y + 2, v, z, {f: 'B'}); };
    cell(0, 10.5, '품명', name, 74); cell(0, 0, '도면명', t, 74); cell(74, 10.5, '척도 (A3 기준)', sc, 38, 3); cell(74, 0, '단위 / 투상', 'mm / 제3각법', 38, 3); cell(112, 10.5, '작성일', sp.date, 28, 2.8); cell(112, 0, '개정', sp.rev || 'A', 28, 3); cell(140, 10.5, '도번', (sp.doc_no || 'DWG') + '-0' + n, 40, 3); cell(140, 0, '용도 / 매수', `견적·협의용  ${n}/4`, 40, 2.7);
  };
  const vt = (c, x, y, t, u) => { c.text(x, y, t, 3.6, {f: 'B', a: 'c'}); c.text(x, y - 4.3, u, 2.5, {a: 'c', col: GR}); }, head = (c, x, y, t) => c.text(x, y, t, 3.6, {f: 'B'});
  const para = (c, x, y, L, w, z = 2.55, lh = 4.2, gap = .7, floor = 31) => { L.forEach(t => { wrap(t, w, z).forEach(l => { c.text(x, y, l, z); y -= lh; }); y -= gap; }); if (y + lh < floor) c.prob.push('글이 길어서 칸을 넘쳤어요. 필수사항이나 추가 주기를 줄여 주세요.'); return y; };
  const table = (c, x, y, rows, cw, hd, z = 2.55, rh = 6, floor = 31) => {
    const S = cw.reduce((a, w) => a + w, 0); if (hd) { c.st(.18); c.rect(x, y - rh, S, rh, [0, 0, 0, .1]); let xx = x; hd.forEach((t, i) => { c.text(xx + 1.5, y - rh / 2 - .95, t, z, {f: 'B'}); xx += cw[i]; }); y -= rh; }
    rows.forEach(r => { const W = r.map((t, i) => wrap(t, cw[i] - 3, z, i ? 'R' : 'B')), h = rh + (Math.max(...W.map(q => q.length)) - 1) * 3.7; c.st(.13, GR); c.rect(x, y - h, S, h); let xx = x; W.forEach((L, i) => { L.forEach((l, j) => c.text(xx + 1.5, y - rh / 2 - .95 - j * 3.7, l, z, {f: i ? 'R' : 'B'})); if (i) { c.st(.13, GR); c.line([xx, y], [xx, y - h]); } xx += cw[i]; }); y -= h; }); if (y < floor) c.prob.push('표가 칸을 넘쳤어요: ' + rows[0][0]); return y;
  };
  const body = v => { if (m.lp) v.shape(m.loop, .28, K, WH); v.shape(m.front, .35, K, WH); if (m.oc) v.shape(diff(m.ringS, box(-500, 0, 500, m.H)), .25, K, WH); v.lines(V, .22); };
  const neck = v => { const z1 = b.ztop, z0 = m.z0, E = nk.E / 2, T = nk.T / 2, p = nk.pitch, w = Math.min(.95, p * .35); v.shape(box(-E, z0, E, z1), .28); let z = z1 - w - .6, k = 0; while (z - p / 2 - w > z0 + .4 && k < nk.turns + .5) { v.lines([[[-T, z], [T, z - p / 2]], [[-T, z - w], [T, z - p / 2 - w]], [[-E, z + .25], [-T, z], [-T, z - w], [-E, z - w - .25]], [[E, z - p / 2 + .25], [T, z - p / 2], [T, z - p / 2 - w], [E, z - p / 2 - w - .25]]], .18); z -= p; k++; } };
  const closure = (v, front) => {
    m.parts.forEach(([n, d, h, z]) => { const r = Math.min(.8, h * .2, d * .1), a = d / 2, P = [[-a, z], [a, z]]; for (let i = 0; i <= 8; i++) P.push([a - r + r * cos(i * PI / 16), z + h - r + r * sin(i * PI / 16)]); for (let i = 0; i <= 8; i++) P.push([-a + r - r * sin(i * PI / 16), z + h - r + r * cos(i * PI / 16)]); v.shape([P], .3, K, WH); });
    const [, d, h, z] = m.parts[m.parts.length - 1]; if (m.ct === 'mist') { const x = front ? 0 : d * .26, R = Math.min(1.3, h * .2), q = v.p(x, z + h * .55); v.c.st(.28); v.c.circ(q[0], q[1], R * v.k); v.c.st(.18); v.c.circ(q[0], q[1], R * .27 * v.k); }
    if (spout) { const t = Math.max(3, h * .35), L = SL; v.shape([[[-d / 2, z + h - t * .3], [-L, z + h - t * .55], [-L - .5, z + h - t * 1.5], [-L + 1.5, z + h - t * 1.5], [-d / 2, z + h - t * 1.25]]], .3, K, WH); }
  };
  const keyring = v => {
    const {lx, lz} = m, R = KD / 2, ann = (rs, w) => { v.c.st(w); v.c.rings(rs.map(r => r.map(q => v.p(...q))), WH); }, n40 = [...Array(40).keys()];
    [[1.7, -2.6, 117], [3.2, -6.2, 105], [4, -10, 95], [4.4, -13.8, 92]].forEach(([dx, dz, a]) => { const t = a * PI / 180; ann([[2.6, 1.6], [1.7, .7]].map(([A, B]) => n40.map(i => { const q = i * PI / 20; return [lx + dx + A * cos(q) * cos(t) - B * sin(q) * sin(t), lz + dz + A * cos(q) * sin(t) + B * sin(q) * cos(t)]; })), .18); });
    const cx = lx + R * .5, cz = lz - 15.6 - R; ann([R, R - 2.5].map(r => Array.from({length: 120}, (_, i) => [cx + r * cos(i * PI / 60), cz + r * sin(i * PI / 60)])), .28); v.c.st(.18); v.c.line(v.p(cx + (R - 2.5) * cos(-.35), cz + (R - 2.5) * sin(-.35)), v.p(cx + R * cos(-.35), cz + R * sin(-.35)));
  };
  const s1 = c => {
    const n = m.oc ? 2 : 1, W = m.W / 2, rx = kr ? m.lx + KD : Math.max(ex0, W), tot = m.top, pad = kr ? 30 : 34, [k, sc] = pick(k => n * ((W + rx) * k + pad) + 4 <= 268, k => tot * k <= 172); frame(c, 1, '완제품 조립도', sc);
    const each = (W + rx) * k + pad, L0 = 12 + (268 - n * each) / 2, y0 = 50 + (172 - tot * k) / 2, X = [...Array(n).keys()].map(i => L0 + i * each + 26 + W * k), yt = Math.min(278, y0 + tot * k + 27); let i = 0, v, L;
    if (m.oc) { v = new View(c, X[0], y0, k); body(v); v.shape(m.cap, .35, K, WH); if (kr) keyring(v); v.cl([0, 0], [0, m.H + m.chh]); vt(c, X[0], yt, 'A. 캡 닫힘 정면도', 'CAP ON'); L = X[0] - W * k; v.vd(0, m.H, L - 9, f1(m.H), -W, -m.cod / 2); v.vd(m.H, m.H + m.chh, L - 9, f1(m.chh), -m.cod / 2); v.vd(0, m.H + m.chh, L - 18, '전고 ' + f1(m.H + m.chh), -W, -m.cod / 2); v.hd(-W, W, 0, -9, `${sym}${f1(m.W)} (최대 폭)`); v.hd(-m.cod / 2, m.cod / 2, m.H + m.chh, 8, '캡 Ø' + f1(m.cod)); i = 1; }
    v = new View(c, X[i], y0, k); body(v); closure(v); const d0 = m.parts[m.parts.length - 1][1]; if (kr) keyring(v); v.cl([0, 0], [0, m.ptop]); vt(c, X[i], yt, m.oc ? 'B. 캡 열림 정면도' : '정면도', cn + ' 장착 상태'); L = X[i] - W * k;
    if (m.oc) { v.vd(m.z0, m.ptop, X[i] - m.cod / 2 * k - 6, `${cn} ${f1(m.ch)}${le}`, -m.rr, -d0 / 2); v.vd(m.H, m.ptop, X[i] - m.cod / 2 * k - 14, f1(m.ptop - m.H) + le, -m.cod / 2, -d0 / 2); } else { const p0 = m.parts[0][1] / 2, Lx = Math.min(L, X[i] - (SL + 1) * k); v.vd(0, m.H, Lx - 9, f1(m.H), -W, -p0); v.vd(m.z0, m.ptop, Lx - 9, f1(m.ch) + le, -p0, -d0 / 2); v.vd(0, m.ptop, Lx - 18, '전고 ' + f1(m.ptop), -W, -d0 / 2); v.hd(-W, W, 0, -9, `${sym}${f1(m.W)} (최대 폭)`); }
    v.hd(-d0 / 2, d0 / 2, m.ptop, 8, 'Ø' + f1(d0)); const z = m.zfill; if (!sp.empty && z < m.H - .5) { const w = b.ext(z)[0]; c.st(.18, BL, [2, 1.2]); c.line(v.p(-w + 1, z), v.p(w - 1, z)); c.text(v.x, v.p(0, z)[1] - 3.6, `${g(m.fill)}ml 충전선 (바닥에서 약 ${z.toFixed(0)})`, 2.4, {a: 'c', col: BL, bg: 1}); }
    const x = 287; let y = 280; if (photo) { head(c, x, 280, '디자인 기준 이미지'); y = 276.5; const w = Math.min(118, 82 * photo.w / photo.h), h = w * photo.h / photo.w; c.img(photo, x, y - h, w, h); y -= h + 9; }
    const B = sp.body, rows = [sp.empty ? ['용량', g(m.fill) + ' ml (공병 출시, 내용물 충전 없음)'] : ['내용량', g(m.fill) + ' ml'], ['만주용량', `약 ${m.vol.toFixed(0)} ml (입구까지, 계산값)`], ['본체', (rect ? `폭 ${f1(m.W)} × 두께 ${f1(m.D)} × 높이 ${f1(m.H)}` : `외경 ${f1(m.W)} × 높이 ${f1(m.H)}`) + (b.ty === 'fluted' ? `, 세로 볼륨 ${b.n}개` : '')], ['전고', m.oc ? `캡 포함 ${f1(m.H + m.chh)} / 캡 제외 ${f1(m.ptop)}` : f1(m.ptop)], ['본체 재질', (B.material || '제조사 제안 요청') + (B.color ? ' / ' + B.color : '')]];
    if (m.oc) rows.push(['오버캡', sp.overcap.material || 'PP 반투명']); rows.push([cn, cl.desc || nk.name + ' 규격']); if (m.lp) rows.push(['고리', `본체 일체 성형, 구멍 Ø${f1(2 * m.ri)}`]); head(c, x, y, '기본 사양'); y = table(c, x, y - 2.5, rows, [24, 94.5]) - 7; if (sp.must && sp.must.length) { head(c, x, y, '필수 요청사항'); para(c, x, y - 5.5, sp.must.map((t, i) => `${i + 1}. ${t}`), 118); }
    c.text(12, 12, `치수는 ${m.fixed ? '지정 치수, 사진 비율, 용량' : '사진 비율과 용량'}을 기준으로 산출한 설계 제안값입니다. 금형 가공 전 제조사 승인 도면과 시작품으로 확정합니다.`, 2.45, {col: GR});
  };
  const s2 = c => {
    const W = m.W / 2, Dp = m.D / 2, ex = Math.max(W, ex0), Zt = b.ztop, E = nk.E / 2, sw = k => rect ? 2 * Dp * k + 16 : 0, use = (k, p) => (W + ex) * k * 2 + 94 + sw(k) + (W + ex) * p + 18; let P = pick(k => 2 * (m.lp ? ex : W) * k <= 92, k => 4 * Dp * k <= 158), S = SC.find(([k]) => use(k, P[0]) <= 396 && Zt * k <= 164); if (!S || S[0] < P[0] * .7) { const P2 = pick(k => 2 * W * k <= 60, k => 4 * Dp * k <= 158), S2 = SC.find(([k]) => use(k, P2[0]) <= 396 && Zt * k <= 164); if (S2 && (!S || S2[0] > S[0])) { P = P2; S = S2; } }
    const [k, sc] = S || SC[SC.length - 1], [pk, ps] = P; frame(c, 2, '본체 상세도', sc === ps ? sc : `${sc} (평면 ${ps})`); const y0 = 62 + (164 - Zt * k) / 2, yt = y0 + Zt * k + 30, G = (396 - use(k, pk)) / 3, x1 = 36 + W * k; let v = new View(c, x1, y0, k); body(v); neck(v); v.cl([0, 0], [0, Zt]); vt(c, x1, yt, '정면도', 'FRONT'); let L = x1 - W * k; const rr = m.oc ? m.rr : E;
    v.vd(0, m.H, L - 11, f1(m.H), -W, -rr); v.vd(0, Zt, L - 20, f1(Zt), -W, -E); v.hd(-W, W, 0, -9, `${sym}${f1(m.W)} ±${m.W <= 60 ? '0.4' : '0.6'}`); v.hd(-nk.T / 2, nk.T / 2, Zt - .8, 8, 'T Ø' + f1(nk.T)); const zb = m.H * .5, wb = b.ext(zb)[0]; [-1, 1].forEach(s => { const q = v.p(s * wb, zb), X = q[0] + s * 1.5; c.st(.3); c.line([X, q[1]], [X + s * 3.5, q[1]]); c.text(X + s * 4.3, q[1] - 1.2, 'B', 3.2, {f: 'B', a: s > 0 ? 'l' : 'r'}); });
    const x2 = x1 + ex * k + 30 + G + W * k; v = new View(c, x2, y0, k); v.hatch(m.cut); v.shape(m.cut, .4); v.cl([0, 0], [0, Zt]); vt(c, x2, yt, '단면도 A-A', '파팅면 기준 중앙 단면'); L = x2 - Math.max(nk.T / 2 + 3, m.oc ? m.rr : 0) * k; v.hd(-nk.I / 2, nk.I / 2, Zt, 6, 'I Ø' + f1(nk.I)); v.hd(-E, E, Zt - 1, 14.5 + k, 'E Ø' + f1(nk.E)); v.vd(m.z0, Zt, L - 5, 'H ' + f1(nk.H), -rr, -E);
    const zw = m.H * .5, R = x2 + ex * k + 7; c.leader(v.p(b.rho(zw, 0), zw), [R, y0 + zw * k], [`살두께 평균 ${f1(b.t)}`, `최소 ${f1(b.t * .7)} 이상`]); if (m.lp) { c.leader(v.p(m.lx - m.ri * .7, m.lz + m.ri * .7), [R, y0 + m.lz * k + 14], [`고리 구멍 Ø${f1(2 * m.ri)}`]); c.leader(v.p(m.lx + m.ro, m.lz), [R, y0 + m.lz * k + 7], [`외곽 R${f1(m.ro)}, 두께 ${f1(m.lth)}`]); v.hd(0, m.lx, m.lz, (Zt - m.lz) * k * .55, f1(m.lx)); }
    c.leader(v.p(W * .25, b.tb * .6 + b.push * .8), [x2 + W * .25 * k + 9, y0 - 11], [`바닥 살두께 ${f1(b.tb)}`]); if (b.push) c.leader(v.p(-m.pr * .25, b.push * .9), [x2 - m.pr * .25 * k - 9, y0 - 11], [`바닥 오목 ${f1(b.push)}`], 'r'); let xe = x2 + ex * k + 34 + G;
    if (rect) { const x3 = xe + Dp * k; v = new View(c, x3, y0, k); v.shape(m.side, .35); neck(v); v.cl([0, 0], [0, Zt]); vt(c, x3, yt, '측면도', 'SIDE'); v.hd(-Dp, Dp, 0, -9, f1(m.D)); xe = x3 + Dp * k + 12; }
    const px = Math.min(xe + G + W * pk + 2, 408 - (ex + 1) * pk - (m.lp ? 2 : 6)), hh = Dp * pk, gap = (236 - 4 * hh - 32) / 2, py = 272 - hh - Math.min(gap * .3, 8), by = py - hh - 24 - hh - Math.min(gap * .5, 10); let t = new View(c, px, py, pk), zi = m.secs.reduce((a, s) => Geom.area(s.p) > Geom.area(a.p) ? s : a); t.shape([zi.p], .35); if (m.lp) t.shape(box(m.lminx, -m.lth / 2, m.lx + m.ro, m.lth / 2), .25, K, WH);
    if (b.ty === 'fluted') { c.st(.22); const r0 = m.oc ? m.rr : E; for (let i = 0; i < b.n; i++) { const a = (2 * i + 1) * PI / b.n, q = b.rho(Math.min(Math.max(zi.z, .001), m.H - .001), a); c.line(t.p(r0 * cos(a), r0 * sin(a)), t.p(q * cos(a), q * sin(a))); } } c.st(.25); (m.oc ? [m.rr + .3, m.rr] : []).concat([E, nk.I / 2]).forEach(r => c.circ(px, py, r * pk)); t.cl([-W, 0], [ex, 0], 3); t.cl([0, -Dp], [0, Dp], 3); vt(c, px, py + hh + 10, '평면도', 'TOP');
    const O = b.ring(zb), S2 = diff([O], [b.ring(zb, true)]), [w2, d2] = b.ext(zb); t = new View(c, px, by, pk); t.hatch(S2); t.shape(S2, .35); t.cl([-w2, 0], [w2, 0], 3); t.cl([0, -d2], [0, d2], 3); vt(c, px, by + d2 * pk + 10, '단면도 B-B', `바닥에서 ${zb.toFixed(0)} 높이`); const yb = by - d2 * pk, note = [];
    if (b.ty === 'fluted') { const rv = b.rho(zb, PI / b.n); c.text(px, yb - 8, `산 R${f1(w2)} / 골 R${f1(rv)} / 깊이 ${f1(w2 - rv)}, ${g(360 / b.n)}° × ${b.n}`, 2.5, {a: 'c', col: DC}); note.push(`세로 볼륨 ${b.n}개는 등분이며, 골 모서리는 R0.5로 처리한다.`); } else if (b.ty === 'rounded_rect') c.text(px, yb - 8, `모서리 R${f1(b.par(zb)[2])}`, 2.5, {a: 'c', col: DC});
    head(c, 12, 43, '주기'); para(c, 12, 37.5, [`넥은 ${nk.name} 규격으로 하되 확정된 ${cn} 실물에 맞춰 최종 조정한다. 나사산은 약식 표시.`, `하단 모서리 R${f1(b.rb)}${b.domed ? '' : `, 어깨 R${f1(b.rs)}`}. 지시 없는 공차: 30 이하 ±0.3, 30 초과 ±0.5, 60 초과 ±0.8. 치수는 성형 후 기준.`, ...note, ...(sp.notes || [])].map((t, i) => `${i + 1}. ${t}`), 214, 2.45, 3.9, .2, 9);
  };
  const s3 = c => {
    const slot = 396 / (m.oc ? 3 : 2), sp0 = spout ? Math.max(m.cd / 2, SL + 1) : m.cd / 2, [k, sc] = m.oc ? pick(k => Math.max(m.cod, m.cd) * k <= slot - 52, k => Math.max(m.chh, m.ch) * k <= 92, 3) : pick(k => (m.cd / 2 + sp0) * k <= slot - 60, k => m.ch * k <= 92, 3); frame(c, 3, `${m.oc ? '오버캡 · ' : ''}${cn} · 넥 상세도`, sc); const mh = Math.max(m.oc ? m.chh : 0, m.ch), y0 = 154 + (92 - mh * k) / 2, yt = Math.min(280, y0 + mh * k + 24); let i = 0, v, x;
    if (m.oc) { const o = m.cod / 2; x = 12 + slot / 2; v = new View(c, x, y0 - m.H * k, k); v.shape(m.cap, .35); v.cl([0, m.H], [0, m.H + m.chh]); vt(c, x, yt, '오버캡 정면도', 'CAP FRONT'); v.hd(-o, o, m.H, -9, `Ø${f1(m.cod)} ±0.3`); v.vd(m.H, m.H + m.chh, x - o * k - 10, `${f1(m.chh)} ±0.3`, -o, -o + m.cf); x += slot; v = new View(c, x, y0 - m.H * k, k); v.hatch(m.capcut); v.shape(m.capcut, .4); v.cl([0, m.H], [0, m.H + m.chh]); vt(c, x, yt, '오버캡 단면도', 'CAP SECTION'); v.hd(-m.cid / 2, m.cid / 2, m.H, -9, `내경 Ø${f1(m.cid)} ±0.2`); v.vd(m.H, m.H + m.chh - m.cw, x + o * k + 10, `내부 ${f1(m.chh - m.cw)}`, o, m.cid / 2 - m.cf); c.leader(v.p(-o + .2, m.H + m.chh * .5), [x - o * k - 8, y0 + m.chh * k * .5 + 6], [`살두께 ${f1(m.cw)}`], 'r'); i = 2; }
    x = sp0 * k < slot / 2 - 26 ? 12 + slot * (i + .5) : 36 + sp0 * k; v = new View(c, x, y0 - m.z0 * k, k); closure(v, true); v.cl([0, m.z0], [0, m.ptop]); vt(c, x, yt, `${cn} 외형 기준`, tool); const p = m.parts, R = m.cd / 2, pl = p[p.length - 1]; v.hd(-p[0][1] / 2, p[0][1] / 2, m.z0, -9, `Ø${f1(p[0][1])} (참고)`); v.vd(m.z0, m.ptop, x - sp0 * k - 10, f1(m.ch) + le, -p[0][1] / 2, -pl[1] / 2); if (p.length > 1) { v.hd(-pl[1] / 2, pl[1] / 2, m.ptop, 7, 'Ø' + f1(pl[1])); p.forEach(([, d, h, z], j) => v.vd(z, z + h, x + R * k + 9 + (j % 2) * 7, f1(h), d / 2)); }
    if (!m.oc) { const X = 12 + slot * 1.5, [kk, s] = pick(k => (nk.T + 16) * k <= 110, k => (nk.H + 8) * k <= 88, 4), z = m.z0 - 6, w = nk.T / 2 + 7, E = nk.E / 2, q = inter(m.cut, box(-w, z, w, b.ztop + 1)), y3 = y0 + 3 + (b.ztop - z) * kk; v = new View(c, X, y0 + 3 - z * kk, kk); v.hatch(q); v.shape(q, .4); vt(c, X, Math.min(283, Math.max(yt, y3 + 30)), '넥 상세도', `${nk.name}, ${s}`); v.hd(-nk.I / 2, nk.I / 2, b.ztop, 6, 'I Ø' + f1(nk.I)); v.hd(-E, E, b.ztop, 14, `E Ø${f1(nk.E)}  (T Ø${f1(nk.T)})`); v.vd(m.z0, b.ztop, X - w * kk - 4, `H ${f1(nk.H)} ±0.3`, -E); }
    const y = 128; let X = 12; if (m.oc) { const H = m.H, q = m.cid / 2, kd = m.W < 90 ? 4 : 3, d = new View(c, 58 - kd * (q - 1), 84 - kd * H, kd); let clip = box(q - 6, H - 3, m.cod / 2 + 2, H + 7); if (m.lp) clip = diff(clip, box(m.cod / 2 + .3, H - 20, 999, H + 20)); [[m.cut, 45], [m.capcut, 135]].forEach(([s, a]) => { const r = inter(s, clip); d.hatch(r, 1.7, a); d.shape(r, .35); }); vt(c, 64, y, '오버캡 체결부', `${kd}:1 (캡 닫힌 상태)`); c.leader(d.p(m.rr + .3, H + 1.8), [40, 104], [`본체 돌기 Ø${f1(2 * m.rr + .6)}`], 'r'); c.leader(d.p(q - .42, H + .9), [40, 72], [`캡 돌기 Ø${f1(m.cid - .9)}`], 'r'); c.leader(d.p(m.cod / 2 - .05, H + 5), [86, 108], [`캡 외경 Ø${f1(m.cod)}`]); wrap('돌기가 맞물려 고정된다. 체결감과 낙하 시 이탈은 시작품에서 확인한다.', 104, 2.45).forEach((l, j) => c.text(12, 56 - j * 4, l, 2.45)); X = 126; head(c, X, y, '오버캡 높이 계산'); table(c, X, y - 2.5, [['넥 링 높이', f1(b.ringH), '본체'], [cn + ' 높이', f1(m.ch), '확정 후 다시 계산'], ['상부 여유', f1(m.clr) + '~', '눌림 방지, 최소 0.5'], ['천장 살두께', f1(m.cw), '오버캡'], ['오버캡 높이', f1(m.chh), '0.5 단위 올림']], [30, 16, 56], ['구간', 'mm', '비고']); X = 240; }
    const rows = [[cn, cl.desc || nk.name + ' 규격. 실물 도면 회신 요청']]; if (m.ct !== 'cap') rows.push(['튜브', '바닥 가장자리까지 닿도록 재단. 길이는 확정 후 결정']); if (kr) rows.push(['키링', `링 외경 Ø${g(KD)}, 선경 2.5, 체인 4링크. 도금은 니켈 용출 기준 확인`]); head(c, X, y, '부자재 사양'); table(c, X, y - 2.5, rows, [24, Math.min(408 - X, 168) - 24], ['품목', '내용']);
    head(c, 12, 42, '주기'); para(c, 12, 36.5, [isNew ? `${cn}: 신규 금형으로 검토한다.` : `${cn} 치수는 사진 비율 기준이며, 보유 제품 중 가장 가까운 사양의 도면을 먼저 회신한다.`, ...(m.oc ? ['오버캡의 빼기 구배는 편측 약 0.5° 이상으로 하고, 안쪽 돌기는 강제 이형으로 검토한다.'] : []), `누액, 체결, 낙하 시험은 시작품에 ${sp.empty ? '물을 채워' : '실제 내용물을 넣어'} 확인한다.`].map((t, i) => `${i + 1}. ${t}`), 214, 2.45, 4, .3, 9);
  };
  const s4 = c => {
    const Zt = b.ztop, W = m.W / 2, ex = Math.max(W, ex0), mg = Math.max(8, m.W * .2), [k, sc] = pick(k => (W + ex + 2 * mg) * k <= 142, k => (Zt + 2 * mg) * k <= 205, 3); frame(c, 4, '본체 금형 개념도', sc); const x = 14 + (142 - (W + ex + 2 * mg) * k) / 2 + (W + mg) * k, y0 = 44 + (205 - (Zt + 2 * mg) * k) / 2 + mg * k, v = new View(c, x, y0, k), X0 = -W - mg, X1 = ex + mg, Y0 = -mg, Y1 = Zt + mg, a = v.p(X0, Y0), bb = v.p(X1, Y1); c.st(.4); c.rect(a[0], a[1], bb[0] - a[0], bb[1] - a[1]);
    v.lines(V, .12, GR); v.shape(m.full, .45); if (m.lp) { c.st(.4); c.circ(...v.p(m.lx, m.lz), m.ri * k); } const r = mg * .24; [[X0 + mg * .45, Y0 + mg * .45], [X1 - mg * .45, Y0 + mg * .45], [X0 + mg * .45, Y1 - mg * .45], [X1 - mg * .45, Y1 - mg * .45]].forEach(([px, pz]) => { c.st(.22); c.circ(...v.p(px, pz), r * k); c.st(.1, GR); c.line(v.p(px - r * 1.4, pz), v.p(px + r * 1.4, pz)); c.line(v.p(px, pz - r * 1.4), v.p(px, pz + r * 1.4)); });
    const zn = m.H + (m.oc ? 1 : 0), re = (m.oc ? m.cod / 2 : nk.E / 2) + 1; c.st(.18, GR, [3, 1.2]); c.line(v.p(X0, zn), v.p(-re, zn)); c.line(v.p(m.lp ? m.lx + m.ro + 1 : re, zn), v.p(X1, zn)); c.line(v.p(X0, 0), v.p(-W * .8, 0)); c.line(v.p(W * .8, 0), v.p(X1, 0)); [[zn, '넥 인서트'], [0, '바닥 인서트']].forEach(([z, t]) => { const p = v.p(X0, z); c.text(p[0] + 1.2, p[1] + 1.5, t, 2.3, {f: 'B', bg: 1}); }); if (proc.includes('압출')) { const pw = Math.min(m.pr * .85, W * .7), p = v.p(0, 0); c.st(.6, RED); c.line(v.p(-pw, -.2), v.p(pw, -.2)); c.text(p[0], p[1] - 4.6, '핀치오프 (파리손 절단부)', 2.3, {a: 'c', col: RED, bg: 1}); }
    vt(c, (a[0] + bb[0]) / 2, Math.min(bb[1] + 10, 281), '금형 분할면 (한쪽)', '2벌 대칭, 개념도'); c.text((a[0] + bb[0]) / 2, a[1] - 5, '블록 크기와 인서트 분할은 예시. 냉각·벤트·취출은 제작사 설계', 2.35, {a: 'c', col: GR});
    const zz = b.ty === 'fluted' ? m.H * .5 : Math.min(Math.max(m.secs.reduce((q, s) => Geom.area(s.p) > Geom.area(q.p) ? s : q).z, .01), m.H - .01), S = diff([b.ring(zz)], [b.ring(zz, true)]), [w2, d2] = b.ext(zz), [pk] = pick(k => 2 * Math.max(w2, ex0) * k <= 92, k => 2 * d2 * k <= 92, 3), px = 226, py = 205, t = new View(c, px, py, pk); t.hatch(S, 1.6); t.shape(S, .35); if (m.lp) { const xr = b.rho(zz, 0), h = m.lth / 2; t.lines([[[xr, -h], [m.lx + m.ro, -h], [m.lx + m.ro, h], [xr, h]]], .2, GR, [1.5, 1]); }
    const e = Math.max(w2, ex0) * pk + 7; c.st(.45, RED, [6, 1.2, 1.2, 1.2]); c.line([px - e, py], [px + e, py]); c.text(px - e, py + 1.5, 'P.L.', 2.8, {f: 'B', col: RED}); [1, -1].forEach(s => { const q = py + s * (d2 * pk + 4), T = q + s * 12; c.st(.5); c.line([px, q], [px, q + s * 8]); c.pl([[px, T], [px - 1.4, T - s * 4], [px + 1.4, T - s * 4]], true, K); c.text(px + 3, q + s * 6 - 1, '금형 열림', 2.5); }); vt(c, px, Math.min(282, py + d2 * pk + 25), '분할 방향', 'PARTING LINE (평면 기준)'); const yy = py - d2 * pk - 28; head(c, 172, yy, '이형 검토');
    para(c, 172, yy - 5.5, [m.uc ? `분할면 옆 골에 편측 약 ${f1(m.uc)} mm의 언더컷이 있다.` + (m.uc < 1 ? ' PP, PE처럼 유연한 재질은 강제 이형이 가능할 수 있으나 제작사가 판단한다. 어려우면 해당 골만 얕게 하고 변경 도면을 승인받는다.' : ' 강제 이형이 어려울 수 있으므로 골 깊이 조정이나 슬라이드 구조를 제작사와 협의한다.') : '계산한 단면에서는 금형 열림 방향의 언더컷이 없다. 최종 판단은 제작사가 한다.'], 108);
    const X = 292, wd = 116, rows = [['본체 성형', proc + ' (제조사 제안 가능)'], ['본체 금형', '2분할, P.L.은 ' + (m.lp ? '고리 중심을 통과' : '최대 폭을 통과')]]; if (m.oc) rows.push(['오버캡 금형', '사출. 하단 테두리에 P.L.']); if (isNew) rows.push([cn + ' 금형', '사출. 신규 금형']); rows.push(['캐비티 수', '제안 요청'], ['금형 재질', '제안 요청 (보증 타수 포함)'], ['수축률', '미적용. 재질 확정 후 제작사가 반영'], ['면 처리', sp.body.finish || '외면 유광'], ['3D 데이터', '제조사 작성 후 승인 요청']); if (sp.quantity) rows.push(['예상 수량', sp.quantity]);
    head(c, X, 280, '금형 제작 요청 사양'); let y = table(c, X, 277.5, rows, [25, wd - 25]) - 7; head(c, X, y, '견적 회신 요청 항목'); y -= 5.8; [`적용 가능한 ${cn} 도면과 높이`, '금형비, 금형 소유권, 보증 타수', '시작품(T0) 일정과 비용', '양산 납기와 최소 주문 수량(MOQ)', '부품별 단가와 조립비', sp.empty ? '재질 제안과 담을 수 있는 액체 종류' : '재질 제안과 내용물 적합성 시험', '누액, 낙하 시험 기준', ...(m.lp ? ['고리 인장 강도 기준'] : [])].forEach(t => { c.st(.2); c.rect(X, y - .4, 2.7, 2.7); c.text(X + 4.5, y, t, 2.55); y -= 5.1; }); y -= 3; if (y > 54) { head(c, X, y, '금형 가공 전 승인 순서'); para(c, X, y - 5.5, [`1. ${cn} 확정 후 넥 치수 수정`, '2. 제조사 3D 승인, 목업 확인', `3. 금형 가공 후 T0 샘플로 ${g(m.fill)} ml 용량 확인`], wd); }
  };
  return [s1, s2, s3, s4].map(f => { const c = new Pg(); f(c); return c; });
}
/* ---- 화면 ---- */
const rgb = ([c, m, y, k]) => `rgb(${[c, m, y].map(v => Math.round(255 * (1 - v) * (1 - k))).join()})`;
function paint(x, pg, s, bg = true) {   // s: px per mm
  x.save(); if (bg) { x.fillStyle = '#fff'; x.fillRect(0, 0, 420 * s, 297 * s); } x.translate(0, 297 * s); x.scale(s, -s); x.lineCap = x.lineJoin = 'round';
  for (const c of pg.c) { if (c.img) { x.save(); x.translate(c.x, c.y + c.h); x.scale(1, -1); x.drawImage(c.img.el, 0, 0, c.w, c.h); x.restore(); continue; }
    x.beginPath(); const p = c.p; for (let i = 0; i < p.length;) { const k = p[i++]; if (k === 0) { x.moveTo(p[i], p[i + 1]); i += 2; } else if (k === 1) { x.lineTo(p[i], p[i + 1]); i += 2; } else if (k === 2) { x.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]); i += 6; } else x.closePath(); }
    if (c.f) { x.fillStyle = rgb(c.f); x.fill(c.eo ? 'evenodd' : 'nonzero'); } if (c.s) { x.strokeStyle = rgb(c.s.c); x.lineWidth = Math.max(c.s.w, .55 / s); x.setLineDash(c.s.d || []); x.stroke(); } }
  x.restore();
}
/* ---- PDF (.ai도 같은 형식) ---- */
const enc = s => new TextEncoder().encode(s);
async function zip(u8) { if (typeof CompressionStream === 'undefined') return null; return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); }
const n3 = v => +v.toFixed(3);
function stream(pg, ox, oy) {
  const o = ['q', n3(72 / 25.4) + ' 0 0 ' + n3(72 / 25.4) + ` ${n3(ox * 72 / 25.4)} ${n3(oy * 72 / 25.4)} cm 1 J 1 j`]; let ls = '';
  for (const c of pg.c) { if (c.img) { o.push(`q ${n3(c.w)} 0 0 ${n3(c.h)} ${n3(c.x)} ${n3(c.y)} cm /Im0 Do Q`); continue; }
    if (c.s) { const k = `${n3(c.s.w)} w ${c.s.c.join(' ')} K [${(c.s.d || []).join(' ')}] 0 d`; if (k !== ls) o.push(ls = k); } if (c.f) o.push(c.f.join(' ') + ' k');
    const p = c.p, q = []; for (let i = 0; i < p.length;) { const k = p[i++]; if (k < 2) { q.push(n3(p[i]), n3(p[i + 1]), k ? 'l' : 'm'); i += 2; } else if (k === 2) { for (let j = 0; j < 6; j++) q.push(n3(p[i + j])); q.push('c'); i += 6; } else q.push('h'); }
    q.push(c.f && c.s ? (c.eo ? 'B*' : 'B') : c.f ? (c.eo ? 'f*' : 'f') : 'S'); o.push(q.join(' ')); }
  o.push('Q'); return o.join('\n');
}
async function pdf(pages, photo, tiled, title) {   // tiled: A1 한 장에 4장 배치
  const parts = [], off = [0]; let len = 0; const add = u => { if (typeof u === 'string') u = enc(u); parts.push(u); len += u.length; };
  const obj = async (dict, data) => { const id = off.length; off.push(len); if (!data) add(`${id} 0 obj\n${dict}\nendobj\n`); else { let f = ''; if (dict === '') { const z = await zip(data); if (z) { data = z; f = '/Filter/FlateDecode'; } } add(`${id} 0 obj\n<<${dict}${f}/Length ${data.length}>>\nstream\n`); add(data); add('\nendstream\nendobj\n'); } return id; };
  add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10])); const mm = 72 / 25.4, im = photo ? await obj(`/Type/XObject/Subtype/Image/Width ${photo.w}/Height ${photo.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, photo.jpg) : 0, res = `/Resources<<${im ? `/XObject<</Im0 ${im} 0 R>>` : ''}>>`, S = [];
  if (tiled) S.push([840, 594, pages.map((p, i) => stream(p, (i % 2) * 420, 297 * (1 - (i >> 1)))).join('\n')]); else pages.forEach(p => S.push([420, 297, stream(p, 0, 0)]));
  const ids = []; for (const s of S) ids.push(await obj('', enc(s[2]))); const root = off.length + S.length, kids = []; for (let i = 0; i < S.length; i++) kids.push(await obj(`<</Type/Page/Parent ${root} 0 R/MediaBox[0 0 ${n3(S[i][0] * mm)} ${n3(S[i][1] * mm)}]${res}/Contents ${ids[i]} 0 R>>`));
  await obj(`<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`); const cat = await obj(`<</Type/Catalog/Pages ${root} 0 R>>`), hex = [...title].map(c => { const u = c.codePointAt(0); return u > 65535 ? '' : u.toString(16).padStart(4, '0'); }).join(''), inf = await obj(`<</Title<FEFF${hex}>>>`), xr = len;
  add(`xref\n0 ${off.length}\n0000000000 65535 f \n` + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${off.length}/Root ${cat} 0 R/Info ${inf} 0 R>>\nstartxref\n${xr}\n%%EOF`); return new Blob(parts, {type: 'application/pdf'});
}
return {make, paint, pdf, setFonts, NM};
})();
