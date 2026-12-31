{
const $ = i => document.getElementById(i);
const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { spot: true, file: null, g: null, a: null, els: [], sel: null, copy: { nameKo: '', nameEn: '', qty: '', back: '', recycle: true, material: '종이', materialSub: '', barcode: '', notes: [] }, slides: [], showCut: true, undo: [], redo: [], vb: null };
let BRAND = window.BRAND_DATA, ready = false;
// 브랜드: 아케이바이(brand.json) · 심플리프(simpleef.json) · 살룸(준비 중). 분리배출·식품용 도안은 함께 씀
const BRANDS = {};
function setupBrands(akeiby, simpleef) {
  BRANDS.akeiby = akeiby;
  if (simpleef) BRANDS.simpleef = Object.assign({ recMarks: akeiby.recMarks, food: akeiby.food, icons: {} }, simpleef);
}
const BRAND_INFO = {
  akeiby: 'AKEIBY_아케이라인_단상자_시안1 기준 · PANTONE 2736 C',
  simpleef: '261218_심플리프_슬라이딩_계란보관함 기준 · PANTONE 348 C · 1655 C',
};
function useBrand(id) {
  if (!BRANDS[id]) id = 'akeiby';
  S.brand = id; BRAND = BRANDS[id];
  if ($('brandNow')) { const hb = document.querySelector(`#home button[data-b="${id}"] b`); $('brandNow').innerHTML = hb && hb.querySelector('svg') ? hb.innerHTML : esc(BRANDS[id].nameEn || id); }
  const theme = BRAND.colors[BRAND.primary] || {}; document.documentElement.style.setProperty('--navy', theme.hex || '#1F3A93'); document.documentElement.style.setProperty('--brand', theme.hex || '#1F3A93');
  if ($('brandSub')) $('brandSub').textContent = BRAND_INFO[id] || '';
  if ($('emptyBrand')) $('emptyBrand').textContent = BRANDS[id].nameKo || '';
  if ($('spotNote')) $('spotNote').innerHTML = id === 'akeiby' ? '<b>팬톤 표기</b> · 블루 = PANTONE 2736 C (C100 M85 Y0 K10)<br>칼선 밖에 팬톤 칩과 ‘2736C’ 표기가 항상 들어가요.'
    : '<b>팬톤 표기</b> · ' + spotKeys().map(k => (k === 'green' ? '초록' : k === 'orange' ? '주황' : k) + ' = ' + BRAND.colors[k].spot).join(', ') + ' · 검정 = K100<br>칼선 밖에 팬톤 칩과 별색 표기가 항상 들어가요.';
  buildSepOpts();
}
const IN_CLAUDE = !!(window.claude && window.claude.use);
const cuse = n => IN_CLAUDE ? window.claude.use(n) : Promise.resolve(null);
const SLIDES = 'Google Slides';
const toast = (m, ms) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms || 2600); };
const ask = m => new Promise(r => { $('dlgMsg').textContent = m; $('dlg').classList.add('on'); $('dlgYes').onclick = () => { $('dlg').classList.remove('on'); r(true); }; $('dlgNo').onclick = () => { $('dlg').classList.remove('on'); r(false); }; });
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* ---------- 처음 화면: 브랜드 고르기 ---------- */
// 버튼에 브랜드 로고(흰색). 로고가 없는 브랜드는 이름 글자 그대로
function homeLogos() {
  const svg = (w, h, paths) => `<svg viewBox="0 0 ${w} ${h}" overflow="visible" role="img" aria-hidden="true">${paths}</svg>`;
  for (const b of document.querySelectorAll('#home button[data-b]')) {
    const B = BRANDS[b.dataset.b] || null, t = b.querySelector('b'); if (!t) continue;
    let s = '';
    if (B && B.logo && B.logo.d) s = svg(B.logo.w, B.logo.h, `<path d="${B.logo.d}" fill="#fff" fill-rule="evenodd"/>`);
    else if (B && B.art && B.art.logo) { const L = B.art.logo; s = svg(L.w, L.base || L.h, L.p.map(p => `<path d="${p.d}" fill="#fff"${p.eo ? ' fill-rule="evenodd"' : ''}/>`).join('')); }
    // 로고 없는 브랜드: 이름을 같은 방식(글자 아래선 = 칸 아래선)으로 그림
    if (!s) { const nm = t.textContent.trim(); s = svg(nm.length * 22, 32, `<text x="${nm.length * 11}" y="32" text-anchor="middle" font-size="30.5" font-weight="800" fill="#fff" font-family="Pretendard, system-ui, sans-serif" letter-spacing="1">${esc(nm)}</text>`); }
    t.innerHTML = s; t.classList.add('lg'); t.setAttribute('aria-label', B ? B.nameEn : t.textContent);
  }
}
const showHome = () => { $('home').classList.add('on'); const b = document.querySelector(`#home button[data-b="${S.brand}"]`); if (b) b.focus(); };
$('goHome').onclick = showHome; $('brandNow').onclick = showHome;
document.querySelectorAll('#home button[data-b]').forEach(b => b.onclick = async () => {
  const id = b.dataset.b;
  if (!BRANDS[id]) return toast(id === 'saloom' ? '살룸은 디자인이 정해지면 추가할게요' : '준비 중인 브랜드예요', 3500);
  for (let i = 0; i < 100 && !ready; i++) await new Promise(r => setTimeout(r, 50));
  // 1) 지금 열린 작업이 같은 브랜드면 그대로
  if (S.brand === id && (S.g || !S.pid)) { useBrand(id); $('home').classList.remove('on'); return; }
  // 2) 그 브랜드로 가장 최근에 한 작업이 있으면 이어서
  let list = []; try { list = await pdo('readonly', s => s.getAll()); } catch (e) { }
  const last = list.filter(p => (p.data && p.data.brand || 'akeiby') === id).sort((x, y) => y.updated - x.updated)[0];
  if (last) {
    clearTimeout(pSaveT); S.pid = last.id; S.pname = last.custom ? last.name : ''; try { localStorage.setItem('akeiby-pid', last.id); } catch (e) { }
    S.undo = []; S.redo = []; await loadProject(last.data); save(); $('home').classList.remove('on');
    return toast(`‘${last.name}’ 작업을 이어서 열었어요`);
  }
  if (!S.g) { useBrand(id); render(); $('home').classList.remove('on'); return; }
  // 3) 처음이면 그 브랜드로 새 작업
  clearTimeout(pSaveT); try { localStorage.removeItem('akeiby-pid'); localStorage.removeItem('akeiby-pkg-v2'); sessionStorage.setItem('ak-start', id); } catch (e) { }
  location.reload();
});
/* ---------- boot ---------- */
(async () => {
  try {
    // 스크립트 전체가 먼저 준비된 뒤에 시작 (저장된 작업 되살리기가 아래 정의들을 쓰므로)
    await new Promise(r => setTimeout(r, 0));
    // pdf.js worker straight from the CDN (works inside claude.ai and as a local file; pdf.js falls back to an in-page worker by itself)
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    if (!BRAND) BRAND = await (await fetch('brand.json')).json();
    let SF = window.SIMPLEEF_DATA; if (!SF) try { SF = await (await fetch('simpleef.json')).json(); } catch (e) { }
    setupBrands(BRAND, SF); homeLogos(); useBrand('akeiby');
    const F = {};
    if (window.FONT_DATA) for (const [k, v] of Object.entries(window.FONT_DATA)) F[k] = opentype.parse(unb64(v).buffer);
    else await Promise.all([['pt-r', 'pt-reg.otf'], ['pt-m', 'pt-med.otf'], ['pt-b', 'pt-bol.otf'], ['pt-k', 'pt-bla.otf'], ['pt-s', 'pt-sem.otf']].map(async ([k, f]) => { F[k] = opentype.parse(await (await fetch(f)).arrayBuffer()); }));
    gsInit();
    Engine.setFonts(F); ready = true;
    let st = null; try { st = sessionStorage.getItem('ak-start'); sessionStorage.removeItem('ak-start'); } catch (e) { }
    if (st && BRANDS[st]) { useBrand(st); $('home').classList.remove('on'); copyToForm(); } else restore();
    document.documentElement.classList.remove('skiphome');
  } catch (e) { toast('준비 중 오류: ' + e.message, 8000); }
})();

