{
/* 단상자 작업기 안에서 열리면(#in-색상) 저장과 Claude 호출을 바깥 페이지(src/mold-host.js)에 맡긴다 */
const EMB = /^#in-([0-9a-f]{6})$/i.exec(location.hash); let HOST = null; if (EMB) { try { HOST = window.parent.MoldHost || null; } catch (e) { } document.documentElement.style.setProperty('--brand', '#' + EMB[1]); }
const CLA = HOST ? HOST.claude : window.claude;
const $ = i => document.getElementById(i), KEY = 'bottle-drawing-v1', NS = 'http://www.w3.org/2000/svg', clone = o => JSON.parse(JSON.stringify(o)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NAMES = {mist: ['칼라', '슬리브', '버튼'], lotion: ['칼라', '목', '펌프 헤드'], cap: ['캡'], dropper: ['칼라', '고무 벌브'], trigger: ['칼라', '몸통']};
const DEF = {name: '50ml 세로 볼륨 미스트 용기 (예시)', doc: 'BT01', fill: 50, head: 14, w: '', h: '', maxH: '', maxC: '', low: true, empty: false, must: '스프레이 높이는 최대한 낮게\n고리는 본체 일체형', sec: 'fluted', count: 10, depth: 5.4, domed: true, dr: 60, cr: 12, rb: 10, rs: 12, loop: true, hole: 3.2, kr: true, ct: 'mist', neck: 'auto', desc: '', oc: true, tool: false, mat: 'PP', color: '반투명 유백', qty: '', proc: '', wall: 1, fin: '외면 유광', notes: '', demo: true,
  m: {cx: 450, bottom: 900, top: 460, hw: 195, prof: [[0, 1], [1, .87]], stack: [[176, 108], [129, 33], [117, 102]], cap: [258, 235]}};
let S = clone(DEF), photo = null, model = null, pages = null, tab = 0, zoom = 1, hist = [], sample = null, dl = null, ctl = null, timer = 0, saveT = 0, fontsOk = false, probs = [];
const toast = t => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); };
const nameFor = i => (NAMES[S.ct] || NAMES.mist)[i] || '부품 ' + (i + 1), today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const linesOf = t => t.split('\n').map(s => s.trim()).filter(Boolean);

/* ---- 필수사항 문장에서 숫자 조건 읽기 ---- */
function readMust(t) {
  const r = {}, say = []; let last = 0;
  for (const x of t.matchAll(/(\d+(?:\.\d+)?)\s*(ml|cc|밀리리터|미리|리터|l(?![a-z])|mm|cm|밀리|센치|센티)/gi)) {
    const ctx = t.slice(last, x.index).split('\n').pop(), after = t.slice(x.index + x[0].length, x.index + x[0].length + 6), u = x[2].toLowerCase(), v = +x[1]; last = x.index + x[0].length; if (/토출|분사량|~\s*$/.test(ctx) || /^\s*~/.test(after)) continue;
    if (/^(ml|cc|밀리리터|미리)$/.test(u) && !(u === '미리' && /높이|폭|지름|길이/.test(ctx))) { r.fill = v; say.push(`용량 ${v}ml`); continue; } if (u === '리터' || u === 'l') { r.fill = v * 1000; say.push(`용량 ${v * 1000}ml`); continue; }
    const q = /^(cm|센치|센티)$/.test(u) ? v * 10 : v;
    if (/전체|전고|총\s*(높이|길이)/.test(ctx)) { r.maxH = q; say.push(`전체 높이 ${q}mm 이하`); } else if (/(스프레이|펌프|마개|캡|뚜껑|스포이드|버튼|헤드)/.test(ctx) && /높이|길이|낮/.test(ctx + after)) { r.maxC = q; say.push(`마개 높이 ${q}mm 이하`); } else if (/구멍/.test(ctx)) { r.hole = q; say.push(`고리 구멍 ${q}mm`); } else if (/두께/.test(ctx)) { if (q <= 4) { r.wall = q; say.push(`살두께 ${q}mm`); } } else if (/라벨|로고|글자|인쇄/.test(ctx)) continue; else if (/폭|너비|지름|직경|외경/.test(ctx)) { r.w = q; say.push(`본체 폭 ${q}mm`); } else if (/높이|키/.test(ctx)) { r.h = q; say.push(`본체 높이 ${q}mm`); }
  }
  if (/(스프레이|펌프|마개|캡|뚜껑)[^\n]*(낮|짧)/.test(t) && !r.maxC) { r.low = true; say.push('마개를 최대한 낮게'); }
  if (/공병|빈\s*(병|용기)/.test(t)) { r.empty = true; say.push('공병으로 출시'); }
  const mt = t.match(/\b(PETG|PCTG|PET|HDPE|LDPE|PP|PE)(?![A-Za-z])/i); if (mt) { r.mat = mt[1].toUpperCase(); say.push('재질 ' + r.mat); } return {r, say};
}
function applyMust(set) { const {r, say} = readMust(S.must); if (set) for (const k in r) S[k] = r[k]; $('read').hidden = !say.length; $('read').textContent = '계산에 반영했어요: ' + say.join(', '); }

