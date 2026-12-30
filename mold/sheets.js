/* 간단한 A4 도면(사진 + 핑크 치수)을 '그리기 명령' 목록으로 만든다. 화면(canvas)과 PDF가 같은 명령을 쓴다. 단위 mm, 왼쪽 아래가 원점 */
const Sheets = (() => {
const PI = Math.PI, sin = Math.sin, cos = Math.cos, K = [0, 0, 0, 1], WH = [0, 0, 0, 0], MG = [0, 1, 0, 0];
const {box, diff} = Geom, g = x => String(+(+x).toFixed(2));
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
  grow(k) { this.c.forEach(c => { if (c.big) return; c.big = 1; if (c.img) { c.x *= k; c.y *= k; c.w *= k; c.h *= k; } else { for (let i = 0; i < c.p.length;) { let n = [2, 2, 6, 0][c.p[i++]]; while (n--) c.p[i++] *= k; } if (c.s) c.s = {w: c.s.w * k, c: c.s.c, d: c.s.d && c.s.d.map(v => v * k)}; } }); }
  put(p, stroke, fill, eo) { this.c.push({p, s: stroke ? this.s : null, f: fill || null, eo: !!eo}); }
  pl(pts, close, fill) { const p = []; pts.forEach((q, i) => p.push(i ? 1 : 0, q[0], q[1])); if (close) p.push(3); this.put(p, true, fill); }
  rings(rs, fill) { const p = []; rs.forEach(r => { r.forEach((q, i) => p.push(i ? 1 : 0, q[0], q[1])); p.push(3); }); this.put(p, true, fill, true); }
  line(a, b) { this.pl([a, b]); }
  circ(x, y, r) { const k = .5523 * r; this.put([0, x + r, y, 2, x + r, y + k, x + k, y + r, x, y + r, 2, x - k, y + r, x - r, y + k, x - r, y, 2, x - r, y - k, x - k, y - r, x, y - r, 2, x + k, y - r, x + r, y - k, x + r, y, 3], true); }
  rect(x, y, w, h, fill) { this.pl([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, fill); }
  img(src, x, y, w, h, crop, turn) { this.c.push({img: src, x, y, w, h, turn, crop: crop || [0, 0, src.w, src.h]}); }
  text(x, y, t, z = 2.6, o = {}) {
    const f = o.f || 'R', w = tw(t, z, f), dx = o.a === 'c' ? -w / 2 : o.a === 'r' ? -w : 0, r = o.rot ? 1 : 0, p = []; t = String(t);
    if (r ? false : (x + dx < 3 || x + dx + w > 417 || y < 2)) this.prob.push('도면 틀을 벗어난 글자가 있어요: ' + t);
    const T = (a, b) => r ? [x - b, y + a] : [x + a, y + b];
    if (o.bg) { const q = [[dx - .4, -.5], [dx + w + .4, -.5], [dx + w + .4, z * .95], [dx - .4, z * .95]].map(v => T(...v)); this.put([0, ...q[0], 1, ...q[1], 1, ...q[2], 1, ...q[3], 3], false, o.bg === 1 ? WH : o.bg); }
    let X = dx; for (const ch of t) { const gl = glyph(ch, f); if (!gl.ok) this.prob.push('글꼴에 없는 글자가 있어요: ' + ch); const o2 = gl.o; for (let i = 0; i < o2.length;) { const k = o2[i++]; p.push(k); for (let n = [1, 1, 3, 0][k]; n--;) { p.push(...T(X + o2[i] * z, o2[i + 1] * z)); i += 2; } } X += gl.w * z; }
    if (p.length) this.put(p, false, o.col || K);
  }
  arrow(x, y, a, L = 2.8, w = .45) { const c = cos(a), s = sin(a); this.st(.05, MG); this.pl([[x, y], [x - L * c + w * s, y - L * s - w * c], [x - L * c - w * s, y - L * s + w * c]], true, MG); }
  leader(p, q, lines, a, z = 4.6) { this.st(.13, MG); this.line(p, q); const s = a === 'r' ? -1 : 1, e = q[0] + 2.5 * s; this.line(q, [e, q[1]]); this.arrow(p[0], p[1], Math.atan2(p[1] - q[1], p[0] - q[0])); lines.forEach((t, i) => this.text(e + .8 * s, q[1] - 1.6 - i * 6, t, z, {a: a || 'l', col: MG})); }
  dim(p, q, o, t, z, v) {
    if (p > q) [p, q] = [q, p]; const A = v ? PI / 2 : 0, P = v ? (a, b) => [b, a] : (a, b) => [a, b], sm = q - p < 9, w = tw(t, z); this.st(.13, MG);
    if (sm) { this.line(P(p - 4, o), P(q + 4, o)); this.arrow(...P(p, o), A); this.arrow(...P(q, o), A + PI); } else { this.line(P(p, o), P(q, o)); this.arrow(...P(p, o), A + PI); this.arrow(...P(q, o), A); }
    const mid = q - p > w + 1, m = mid ? (p + q) / 2 : q + (sm ? 4.6 : 1), a = mid ? 'c' : 'l'; if (v) this.text(o - .8, m, t, z, {a, rot: 1, col: MG, bg: 1}); else this.text(m, o + .8, t, z, {a, col: MG, bg: 1});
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
  cl(a, b, e = 5) { const p = this.p(...a), q = this.p(...b), d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / d * e, uy = (q[1] - p[1]) / d * e; this.c.st(.13, [0, 0, 0, .55], [6, 1.2, 1.2, 1.2]); this.c.line([p[0] - ux, p[1] - uy], [q[0] + ux, q[1] + uy]); }
  hd(u1, u2, v, off, t, z = 4.7) { const a = this.p(u1, v), b = this.p(u2, v), y = a[1] + off, s = off > 0 ? 1 : -1; this.c.st(.11, MG); [a, b].forEach(p => this.c.line([p[0], p[1] + s], [p[0], y + s * 1.3])); this.c.dim(a[0], b[0], y, t, z, false); }
  vd(v1, v2, x, t, u1 = 0, u2 = u1, z = 4.7) { const a = this.p(u1, v1), b = this.p(u2, v2), s = x > a[0] ? 1 : -1; this.c.st(.11, MG); [a, b].forEach(p => this.c.line([p[0] + s, p[1]], [x + s * 1.3, p[1]])); this.c.dim(a[1], b[1], x, t, z, true); }
}
const NM = {mist: '스프레이', lotion: '펌프', foam: '거품 펌프', cap: '캡', flip: '원터치 캡', jar: '뚜껑', tube: '캡', dropper: '스포이드', trigger: '트리거'};
const PW = 420, PH = 297;   // A3 가로
const cm = v => v >= 9.95 ? String(+(Math.round(v * 2) / 20).toFixed(2)) + 'cm' : String(+v.toFixed(1)) + 'mm';
function make(m, sp, photo) {
  const b = m.b, V = m.valleys(), kr = m.lp && sp.loop.keyring !== false, KD = +(sp.loop || {}).ring_od_mm || 23, cn = NM[m.ct], nk = m.nk, name = sp.product_name || '용기', cl = sp.closure || {}, spout = ['lotion', 'trigger', 'foam'].includes(m.ct), tube = b.tube, turn = !!sp.photo_turn, SL = spout ? (cl.spout_ratio || .5) * m.W : 0, FL = [0, 0, 0, .045], LW = .3, rect = m.b.dr < .999, sym = rect ? '' : 'Ø', out = [];
  const page = title => { const c = new Pg(); let z = 8; const l = sp.brand || name; while (tw(l, z, 'B') > 150 && z > 4) z -= .2; c.text(15, 189, l, z, {f: 'B'}); c.text(282, 189.5, title, 7, {a: 'r'}); c.st(.35); c.line([5, 183], [292, 183]); if (out.length) c.grow(Math.SQRT2); out.push(c); return c; };
  const cap = (c, x, y, t, u) => { c.text(x, y, t, 5.6, {a: 'c'}); if (u) c.text(x, y - 7.5, u, 5, {a: 'c', col: MG}); };
  /* 치수: 얇은 핑크 선 + 양 끝 막대. y0/x0 = 물체 쪽 시작점 */
  const H = (c, x1, x2, y, y1, y2, t, below) => { c.st(.2, MG); c.line([x1, y1], [x1, y + (y > y1 ? 2 : -2)]); c.line([x2, y2], [x2, y + (y > y2 ? 2 : -2)]); c.line([x1, y], [x2, y]); c.text((x1 + x2) / 2, below ? y - 6.6 : y + 2.2, t, 5.4, {a: 'c', col: MG}); };
  const U = (c, y1, y2, x, x1, x2, t, left) => { c.st(.2, MG); c.line([x1, y1], [x + (x > x1 ? 2 : -2), y1]); c.line([x2, y2], [x + (x > x2 ? 2 : -2), y2]); c.line([x, y1], [x, y2]); c.text(left ? x - 2.5 : x + 2.5, (y1 + y2) / 2 - 1.9, t, 5.4, {a: left ? 'r' : 'l', col: MG}); };
  const dot = (c, x, y) => { c.st(.1, MG); const k = [...Array(24).keys()].map(i => [x + 1.1 * cos(i * PI / 12), y + 1.1 * sin(i * PI / 12)]); c.pl(k, true, MG); };
  const point = (c, a, b2, L, right) => { dot(c, ...a); c.st(.2, MG); c.line(a, b2); dot(c, ...b2); L.forEach((t, i) => c.text(b2[0] + (right === false ? -3 : 3), b2[1] - 1.9 - i * 7.2, t, 5.4, {col: MG, a: right === false ? 'r' : 'l'})); };
  const body = v => { if (m.lp) v.shape(m.loop, LW, K, FL); v.shape(m.front, LW, K, FL); if (m.oc) v.shape(diff(m.ringS, box(-500, 0, 500, m.H)), LW, K, FL); v.lines(V, .2, [0, 0, 0, .75]); };
  const neck = v => { const z1 = b.ztop, z0 = m.z0, E = nk.E / 2, T = nk.T / 2, p = nk.pitch, w = Math.min(.95, p * .35); v.shape(box(-E, z0, E, z1), LW, K, FL); let z = z1 - w - .6, k = 0; while (z - p / 2 - w > z0 + .4 && k < nk.turns + .5) { v.lines([[[-T, z], [T, z - p / 2]], [[-T, z - w], [T, z - p / 2 - w]], [[-E, z + .25], [-T, z], [-T, z - w], [-E, z - w - .25]], [[E, z - p / 2 + .25], [T, z - p / 2], [T, z - p / 2 - w], [E, z - p / 2 - w - .25]]], .2); z -= p; k++; } };
  const closure = v => {
    m.parts.forEach(([, d, h, z]) => { const r = Math.min(.8, h * .2, d * .1), a = d / 2, P = [[-a, z], [a, z]]; for (let i = 0; i <= 8; i++) P.push([a - r + r * cos(i * PI / 16), z + h - r + r * sin(i * PI / 16)]); for (let i = 0; i <= 8; i++) P.push([-a + r - r * sin(i * PI / 16), z + h - r + r * cos(i * PI / 16)]); v.shape([P], LW, K, FL); });
    const [, d, h, z] = m.parts[m.parts.length - 1]; if (m.ct === 'mist') { const R = Math.min(1.3, h * .2), q = v.p(d * .26, z + h * .55); v.c.st(.25); v.c.circ(q[0], q[1], R * v.k); v.c.circ(q[0], q[1], R * .27 * v.k); }
    if (m.ct === 'flip' || m.ct === 'tube') { const q = z + h * .7, g = d * .16; v.lines([[[-d / 2, q], [d / 2, q]], [[-g, q], [-g * .7, q - h * .07], [g * .7, q - h * .07], [g, q]]], .25); }   // 여닫는 선과 손톱 홈
    if (spout) { const t = Math.max(3, h * .35); v.shape([[[-d / 2, z + h - t * .3], [-SL, z + h - t * .55], [-SL - .5, z + h - t * 1.5], [-SL + 1.5, z + h - t * 1.5], [-d / 2, z + h - t * 1.25]]], LW, K, FL); }
  };
  const ringAt = (v, lx, lz) => {
    const R = KD / 2, ann = (rs, w) => { v.c.st(w); v.c.rings(rs.map(r => r.map(q => v.p(...q))), WH); }, n40 = [...Array(40).keys()];
    [[1.7, -2.6, 117], [3.2, -6.2, 105], [4, -10, 95], [4.4, -13.8, 92]].forEach(([dx, dz, a]) => { const t = a * PI / 180; ann([[2.6, 1.6], [1.7, .7]].map(([A, B]) => n40.map(i => { const q = i * PI / 20; return [lx + dx + A * cos(q) * cos(t) - B * sin(q) * sin(t), lz + dz + A * cos(q) * sin(t) + B * sin(q) * cos(t)]; })), .22); });
    const cx = lx + R * .5, cz = lz - 15.6 - R; ann([R, R - 2.5].map(r => Array.from({length: 120}, (_, i) => [cx + r * cos(i * PI / 60), cz + r * sin(i * PI / 60)])), .3); return [cx, cz, R];
  };
  /* 1. 용기 디자인: 사진 + 큰 치수 + 짧은 요청 */
  {
    let yb = 46; const c = page('용기 디자인'), hh = 112, W2 = m.W / 2, A = sp.anchor, notes = 200; let x = m.oc ? 34 : 76, lift = 0;
    const shot = (im, r, bx, w0, w1, top, tl) => {   // r: 자를 영역(px), bx: 치수 기준 px
      const k = Math.min(hh / (r[3] - r[1]), 62 / (r[2] - r[0])), w = (r[2] - r[0]) * k, h = (r[3] - r[1]) * k; if (!lift) lift = yb += (hh - h) * .45; c.img(im, x, yb, w, h, r, turn); const X = p => turn ? x + (r[2] - p) * k : x + (p - r[0]) * k, Y = p => turn ? yb + (p - r[1]) * k : yb + (r[3] - p) * k; U(c, Y(bx[1]), Y(bx[2]), x - 5, x - 1, x - 1, tl, true); H(c, X(w0), X(w1), yb - 5, yb - 1, yb - 1, cm(m.W), true); return [w, h, X, Y];
    };
    const draw = (closed, tl, t) => { const rx = kr ? m.lx + KD : m.lp ? m.lx + m.ro : W2, k = Math.min(hh / t, 66 / (W2 + rx)); if (!lift) lift = yb += (hh - t * k) * .45; const v = new View(c, x + W2 * k, yb, k); body(v); if (closed) v.shape(m.cap, LW, K, [0, 0, 0, .02]); else closure(v); if (kr) ringAt(v, m.lx, m.lz); U(c, yb, yb + t * k, x - 5, x - 1, v.x - (closed ? m.cod / 2 : m.parts[m.parts.length - 1][1] / 2) * k - 1, cm(t), true); H(c, x, x + 2 * W2 * k, yb - 5, yb - 1, yb - 1, cm(m.W), true); return [(W2 + rx) * k, W2 * k]; };
    const two = m.oc; let r;
    if (photo && A) { const w = A.hw * 2, R = m.lp ? .8 : .54, q = [Math.max(0, A.cx - w * .52), Math.max(0, A.ctop - w * .05), Math.min(photo.w, A.cx + w * R), Math.min(photo.h, A.bottom + w * .06)]; r = shot(photo, q, [0, A.bottom, A.ctop], A.cx - A.hw, A.cx + A.hw, 0, cm(m.ptop)); cap(c, r[2](A.cx), yb - 24, two ? '캡 연 모습' : '정면'); } else { r = draw(false, 0, m.ptop); cap(c, x + r[1], yb - 24, two ? '캡 연 모습' : '정면'); }
    if (two) { x += r[0] + 30; if (photo && sp.closedShot) { const S = sp.closedShot, r2 = shot(photo, S.crop, [0, S.bottom, S.top], S.left, S.right, 0, cm(m.top)); cap(c, r2[2]((S.left + S.right) / 2), yb - 24, '캡 닫은 모습'); } else { const r2 = draw(true, 0, m.top); cap(c, x + r2[1], yb - 24, '캡 닫은 모습'); } }
    const N = []; N.push(['용량', [`${g(m.fill)}ml` + (sp.empty ? ' (공병 출시)' : '')]]); if (sp.body.material || sp.body.color) N.push(['용기 재질', [[sp.body.material, sp.body.color].filter(Boolean).join(' ')]]); const L = (sp.must || []).filter(t => !/^용량?\s*[\d.]+\s*(ml|미리|cc)$/i.test(t) && !/^공병(으로)?\s*(출시)?$/.test(t)); if (+cl.max_height_mm && !cl.said && !L.some(t => /낮|짧/.test(t))) L.unshift(`${cn} 높이 ${cm(m.ch)} 이하`); if (cl.desc) L.push(`${cn}: ${cl.desc}`); if (L.length) N.push(['요청사항', L]);
    let y = 158; N.forEach(([h, T]) => { c.text(notes, y, h, 6, {f: 'B', col: MG}); y -= 9; T.forEach((t, i) => { const pre = T.length > 1 ? `${i + 1}. ` : ''; wrap(pre + t, 86, 5.2).forEach(l => { c.text(notes, y, l, 5.2, {col: MG}); y -= 7.4; }); }); y -= 7; }); if (y < 8) c.prob.push('요청사항이 길어서 첫 장을 넘쳤어요. 몇 줄 줄여 주세요.');
  }
  out[0].grow(Math.SQRT2);
  const f = x => String(+x.toFixed(1)), E = nk.E / 2, W2 = m.W / 2, ex = m.lp ? Math.max(W2, m.lx + m.ro) : W2, Zt = b.ztop, rr = m.oc ? m.rr : E, title = (c, x, y, t) => c.text(x, y, t, 6.4, {a: 'c'}), le = +cl.max_height_mm ? ' 이하' : '', CB = 252;
  const plan = (c, x, y, k, bottom) => { const sec = m.secs.reduce((a, s) => Geom.area(s.p) > Geom.area(a.p) ? s : a), zz = Math.min(Math.max(sec.z, .001), m.H - .001), v = new View(c, x, y, k), r0 = rr; if (tube) v.shape(box(-W2, -.6, W2, .6), .3, K, FL); v.shape([sec.p], .35, K, FL); if (m.lp) v.shape(box(Math.max(m.lminx, r0), -m.lth / 2, m.lx + m.ro, m.lth / 2), .3, K, WH); if (b.ty === 'fluted') { c.st(.25); for (let j = 0; j < b.n; j++) { const a = (2 * j + 1) * PI / b.n, q = b.rho(zz, a); c.line(v.p(r0 * cos(a), r0 * sin(a)), v.p(q * cos(a), q * sin(a))); } } c.st(.3); [r0, E, nk.I / 2].forEach(r => c.circ(x, y, r * k)); v.cl([-W2, 0], [ex, 0], 3); v.cl([0, -m.D / 2], [0, m.D / 2], 3); return v; };
  /* 2. 조립도 */
  {
    const c = page('조립도 (단위 mm · 축척 없음)'), n = m.oc ? 2 : 1, rx = kr ? m.lx + KD : ex, pad = 48, k = Math.min(168 / m.top, (384 - n * pad) / (n * (Math.max(W2, SL) + rx)), 6), L = Math.max(W2, SL), each = (L + rx) * k + pad, y0 = 52 + (168 - m.top * k) * .4, x0 = 18 + (384 - n * each) / 2; let i = 0, v, X, lx;
    if (m.oc) { X = x0 + 34 + L * k; v = new View(c, X, y0, k); body(v); v.shape(m.cap, .4, K, FL); if (kr) ringAt(v, m.lx, m.lz); v.cl([0, 0], [0, m.H + m.chh]); lx = X - W2 * k; v.vd(0, m.H, lx - 10, f(m.H), -W2, -m.cod / 2); v.vd(m.H, m.H + m.chh, lx - 10, f(m.chh), -m.cod / 2); v.vd(0, m.H + m.chh, lx - 21, f(m.H + m.chh), -W2, -m.cod / 2); v.hd(-W2, W2, 0, -11, sym + f(m.W)); v.hd(-m.cod / 2, m.cod / 2, m.H + m.chh, 10, 'Ø' + f(m.cod)); title(c, X, y0 - 26, '캡 닫힘'); i = 1; }
    X = x0 + i * each + 34 + L * k; v = new View(c, X, y0, k); body(v); closure(v); if (kr) ringAt(v, m.lx, m.lz); v.cl([0, 0], [0, m.ptop]); const p = m.parts, d0 = p[p.length - 1][1], a = p[0][1] / 2, xs = m.oc ? X - m.cod / 2 * k : X - L * k;
    if (m.oc) { v.vd(m.z0, m.ptop, xs - 8, f(m.ch) + le, -m.rr, -d0 / 2); v.vd(m.H, m.ptop, xs - 19, f(m.ptop - m.H) + le, -m.cod / 2, -d0 / 2); } else { v.vd(0, m.H, xs - 10, f(m.H), -W2, -a); v.vd(m.z0, m.ptop, xs - 10, f(m.ch) + le, -a, -d0 / 2); v.vd(0, m.ptop, xs - 21, f(m.ptop), -W2, -d0 / 2); }
    v.hd(-W2, W2, 0, -11, sym + f(m.W)); v.hd(-d0 / 2, d0 / 2, m.ptop, 10, 'Ø' + f(d0)); title(c, X, y0 - 26, m.oc ? '캡 열림' : '정면');
  }
  /* 3. 본체 */
  {
    const c = page('본체 (단위 mm · 축척 없음)'), Dp = m.D / 2, sw = k => rect ? 2 * Dp * k + 16 : 0; let k = 6, pk; for (; k > .1; k -= .02) { pk = Math.min(k * .8, 86 / (2 * Dp), 96 / (W2 + ex)); if (Zt * k <= 160 && (W2 + ex) * 2 * k + sw(k) + (W2 + ex) * pk + 132 <= 396) break; }
    const y0 = 52 + (160 - Zt * k) * .4, x1 = 44 + W2 * k; let v = new View(c, x1, y0, k); const v0 = v; body(v); if (tube) v.lines([[[-W2, b.tb], [W2, b.tb]]], .2); neck(v); v.cl([0, 0], [0, Zt]); let L = x1 - W2 * k; v.vd(0, m.H, L - 9, f(m.H), -W2, -rr); v.vd(0, Zt, L - 20, f(Zt), -W2, -E); v.hd(-W2, W2, 0, -11, (!tube && m.W - 2 * b.ext(b.rb)[0] > 1 ? '최대 ' : '') + sym + f(m.W)); v.hd(-nk.T / 2, nk.T / 2, Zt - .8, 9, 'Ø' + f(nk.T)); title(c, x1, y0 - 26, '정면');
    if (tube) { const zs = m.H - b.rs, ws = b.ext(zs)[0]; c.st(.13, MG, [2, 1.4]); c.line(v.p(-ws, zs), v.p(ws, zs)); const q = v.p(0, zs); c.text(q[0], q[1] + 1.5, 'Ø' + f(ws * 2), 4.7, {a: 'c', col: MG, bg: FL}); c.text(q[0], q[1] - 5.2, '높이 ' + f(zs), 4.7, {a: 'c', col: MG, bg: FL}); }
    /* 높이마다의 폭: 점선 위에 지름(과 옆선 R), 아래에 바닥부터의 높이. 좁으면 한 줄로 */
    const LV = b.levels().filter((l, i, A) => l.p || !A.some(q => q.p && Math.abs(q.z - l.z) * k < 7)), gap = i => i < 0 || i > LV.length - 2 ? 99 : (LV[i + 1].z - LV[i].z) * k; miss = [], big = !tube && m.W - 2 * b.ext(b.rb)[0] > 1 ? '최대 ' : '';   // miss: 도면에 적지 못한 둥글기(원이 아니면 0)
    const widths = (v, side) => LV.forEach((l, i) => { const d = side ? 2 * b.ext(l.z)[1] : l.d, w = d / 2, q = v.p(0, l.z), room = Math.min(gap(i - 1), gap(i)), two = room >= 13 && l.z * k > 8, s = side ? '' : sym; c.st(.13, MG, [2, 1.4]); c.line(v.p(-w, l.z), v.p(w, l.z)); if (l.r > .05 && (side || !two)) miss.push(side ? 0 : l.r); const t = s + f(d) + (!side && l.r > .05 ? ` · R${f(l.r)}` : ''), hz = '높이 ' + f(l.z); if (two) { c.text(q[0], q[1] + 1.3, t, 4.7, {a: 'c', col: MG, bg: FL}); c.text(q[0], q[1] - 5.2, hz, 4.7, {a: 'c', col: MG, bg: FL}); } else c.text(q[0], q[1] + 1, `${s}${f(d)} · ${hz}`, Math.min(4.7, Math.max(3.4, room * .72)), {a: 'c', col: MG, bg: FL}); });
    widths(v); if (b.domed) miss.push(0); else if (!tube) b.raw.slice(1, -1).forEach((q, i) => { if (b.rad[i + 1] > .05 && !b.levels().some(l => l.p && l.i === i + 1)) miss.push(b.rad[i + 1]); });
    if (!tube) {
      const x2 = x1 + ex * k + 26 + W2 * k, nx = x2 - Math.max(nk.T / 2 + 2, rr) * k - 4, Rb = b.domed ? b.footR() : b.rad[0], Rs = b.domed ? 0 : b.rad[b.rad.length - 1], at = z => v.p(b.ext(Math.min(Math.max(z, .01), m.H - .01))[0], z);
      if (Rb > .05) { const p = at(Rb * .29); c.leader(p, [big ? Math.max(p[0] + 7, x1 + W2 * k + 2) : p[0] + 7, p[1] - 7], ['R' + f(Rb)]); }   // 최대 폭 치수의 세로선 바깥에 적는다
      if (Rs > .05) { const z = m.H - Rs * .29, p = at(z), t = 'R' + f(Rs); if (m.lp) { const w = b.ext(z)[0], l = v.p(-w, z); c.leader(l, [l[0] - 2, l[1] + 8], [t], 'r'); } else c.leader(p, [p[0] + 7, p[1] + (p[0] + 11 + t.length * 2.8 > nx ? -6 : 7)], [t]); }
      if (rect) miss.push(0);   // 앞뒤 쪽 둥글기는 두께 비율로 눌린 곡선
    }
    const x2 = x1 + ex * k + 26 + W2 * k; v = new View(c, x2, y0, k); v.hatch(m.cut, 1.6); v.shape(m.cut, .5); v.cl([0, 0], [0, Zt]); v.hd(-nk.I / 2, nk.I / 2, Zt, 8, 'Ø' + f(nk.I)); v.vd(m.z0, Zt, x2 - Math.max(nk.T / 2 + 2, rr) * k - 4, f(nk.H), -rr, -E); title(c, x2, y0 - 26, '단면'); const zw = m.H * .5, RX = x2 + ex * k + 6; c.leader(v.p(b.rho(zw, 0) - b.t / 2, zw), [RX, y0 + zw * k], ['두께 ' + f(b.t)]); if (b.push) c.leader(v.p(0, b.push), [x2 + W2 * k * .55, y0 - 12], ['오목 ' + f(b.push)]);
    if (m.lp) { c.leader(v.p(m.lx - m.ri * .7, m.lz + m.ri * .7), [RX, y0 + m.lz * k + 18], ['구멍 Ø' + f(2 * m.ri)]); c.leader(v.p(m.lx + m.ro, m.lz), [RX, y0 + m.lz * k + 7], ['고리 두께 ' + f(m.lth)]); }
    let xe = RX + 32; if (rect) { const x3 = xe + Dp * k; v = new View(c, x3, y0, k); v.shape(m.side, .4, K, FL); neck(v); v.cl([0, 0], [0, Zt]); if (!tube) widths(v, true); v.hd(-Dp, Dp, 0, -11, tube ? 'Ø' + f(m.D) : big + f(m.D)); title(c, x3, y0 - 26, '측면'); xe = x3 + Dp * k + 14; }
    const px = Math.min(xe + W2 * pk + 4, 410 - ex * pk), h = Dp * pk, py = CB - 14 - h, by = 48 + h; plan(c, px, py, pk); title(c, px, py - h - 9, '윗면'); if (b.ty === 'rounded_rect') { const z = m.H * .5, [w, d, r] = b.par(z), q = r * (1 - Math.SQRT1_2), V = new View(c, px, by, pk); c.leader(V.p(w - q, d - q), [px + w * pk + 1, by + d * pk + 6], ['R' + f(r)]); } const zb = m.H * .5, O = [b.ring(zb)], S2 = diff(O, [b.ring(zb, true)]), [w2, d2] = b.ext(zb); v = new View(c, px, by, pk); v.hatch(S2, 1.5); v.shape(S2, .45); v.cl([-w2, 0], [w2, 0], 3); v.cl([0, -d2], [0, d2], 3); if (b.ty === 'fluted') { const o = b.rho(zb, 0), g = b.rho(zb, PI / b.n), zt = Math.min(4.7, g * pk * .2); [`볼륨 ${b.n}개 · R${f(b.par(zb)[1])}`, `지름 Ø${f(2 * o)}`, `골 지름 Ø${f(2 * g)}`, `골 깊이 ${f(o - g)}`].forEach((t, i) => c.text(px, by + zt * (1.75 - i * 1.3), t, zt, {a: 'c', col: MG, bg: 1})); } title(c, px, Math.min(y0 - 26, by - d2 * pk - 9), '가운데 단면' + (b.ty === 'fluted' ? ` (높이 ${f(zb)})` : ''));
    if (miss.length) c.text(24, 13, miss.every(x => x && f(x) === f(miss[0])) ? `표시 없는 옆선 R은 ${f(miss[0])}` : '표시 없는 둥글기는 제조사 확인 필요', 4.7, {col: MG}); if (tube) c.leader(v0.p(0, b.tb / 2), [x1 + W2 * k * .62, y0 - 17], ['접합 ' + f(b.tb)]);
  }
  /* 4. 캡, 마개, 고리 */
  {
    const c = page(`${m.oc ? '캡 · ' : ''}${cn}${m.lp ? ' · 고리' : ''} (단위 mm · 축척 없음)`), low = m.oc || m.lp, n = m.oc ? 3 : 1, slot = 396 / n, tall = Math.max(m.ch, m.oc ? m.chh : 0), hh = low ? 76 : 150, y0 = low ? 158 : 60, half = Math.max(m.cd / 2, SL), k = Math.min(hh / tall, (slot - 56) / Math.max(m.oc ? m.cod : 0, m.cd / 2 + half)), cy = low ? y0 - 24 : y0 - 28; let v, x = 12 + slot / 2;
    if (m.oc) { const o = m.cod / 2; v = new View(c, x, y0 - m.H * k, k); v.shape(m.cap, .4, K, FL); v.cl([0, m.H], [0, m.H + m.chh]); v.hd(-o, o, m.H, -10, 'Ø' + f(m.cod)); v.vd(m.H, m.H + m.chh, x - o * k - 9, f(m.chh), -o, -o + m.cf); title(c, x, cy, '캡'); x += slot; v = new View(c, x, y0 - m.H * k, k); v.hatch(m.capcut, 1.6); v.shape(m.capcut, .5); v.cl([0, m.H], [0, m.H + m.chh]); v.hd(-m.cid / 2, m.cid / 2, m.H, -10, 'Ø' + f(m.cid)); v.vd(m.H, m.H + m.chh - m.cw, x + o * k + 11, f(m.chh - m.cw), o, m.cid / 2 - m.cf); c.leader(v.p(-o + m.cw * .6, m.H + m.chh * .5), [x - o * k - 7, y0 + m.chh * k * .5 + 6], ['두께 ' + f(m.cw)], 'r'); title(c, x, cy, '캡 단면'); x += slot; }
    v = new View(c, x, y0 - m.z0 * k, k); closure(v); v.cl([0, m.z0], [0, m.ptop]); const p = m.parts, pl = p[p.length - 1], R = m.cd / 2; v.hd(-p[0][1] / 2, p[0][1] / 2, m.z0, -10, 'Ø' + f(p[0][1])); v.vd(m.z0, m.ptop, x - half * k - 9, f(m.ch) + le, -p[0][1] / 2, -pl[1] / 2); if (p.length > 1) { v.hd(-pl[1] / 2, pl[1] / 2, m.ptop, 8, 'Ø' + f(pl[1])); p.forEach(([, d, h, z], j) => v.vd(z, z + h, x + R * k + 9 + (j % 2) * 9, f(h), d / 2)); } title(c, x, cy, cn); c.text(x, cy - 7.5, cn + ' 안쪽 치수는 제조사 확인 필요', 4.7, {a: 'c', col: MG});
    const I = Geom.inter, list = [m.oc && 'snap', m.lp && 'loop', kr && 'ring'].filter(Boolean), sl = 396 / Math.max(list.length, 1); list.forEach((t, i) => { const X = 12 + sl * (i + .5), Y = 74;
      if (t === 'snap') { const H = m.H, q = m.cid / 2, kd = 7, d = new View(c, X - kd * (q - 1), Y - kd * (H + 1.5), kd); let clip = box(q - 5, H - 2.2, m.cod / 2 + 1.5, H + 5.5); if (m.lp) clip = diff(clip, box(m.cod / 2 + .3, H - 20, 999, H + 20)); [[m.cut, 45], [m.capcut, 135]].forEach(([s, a]) => { const r = I(s, clip); d.hatch(r, 1.8, a); d.shape(r, .45); }); title(c, X, 24, '캡이 끼워지는 부분'); }
      if (t === 'loop') { const kd = Math.min(5.5, 36 / (2 * m.ro)), d = new View(c, X + 14 - m.lx * kd, Y + 6 - m.lz * kd, kd), clip = box(m.lx - 62 / kd, m.lz - 38 / kd, m.lx + 60, m.lz + 40 / kd); d.shape(I(diff(Geom.union(m.front, m.ringS, m.loop), m.hole), clip), .4, K, FL); d.vd(m.lz - m.ro, m.lz + m.ro, d.p(m.lx + m.ro, 0)[0] + 8, 'Ø' + f(2 * m.ro), m.lx, m.lx); d.hd(m.lx - m.ri, m.lx + m.ri, m.lz, m.ro * kd + 7, 'Ø' + f(2 * m.ri)); title(c, X, 24, '고리 (본체 일체형)'); }
      if (t === 'ring') { const kd = 1.75, d = new View(c, X - KD * .25 * kd, 110, kd); d.shape(diff(Geom.circle(0, 0, m.ro, 60), Geom.circle(0, 0, m.ri, 60)), .35, K, [0, 0, 0, .1]); const [cx, cz, R2] = ringAt(d, 0, 0); d.hd(cx - R2, cx + R2, cz - R2 + .5, -6, 'Ø' + f(KD)); title(c, X, 24, '키링'); } });
  }
  return out;
}
/* ---- 화면 ---- */
const rgb = ([c, m, y, k]) => m === 1 && !c && !y ? '#ec008c' : `rgb(${[c, m, y].map(v => Math.round(255 * (1 - v) * (1 - k))).join()})`;
function paint(x, pg, s, bg = true) {   // s: px per mm
  x.save(); if (bg) { x.fillStyle = '#fff'; x.fillRect(0, 0, PW * s, PH * s); } x.translate(0, PH * s); x.scale(s, -s); x.lineCap = x.lineJoin = 'round';
  for (const c of pg.c) { if (c.img) { x.save(); if (c.turn) { x.translate(c.x + c.w, c.y); x.scale(-1, 1); } else { x.translate(c.x, c.y + c.h); x.scale(1, -1); } const r = c.crop; x.drawImage(c.img.el, r[0], r[1], r[2] - r[0], r[3] - r[1], 0, 0, c.w, c.h); x.restore(); continue; }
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
  for (const c of pg.c) { if (c.img) { const r = c.crop, a = c.w / (r[2] - r[0]), W = c.img.w * a, H = c.img.h * a; o.push(`q ${n3(c.x)} ${n3(c.y)} ${n3(c.w)} ${n3(c.h)} re W n ${c.turn ? `${n3(-W)} 0 0 ${n3(-H)} ${n3(c.x + c.w + r[0] * a)} ${n3(c.y + H - r[1] * a)}` : `${n3(W)} 0 0 ${n3(H)} ${n3(c.x - r[0] * a)} ${n3(c.y + c.h - H + r[1] * a)}`} cm /Im0 Do Q`); continue; }
    if (c.s) { const k = `${n3(c.s.w)} w ${c.s.c.join(' ')} K [${(c.s.d || []).join(' ')}] 0 d`; if (k !== ls) o.push(ls = k); } if (c.f) o.push(c.f.join(' ') + ' k');
    const p = c.p, q = []; for (let i = 0; i < p.length;) { const k = p[i++]; if (k < 2) { q.push(n3(p[i]), n3(p[i + 1]), k ? 'l' : 'm'); i += 2; } else if (k === 2) { for (let j = 0; j < 6; j++) q.push(n3(p[i + j])); q.push('c'); i += 6; } else q.push('h'); }
    q.push(c.f && c.s ? (c.eo ? 'B*' : 'B') : c.f ? (c.eo ? 'f*' : 'f') : 'S'); o.push(q.join(' ')); }
  o.push('Q'); return o.join('\n');
}
async function pdf(pages, photo, tiled, title) {   // tiled: 한 장에 모두 배치 (.ai)
  const parts = [], off = [0]; let len = 0; const add = u => { if (typeof u === 'string') u = enc(u); parts.push(u); len += u.length; };
  const obj = async (dict, data) => { const id = off.length; off.push(len); if (!data) add(`${id} 0 obj\n${dict}\nendobj\n`); else { let f = ''; if (dict === '') { const z = await zip(data); if (z) { data = z; f = '/Filter/FlateDecode'; } } add(`${id} 0 obj\n<<${dict}${f}/Length ${data.length}>>\nstream\n`); add(data); add('\nendstream\nendobj\n'); } return id; };
  add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10])); const mm = 72 / 25.4, im = photo ? await obj(`/Type/XObject/Subtype/Image/Width ${photo.w}/Height ${photo.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, photo.jpg) : 0, res = `/Resources<<${im ? `/XObject<</Im0 ${im} 0 R>>` : ''}>>`, S = [];
  if (tiled) { const rows = Math.ceil(pages.length / 2); S.push([PW * 2 + 10, rows * (PH + 10) - 10, pages.map((p, i) => stream(p, (i % 2) * (PW + 10), (PH + 10) * (rows - 1 - (i >> 1)))).join('\n')]); } else pages.forEach(p => S.push([PW, PH, stream(p, 0, 0)]));
  const ids = []; for (const s of S) ids.push(await obj('', enc(s[2]))); const root = off.length + S.length, kids = []; for (let i = 0; i < S.length; i++) kids.push(await obj(`<</Type/Page/Parent ${root} 0 R/MediaBox[0 0 ${n3(S[i][0] * mm)} ${n3(S[i][1] * mm)}]${res}/Contents ${ids[i]} 0 R>>`));
  await obj(`<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`); const cat = await obj(`<</Type/Catalog/Pages ${root} 0 R>>`), hex = [...title].map(c => { const u = c.codePointAt(0); return u > 65535 ? '' : u.toString(16).padStart(4, '0'); }).join(''), inf = await obj(`<</Title<FEFF${hex}>>>`), xr = len;
  add(`xref\n0 ${off.length}\n0000000000 65535 f \n` + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${off.length}/Root ${cat} 0 R/Info ${inf} 0 R>>\nstartxref\n${xr}\n%%EOF`); return new Blob(parts, {type: 'application/pdf'});
}
return {make, paint, pdf, setFonts, NM, PW, PH};
})();