/* ---------- step 1: dieline ---------- */
const drop = $('drop');
drop.onclick = () => $('fDie').click();
$('fDie').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadDie(f); };
for (const [el, fn] of [[drop, f => loadDie(f)], [$('dropPp'), f => loadDeck(f)]]) {
  el.ondragover = e => { e.preventDefault(); el.classList.add('on'); };
  el.ondragleave = () => el.classList.remove('on');
  el.ondrop = e => { e.preventDefault(); el.classList.remove('on'); const f = e.dataTransfer.files[0]; if (f) fn(f); };
}
async function loadDie(f) { await setDie(f.name, new Uint8Array(await f.arrayBuffer()), true); }
// 심플리프는 디자인이 두 가지: 기본(세로) · 긴 상자(가로 배치). 높이가 앞면 너비의 2.5배를 넘는 긴 상자는 긴 상자 디자인으로 시작
const twoDesigns = () => BRAND.template === 'simpleef';
function isLongBox(g, lying) { try { const a = lying ? Dieline.analyzeLying(g) : Dieline.analyze(g), W = lying ? a.H : a.W, H = lying ? a.W : a.H; return a.cols.length >= 4 && H / W >= 2.5; } catch (e) { return false; } }
const cy0 = c => c.y0 ?? S.a.top, cy1 = c => c.y1 ?? S.a.bot;   // 면의 위·아래 (가로 배치는 면마다 다름)
// act: 'turn' 칼선만 90° 돌리기 · 'h' 가로 배치로 · 'v' 세로 배치로
async function setDie(name, bytes, auto, act) {
  if (!ready) { toast('준비 중이에요. 잠시 뒤 다시 시도해 주세요.'); return; }
  try {
    S.file = { name, bytes };
    S.g = await Dieline.readDieline(pdfjsLib, bytes.slice());
    let hint = Dieline.dimsFromName(name), turned = false; const was = S.lay;
    // 눕혀 그린 칼선은 누운 그대로 가로 배치 (저장해 둔 작업을 열 때는 저장된 방향 그대로)
    const lying = auto && !act && Dieline.isLying(S.g);
    if (act) S.lay = act === 'h'; else if (auto) S.lay = twoDesigns() ? isLongBox(S.g, lying) : lying;
    const spin = act === 'h' ? (was ? 0 : 270) : act === 'v' ? (was ? 90 : 0) : act === 'turn' || (lying && !S.lay) ? 90 : auto && S.lay && !lying ? 270 : 0;
    if (spin) {
      bytes = await Dieline.rotatePdf(PDFLib, bytes.slice(), spin); S.file = { name, bytes };
      S.g = await Dieline.readDieline(pdfjsLib, bytes.slice()); turned = true;
      if (!S.lay) hint = Dieline.matchHint(hint, Dieline.analyze(S.g));
    }
    S.a = S.lay ? Dieline.analyzeLying(S.g, hint) : Dieline.analyze(S.g, hint); S.a.safeOv = S.safeOv || null;
    if (!S.a.cols.length) throw new Error('면을 찾지 못했어요');
    dieInfo();
    $('empty').style.display = 'none'; $('tools').hidden = false; $('zoomui').hidden = false;
    ['bAuto', 'bSync', 'bPdf', 'bAi', 'bPng', 'bSave'].forEach(i => $(i).disabled = false);
    fit();
    if (auto) { autoLayout(); toast(S.a.warn && S.a.warn.scaled ? `칼선이 실제 크기의 ${Math.round(100 / S.a.warn.scaled)}%로 줄어 있어요. 100% 크기로 다시 저장해 넣어 주세요` : twoDesigns() && act !== 'turn' ? (S.lay ? '긴 상자 디자인으로 앉혔어요 (‘기본’으로 바꿀 수 있어요)' : '기본 디자인으로 앉혔어요 (‘긴 상자’로 바꿀 수 있어요)') : S.lay ? (act ? '가로 배치로 바꿨어요' : '가로로 누운 칼선이라 가로 배치로 앉혔어요 (세로 배치로 바꿀 수 있어요)') : turned ? (act === 'v' ? '세로 배치로 바꿨어요' : act ? '칼선을 90° 돌려서 다시 배치했어요' : '가로로 누운 칼선이라 90° 세워서 자동 배치했어요') : '칼선에 맞춰 자동 배치했어요 (되돌리기: ↶)', S.a.warn && S.a.warn.scaled ? 7000 : 3500); }
    else render();
  } catch (e) { $('dieInfo').innerHTML = '<div class="warn">칼선을 읽지 못했어요: ' + esc(e.message) + '</div>'; }
}
const ROLES = { front: '앞면', back: '뒷면', left: '왼쪽 옆면', right: '오른쪽 옆면', glue: '안 씀' };
const roleName = r => S.a && S.a.lay ? ({ left: '아래쪽 옆면', right: '위쪽 옆면' })[r] || ROLES[r] : ROLES[r];
function dieInfo() {
  const a = S.a;
  const LID = a.lay ? '왼쪽 끝 판' : '뚜껑', BOT = a.lay ? '오른쪽 끝 판' : '바닥';
  let h = `<div class="ok"><b>${esc(S.file.name)}</b><br>${a.lay ? '가로 배치 · ' : ''}${a.magMode ? 'M100 칼선 인식 · ' : ''}실측 W ${a.W.toFixed(1)} × D ${a.D.toFixed(1)} × H ${a.H.toFixed(1)} mm · ${LID} ${a.lid ? ROLES[a.lid.on] + '에 붙음' : '없음'} · ${BOT} ${a.bottom ? ROLES[a.bottom.on] + '에 붙음' : '없음'}</div>`;
  for (const w of a.warn || []) h += `<div class="warn">${esc(w)}${a.warn.scaled ? '' : ' — 칼선 실측값으로 작업해요. 칼선이 맞는지 확인해 주세요.'}</div>`;
  h += '<table class="roles">' + a.cols.map((c, i) => `<tr><td>${c.w.toFixed(1)}mm 면</td><td><select data-col="${i}">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}"${c.role === k ? ' selected' : ''}>${roleName(k)}</option>`).join('')}</select></td></tr>`).join('') + '</table><p class="note">면 역할이 틀리면 고른 뒤 ‘자동 배치’를 다시 누르세요.</p>' + (!twoDesigns() ? `<div class="row" style="margin-top:6px"><button class="btn${a.lay ? ' alt' : ''}" data-lay="v" aria-pressed="${!a.lay}">세로 배치</button><button class="btn${a.lay ? '' : ' alt'}" data-lay="h" aria-pressed="${!!a.lay}">가로 배치</button></div>` : '') + (twoDesigns()
    ? `<div class="dsRow"><button class="btn alt" data-turn title="칼선이 누워 있는데 자동으로 서지 않았을 때"${a.lay ? ' disabled' : ''}>칼선 90° 돌리기</button><div class="dsPick" role="group" aria-label="디자인 고르기"><span>디자인</span><div class="seg"><button type="button" data-lay="v" class="${a.lay ? '' : 'on'}" aria-pressed="${!a.lay}" title="넓은 상자용 기본 디자인">기본</button><button type="button" data-lay="h" class="${a.lay ? 'on' : ''}" aria-pressed="${!!a.lay}" title="너비가 좁고 긴 상자용 가로 디자인">긴 상자</button></div></div></div>`
    : a.lay ? '' : '<button class="btn alt" data-turn title="칼선이 누워 있는데 자동으로 서지 않았을 때">칼선 90° 돌리기</button>');
  // 안전 여백: 비우면 자동(상자 크기에 비례). 숫자를 넣으면 그 값으로
  const dS = Engine.safe({ ...a, safeOv: null }, BRAND), ov = S.safeOv || {};
  const mf = (k, lab, ph) => `<label class="mgf">${lab}<input type="number" step="0.5" min="0" data-mg="${k}" value="${ov[k] != null ? ov[k] : ''}" placeholder="${ph}"></label>`;
  const same = ov.v != null && ov.v === ov.h && (!(a.lid || a.bottom) || ov.f === ov.v) ? ov.v : null;
  h += `<div class="mg"><b>안전 여백 mm</b> <span class="note">(비우면 자동 · 처음엔 자동)</span>
    <div class="mgrow"><label class="mgf mgall">전체 면 · 모든 방향 한 번에<input type="number" step="0.5" min="0" data-mgall value="${same != null ? same : ''}" placeholder="자동"></label></div>
    <div class="mgrow">${mf('v', '위아래', dS.v.toFixed(1))}${mf('h', '양옆', dS.h.toFixed(1))}${a.lid || a.bottom ? mf('f', a.lay ? '양 끝 판' : '뚜껑·바닥 판', dS.v.toFixed(1)) : ''}</div>
    <details class="mgface"${ov.faces ? ' open' : ''}><summary>면마다 따로 정하기</summary>${a.cols.filter(c => c.role !== 'glue').map(c => { const fo = (ov.faces || {})[c.role] || {}, d = faceSafe(c.role), gs = Engine.safe(a, BRAND); return `<div class="mgrow"><span class="mgname">${roleName(c.role)}</span><label class="mgf">위아래<input type="number" step="0.5" min="0" data-mgface="${c.role}" data-k="v" value="${fo.v != null ? fo.v : ''}" placeholder="${gs.v.toFixed(1)}"></label><label class="mgf">양옆<input type="number" step="0.5" min="0" data-mgface="${c.role}" data-k="h" value="${fo.h != null ? fo.h : ''}" placeholder="${gs.h.toFixed(1)}"></label></div>`; }).join('')}<p class="note">비우면 위의 전체 값을 따라요. 바꾸면 그 면의 요소가 바로 새 여백에 맞춰 움직여요.</p></details>
    <div class="row" style="margin-top:6px"><button class="btn alt" data-mgreset>자동으로 되돌리기</button><button class="btn" data-mgapply>이 여백으로 자동 배치</button></div></div>`;
  $('dieInfo').innerHTML = h;
  $('dieInfo').querySelectorAll('select').forEach(s => s.onchange = () => { S.a.cols[+s.dataset.col].role = s.value; });
  const reDie = async act => { if (S.els.length && !(await ask('디자인을 처음부터 다시 앉혀요. 캔버스에서 손본 내용은 바뀌어요. 계속할까요?'))) return; setDie(S.file.name, S.file.bytes, true, act); };
  const tb = $('dieInfo').querySelector('[data-turn]'); if (tb) tb.onclick = () => reDie('turn');
  $('dieInfo').querySelectorAll('[data-lay]').forEach(b => b.onclick = () => { if ((b.dataset.lay === 'h') !== !!S.lay) reDie(b.dataset.lay); });
  const mgSet = o => {
    snap(); const before = S.a.cols.map(c => faceZone(c));
    if (o && o.faces) { for (const k of Object.keys(o.faces)) if (!Object.keys(o.faces[k]).length) delete o.faces[k]; if (!Object.keys(o.faces).length) delete o.faces; }
    S.safeOv = o && Object.keys(o).length ? o : null; S.a.safeOv = S.safeOv;
    S.a.cols.forEach((c, i) => shiftFace(c, before[i], faceZone(c)));
    render(); save(); dieInfo();
  };
  const allIn = $('dieInfo').querySelector('[data-mgall]');
  if (allIn) allIn.onchange = () => { const t = allIn.value.trim(); if (t === '') return mgSet(null); const v = Math.max(0, parseFloat(t) || 0); mgSet({ v, h: v, ...(a.lid || a.bottom ? { f: v } : {}) });   /* 전체 한 번에 = 면별 값도 지움 */ toast(`모든 면 여백을 ${v}mm로 정했어요. ‘이 여백으로 자동 배치’를 누르면 다시 앉혀요`, 4500); };
  const rs = $('dieInfo').querySelector('[data-mgreset]'); if (rs) rs.onclick = () => { mgSet(null); toast('여백을 자동(처음 값)으로 되돌렸어요'); };
  const ap = $('dieInfo').querySelector('[data-mgapply]'); if (ap) ap.onclick = () => autoLayout();
  $('dieInfo').querySelectorAll('[data-mgface]').forEach(inp => inp.onchange = () => {
    const o = JSON.parse(JSON.stringify(S.safeOv || {})), r = inp.dataset.mgface, k = inp.dataset.k, v = inp.value.trim() === '' ? null : Math.max(0, parseFloat(inp.value) || 0);
    o.faces = o.faces || {}; o.faces[r] = o.faces[r] || {};
    if (v == null) delete o.faces[r][k]; else o.faces[r][k] = v;
    mgSet(o); toast(`${roleName(r)} 여백을 바꿨어요`);
  });
  $('dieInfo').querySelectorAll('[data-mg]').forEach(inp => inp.onchange = () => {
    const o = { ...(S.safeOv || {}) }, v = inp.value.trim() === '' ? null : Math.max(0, parseFloat(inp.value) || 0);
    if (v == null) delete o[inp.dataset.mg]; else o[inp.dataset.mg] = v;
    mgSet(o);
    toast('여백을 바꿨어요. 처음부터 다시 앉히려면 ‘이 여백으로 자동 배치’', 4500);
  });
}

/* ---------- step 2: copy (pptx / paste) ---------- */
const CF = { cKo: 'nameKo', cEn: 'nameEn', cQty: 'qty', cBack: 'back', cBar: 'barcode', cMat: 'material', cSub: 'materialSub' };
function copyToForm() {
  if (!$('cMat').options.length) $('cMat').innerHTML = matOpts('종이');
  if (S.copy.material && !MATS.includes(S.copy.material)) S.copy.material = '종이';
  normMat(S.copy, 'material', 'materialSub'); for (const e of S.els) if (e.type === 'recycle') normMat(e);
  for (const [i, k] of Object.entries(CF)) $(i).value = S.copy[k] || (k === 'material' ? '종이' : '');
  $('cRec').checked = S.copy.recycle !== false; $('cSubPt').value = S.copy.materialSubPt > 0 ? S.copy.materialSubPt : ''; $('cFood').checked = !!S.copy.food;  $('cMarks').checked = S.marks !== false; $('cLive').checked = S.live !== false; $('cOp').checked = S.op !== false; $('cGlue').checked = !!S.glueBlank;
  $('notes').innerHTML = (S.copy.notes || []).length ? '<label>슬라이드 메모</label>' + S.copy.notes.map(n => `<div class="note memo">${esc(n)}</div>`).join('') : '';
  drawRecNotes(); barState();
}
function formToCopy() { for (const [i, k] of Object.entries(CF)) S.copy[k] = $(i).value; S.copy.recycle = $('cRec').checked; S.copy.food = $('cFood').checked; S.spot = true; S.marks = $('cMarks').checked; S.live = $('cLive').checked; S.op = $('cOp').checked; S.glueBlank = $('cGlue').checked; }
Object.keys(CF).concat(['cRec', 'cMarks', 'cOp', 'cGlue', 'cLive']).forEach(i => $(i).addEventListener('input', () => { formToCopy(); barState(); save(); if (['cOp', 'cGlue'].includes(i) && S.g) render(); }));
// 왼쪽 칸(제품명·영문명·개입수·뒷면 문안·바코드)을 고치면 상자도 바로 바뀜: 예전 글이 그대로 인쇄되지 않게. 한 칸을 고치는 동안은 되돌리기 한 칸
const LIVE = { cKo: 'nameKo', cEn: 'nameEn', cQty: 'qty', cBack: 'back', cBar: 'barcode' }, LIVE_KO = { nameKo: '한글 제품명', nameEn: '영문 제품명', qty: '개입수', back: '뒷면 문안' };
const LIVE_OFF = { cEn: { enWhy: '' }, cQty: { qtyAll: null }, cBar: { barWhy: '' } };   // 고치면 끝나는 확인 표시
function boundText(el) {
  const c = S.copy, k = el.bind || el.unb, sf = BRAND.template === 'simpleef';
  let t = k === 'nameKo' || k === 'nameEn' ? (sf ? c[k] || '' : Engine.stripBrand(c[k])) : k !== 'back' ? c[k] || '' : !sf ? Engine.withShop(c.back || '')
    : (sp => el.csIn ? [sp.back, ...(sp.cs.length ? sp.cs : Engine.CS_DEFAULT)].join('\n') : sp.back)(Engine.splitCS(c.back));
  if (el.caps && t) t = t.replace(/^simpleef\s+/i, '').toUpperCase();
  return t;
}
// 상자에서 따로 고쳐 연결이 끊긴 글(unb)이 왼쪽과 다르거나, 받을 자리가 상자에 없으면 검수에 알림
const flat = t => String(t || '').replace(/\*\*/g, '').replace(/\s+/g, '').toLowerCase();
function markOff(keys) {
  const off = { ...(S.copy.offBox || {}) };
  for (const k of keys) {
    if (!LIVE_KO[k]) continue;
    const cut = S.els.filter(e => e.unb === k), has = S.els.some(e => e.bind === k) || cut.length;
    if ((S.copy[k] || '').trim() && (cut.some(e => flat(e.text) !== flat(boundText(e))) || (!has && !S.els.some(e => flat(e.text).includes(flat(S.copy[k])))))) off[k] = true; else delete off[k];
  }
  S.copy.offBox = Object.keys(off).length ? off : null;
}
let liveEdit = null, liveWas = null;
document.addEventListener('input', e => { if (LIVE[e.target.id] || e.target.id === 'cRec') liveWas = { ...S.copy }; }, true);
for (const [i, k] of Object.entries(LIVE)) {
  $(i).addEventListener('input', () => {
    Object.assign(S.copy, LIVE_OFF[i] || {}); if (k === 'barcode') barState();
    if (!S.els.length) return;
    const els0 = JSON.stringify(S.els);
    for (const e of S.els) { if (k === 'barcode') { if (e.type === 'barcode') e.code = S.copy.barcode || ''; } else if (e.bind === k) e.text = boundText(e); }
    if (k === 'qty' && BRAND.template === 'simpleef') return; markOff([k]);
    if (!liveEdit || liveEdit.i !== i || S.undo[S.undo.length - 1] !== liveEdit.step) { liveEdit = { i, els: els0, was: liveWas || { ...S.copy } }; S.undo.push(''); if (S.undo.length > 60) S.undo.shift(); }
    S.redo = []; S.undo[S.undo.length - 1] = liveEdit.step = stepWith(liveEdit.els, liveEdit.was);
    render(); inspector(); save();
  });
  $(i).addEventListener('change', () => { liveEdit = null; });
}
// 분리배출 표시: 켜고 끄면 바로 상자에 넣거나 뺌
$('cRec').addEventListener('input', () => { if (!S.els.length || !S.a) return; const els0 = JSON.stringify(S.els); applyRec(); snapCopy(els0, liveWas); render(); inspector(); save(); });
for (const i of ['cFood', 'cMat', 'cSub']) $(i).addEventListener('input', () => { S.copy.markWhy = ''; });
// 식품용 마크: 체크하면 바로 뒷면에 나타나고, 끄면 바로 빠짐
$('cFood').addEventListener('change', () => { formToCopy(); if (!S.a) return save(); snap(); applyFood(); render(); inspector(); save(); toast(S.copy.food ? '식품용 마크를 넣었어요' : '식품용 마크를 뺐어요'); });
function applyFood() {
  const cur = S.els.find(e => e.role === 'food');
  if (!S.copy.food) { if (cur) S.els = S.els.filter(e => e !== cur); return; }
  if (cur) return;
  // 지금 자동 배치라면 놓일 자리를 그대로 가져옴
  const t = Engine.buildTemplate(S.a, S.copy, BRAND).find(e => e.role === 'food');
  if (!t) return;
  const rec = S.els.find(e => e.role === 'recycle');
  if (rec) { const rb = Engine.elBox(rec, BRAND); t.h = rb.h; t.w = t.h * BRAND.food.w / BRAND.food.h; t.x = rec.rot === 180 ? rb.x + rb.w * 1.18 : rb.x - rb.w * 0.18 - t.w; t.y = rb.y; if (rec.rot === 180) { t.rot = 180; t.flip = true; } else { delete t.rot; delete t.flip; } }
  S.els.push(t);
}
// 분리배출 도안 밑에 넣을 글: 디자이너가 버튼으로 고름. 슬라이드 메모에 적힌 글은 점으로 표시
const REC_NOTES = ['라벨:종이', '재활용 어려움'];
const recOpts = () => [...new Set([...REC_NOTES, ...(S.copy.recMemo || []), ...(S.copy.recNotes || [])])];
const recNoteBtns = () => recOpts().map(q => { const on = (S.copy.recNotes || []).includes(q), memo = (S.copy.recMemo || []).includes(q); return `<button type="button" data-note="${esc(q)}" aria-pressed="${on}" class="${on ? 'on' : ''}"${memo ? ' title="슬라이드 메모에 적혀 있어요"' : ''}>${esc(q)}${memo ? ' <i>메모에 있음</i>' : ''}</button>`; }).join('');
const bindRecNotes = box => box.querySelectorAll('[data-note]').forEach(b => b.onclick = () => { const q = b.dataset.note, n = S.copy.recNotes || []; setRecNotes(n.includes(q) ? n.filter(x => x !== q) : [...n, q]); });
function drawRecNotes() { const box = $('recNotes'); box.innerHTML = recNoteBtns(); bindRecNotes(box); }
// 뒤집어 놓은(180°) 마크는 아래쪽이 위에 있으므로 위 끝을 붙잡고 바꿈
function setNotesOf(e) { const y0 = Engine.elBox(e, BRAND).y; e.notes = (S.copy.recNotes || []).slice(); if ((e.rot || 0) === 180) e.y += y0 - Engine.elBox(e, BRAND).y; }
function putRecNotes(list) { S.copy.recNotes = recOpts().filter(q => list.includes(q)); for (const e of S.els) if (e.type === 'recycle') setNotesOf(e); drawRecNotes(); }
function setRecNotes(list) { const els0 = JSON.stringify(S.els), was = { ...S.copy }; putRecNotes(list); if (S.els.length) { snapCopy(els0, was); render(); inspector(); } save(); }
// 세부 표기도 바로 반영
$('cSub').addEventListener('input', () => { formToCopy(); for (const e of S.els) if (e.type === 'recycle') e.sub = S.copy.materialSub; render(); save(); });
$('cSubPt').addEventListener('input', () => { const v = parseFloat($('cSubPt').value) || 0; S.copy.materialSubPt = v; for (const e of S.els) if (e.type === 'recycle') { if (v > 0) e.subPt = v; else delete e.subPt; } render(); inspector(); save(); });
// 분리배출 종류를 고르면 캔버스의 표시도 바로 바뀜
$('cMat').addEventListener('change', () => { formToCopy(); snap(); for (const e of S.els) if (e.type === 'recycle') e.material = S.copy.material; const f = S.els.find(e => e.role === 'food'); if (f) { S.els = S.els.filter(e => e !== f); applyFood(); } render(); inspector(); save(); });
function barState() {
  const v = ($('cBar').value || '').replace(/\D/g, ''), g = v ? Engine.ean13(v) : null;
  $('barMsg').textContent = !v && barWhyMsg() ? barWhyMsg() + '.' : !v ? 'EAN-13 바코드 13자리(또는 앞 12자리)를 넣으면 벡터 바코드로 그려요.' : g ? `확인됨: ${g.digits}` + (v.length === 12 ? ' (마지막 체크 숫자 자동 계산)' : '') + (S.copy.barWhy === 'early' ? ' · ' + EARLY : '') : '바코드 번호가 맞지 않아요. 13자리와 체크 숫자를 확인해 주세요.';
  $('barMsg').className = 'note' + ((v && !g) || (!v && barWhyMsg()) ? ' bad' : '');
}
// 문안을 다시 불러올 때 바뀐 부분 보여주기 (디자인이 이미 있을 때만)
function lineDiff(A, B) {
  const a = A.split('\n').map(s => s.trim()).filter(Boolean), b = B.split('\n').map(s => s.trim()).filter(Boolean);
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(['-', a[i++]]); else out.push(['+', b[j++]]); }
  while (i < n) out.push(['-', a[i++]]); while (j < m) out.push(['+', b[j++]]);
  return out;
}
// 문안을 불러올 때 앞 제품의 바코드가 남지 않게: 같은 슬라이드(고유 번호)일 때만 그대로 둠
// 이름은 같아도 규격·구성이 다른 제품이 있어서 이름으로는 판단하지 않음
const barFile = e => e.role === 'barcode' && e.type !== 'barcode';
const noCopy = () => !['nameKo', 'nameEn', 'back'].some(k => (S.copy[k] || '').trim());
const otherSlide = src => !noCopy() && !(src && src === S.copy.srcId);
function barPlan(p, src) {
  const other = otherSlide(src), dropFile = other && S.els.some(barFile);
  if (p.barcode) return { code: p.barcode, why: '', dropFile };
  if (p.barBad) return { code: '', why: 'bad:' + p.barBad, dropFile };
  if (other && (S.copy.barcode || dropFile)) return { code: '', why: 'other', dropFile };
  if (noCopy() && (S.copy.barcode || S.els.some(barFile))) return { code: S.copy.barcode || '', why: 'early', dropFile: false };   // 새 작업에서 먼저 넣은 바코드: 두고 확인만 부탁
  return null;
}
const barWhyMsg = () => { const w = S.copy.barWhy || ''; return w === 'other' ? '다른 제품 문안을 불러와서 앞 제품의 바코드를 비웠어요. 이 제품의 번호를 넣어 주세요' : /^bad:/.test(w) ? `문안에 적힌 바코드 번호 ${w.slice(4)}의 자릿수나 체크 숫자가 틀려서 넣지 않았어요. 맞는 번호를 확인해 주세요` : ''; };
const EARLY = '문안보다 먼저 넣은 바코드예요. 이 제품의 것이 맞는지 확인해 주세요';
const barTell = () => { const t = [S.copy.barWhy === 'early' ? EARLY : barWhyMsg(), S.copy.markWhy || ''].filter(Boolean).join('. '); if (t) toast(t + (S.els.length && S.copy.barWhy !== 'early' ? ' (되돌리기: ↶)' : ''), 7000); };
// 앞 제품의 식품용 마크·분리배출 재질·올린 마크 파일도 남기지 않음. 바뀐 것을 글로 돌려줌
const markFile = e => (e.type === 'image' || e.type === 'vec') && e.role && (e.role === 'recycle' || e.role === 'food' || e.role.startsWith('mark'));
function markPlan(p, src) {
  if (!otherSlide(src)) return [];
  const c = S.copy, out = [], k = p.material ? Engine.recKey(p.material, p.materialSub, BRAND) : '', n = S.els.filter(markFile).length;
  if (c.food && !p.food) out.push('식품용 마크를 뺐어요');
  if (!k && ((c.material && c.material !== '종이') || c.materialSub || c.materialSubPt > 0)) out.push(`분리배출 재질을 종이로 되돌렸어요 (앞 제품: ${[c.material || '종이', c.materialSub].filter(Boolean).join(' ')})`);
  if ((c.recNotes || []).length) out.push(`분리배출 밑의 글을 뺐어요 (${c.recNotes.join(', ')})`);
  if (n) out.push(`올린 마크 파일 ${n}개를 뺐어요`);
  return out;
}
// 올린 바코드 파일을 빼고 같은 자리에 번호로 그리는 바코드를 둠
function dropBarFile() {
  const old = S.els.find(barFile); if (!old) return;
  const b = Engine.elBox(old, BRAND), fl = flipOf(old), sc = Math.max(0.8, Math.min(2, b.w / 37.29)), n = { id: 'b' + Date.now(), type: 'barcode', role: 'barcode', code: S.copy.barcode || '', ...fl, x: b.x, y: b.y, scale: sc };
  if (old.blk) n.blk = old.blk;
  const nb = Engine.elBox(n, BRAND); if (fl.rot) n.x = b.x + b.w - nb.w; else n.y = b.y + b.h - nb.h;
  S.els = S.els.filter(e => !barFile(e)).concat(S.els.some(e => e.type === 'barcode') ? [] : [n]);
}
function reviewCopy(p, src) {
  if (!S.els.length || !['nameKo', 'nameEn', 'qty', 'back'].some(k => (S.copy[k] || '').trim())) return Promise.resolve(true);
  const nw = { nameKo: Engine.stripBrand(p.nameKo), nameEn: Engine.stripBrand(p.nameEn), qty: p.qty || '', back: p.back || '' };
  const lab = { nameKo: '한글 제품명', nameEn: '영문 제품명', qty: '개입수' }, rows = [];
  for (const k of ['nameKo', 'nameEn', 'qty']) if ((S.copy[k] || '').trim() !== (nw[k] || '').trim()) rows.push(`<div class="cd"><b>${lab[k]}</b><del>${esc(S.copy[k] || '(없음)')}</del><ins>${esc(nw[k] || '(없음)')}</ins></div>`);
  const bp = barPlan(p, src), barWas = [S.copy.barcode, bp && bp.dropFile ? '올린 바코드 파일' : ''].filter(Boolean).join(' · ');
  if (bp && barWas && (bp.dropFile || bp.code !== S.copy.barcode)) rows.push(`<div class="cd"><b>바코드</b><del>${esc(barWas)}</del><ins>${esc(bp.code || (/^bad:/.test(bp.why) ? `(비움) 문안의 번호 ${bp.why.slice(4)}가 틀려요` : '(비움) 다른 슬라이드의 문안이라 다시 넣어 주세요'))}</ins></div>`);
  const mk = markPlan(p, src); if (mk.length) rows.push(`<div class="cd"><b>마크</b>${mk.map(t => `<ins>${esc(t)}</ins>`).join('')}</div>`);
  const d = lineDiff(S.copy.back || '', nw.back);
  if (d.length) rows.push(`<div class="cd"><b>뒷면 문안 · 바뀐 줄 ${d.length}개</b>${d.slice(0, 40).map(([s, t]) => s === '+' ? `<ins>＋ ${esc(t)}</ins>` : `<del>− ${esc(t)}</del>`).join('')}${d.length > 40 ? `<span class="note">…외 ${d.length - 40}줄</span>` : ''}</div>`);
  if (!rows.length) { toast('슬라이드 문안이 지금과 같아요'); return Promise.resolve(true); }
  return new Promise(r => {
    $('cdList').innerHTML = rows.join(''); $('cdiff').classList.add('on');
    $('cdYes').onclick = () => { $('cdiff').classList.remove('on'); r(true); };
    $('cdNo').onclick = () => { $('cdiff').classList.remove('on'); r(false); };
  });
}
// src: 슬라이드 고유 번호 (링크로 불러올 때만 있음)
function applyParsed(p, src) {
  const els0 = JSON.stringify(S.els), was = { ...S.copy }, bp = barPlan(p, src), other = otherSlide(src), mk = markPlan(p, src);
  if (bp) {
    if (bp.code && bp.code !== S.copy.barcode) toast(`문안에서 바코드 번호 ${bp.code}를 찾아 넣었어요`, 3500);
    S.copy.barcode = bp.code; S.copy.barWhy = bp.why; if (bp.dropFile) dropBarFile();
    for (const e of S.els) if (e.type === 'barcode') e.code = bp.code;
  }
  if (other) { for (const e of S.els) if (e.unb) { e.bind = e.unb; delete e.unb; }   // 따로 고친 앞 제품 글이 남지 않게 다시 연결
    S.els = S.els.filter(e => !markFile(e)); Object.assign(S.copy, { food: false, material: '종이', materialSub: '', materialSubPt: 0, recNotes: [] }); }
  if (other || mk.length) S.copy.markWhy = mk.length ? '제품이 바뀌어 ' + mk.join(', ') : '';
  // 자동으로 찾은 영문명은 확인할 때까지 검수에 표시 (같은 슬라이드에서 이미 확인했으면 다시 묻지 않음)
  S.copy.enWhy = p.enGuess && !(!other && was.nameEn === Engine.stripBrand(p.nameEn) && !was.enWhy) ? 'guess' : '';
  S.copy.recOff = p.recycle === false;
  S.copy.qtyAll = p.qtyAll && !(!other && !was.qtyAll && was.srcId && was.qty === p.qty) ? p.qtyAll : null;
  // 슬라이드에 있지만 상자에 넣지 않은 글 (같은 슬라이드에서 이미 확인한 것과 같으면 다시 묻지 않음)
  S.copy.left = p.left || null; if (other || S.copy.leftOk !== (p.left || []).join('\n')) S.copy.leftOk = '';
  S.copy.recMemo = p.recMemo || null; if (other || S.copy.recMemoOk !== (p.recMemo || []).join('\n')) S.copy.recMemoOk = '';
  S.copy.srcId = src || '';
  Object.assign(S.copy, { nameKo: Engine.stripBrand(p.nameKo), nameEn: Engine.stripBrand(p.nameEn), qty: p.qty || '', back: p.back || '', recycle: p.recycle !== false, notes: p.notes || [] });
  if (p.food) S.copy.food = true;
  if (p.material) { const k = Engine.recKey(p.material, p.materialSub, BRAND); if (k) { S.copy.material = k; S.copy.materialSub = ''; } }
  copyToForm(); save();
  if (S.els.length) snapCopy(els0, was, other);   // 되돌리기 한 번에 캔버스·왼쪽 문안·바코드가 함께 돌아감
}
// 불러온 문안이 다른 브랜드 것이면 바꿀지 물어봄
async function brandCheck(p) {
  if (!p.brand || p.brand === S.brand || !BRANDS[p.brand]) return;
  const nm = BRANDS[p.brand].nameEn;
  if (await ask(`이 문안은 ${nm} 제품이에요. ${nm} 디자인으로 바꿀까요?`)) { useBrand(p.brand); if (S.a) autoLayout(); toast(`${nm} 디자인으로 바꿨어요`); }
}
// 슬라이드 글자 조각 [{t, b(굵게)}] → 굵은 부분을 줄마다 **…** 로 감싼 글 (앞뒤 빈칸은 ** 밖으로)
function boldMark(runs) {
  if (!runs.some(r => r.b && r.t.trim())) return undefined;
  return runs.map(r => !r.b ? r.t : r.t.split(/(\n|\u000b)/).map(p => /^(\n|\u000b)$/.test(p) || !p.trim() ? p : p.replace(/^(\s*)(.*?)(\s*)$/, '$1**$2**$3')).join('')).join('').replace(/\*\*\*\*/g, '');
}
async function loadDeck(f) {
  try {
    if (/\.txt$/i.test(f.name)) { $('paste').value = await f.text(); $('pasteBox').open = true; return; }
    const zip = await JSZip.loadAsync(await f.arrayBuffer());
    const names = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
    const order = await slideOrder(zip);
    const list = order.length ? order.filter(n => names.includes(n)) : names;
    S.slides = [];
    for (const n of list) {
      const xml = new DOMParser().parseFromString(await zip.file(n).async('string'), 'application/xml');
      const els = [];
      for (const sp of [...xml.getElementsByTagNameNS('*', 'sp'), ...xml.getElementsByTagNameNS('*', 'graphicFrame')]) {
        const paras = [...sp.getElementsByTagNameNS('*', 'p')].filter(p => p.namespaceURI && p.namespaceURI.includes('drawingml'));
        const runs = []; paras.forEach((p, pi) => { if (pi) runs.push({ t: '\n' }); for (const c of p.childNodes) { if (c.localName === 'r' || c.localName === 'fld') { const rp = c.getElementsByTagNameNS('*', 'rPr')[0], bv = rp && rp.getAttribute('b'); runs.push({ t: [...c.getElementsByTagNameNS('*', 't')].map(x => x.textContent).join(''), b: bv === '1' || bv === 'true' }); } else if (c.localName === 'br') runs.push({ t: '\n' }); } });
        const text = runs.map(r => r.t).join(''), btext = boldMark(runs);
        const off = sp.getElementsByTagNameNS('*', 'off')[0];
        if (text.trim()) els.push({ text, btext, x: off ? +off.getAttribute('x') : 0, y: off ? +off.getAttribute('y') : 0 });
      }
      const title = (els.slice().sort((a, b) => a.y - b.y || a.x - b.x).find(e => e.text.trim().length < 60 && !/</.test(e.text)) || els[0] || { text: '' }).text.trim().split('\n')[0];
      S.slides.push({ els, title });
    }
    const sel = $('slSel');
    sel.innerHTML = S.slides.map((s, i) => `<option value="${i}">${i + 1}. ${esc(s.title.slice(0, 40) || '(텍스트 없음)')}</option>`).join('');
    sel.disabled = false; $('bSlide').disabled = false;
    $('ppMsg').textContent = `${f.name} · ${S.slides.length}장. 슬라이드를 고르고 ‘이 슬라이드 넣기’를 누르세요.`;
    const want = parseInt($('slNo').value, 10); if (want && S.slides[want - 1]) sel.value = want - 1;
  } catch (e) { $('ppMsg').textContent = '슬라이드 파일을 읽지 못했어요: ' + e.message; }
}
async function slideOrder(zip) {
  try {
    const pres = new DOMParser().parseFromString(await zip.file('ppt/presentation.xml').async('string'), 'application/xml');
    const rels = new DOMParser().parseFromString(await zip.file('ppt/_rels/presentation.xml.rels').async('string'), 'application/xml');
    const map = {}; for (const r of rels.getElementsByTagNameNS('*', 'Relationship')) map[r.getAttribute('Id')] = 'ppt/' + r.getAttribute('Target').replace(/^\/?ppt\//, '');
    return [...pres.getElementsByTagNameNS('*', 'sldId')].map(s => map[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id')]).filter(Boolean);
  } catch (e) { return []; }
}
function slideIds(url) {
  return { pid: (/\/presentation\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(url) || [])[1], sid: (/slide=id\.([\w-]+)/.exec(url) || [])[1] };
}
const parseBlock = r => { if (!r) return null; if (r.payload && typeof r.payload === 'object') return r.payload; for (const c of r.content || []) if (c.type === 'text') { try { return JSON.parse(c.text); } catch (e) { } } return null; };
const linkBtn = document.getElementById('bLink');
if (linkBtn) linkBtn.onclick = async () => {
  const msg = t => $('lkMsg').textContent = t;
  const { pid, sid } = slideIds($('slUrl').value.trim()); const no = parseInt($('lkNo').value, 10);
  if (!pid) return msg('구글 슬라이드 링크를 확인해 주세요.');
  const mcp = await cuse('mcp');
  const gs = gsCfg();
  if (!mcp && !(gs.url && gs.key)) { msg('처음 한 번만 연결 키를 넣어 주세요.'); return gsAsk('연결 키를 붙여넣고 저장을 눌러 주세요.'); }
  try {
    msg('슬라이드 불러오는 중…');
    let els, viaGs = !mcp, srcId = '';
    if (mcp) try {
      let pageId = sid;
      if (no) {
        const pr = parseBlock(await mcp.callTool(SLIDES, 'read_presentation', { presentationId: pid, fields: ['slides.objectId'] }));
        const sl = (pr && (pr.slides || (pr.content && pr.content.slides))) || [];
        if (!sl[no - 1]) return msg(`슬라이드 ${no}번이 없어요 (전체 ${sl.length}장).`);
        pageId = sl[no - 1].objectId;
      }
      if (!pageId) return msg('슬라이드 번호를 넣거나, 그 슬라이드를 연 상태의 링크를 넣어 주세요.');
      const pg = parseBlock(await mcp.callTool(SLIDES, 'read_slide_page', { presentationId: pid, pageId, fields: ['pageElements(objectId,transform,shape(text(textElements(textRun(content,style(bold))))))'] }));
      const pes = (pg && (pg.pageElements || (pg.content && pg.content.pageElements))) || [];
      els = pes.map(e => { const te = (e.shape && e.shape.text && e.shape.text.textElements) || [], runs = te.filter(x => x.textRun).map(x => ({ t: x.textRun.content || '', b: !!(x.textRun.style && x.textRun.style.bold) }));
        return { text: runs.map(r => r.t).join(''), btext: boldMark(runs), x: (e.transform && e.transform.translateX) || 0, y: (e.transform && e.transform.translateY) || 0 }; });
      srcId = pageId;
    } catch (e) { if (!(gs.url && gs.key)) throw e; viaGs = true; }
    if (viaGs) {
      if (!no && !sid) return msg('슬라이드 번호를 넣거나, 그 슬라이드를 연 상태의 링크를 넣어 주세요.');
      const q = new URLSearchParams({ key: gs.key, id: pid }); if (no) q.set('n', no); else q.set('slide', sid);
      if (!gsUrlOk(gs.url)) return msg('웹 앱 URL은 https://script.google.com/macros/s/…/exec 형태여야 해요 (…/dev 말고 …/exec).');
      const j = await gsJsonp(gs.url, q);
      if (gsBadKey(j.error)) { msg('키가 맞지 않아요'); return gsAsk('키가 맞지 않아요. 새로 받은 연결 키를 넣고 저장해 주세요.'); }
      if (j.error) return msg('불러오지 못했어요: ' + j.error);
      els = j.elements || []; srcId = j.id || (no ? '' : sid);
    }
    const parsed = Engine.parseSlide(els);
    const src = srcId ? pid + '/' + srcId : '';
    if (!(await reviewCopy(parsed, src))) return msg('바뀐 문안을 반영하지 않았어요');
    S.rawSlide = els.map(e => e.text).filter(Boolean).join('\n\n');
    applyParsed(parsed, src);
    await brandCheck(parsed);
    msg('불러왔어요: ' + (S.copy.nameKo || '(제품명 없음)'));
    if (S.els.length) { syncCopy(true); toast('문안을 캔버스에 반영했어요'); }
    barTell();
  } catch (e) {
    const c = e && e.code;
    if (e && /^gs_/.test(e.message) && gsSaved().url) { msg('저장된 연결 주소에서 답이 없어요.'); return gsAsk('예전 연결 주소가 저장돼 있어요. 연결 키를 다시 넣고 저장해 주세요.'); }
    if (e && (e.message === 'gs_load' || e.message === 'gs_timeout')) return msg('Apps Script에서 답이 없어요. ① 웹 앱 URL이 …/exec로 끝나는지 ② 배포 액세스가 ‘모든 사용자’ 또는 ‘회사 내 사용자’인지 ③ 회사 내 사용자로 배포했다면 이 브라우저가 회사 구글 계정에 로그인돼 있는지 ④ 코드를 고친 뒤 새 버전으로 다시 배포했는지 확인해 주세요.');
    msg(c === 'server_not_connected' || c === 'needs_reauth' ? 'Google Slides 연결이 필요해요. claude.ai 설정 › 커넥터에서 Google Slides를 연결한 뒤 다시 눌러 주세요.' : c === 'not_granted' || c === 'denied' ? '슬라이드 읽기를 허용해야 불러올 수 있어요.' : '불러오지 못했어요: ' + ((e && e.message) || e));
  }
};
function gsJsonp(url, q) {
  // <script> request: works with "모든 사용자" and with "회사 내 사용자" deployments (uses the browser's Google login)
  return new Promise((res, rej) => {
    const cb = '__akg' + Date.now(); q.set('callback', cb);
    const s = document.createElement('script'); let done = false;
    const end = () => { delete window[cb]; s.remove(); };
    window[cb] = d => { done = true; end(); res(d); };
    s.onerror = () => { if (!done) { end(); rej(new Error('gs_load')); } };
    setTimeout(() => { if (!done) { end(); rej(new Error('gs_timeout')); } }, 20000);
    s.src = url + (url.includes('?') ? '&' : '?') + q.toString();
    document.head.appendChild(s);
  });
}
// 구글 슬라이드 연결: 주소는 기본값(GS_DEFAULT)을 쓰고, 연결 키는 이 브라우저에만 저장 (코드에는 키를 두지 않음)
let gsMem = null;
const gsBadKey = m => /키가 맞지 않/.test(m || '');
function gsSaved() { if (gsMem) return gsMem; try { return JSON.parse(localStorage.getItem('akeiby-gs2') || '{}') || {}; } catch (e) { return {}; } }
function gsCfg() { const s = gsSaved(); return { url: (gsUrlOk(s.url) && s.url) || (window.GS_DEFAULT || {}).url || '', key: s.key || '' }; }
const GS_NO_ANSWER = '연결 확인을 못 했어요. 인터넷 연결과, 이 브라우저가 회사 구글 계정에 로그인돼 있는지 확인한 뒤 다시 눌러 주세요.';
function gsState(t, bad) { const g = gsCfg(); $('gsState').textContent = t || (g.key ? '키가 저장돼 있어요. 바꿀 때만 새 키를 넣고 저장하세요.' : '이 브라우저에서 처음 한 번만 넣으면 돼요.'); $('gsState').classList.toggle('bad', !!bad); $('gsSum').textContent = g.key ? '연결 키 (저장됨)' : '연결 키 넣기'; }
function gsAsk(t) { $('gsBox').open = true; gsState(t, true); $('gsKey').focus(); }
async function gsSave() {
  const key = $('gsKey').value.trim(), typed = $('gsUrl').value.trim(), def = (window.GS_DEFAULT || {}).url || '';
  if (!key) return gsAsk('연결 키를 붙여넣어 주세요.');
  // 예전에 저장해 둔 주소는 이미 끊겼을 수 있어 기본 주소부터 확인. 방금 직접 바꿔 넣은 주소는 그 주소부터 확인
  const old = typed === (gsSaved().url || ''), urls = [...new Set(old ? [def, typed] : [typed, def])].filter(gsUrlOk);
  if (!urls.length) return gsState(typed || def ? '웹 앱 URL은 https://script.google.com/macros/s/…/exec 형태여야 해요.' : '연결 주소가 비어 있어요.', true);
  $('gsSave').disabled = true; gsState('확인하는 중…');
  try {
    let url = '', bad = false, err = '';
    for (const u of urls) {
      let j; try { j = await gsJsonp(u, new URLSearchParams({ key, check: 1 })); } catch (e) { continue; }
      // 예전 스크립트는 check를 몰라 슬라이드 오류를 돌려주지만, 그때도 키는 맞은 것
      if (j && (j.ok || /슬라이드를 열 수 없어요/.test(j.error || ''))) { url = u; break; }
      if (gsBadKey(j && j.error)) bad = true; else err = (j && j.error) || '알 수 없는 답';
    }
    if (!url) return bad ? gsAsk('키가 맞지 않아요') : gsState(err ? '저장하지 못했어요: ' + err : GS_NO_ANSWER, true);
    const rec = { url: url === def ? '' : url, key };
    gsMem = rec; let kept = true; try { localStorage.setItem('akeiby-gs2', JSON.stringify(rec)); } catch (e) { kept = false; }
    $('gsKey').value = ''; $('gsUrl').value = rec.url; gsState(kept ? '저장했어요. 이 브라우저에서는 다시 묻지 않아요.' : '연결했어요. 다만 이 브라우저는 저장을 막아 두어서, 창을 닫으면 다시 넣어야 해요.');
    $('lkMsg').textContent = '연결됐어요. 슬라이드 링크를 넣고 불러오기를 누르세요.';
  } finally { $('gsSave').disabled = false; }
}
const gsUrlOk = u => /^https:\/\/script\.google(usercontent)?\.com\/.+\/exec/.test(u) || /^http:\/\/localhost[:/]/.test(u);
function gsInit() {
  if (!$('gsKey')) return;
  const s = gsSaved(); $('gsUrl').value = s.url || '';
  $('gsSave').onclick = gsSave; $('gsKey').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); gsSave(); } };
  gsState();
  // claude.ai에서 Google Slides 커넥터로 읽을 수 있으면 키가 필요 없음
  cuse('mcp').catch(() => null).then(m => { if (m) $('gsState').textContent = 'claude.ai에서는 Google Slides 연결로 읽어서 키가 없어도 돼요.'; else if (!gsCfg().key) $('gsBox').open = true; });
}
$('fPp').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadDeck(f); };
$('dropPp').onclick = () => $('fPp').click();
$('slNo').onchange = () => { const n = parseInt($('slNo').value, 10); if (n && S.slides[n - 1]) $('slSel').value = n - 1; };
$('slSel').onchange = () => { $('slNo').value = +$('slSel').value + 1; };
$('bSlide').onclick = async () => {
  const s = S.slides[+$('slSel').value]; if (!s) return;
  const parsed = Engine.parseSlide(s.els);
  if (!(await reviewCopy(parsed))) return;
  S.rawSlide = s.els.map(e => e.text).join('\n\n');
  applyParsed(parsed); brandCheck(parsed);
  toast(`${+$('slSel').value + 1}번 슬라이드 문안을 넣었어요`);
  if (S.els.length) syncCopy(true);
  barTell();
};
$('bPaste').onclick = () => {
  const t = $('paste').value; if (!t.trim()) return;
  const parts = t.split(/(?=<\s*(?:앞면|뒷면))/);
  S.rawSlide = t; const pp = Engine.parseSlide(parts.map((p, i) => ({ text: p, x: i, y: i }))); applyParsed(pp); toast('문안을 정리했어요'); brandCheck(pp);
  if (S.els.length) syncCopy(true);
  barTell();
};

/* ---------- marks: uploaded artwork ---------- */
async function fileToImageEl(f) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf' || ext === 'ai') {
    const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise, pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1 });
    const sc = Math.min(4, 1200 / vp.width), v2 = pg.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: v2, background: 'rgba(0,0,0,0)' }).promise;
    return { fmt: 'pdf', b64: b64(bytes), preview: c.toDataURL('image/png'), wmm: vp.width * 25.4 / 72, hmm: vp.height * 25.4 / 72 };
  }
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
    const url = 'data:image/' + (ext === 'png' ? 'png' : 'jpeg') + ';base64,' + b64(bytes);
    const im = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = url; });
    return { fmt: ext === 'png' ? 'png' : 'jpg', b64: b64(bytes), preview: url, ar: im.naturalHeight / im.naturalWidth };
  }
  if (ext === 'eps' || ext === 'ps') {
    let txt = ''; for (let i = 0; i < bytes.length; i += 0x8000) txt += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const r = EPS.toVector(txt);
    const m = (r.digits || '').match(/\d{12,13}/g) || [];
    const code = m.map(x => Engine.ean13(x) ? Engine.ean13(x).digits : null).find(Boolean) || null;
    const hasGlyphs = r.paths.some(p => p.some(c => c[0] === 'C'));
    return { fmt: 'eps', vec: r, code, hasGlyphs };
  }
  throw new Error('PDF, AI, EPS, PNG, JPG 파일만 쓸 수 있어요');
}
// 뒷면이 180° 뒤집힌 배치인지 (가로 배치). 올린 파일도 같은 방향으로 놓음
const flipped = () => S.els.some(e => e.flip && e.rot === 180);
const flipOf = old => (old ? old.rot === 180 : flipped()) ? { rot: 180, flip: true } : {};
function placeArt(role, data, label, at) {
  if (data.fmt === 'eps') return placeEps(role, data, label, at);
  // replaces the element with this role (barcode / recycle / food) by the uploaded artwork, keeping its spot
  const old = S.els.find(e => e.role === role);
  let box;
  if (old) box = Engine.elBox(old, BRAND);
  else if (at) box = at;
  else { const k = S.a && S.a.cols.find(c => c.role === 'back'); if (!k) return toast('먼저 칼선을 올려 주세요'); box = S.a.lay ? { x: flipped() ? k.x0 + 5 : k.x1 - 40, y: k.y0 + 2, w: 25, h: k.y1 - k.y0 - 4 } : { x: k.x0 + 10, y: S.a.bot - 40, w: 25, h: 25 }; }
  const ar = data.ar || (data.hmm / data.wmm) || 1;
  // 원래 자리 크기 안에 비율 유지 (실제 크기를 아는 파일은 그보다 키우지 않음)
  const w = Math.min(box.w, box.h / ar, data.wmm || Infinity), h = w * ar;
  const fl = flipOf(old); snap();
  S.els = S.els.filter(e => e !== old);
  const el = { id: role + Date.now(), type: 'image', role, fmt: data.fmt, b64: data.b64, preview: data.preview, ...fl, x: fl.rot ? box.x + box.w - w : box.x, y: fl.rot ? box.y : box.y + box.h - h, w, h, ar, label, blk: old && old.blk };
  S.els.push(el); setSel([el.id]); render(); inspector(); save();
}
function placeEps(role, d, label, at) {
  const old = S.els.find(e => e.role === role);
  // barcode EPS whose number we can read and whose digits are font text: redraw it as a standard EAN-13 (bars + digits)
  if (role === 'barcode' && d.code && !d.hasGlyphs) {
    snap(); S.copy.barcode = d.code; S.copy.barWhy = ''; $('cBar').value = d.code; barState();
    if (old && old.type === 'barcode') old.code = d.code;
    else { const b = old ? Engine.elBox(old, BRAND) : null, fl = flipOf(old); S.els = S.els.filter(e => e !== old); const k = S.a && S.a.cols.find(c => c.role === 'back'); S.els.push({ id: 'b' + Date.now(), type: 'barcode', role: 'barcode', code: d.code, ...fl, x: b ? b.x : S.a.lay ? (fl.rot ? k.x0 + 5 : k.x1 - 40) : k.x0 + 7, y: b ? (fl.rot ? b.y : b.y + b.h - 23.3) : S.a.lay ? k.y0 + 2 : S.a.bot - 30, scale: 0.9 }); }
    render(); inspector(); save();
    return toast(`EPS에서 바코드 번호 ${d.code}를 읽어 같은 바코드를 벡터로 그렸어요`, 5000);
  }
  if (!d.vec.paths.length) return toast(d.code ? `EPS 그림은 못 읽었지만 번호 ${d.code}는 찾았어요. 바코드 번호 칸에 넣었어요.` : 'EPS를 읽지 못했어요. PDF나 AI로 저장해서 올려 주세요.', 6000), d.code && ($('cBar').value = d.code, formToCopy(), syncCopy());
  snap();
  let box;
  if (old) box = Engine.elBox(old, BRAND); else if (at) box = at; else { const k = S.a.cols.find(c => c.role === 'back'); box = S.a.lay ? { x: flipped() ? k.x0 + 5 : k.x1 - 40, y: k.y0 + 2, w: 30, h: k.y1 - k.y0 - 4 } : { x: k.x0 + 10, y: S.a.bot - 40, w: 30, h: 25 }; }
  // 원래 자리(바코드·마크 칸) 크기에 맞춰 비율 유지해서 넣음
  const fl = flipOf(old), ar = d.vec.h / d.vec.w, w = Math.min(d.vec.w, box.w, box.h / ar), h = w * ar;
  S.els = S.els.filter(e => e !== old);
  const el = { id: role + Date.now(), type: 'vec', role, paths: d.vec.paths, vw: d.vec.w, vh: d.vec.h, ...fl, x: fl.rot ? box.x + box.w - w : box.x, y: fl.rot ? box.y : box.y + box.h - h, w, h, fill: 'black', label, blk: old && old.blk };
  S.els.push(el); setSel([el.id]); render(); inspector(); save();
  toast(label + ' EPS를 벡터로 넣었어요' + (d.code && !d.hasGlyphs ? '' : ''), 4000);
}
// 마크 파일 올리기 (하나로 통합): 분리배출·식품용·올린 마크를 골라 둔 상태면 그 자리를 바꾸고, 아니면 분리배출 표시 줄 왼쪽에 새로 추가
$('fMark').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!S.a) return toast('먼저 칼선을 올려 주세요');
  try {
    const d = await fileToImageEl(f);
    const one = S.sel && S.sel.length === 1 ? S.els.find(x => x.id === S.sel[0]) : null;
    if (one && one.role && (one.role === 'recycle' || one.role === 'food' || one.role.startsWith('mark'))) { placeArt(one.role, d, f.name.replace(/\.[^.]+$/, ''), null); if (d.fmt !== 'eps') toast('고른 마크를 올린 파일로 바꿨어요'); return; }
    const row = S.els.filter(x => !x.hidden && x.role && (x.role === 'recycle' || x.role === 'food' || x.role.startsWith('mark'))).map(x => Engine.elBox(x, BRAND));
    let at;
    let moved = false;
    if (row.length) {
      const l = row.reduce((p, q) => q.x < p.x ? q : p), r = row.reduce((p, q) => q.x + q.w > p.x + p.w ? q : p), h = Math.max(...row.map(b => b.h)), bot = Math.max(...row.map(b => b.y + b.h)), top = Math.min(...row.map(b => b.y));
      at = { x: l.x - h * 0.15 - h, y: bot - h, w: h, h };
      // 왼쪽 자리가 바코드 등과 겹치거나 면 안전선을 넘으면 마크 줄 위로
      const K = S.a.cols.find(c => c.x0 <= l.x && l.x <= c.x1), minX = K ? K.x0 + Engine.safe(S.a, BRAND).h : -1e9;
      const hit = S.els.some(x => !x.hidden && x.type !== 'flow' && x.role !== 'chip' && x.role !== 'bg' && !(x.role && (x.role === 'recycle' || x.role === 'food' || x.role.startsWith('mark'))) && (() => { const b = Engine.elBox(x, BRAND); return b.x < at.x + at.w && at.x < b.x + b.w && b.y < at.y + at.h && at.y < b.y + b.h; })());
      if (flipped()) {   // 뒤집힌 뒷면: 읽는 방향의 왼쪽 = 화면 오른쪽
        at = { x: r.x + r.w + h * 0.15, y: top, w: h, h };
      } else if (hit || at.x < minX) { at = { x: r.x + r.w - h, y: top - h * 0.15 - h, w: h, h }; moved = true; }
    }
    placeArt('mark' + Date.now(), d, f.name.replace(/\.[^.]+$/, ''), at);
    if (d.fmt !== 'eps') toast(moved ? '옆자리가 좁아서 마크 줄 위에 넣었어요. 문안과 겹치면 옮겨 주세요' : '마크 파일을 넣었어요. 캔버스에서 옮기거나 크기를 바꿀 수 있어요', 5000);
  } catch (er) { toast(er.message, 5000); }
};
// 사진 넣기: 앞면 안전 영역 가운데에, 영역 60% 안에 비율 유지해서
$('fPhoto').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!S.a) return toast('먼저 칼선을 올려 주세요');
  try {
    const d = await fileToImageEl(f), c = S.a.cols.find(x => x.role === 'front') || S.a.cols[0], z = zones()[S.a.cols.indexOf(c)] || { x0: c.x0, x1: c.x1, y0: S.a.top, y1: S.a.bot };
    const ar = d.ar || (d.hmm && d.wmm ? d.hmm / d.wmm : d.vec ? d.vec.h / d.vec.w : 1), zw = (z.x1 - z.x0) * 0.6, zh = (z.y1 - z.y0) * 0.6, w = Math.min(zw, zh / ar), h = w * ar;
    const at = { x: (z.x0 + z.x1) / 2 - w / 2, y: (z.y0 + z.y1) / 2 - h / 2, w, h };
    if (d.fmt !== 'eps') d.wmm = Infinity;   // 사진은 원래 해상도 크기와 상관없이 자리에 맞춤
    placeArt('photo' + Date.now(), d, f.name.replace(/\.[^.]+$/, ''), at);
    toast('사진을 넣었어요. 끌어서 옮기고 모서리로 크기를 바꿀 수 있어요' + (d.fmt === 'png' || d.fmt === 'jpg' ? ' · 인쇄용은 300dpi 이상 권장' : ''), 5000);
  } catch (er) { toast(er.message, 5000); }
};
for (const [inp, role, label] of [['fBarImg', 'barcode', '바코드']]) {
  $(inp).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = await fileToImageEl(f); if (role === 'barcode') S.copy.barWhy = ''; placeArt(role, d, label); if (d.fmt !== 'eps') toast(label + ' 파일을 넣었어요'); } catch (er) { toast(er.message, 5000); }
    e.target.value = '';
  };
}

/* ---------- layout ---------- */
const overBox = (p, q) => p.x < q.x + q.w - 0.2 && q.x < p.x + p.w - 0.2 && p.y < q.y + q.h - 0.2 && q.y < p.y + p.h - 0.2;
function autoLayout() {
  if (!S.a) return;
  formToCopy(); snap();
  S.copy.offBox = null;
  const keep = S.els.filter(e => e.type === 'image');   // uploaded marks survive a re-layout
  const conts = S.els.filter(e => e.type === 'cont' && !e.auto);   // 사람이 만든 이어쓰기 칸도 유지
  S.els = Engine.buildTemplate(S.a, BRAND.template === 'simpleef' ? S.copy : { ...S.copy, back: Engine.withShop(S.copy.back || '') }, BRAND);
  if (S.safeOv && S.safeOv.faces) { const g = Engine.safe(S.a, BRAND); for (const c of S.a.cols) if (S.safeOv.faces[c.role]) shiftFace(c, faceZone(c, g), faceZone(c)); }
  for (const im of keep) { delete im.rot; delete im.flip; if (flipped()) { im.rot = 180; im.flip = true; } const at = S.els.find(e => e.role === im.role); if (at) { const b = Engine.elBox(at, BRAND); const f = at.rot === 180; im.x = f ? b.x + b.w - im.w : b.x; im.y = f ? b.y : b.y + b.h - im.h; S.els = S.els.filter(e => e !== at); } S.els.push(im); }
  // 문안 상자가 바코드 옆까지 한 칸으로 넓어졌으니, 그 안에 겹치는 예전 이어쓰기 칸은 뺌
  const keepC = conts.filter(c => !S.els.some(f => f.type === 'flow' && f.wrap && overBox(c, f)));
  S.els.push(...keepC);
  setSel([]); render(); inspector(); save();
  const fl = S.els.find(e => e.type === 'flow');
  if (fl && fl._overflow) toast('뒷면 문안이 넘쳐요. 영역을 키우거나 글자를 줄여 주세요', 5000);
}
function applyRec() {
  const back = S.a && S.a.cols.find(c => c.role === 'back');
  const rec = S.els.find(e => e.role === 'recycle');
  if (!S.copy.recycle && rec) S.els = S.els.filter(e => e !== rec);
  if (S.copy.recycle && !rec && back) { const bc = S.els.find(e => e.role === 'barcode'); const b = bc ? Engine.elBox(bc, BRAND) : { x: back.x1, y: cy1(back) - 30, h: 23 }; S.els.push({ id: 'r' + Date.now(), type: 'recycle', role: 'recycle', material: S.copy.material || '종이', sub: S.copy.materialSub || '', subPt: S.copy.materialSubPt || 0, notes: (S.copy.recNotes || []).slice(), ...flipOf(bc), x: flipOf(bc).rot ? b.x + b.w + 3 : S.a.lay ? b.x - 18 : back.x1 - 7 * S.a.W / 100 - 15, y: flipOf(bc).rot ? b.y : b.y + b.h - 15, w: 15, fill: 'black' }); }
}
function syncCopy(noSnap) {
  formToCopy(); if (!noSnap) snap();
  for (const el of S.els) {
    if (el.bind === 'tagline' && !S.copy.tagline) continue;
    if (el.bind) el.text = boundText(el);
    if (el.type === 'barcode') el.code = S.copy.barcode || '';
    if (el.type === 'recycle') { el.material = S.copy.material || '종이'; el.sub = S.copy.materialSub || ''; el.subPt = S.copy.materialSubPt || 0; setNotesOf(el); }
  }
  const back = S.a && S.a.cols.find(c => c.role === 'back');
  applyRec();
  applyFood();
  if (!S.els.some(e => e.role === 'barcode') && back) S.els.push({ id: 'b' + Date.now(), type: 'barcode', role: 'barcode', code: S.copy.barcode, ...flipOf(), x: S.a.lay ? (flipped() ? back.x0 + 5 : back.x1 - 40) : back.x0 + 7 * S.a.W / 100, y: S.a.lay ? back.y0 + 2 : S.a.bot - 7 * S.a.W / 100 - 23.3, scale: 0.9 });
  if (!S.els.some(e => e.role === 'chip')) S.els.push(...Engine.pantoneChip(S.a, BRAND));
  markOff(Object.keys(LIVE_KO).filter(k => k !== 'qty' || BRAND.template !== 'simpleef'));
  render(); inspector(); save();
}
$('bAuto').onclick = async () => { if (!S.els.length || await ask('디자인을 처음부터 다시 앉힐까요? 캔버스에서 손본 내용은 바뀌어요. (올린 바코드·마크 파일은 유지돼요)')) autoLayout(); };
$('bSync').onclick = () => { syncCopy(); toast('문안·바코드·마크를 반영했어요'); };

/* ---------- canvas ---------- */
const cv = $('cv');
let gArt, gCut, gSel;
function fit() {
  // 위 툴바(60px)와 아래 확대 버튼(60px)을 피해서 가운데 맞춤
  const a = S.a, b = a.bbox, m = 8, r = cv.getBoundingClientRect(), T = 60, Bm = 60;
  const cw = b.x1 - b.x0 + 2 * m + 30, ch = b.y1 - b.y0 + 2 * m, aw = Math.max(50, r.width), ah = Math.max(50, r.height - T - Bm);
  const s = Math.min(aw / cw, ah / ch);
  S.vb = { w: r.width / s, h: r.height / s };
  S.vb.x = b.x0 - m - (aw / s - cw) / 2; S.vb.y = b.y0 - m - T / s - (ah / s - ch) / 2;
  setVB();
}
function setVB() { const v = S.vb; if (!v) return; cv.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`); const r = cv.getBoundingClientRect(); $('zPct').textContent = Math.round(r.width / v.w / 3.78 * 100) + '%'; drawSel(); }
function zoom(f, cx, cy) { const v = S.vb; if (!v) return; if (cx == null) { cx = v.x + v.w / 2; cy = v.y + v.h / 2; } v.x = cx - (cx - v.x) * f; v.y = cy - (cy - v.y) * f; v.w *= f; v.h *= f; setVB(); }
$('zIn').onclick = () => zoom(0.8); $('zOut').onclick = () => zoom(1.25); $('zFit').onclick = fit;
window.addEventListener('resize', () => S.a && fit());
const PC = new Map();
function primsOf(el) {
  if (el.type === 'image') return [{ image: el, cmds: [] }];
  const key = JSON.stringify(el, (k, v) => k.startsWith('_') ? undefined : v);
  const c = PC.get(el.id);
  if (c && c.key === key) { Object.assign(el, c.meta); return c.p; }
  const p = Engine.prims(el, BRAND);
  for (const q of p) if (q.cmds && q.cmds.length) q.d = Engine.toD(q.cmds);   // SVG 경로 글자도 같이 기억
  PC.set(el.id, { key, p, meta: { _w: el._w, _h: el._h, _overflow: el._overflow } });
  return p;
}
// 면마다 따로 정한 여백(S.safeOv.faces[role] = {v, h}). 없으면 전체 값
function faceSafe(role) {
  const g = Engine.safe(S.a, BRAND), f = (S.safeOv && S.safeOv.faces && S.safeOv.faces[role]) || {};
  return { v: f.v != null ? f.v : g.v, h: f.h != null ? f.h : g.h };
}
function faceZone(c, m) { const q = m || faceSafe(c.role); return { x0: c.x0 + q.h, y0: cy0(c) + q.v, x1: c.x1 - q.h, y1: cy1(c) - q.v, role: c.role }; }
// 여백이 바뀐 면의 요소를 새 안전 영역에 맞춰 옮김: 위쪽 요소는 위 여백만큼, 아래쪽은 아래 여백만큼, 폭을 채운 글 상자는 폭도 같이 바뀜
function shiftFace(c, oz, nz) {
  const dx0 = nz.x0 - oz.x0, dx1 = nz.x1 - oz.x1, dy0 = nz.y0 - oz.y0, dy1 = nz.y1 - oz.y1;
  if (![dx0, dx1, dy0, dy1].some(d => Math.abs(d) > 0.01)) return;
  const ow = oz.x1 - oz.x0, oh = oz.y1 - oz.y0;
  for (const el of S.els) {
    if (freeEl(el) || el.type === 'cont') continue;
    primsOf(el); const b = Engine.elBox(el, BRAND), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (cx < c.x0 || cx > c.x1 || cy < cy0(c) || cy > cy1(c)) continue;
    const box = el.type === 'flow' || (el.type === 'text' && el.w);
    if (box && Math.max(b.w, el.w || 0) > ow * 0.6) { el.x += dx0; el.w = Math.max(5, el.w + dx1 - dx0); }
    else { const t = (cx - oz.x0) / (ow || 1), d = t < 0.35 ? dx0 : t > 0.65 ? dx1 : (dx0 + dx1) / 2; el.x += d; }
    if (el.after) continue;   // 위 요소를 따라 붙는 글은 render에서 자리 잡음
    if (el.type === 'flow' && b.h > oh * 0.6) { el.y += dy0; el.h = Math.max(5, el.h + dy1 - dy0); }
    else el.y += (cy - oz.y0) < oh / 2 ? dy0 : dy1;
  }
}
// 안전 영역: 각 면 위아래 11mm, 양옆 8mm 안쪽만
function zones() {
  const a = S.a; if (!a) return [];
  const { v: SAFE_V, h: SAFE_H } = Engine.safe(a, BRAND);
  const Z = a.cols.map(c => faceZone(c));
  const F = S.safeOv && S.safeOv.f != null ? S.safeOv.f : null;   // 뚜껑·바닥 판 여백(직접 정했을 때)
  for (const z of [a.lid, a.bottom]) if (z) Z.push({ x0: z.x0 + (F ?? SAFE_H), y0: z.y0 + (F ?? SAFE_V), x1: z.x1 - (F ?? SAFE_H), y1: z.y1 - (F ?? SAFE_V), bottom: !a.lay && z === a.bottom });
  const tf = Engine.topFlapZone(a); if (tf) Z.push(tf);
  return Z.filter(z => z.x1 - z.x0 > 2 && z.y1 - z.y0 > 2);
}
const freeEl = el => el.hidden || el.lock || el.role === 'bg' || el.role === 'chip' || el.role === 'toplogo' || el.layer === 'info';
function zoneFor(b, Z) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  let best = null, bd = 1e9;
  for (const z of Z) { const dx = Math.max(z.x0 - cx, 0, cx - z.x1), dy = Math.max(z.y0 - cy, 0, cy - z.y1), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = z; } }
  return best;
}
// 덩어리(block) 단위로 안전 영역에 맞춤: 같은 덩어리는 같이 옮기고, 넘치면 같은 비율로 줄여 간격을 유지
// 기본 덩어리 = 같은 면에 있는 요소 전부. 직접 옮기거나 크기를 바꾼 요소는 그 선택 묶음이 새 덩어리가 됨
function blkOf(els) { const k = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); for (const el of els) el.blk = k; }
function clampAll() {
  const Z = zones(); if (!Z.length) return;
  const groups = new Map();
  for (const el of S.els) {
    if (freeEl(el)) continue;
    let k = el.blk;
    if (!k) { primsOf(el); k = 'z' + Z.indexOf(zoneFor(Engine.elBox(el, BRAND), Z)); }
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(el);
  }
  for (const [k, els] of groups) {
    els.forEach(primsOf);
    let U = boxOf(els); const z = k[0] === 'z' ? Z[+k.slice(1)] : zoneFor(U, Z); if (!z) continue;
    const zw = z.x1 - z.x0, zh = z.y1 - z.y0;
    if (U.w > zw + 0.01 || U.h > zh + 0.01) {
      // 줄일 때 기준점: 바닥 쪽 묶음은 아랫선, 위쪽 묶음은 윗선에 붙은 채로 줄임
      // 제목 글자는 7pt 밑으로 줄이지 않음 (본문 문안 상자는 따로 6pt 규칙)
      const tmin = S.a && Engine.safe(S.a, BRAND).k < 0.8 ? 0 : Math.max(0, ...els.filter(x => x.type === 'text' && !x.role).map(x => 7 * 25.4 / 72 / x.size));
      const f = Math.max(Math.min(zw / U.w, zh / U.h), Math.min(1, tmin)), foot = U.y + U.h / 2 > (z.y0 + z.y1) / 2;
      const ax = U.x + U.w / 2, ay = foot ? Math.min(U.y + U.h, z.y1) : Math.max(U.y, z.y0);
      for (const el of els) { const b = Engine.elBox(el, BRAND); scaleEl(el, f, ax + (b.x - ax) * f, ay + (b.y - ay) * f); }
      els.forEach(primsOf); U = boxOf(els);
    }
    const dx = U.x < z.x0 ? z.x0 - U.x : U.x + U.w > z.x1 ? z.x1 - U.x - U.w : 0;
    const dy = U.y < z.y0 ? z.y0 - U.y : U.y + U.h > z.y1 ? z.y1 - U.y - U.h : 0;
    if (dx || dy) for (const el of els) { el.x += dx; el.y += dy; }
  }
}
// 분판 미리보기: 판별로 잉크가 얼마나 들어가는지 (진할수록 많이)
const PLATES = { c: ['#00a0e9', 0], m: ['#e4007f', 1], y: ['#f5d800', 2], k: ['#1a1a1a', 3] };
// 별색판: 브랜드 색 중 spot 이름이 있는 것마다 하나씩 ('s:navy', 's:green' …)
const spotKeys = () => Object.keys(BRAND.colors).filter(k => BRAND.colors[k].spot);
function buildSepOpts() {
  const sel = $('sepView'); if (!sel) return;
  const base = [['', '컬러'], ['c', 'C 판'], ['m', 'M 판'], ['y', 'Y 판'], ['k', 'K 판']];
  const sp = spotKeys().map(k => ['s:' + k, BRAND.colors[k].spot.replace(/^PANTONE\s*/, '') + ' 별색판']);
  sel.innerHTML = [...base, ...sp].map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  if (S.sep && !sel.querySelector(`option[value="${S.sep}"]`)) S.sep = null;
  sel.value = S.sep || '';
}
// 화면에 보일 색: 별색은 실제 잉크에 가까운 색(spotHex)
const viewHex = fill => { const c = BRAND.colors[fill] || BRAND.colors.black; return (c.spot && S.spot && c.spotHex) || c.hex; };
function inkHex(fill) {
  const col = BRAND.colors[fill]; if (!S.sep) return viewHex(fill);
  const sk = S.sep.startsWith('s:') ? S.sep.slice(2) : null;
  const [hex, idx] = sk ? [(BRAND.colors[sk] || {}).spotHex || (BRAND.colors[sk] || {}).hex || '#888', -1] : PLATES[S.sep];
  if (fill === 'black' && S.op !== false && S.sep !== 'k') return null;   // 오버프린트: 다른 판을 뚫지 않음
  const spot = !!(col.spot && S.spot);
  // 별색판: 그 별색 자리만 / CMYK 판: 별색 자리는 비움
  const t = idx < 0 ? (fill === sk ? 1 : 0) : (spot ? 0 : col.cmyk[idx]);
  const n = parseInt(hex.slice(1), 16), mix = (v, sh) => Math.round(255 - (255 - ((v >> sh) & 255)) * t);
  return `rgb(${mix(n, 16)},${mix(n, 8)},${mix(n, 0)})`;
}
// 이어쓰기 칸(cont): 번호 순서대로 뒷면 문안의 다음 자리가 됨. 자동 배치가 만든 이어쓰기(moreBase) 다음에 붙음
function syncCont() {
  const flows = S.els.filter(e => e.type === 'flow'); if (!flows.length) return;
  for (const c of S.els) if (c.type === 'cont' && !flows.some(f => f.id === c.of)) c.of = flows[0].id;
  for (const c of S.els) if (c.type === 'cont' && c.fill && !BRAND.colors[c.fill]) c.fill = contFill(c);   /* 브랜드가 바뀌면 그 브랜드 색으로 */
  for (const f of flows) {
    if (f.moreBase === undefined) f.moreBase = f.more || [];
    // 자동 배치가 만든 이어쓰기 자리(옆면 등)도 보통 이어쓰기 칸으로 바꿔서, 옮기고·크기 바꾸고·지울 수 있게 함
    if (f.moreBase.length) {
      const mine = S.els.filter(c => c.type === 'cont' && c.of === f.id), k = f.moreBase.length;
      for (const c of mine) c.n = (c.n || 1) + k;
      f.moreBase.forEach((m, i) => {
        const c = { id: 'ca' + Date.now().toString(36) + i, type: 'cont', of: f.id, n: i + 1, auto: true, x: f.x + m.dx, y: f.y + m.dy, w: m.w, h: m.h, ...(m.fill ? { fill: m.fill } : {}) };
        // 같은 자리의 제품명·로고 등과 겹치면 그 아래로 내림
        for (const e of S.els) {
          if (e.hidden || e === f || e.type === 'cont' || e.role === 'bg' || e.role === 'chip' || e.layer === 'info') continue;
          primsOf(e); const b = Engine.elBox(e, BRAND);
          if (b.x < c.x + c.w && b.x + b.w > c.x && b.y < c.y + c.h && b.y + b.h > c.y) {
            if (b.y + b.h / 2 < c.y + c.h / 2) { const ny = b.y + b.h + 2; c.h -= ny - c.y; c.y = ny; } else c.h = b.y - 2 - c.y;
          }
        }
        if (c.h > 4) S.els.push(c);
      });
      f.moreBase = [];
    }
    const cs = S.els.filter(c => c.type === 'cont' && c.of === f.id && !c.hidden).sort((p, q) => (p.n || 0) - (q.n || 0));
    const m = [...(f.moreBase || []), ...cs.map(c => ({ dx: c.x - f.x, dy: c.y - f.y, w: c.w, h: c.h, ...(c.fill ? { fill: c.fill } : {}) }))];
    if (m.length) f.more = m; else delete f.more;
  }
}
// 문안이 피해 갈 바코드·마크 자리: 바코드를 옮기거나 크기를 바꾸면 글자도 바로 따라 비켜 감
function syncAvoid() {
  for (const f of S.els) if (f.type === 'flow') { if (!f.wrap) { delete f.avoid; continue; } S.els.forEach(e => { if (e.type === 'barcode' || e.type === 'recycle') primsOf(e); }); f.avoid = Engine.flowAvoid(f, S.els, BRAND, Engine.safe(S.a, BRAND).k); }
}
// 피해서 채우기를 켜면: 문안 상자를 같은 면의 바코드·마크 아래 끝까지 늘리고, 안에 들어온 이어쓰기 칸은 합침
function wrapOn(f) {
  f.wrap = true;
  const Z = zones(), z = zoneFor(Engine.elBox(f, BRAND), Z);
  for (const e of S.els) if (!e.hidden && ['barcode', 'recycle', 'food', 'image', 'vec'].includes(e.type)) { const b = Engine.elBox(e, BRAND); if (f.rot === 180) { if (zoneFor(b, Z) === z && b.y < f.y + f.h && b.x < f.x + f.w && b.x + b.w > f.x) { const y = Math.min(f.y, Math.max(z.y0, b.y)); f.h += f.y - y; f.y = y; } } else if (zoneFor(b, Z) === z && b.y + b.h > f.y && b.x < f.x + f.w && b.x + b.w > f.x) f.h = Math.max(f.h, Math.min(z.y1, b.y + b.h) - f.y); }
  f.moreBase = (f.moreBase || []).filter(m => !overBox({ x: f.x + m.dx, y: f.y + m.dy, w: m.w, h: m.h }, f));
  S.els = S.els.filter(c => c.type !== 'cont' || c.of !== f.id || !overBox(c, f));
}
// 문안 글자 줄마다의 자리
const flowRects = e => Engine.textLines(e).map(L => ({ rot: L.rot, x: L.x, y: L.y - L.size * 0.9, w: L.line.reduce((t, q) => t + Engine.runWidth(q.font, q.t, L.size, L.track) + (L.ws || 0) * (q.t.match(/ /g) || []).length, 0), h: L.size * 1.15 })).map(r => r.rot === 180 ? { ...r, x: r.x - r.w, y: r.y + r.h * (1.8 / 1.15 - 1) } : r);
// 이어쓰기 칸 안내 글씨: 문안을 가리지 않게 칸 바깥(위 → 아래 → 옆)에서 가장 덜 겹치는 자리에 놓음. 화면에만 보이고 인쇄되지 않음
function contLabels() {
  const cs = S.els.filter(e => e.type === 'cont' && !e.hidden); if (!cs.length) return '';
  const size = 2.2, gap = 0.8, busy = [];
  for (const e of S.els) {
    if (e.hidden || e.role === 'bg' || e.role === 'chip') continue;
    if (e.type === 'cont') busy.push({ x: e.x, y: e.y, w: e.w, h: e.h });
    else if (e.type === 'flow') busy.push(...flowRects(e));
    else { primsOf(e); busy.push(Engine.elBox(e, BRAND)); }
  }
  let h = '';
  for (const el of cs) {
    const fl = S.els.find(f => f.id === el.of), t = `이어쓰기 ${el.n || 1}${fl && fl._overflow ? ' · 아직 넘침' : ''}`;
    const w = Engine.runWidth('pt-b', t, size, 0) * 1.05, up = el.y - gap - size, dn = el.y + el.h + gap, rx = el.x + el.w - w;
    const spots = [[el.x, up], [rx, up], [el.x, dn], [rx, dn], [el.x + el.w + gap, el.y], [el.x - gap - w, el.y]].map(([x, y]) => ({ x, y, w, h: size }));
    const hit = p => busy.reduce((n, b) => n + Math.max(0, Math.min(p.x + p.w, b.x + b.w) - Math.max(p.x, b.x)) * Math.max(0, Math.min(p.y + p.h, b.y + b.h) - Math.max(p.y, b.y)), 0);
    let best = spots[0], bh = Infinity; for (const p of spots) { const n = hit(p); if (n < bh - 1e-6) { best = p; bh = n; } }
    busy.push(best);
    h += `<text data-contlabel x="${best.x}" y="${best.y + size * 0.88}" font-size="${size}" font-weight="700" fill="#00a0e9" pointer-events="none">${t}</text>`;
  }
  return h;
}
function render() {
  if (!S.g) return;
  cv.innerHTML = `<rect x="0" y="0" width="${S.g.pageW}" height="${S.g.pageH}" fill="#ffffff"/>`;
  gArt = document.createElementNS(NS, 'g'); gCut = document.createElementNS(NS, 'g'); gSel = document.createElementNS(NS, 'g');
  cv.append(gArt, gCut, gSel);
  let h = '';
  for (const el of S.els) if (el.after) { const p = S.els.find(e => e.id === el.after); if (p && !p.hidden) { primsOf(p); if (el.flip && el.rot === 180) { primsOf(el); el.y = p.text ? p.y - (el.gap || 0) - el._h : p.y; } else el.y = p.y + (p.text ? p._h + (el.gap || 0) : 0); } }
  syncCont(); clampAll(); syncAvoid();
  for (const el of S.els) {
    if (el.hidden || (S.glueBlank && el.role === 'bg' && el.panel === 'glue')) continue;
    h += `<g data-id="${esc(el.id)}"${el.lock ? ' data-lock="1"' : ''}>` + (el.clip ? `<clipPath id="cp-${esc(el.id)}"><rect x="${el.clip.x}" y="${el.clip.y}" width="${el.clip.w}" height="${el.clip.h}"/></clipPath><g clip-path="url(#cp-${esc(el.id)})">` : '');
    if (el.type === 'image') h += `<image${el.rot === 180 ? ` transform="rotate(180 ${el.x + el.w / 2} ${el.y + el.h / 2})"` : ''}${S.sep ? ' opacity=".25"' : ''} href="${el.preview}" x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" preserveAspectRatio="none"/>`;
    else for (const p of primsOf(el)) if (p.fill && p.cmds.length) { const c = inkHex(p.fill); if (c) h += `<path d="${p.d || Engine.toD(p.cmds)}" fill="${c}"${p.eo ? ' fill-rule="evenodd"' : ''}/>`; }
    if (el.clip) h += '</g>';
    if (el.type === 'cont') { h += `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" fill="rgba(0,160,233,.06)" stroke="#00a0e9" stroke-width="0.35" stroke-dasharray="1.6 1" vector-effect="non-scaling-stroke"/>`; }
    if (el.type === 'flow') h += `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" fill="transparent" stroke="${el._overflow ? '#f2652a' : 'none'}" stroke-width="0.4" stroke-dasharray="2 1"/>`;
    if (!el.lock) { const b = Engine.elBox(el, BRAND); h += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent"/>`; }
    h += '</g>';
  }
  gArt.innerHTML = h + contLabels();
  if (S.showCut) {
    let c = '';
    for (const s of (S.a.segs || S.g.segs)) {
      const red = s.crease;
      const d = s.t === 'L' ? `M${s.p[0][0]} ${s.p[0][1]}L${s.p[1][0]} ${s.p[1][1]}` : `M${s.p[0][0]} ${s.p[0][1]}C${s.p[1].join(' ')} ${s.p[2].join(' ')} ${s.p[3].join(' ')}`;
      c += `<path d="${d}" fill="none" stroke="${red ? '#e8341c' : '#1650aa'}" stroke-width="0.35"${red ? ' stroke-dasharray="2 1"' : ''} vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    }
    for (const z of zones()) c += `<rect x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" fill="none" stroke="#00a0e9" stroke-width="0.3" stroke-dasharray="1 1.2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    gCut.innerHTML = c;
  }
  drawSel();
  clearTimeout(S._pft); S._pft = setTimeout(() => { try { if (barDup.asked !== S.copy.barcode) findBarDup().then(() => { if (barDup.code) { updPFBadge(); if ($('pf').classList.contains('on')) showPF(); } }); updPFBadge(); if ($('pf').classList.contains('on')) showPF(); } catch (e) { } }, 400);
}
S.sels = [];
function setSel(ids) { S.sels = ids.filter(Boolean); S.sel = S.sels[S.sels.length - 1] || null; }
function selEl() { return S.els.find(e => e.id === S.sel); }
function selEls() { return S.els.filter(e => S.sels.includes(e.id)); }
function boxOf(els) {
  const bs = els.map(el => { primsOf(el); return Engine.elBox(el, BRAND); });
  const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// scale one element by f, its box top-left landing at (tx, ty)
function scaleEl(el, f, tx, ty) {
  delete el.after;
  if (el.type === 'logo') el.w *= f;
  else if (el.type === 'icon') el.s *= f;
  else if (el.type === 'text') { el.size *= f; if (el.w) el.w *= f; }
  else if (el.type === 'barcode') el.scale = Math.max(0.3, Math.min(3, (el.scale || 1) * f));
  else if (el.type === 'recycle') el.w *= f;
  else { el.w *= f; el.h *= f; }
  Engine.prims(el, BRAND);
  const b = Engine.elBox(el, BRAND); el.x += tx - b.x; el.y += ty - b.y;
}
// scale a set: mode 'group' keeps the arrangement (anchor = group top-left or centre), 'each' scales every element in place
function scaleSet(els, f, mode, anchor) {
  const G = boxOf(els), ax = anchor === 'tl' ? G.x : G.x + G.w / 2, ay = anchor === 'tl' ? G.y : G.y + G.h / 2;
  for (const el of els) {
    const b = Engine.elBox(el, BRAND);
    if (mode === 'each') { const cx = b.x + b.w / 2, cy = b.y + b.h / 2; scaleEl(el, f, cx - b.w * f / 2, cy - b.h * f / 2); }
    else scaleEl(el, f, ax + (b.x - ax) * f, ay + (b.y - ay) * f);
  }
}
// 여러 개를 한 덩어리로 돌리기: 묶음 가운데를 축으로 배치를 유지한 채 시계 방향 d° (90 단위)
const ROT90 = ['text', 'logo', 'icon', 'barcode', 'art', 'rect', 'box'], NOROT = ['rect', 'box', 'cont'];   // 90°도 되는 것 / 각도 값 없이 자리·가로세로만 바뀌는 것
const rotOf = els => { const r = [...new Set(els.filter(x => !NOROT.includes(x.type)).map(x => x.rot || 0))]; return r.length > 1 ? null : r[0] || 0; };   // 각도가 서로 다르면 null
function rotateSet(els, d) {
  d = ((d % 360) + 360) % 360; if (!d) return;
  const G = boxOf(els), gx = G.x + G.w / 2, gy = G.y + G.h / 2, c = [1, 0, -1, 0][d / 90], s = [0, 1, 0, -1][d / 90];
  for (const el of els) {
    const b = Engine.elBox(el, BRAND), dx = b.x + b.w / 2 - gx, dy = b.y + b.h / 2 - gy;
    delete el.after;
    if (!NOROT.includes(el.type)) { el.rot = ((el.rot || 0) + d) % 360; if (!el.rot) delete el.rot; }
    else if (d % 180) [el.w, el.h] = [el.h, el.w];
    primsOf(el); const n = Engine.elBox(el, BRAND);
    el.x += gx + dx * c - dy * s - n.x - n.w / 2; el.y += gy + dx * s + dy * c - n.y - n.h / 2;
  }
}
// 고른 것들을 d°만큼 돌림. 이어서 여러 번 돌리면 늘 처음 모습에서 다시 돌려서, 안전 영역에 맞춰 줄었던 크기가 쌓이지 않고 0°로 오면 원래대로 돌아옴
function rotateSel(els, d) {
  const now = () => JSON.stringify(els), m = S._rotMem, more = m && m.after === now();
  const orig = more ? m.orig : now(), turn = ((more ? m.turn : 0) + d + 360) % 360;
  snap();
  if (more) JSON.parse(orig).forEach((o, i) => { for (const k of Object.keys(els[i])) delete els[i][k]; Object.assign(els[i], o); });
  let want = 0;
  if (turn) { blkOf(els); rotateSet(els, turn); want = boxOf(els).w; }
  render(); inspector(); save();
  S._rotMem = { after: now(), orig, turn };
  if (want && boxOf(els).w < want - 0.05) toast('돌린 모양이 안전 영역보다 커서 크기를 줄여 맞췄어요 (되돌리기: ↶)', 3500);
}
function rotBar(els) {
  if (!els.length) return '';
  const r = rotOf(els), all = els.every(x => ROT90.includes(x.type)), o = (v, t, on) => `<option value="${v}"${on ? ' selected' : ''}>${t}</option>`;
  return `<label>회전</label><select id="gRot">` + (r == null ? '<option value="" selected disabled>각도가 서로 달라요</option>' + (all ? [90, 180, 270] : [180]).map(v => o(v, `지금에서 ${v}° 더 돌리기`)).join('') : (all ? [0, 90, 180, 270] : [0, 180]).map(v => o(v, v + '°', v === r)).join('')) + '</select>'
    + (all ? '' : '<p class="note">뒷면 문안·분리배출·식품용 마크·올린 파일이 섞여 있으면 180°만 돌릴 수 있어요.</p>');
}
function snapLines(skip) {
  const a = S.a, X = [], Y = [];
  for (const c of a.cols) X.push(c.x0, c.x1, (c.x0 + c.x1) / 2);
  if (a.lay) for (const c of a.cols) Y.push(c.y0, c.y1, (c.y0 + c.y1) / 2); else Y.push(a.top, a.bot, (a.top + a.bot) / 2);
  for (const z of [a.lid, a.bottom]) if (z) { X.push((z.x0 + z.x1) / 2); Y.push(z.y0, z.y1, (z.y0 + z.y1) / 2); }
  for (const z of zones()) { X.push(z.x0, z.x1); Y.push(z.y0, z.y1); }
  for (const el of S.els) { if (el.lock || el.hidden || skip.has(el.id)) continue; const b = Engine.elBox(el, BRAND); X.push(b.x, b.x + b.w, b.x + b.w / 2); Y.push(b.y, b.y + b.h, b.y + b.h / 2); }
  return { X, Y };
}
function drawSel() {
  if (!gSel) return; gSel.innerHTML = '';
  if (!S.vb) return;
  const px = S.vb.w / cv.getBoundingClientRect().width, els = selEls();
  let h = '';
  for (const el of els) { const b = Engine.elBox(el, BRAND); h += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="#f2652a" stroke-width="${1.5 * px}" stroke-dasharray="${4 * px} ${3 * px}"${el.lock ? ' opacity=".5"' : ''}/>`; }
  const mov = els.filter(e => !e.lock);
  if (mov.length > 1) { const G = boxOf(mov); h += `<rect x="${G.x}" y="${G.y}" width="${G.w}" height="${G.h}" fill="none" stroke="#1f3a93" stroke-width="${1 * px}"/>`; }
  if (mov.length) { const b = mov.length > 1 ? boxOf(mov) : Engine.elBox(mov[0], BRAND); h += `<rect data-h="1" x="${b.x + b.w - 5 * px}" y="${b.y + b.h - 5 * px}" width="${10 * px}" height="${10 * px}" fill="#f2652a" style="cursor:nwse-resize"/>`; }
  if (drag && drag.guides) for (const g of drag.guides) h += g.x != null ? `<line x1="${g.x}" x2="${g.x}" y1="${S.vb.y}" y2="${S.vb.y + S.vb.h}" stroke="#e5007e" stroke-width="${1 * px}"/>` : `<line y1="${g.y}" y2="${g.y}" x1="${S.vb.x}" x2="${S.vb.x + S.vb.w}" stroke="#e5007e" stroke-width="${1 * px}"/>`;
  if (drag && drag.marq) { const m = drag.marq; h += `<rect x="${Math.min(m.x0, m.x1)}" y="${Math.min(m.y0, m.y1)}" width="${Math.abs(m.x1 - m.x0)}" height="${Math.abs(m.y1 - m.y0)}" fill="#f2652a14" stroke="#f2652a" stroke-width="${1 * px}"/>`; }
  gSel.innerHTML = h;
}
const toMM = e => { const r = cv.getBoundingClientRect(); return { x: S.vb.x + (e.clientX - r.left) / r.width * S.vb.w, y: S.vb.y + (e.clientY - r.top) / r.height * S.vb.h }; };
let drag = null, spaceDown = false;
cv.addEventListener('pointerdown', e => {
  if (!S.g) return;
  cv.setPointerCapture(e.pointerId);
  const p = toMM(e), add = e.shiftKey || e.metaKey || e.ctrlKey;
  if (e.button === 1 || e.button === 2 || spaceDown) { drag = { pan: true, sx: e.clientX, sy: e.clientY, vb: { ...S.vb } }; return; }
  if (e.target.dataset && e.target.dataset.h) {
    const mov = selEls().filter(x => !x.lock); snap();
    blkOf(mov);
    if (mov.length > 1) { drag = { gresize: true, p0: p, G: boxOf(mov), orig: JSON.stringify(mov), ids: mov.map(x => x.id) }; return; }
    const el = mov[0]; drag = { resize: true, el, p0: p, o: JSON.parse(JSON.stringify(el)), b: Engine.elBox(el, BRAND) }; return;
  }
  const g = e.target.closest && e.target.closest('g[data-id]');
  const hit = g && S.els.find(x => x.id === g.dataset.id);
  // 더블클릭(같은 요소를 0.4초 안에 두 번): 글자는 그 자리에서 고치기, 문안은 속성 패널 글상자로
  const now = Date.now(), dbl = hit && S._lastDown && S._lastDown.id === hit.id && now - S._lastDown.t < 400;
  S._lastDown = hit ? { id: hit.id, t: now } : null;
  if (dbl && !hit.lock && !e.shiftKey) { S._lastDown = null; e.preventDefault(); setTimeout(() => dblEdit(hit), 60); return; }
  if (!hit || hit.lock) { drag = { marq: { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, lockId: hit ? hit.id : null, add, base: S.sels.slice() }; return; }
  const grp = hit.grp && !e.altKey ? S.els.filter(x => x.grp === hit.grp).map(x => x.id) : [hit.id];
  if (add) { const has = S.sels.includes(hit.id); setSel(has ? S.sels.filter(i => !grp.includes(i)) : [...S.sels, ...grp.filter(i => !S.sels.includes(i))]); drawSel(); inspector(); if (has) return; }
  else if (!S.sels.includes(hit.id)) setSel(grp);
  else { S.sel = hit.id; }
  drawSel(); inspector();
  snap();
  const movers = selEls().filter(x => !x.lock);
  drag = { move: true, p0: p, items: movers.map(x => ({ el: x, x: x.x, y: x.y })), G: movers.length ? boxOf(movers) : null, lines: snapLines(new Set(movers.map(x => x.id))) };
});
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  if (drag.pan) { const r = cv.getBoundingClientRect(); S.vb.x = drag.vb.x - (e.clientX - drag.sx) / r.width * S.vb.w; S.vb.y = drag.vb.y - (e.clientY - drag.sy) / r.height * S.vb.h; setVB(); return; }
  const p = toMM(e);
  if (drag.marq) { drag.marq.x1 = p.x; drag.marq.y1 = p.y; drawSel(); return; }
  const dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
  if (drag.move) {
    // 실제로 옮기기 시작할 때만 선택한 것들을 한 덩어리로 묶음 (그냥 클릭은 배치 덩어리를 안 건드림)
    if (!drag.blked && Math.hypot(dx, dy) > 0.01) { drag.blked = true; blkOf(drag.items.map(i => i.el)); }
    let ddx = dx, ddy = dy; drag.guides = [];
    if (drag.G && !e.altKey && !e.metaKey) {
      const th = 6 * S.vb.w / cv.getBoundingClientRect().width, G = drag.G;
      const cand = (vals, lines) => { let best = null; for (const v of vals) for (const l of lines) { const d = l - v; if (Math.abs(d) < th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, l }; } return best; };
      const sx = cand([G.x + dx, G.x + G.w / 2 + dx, G.x + G.w + dx], drag.lines.X), sy = cand([G.y + dy, G.y + G.h / 2 + dy, G.y + G.h + dy], drag.lines.Y);
      if (sx) { ddx += sx.d; drag.guides.push({ x: sx.l }); } if (sy) { ddy += sy.d; drag.guides.push({ y: sy.l }); }
    }
    for (const it of drag.items) { delete it.el.after; it.el.x = it.x + ddx; it.el.y = it.y + ddy; }
  }
  else if (drag.gresize) {
    const G = drag.G, f = Math.max(0.05, (G.w + dx) / G.w), o = JSON.parse(drag.orig);
    for (const src of o) { const el = S.els.find(x => x.id === src.id); Object.assign(el, src); }
    const els = S.els.filter(x => drag.ids.includes(x.id)); scaleSet(els, f, 'group', 'tl');
  }
  else if (drag.resize) {
    const el = drag.el, o = drag.o, b = drag.b, f = Math.max(0.1, (b.w + dx) / b.w);
    if (el.type === 'logo') el.w = o.w * f;
    else if (el.type === 'icon') el.s = o.s * f;
    else if (el.type === 'text') { if (e.shiftKey || el.rot) { el.size = o.size * f; if (o.w) el.w = o.w * f; } else { el.w = Math.max(3, b.w + dx); } }   /* 글자 상자: 폭만 바뀌고 글자 크기는 그대로 (Shift를 누르고 끌면 글자 크기도 같이) */
    else if (el.type === 'barcode') { if (e.shiftKey) el.hk = Math.max(0.2, Math.min(1.5, (o.hk || 1) * Math.max(0.1, (b.h + dy) / b.h))); else el.scale = Math.max(0.3, Math.min(3, (o.scale || 1) * f)); }   /* 바코드: 끌면 크기 · Shift+끌면 막대 높이만 */
    else if (el.type === 'recycle') el.w = o.w * f;
    else if (el.type === 'image' || el.type === 'vec' || el.type === 'food') { el.w = o.w * f; el.h = o.h * f; }
    else { el.w = Math.max(2, o.w + dx); el.h = Math.max(2, o.h + dy); }
  }
  render();
});
cv.addEventListener('pointerup', () => {
  if (!drag) return;
  if (drag.marq) {
    const m = drag.marq, x0 = Math.min(m.x0, m.x1), x1 = Math.max(m.x0, m.x1), y0 = Math.min(m.y0, m.y1), y1 = Math.max(m.y0, m.y1);
    const px = S.vb.w / cv.getBoundingClientRect().width;
    if (x1 - x0 < 4 * px && y1 - y0 < 4 * px) setSel(drag.add ? drag.base : drag.lockId ? [drag.lockId] : []);
    else {
      const ids = S.els.filter(el => !el.lock && !el.hidden).filter(el => { const b = Engine.elBox(el, BRAND); return b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0; }).map(el => el.id);
      setSel(drag.add ? [...new Set([...drag.base, ...ids])] : ids);
    }
    drag = null; drawSel(); inspector(); return;
  }
  if (drag.move || drag.resize || drag.gresize) { drag = null; render(); inspector(); save(); return; }
  drag = null;
});
cv.addEventListener('contextmenu', e => e.preventDefault());
function dblEdit(hit) {
  setSel([hit.id]); drawSel(); inspector();
  const g = document.querySelector(`#cv g[data-id="${CSS.escape(hit.id)}"]`);
  if (hit.type === 'text' && g) editInline(hit, g);
  else if (hit.type === 'flow') { $('insp').classList.add('on'); const ta = document.querySelector('#insp textarea[data-k="text"]'); if (ta) { ta.focus(); ta.scrollIntoView({ block: 'center' }); } }
}
// 글자 그 자리에서 고치기: Enter = 줄바꿈, ⌘Enter 또는 바깥 클릭 = 적용, Esc = 취소
function editInline(el, g) {
  const r = g.getBoundingClientRect(), ta = document.createElement('textarea'), px = r.height / Math.max(1, (el.text || '').split('\n').length);
  ta.className = 'inl'; ta.value = el.text || '';
  Object.assign(ta.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: Math.max(r.width + 40, 120) + 'px', height: r.height + 16 + 'px', fontSize: Math.max(12, Math.min(40, px * 0.8)) + 'px' });
  document.body.appendChild(ta); ta.focus(); ta.select();
  let done = false;
  const fin = ok => { if (done) return; done = true; if (ok && ta.value !== el.text) { snap(); el.text = ta.value; if (el.bind) { S.copy[el.bind] = ta.value; copyToForm(); } render(); inspector(); save(); } ta.remove(); };
  ta.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') fin(false); if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) fin(true); });
  ta.addEventListener('blur', () => fin(true));
}
cv.addEventListener('wheel', e => { e.preventDefault(); if (!S.vb) return; const p = toMM(e); zoom(e.deltaY > 0 ? 1.1 : 0.9, p.x, p.y); }, { passive: false });
window.addEventListener('keydown', e => {
  const t = e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
  if (e.code === 'Space') { spaceDown = true; return; }
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'v' && S.clip) { e.preventDefault(); paste(); return; }
  if (mod && e.key.toLowerCase() === 'c' && S.sels.length) { e.preventDefault(); copySel(); return; }
  if (e.key === '?' || (e.shiftKey && e.key === '/')) { $('hp').classList.toggle('on'); return; }
  if (e.key === 'Escape') { for (const id of ['hp', 'pj', 'v3d', 'pf']) $(id).classList.remove('on'); }
  if (mod && e.key.toLowerCase() === 'b' && S.sels.length) { e.preventDefault(); const t = selEls().filter(x => x.type === 'text' && !x.lock); if (t.length) { snap(); const on = !t.every(x => x.font === 'pt-b' || x.font === 'pt-k'); for (const x of t) x.font = on ? 'pt-b' : 'pt-m'; render(); inspector(); save(); } return; }
  if (mod && e.key.toLowerCase() === 'g' && S.sels.length) { e.preventDefault(); e.shiftKey ? ungroup() : group(); return; }
  if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(S.els.filter(x => !x.lock && !x.hidden).map(x => x.id)); drawSel(); inspector(); return; }
  const els = selEls().filter(x => !x.lock); if (!S.sels.length) return;
  if (e.key === 'Escape') { setSel([]); drawSel(); inspector(); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dup(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && els.length) { e.preventDefault(); del(); return; }
  const st = e.shiftKey ? 5 : 0.5, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
  if (mv && els.length) { e.preventDefault(); snap(); blkOf(els.filter(x => !x.lock)); for (const el of els) { delete el.after; el.x += mv[0]; el.y += mv[1]; } render(); inspector(); save(); }
});
window.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });

/* ---------- undo ---------- */
function snap() { S.undo.push(JSON.stringify(S.els)); if (S.undo.length > 60) S.undo.shift(); S.redo = []; }
// 되돌리기 한 칸 = 캔버스. 왼쪽 문안·바코드도 함께 바꾼 때는 { els, copy: { 항목: [바꾸기 전, 바꾼 뒤] } }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const stepWith = (els, was) => { const copy = {}; for (const k of new Set([...Object.keys(was), ...Object.keys(S.copy)])) if (!same(was[k], S.copy[k])) copy[k] = [was[k] === undefined ? null : was[k], S.copy[k] === undefined ? null : S.copy[k]]; return `{"els":${els},"copy":${JSON.stringify(copy)}}`; };
// full: 제품이 바뀐 때. 되돌리면 그 뒤에 고친 칸까지 왼쪽 전체가 앞 제품으로 돌아감
function snapCopy(els, was, full) { S.undo.push(full ? `{"els":${els},"full":${JSON.stringify(was)}}` : stepWith(els, was)); if (S.undo.length > 60) S.undo.shift(); S.redo = []; }
function stepBack(from, to) {
  if (!from.length) return;
  const p = JSON.parse(from.pop()), now = JSON.stringify(S.els);
  S.els = Array.isArray(p) ? p : p.els;
  if (Array.isArray(p)) to.push(now);
  else if (p.full) { to.push(`{"els":${now},"full":${JSON.stringify(S.copy)}}`); S.copy = p.full; copyToForm(); }
  else {
    const back = {}; let hit = false;
    for (const [k, [a, b]] of Object.entries(p.copy)) { back[k] = [b, a]; if (same(S.copy[k] === undefined ? null : S.copy[k], b)) { S.copy[k] = a; hit = true; } }   // 그 뒤에 직접 고친 칸은 건드리지 않음
    to.push(`{"els":${now},"copy":${JSON.stringify(back)}}`);
    if (hit) copyToForm();
  }
  render(); inspector(); save();
}
function undo() { stepBack(S.undo, S.redo); }
function redo() { stepBack(S.redo, S.undo); }
$('bUndo').onclick = undo; $('bRedo').onclick = redo;
$('bCut').onclick = () => { S.showCut = !S.showCut; $('bCut').textContent = S.showCut ? '칼선 숨기기' : '칼선 보기'; render(); };
$('bInsp').onclick = () => $('insp').classList.toggle('on');
$('bShowAll').onclick = () => { const h = S.els.filter(x => x.hidden); if (!h.length) return toast('숨긴 요소가 없어요'); snap(); h.forEach(x => delete x.hidden); setSel(h.map(x => x.id)); render(); inspector(); save(); toast(h.length + '개를 다시 보이게 했어요'); };
function copySel() { S.clip = JSON.stringify(selEls().filter(x => !x.lock)); toast('복사했어요 (⌘V로 붙여넣기)'); }
function paste() {
  snap(); const src = JSON.parse(S.clip), gm = {}, ids = [];
  for (const [k, el] of src.entries()) { el.id = 'p' + Date.now() + k; el.x += 5; el.y += 5; delete el.bind; delete el.unb; delete el.role; delete el.after; if (el.grp) el.grp = gm[el.grp] || (gm[el.grp] = 'g' + Date.now() + k); S.els.push(el); ids.push(el.id); }
  blkOf(S.els.filter(x => ids.includes(x.id))); S.clip = JSON.stringify(src); setSel(ids); render(); inspector(); save();
}
function group() { const els = selEls().filter(x => !x.lock); if (els.length < 2) return; snap(); const g = 'g' + Date.now(); for (const el of els) el.grp = g; render(); inspector(); save(); toast('그룹으로 묶었어요 (더블클릭하면 하나만 선택)'); }
function ungroup() { snap(); for (const el of selEls()) delete el.grp; render(); inspector(); save(); toast('그룹을 풀었어요'); }
function dup() { const els = selEls().filter(x => !x.lock); if (!els.length) return; snap(); const ids = els.map((el, k) => { const n = JSON.parse(JSON.stringify(el)); n.id = 'd' + Date.now() + k; n.x += 3; n.y += 3; delete n.lock; delete n.bind; delete n.unb; delete n.role; delete n.after; S.els.push(n); return n.id; }); blkOf(S.els.filter(x => ids.includes(x.id))); setSel(ids); render(); inspector(); save(); }
function del() { snap(); const rm = new Set(selEls().filter(x => !x.lock).map(x => x.id)); S.els = S.els.filter(e => !rm.has(e.id)); setSel([]); render(); inspector(); save(); }