/* ---- 상태 -> 계산용 spec ---- */
function spec(neck) {
  const m = S.m, W = 2 * m.hw * Math.max(...m.prof.map(p => p[1])), nk = neck || (S.neck === 'auto' ? '20/410' : S.neck), secs = {round: {type: 'round'}, fluted: {type: 'fluted', count: +S.count || 10, flute_depth_ratio: S.depth / 100, domed: S.domed}, oval: {type: 'oval', depth_ratio: S.dr / 100}, rounded_rect: {type: 'rounded_rect', depth_ratio: S.dr / 100, corner_ratio: S.cr / 100}};
  let maxC = +S.maxC || 0; if (S.low && !maxC) maxC = Math.round((Geom.neckFinish(nk).H + 11.7) * 2) / 2;
  return {product_name: S.name || '용기', doc_no: S.doc || 'DWG', date: today(), fill_ml: clamp(+S.fill || 50, 1, 5000), headspace_pct: +S.head, size: {width_mm: +S.w || 0, height_mm: +S.h || 0}, limits: {max_total_height_mm: +S.maxH || 0},
    body: {height_ratio: (m.bottom - m.top) / W, profile: m.prof, bottom_radius_ratio: S.rb / 100, shoulder_radius_ratio: S.rs / 100, section: secs[S.sec], wall_mm: +S.wall || 1, material: S.mat, color: S.color, finish: S.fin, process: S.proc || (/^PET$/i.test(S.mat) ? 'PET 스트레치 블로우' : '압출 블로우')},
    neck: {finish: nk}, closure: {type: S.ct, max_height_mm: maxC, stack_ratio: m.stack.map((s, i) => [nameFor(i), s[0] / W, s[1] / W]), desc: S.desc ? (/\d\/\d/.test(S.desc) ? S.desc : nk + ', ' + S.desc) : '', tooling: S.tool ? '신규 금형' : '구매품'},
    overcap: {enabled: S.oc, od_ratio: m.cap[0] / W, height_ratio: m.cap[1] / W}, loop: {enabled: S.loop, hole_mm: +S.hole || 3.2, keyring: S.kr}, must: linesOf(S.must), notes: linesOf(S.notes), quantity: S.qty, empty: !!S.empty};
}
const AUTO = {mist: ['18/410', '20/410', '24/410'], lotion: ['24/410', '28/410', '33/400'], cap: ['18/410', '20/410', '24/410', '28/410', '33/400', '38/400'], dropper: ['18/400', '20/400'], trigger: ['28/400', '28/410']};
function build() {
  let nk = S.neck; if (nk === 'auto') { const c = AUTO[S.ct], g = new Geom.Model(spec(c[0])), d = S.m.stack[0][0] / (2 * S.m.hw * Math.max(...S.m.prof.map(p => p[1]))) * g.W; nk = c.reduce((a, b) => Math.abs(Geom.neckFinish(b).T + 3.3 - d) < Math.abs(Geom.neckFinish(a).T + 3.3 - d) ? b : a); }
  const sp = spec(nk); model = new Geom.Model(sp); model.neckUsed = nk; probs = [];
  if (fontsOk) { pages = Sheets.make(model, sp, S.demo ? null : photo); probs = [...new Set(pages.flatMap(p => p.prob))]; }
}
function calc() { clearTimeout(timer); timer = setTimeout(() => { try { build(); } catch (e) { console.error(e); model = null; } results(); if (tab) drawSheet(); }, 120); }
function results() {
  const N = $('nums'), W = $('warn'); N.textContent = W.textContent = ''; const li = (t, bad) => { const e = document.createElement('li'); e.textContent = t; if (bad) e.className = 'bad'; W.append(e); }; if (!model) { li('이 값으로는 계산이 안 돼요. 방금 바꾼 값을 되돌려 주세요.', 1); return; }
  const m = model, f = x => String(+x.toFixed(1)); [['본체', m.b.dr < .999 ? `${f(m.W)} × ${f(m.D)} × ${f(m.H)}mm` : `Ø${f(m.W)} × ${f(m.H)}mm`], ['전체 높이', f(m.top) + 'mm'], ['입구까지', m.vol.toFixed(0) + 'ml'], [Sheets.NM[m.ct], f(m.ch) + 'mm'], ['넥', m.neckUsed + (S.neck === 'auto' ? ' (자동)' : '')], ...(m.oc ? [['캡', `Ø${f(m.cod)} × ${f(m.chh)}mm`]] : [])].forEach(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); N.append(d); });
  if (S.demo) li('지금은 예시예요. 사진을 올리면 그 용기로 바뀌어요.'); m.warn.forEach(w => li(w.t, w.bad)); probs.forEach(p => li(p, 1));
}

