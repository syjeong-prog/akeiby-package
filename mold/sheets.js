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
  put(p, stroke, fill, eo) { this.c.push({p, s: stroke ? this.s : null, f: fill || null, eo: !!eo}); }
  pl(pts, close, fill) { const p = []; pts.forEach((q, i) => p.push(i ? 1 : 0, q[0], q[1])); if (close) p.push(3); this.put(p, true, fill); }
  rings(rs, fill) { const p = []; rs.forEach(r => { r.forEach((q, i) => p.push(i ? 1 : 0, q[0], q[1])); p.push(3); }); this.put(p, true, fill, true); }
  line(a, b) { this.pl([a, b]); }
  circ(x, y, r) { const k = .5523 * r; this.put([0, x + r, y, 2, x + r, y + k, x + k, y + r, x, y + r, 2, x - k, y + r, x - r, y + k, x - r, y, 2, x - r, y - k, x - k, y - r, x, y - r, 2, x + k, y - r, x + r, y - k, x + r, y, 3], true); }
  rect(x, y, w, h, fill) { this.pl([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, fill); }
  img(src, x, y, w, h, crop) { this.c.push({img: src, x, y, w, h, crop: crop || [0, 0, src.w, src.h]}); }
  text(x, y, t, z = 2.6, o = {}) {
    const f = o.f || 'R', w = tw(t, z, f), dx = o.a === 'c' ? -w / 2 : o.a === 'r' ? -w : 0, r = o.rot ? 1 : 0, p = []; t = String(t);
    if (r ? false : (x + dx < 3 || x + dx + w > 294 || y < 2)) this.prob.push('도면 틀을 벗어난 글자가 있어요: ' + t);
    const T = (a, b) => r ? [x - b, y + a] : [x + a, y + b];
    if (o.bg) { const q = [[dx - .4, -.5], [dx + w + .4, -.5], [dx + w + .4, z * .95], [dx - .4, z * .95]].map(v => T(...v)); this.put([0, ...q[0], 1, ...q[1], 1, ...q[2], 1, ...q[3], 3], false, o.bg === 1 ? WH : o.bg); }
    let X = dx; for (const ch of t) { const gl = glyph(ch, f); if (!gl.ok) this.prob.push('글꼴에 없는 글자가 있어요: ' + ch); const o2 = gl.o; for (let i = 0; i < o2.length;) { const k = o2[i++]; p.push(k); for (let n = [1, 1, 3, 0][k]; n--;) { p.push(...T(X + o2[i] * z, o2[i + 1] * z)); i += 2; } } X += gl.w * z; }
    if (p.length) this.put(p, false, o.col || K);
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
}
const NM = {mist: '스프레이', lotion: '펌프', cap: '캡', dropper: '스포이드', trigger: '트리거'};
const PW = 297, PH = 210;   // A4 가로
const cm = v => v >= 9.95 ? String(+(Math.round(v * 2) / 20).toFixed(2)) + 'cm' : String(+v.toFixed(1)) + 'mm';
function make(m, sp, photo) {
  const b = m.b, V = m.valleys(), kr = m.lp && sp.loop.keyring !== false, KD = +(sp.loop || {}).ring_od_mm || 23, cn = NM[m.ct], nk = m.nk, name = sp.product_name || '용기', cl = sp.closure || {}, spout = m.ct === 'lotion' || m.ct === 'trigger', SL = spout ? (cl.spout_ratio || .5) * m.W : 0, FL = [0, 0, 0, .045], LW = .3, rect = m.b.dr < .999, out = [];
  const page = title => { const c = new Pg(); let z = 8; const l = sp.brand || name; while (tw(l, z, 'B') > 150 && z > 4) z -= .2; c.text(15, 189, l, z, {f: 'B'}); c.text(PW - 15, 189.5, title, 7, {a: 'r'}); c.st(.35); c.line([5, 183], [PW - 5, 183]); out.push(c); return c; };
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
      const k = Math.min(hh / (r[3] - r[1]), 62 / (r[2] - r[0])), w = (r[2] - r[0]) * k, h = (r[3] - r[1]) * k; if (!lift) lift = yb += (hh - h) * .45; c.img(im, x, yb, w, h, r); const X = p => x + (p - r[0]) * k, Y = p => yb + (r[3] - p) * k; U(c, Y(bx[1]), Y(bx[2]), x - 5, x - 1, x - 1, tl, true); H(c, X(w0), X(w1), yb - 5, yb - 1, yb - 1, cm(m.W), true); return [w, h, X, Y];
    };
    const draw = (closed, tl, t) => { const rx = kr ? m.lx + KD : m.lp ? m.lx + m.ro : W2, k = Math.min(hh / t, 66 / (W2 + rx)); if (!lift) lift = yb += (hh - t * k) * .45; const v = new View(c, x + W2 * k, yb, k); body(v); if (closed) v.shape(m.cap, LW, K, [0, 0, 0, .02]); else closure(v); if (kr) ringAt(v, m.lx, m.lz); U(c, yb, yb + t * k, x - 5, x - 1, v.x - (closed ? m.cod / 2 : m.parts[m.parts.length - 1][1] / 2) * k - 1, cm(t), true); H(c, x, x + 2 * W2 * k, yb - 5, yb - 1, yb - 1, cm(m.W), true); return [(W2 + rx) * k, W2 * k]; };
    const two = m.oc; let r;
    if (photo && A) { const w = A.hw * 2, R = m.lp ? .8 : .54, q = [Math.max(0, A.cx - w * .52), Math.max(0, A.ctop - w * .05), Math.min(photo.w, A.cx + w * R), Math.min(photo.h, A.bottom + w * .06)]; r = shot(photo, q, [0, A.bottom, A.ctop], A.cx - A.hw, A.cx + A.hw, 0, cm(m.ptop)); cap(c, r[2](A.cx), yb - 24, two ? '캡 연 모습' : '정면'); } else { r = draw(false, 0, m.ptop); cap(c, x + r[1], yb - 24, two ? '캡 연 모습' : '정면'); }
    if (two) { x += r[0] + 30; if (photo && sp.closedShot) { const S = sp.closedShot, r2 = shot(photo, S.crop, [0, S.bottom, S.top], S.left, S.right, 0, cm(m.top)); cap(c, r2[2]((S.left + S.right) / 2), yb - 24, '캡 닫은 모습'); } else { const r2 = draw(true, 0, m.top); cap(c, x + r2[1], yb - 24, '캡 닫은 모습'); } }
    const N = []; N.push(['용량', [`${g(m.fill)}ml` + (sp.empty ? ' (공병 출시)' : '')]]); if (sp.body.material || sp.body.color) N.push(['용기 재질', [[sp.body.material, sp.body.color].filter(Boolean).join(' ')]]); const L = (sp.must || []).filter(t => !/^용량?\s*[\d.]+\s*(ml|미리|cc)$/i.test(t) && !/^공병(으로)?\s*(출시)?$/.test(t)); if (+cl.max_height_mm && !L.some(t => /낮|짧/.test(t))) L.unshift(`${cn} 높이 ${cm(m.ch)} 이하`); if (cl.desc) L.push(`${cn}: ${cl.desc}`); if (L.length) N.push(['요청사항', L]);
    let y = 158; N.forEach(([h, T]) => { c.text(notes, y, h, 6, {f: 'B', col: MG}); y -= 9; T.forEach((t, i) => { const pre = T.length > 1 ? `${i + 1}. ` : ''; wrap(pre + t, 86, 5.2).forEach(l => { c.text(notes, y, l, 5.2, {col: MG}); y -= 7.4; }); }); y -= 7; }); if (y < 8) c.prob.push('요청사항이 길어서 첫 장을 넘쳤어요. 몇 줄 줄여 주세요.');
  }
  /* 2. 본체 치수 */
  {
    const c = page('본체 치수'), W2 = m.W / 2, rx = m.lp ? m.lx + m.ro : W2, tot = b.ztop, k = Math.min(108 / tot, 104 / (W2 + rx)), X = 42 + W2 * k, Y = 46, v = new View(c, X, Y, k); body(v); neck(v); const wt = b.lin(m.H), T2 = nk.T / 2;
    H(c, X - W2 * k, X + W2 * k, Y - 5, Y - 1, Y - 1, cm(m.W), true); H(c, X - T2 * k, X + T2 * k, Y + tot * k + 6, Y + tot * k + 1, Y + tot * k + 1, `입구 ${nk.name}`); U(c, Y, Y + m.H * k, X - W2 * k - 7, X - W2 * k - 1, X - (m.oc ? m.rr : b.w(m.H - .3)) * k - 1, cm(m.H), true); cap(c, X, Y - 24, '정면');
    const Dp = m.D / 2, kk = Math.min(27 / Dp, 34 / W2, 30 / Math.max(rx * .6, 1)), px = 222, py = [141, 60], sec = m.secs.reduce((a, s) => Geom.area(s.p) > Geom.area(a.p) ? s : a), E = nk.E / 2, r0 = m.oc ? m.rr : E, zz = Math.min(Math.max(sec.z, .001), m.H - .001);
    ['윗면', '아랫면'].forEach((t, i) => { const w = new View(c, px, py[i], kk), s = i ? -1 : 1; c.text(px, py[i] + Dp * kk + 5, t, 5.6, {a: 'c'}); if (m.lp) w.shape(box(Math.max(m.lminx, r0), -m.lth / 2, m.lx + m.ro, m.lth / 2), LW, K, FL); w.shape([sec.p], LW, K, FL); if (m.lp && !i) w.shape(box(Math.max(m.lminx, r0), -m.lth / 2, m.lx + m.ro, m.lth / 2), LW, K, WH);
      if (b.ty === 'fluted') { c.st(.22); for (let j = 0; j < b.n; j++) { const a = (2 * j + 1) * PI / b.n, q = b.rho(zz, a), q0 = i ? m.pr : r0; c.line(w.p(q0 * cos(a), q0 * sin(a)), w.p(q * cos(a), q * sin(a))); } } c.st(.25); (i ? [m.pr] : [r0, E, nk.I / 2]).forEach(r => c.circ(px, py[i], r * kk));
      const yb = py[i] - Dp * kk; H(c, px - W2 * kk, px + W2 * kk, yb - 4, yb + Dp * kk * .5, yb + Dp * kk * .5, cm(m.W), true); if (rect) U(c, yb, py[i] + Dp * kk, px - W2 * kk - 6, px - W2 * kk * .5, px - W2 * kk * .5, cm(m.D), true); });
    if (b.ty === 'fluted') c.text(px + Math.max(W2, rx) * kk + 5, py[0] + Dp * kk - 4, `볼륨 ${b.n}개`, 5.4, {col: MG}); if (Math.abs(wt * 2 - m.W) > 1) { const y = Y + (m.H - (b.domed ? b.rt : b.rs)) * k, xw = b.ext(m.H - (b.domed ? b.rt : b.rs))[0]; c.st(.2, MG, [2, 1.4]); c.line([X - xw * k, y], [X + xw * k, y]); c.text(X, y + 2, cm(xw * 2), 5.4, {a: 'c', col: MG, bg: FL}); }
  }
  /* 3. 마개, 캡 */
  {
    const c = page(m.oc ? `${cn} · 캡 치수` : `${cn} 치수`), tall = Math.max(m.ch, m.oc ? m.chh : 0), k = Math.min(92 / tall, 62 / Math.max(m.cd / 2 + Math.max(SL, m.cd / 2), m.oc ? m.cod : 0)), Y = 50 + (92 - tall * k) * .5, X = m.oc ? 92 : 150, v = new View(c, X, Y - m.z0 * k, k); closure(v); const p = m.parts, d0 = p[0][1] / 2, l = p[p.length - 1], d1 = l[1] / 2, L = Math.max(d0, SL) * k;
    U(c, Y, Y + m.ch * k, X - L - 8, X - d0 * k - 1, X - d1 * k - 1, cm(m.ch) + (+cl.max_height_mm ? ' 이하' : ''), true); H(c, X - d0 * k, X + d0 * k, Y - 6, Y - 1, Y - 1, cm(d0 * 2), true); if (p.length > 1) H(c, X - d1 * k, X + d1 * k, Y + m.ch * k + 6, Y + m.ch * k + 1, Y + m.ch * k + 1, cm(d1 * 2)); cap(c, X, Y - 26, cn);
    if (m.oc) { const X2 = 212, w = new View(c, X2, Y - m.H * k, k), o = m.cod / 2 * k; w.shape(m.cap, LW, K, FL); H(c, X2 - o, X2 + o, Y - 6, Y - 1, Y - 1, cm(m.cod), true); U(c, Y, Y + m.chh * k, X2 + o + 8, X2 + o + 1, X2 + o - m.cf * k + 1, cm(m.chh)); cap(c, X2, Y - 26, '캡', sp.overcap.material || ''); }
  }
  /* 4. 고리 */
  if (m.lp) {
    const c = page('키링 고리 부분'), k = Math.min(7.5, 50 / (m.ro * 2)), X = kr ? 88 : 140, Y = 112, v = new View(c, X + 22 - m.lx * k, Y - m.lz * k, k), clip = box(m.lx - 84 / k, m.lz - 60 / k, m.lx + 60, m.lz + 40 / k);
    v.shape(Geom.inter(diff(Geom.union(m.front, m.ringS, m.loop), m.hole), clip), LW, K, FL);
    const q = v.p(m.lx, m.lz), R = m.ro * k; U(c, q[1] - R, q[1] + R, q[0] + R + 7, q[0] + 1, q[0] + 1, cm(m.ro * 2)); point(c, [q[0], q[1]], [q[0], q[1] + R + 16], [`구멍 ${cm(m.ri * 2)}`]); cap(c, X, 36, '본체 일체형 고리', `두께 ${cm(m.lth)}`);
    if (kr) { const k2 = 2.1, w = new View(c, 212 - KD * .25 * k2, 148, k2), h = m.ro, o = Geom.circle(0, 0, h, 60); w.shape(Geom.diff(o, Geom.circle(0, 0, m.ri, 60)), LW, K, [0, 0, 0, .1]); const [cx, cz, R2] = ringAt(w, 0, 0), e = w.p(cx, cz), r = R2 * k2; H(c, e[0] - r, e[0] + r, e[1] - r - 5, e[1], e[1], cm(KD), true); cap(c, e[0], 36, '키링', '체인 4개, 니켈색'); }
  }
  return out;
}
/* ---- 화면 ---- */
const rgb = ([c, m, y, k]) => m === 1 && !c && !y ? '#ec008c' : `rgb(${[c, m, y].map(v => Math.round(255 * (1 - v) * (1 - k))).join()})`;
function paint(x, pg, s, bg = true) {   // s: px per mm
  x.save(); if (bg) { x.fillStyle = '#fff'; x.fillRect(0, 0, PW * s, PH * s); } x.translate(0, PH * s); x.scale(s, -s); x.lineCap = x.lineJoin = 'round';
  for (const c of pg.c) { if (c.img) { x.save(); x.translate(c.x, c.y + c.h); x.scale(1, -1); const r = c.crop; x.drawImage(c.img.el, r[0], r[1], r[2] - r[0], r[3] - r[1], 0, 0, c.w, c.h); x.restore(); continue; }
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
  for (const c of pg.c) { if (c.img) { const r = c.crop, a = c.w / (r[2] - r[0]), W = c.img.w * a, H = c.img.h * a; o.push(`q ${n3(c.x)} ${n3(c.y)} ${n3(c.w)} ${n3(c.h)} re W n ${n3(W)} 0 0 ${n3(H)} ${n3(c.x - r[0] * a)} ${n3(c.y + c.h - H + r[1] * a)} cm /Im0 Do Q`); continue; }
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