/* ---------- add ---------- */
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
  if (!S.a) return;
  if (b.dataset.add === 'photo') return $('fPhoto').click();
  snap();
  const c = S.a.cols.find(x => x.role === 'front') || S.a.cols[0];
  const cx = (c.x0 + c.x1) / 2, cy = (cy0(c) + cy1(c)) / 2;
  const k = b.dataset.add, id = 'n' + Date.now();
  const P0 = BRAND.template === 'simpleef' ? 'black' : (BRAND.primary || 'navy');
  const el = k === 'text' ? { id, type: 'text', x: cx - 20, y: cy, size: 4, font: 'pt-b', fill: P0, text: '새 텍스트' }
    : k === 'logo' ? (BRAND.logo ? { id, type: 'logo', x: cx - 25, y: cy, w: 50, fill: P0 } : { id, type: 'art', name: 'logo', x: cx - 25, y: cy, w: 50, fill: 'black' })
    : k === 'icon' ? { id, type: 'icon', name: 'kettle', x: cx - 13, y: cy, s: 1, map: {} }
    : k === 'rect' ? { id, type: 'rect', x: cx - 20, y: cy, w: 40, h: 20, fill: 'orange' }
    : k === 'cont' ? (() => { const fl = S.els.find(q => q.type === 'flow'); if (!fl) return null; const n = 1 + Math.max(0, ...S.els.filter(q => q.type === 'cont' && q.of === fl.id).map(q => q.n || 0)); return { id, type: 'cont', of: fl.id, n, x: cx - 15, y: cy, w: 30, h: 20 }; })()
    : { id, type: 'box', x: cx - 15, y: cy, w: 30, h: 20, label: '표시 영역', stroke: 'black' };
  if (!el) return toast('뒷면 문안 영역이 있어야 이어쓰기 칸을 만들 수 있어요');
  if (el.type === 'cont') el.fill = contFill(el);
  S.els.push(el); setSel([id]); render(); inspector(); save();
  if (el.type === 'cont') toast('뒷면 문안이 넘치면 이 칸으로 이어져요. 끌어서 빈 곳에 놓고 크기를 맞춰 주세요', 5000);
});
// 이어쓰기 칸 글자색: 놓인 바탕이 어두우면 흰색, 아니면 문안 색
function contFill(c) {
  const fl = S.els.find(q => q.id === c.of), cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  const bg = [...S.els].reverse().find(q => q.role === 'bg' && cx >= q.x && cx <= q.x + q.w && cy >= q.y && cy <= q.y + q.h);
  if (!bg) return fl ? fl.fill : 'navy';
  const hex = (BRAND.colors[bg.fill] || {}).hex || '#fff', n = parseInt(hex.slice(1), 16), lum = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  return lum < 110 ? 'white' : (fl ? fl.fill : 'black');
}