/* ---- 사진 위 맞추기 ---- */
const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };
let handles = [];
function overlay() {
  const o = $('ov'), m = S.m; if (!photo) return; const u = photo.w / (parseFloat(o.style.width) || 600); o.textContent = ''; o.setAttribute('viewBox', `0 0 ${photo.w} ${photo.h}`); el('image', {href: photo.url, width: photo.w, height: photo.h}, o);
  const W = 2 * m.hw * Math.max(...m.prof.map(p => p[1])), H = m.bottom - m.top, sp = spec('18/410'); let P = '';
  try { const b = new Geom.Body(sp, W, H, 0, 0, Geom.neckFinish('18/410')), R = b.zs(40).map(z => [b.ext(clamp(z, H * .001, H * .999))[0], m.bottom - z]); P = 'M' + R.map(p => `${m.cx + p[0]} ${p[1]}`).join('L') + 'L' + R.reverse().map(p => `${m.cx - p[0]} ${p[1]}`).join('L') + 'Z'; } catch (e) { }
  const sty = c => ({fill: c + '14', stroke: c, 'stroke-width': 2.2 * u}); el('path', {d: P, ...sty('#e4003c'), style: 'cursor:move', 'data-h': 'move'}, o); let y = m.top; m.stack.forEach(s => { el('rect', {x: m.cx - s[0] / 2, y: y - s[1], width: s[0], height: s[1], ...sty('#1257ff'), 'pointer-events': 'none'}, o); y -= s[1]; }); if (S.oc) el('rect', {x: m.cx - m.cap[0] / 2, y: m.top - m.cap[1], width: m.cap[0], height: m.cap[1], rx: 14 * u, ...sty('#0a8f45'), fill: 'none', 'stroke-dasharray': `${7 * u} ${5 * u}`, 'pointer-events': 'none'}, o);
  handles = []; let ly = 1e9; const H1 = (k, x, y, c, t, side) => { let ty = y; if (k[0] === 's') { if (ty > ly - 16 * u) ty = ly - 16 * u; ly = ty; } handles.push(k); if (t) { const e = el('text', {x: x + (side || 1) * 14 * u, y: ty + 4.5 * u, 'font-size': 13 * u, 'stroke-width': 4 * u, fill: c, 'text-anchor': side < 0 ? 'end' : 'start', 'pointer-events': 'none'}, o); e.textContent = t; } el('circle', {cx: x, cy: y, r: 7 * u, class: 'hd', stroke: c, style: `stroke-width:${3 * u}`}, o); el('circle', {cx: x, cy: y, r: 18 * u, class: 'hit', 'data-h': k, tabindex: 0, role: 'slider', 'aria-label': t || k}, o); };
  m.prof.forEach((p, i) => H1('p' + i, m.cx + m.hw * p[1], m.bottom - p[0] * H - (i ? 0 : Math.min(H * .1, 26 * u)) + (i === m.prof.length - 1 ? Math.min(H * .1, 26 * u) : 0), '#e4003c', i === 0 ? '아래 폭' : i === m.prof.length - 1 ? '위 폭' : '')); H1('bottom', m.cx, m.bottom, '#e4003c', '바닥'); H1('top', m.cx - W * .3, m.top, '#e4003c', '어깨', -1); y = m.top; m.stack.forEach((s, i) => { y -= s[1]; H1('s' + i, m.cx + s[0] / 2, y, '#1257ff', nameFor(i)); }); if (S.oc) H1('cap', m.cx - m.cap[0] / 2, m.top - m.cap[1], '#0a8f45', '캡', -1);
}
function moveH(k, x, y, d) {
  const m = S.m, H = m.bottom - m.top, mn = 6; if (k === 'move') { m.cx += d[0]; m.top += d[1]; m.bottom += d[1]; } else if (k === 'bottom') m.bottom = Math.max(y, m.top + 30); else if (k === 'top') { const v = Math.min(y, m.bottom - 30); m.top = v; }
  else if (k[0] === 'p') { const i = +k.slice(1), p = m.prof[i]; p[1] = clamp(Math.abs(x - m.cx) / m.hw, .1, 4); if (i && i < m.prof.length - 1) p[0] = clamp((m.bottom - y) / H, m.prof[i - 1][0] + .04, m.prof[i + 1][0] - .04); } else if (k[0] === 's') { const i = +k.slice(1); let b = m.top; for (let j = 0; j < i; j++) b -= m.stack[j][1]; m.stack[i] = [Math.max(mn, 2 * Math.abs(x - m.cx)), Math.max(mn, b - y)]; } else if (k === 'cap') m.cap = [Math.max(mn, 2 * Math.abs(x - m.cx)), Math.max(mn, m.top - y)];
}
let drag = null; const pt = e => { const r = $('ov').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * photo.w, (e.clientY - r.top) / r.height * photo.h]; };
$('ov').addEventListener('pointerdown', e => { const k = e.target.dataset && e.target.dataset.h; if (!k) return; e.preventDefault(); push(); drag = {k, p: pt(e)}; $('ov').setPointerCapture(e.pointerId); });
$('ov').addEventListener('pointermove', e => { if (!drag) return; const p = pt(e); moveH(drag.k, p[0], p[1], [p[0] - drag.p[0], p[1] - drag.p[1]]); drag.p = p; overlay(); calc(); });
for (const n of ['pointerup', 'pointercancel']) $('ov').addEventListener(n, () => { if (drag) { drag = null; keep(); } });
$('ov').addEventListener('keydown', e => { const k = e.target.dataset && e.target.dataset.h, d = {ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2]}[e.key]; if (!k || !d) return; e.preventDefault(); push(); moveH(k, +e.target.getAttribute('cx') + d[0], +e.target.getAttribute('cy') + d[1], d); overlay(); const n = $('ov').querySelector(`[data-h="${k}"]`); if (n) n.focus(); calc(); keep(); });
$('bAdd').onclick = () => { const p = S.m.prof; if (p.length >= 8) return toast('점은 8개까지 넣을 수 있어요'); push(); let b = 0, g = 0; for (let i = 1; i < p.length; i++) if (p[i][0] - p[i - 1][0] > g) { g = p[i][0] - p[i - 1][0]; b = i; } p.splice(b, 0, [(p[b][0] + p[b - 1][0]) / 2, (p[b][1] + p[b - 1][1]) / 2]); change(); };
$('bDel').onclick = () => { const p = S.m.prof; if (p.length < 3) return toast('위와 아래 점은 꼭 필요해요'); push(); let b = 1, g = 9; for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], c = p[i + 1], d = Math.abs(p[i][1] - (a[1] + (c[1] - a[1]) * (p[i][0] - a[0]) / (c[0] - a[0]))); if (d < g) { g = d; b = i; } } p.splice(b, 1); change(); };