/* ---------- inspector ---------- */
const FONTS = { 'pt-k': 'Pretendard Black', 'pt-b': 'Pretendard Bold', 'pt-s': 'Pretendard SemiBold', 'pt-m': 'Pretendard Medium', 'pt-r': 'Pretendard Regular' };
const WEIGHTS = [['pt-r', '레귤러'], ['pt-m', '미디엄'], ['pt-s', '세미볼드'], ['pt-b', '볼드'], ['pt-k', '블랙']];
const weightBar = cur => `<label>굵기</label><div class="row wb">${WEIGHTS.map(([k, v]) => `<button class="btn alt${cur === k ? ' on' : ''}" data-wt="${k}" style="${cur === k ? 'background:#1f3a93;color:#fff' : ''}">${v}</button>`).join('')}</div>`;
const NAMES = { vec: '올린 EPS', bg: '배경 면', chip: '팬톤 표기', text: '텍스트', logo: '로고', icon: '아이콘', rect: '사각형', flow: '뒷면 문안 영역', cont: '이어쓰기 칸', box: '표시 영역', barcode: '바코드', food: '식품용 마크', recycle: '분리배출 표시', image: '올린 파일' };
// 공식 분리배출 표시 목록 (환경부 도안). 순서: 자주 쓰는 것부터
const MATS = ['종이', '일반팩', '멸균팩', '유리', '무색페트', '무색페트-바이오', ...['PET', 'HDPE', 'LDPE', 'PP', 'PS', 'OTHER', '바이오PET', '바이오HDPE', '바이오LDPE', '바이오PP', '바이오PS'].flatMap(s => ['플라스틱-' + s]), ...['PET', 'HDPE', 'LDPE', 'PP', 'PS', 'OTHER', '바이오PET', '바이오HDPE', '바이오LDPE', '바이오PP', '바이오PS'].map(s => '비닐류-' + s), '캔류-철', '캔류-알미늄', '도포첩합'];
const matLabel = k => k === '도포첩합' ? '도포·첩합 (재활용 어려움)' : k.replace('-', ' ');
const matOpts = cur => MATS.map(m => `<option value="${m}"${cur === m ? ' selected' : ''}>${matLabel(m)}</option>`).join('');
// 목록은 시작할 때 바로 채움 (저장된 작업을 불러오는 경우에도 비어 있지 않게)
if (!$('cMat').options.length) $('cMat').innerHTML = matOpts(Engine.recKey(S.copy.material, S.copy.materialSub, BRAND) || '종이');
function normMat(o, mk = 'material', sk = 'sub') { if (MATS.includes(o[mk])) return; const k = Engine.recKey(o[mk], o[sk], BRAND); if (k) { if (k !== o[mk] && k.includes('-')) o[sk] = ''; o[mk] = k; } }
function sw(key, cur) { return `<div class="sw" data-k="${key}">${Object.entries(BRAND.colors).map(([n, c]) => `<button title="${n}" data-v="${n}" class="${cur === n ? 'on' : ''}" style="background:${c.hex}"></button>`).join('')}</div>`; }
function num(k, v, lab, step) { return `<label>${lab}</label><input type="number" data-k="${k}" step="${step || 0.1}" value="${step === 1 ? Math.round(+v || 0) : (+v || 0).toFixed(2)}">`; }
const ALIGN = [['l', '왼쪽', 'M3 2v12M6 5h8M6 11h5'], ['ch', '가로 가운데', 'M8 2v12M4 5h8M5 11h6'], ['r', '오른쪽', 'M13 2v12M2 5h8M5 11h5'], ['t', '위', 'M2 3h12M5 6v8M11 6v5'], ['cv', '세로 가운데', 'M2 8h12M5 4v8M11 5v6'], ['b', '아래', 'M2 13h12M5 2v8M11 5v5']];
function alignBar(multi) {
  return `<label>${multi ? '선택한 요소끼리 정렬' : '면 기준 정렬'}</label><div class="abar">${ALIGN.map(([k, t, d]) => `<button data-al="${k}" title="${t} 정렬" aria-label="${t} 정렬"><svg viewBox="0 0 16 16"><path d="${d}"/></svg></button>`).join('')}` +
    (multi ? `<button data-al="dh" title="가로 간격 균등" aria-label="가로 간격 균등"><svg viewBox="0 0 16 16"><path d="M2 3v10M14 3v10M6 6h4v4H6z"/></svg></button><button data-al="dv" title="세로 간격 균등" aria-label="세로 간격 균등"><svg viewBox="0 0 16 16"><path d="M3 2h10M3 14h10M6 6h4v4H6z"/></svg></button>` : '') + '</div>';
}
function panelOf(b) { const z = zoneFor(b, zones()); return z || panelRaw(b); }
function panelRaw(b) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, a = S.a;
  for (const z of [a.lid, a.bottom]) if (z && cx >= z.x0 && cx <= z.x1 && cy >= z.y0 && cy <= z.y1) return { x0: z.x0, x1: z.x1, y0: z.y0, y1: z.y1 };
  const c = a.cols.find(c => cx >= c.x0 && cx <= c.x1 && (!a.lay || (cy >= c.y0 && cy <= c.y1)));
  return c ? { x0: c.x0, x1: c.x1, y0: cy0(c), y1: cy1(c) } : { x0: a.bbox.x0, x1: a.bbox.x1, y0: a.top, y1: a.bot };
}
function doAlign(k) {
  const els = selEls().filter(x => !x.lock); if (!els.length) return;
  snap();
  const bs = els.map(el => ({ el, b: Engine.elBox(el, BRAND) }));
  let R;
  if (els.length === 1) R = panelOf(bs[0].b);
  else R = { x0: Math.min(...bs.map(o => o.b.x)), x1: Math.max(...bs.map(o => o.b.x + o.b.w)), y0: Math.min(...bs.map(o => o.b.y)), y1: Math.max(...bs.map(o => o.b.y + o.b.h)) };
  const mv = (o, dx, dy) => { delete o.el.after; o.el.x += dx; o.el.y += dy; };
  if (k === 'dh' || k === 'dv') {
    const h = k === 'dh', s = bs.slice().sort((p, q) => h ? p.b.x - q.b.x : p.b.y - q.b.y);
    const tot = s.reduce((t, o) => t + (h ? o.b.w : o.b.h), 0), span = h ? R.x1 - R.x0 : R.y1 - R.y0, gap = (span - tot) / (s.length - 1);
    let pos = h ? R.x0 : R.y0;
    for (const o of s) { if (h) mv(o, pos - o.b.x, 0); else mv(o, 0, pos - o.b.y); pos += (h ? o.b.w : o.b.h) + gap; }
  } else for (const o of bs) {
    const b = o.b;
    if (k === 'l') mv(o, R.x0 - b.x, 0); if (k === 'r') mv(o, R.x1 - b.x - b.w, 0); if (k === 'ch') mv(o, (R.x0 + R.x1) / 2 - b.x - b.w / 2, 0);
    if (k === 't') mv(o, 0, R.y0 - b.y); if (k === 'b') mv(o, 0, R.y1 - b.y - b.h); if (k === 'cv') mv(o, 0, (R.y0 + R.y1) / 2 - b.y - b.h / 2);
  }
  render(); inspector(); save();
}
function bindAlign(box) { box.querySelectorAll('[data-al]').forEach(b => b.onclick = () => doAlign(b.dataset.al)); }
function inspector() {
  const box = $('insp'), el = selEl();
  if (S.sels.length > 1) {
    const els = selEls(), mov = els.filter(x => !x.lock), G = mov.length ? boxOf(mov) : { w: 0, h: 0 };
    const grouped = mov.length > 1 && mov.every(x => x.grp && x.grp === mov[0].grp);
    box.innerHTML = `<h2 class="ih">${els.length}개 선택${grouped ? ' <span class="note">· 그룹</span>' : ''}</h2><p class="note">⇧+클릭으로 더하거나 빼요 · 빈 곳 끌기로 범위 선택 · 오른쪽 아래 점을 끌면 같이 커지고 작아져요.</p>`
      + rotBar(mov) + `<label>크기 조절</label><div class="row"><div><label>가로 mm</label><input type="number" id="gW" step="0.5" value="${G.w.toFixed(1)}"></div><div><label>세로 mm</label><input type="number" id="gH" step="0.5" value="${G.h.toFixed(1)}"></div></div>`
      + `<div class="row" style="margin-top:6px"><button class="btn alt" data-sc="0.9">−10%</button><button class="btn alt" data-sc="0.95">−5%</button><button class="btn alt" data-sc="1.05">+5%</button><button class="btn alt" data-sc="1.1">+10%</button></div>`
      + `<label class="chk"><input type="checkbox" id="scEach"${S.scEach ? ' checked' : ''}> 각자 제자리에서 크기 바꾸기 <span class="note">(끄면 배치를 유지한 채 묶음으로)</span></label>`
      + alignBar(true) + `<label>색 (한꺼번에)</label>${sw('fill', '')}` + (els.some(x => x.type === 'text') ? weightBar('') : '')
      + `<div class="row" style="margin-top:12px"><button class="btn alt" data-act="${grouped ? 'ungroup' : 'group'}">${grouped ? '그룹 풀기 ⇧⌘G' : '그룹 묶기 ⌘G'}</button><button class="btn alt" data-act="lock">잠그기</button></div>`
      + `<div class="row" style="margin-top:6px"><button class="btn alt" data-act="dup">복제</button><button class="btn alt" data-act="del">삭제</button></div>`;
    bindAlign(box);
    box.querySelector('.sw').querySelectorAll('button').forEach(b => b.onclick = () => { snap(); for (const x of els) { if (['text', 'logo', 'rect', 'flow', 'recycle', 'vec', 'food'].includes(x.type) && !x.lock) x.fill = b.dataset.v; } render(); save(); });
    const mode = () => (S.scEach ? 'each' : 'group');
    $('scEach').onchange = e => { S.scEach = e.target.checked; };
    box.querySelectorAll('[data-wt]').forEach(b => b.onclick = () => { snap(); for (const x of mov) if (x.type === 'text') x.font = b.dataset.wt; render(); inspector(); save(); });
    box.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { snap(); blkOf(mov); scaleSet(mov, +b.dataset.sc, mode(), 'c'); render(); inspector(); save(); });
    if ($('gRot')) $('gRot').onchange = e => { const v = +e.target.value, r = rotOf(mov); rotateSel(mov, r == null ? v : v - r); };
    const setWH = (v, k) => { if (!(v > 0)) return; snap(); scaleSet(mov, v / (k === 'w' ? G.w : G.h), mode(), 'tl'); render(); inspector(); save(); };
    $('gW').onchange = e => setWH(parseFloat(e.target.value), 'w'); $('gH').onchange = e => setWH(parseFloat(e.target.value), 'h');
    const act = { dup, del, group, ungroup, lock: () => { snap(); for (const x of mov) { x.lock = true; x.ulock = true; } setSel([]); render(); inspector(); save(); toast('잠갔어요. 잠긴 요소를 누르면 풀 수 있어요'); } };
    box.querySelectorAll('[data-act]').forEach(b => b.onclick = () => act[b.dataset.act]());
    return;
  }
  if (!el) { box.innerHTML = '<p class="note">요소를 누르면 여기서 고칠 수 있어요.<br>· Shift(⇧)+클릭: 여러 개 선택 · 빈 곳 끌기: 범위 선택 · ⌘A: 전체 선택<br>· 화면 이동: 스페이스바+끌기 또는 오른쪽 버튼 끌기 · 휠: 확대/축소<br>· 방향키 0.5mm(⇧ 5mm) · Delete 삭제 · ⌘D 복제 · ⌘C/⌘V 복사·붙여넣기 · 글자 더블클릭 = 그 자리에서 고치기 · ⌘B 굵게 · ⌘G 그룹(⌥클릭으로 하나만) · ⌘Z 되돌리기<br>· 끌 때 면 가장자리·가운데와 다른 요소에 자석처럼 붙어요 (⌥를 누르면 끔)</p>'; return; }
  const kind = el.role === 'bg' ? 'bg' : el.role === 'chip' ? 'chip' : el.type;
  let h = `<h2 class="ih">${NAMES[kind]}${el.bind ? ' <span class="note">· 문안 연결됨</span>' : ''}</h2>`;
  if (el.type === 'text') h += `<label>내용</label><textarea data-k="text">${esc(el.text)}</textarea><label>글꼴</label><select data-k="font">${Object.entries(FONTS).map(([k, v]) => `<option value="${k}"${el.font === k ? ' selected' : ''}>${v}</option>`).join('')}</select>` + weightBar(el.font) + num('sizePt', el.size / 25.4 * 72, '크기 (pt)', 0.5) + `<label>정렬</label><select data-k="align">${[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']].map(([k, v]) => `<option value="${k}"${(el.align || 'left') === k ? ' selected' : ''}>${v}</option>`).join('')}</select>` + num('track', el.track || 0, '자간 (1/1000em · 음수 = 좁게)', 5) + num('lh', el.lh || 1.3, '행간 (글자 크기의 몇 배 · 기본 1.3)', 0.05) + num('w', el.w || 0, '줄바꿈 너비 mm (0 = 안 바꿈)');
  if (el.type === 'cont') { const fl = S.els.find(f => f.id === el.of); h += num('n', el.n || 1, '이어지는 순서 (1 = 뒷면 다음 첫 칸)', 1) + num('w', el.w, '너비 mm') + num('h', el.h, '높이 mm') + `<label>글자색</label>${sw('fill', el.fill || (fl && fl.fill) || 'navy')}<p class="note">뒷면 문안이 다 안 들어가면 넘친 내용이 순서대로 이 칸에 이어져요. 글자 크기·자간·행간은 뒷면 문안과 같아요. 칸 자체는 인쇄되지 않아요.${fl && fl._overflow ? ' <b>아직 넘쳐요 — 칸을 키우거나 하나 더 만들어 주세요.</b>' : ''}</p>`; }
  if (el.type === 'flow') h += `<label>문안 <span class="note">## 제목 · 1. 항목 · [키] 값</span></label><textarea data-k="text" style="min-height:220px">${esc(el.text)}</textarea><div class="autoRow"><label class="chk"><input type="checkbox" data-k="auto"${el.auto ? ' checked' : ''}> 영역에 맞게 글자 크기 자동</label><button type="button" class="btn alt boldBtn" id="bBold" title="문안을 드래그한 뒤 누르면 굵게, 다시 누르면 원래대로 (Ctrl/⌘+B)"><b>B</b> 볼드</button></div><div class="itemsRow"><span>항목 정렬</span><div class="seg"><button type="button" data-items="lines" class="${el.items === 'lines' ? 'on' : ''}" title="1. 2. 3.을 한 줄씩">한 줄씩</button><button type="button" data-items="join" class="${el.items === 'join' ? 'on' : ''}" title="1. 2. 3. 번호 항목과 [제품명] 같은 항목을 한 문단으로 이어 붙여 씀">이어 쓰기</button></div></div><label class="chk"><input type="checkbox" data-k="wrap"${el.wrap ? ' checked' : ''}> 바코드·마크를 피해서 글자 채우기</label><label class="chk"><input type="checkbox" data-k="fit"${(el.wrap ? el.fit !== false : el.fit === true) ? ' checked' : ''}> 벌어지지 않게 줄마다 자간 자동 맞춤</label>` + num('sizePt', (el.size || 0) / 25.4 * 72, `크기 (pt) · 자동일 땐 ${el.floor != null ? (Math.round(el.floor * 72 / 25.4 * 10) / 10) : 6}pt까지만 줄어요 · 직접 넣으면 더 작게도 돼요` + (el.more && el.more.length ? ' · 넘치면 왼쪽 옆면으로 이어져요' : ''), 0.5) + num('track', Engine.flowTrack(el), '자간 (1/1000em · 음수 = 좁게)', 5) + num('lh', el.lh || 1.45, '행간 (글자 크기의 몇 배 · 기본 1.45)', 0.05) + num('cols', el.cols || 1, '단 수', 1) + num('w', el.w, '너비 mm') + num('h', el.h, '높이 mm') + (el._overflow ? '<div class="warn">문안이 영역을 넘쳐요. 영역을 키우거나, ＋추가 › 이어쓰기 칸으로 넘친 내용을 다른 곳에 이어 주세요.</div>' : '');
  if (el.type === 'logo') h += num('w', el.w, '로고 너비 mm');
  if (el.type === 'icon') h += `<label>아이콘</label><div class="icgrid">${Object.keys(BRAND.icons).map(n => `<button data-icon="${n}" class="${el.name === n ? 'on' : ''}" title="${n}">${iconSvg(n)}</button>`).join('')}</div>` + num('s', el.s, '크기 배율') + `<label>네이비 부분 색</label>${sw('map.navy', (el.map || {}).navy || 'navy')}<label>오렌지 부분 색</label>${sw('map.orange', (el.map || {}).orange || 'orange')}`;
  if (el.type === 'barcode') h += `<label>바코드 번호 (EAN-13)</label><input type="text" data-k="code" value="${esc(el.code || '')}" inputmode="numeric">` + num('scale', el.scale || 1, '배율 (1.0 = 37.3×25.9mm · 0.8 아래는 스캔이 안 될 수 있어요)', 0.05) + num('hk', el.hk || 1, '막대 높이 (1.0 = 100% · Shift+끌기로도 조절)', 0.05) + '<p class="note">인쇄소·유통사 기준 배율을 확인해 주세요. 바코드 파일이 따로 있으면 왼쪽 ‘바코드 파일 올리기’로 바꿀 수 있어요.</p>' + (S.a && S.a.bottom ? '<div class="row" style="margin-top:8px"><button class="btn alt" data-act="barBottom">바닥면으로 옮기기</button></div><p class="note">바닥 판 한가운데에 맞춰 넣어요. 바닥면 여백은 1단계 ‘안전 여백’의 뚜껑·바닥 칸에서 줄일 수 있어요. 인쇄소에 바닥 바코드가 되는지 꼭 확인해 주세요.</p>' : '');
  if (el.type === 'recycle') h += `<label>재질</label><select data-k="material">${matOpts(Engine.recKey(el.material, '', BRAND) || el.material)}</select><label>세부 표기 (도안 아래, 쉼표로 줄바꿈 예: PP,PE)</label><input type="text" data-k="sub" value="${esc(el.sub || '')}"><label>세부 표기 글자 크기 pt (비우면 자동 ${(el.w * 0.15 * 72 / 25.4).toFixed(1)}pt)</label><input type="number" data-k="subPt" step="0.5" min="0" value="${el.subPt > 0 ? el.subPt : ''}" placeholder="자동">` + num('w', el.w, '크기 mm') + `<label>색</label>${sw('fill', el.fill || 'black')}<label>도안 밑에 넣을 글</label><div class="recNotes">${recNoteBtns()}</div><p class="note">환경부 공식 분리배출 표시 도안이에요. 기본 검정 K100%로 찍혀요.</p>`;
  if (el.type === 'vec') h += num('w', el.w, '너비 mm') + `<p class="note">${esc(el.label || '')} EPS · 벡터로 들어가요.</p>`;
  if (el.type === 'image') h += num('w', el.w, '너비 mm') + `<p class="note">${esc(el.label || '')} 파일 · 비율은 유지돼요. PDF·AI 파일은 인쇄용 PDF에 벡터 그대로 들어가요.</p>`;
  if (el.type === 'rect' || el.type === 'box') h += num('w', el.w, '너비 mm') + num('h', el.h, '높이 mm');
  if (el.type === 'box') h += `<label>표시 이름</label><input type="text" data-k="label" value="${esc(el.label || '')}">`;
  if (['text', 'logo', 'rect', 'flow'].includes(el.type)) h += `<label>색</label>${sw('fill', el.fill)}`;
  if (!el.lock) h += num('x', el.x, 'X 위치 mm') + num('y', el.y, 'Y 위치 mm');
  if (['text', 'logo', 'icon', 'barcode', 'art'].includes(el.type)) h += `<label>회전</label><select data-k="rot">${[0, 90, 180, 270].map(r => `<option value="${r}"${(el.rot || 0) === r ? ' selected' : ''}>${r}°</option>`).join('')}</select>`;
  if (['flow', 'recycle', 'food', 'vec', 'image'].includes(el.type)) h += `<label>회전</label><select data-k="rot">${[0, 180].map(r => `<option value="${r}"${(el.rot || 0) === r ? ' selected' : ''}>${r}°</option>`).join('')}</select>`;
  if (!el.lock) { const b = Engine.elBox(el, BRAND); h += `<div class="row"><div><label>가로 mm</label><input type="number" id="sW" step="0.5" value="${b.w.toFixed(1)}"></div><div><label>세로 mm</label><input type="number" id="sH" step="0.5" value="${b.h.toFixed(1)}"></div></div><div class="row" style="margin-top:6px"><button class="btn alt" data-sc="0.9">−10%</button><button class="btn alt" data-sc="0.95">−5%</button><button class="btn alt" data-sc="1.05">+5%</button><button class="btn alt" data-sc="1.1">+10%</button></div>`; }
  if (!el.lock) h += alignBar(false);
  h += `<div class="row" style="margin-top:12px"><button class="btn alt" data-act="front">맨 앞으로</button><button class="btn alt" data-act="back">맨 뒤로</button></div><div class="row" style="margin-top:6px">${el.lock ? '' : '<button class="btn alt" data-act="dup">복제</button><button class="btn alt" data-act="del">삭제</button>'}</div>`
    + `<div class="row" style="margin-top:6px">${el.ulock ? '<button class="btn alt" data-act="unlock">잠금 풀기</button>' : el.lock ? '' : '<button class="btn alt" data-act="lock">잠그기</button>'}${el.lock && !el.ulock ? '' : '<button class="btn alt" data-act="hide">숨기기</button>'}${el.grp ? '<button class="btn alt" data-act="ungroup">그룹 풀기</button>' : ''}</div>`;
  box.innerHTML = h;
  bindRecNotes(box);
  box.querySelectorAll('[data-k]').forEach(inp => {
    if (inp.classList.contains('sw')) { inp.querySelectorAll('button').forEach(b => b.onclick = () => { snap(); setK(el, inp.dataset.k, b.dataset.v); render(); inspector(); save(); }); return; }
    const ev = inp.tagName === 'TEXTAREA' || inp.type === 'text' ? 'input' : 'change';
    inp.addEventListener('focus', () => snap(), { once: true });
    inp.addEventListener(ev, () => {
      const k = inp.dataset.k; let v = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' || k === 'rot' ? parseFloat(inp.value) || 0 : inp.value;
      if (k === 'sizePt') { if (el.type === 'flow') el.auto = false; if (v < 1) v = 1; /* 직접 넣은 크기는 그대로(최소 1pt). 자동 맞춤일 때만 최소 크기를 지킴 */ setK(el, 'size', v * 25.4 / 72); render(); save(); if (ev === 'change') inspector(); return; }
      if (k === 'wrap' && v) { wrapOn(el); render(); inspector(); save(); return; }
      if (k === 'text' && el.bind) { el.unb = el.bind; delete el.bind; }   // unb: 원래 어느 칸의 글이었는지
      if (k === 'w' && el.type === 'text' && !v) v = undefined;
      if (k === 'w' && (el.type === 'image' || el.type === 'vec')) el.h = v * (el.h / el.w);
      if (k === 'code') { S.copy.barcode = v; S.copy.barWhy = ''; $('cBar').value = v; barState(); }
      setK(el, k, v); render(); save();
      if (inp.type !== 'textarea' && ev === 'change') inspector();
    });
  });
  document.querySelectorAll('#insp [data-items]').forEach(b => b.onclick = () => {
    const el = selEl(); if (!el) return; snap();
    el.items = el.items === b.dataset.items ? undefined : b.dataset.items; if (!el.items) delete el.items;
    render(); inspector(); save();
    toast(el.items === 'lines' ? '번호 항목을 한 줄씩 정렬했어요' : el.items === 'join' ? '항목을 이어 붙였어요' : '입력한 그대로 돌아왔어요');
  });
  if ($('bBold')) {
    const ta = box.querySelector('textarea[data-k="text"]');
    $('bBold').onmousedown = e => e.preventDefault();   // 버튼을 눌러도 드래그한 선택이 풀리지 않게
    $('bBold').onclick = () => boldSel(ta);
    ta.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === 'KeyB') { e.preventDefault(); boldSel(ta); } });
  }
  bindAlign(box);
  box.querySelectorAll('[data-wt]').forEach(b => b.onclick = () => { snap(); el.font = b.dataset.wt; render(); inspector(); save(); });
  box.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { snap(); blkOf([el]); scaleSet([el], +b.dataset.sc, 'each'); render(); inspector(); save(); });
  for (const [id, k] of [['sW', 'w'], ['sH', 'h']]) { const inp = $(id); if (inp) inp.onchange = () => { const v = parseFloat(inp.value), b = Engine.elBox(el, BRAND); if (v > 0) { snap(); scaleSet([el], v / (k === 'w' ? b.w : b.h), 'group', 'tl'); render(); inspector(); save(); } }; }
  box.querySelectorAll('[data-icon]').forEach(b => b.onclick = () => { snap(); el.name = b.dataset.icon; render(); inspector(); save(); });
  box.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === 'dup') return dup(); if (a === 'del') return del(); if (a === 'ungroup') return ungroup();
    if (a === 'lock') { snap(); el.lock = true; el.ulock = true; render(); inspector(); save(); return; }
    if (a === 'unlock') { snap(); delete el.lock; delete el.ulock; render(); inspector(); save(); return; }
    if (a === 'barBottom') { snap(); barToBottom(el); render(); inspector(); save(); toast('바코드를 바닥면으로 옮겼어요 (되돌리기: ↶)'); return; }
    if (a === 'hide') { snap(); el.hidden = true; setSel([]); render(); inspector(); save(); toast('숨겼어요. 툴바의 ‘숨긴 요소 보이기’로 다시 보여요'); return; }
    snap(); const i = S.els.indexOf(el); S.els.splice(i, 1);
    if (a === 'front') S.els.push(el); else { const k = S.els.findIndex(e => !e.lock); S.els.splice(Math.max(0, k), 0, el); }
    render(); save();
  });
}
// 바코드를 바닥 판 가운데로: 판 안(바닥 여백 반영)에 들어가게 배율·막대 높이를 맞춤
function barToBottom(el) {
  const z = zones().find(q => q.bottom); if (!z) return;
  const zw = z.x1 - z.x0, zh = z.y1 - z.y0;
  delete el.rot; el.blk = 'BTM' + Date.now();
  el.scale = Math.max(0.8, Math.min(1, zw / 37.29));
  const fullH = (3.08 + 22.85) * el.scale; el.hk = fullH > zh ? Math.max(0.35, (zh / el.scale - 3.08) / 22.85) : 1;
  const b = Engine.elBox(el, BRAND); el.x = (z.x0 + z.x1) / 2 - b.w / 2; el.y = (z.y0 + z.y1) / 2 - b.h / 2;
}
// 뒷면 문안에서 드래그한 글자를 굵게/원래대로 (문안에는 **글자** 로 적힘)
function boldSel(ta) {
  const a = ta.selectionStart, b = ta.selectionEnd;
  if (a === b) { ta.focus(); return toast('굵게 할 글자를 문안 칸에서 먼저 드래그해 주세요'); }
  const r = Engine.toggleBold(ta.value, a, b);
  if (!r) { ta.focus(); return toast('제목과 [항목 이름]은 원래 굵게 나와요. 다른 글자를 골라 주세요'); }
  snap(); ta.focus();
  ta.setSelectionRange(r.from, r.to);
  // insertText: 칸 안에서 Ctrl+Z로도 되돌릴 수 있음 (input 이벤트가 나서 화면도 같이 바뀜)
  if (!document.execCommand('insertText', false, r.text)) { ta.setRangeText(r.text, r.from, r.to); ta.dispatchEvent(new Event('input', { bubbles: true })); }
  ta.setSelectionRange(r.selStart, r.selEnd);
}
function setK(el, k, v) { if (k.startsWith('map.')) { el.map = el.map || {}; el.map[k.slice(4)] = v; } else if (v === undefined) delete el[k]; else el[k] = v; }
function iconSvg(n) { return `<svg viewBox="-2 -28 30 30">${BRAND.icons[n].map(p => `<path d="${p.d}" fill="${BRAND.colors[p.c].hex}"${p.eo ? ' fill-rule="evenodd"' : ''}/>`).join('')}</svg>`; }

/* ---------- export ---------- */
async function download(filename, data, type) {
  if (IN_CLAUDE) {
    const d = await cuse('downloads');
    if (d) { try { await d.save({ filename, data: data instanceof Blob ? data : new Blob([data], { type }) }); toast('저장했어요: ' + filename); } catch (e) { if (e.code !== 'declined') toast('저장하지 못했어요: ' + (e.message || e.code)); } return; }
  }
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000); toast('저장했어요: ' + filename);
}
// 파일 이름: [날짜]_[브랜드]_[제품명]_[종류]  예) 261222_아케이바이_욕실코너선반_인쇄.pdf
const fileName = kind => {
  const d = new Date(), ds = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const nm = String(S.copy.nameKo || '제품명').replace(BRAND.nameKo || '아케이바이', '').replace(/[^\w가-힣.-]/g, '') || '제품명';
  return `${ds}_${BRAND.nameKo || '아케이바이'}_${nm}_${kind}`;
};
const baseName = () => fileName('단상자');
// 글자 그대로 내보낼 때 쓰는 Pretendard TTF (OTF와 글자 모양·폭이 같음). 같은 폴더 → 없으면 jsDelivr
const TTF = { 'pt-r': 'Pretendard-Regular.ttf', 'pt-m': 'Pretendard-Medium.ttf', 'pt-s': 'Pretendard-SemiBold.ttf', 'pt-b': 'Pretendard-Bold.ttf', 'pt-k': 'Pretendard-Black.ttf' };
let TTF_CACHE = null;
async function liveFonts() {
  if (TTF_CACHE) return TTF_CACHE;
  const get = async f => {
    for (const u of ['fonts/' + f, 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/public/static/alternative/' + f]) {
      try { const r = await fetch(u); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch (e) { }
    }
    throw new Error('font ' + f);
  };
  const out = {}; await Promise.all(Object.entries(TTF).map(async ([k, f]) => { out[k] = await get(f); }));
  return (TTF_CACHE = out);
}
// ---------- 인쇄 전 검수 ----------
const PT = 25.4 / 72;
function preflight() {
  const out = [], add = (lv, msg, els, fix) => out.push({ lv, msg, ids: (els || []).map(e => e.id), fix });
  if (!S.g) return [{ lv: 'err', msg: '칼선 PDF를 아직 넣지 않았어요', ids: [] }];
  const a = S.a, Z = zones(), vis = S.els.filter(e => !e.hidden);
  const roles = a.cols.map(c => c.role);
  if (!roles.includes('front') || !roles.includes('back')) add('err', '앞면·뒷면을 칼선에서 찾지 못했어요. 왼쪽 1단계에서 면 역할을 골라 주세요');
  // 문안
  const c = S.copy || {};
  if (!(c.nameKo || '').trim()) add('err', '한글 제품명이 비어 있어요');
  if (!(c.nameEn || '').trim()) add('warn', '영문 제품명이 비어 있어요');
  else if (c.enWhy) add('warn', `자동으로 찾은 영문 제품명이에요. 맞는지 확인해 주세요: ‘${c.nameEn}’`, vis.filter(e => e.bind === 'nameEn'), { label: '맞아요', run: () => { S.copy.enWhy = ''; } });
  for (const k of Object.keys(c.offBox || {})) add('warn', `왼쪽의 ${LIVE_KO[k]}${k === 'back' ? '이' : k === 'qty' ? '가' : '이'} 상자와 달라요. 상자에서 따로 고쳤거나 자리가 없는 글이에요`, vis.filter(e => e.unb === k), S.els.some(e => e.unb === k) && { label: '왼쪽 글로 맞추기', run: () => { for (const e of S.els) if (e.unb === k) { e.bind = k; delete e.unb; e.text = boundText(e); } markOff([k]); } });
  if (c.markWhy) add('warn', c.markWhy + '. 이 제품에 필요한 마크를 확인해 주세요', vis.filter(e => e.role === 'recycle' || e.role === 'food'), { label: '확인했어요', run: () => { S.copy.markWhy = ''; } });
  if (!(c.qty || '').trim() && BRAND.template !== 'simpleef') add('warn', '개입수가 비어 있어요');
  const fl = vis.filter(e => e.type === 'flow');
  if (!fl.length || !fl.some(e => (e.text || '').trim())) add('err', '뒷면 문안이 비어 있어요');
  else if (BRAND.template !== 'simpleef' && !fl.some(e => /akei\.shop/i.test(e.text || ''))) { const f0 = fl.find(e => (e.text || '').trim()); add('warn', '뒷면 문안에 akei.shop이 없어요', [f0], { label: '상담실 번호 뒤에 넣기', run: () => { f0.text = Engine.withShop(f0.text); } }); }
  for (const e of fl) {
    Engine.fitFlow(e); if (!e._overflow) continue;
    // 몇 pt면 다 들어가는지 알려줌 (직접 줄이면 최소 크기 아래로도 돼요)
    const t = { ...e, auto: true, minSize: 2 * PT, floor: 2 * PT, maxSize: e.size }; t._overflow = !!Engine.fitFlow(t).overflow;
    add('err', '뒷면 문안이 칸을 넘쳐요' + (t._overflow ? ' · 문안을 줄이거나 칸을 키워 주세요' : ` · ${(t.size / PT).toFixed(1)}pt로 줄이면 다 들어가요`), [e],
      t._overflow ? null : { label: `${(t.size / PT).toFixed(1)}pt로 맞추기`, run: () => { e.auto = false; e.size = t.size; } });
  }
  // 문안끼리 맞는지: 앞면 제품명·개입수 ↔ 뒷면 [제품명]·[구성]
  const backTxt = fl.map(e => e.text || '').join('\n').replace(/\*\*/g, ''), norm = s => Engine.stripBrand(String(s || '')).replace(/[\s·.,()\[\]-]/g, '').toLowerCase();
  const field = k => { const m = backTxt.match(new RegExp('\\[\\s*' + k + '\\s*\\]\\s*([^\\n]+)')); return m ? m[1].trim() : null; };
  const bName = field('제품명');
  if (bName && c.nameKo && !norm(bName).includes(norm(c.nameKo)) && !norm(c.nameKo).includes(norm(bName))) add('warn', `뒷면 [제품명] ‘${bName}’이 앞면 제품명 ‘${c.nameKo}’과 달라요`, fl);
  if (c.qtyAll && c.qtyAll.length > 1) add('warn', `앞면에 개입수가 여러 개예요: ${c.qtyAll.join(', ')}. 상자에는 ‘${c.qty}’만 들어가요`, vis.filter(e => e.bind === 'qty'), { label: '이대로 둘게요', run: () => { S.copy.qtyAll = null; } });
  // 슬라이드의 글이 알림 없이 빠지지 않게: 상자 어디에도 없는 줄만
  const boxTxt = vis.filter(e => e.type === 'text' || e.type === 'flow').map(e => e.text || '').join('\n').replace(/\*\*/g, ''), onBox = norm(boxTxt), words = boxTxt.toLowerCase().split(/[\s\/,()\[\]]+/), leftKey = (c.left || []).join('\n');
  const left = c.leftOk === leftKey ? [] : (c.left || []).filter(l => norm(l) && !(norm(l).length < 3 ? words.includes(norm(l)) : onBox.includes(norm(l))));
  if (left.length) add('warn', `슬라이드에 있는데 상자에 넣지 않은 글이 있어요: ${left.slice(0, 4).map(l => `‘${l.length > 40 ? l.slice(0, 40) + '…' : l}’`).join(', ')}${left.length > 4 ? ` 외 ${left.length - 4}줄` : ''}`, [], { label: '없어도 돼요', run: () => { S.copy.leftOk = leftKey; } });
  // [구성]에 여러 가지가 적혀 있으면 앞면과 단위가 같은 첫 숫자와 비교 (펜치 1개, 단추 25세트 ↔ 25세트)
  const nums = s => [...String(s || '').matchAll(/(\d+)\s*(개|매|입|켤레|ea|pcs|p\b|세트|롤|장)/gi)].map(m => ({ n: +m[1], u: /^(개|입|ea|pcs|p)$/i.test(m[2]) ? '개' : m[2] }));
  const bQty = field('구성'), qf = nums(c.qty)[0], qbs = nums(bQty), qb = qf && (qbs.find(x => x.u === qf.u) || qbs[0]);
  if (qf && qb && qf.n !== qb.n) add('warn', `개입수가 앞면(${c.qty})과 뒷면 [구성](${bQty})에서 달라요`, fl);
  if (backTxt.trim()) {
    const need = [['제조국', /제조국|원산지/], ['제조원·수입원·판매원', /제조원|제조사|수입원|판매원|수입·판매원|수입판매원/], ['소비자상담', /소비자\s*상담|고객\s*센터|상담실/]];
    const allTxt = backTxt + '\n' + S.els.filter(e => e.role === 'cs' && !e.hidden).map(e => e.text || '').join('\n');
    if (BRAND.template !== 'simpleef') need.push(['규격', /^\s*(\[[^\]\n]*(규격|치수|크기|사이즈)[^\]\n]*\]|(규격|치수|크기|사이즈)\s*[:：])/m], ['재질', /^\s*(\[[^\]\n]*(재질|소재)[^\]\n]*\]|(재질|소재)\s*[:：])/m]);
    const miss = need.filter(([, re]) => !re.test(allTxt)).map(([n]) => n);
    if (miss.length) add('warn', `보통 들어가는 표시 항목이 안 보여요: ${miss.join(', ')}`, fl);
  }
  // 문안 자체: 비워 둘 칸, 단위, 중복, 번호, 띄어쓰기, 전화번호, 영문 대소문자
  if (BRAND.template !== 'simpleef') {
    const caps = Engine.oddCaps(c.nameEn);
    if (caps.length) add('warn', `영문 제품명의 대문자를 확인해 주세요: ${caps.join(', ')}`, vis.filter(e => e.bind === 'nameEn'));
    for (const i of Engine.lintCopy(fl.map(e => e.text || '').join('\n'))) {
      const at = i.fix ? fl.filter(e => i.fix(e.text || '') !== (e.text || '')) : fl;
      add(i.lv, i.msg, at.length ? at : fl, i.fix && { label: i.label, run: () => {
        const was = { ...S.copy }; for (const e of fl) e.text = i.fix(e.text || '');
        S.copy.back = i.fix(S.copy.back || ''); copyToForm();
        if (S.undo.length) S.undo.push(stepWith(S.undo.pop(), was));
      } });
    }
  }
  // 바코드
  const bars = vis.filter(e => e.role === 'barcode');
  if (!bars.length) add('err', '바코드가 없어요');
  for (const e of bars) {
    if (e.type === 'barcode') {
      if (!Engine.ean13(e.code)) add('err', (!e.code && barWhyMsg()) || '바코드 번호가 비었거나 체크 숫자가 틀렸어요', [e]);
      else if ((e.scale || 1) < 0.8 - 1e-6) add('warn', `바코드 배율이 ${Math.round((e.scale || 1) * 100)}%예요. 80%보다 작으면 스캔이 안 될 수 있어 인쇄소·유통사에 꼭 확인해 주세요`, [e]);
      if ((e.hk || 1) < 1) add('warn', `바코드 막대 높이가 ${Math.round(e.hk * 100)}%예요. 스캔이 잘 되는지 인쇄 교정 때 확인해 주세요`, [e]);
    } else if (e.w < 37.29 * 0.8 - 0.05) add('warn', `올린 바코드 파일 폭이 ${e.w.toFixed(1)}mm예요 (EAN-13 최소 29.8mm)`, [e]);
  }
  const digits = t => String(t || '').replace(/\D/g, ''), drawn = bars.filter(e => e.type === 'barcode'), old = drawn.filter(e => digits(e.code) !== digits(c.barcode));
  if (old.length) add('err', `상자의 바코드(${old[0].code || '비어 있음'})가 왼쪽 칸의 번호(${c.barcode || '비어 있음'})와 달라요`, old, { label: '왼쪽 번호로 맞추기', run: () => { for (const e of S.els) if (e.type === 'barcode') e.code = S.copy.barcode || ''; } });
  if (c.barWhy === 'early' && bars.length) add('warn', EARLY, bars, { label: '맞아요', run: () => { S.copy.barWhy = ''; barState(); } });
  if (bars.some(barFile) && digits(c.barcode)) add('info', '올린 바코드 파일이 인쇄돼요. 왼쪽 칸의 번호와 같은지 눈으로 확인해 주세요', bars.filter(barFile));
  if (barDup.code && drawn.some(e => (Engine.ean13(e.code) || {}).digits === barDup.code)) add('warn', `이 바코드 번호를 쓰는 다른 작업이 있어요: ${barDup.names.slice(0, 3).join(', ')}`, drawn);
  // 분리배출
  const rec = vis.filter(e => e.role === 'recycle');
  if (!rec.length) c.recOff && c.recycle === false ? add('info', '슬라이드에 적힌 대로 분리배출 표시를 넣지 않았어요') : add('warn', '분리배출 표시가 없어요');
  else if (rec.some(e => e.type === 'recycle' && !Engine.recKey(e.material, e.sub, BRAND))) add('warn', '분리배출 재질을 공식 목록에서 골라 주세요', rec.filter(e => e.type === 'recycle'));
  // 슬라이드 메모에 있는데 고르지 않은 글
  const memoKey = (c.recMemo || []).join('\n'), recT = rec.filter(e => e.type === 'recycle').map(e => [e.sub || '', ...(e.notes || [])].join(',')).join(',').replace(/\s/g, '');
  const noNote = rec.some(e => e.type === 'recycle') && c.recMemoOk !== memoKey ? (c.recMemo || []).filter(q => !recT.includes(q.replace(/\s/g, ''))) : [];
  if (noNote.length) add('warn', `슬라이드의 분리배출 메모에 있는 글을 도안 밑에 넣지 않았어요: ${noNote.map(q => `‘${q}’`).join(', ')}`, rec, { label: '넣기', run: () => putRecNotes([...(S.copy.recNotes || []), ...noNote]), alt: { label: '안 넣어도 돼요', run: () => { S.copy.recMemoOk = memoKey; } } });
  // 팬톤
  if (!vis.some(e => e.role === 'chip')) add('err', `팬톤 표기(${spotKeys().map(k => BRAND.colors[k].spot.replace(/^PANTONE\s*/, '').replace(/\s+/g, '')).join('·')})가 없어요`);
  // 안전 영역
  const outside = [];
  for (const e of vis) { if (freeEl(e) && !e.lock) continue; if (e.role === 'bg' || e.role === 'chip' || e.layer === 'info') continue; const b = Engine.elBox(e, BRAND), z = zoneFor(b, Z); if (z && (b.x < z.x0 - 0.05 || b.y < z.y0 - 0.05 || b.x + b.w > z.x1 + 0.05 || b.y + b.h > z.y1 + 0.05)) outside.push(e); }
  if (outside.length) add('warn', `안전 영역 밖에 걸친 요소가 ${outside.length}개 있어요`, outside);
  // 글자 크기
  const tiny = vis.filter(e => e.type === 'text' && !e.role && e.size < 7 * PT - 1e-6);
  if (tiny.length) add(Engine.safe(a, BRAND).k < 0.8 ? 'info' : 'warn', `7pt보다 작은 제목 글자가 ${tiny.length}개 있어요 (가장 작은 것 ${(Math.min(...tiny.map(e => e.size)) / PT).toFixed(1)}pt)`, tiny);
  for (const e of fl) if (e.size < 6 * PT - 1e-6) add('warn', `뒷면 문안이 ${(e.size / PT).toFixed(1)}pt예요 (작은 상자용)`, [e]);
  // 겹침: 글자끼리, 글자와 아이콘
  const T = vis.filter(e => e.type === 'text' || e.type === 'flow'), G = vis.filter(e => ['icon', 'barcode', 'recycle', 'vec', 'image', 'logo', 'food'].includes(e.type) && !freeEl(e));
  const hit = (p, q) => p.x < q.x + q.w - 0.2 && q.x < p.x + p.w - 0.2 && p.y < q.y + q.h - 0.2 && q.y < p.y + p.h - 0.2;
  const ov = new Set();
  for (const t of T) { const p = Engine.elBox(t, BRAND); for (const g of [...G, ...T]) { if (g === t || (g.after === t.id || t.after === g.id)) continue; const q = Engine.elBox(g, BRAND); if (hit(p, q) && (!t.wrap || flowRects(t).some(r => hit(r, q))) && (!g.wrap || flowRects(g).some(r => hit(r, p)))) { ov.add(t); ov.add(g); } } }
  if (ov.size) add('warn', '글자가 다른 요소와 겹쳐 있어요', [...ov]);
  if (!S.glueBlank && vis.some(e => e.role === 'bg' && e.panel === 'glue')) add('info', '풀칠 자리에 바탕색이 들어가 있어요. 접착이 약해질 수 있어 보통 비워요 (3단계 ‘풀칠 자리 비우기’)');
  if (S.op === false && vis.some(e => !e.hidden && ['text', 'flow', 'barcode', 'recycle'].includes(e.type) && (e.fill === 'black' || e.type === 'barcode'))) add('info', '검정 오버프린트가 꺼져 있어요. 작은 검정 글자·바코드는 판이 어긋나면 흰 테두리가 생길 수 있어요');
  const hid = S.els.filter(e => e.hidden).length; if (hid) add('info', `숨긴 요소가 ${hid}개 있어요 (저장할 때 빠져요)`);
  if (!out.some(i => i.lv !== 'info')) out.unshift({ lv: 'ok', msg: '문제 없어요. 바로 저장해도 돼요', ids: [] });
  return out;
}
// 이 브라우저의 작업 목록에 같은 바코드를 쓰는 다른 제품이 있는지 (번호가 바뀔 때와 검수를 열 때 확인)
let barDup = { asked: null, code: '', names: [] };
async function findBarDup() {
  barDup = { asked: S.copy.barcode, code: '', names: [] };
  const g = Engine.ean13(S.copy.barcode); if (!g || !window.indexedDB) return;
  try {
    const key = c => [c.srcId || '', Engine.stripBrand(c.nameKo || '').replace(/\s/g, '')], [id, nm] = key(S.copy);
    const hit = (await pdo('readonly', s => s.getAll()) || []).filter(p => p.id !== S.pid && p.data && p.data.copy && (Engine.ean13(p.data.copy.barcode) || {}).digits === g.digits).filter(p => { const [i, n] = key(p.data.copy); return id && i ? i !== id : n !== nm; });
    if (hit.length) barDup = { asked: barDup.asked, code: g.digits, names: [...new Set(hit.map(p => p.name))] };
  } catch (e) { }
}
function openPF() {
  showPF(); const was = barDup.code; findBarDup().then(() => { if ((barDup.code || was) && $('pf').classList.contains('on')) showPF(); });
}
function showPF() {
  const list = preflight(), box = $('pfList'), ic = { err: '●', warn: '▲', info: 'i', ok: '✓' };
  box.innerHTML = list.map((i, k) => `<div class="pfrow"><button class="pfi ${i.lv}" data-k="${k}"${i.ids.length ? '' : ' disabled'}><span>${ic[i.lv]}</span>${esc(i.msg)}</button>${i.fix ? `<button class="pffix" data-f="${k}">${esc(i.fix.label)}</button>` : ''}${i.fix && i.fix.alt ? `<button class="pffix alt" data-f="${k}" data-alt="1">${esc(i.fix.alt.label)}</button>` : ''}</div>`).join('');
  box.querySelectorAll('.pffix').forEach(b => b.onclick = () => { const els0 = JSON.stringify(S.els), was = { ...S.copy }, f = list[+b.dataset.f].fix; snap(); (b.dataset.alt ? f.alt : f).run(); if (f.alt) { S.undo.pop(); snapCopy(els0, was); } render(); inspector(); save(); toast('맞췄어요 (되돌리기: ↶)'); openPF(); });
  box.querySelectorAll('.pfi').forEach(b => b.onclick = () => { const i = list[+b.dataset.k]; if (i.ids.length) { setSel(i.ids.filter(id => S.els.some(e => e.id === id && !e.lock))); drawSel(); inspector(); } });
  $('pf').classList.add('on'); updPFBadge(list);
}
function updPFBadge(list) { list = list || preflight(); const n = list.filter(i => i.lv === 'err').length, w = list.filter(i => i.lv === 'warn').length; const b = $('bPF'); if (b) { b.textContent = n ? `검수 · 문제 ${n}` : w ? `검수 · 확인 ${w}` : '검수 ✓'; b.className = n ? 'pfbad' : w ? 'pfwarn' : 'pfok'; } }
// 인쇄 정보 레이어: 칼선 바깥 모서리 재단 표시 + 작업 정보 한 줄
function printMarks() {
  const a = S.a, b = a.bbox, bl = 3, off = 3, len = 6, t = 0.1, M = [];
  const x0 = b.x0 - bl, y0 = b.y0 - bl, x1 = b.x1 + bl, y1 = b.y1 + bl, R = (x, y, w, h) => M.push({ id: 'pm' + M.length, type: 'rect', layer: 'print', x, y, w, h, fill: 'black' });
  for (const [cx, sx] of [[x0, -1], [x1, 1]]) for (const [cy, sy] of [[y0, -1], [y1, 1]]) {
    R(sx < 0 ? cx - off - len : cx + off, cy - t / 2, len, t);   // 가로 표시
    R(cx - t / 2, sy < 0 ? cy - off - len : cy + off, t, len);   // 세로 표시
  }
  const d = new Date(), ds = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  const size = `${a.W.toFixed(0)}×${a.D.toFixed(0)}×${a.H.toFixed(0)}mm`;
  const info = `${BRAND.nameEn || 'AKEIBY'} · ${S.copy.nameKo || '(제품명)'} · 단상자 ${size} · 별색 ${spotKeys().map(k => BRAND.colors[k].spot).join(', ')} · 바코드 ${S.copy.barcode || '-'} · v${S.rev || 1} · ${ds}`;
  const ty = y1 + off + 5 <= S.g.pageH - 2 ? y1 + off + 3 : Math.max(2, y0 - off - 6);
  M.push({ id: 'pminfo', type: 'text', layer: 'print', x: x0, y: ty, size: 6 * PT, font: 'pt-m', fill: 'black', text: info });
  return M;
}
async function exportFile(ext) {
  if (!S.g) return;
  formToCopy();
  // 인쇄 전 검수: 꼭 고쳐야 할 문제가 있을 때만 한 번 묻기
  const errs = preflight().filter(i => i.lv === 'err');
  if (errs.length && !(await ask(`검수에서 고쳐야 할 문제가 ${errs.length}개 있어요.\n· ${errs.map(i => i.msg).join('\n· ')}\n그래도 저장할까요?`))) { openPF(); return; }
  try {
    S.rev = (S.rev || 0) + 1;   // 저장할 때마다 수정 차수 +1
    const els = S.els.map(e => e.type === 'image' ? { ...e, bytes: unb64(e.b64) } : e).filter(e => !(S.glueBlank && e.role === 'bg' && e.panel === 'glue')).concat(S.marks !== false ? printMarks() : []);
    // .ai = 글자 그대로(일러스트레이터에서 수정 가능, 폰트 포함) · 인쇄용 PDF = 글자 윤곽선
    let live = null;
    if (ext === 'ai' && S.live !== false) {
      toast('글자 수정 가능한 .ai 만드는 중… (처음엔 폰트를 받느라 조금 걸려요)', 20000);
      try { live = { liveText: true, fontBytes: await liveFonts(), fontkit: window.fontkit }; if (!live.fontkit) throw new Error('fontkit'); }
      catch (er) { live = null; toast('폰트를 받지 못해 글자를 윤곽선으로 저장해요', 5000); }
    } else toast('PDF 만드는 중…', 10000);
    syncCont();
    const pdf = await Engine.exportPDF(PDFLib, { pageW: S.g.pageW, pageH: S.g.pageH, dielineBytes: S.file.bytes.slice(), elements: els, brand: BRAND, spot: S.spot, overprintBlack: S.op !== false, ...(live || {}) });
    download(fileName('인쇄') + '.' + ext, pdf, ext === 'ai' ? 'application/postscript' : 'application/pdf');
    toast(`저장했어요 (수정 차수 v${S.rev})`, 2500); save();
  } catch (e) { toast('PDF를 만들지 못했어요: ' + e.message, 6000); }
}
$('bPdf').onclick = () => exportFile('pdf');
$('bAi').onclick = () => exportFile('ai');
// 아트워크만 그림으로 (칼선 제외) — 3D 미리보기에 씀
async function rasterArt(k) {
  const b = S.a.bbox, m = 4, W = Math.round((b.x1 - b.x0 + 2 * m) * k), H = Math.round((b.y1 - b.y0 + 2 * m) * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.setTransform(k, 0, 0, k, -(b.x0 - m) * k, -(b.y0 - m) * k);
  for (const el of S.els) {
    if (el.hidden || el.role === 'chip') continue;
    if (el.type === 'image') { const im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = el.preview; }); if (im) { x.save(); if (el.rot === 180) { x.translate(2 * el.x + el.w, 2 * el.y + el.h); x.rotate(Math.PI); } x.drawImage(im, el.x, el.y, el.w, el.h); x.restore(); } continue; }
    if (el.clip) { x.save(); x.beginPath(); x.rect(el.clip.x, el.clip.y, el.clip.w, el.clip.h); x.clip(); }
    for (const p of primsOf(el)) if (p.fill && p.cmds.length) { x.fillStyle = viewHex(p.fill); x.fill(new Path2D(Engine.toD(p.cmds)), p.eo ? 'evenodd' : 'nonzero'); }
    if (el.clip) x.restore();
  }
  return { c, ox: b.x0 - m, oy: b.y0 - m, k };
}
// ---------- 3D 미리보기: 접힌 상자를 직교 투영으로 그림 (면마다 아핀 변환이라 정확함) ----------
const V3 = { yaw: -32, pitch: 18, bg: 0, tex: null };
const V3BG = [['#efb08f', '#f6d2bc'], ['#e9e9ec', '#ffffff'], ['#2a2f45', '#4b5170']];
async function open3D() {
  if (!S.g || !S.els.length) return toast('칼선을 넣고 자동 배치를 먼저 해 주세요');
  toast('3D 미리보기 준비 중…', 2000);
  const bb = S.a.bbox, R = await rasterArt(Math.min(14, 6000 / Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0))), a = S.a, col = r => a.cols.find(c => c.role === r);
  const crop = (x0, y0, x1, y1) => { const cv2 = document.createElement('canvas'); cv2.width = Math.max(2, Math.round((x1 - x0) * R.k)); cv2.height = Math.max(2, Math.round((y1 - y0) * R.k)); cv2.getContext('2d').drawImage(R.c, (x0 - R.ox) * R.k, (y0 - R.oy) * R.k, (x1 - x0) * R.k, (y1 - y0) * R.k, 0, 0, cv2.width, cv2.height); return cv2; };
  const F = col('front'), K = col('back'), Lc = col('left'), Rc = col('right');
  if (!F || !K || !Lc || !Rc) return toast('앞면·뒷면·양 옆면이 모두 있어야 3D로 볼 수 있어요');
  if (a.lay) {
    // 가로 배치: 앞면 위 띠 = 윗면, 아래 띠 = 아랫면, 양 끝 판 = 왼쪽·오른쪽. 뒷면은 상자를 굴렸을 때 바로 읽히는 방향
    const cr = z => z && crop(z.x0, z.y0, z.x1, z.y1), Up = Rc, Dn = Lc;   // '오른쪽 옆면' 역할 = 앞면 바로 위 띠(접으면 윗면)
    V3.tex = { front: cr(F), back: cr(K), top: cr(Up), bottom: cr(Dn), left: cr(a.lid), right: cr(a.bottom) };
    V3.dim = { W: F.x1 - F.x0, D: Up.y1 - Up.y0, H: F.y1 - F.y0 }; V3.lidOn = V3.botOn = 'front'; V3.lay = { l: (a.lid && a.lid.on) || 'front', r: (a.bottom && a.bottom.on) || 'front' };
    $('v3d').classList.add('on'); return draw3D();
  }
  V3.lay = false;
  const W = F.x1 - F.x0, D = Rc.x1 - Rc.x0, H = a.H;
  const tex = { front: crop(F.x0, a.top, F.x1, a.bot), back: crop(K.x0, a.top, K.x1, a.bot), left: crop(Lc.x0, a.top, Lc.x1, a.bot), right: crop(Rc.x0, a.top, Rc.x1, a.bot) };
  if (a.lid) tex.top = crop(a.lid.x0, a.top - D, a.lid.x1, a.top);
  if (a.bottom) tex.bottom = crop(a.bottom.x0, a.bot, a.bottom.x1, a.bot + D);
  // 택배 상자형(앞뒤 날개가 가운데서 만남): 앞·뒤 날개 그림을 이어 붙여 윗면·아랫면을 만듦
  const flaps = (top) => {
    const h = Math.min(D / 2, top ? a.top - a.bbox.y0 : a.bbox.y1 - a.bot); if (h < 3) return null;
    const c = document.createElement('canvas'), pw = Math.round(W * R.k), ph = Math.round(D * R.k); c.width = pw; c.height = ph; const g = c.getContext('2d');
    const fr = top ? crop(F.x0, a.top - h, F.x1, a.top) : crop(F.x0, a.bot, F.x1, a.bot + h);
    const bk = top ? crop(K.x0, a.top - h, K.x1, a.top) : crop(K.x0, a.bot, K.x1, a.bot + h);
    g.fillStyle = viewHex(BRAND.primary || 'navy'); g.fillRect(0, 0, pw, ph);
    const hh = Math.round(h * R.k);
    if (top) { g.drawImage(fr, 0, ph - hh, pw, hh); g.save(); g.translate(pw, hh); g.rotate(Math.PI); g.drawImage(bk, 0, 0, pw, hh); g.restore(); }
    else { g.drawImage(fr, 0, 0, pw, hh); g.save(); g.translate(pw, ph); g.rotate(Math.PI); g.drawImage(bk, 0, 0, pw, hh); g.restore(); }
    return c;
  };
  if (!a.lid) { tex.top = flaps(true); V3.lidOn0 = 'front'; }
  if (!a.bottom) { tex.bottom = flaps(false); }
  V3.tex = tex; V3.dim = { W, D, H }; V3.lidOn = (a.lid && a.lid.on) || 'front'; V3.botOn = (a.bottom && a.bottom.on) || 'front';
  $('v3d').classList.add('on'); draw3D();
}
function faces3D() {
  const { W, D, H } = V3.dim, w = W / 2, d = D / 2, h = H / 2;
  const f = [
    ['front', [-w, h, d], [w, h, d], [-w, -h, d]], ['right', [w, h, d], [w, h, -d], [w, -h, d]],
    ['back', ...(V3.lay ? [[-w, -h, -d], [w, -h, -d], [-w, h, -d]] : [[w, h, -d], [-w, h, -d], [w, -h, -d]])], ['left', [-w, h, -d], [-w, h, d], [-w, -h, -d]]];
  // 가로 배치에서 뒷면에 붙은 끝 판은 뒷면과 같이 뒤집혀 접힘
  if (V3.lay && V3.lay.l === 'back') f[3] = ['left', [-w, -h, d], [-w, -h, -d], [-w, h, d]];
  if (V3.lay && V3.lay.r === 'back') f[1] = ['right', [w, -h, -d], [w, -h, d], [w, h, -d]];
  const TOP = { front: [[-w, h, -d], [w, h, -d], [-w, h, d]], back: [[w, h, d], [-w, h, d], [w, h, -d]], right: [[-w, h, d], [-w, h, -d], [w, h, d]], left: [[w, h, -d], [w, h, d], [-w, h, -d]] };
  const BOT = { front: [[-w, -h, d], [w, -h, d], [-w, -h, -d]], back: [[w, -h, -d], [-w, -h, -d], [w, -h, d]], right: [[w, -h, d], [w, -h, -d], [-w, -h, d]], left: [[-w, -h, -d], [-w, -h, d], [w, -h, -d]] };
  f.push(['top', ...(TOP[V3.lidOn] || TOP.front)]); f.push(['bottom', ...(BOT[V3.botOn] || BOT.front)]);
  return f;
}
// 상자 하나 그리기: yaw/pitch 각도, (cx, cy) 중심, sc = 1mm당 픽셀
function renderBox(x, { yaw, pitch, cx, cy, sc, shadow = true }) {
  const { W, D, H } = V3.dim;
  const cy_ = Math.cos(yaw * Math.PI / 180), sy = Math.sin(yaw * Math.PI / 180), cp = Math.cos(pitch * Math.PI / 180), sp = Math.sin(pitch * Math.PI / 180);
  const rot = ([X, Y, Z]) => { const x1 = X * cy_ + Z * sy, z1 = -X * sy + Z * cy_; return [x1, Y * cp - z1 * sp, Y * sp + z1 * cp]; };
  const P = v => { const r = rot(v); return [cx + r[0] * sc, cy - r[1] * sc]; };
  if (shadow) {
    // 바닥 네 모서리의 화면 위치로 부드러운 그림자
    const base = [[-W / 2, -H / 2, -D / 2], [W / 2, -H / 2, -D / 2], [W / 2, -H / 2, D / 2], [-W / 2, -H / 2, D / 2]].map(P);
    const mx = base.reduce((s, p) => s + p[0], 0) / 4, my = Math.max(...base.map(p => p[1])), rx = (Math.max(...base.map(p => p[0])) - Math.min(...base.map(p => p[0]))) * 0.62;
    x.save(); x.translate(mx, my); x.scale(1, 0.18);
    const g = x.createRadialGradient(0, 0, 2, 0, 0, rx); g.addColorStop(0, 'rgba(40,20,10,.34)'); g.addColorStop(1, 'rgba(40,20,10,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, 7); x.fill(); x.restore();
  }
  const SHADE = { top: 0, front: 0.02, left: 0.08, back: 0.12, right: 0.2, bottom: 0.3 };   // 왼쪽 위에서 오는 빛
  for (const [name, TL, TR, BL] of faces3D()) {
    const a0 = rot(TL), a1 = rot(TR), a2 = rot(BL);
    const u = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], v = [a2[0] - a0[0], a2[1] - a0[1], a2[2] - a0[2]];
    const nz = u[0] * v[1] - u[1] * v[0];
    if (-nz / (Math.hypot(...u) * Math.hypot(...v)) <= 0.001) continue;   // 뒤를 향한 면은 안 그림
    const t = V3.tex[name], p0 = P(TL), p1 = P(TR), p2 = P(BL);
    x.save();
    x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.lineTo(p1[0] + p2[0] - p0[0], p1[1] + p2[1] - p0[1]); x.lineTo(p2[0], p2[1]); x.closePath(); x.clip();
    if (t) { x.setTransform((p1[0] - p0[0]) / t.width, (p1[1] - p0[1]) / t.width, (p2[0] - p0[0]) / t.height, (p2[1] - p0[1]) / t.height, p0[0], p0[1]); x.drawImage(t, -0.5, -0.5, t.width + 1, t.height + 1); x.setTransform(1, 0, 0, 1, 0, 0); }
    else { x.fillStyle = '#fffbef'; x.fill(); }
    const sh = (SHADE[name] || 0) + (name === 'right' && yaw > 0 ? -0.1 : 0) + (name === 'left' && yaw > 0 ? 0.1 : 0);
    if (sh > 0) { x.fillStyle = `rgba(12,16,36,${sh.toFixed(3)})`; x.fill(); }
    x.restore();
  }
}
function bg3D(x, Wc, Hc) {
  const g = x.createLinearGradient(0, 0, 0, Hc), bg = V3BG[V3.bg]; g.addColorStop(0, bg[1]); g.addColorStop(1, bg[0]);
  x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = g; x.fillRect(0, 0, Wc, Hc);
}
function draw3D(cv3) {
  cv3 = cv3 || $('v3c'); const x = cv3.getContext('2d'), Wc = cv3.width, Hc = cv3.height, { W, D, H } = V3.dim;
  bg3D(x, Wc, Hc);
  const diag = Math.hypot(W, D, H);
  if (V3.mode === 'mock') {
    // 목업: 뒤 상자(앞면·왼쪽 옆면) + 앞 상자(앞면·오른쪽 옆면)
    const sc = Math.min(Wc, Hc) * 0.62 / Math.max(H, W + D * 0.7);
    if (H > W * 1.8) {   // 세로로 긴 상자: 나란히 조금 벌려서
      renderBox(x, { yaw: 28, pitch: 10, cx: Wc / 2 - W * sc * 0.72, cy: Hc * 0.47, sc: sc * 0.94 });
      renderBox(x, { yaw: -24, pitch: 10, cx: Wc / 2 + W * sc * 0.5, cy: Hc * 0.53, sc });
    } else {
      renderBox(x, { yaw: 28, pitch: 12, cx: Wc * 0.40, cy: Hc * 0.44, sc: sc * 0.92 });
      renderBox(x, { yaw: -24, pitch: 12, cx: Wc * 0.56, cy: Hc * 0.55, sc });
    }
  } else {
    const sc = Math.min(Wc, Hc) * 0.74 / diag;
    renderBox(x, { yaw: V3.yaw, pitch: V3.pitch, cx: Wc / 2, cy: Hc / 2 + 6, sc });
  }
}
function save3D() {
  // 저장은 2배 해상도로 다시 그려서
  const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; draw3D(c);
  c.toBlob(b => download(fileName(V3.mode === 'mock' ? '목업' : '3D') + '.png', b), 'image/png');
}
(function bind3D() {
  const cv3 = $('v3c'); if (!cv3) return; let dr = null;
  cv3.addEventListener('pointerdown', e => { dr = { x: e.clientX, y: e.clientY, yaw: V3.yaw, pitch: V3.pitch }; cv3.setPointerCapture(e.pointerId); });
  cv3.addEventListener('pointermove', e => { if (!dr || V3.mode === 'mock') return; V3.yaw = dr.yaw + (e.clientX - dr.x) * 0.5; V3.pitch = Math.max(-80, Math.min(80, dr.pitch + (e.clientY - dr.y) * 0.4)); draw3D(); });
  cv3.addEventListener('pointerup', () => { dr = null; });
  $('b3d').onclick = open3D;
  $('bAdd').onclick = e => { e.stopPropagation(); $('addMenu').classList.toggle('on'); };
  document.addEventListener('click', e => { if (!e.target.closest('.addw')) $('addMenu').classList.remove('on'); });
  $('addMenu').addEventListener('click', e => { if (e.target.dataset.add) setTimeout(() => $('addMenu').classList.remove('on'), 0); });
  const NAMES_SEP = { c: 'C판', m: 'M판', y: 'Y판', k: 'K판', s: '별색판' };
  const setSep = v => {
    S.sep = v || null; $('sepView').value = v || ''; render();
    $('sepBar').hidden = !S.sep;
    if (S.sep) { const sk = S.sep.startsWith('s:') ? S.sep.slice(2) : null, sn = sk && BRAND.colors[sk] ? BRAND.colors[sk].spot : ''; $('sepMsg').textContent = sk ? `${sn.replace(/^PANTONE\s*/, '')} 별색판만 보는 중이에요 · ${sn}로 찍히는 부분` : `${NAMES_SEP[S.sep]}만 보는 중이에요 · 진할수록 잉크가 많이 들어가요`; }
  };
  $('sepView').onchange = e => setSep(e.target.value);
  $('sepBack').onclick = () => setSep('');
  $('sepView').value = ''; S.sep = null;   // 새로고침해도 항상 컬러로 시작
  $('bProj').onclick = openProjects; $('pjNew').onclick = newProject; $('pjClose').onclick = () => $('pj').classList.remove('on');
  $('hpClose').onclick = () => $('hp').classList.remove('on');
  $('bPF').onclick = () => $('pf').classList.contains('on') ? $('pf').classList.remove('on') : openPF();
  $('pfClose').onclick = () => $('pf').classList.remove('on');
  $('v3Close').onclick = () => $('v3d').classList.remove('on');
  $('v3Save').onclick = save3D;
  $('v3Bg').onclick = () => { V3.bg = (V3.bg + 1) % V3BG.length; draw3D(); };
  document.querySelectorAll('[data-v3]').forEach(b => b.onclick = () => { const [yw, pc] = b.dataset.v3.split(',').map(Number); V3.mode = 'one'; V3.yaw = yw; V3.pitch = pc; draw3D(); });
  $('v3Mock').onclick = () => { V3.mode = 'mock'; draw3D(); };
})();
$('bPng').onclick = async () => {
  if (!S.g) return;
  const b = S.a.bbox, chip = S.els.filter(e => e.role === 'chip').map(e => Engine.elBox(e, BRAND));
  const x1 = Math.max(b.x1, ...chip.map(c => c.x + c.w)), m = 8, k = 6;
  const W = Math.round((x1 - b.x0 + 2 * m) * k), H = Math.round((b.y1 - b.y0 + 2 * m) * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.setTransform(k, 0, 0, k, -(b.x0 - m) * k, -(b.y0 - m) * k);
  for (const el of S.els) {
    if (el.hidden) continue;
    if (el.type === 'image') { const im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = el.preview; }); if (im) { x.save(); if (el.rot === 180) { x.translate(2 * el.x + el.w, 2 * el.y + el.h); x.rotate(Math.PI); } x.drawImage(im, el.x, el.y, el.w, el.h); x.restore(); } continue; }
    if (el.clip) { x.save(); x.beginPath(); x.rect(el.clip.x, el.clip.y, el.clip.w, el.clip.h); x.clip(); }
    for (const p of primsOf(el)) if (p.fill && p.cmds.length) { x.fillStyle = viewHex(p.fill); x.fill(new Path2D(Engine.toD(p.cmds)), p.eo ? 'evenodd' : 'nonzero'); }
    if (el.clip) x.restore();
  }
  x.lineWidth = 0.3;
  for (const s of (S.a.segs || S.g.segs)) {
    const red = s.crease; x.strokeStyle = red ? '#e8341c' : '#1650aa'; x.setLineDash(red ? [2, 1] : []);
    x.beginPath(); x.moveTo(...s.p[0]); if (s.t === 'L') x.lineTo(...s.p[1]); else x.bezierCurveTo(...s.p[1], ...s.p[2], ...s.p[3]); x.stroke();
  }
  c.toBlob(blob => download(fileName('미리보기') + '.png', blob), 'image/png');
};
$('bSave').onclick = () => download(fileName('작업파일') + '.json', JSON.stringify(project()), 'application/json');
$('bOpen').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { await loadProject(JSON.parse(await i.files[0].text())); toast('작업파일을 열었어요'); } catch (e) { toast('열지 못했어요: ' + e.message); } }; i.click(); };
function project() { return { v: 2, lay: !!S.lay, brand: S.brand || 'akeiby', safeOv: S.safeOv || null, url: ($('slUrl') || {}).value || '', lkNo: ($('lkNo') || {}).value || '', file: S.file ? { name: S.file.name, b64: b64(S.file.bytes) } : null, copy: S.copy, spot: S.spot, marks: S.marks, live: S.live, op: S.op, glueBlank: S.glueBlank, rev: S.rev || 0, els: S.els, roles: S.a ? S.a.cols.map(c => c.role) : null, dim: S.a ? [S.a.W, S.a.D, S.a.H, S.a.cols.length] : null }; }
async function loadProject(p) {
  useBrand(p.brand || 'akeiby'); S.safeOv = p.safeOv || null; S.lay = !!p.lay;
  S.copy = Object.assign(S.copy, { srcId: '', barWhy: '', markWhy: '', enWhy: '', recOff: false, qtyAll: null, offBox: null, left: null, leftOk: '', recNotes: [], recMemo: null, recMemoOk: '' }, p.copy || {}); S.spot = true; /* 아케이바이 블루는 항상 별색(PANTONE 2736 C) */ S.marks = p.marks !== false; S.live = p.live !== false; S.op = p.op !== false; S.glueBlank = !!p.glueBlank; S.rev = p.rev || 0; copyToForm();
  if ($('slUrl')) { $('slUrl').value = p.url || ''; $('lkNo').value = p.lkNo || ''; }
  S.els = p.els || [];
  let redo = false;
  if (p.file) {
    await setDie(p.file.name, unb64(p.file.b64), false);
    // 칼선 읽는 방식이 좋아져서 면 구성이 저장 때와 달라졌으면(면 개수·크기) 예전 배치는 버리고 새로 앉힘. 문안은 그대로
    const d = p.dim, a = S.a;
    redo = (p.roles && p.roles.length !== a.cols.length) || (d && (d[3] !== a.cols.length || Math.abs(d[2] - a.H) > 1 || Math.abs(d[0] - a.W) > 1));
    if (p.roles && !redo) p.roles.forEach((r, i) => { if (S.a.cols[i]) S.a.cols[i].role = r; });
    dieInfo();
  }
  render();
  if (redo) { autoLayout(); toast('칼선을 더 정확히 읽게 돼서 디자인을 새로 앉혔어요 (문안은 그대로예요)', 5000); }
}