/* ---- 화면 ---- */
function layout() {
  const w = $('wrap'), bw = w.clientWidth - 30, bh = w.clientHeight - 30, sheet = tab > 0; $('ov').style.display = sheet ? 'none' : ''; $('sheet').hidden = !sheet; $('addP').hidden = sheet; $('tip').hidden = sheet;
  if (sheet) drawSheet(); else if (photo) { const s = Math.min(bw / photo.w, bh / photo.h) * zoom; $('ov').style.width = Math.max(50, photo.w * s) + 'px'; $('ov').style.height = Math.max(50, photo.h * s) + 'px'; overlay(); }
}
function drawSheet() { const c = $('sheet'), w = $('wrap'); if (!pages) return; const s = Math.min((w.clientWidth - 30) / 420, (w.clientHeight - 30) / 297) * zoom, q = Math.min(window.devicePixelRatio || 1, 7000 / (420 * s)) * (zoom < 1.5 ? 1.5 : 1); c.width = Math.round(420 * s * q); c.height = Math.round(297 * s * q); c.style.width = 420 * s + 'px'; c.style.height = 297 * s + 'px'; Sheets.paint(c.getContext('2d'), pages[tab - 1], s * q); }
$('tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tab = +b.dataset.t; zoom = 1; tabsUi(); layout(); }; const tabsUi = () => document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', +b.dataset.t === tab));
$('zI').onclick = () => { zoom = Math.min(8, zoom * 1.4); layout(); }; $('zO').onclick = () => { zoom = Math.max(.5, zoom / 1.4); layout(); }; $('zF').onclick = () => { zoom = 1; layout(); };
const ro = new ResizeObserver(() => layout()); ro.observe($('wrap'));

/* ---- 입력 칸 ---- */
const F = ['name', 'doc', 'fill', 'head', 'w', 'h', 'maxH', 'maxC', 'low', 'empty', 'must', 'count', 'depth', 'domed', 'dr', 'cr', 'rb', 'rs', 'loop', 'hole', 'kr', 'ct', 'neck', 'desc', 'oc', 'tool', 'mat', 'color', 'qty', 'proc', 'wall', 'fin', 'notes'];
$('neck').innerHTML = '<option value="auto">자동</option>' + Geom.neckList().map(n => `<option>${n}</option>`).join('');
function form() {
  F.forEach(k => { const e = $(k); if (e === document.activeElement && e.type !== 'checkbox') return; if (e.type === 'checkbox') e.checked = !!S[k]; else e.value = S[k] == null ? '' : S[k]; }); document.querySelectorAll('#sec button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.sec));
  $('oFl').hidden = S.sec !== 'fluted'; $('oDr').hidden = S.sec !== 'oval' && S.sec !== 'rounded_rect'; $('oCr').hidden = S.sec !== 'rounded_rect'; $('oRs').hidden = S.sec === 'fluted' && S.domed; $('oLp').hidden = !S.loop; $('headO').textContent = S.head + '%'; $('depthO').textContent = S.depth + '%'; $('drO').textContent = S.dr + '%'; $('crO').textContent = S.cr + '%'; $('bUndo').disabled = !hist.length; if (S.w || S.h || S.maxH || S.maxC) $('dSize').open = true;
}
const change = () => { form(); if (!tab) overlay(); calc(); keep(); };
let editing = null; F.forEach(k => { const e = $(k); e.addEventListener('focus', () => editing = null); e.addEventListener('input', () => { if (editing !== k) { push(); editing = k; } S[k] = e.type === 'checkbox' ? e.checked : e.type === 'range' || k === 'count' ? +e.value : e.value; if (k === 'must') applyMust(true); if ((k === 'must' || k === 'fill') && +S.fill > 0) S.name = S.name.replace(/^[\d.]+\s*ml/i, S.fill + 'ml'); if (k === 'ct') setType(S.ct); if (e.type === 'checkbox') editing = null; change(); }); });
$('sec').onclick = e => { const b = e.target.closest('button'); if (b) { push(); S.sec = b.dataset.v; change(); } };
function setType(t) { const n = NAMES[t].length, s = S.m.stack, W = 2 * S.m.hw; if (s.length !== n) S.m.stack = Geom.STACK[t].map(x => [x[1] * W, x[2] * W]); if (t === 'cap') S.oc = false; }

/* ---- 저장 / 되돌리기 ---- */
const snap = () => JSON.stringify(S); function push() { const s = snap(); if (hist[hist.length - 1] !== s) hist.push(s); if (hist.length > 60) hist.shift(); $('bUndo').disabled = false; }
$('bUndo').onclick = () => { const s = hist.pop(); if (!s) return; const d = S.demo; S = JSON.parse(s); S.demo = d; if (document.activeElement) document.activeElement.blur(); applyMust(false); change(); };
function keep() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({S, photo: S.demo || !photo ? null : photo.url})); } catch (e) { try { localStorage.setItem(KEY, JSON.stringify({S, photo: null})); } catch (e2) { } } }, 500); }
const safe = t => t.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '_') || '용기';
async function out(name, blob) {
  if (dl) { try { await dl.save({filename: name, data: blob}); toast('저장했어요'); } catch (e) { const c = e && e.code; toast(c === 'declined' ? '저장을 취소했어요' : c === 'rate_limited' ? '잠시 뒤에 다시 눌러 주세요' : c === 'host_unavailable' ? '이 앱에서는 저장이 안 돼요. 컴퓨터 브라우저에서 열어 주세요' : '저장하지 못했어요. 다시 눌러 주세요'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); toast('내려받기 폴더에 저장했어요');
}
const ready = () => { clearTimeout(timer); try { build(); } catch (e) { model = null; } results(); if (!model || !pages) { toast(fontsOk ? '계산이 안 되는 값이 있어요. 아래 안내를 확인해 주세요' : '글꼴을 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요'); return false; } return true; };
const pdfOut = async tiled => { if (!ready()) return; const n = safe(S.name) + '_도면' + (tiled ? '.ai' : '.pdf'); await out(n, await Sheets.pdf(pages, S.demo ? null : photo, tiled, S.name + ' 도면')); if (model.warn.some(w => w.bad)) toast('저장했어요. 빨간 안내를 해결한 뒤 보내는 게 좋아요'); };
$('bPdf').onclick = () => pdfOut(false); $('bAi').onclick = () => pdfOut(true);
$('bPng').onclick = async () => { if (!ready()) return; const n = tab || 1, c = document.createElement('canvas'), s = 8; c.width = 420 * s; c.height = 297 * s; Sheets.paint(c.getContext('2d'), pages[n - 1], s); out(`${safe(S.name)}_도면${n}.png`, await new Promise(r => c.toBlob(r, 'image/png'))); };
$('bSave').onclick = () => out(safe(S.name) + '_작업.json', new Blob([JSON.stringify({kind: 'bottle-drawing', S, photo: S.demo || !photo ? null : photo.url})], {type: 'application/json'}));
$('bOpen').onclick = () => $('fOpen').click(); $('fOpen').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const o = JSON.parse(await f.text()); if (o.kind !== 'bottle-drawing') throw 0; await load(o); toast('작업을 불러왔어요'); } catch (x) { toast('이 작업기에서 저장한 파일이 아니에요'); } };
$('bNew').onclick = () => $('dlg').showModal(); $('dNo').onclick = () => $('dlg').close(); $('dYes').onclick = async () => { $('dlg').close(); if (ctl) ctl.abort(); hist = []; S = clone(DEF); await demo(); applyMust(false); tab = 0; tabsUi(); layout(); change(); };
async function load(o) { const s = Object.assign(clone(DEF), o.S || {}); if (!s.m || !Array.isArray(s.m.prof) || !Array.isArray(s.m.stack) || !NAMES[s.ct]) throw 0; S = s; if (o.photo && /^data:image\//.test(o.photo)) { S.demo = false; await setPhoto(o.photo); } else { const d = S.demo; await demo(); S.demo = d === undefined ? true : d; if (!d) S.demo = true; } applyMust(false); layout(); change(); }

/* ---- 사진 ---- */
const img = src => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });
async function setPhoto(src) { const i = await img(src), k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); const url = c.toDataURL('image/jpeg', .88); photo = {w: c.width, h: c.height, url, el: await img(url), jpg: Uint8Array.from(atob(url.split(',')[1]), q => q.charCodeAt(0))}; }
async function demo() {   // 예시 그림: 저작권이나 실제 제품과 무관한 기본 용기
  const c = document.createElement('canvas'), m = DEF.m; c.width = 900; c.height = 1000; const x = c.getContext('2d'); let g = x.createLinearGradient(0, 0, 0, 1000); g.addColorStop(0, '#cfe0ea'); g.addColorStop(1, '#a9c4d3'); x.fillStyle = g; x.fillRect(0, 0, 900, 1000); x.fillStyle = '#7fa0b355'; x.beginPath(); x.ellipse(470, 900, 235, 24, 0, 0, 7); x.fill();
  const cyl = (x0, x1, y0, y1, r) => { const g = x.createLinearGradient(x0, 0, x1, 0); [['#d9dfe4', 0], ['#ffffff', .3], ['#f3f5f7', .6], ['#c3ccd3', 1]].forEach(s => g.addColorStop(s[1], s[0])); x.fillStyle = g; x.beginPath(); x.roundRect(x0, y0, x1 - x0, y1 - y0, r); x.fill(); };
  let y = m.top; m.stack.forEach(s => { cyl(m.cx - s[0] / 2, m.cx + s[0] / 2, y - s[1], y + 6, 8); y -= s[1]; }); const n = 5; for (const i of [0, 4, 1, 3, 2]) { const a = (i - 2) / 2 * .98, c0 = Math.sin(a * 1.35), w0 = 62 * (1 - .28 * Math.abs(a)), bx = m.cx + c0 * 140, tx = m.cx + c0 * 122, g = x.createLinearGradient(bx - w0, 0, bx + w0, 0); g.addColorStop(0, '#d3dbe1'); g.addColorStop(.35, '#ffffff'); g.addColorStop(1, '#c9d2d9'); x.fillStyle = g; x.beginPath(); x.moveTo(bx - w0, m.bottom - 34); x.quadraticCurveTo(bx - w0, m.bottom, bx - w0 + 34, m.bottom); x.lineTo(bx + w0 - 34, m.bottom); x.quadraticCurveTo(bx + w0, m.bottom, bx + w0, m.bottom - 34); x.lineTo(tx + w0 * .87, m.top + 55); x.arc(tx, m.top + 55, w0 * .87, 0, Math.PI, true); x.closePath(); x.fill(); }
  await setPhoto(c.toDataURL('image/png')); S.demo = true;
}
$('drop').onclick = () => $('fPhoto').click(); $('fPhoto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) take(f); };
for (const t of [$('drop'), $('wrap')]) { t.addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('on'); }); t.addEventListener('dragleave', () => $('drop').classList.remove('on')); t.addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('on'); const f = e.dataTransfer.files[0]; if (f) take(f); }); }
addEventListener('paste', e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); take(f); } });
const msg = t => { $('scanMsg').textContent = t; };
async function take(f) {
  const u = URL.createObjectURL(f); try { await setPhoto(u); } catch (e) { return toast('이 사진은 열 수 없어요. JPG나 PNG로 바꿔 주세요'); } finally { URL.revokeObjectURL(u); } if (ctl) ctl.abort();
  const was = S.demo; hist = []; if (was) Object.assign(S, {demo: false, name: '', must: S.must === DEF.must ? '' : S.must, low: false, empty: false, loop: false, oc: false, sec: 'round', color: '', mat: ''}); S.demo = false; tab = 0; zoom = 1; tabsUi();
  const r = Detect.run(photo.el, photo.w, photo.h); if (r && r.conf) { use(r); msg('사진에서 윤곽을 찾았어요. 점을 끌어 맞춰 주세요.'); } else { const h = photo.h * .45, w = Math.min(photo.w * .3, h * .7); S.m = {cx: photo.w / 2, bottom: photo.h * .88, top: photo.h * .88 - h, hw: w / 2, prof: [[0, 1], [1, .95]], stack: Geom.STACK[S.ct].map(x => [x[1] * w, x[2] * w]), cap: [w * .7, w * .7]}; msg('윤곽을 자동으로 찾지 못했어요. 점을 끌어 용기에 맞춰 주세요.'); }
  if (!S.name) S.name = `${S.fill}ml 용기`; applyMust(true); layout(); change(); if (sample) scan();
}
function use(r) { const n = NAMES[S.ct].length, W = 2 * r.hw; let st = r.stack.slice(0, 3); if (st.length === 1) S.ct = 'cap'; else if (st.length === 2 && S.ct === 'cap') S.ct = 'mist'; else if (st.length === 3 && n < 3) S.ct = 'mist'; if (st.length === 2 && S.ct === 'mist') st = [st[0], [st[1][0] * 1.08, st[1][1] * .2], [st[1][0], st[1][1] * .8]]; if (!st.length) st = Geom.STACK[S.ct].map(x => [x[1] * W, x[2] * W]); const d = Math.max(...st.map(s => s[0])), h = st.reduce((a, s) => a + s[1], 0); S.m = {cx: r.cx, bottom: r.bottom, top: r.top, hw: r.hw, prof: r.prof, stack: st, cap: [d * 1.4, h * 1.12]}; }