/* ---------- 작업 목록: 제품별 작업을 이 브라우저(IndexedDB)에 여러 개 보관 ---------- */
// (함수 속성에 보관: 툴이 켜질 때 이 줄보다 먼저 불려도 되게)
function pdb() {
  if (pdb.db) return Promise.resolve(pdb.db);
  return new Promise((res, rej) => { const q = indexedDB.open('akeiby-projects', 1); q.onupgradeneeded = () => q.result.createObjectStore('p', { keyPath: 'id' }); q.onsuccess = () => res(pdb.db = q.result); q.onerror = () => rej(q.error); });
}
async function pdo(mode, fn) { const db = await pdb(); return new Promise((res, rej) => { const t = db.transaction('p', mode), s = t.objectStore('p'); const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); }
const newPid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
async function thumbOf() { try { const R = await rasterArt(1.6), w = 240, c = document.createElement('canvas'); c.width = w; c.height = Math.round(R.c.height * w / R.c.width); c.getContext('2d').drawImage(R.c, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); } catch (e) { return ''; } }
let pSaveT;
function saveProjectSoon() {
  if (!S.g || !window.indexedDB) return;
  clearTimeout(pSaveT); pSaveT = setTimeout(async () => {
    try {
      if (!S.pid) { S.pid = newPid(); try { localStorage.setItem('akeiby-pid', S.pid); } catch (e) { } }
      const name = S.pname || (S.copy.nameKo || '').trim() || (S.file && S.file.name.replace(/\.pdf$/i, '')) || '이름 없는 작업';
      const rec = { id: S.pid, name, custom: !!S.pname, updated: Date.now(), thumb: await thumbOf(), data: project() };
      await pdo('readwrite', s => s.put(rec));
    } catch (e) { }
  }, 1500);
}
async function openProjects() {
  let list = []; try { list = await pdo('readonly', s => s.getAll()); } catch (e) { return toast('이 브라우저에서는 작업 목록을 쓸 수 없어요'); }
  list.sort((x, y) => y.updated - x.updated);
  const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  $('pjList').innerHTML = list.length ? list.map(p => `<div class="pj${p.id === S.pid ? ' cur' : ''}" data-id="${esc(p.id)}"><div class="pjt">${p.thumb ? `<img src="${p.thumb}" alt="">` : ''}</div><input class="pjn" value="${esc(p.name)}" aria-label="작업 이름"><span class="note">${fmt(p.updated)}${p.id === S.pid ? ' · 지금 작업' : ''}</span><div class="row"><button class="btn" data-op="open">열기</button><button class="btn alt" data-op="dup">복제</button><button class="btn alt" data-op="del">지우기</button></div></div>`).join('') : '<p class="note">아직 저장된 작업이 없어요. 칼선을 넣고 작업하면 자동으로 여기에 쌓여요.</p>';
  $('pjList').querySelectorAll('.pj').forEach(el => {
    const id = el.dataset.id, rec = list.find(p => p.id === id);
    el.querySelector('.pjn').onchange = async ev => { rec.name = ev.target.value.trim() || rec.name; rec.custom = true; if (id === S.pid) S.pname = rec.name; await pdo('readwrite', s => s.put(rec)); };
    el.querySelectorAll('[data-op]').forEach(b => b.onclick = async () => {
      const op = b.dataset.op;
      if (op === 'open') { clearTimeout(pSaveT); S.pid = id; S.pname = rec.custom ? rec.name : ''; try { localStorage.setItem('akeiby-pid', id); } catch (e) { } S.undo = []; S.redo = []; await loadProject(rec.data); save(); $('pj').classList.remove('on'); toast(`‘${rec.name}’ 작업을 열었어요`); }
      if (op === 'dup') { const c = { ...rec, id: newPid(), name: rec.name + ' 복사본', custom: true, updated: Date.now() }; await pdo('readwrite', s => s.put(c)); openProjects(); }
      if (op === 'del') { if (await ask(`‘${rec.name}’ 작업을 목록에서 지울까요? 되돌릴 수 없어요.`)) { await pdo('readwrite', s => s.delete(id)); if (id === S.pid) { S.pid = null; S.pname = ''; } openProjects(); } }
    });
  });
  $('pj').classList.add('on');
}
async function newProject() {
  if (S.g && !(await ask('지금 작업은 작업 목록에 저장돼 있어요. 새 작업을 시작할까요?'))) return;
  clearTimeout(pSaveT); S.pid = null; S.pname = ''; try { localStorage.removeItem('akeiby-pid'); localStorage.removeItem('akeiby-pkg-v2'); } catch (e) { }
  location.reload();
}
/* ---------- persistence (this browser only) ---------- */
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('akeiby-pkg-v2', JSON.stringify(project())); } catch (e) { try { localStorage.removeItem('akeiby-pkg-v2'); } catch (e2) { } } }, 400); saveProjectSoon(); }   // 너무 크면 작업 목록(IndexedDB)에만 저장
function restore() {
  try { S.pid = localStorage.getItem('akeiby-pid') || null; } catch (e) { }
  let p = null; try { p = JSON.parse(localStorage.getItem('akeiby-pkg-v2') || 'null'); } catch (e) { }
  if (p && p.v) { loadProject(p).catch(() => { }); return; }
  // 브라우저 기본 저장 공간에 없으면 작업 목록에서 마지막 작업을 되살림
  if (S.pid && window.indexedDB) {
    pdo('readonly', s => s.get(S.pid)).then(rec => { if (rec && rec.data) { S.pname = rec.custom ? rec.name : ''; loadProject(rec.data).then(() => toast(`‘${rec.name}’ 작업을 이어서 열었어요`)); } else copyToForm(); }).catch(() => copyToForm());
    return;
  }
  // earlier version of this tool: bring over the dieline and copy, then lay out with the new design
  let o = null; try { o = JSON.parse(localStorage.getItem('akeiby-pkg') || 'null'); } catch (e) { }
  if (o && o.v) {
    const c = o.copy || {};
    Object.assign(S.copy, { nameKo: c.nameKo || '', nameEn: c.nameEn || '', qty: c.qty || c.desc || '', back: c.back || '', recycle: c.recycle !== false, notes: c.notes || [] });
    copyToForm();
    if ($('slUrl')) { $('slUrl').value = o.url || ''; $('lkNo').value = o.no || ''; }
    if (o.file) setDie(o.file.name, unb64(o.file.b64), true).then(() => toast('이전 작업의 칼선과 문안으로 새 디자인을 앉혔어요', 4000)).catch(() => { });
    return;
  }
  copyToForm();
}
let lastErrT = 0;
const onErr = m => { if (Date.now() - lastErrT < 4000) return; lastErrT = Date.now(); toast('문제가 생겼어요: ' + String(m || '').slice(0, 80) + ' (작업은 자동 저장돼 있어요)', 5000); };
window.addEventListener('error', e => { if (e.message && !/ResizeObserver/.test(e.message)) onErr(e.message); });
window.addEventListener('unhandledrejection', e => onErr(e.reason && (e.reason.message || e.reason)));
window.__ak = { get S() { return S; }, get BRAND() { return BRAND; }, zones, freeEl, zoneFor, render, pdo, loadProject, restore, setSel, inspector, useBrand, autoLayout, preflight };
}