/* ---- Claude로 사진 읽기 (claude.ai 안에서만) ---- */
function gridShot(x0, y0, x1, y1, grid) {
  const w = x1 - x0, h = y1 - y0, k = 1400 / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.drawImage(photo.el, x0, y0, w, h, 0, 0, c.width, c.height);
  if (grid) { const st = [10, 20, 25, 50, 100, 200].find(s => Math.max(w, h) / s <= 24) || 400; x.font = 'bold 17px sans-serif'; x.lineWidth = 1; for (let v = Math.ceil(x0 / st) * st; v < x1; v += st) { const p = (v - x0) * k; x.strokeStyle = '#ff0000aa'; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, c.height); x.stroke(); x.fillStyle = '#fff'; x.fillRect(p + 1, 0, 42, 20); x.fillStyle = '#c00'; x.fillText(v, p + 3, 16); } for (let v = Math.ceil(y0 / st) * st; v < y1; v += st) { const p = (v - y0) * k; x.strokeStyle = '#0050ffaa'; x.beginPath(); x.moveTo(0, p); x.lineTo(c.width, p); x.stroke(); x.fillStyle = '#fff'; x.fillRect(0, p + 1, 44, 20); x.fillStyle = '#03c'; x.fillText(v, 3, p + 17); } }
  return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
}
const num = (v, a, b, d) => { v = Number(v); return isFinite(v) ? clamp(v, a, b) : d; };
async function scan() {
  if (!sample || !photo || S.demo) return; if (ctl) ctl.abort(); const my = ctl = new AbortController(), W = photo.w, H = photo.h, before = JSON.stringify(S.m); $('bScan').textContent = '멈추기'; $('bScan').dataset.busy = 1;
  try {
    msg('Claude가 용기를 찾는 중이에요…');
    const a = await sample.json(`This is a product photo of a container (bottle). A pixel grid is drawn on it: red vertical lines are labelled with x, blue horizontal lines with y. Image coordinates go from 0,0 (top left) to ${W},${H}.
Pick the one container that is most upright, seen most from the front, largest and complete. If the same product appears with and without its outer cap, pick the one WITHOUT the cap so the sprayer/pump is visible.
Reply with only JSON: {"supported":bool,"why":"short Korean reason if not supported","box":[x0,y0,x1,y1],"section":"round|fluted|oval|rounded_rect","count":int,"flute_depth_pct":number,"domed":bool,"thickness_pct":number,"corner_pct":number,"closure":"mist|lotion|cap|dropper|trigger","outer_cap":bool,"loop":bool,"color":"Korean","name":"short Korean product name without volume"}
box: tight box around that container including its closure, excluding key rings. section: fluted = repeated vertical rounded lobes all round. count = total lobes around the full circumference (use a top view if visible; about twice the lobes visible from the front). flute_depth_pct = groove depth / max width * 100 (usually 2-7). domed = each lobe ends in its own rounded top. thickness_pct = front-to-back thickness / width * 100. corner_pct = corner radius / width * 100. outer_cap = a separate cap that covers the sprayer/pump exists in the photo. loop = the body has a moulded ring for a key chain. supported=false only for tubes, pouches, compacts, handled jugs, figures or clearly asymmetric shapes.`, {images: [await gridShot(0, 0, W, H, true)], signal: my.signal});
    if (my.signal.aborted) return; const bx = (a.box || []).map(Number); if (bx.length !== 4 || bx.some(v => !isFinite(v)) || bx[2] - bx[0] < 15 || bx[3] - bx[1] < 15) throw {code: 'invalid_json'};
    msg('Claude가 비율을 재는 중이에요…'); const px = (bx[2] - bx[0]) * .22, py = (bx[3] - bx[1]) * .1, c = [Math.max(0, bx[0] - px), Math.max(0, bx[1] - py), Math.min(W, bx[2] + px), Math.min(H, bx[3] + py)].map(Math.round), ct = NAMES[a.closure] ? a.closure : 'mist', parts = {mist: 'collar (threaded skirt), sleeve (thin step between collar and button), button (actuator)', lotion: 'collar, neck/stem, pump head (without the spout)', cap: 'the cap', dropper: 'collar, rubber bulb', trigger: 'collar, sprayer body'}[ct];
    const b = await sample.json(`Two crops of the same photo: first plain, second with a pixel grid (red x labels on vertical lines, blue y labels on horizontal lines). Labels are coordinates in the original photo. Measure the bottle as precisely as you can by interpolating between grid lines. Give every value in those coordinates.
Reply with only JSON: {"left":x,"right":x,"bottom":y,"shoulder":y,"widths":[[t,w],...],"parts":[[w,h],...],"cap":[w,h]|null}
left/right: outermost edges of the body at its widest. bottom: y where the straight side walls end at the base (if perspective makes the front of the base bulge downward, use the side edge plus its corner, not the lowest front point). shoulder: y of the top of the body, just below the neck or closure. widths: body width w at height fraction t (0=bottom, 1=shoulder); 2 points if the sides are straight, up to 6 for curved sides; ignore corner rounding. parts: from bottom to top, width and height of: ${parts}. Exactly ${NAMES[ct].length} entries. cap: width and height of the separate outer cap if one is visible in the crop, else null.`, {images: [await gridShot(...c, false), await gridShot(...c, true)], signal: my.signal});
    if (my.signal.aborted) return; const l = +b.left, r = +b.right, bo = +b.bottom, sh = +b.shoulder; if (![l, r, bo, sh].every(isFinite) || r - l < 10 || bo - sh < 10) throw {code: 'invalid_json'}; if (JSON.stringify(S.m) !== before && !confirmMoved()) return;
    push(); let pr = (b.widths || []).map(p => [num(p[0], 0, 1, 0), num(p[1], 5, W, r - l)]).sort((p, q) => p[0] - q[0]).filter((p, i, A) => !i || p[0] - A[i - 1][0] > .03); if (pr.length < 2) pr = [[0, r - l], [1, r - l]]; pr[0][0] = 0; pr[pr.length - 1][0] = 1; const hw = pr[0][1] / 2;
    Object.assign(S, {ct, sec: ['round', 'fluted', 'oval', 'rounded_rect'].includes(a.section) ? a.section : 'round', count: Math.round(num(a.count, 5, 40, 10)), depth: num(a.flute_depth_pct, 1, 12, 5), domed: !!a.domed, dr: Math.round(num(a.thickness_pct, 25, 100, 60)), cr: Math.round(num(a.corner_pct, 2, 48, 12)), oc: ct !== 'cap' && !!a.outer_cap, loop: !!a.loop, color: S.color || String(a.color || '').slice(0, 24)}); if (a.name && /^[\d.]+ml 용기$/.test(S.name)) S.name = `${S.fill}ml ${String(a.name).slice(0, 26)}`;
    const st = (b.parts || []).slice(0, 3).map(p => [num(p[0], 6, W, 40), num(p[1], 4, H, 20)]), d = 2 * hw; S.m = {cx: (l + r) / 2, bottom: bo, top: sh, hw, prof: pr.map(p => [p[0], p[1] / 2 / hw]), stack: st.length === NAMES[ct].length ? st : Geom.STACK[ct].map(x => [x[1] * d, x[2] * d]), cap: [d * .68, d * .62]}; if (Array.isArray(b.cap)) S.m.cap = [num(b.cap[0], 6, W, d * .68), num(b.cap[1], 6, H, d * .62)]; else S.m.cap[1] = S.m.stack.reduce((q, x) => q + x[1], 0) * 1.05;
    if (document.activeElement) document.activeElement.blur(); change(); msg(a.supported === false ? '이 모양은 정확히 그릴 수 없어요. ' + String(a.why || '').slice(0, 80) : '다 읽었어요. 선이 사진과 어긋난 곳만 끌어서 맞춰 주세요.');
  } catch (e) { if (my.signal.aborted || (e && e.code === 'cancelled')) msg('멈췄어요. 점을 직접 끌어 맞춰도 돼요.'); else { const c = e && e.code; if (['not_granted', 'sampling_disabled', 'images_unavailable', 'not_declared', 'capability_disabled'].includes(c)) { sample = null; $('bScan').hidden = true; msg('Claude 없이 쓰고 있어요. 점을 끌어 용기에 맞춰 주세요.'); } else msg(c === 'rate_limited' ? '지금은 Claude를 쓸 수 없어요. 점을 직접 끌어 맞추거나 나중에 다시 눌러 주세요.' : 'Claude가 읽지 못했어요. 점을 직접 끌어 맞추거나 다시 눌러 주세요.'); if (!c) console.error(e); } }
  finally { if (ctl === my) { ctl = null; $('bScan').textContent = 'Claude로 사진 다시 읽기'; delete $('bScan').dataset.busy; } }
}
const confirmMoved = () => { msg('직접 맞춘 위치를 그대로 두었어요. Claude 결과를 쓰려면 다시 읽기를 눌러 주세요.'); return false; };
$('bScan').onclick = () => { if ($('bScan').dataset.busy) { if (ctl) ctl.abort(); } else scan(); };

if (HOST) { $('bBack').hidden = false; $('bBack').onclick = () => HOST.close(); }

/* ---- 시작 ---- */
async function fonts() {
  const get = async (k, f) => { if (window.FONT_B64) return Uint8Array.from(atob(window.FONT_B64[k]), c => c.charCodeAt(0)).buffer; const r = await fetch(f); if (!r.ok) throw Error(f); return r.arrayBuffer(); };
  const [R, B] = await Promise.all([get('R', 'fonts/Pretendard-Regular.woff'), get('B', 'fonts/Pretendard-Bold.woff')]); Sheets.setFonts({R: opentype.parse(R), B: opentype.parse(B)}); fontsOk = true; for (const [w, d] of [['400', R], ['700', B]]) try { const f = new FontFace('Pretendard', d.slice(0), {weight: w}); await f.load(); document.fonts.add(f); } catch (e) { }
}
$('tip').firstChild.textContent = '점을 끌어 용기 윤곽에 맞추면 그 비율로 도면 치수가 정해져요. 빨강은 본체, 파랑은 마개, 초록은 캡이에요.';
(async () => {
  let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) { } try { if (o && o.S && o.photo) await load(o); else await demo(); } catch (e) { S = clone(DEF); await demo(); }
  tabsUi(); applyMust(false); layout(); change(); fonts().then(calc).catch(e => { console.error(e); toast('글꼴을 불러오지 못했어요. 새로고침해 주세요'); });
  if (CLA && CLA.use) { CLA.use('downloads').then(d => { dl = d; }).catch(() => { }); CLA.use('sample').then(async s => { if (!s) return; const l = await s.limits().catch(() => null); if (l && l.images) { sample = s; $('bScan').hidden = false; } }).catch(() => { }); }
})();
}
