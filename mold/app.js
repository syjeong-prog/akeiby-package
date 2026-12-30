{
/* 단상자 작업기 안에서 열리면(#in-색상) 저장과 Claude 호출을 바깥 페이지(src/mold-host.js)에 맡긴다 */
const EMB = /^#in-([0-9a-f]{6})$/i.exec(location.hash); let HOST = null; if (EMB) { try { HOST = window.parent.MoldHost || null; } catch (e) { } document.documentElement.style.setProperty('--brand', '#' + EMB[1]); }
const CLA = HOST ? HOST.claude : window.claude;
const $ = i => document.getElementById(i), KEY = 'bottle-drawing-v1', NS = 'http://www.w3.org/2000/svg', clone = o => JSON.parse(JSON.stringify(o)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NAMES = {mist: ['칼라', '슬리브', '버튼'], lotion: ['칼라', '목', '펌프 헤드'], foam: ['칼라', '목', '펌프 헤드'], cap: ['캡'], flip: ['원터치 캡'], jar: ['뚜껑'], tube: ['캡'], dropper: ['칼라', '고무 벌브'], trigger: ['칼라', '몸통']};
const DEF = {brand: '', name: '50ml 세로 볼륨 미스트 용기 (예시)', fill: 50, head: 14, w: 48, h: 51, maxH: '', maxC: 25, low: true, empty: true, must: '스프레이는 최대한 낮게 (2.5cm 이하)\n고리는 본체와 일체형', sec: 'fluted', count: 10, depth: 5.4, domed: true, dr: 60, cr: 12, rb: 10, rs: 12, loop: true, hole: 3.2, kr: true, ct: 'mist', neck: 'auto', desc: '', oc: true, mat: 'PP', color: '반투명 유백', wall: 1, demo: true,
  m: {cx: 450, bottom: 900, top: 460, hw: 208, prof: [[0, 1], [1, .8]], stack: [[182, 120], [139, 34], [121, 115]], cap: [269, 256]}};
/* 용기 종류마다 처음 모양: n 이름, f 용량, hr 높이/폭, top 위쪽 폭 비율, 나머지는 입력값 */
const TY = {
  mist: {n: '미스트'}, lotion: {n: '펌프 용기', f: 200, hr: 1.9, S: {mat: 'PET', rs: 14, rb: 8}, req: ['펌프는 잠금 기능 포함']}, foam: {n: '거품 펌프 용기', f: 150, hr: 1.9, S: {mat: 'PET', rs: 10, rb: 8}, req: ['펌프는 잠금 기능 포함', '펌프를 덮는 캡 포함']},
  jar: {n: '크림 용기', f: 50, hr: .62, S: {mat: 'PP', rs: 2, rb: 8, wall: 2}, req: ['속뚜껑(중간 마개) 포함', '스패출러 포함']}, tube: {n: '튜브', f: 50, hr: 2.1, top: .637, S: {mat: 'PE', wall: .5, sec: 'tube'}, req: ['캡 바닥으로 세워지게']},
  flip: {n: '원터치 캡 용기', f: 200, hr: 2.3, S: {mat: 'PET', rs: 18, rb: 8}, req: ['캡과 본체 폭이 이어지게']}, cap: {n: '돌림 캡 용기', f: 150, hr: 2, S: {mat: 'PET', rs: 14, rb: 8}, req: ['속마개 포함']},
  dropper: {n: '스포이드 용기', f: 30, hr: 1.9, S: {mat: '유리', rs: 14, rb: 6, wall: 2}, req: ['스포이드 유리관은 바닥 가까이까지']}, trigger: {n: '분무기 용기', f: 400, hr: 2, S: {mat: 'HDPE', rs: 20, rb: 8}, req: ['안개 분사와 직선 분사 전환']}};
const REQ = ['전체 높이 15cm 이하', '라벨 붙일 면은 평평하게', '로고는 음각으로', '바닥에 재질 표시'], ONE = ['cap', 'flip', 'jar', 'tube'];
let boxMode = null, rect = null, det = null, busyRot = false;
let S = clone(DEF), photo = null, model = null, pages = null, tab = 0, zoom = 1, hist = [], sample = null, dl = null, ctl = null, timer = 0, saveT = 0, fontsOk = false, probs = [];
const toast = t => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); };
const nameFor = i => (NAMES[S.ct] || NAMES.mist)[i] || '부품 ' + (i + 1);
const linesOf = t => t.split('\n').map(s => s.trim()).filter(Boolean);

/* ---- 요청사항 문장에서 숫자 조건 읽기 ----
   부품 이름이 붙은 값은 그 부품 것으로만 읽는다. 확실하지 않은 것은 계산에 넣지 않고 no에 모아 화면에 알린다 */
const PART = [['over', '오버캡|겉캡|캡|뚜껑'], ['clos', '스프레이|미스트|펌프|마개|스포이드|스포이트|분무기|트리거'], ['bit', '버튼|헤드|칼라|노즐|벌브|슬리브|토출구|손잡이|속마개|속뚜껑'], ['loop', '고리|키링|체인|(?<![가-힣])링'], ['neck', '입구|넥|(?<![가-힣])목(?![가-힣]*표)'], ['bot', '바닥|밑면|밑부분'], ['etc', '라벨|로고|글자|인쇄|스티커|단상자|상자|박스'], ['body', '본체|용기|몸통|바디|공병|병(?![가-힣]*뚜껑)|전체|전고|제품|총']];
const partRe = new RegExp(PART.map(p => `(${p[1]})`).join('|'), 'g'), kindOf = m => PART[m.slice(1).findIndex(x => x !== undefined)][0];
const partsIn = t => [...t.matchAll(partRe)].map(m => ({k: kindOf(m), t: m[0], i: m.index}));
const FILL = /(캡|뚜껑|마개|펌프|스프레이)(을|를|까지)?\s*(포함(해서|하여|한|해)?|닫은|닫고)|(거품\s*)?(캡|펌프|스프레이|미스트|분무기|스포이드|크림|튜브)\s*(용기|병)|살두께|두께|외경|직경|지름|너비|폭|전고|높이|길이|본체|용기|몸통|바디|제품|전체|공병|병|총|크기|사이즈|치수|내용량|용량|충전량|충전|최대한|최대|최소|가능한|반드시|약|대략|정도|살|벽|옆면/g;
const bare = t => !t.replace(FILL, ' ').replace(/(^|\s)(으로|은|는|이|가|의|을|를|도|한)(?=\s|$)/g, ' ').replace(/[\s:=()\[\].,Øøφ-]/g, '');   // 아는 말만 있으면 참
/* 부정하는 말. 끝맺음마다 다르니 넓게 잡고, 확실하지 않으면 계산에 넣지 않는다 */
const NEG = '아(?:니|님|닌|닙|닐|녜|녀|냐|녔)|않|(?<![가-힣])안(?:\\s+(?!쪽|지름|치수|면)[가-힣]|(?=[함해하합할했됨돼되됩된될씀쓰써씁쓸넣나들맞원]|필요))|(?<![가-힣])못|없|말고|지\\s*(?:말|마)|말\\s*것|마세요|빼|제외|금지|불가|대신|취소|삭제|싫|반대|미(?:적용|출시|포함|사용|해당)|이외|(?<=\\s|[A-Za-z])외(?:에|의|\\s)|(?<![A-Za-z])[xX](?![A-Za-z×\\d]|\\s*\\d)';
const UNSURE = /\?|인가요|일까|[인일]지(?![가-힣])|여부|미정|고민|보류/, OTHER = '내용물|충전|라벨|스티커|로고|글자|인쇄|코팅|후가공|단상자|상자|박스|고리|키링|무늬';
const clean = t => t.replace(/넘(어가)?지\s*(않|말|마)[가-힣]*|안\s*넘[가-힣]*/g, ' ').replace(new RegExp(`(${OTHER})(은|는|이|가|을|를|도|에|\\s|포함|충전|인쇄|부착|넣지|하지|필요)*(${NEG})[가-힣]*`, 'g'), ' ')   // 다른 것을 부정하는 말과 '깨지지 않게' 같은 말은 뺀다
  .replace(/([가-힣]+)지\s*않(게|도록|아야)[가-힣]*/g, (m, v) => /^(하|되|쓰|넣|이)$|(사용|적용|출시|포함|납품)[하되]$/.test(v) ? m : ' ');
const NOT = {test: t => new RegExp(NEG).test(clean(t)) || UNSURE.test(t)};
const BAN = new RegExp(`(${NEG})[가-힣]*\\s*([가-힣]+\\s*)?(재질|소재|폭|너비|지름|높이|용량|크기|치수|두께|것|거)(은|는|이|가)?[\\s:=]*$`);   // "쓰면 안 되는 재질은 PET"처럼 앞에서 부정
const OR = /아니면|또는|혹은|(?<![A-Za-z])or(?![A-Za-z])|(PETG|PCTG|PET|HDPE|LDPE|PP|PE)\s*(이?나|이?든)(?![가-힣])/i;   // 둘 중 하나를 고르는 말
const LINK = /^\s*([~–-]|에서|부터|내지|또는|혹은|아니면|or|이?나(?![가-힣]))|^\s*(이상|초과|이하|미만)?(이고|이며|에서|부터)?\s*(최대|최소)?\s*$/i;   // 앞뒤 숫자가 한 범위이거나 고르는 값
const LIMIT = /이하|미만|이내|넘지|안\s*넘|까지|안쪽|보다\s*(작|낮|짧)/;
const EMPTY = /공병|빈\s*(병|용기)/, NOTEMPTY = new RegExp(`^(으로|로|이|은|는|가|를|을|도|\\s|출시|납품|판매|상태|제공|생산|제작|발주|제품|사용|필요|절대|하는|하면|하지|하|되면|되지|되|게|것|건|거|\\()*(${NEG})`);
/* 공병이면 true, 아니라고 하면 false, 확실하지 않으면 null */
function readEmpty(c) {
  const e = c.match(EMPTY), t = clean(c.slice(e.index + e[0].length)), n = (t.match(new RegExp(NEG, 'g')) || []).length;
  if (OR.test(c) || UNSURE.test(c) || n > 1) return null; if (n) return NOTEMPTY.test(t) ? false : null; return /충전|채워|채움|담아/.test(t) || new RegExp(`(${NEG})[가-힣]*\\s*$`).test(clean(c.slice(0, e.index)).replace(/.*말고\s*$/, '')) ? null : true;
}
const volU = u => /^(ml|cc|밀리리터|미리리터|리터|l)$/.test(u);
function readMust(src) {
  const r = {}, said = {}, no = [], ask = [], set = (k, v, t) => { r[k] = v; said[k] = t; }, one = ONE.includes(S.ct), mats = [];
  for (const raw of src.normalize('NFKC').split('\n')) {
    const line = raw.replace(/^\s*(\d+[.)]\s+|[-*•·]\s*)/, '').trim(); let part = '', miss = false, which = false, named = false; if (!line) continue; const turn = new RegExp(`[,;·/.]\\s*(${NEG})`).test(clean(line));   // "본체 폭 60mm, 아닙니다"
   
    for (const c of line.replace(/(이상|초과|이하|미만|부터|에서)\s*,\s*(?=(최대|최소)?\s*\d)/g, '$1 ').replace(/,\s*(?=(최대|최소)\s*\d)/g, ' ').split(/,(?!\d{3}(?!\d))|[;/·]|\s그리고\s|\s및\s/)) {
      const P = partsIn(c); let last = 0, held = part;
      const X = [...c.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(ml|cc|밀리리터|미리리터|미리|리터|l(?![a-z])|mm|cm|밀리|센치미터|센티미터|센치|센티)?/gi)], U = X.map(x => (x[2] || '').toLowerCase()), linked = i => i > 0 && i < X.length && (!U[i - 1] || !U[i] || volU(U[i - 1]) === volU(U[i])) && LINK.test(c.slice(X[i - 1].index + X[i - 1][0].length, X[i].index));
      for (const [i, x] of X.entries()) {
        const ctx = c.slice(last, x.index), rest = c.slice(x.index + x[0].length), after = rest.split(/\d/)[0], v0 = +x[1].replace(/,/g, ''), u = (x[2] || '').toLowerCase(), own = partsIn(ctx).pop(), size = /폭|너비|지름|직경|외경|높이|길이|두께|구멍|Ø|φ/i.test(ctx); last = x.index + x[0].length;
        if (!u) { if (size || /용량|파이/.test(ctx) || /^\s*(~|x|×|파이|인치|온스|oz)/i.test(after)) miss = true; if (own) part = own.k; continue; }
        const range = linked(i) || linked(i + 1) || (X.length > 1 && /사이(?!즈)/.test(c)) || /~\s*$/.test(ctx) || /^\s*(~|x|×)/i.test(after) || /[x×]\s*$/i.test(ctx), over = /이상|초과|(?<!안\s*)넘(?!지)|보다\s*(크|높|길)/.test(after), neg = turn || NOT.test(after) || BAN.test(clean(ctx)), but = /이상|초과/.test(after) ? ' (이상 조건에서 이 값으로 정함)' : /이하|미만|이내|넘지/.test(after) ? ' (이하 조건에서 이 값으로 정함)' : '', next = after.match(/^\s*(?:짜리|의|인)?\s*/)[0].length, nx = own ? null : partsIn(after).find(p => p.i === next), k = own ? own.k : nx ? nx.k : part; if (own || nx) part = k; let ok = false;
        const liter = volU(u) || (u === '미리' && !size);
        if (range || neg) ok = false;
        else if (liter) { const v = u === '리터' || u === 'l' ? v0 * 1000 : v0; if (bare(ctx) && (!own || k === 'body') && !/^\s*(리필|샘플|씩)/.test(after) && v >= 1 && v <= 5000) { set('fill', v, `용량 ${v}ml`); ok = true; } }
        else {
          const q = +(/^(cm|센)/.test(u) ? v0 * 10 : v0).toFixed(3), tall = /높이|길이|전고/.test(ctx), wide = /폭|너비|지름|직경|외경/.test(ctx), strict = /미만|초과/.test(after), body = (!k || k === 'body') && bare(ctx);
          if (k === 'loop' || !k) { if (/구멍/.test(ctx) && bare(ctx.replace(/구멍|고리|키링/g, ' ')) && q >= 1.5 && q <= 15 && !over) { set('hole', q, `고리 구멍 ${q}mm`); ok = true; } }
          if (!ok && body && /두께/.test(ctx)) { if (q >= .5 && q <= 4) { set('wall', q, `살두께 ${q}mm${but}`); ok = true; } }
          else if (!ok && body && wide && !tall) { if (q >= 10 && !strict) { set('w', q, `본체 폭 ${q}mm${but}`); ok = true; } }
          else if (!ok && body && tall && !wide) { if (/전체|전고|총/.test(ctx)) { if (q >= 10 && !over) { set('maxH', q, `전체 높이 ${q}mm 이하`); ok = true; } } else if (!named && !/본체|몸통|바디/.test(c.slice(0, x.index)) && (LIMIT.test(after) || /최대/.test(ctx))) { which = ok = true; } else if (q >= 10 && !strict) { set('h', q, `본체 높이 ${q}mm${but}`); ok = true; } }
          else if (!ok && (k === 'clos' || (one && k === 'over')) && !wide && !/두께|구멍/.test(ctx) && /높이|길이|낮|짧/.test(ctx + after) && !over && q >= 5 && bare(ctx.replace(new RegExp(PART[0][1] + '|' + PART[1][1] + '|낮게|낮은|짧게|짧은', 'g'), ' '))) { set('maxC', q, `마개 높이 ${q}mm 이하`); ok = true; }
        }
        if (!ok) miss = true;
      }
      for (const m of c.matchAll(/(?<![A-Za-z])(PETG|PCTG|PET|HDPE|LDPE|PP|PE)(?![A-Za-z])/gi)) {   // 재질은 바로 붙은 부품 이름이 먼저
        const a = c.slice(0, m.index), b = c.slice(m.index + m[0].length), near = P.filter(p => p.i < m.index && /^\s*(은|는|이|가|의|도)?\s*(재질|소재)?(은|는|이|가|도)?\s*[:=(]?\s*$/.test(c.slice(p.i + p.t.length, m.index))).pop(), foll = P.find(p => p.i >= m.index + m[0].length && /^\s*(재질|소재)?(의|로 된|으로 된)?\s*$/.test(b.slice(0, p.i - m.index - m[0].length))), any = near || foll || P.filter(p => p.i < m.index).pop() || P.find(p => p.i > m.index), k = any ? any.k : held;
        if ((k && k !== 'body') || OR.test(c) || turn || BAN.test(clean(a)) || NOT.test(b.split(/PETG|PCTG|PET|HDPE|LDPE|PP|PE/i)[0])) miss = true; else mats.push([m[1].toUpperCase(), line]);
      }
      if (P.length) part = P[P.length - 1].k; if (/본체|몸통|바디/.test(c)) named = true;
      if (/공병|빈\s*(병|용기)/.test(c)) { const e = turn ? null : readEmpty(c); if (e === null) miss = true; else if (!e) set('empty', false, '공병 아님'); else if (r.empty !== false) set('empty', true, '공병으로 출시'); }
      const lo = !one && c.match(/(스프레이|펌프|마개|분무기|스포이드)([^\d]*?)(낮|짧)(.*)/); if (lo) { if (turn || /(안|덜)\s*$/.test(lo[2]) || /^(지|추지|아지)/.test(lo[4]) || NOT.test(lo[4])) miss = true; else r.low = true; }
    }
    if (which) ask.push(line); if (miss) no.push(line);
  }
  const kinds = [...new Set(mats.map(m => m[0]))]; if (kinds.length === 1) set('mat', kinds[0], '재질 ' + kinds[0]); else mats.forEach(m => { if (!no.includes(m[1])) no.push(m[1]); });
  if (r.low) { if (r.maxC) delete r.low; else said.low = '마개를 최대한 낮게'; } return {r, said, no, ask};
}
/* 요청사항에서 온 값은 S.auto에 [넣은 값, 원래 값]으로 적어 두고, 그 문장이 없어지면 원래 값으로 되돌린다. 그 뒤에 칸에서 고친 값은 건드리지 않는다 */
const same = (a, b) => String(a) === String(b);
function applyMust(set) {
  const {r} = readMust(S.must); if (!S.auto) { const d = {low: false, empty: false, mat: (TY[S.ct].S || {}).mat || '', wall: (TY[S.ct].S || {}).wall || 1, hole: DEF.hole, fill: S.fill}; S.auto = {}; for (const k in r) if (same(S[k], r[k])) S.auto[k] = [r[k], k in d ? d[k] : '']; }
  if (set) { const was = S.auto, now = {}; for (const k in was) if (!(k in r) && same(S[k], was[k][0])) S[k] = was[k][1]; for (const k in r) { if (k in was && same(was[k][0], r[k]) && !same(S[k], r[k])) { now[k] = was[k]; continue; } now[k] = [r[k], k in was && same(S[k], was[k][0]) ? was[k][1] : S[k]]; S[k] = r[k]; } S.auto = now; }
  told();
}
const clash = () => { const {r, said} = readMust(S.must); return Object.keys(said).filter(k => !same(S[k], r[k])).map(k => said[k]); };   // 칸의 값과 다른 요청
function told() {
  const {r, said, no, ask} = readMust(S.must), L = Object.keys(said), yes = L.filter(k => same(S[k], r[k])).map(k => said[k]), own = clash(), put = (id, t) => { $(id).hidden = !t; $(id).textContent = t; };
  put('read', yes.length ? '계산에 반영했어요: ' + yes.join(', ') : ''); put('unread', [ask.length ? '전체 높이인지 본체 높이인지 적어 주세요. 아직 계산에 넣지 않았어요: ' + ask.join(' / ') : '', no.length ? '계산에 넣지 못했어요. 도면에는 글로만 들어가요: ' + no.join(' / ') : '', own.length ? '칸에 적은 값이 달라서 칸의 값으로 계산해요: ' + own.join(', ') : ''].filter(Boolean).join('\n'));
}
const mine = k => !!(S.touched && S.touched[k]) && S[k] !== '', touch = k => { S.touched = {...S.touched, [k]: 1}; };   // 사람이 직접 넣은 값인지
const auto = k => !!(S.auto && S.auto[k]) && same(S[k], S.auto[k][0]);   // 요청사항에서 온 값인지
const pick = (k, v) => { if (mine(k)) return S[k]; if (auto(k)) { S.auto[k] = [S.auto[k][0], v]; return S[k]; } return v; };   // 직접 넣은 값과 요청사항 값은 두고, 나머지만 새 값으로

/* ---- 상태 -> 계산용 spec ---- */
function spec(neck) {
  const m = S.m, W = 2 * m.hw * Math.max(...m.prof.map(p => p[1])), nk = neck || (S.neck === 'auto' ? '20/410' : S.neck), secs = {round: {type: 'round'}, fluted: {type: 'fluted', count: +S.count || 10, flute_depth_ratio: S.depth / 100, domed: S.domed}, oval: {type: 'oval', depth_ratio: S.dr / 100}, rounded_rect: {type: 'rounded_rect', depth_ratio: S.dr / 100, corner_ratio: S.cr / 100}};
  let maxC = +S.maxC || 0; if (S.low && !maxC) maxC = Math.round((Geom.neckFinish(nk).H + 11.7) * 2) / 2;
  secs.tube = {type: 'tube'};
  return {closedShot: S.oc && S.closed || null, photo_turn: S.ct === 'tube' && S.rot === 2, brand: S.brand, product_name: S.name || '용기', anchor: {cx: m.cx, hw: W / 2, bottom: m.bottom, ctop: m.top - m.stack.reduce((a, s) => a + s[1], 0)}, fill_ml: clamp(+S.fill || 50, 1, 5000), headspace_pct: +S.head, size: {width_mm: +S.w || 0, height_mm: +S.h || 0}, limits: {max_total_height_mm: +S.maxH || 0},
    body: {height_ratio: (m.bottom - m.top) / W, profile: m.prof, bottom_radius_ratio: S.rb / 100, shoulder_radius_ratio: S.rs / 100, section: secs[S.sec], wall_mm: +S.wall || 1, material: S.mat, color: S.color},
    neck: {finish: nk}, closure: {type: S.ct, max_height_mm: maxC, said: auto('maxC'), stack_ratio: m.stack.map((s, i) => [nameFor(i), s[0] / W, s[1] / W]), desc: S.desc},
    overcap: {enabled: S.oc, od_ratio: m.cap[0] / W, height_ratio: m.cap[1] / W}, loop: {enabled: S.loop, hole_mm: +S.hole || 3.2, keyring: S.kr}, must: linesOf(S.must), empty: !!S.empty};
}
const AUTO = {mist: ['18/410', '20/410', '24/410'], lotion: ['24/410', '28/410', '33/400'], cap: ['18/410', '20/410', '24/410', '28/410', '33/400', '38/400'], foam: ['40/400', '43/400'], jar: ['33/400', '38/400', '43/400', '48/400', '53/400', '58/400', '63/400', '70/400', '89/400'], tube: ['18/400', '20/400', '22/400', '24/400'], flip: ['18/410', '20/410', '24/410', '28/410'], dropper: ['18/400', '20/400'], trigger: ['28/400', '28/410']};
const badFill = () => !(+S.fill >= 1 && +S.fill <= 5000);
function build() {
  if (badFill()) throw Object.assign(Error('용량'), {quiet: 1});
  let nk = S.neck; if (nk === 'auto') {   // 마개 폭에 맞는 규격 고르기. 크기가 넥에 따라 달라져서 두 번 맞춘다
    const c = AUTO[S.ct], W0 = 2 * S.m.hw * Math.max(...S.m.prof.map(p => p[1])), T = n => Geom.neckFinish(n).T; nk = c[0];
    for (let i = 0; i < 2; i++) { const g = new Geom.Model(spec(nk)), top = g.b.tube ? g.D : S.sec === 'fluted' && S.domed ? 1e9 : 2 * g.b.par(Math.max(g.b.rb, g.H - g.b.rs - .1))[0], d = S.m.stack[0][0] / W0 * g.W, ok = c.filter(n => T(n) <= top - 1 && (S.ct !== 'jar' || T(n) + 3.3 <= Math.max(top, d) + .3)); nk = (ok.length ? ok : c.slice(0, 1)).reduce((a, b) => Math.abs(T(b) + 3.3 - d) < Math.abs(T(a) + 3.3 - d) ? b : a); }
  }
  const sp = spec(nk); model = new Geom.Model(sp); model.neckUsed = nk; probs = [];
  if (fontsOk) { pages = Sheets.make(model, sp, S.demo ? null : photo); probs = [...new Set(pages.flatMap(p => p.prob))]; }
}
function calc() { clearTimeout(timer); timer = setTimeout(() => { try { build(); } catch (e) { if (!e.quiet) console.error(e); model = pages = null; } results(); if (tab) drawSheet(); }, 120); }
function results() {
  const N = $('nums'), W = $('warn'); N.textContent = W.textContent = ''; const li = (t, bad) => { const e = document.createElement('li'); e.textContent = t; if (bad) e.className = 'bad'; W.append(e); }; if (badFill()) { li(String(S.fill).trim() ? '용량은 1ml부터 5000ml까지 넣을 수 있어요.' : '용량을 적어 주세요. 용량이 있어야 치수를 계산해요.', 1); return; } if (!model) { li('이 값으로는 계산이 안 돼요. 방금 바꾼 값을 되돌려 주세요.', 1); return; }
  const m = model, f = x => String(+x.toFixed(1)); [['본체', m.b.tube ? `Ø${f(m.D)} × ${f(m.H)}mm, 끝 폭 ${f(m.W)}mm` : m.b.dr < .999 ? `${f(m.W)} × ${f(m.D)} × ${f(m.H)}mm` : `Ø${f(m.W)} × ${f(m.H)}mm`], ['전체 높이', f(m.top) + 'mm'], ['입구까지', m.vol.toFixed(0) + 'ml'], [Sheets.NM[m.ct], f(m.ch) + 'mm'], ['넥', m.neckUsed + (S.neck === 'auto' ? ' (자동)' : '')], ...(m.oc ? [['캡', `Ø${f(m.cod)} × ${f(m.chh)}mm`]] : [])].forEach(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); N.append(d); });
  if (S.demo) li('사진 없이 기본 모양으로 그린 도면이에요. 점을 끌어 모양을 바꾸거나 사진을 올려 주세요.'); m.warn.forEach(w => li(w.t, w.bad)); if (m.uc) li(`세로 볼륨의 골이 깊어 금형에서 뺄 때 약 ${f(m.uc)}mm 걸릴 수 있어요. 제조사 확인이 필요해요.`); probs.forEach(p => li(p, 1));
}

/* ---- 사진 위 맞추기 ---- */
const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };
let handles = [];
function overlay() {
  const o = $('ov'), m = S.m; if (!photo) return; const u = photo.w / (parseFloat(o.style.width) || 600); o.textContent = ''; o.setAttribute('viewBox', `0 0 ${photo.w} ${photo.h}`); el('image', {href: photo.url, width: photo.w, height: photo.h}, o);
  o.classList.toggle('pick', !!boxMode); if (boxMode) { el('rect', {x: 0, y: 0, width: photo.w, height: photo.h, fill: '#0f172a', opacity: .28, 'pointer-events': 'none'}, o); if (rect) { const [a, b, c, d] = norm(rect); el('image', {href: photo.url, width: photo.w, height: photo.h, style: `clip-path:inset(${b}px ${photo.w - c}px ${photo.h - d}px ${a}px)`, 'pointer-events': 'none'}, o); el('rect', {x: a, y: b, width: c - a, height: d - b, fill: 'none', stroke: '#f2652a', 'stroke-width': 3 * u, 'stroke-dasharray': `${8 * u} ${5 * u}`}, o); } return; }
  const W = 2 * m.hw * Math.max(...m.prof.map(p => p[1])), H = m.bottom - m.top, sp = spec('18/410'); let P = '';
  try { const b = new Geom.Body(sp, W, H, 0, 0, Geom.neckFinish('18/410')), R = b.zs(40).map(z => [b.ext(clamp(z, H * .001, H * .999))[0], m.bottom - z]); P = 'M' + R.map(p => `${m.cx + p[0]} ${p[1]}`).join('L') + 'L' + R.reverse().map(p => `${m.cx - p[0]} ${p[1]}`).join('L') + 'Z'; } catch (e) { }
  const sty = c => ({fill: c + '14', stroke: c, 'stroke-width': 2.2 * u}); el('path', {d: P, ...sty('#e4003c'), style: 'cursor:move', 'data-h': 'move'}, o); let y = m.top; m.stack.forEach(s => { el('rect', {x: m.cx - s[0] / 2, y: y - s[1], width: s[0], height: s[1], ...sty('#1257ff'), 'pointer-events': 'none'}, o); y -= s[1]; }); if (S.oc) el('rect', {x: m.cx - m.cap[0] / 2, y: m.top - m.cap[1], width: m.cap[0], height: m.cap[1], rx: 14 * u, ...sty('#0a8f45'), fill: 'none', 'stroke-dasharray': `${7 * u} ${5 * u}`, 'pointer-events': 'none'}, o);
  handles = []; let ly = 1e9; const H1 = (k, x, y, c, t, side) => { let ty = y; if (k[0] === 's') { if (ty > ly - 16 * u) ty = ly - 16 * u; ly = ty; } handles.push(k); if (t) { const e = el('text', {x: x + (side || 1) * 14 * u, y: ty + 4.5 * u, 'font-size': 13 * u, 'stroke-width': 4 * u, fill: c, 'text-anchor': side < 0 ? 'end' : 'start', 'pointer-events': 'none'}, o); e.textContent = t; } el('circle', {cx: x, cy: y, r: 7 * u, class: 'hd', stroke: c, style: `stroke-width:${3 * u}`}, o); el('circle', {cx: x, cy: y, r: 18 * u, class: 'hit', 'data-h': k, tabindex: 0, role: 'slider', 'aria-label': t || k}, o); };
  m.prof.forEach((p, i) => S.sec === 'tube' && i || H1('p' + i, m.cx + m.hw * p[1], m.bottom - p[0] * H - (i ? 0 : Math.min(H * .1, 26 * u)) + (i === m.prof.length - 1 ? Math.min(H * .1, 26 * u) : 0), '#e4003c', i === 0 ? (S.sec === 'tube' ? '끝 폭' : '아래 폭') : i === m.prof.length - 1 ? '위 폭' : '')); H1('bottom', m.cx, m.bottom, '#e4003c', S.sec === 'tube' ? '끝' : '바닥'); H1('top', m.cx - W * .3, m.top, '#e4003c', '어깨', -1); y = m.top; m.stack.forEach((s, i) => { y -= s[1]; H1('s' + i, m.cx + s[0] / 2, y, '#1257ff', nameFor(i)); }); if (S.oc) H1('cap', m.cx - m.cap[0] / 2, m.top - m.cap[1], '#0a8f45', '캡', -1);
}
function moveH(k, x, y, d) {
  const m = S.m, H = m.bottom - m.top, mn = 6; if (k === 'move') { m.cx += d[0]; m.top += d[1]; m.bottom += d[1]; } else if (k === 'bottom') m.bottom = Math.max(y, m.top + 30); else if (k === 'top') { const v = Math.min(y, m.bottom - 30); m.top = v; }
  else if (k[0] === 'p') { const i = +k.slice(1), p = m.prof[i]; p[1] = clamp(Math.abs(x - m.cx) / m.hw, .1, 4); if (i && i < m.prof.length - 1) p[0] = clamp((m.bottom - y) / H, m.prof[i - 1][0] + .04, m.prof[i + 1][0] - .04); } else if (k[0] === 's') { const i = +k.slice(1); let b = m.top; for (let j = 0; j < i; j++) b -= m.stack[j][1]; m.stack[i] = [Math.max(mn, 2 * Math.abs(x - m.cx)), Math.max(mn, b - y)]; } else if (k === 'cap') m.cap = [Math.max(mn, 2 * Math.abs(x - m.cx)), Math.max(mn, m.top - y)];
}
let drag = null; const pt = e => { const r = $('ov').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * photo.w, (e.clientY - r.top) / r.height * photo.h]; };
const norm = r => [Math.max(0, Math.min(r[0], r[2])), Math.max(0, Math.min(r[1], r[3])), Math.min(photo.w, Math.max(r[0], r[2])), Math.min(photo.h, Math.max(r[1], r[3]))];
$('ov').addEventListener('pointerdown', e => { if (boxMode) { e.preventDefault(); const p = pt(e); rect = [...p, ...p]; $('ov').setPointerCapture(e.pointerId); overlay(); return; } const k = e.target.dataset && e.target.dataset.h; if (!k) return; e.preventDefault(); push(); drag = {k, p: pt(e)}; $('ov').setPointerCapture(e.pointerId); });
$('ov').addEventListener('pointermove', e => { if (boxMode) { if (rect) { const p = pt(e); rect[2] = p[0]; rect[3] = p[1]; overlay(); } return; } if (!drag) return; const p = pt(e); moveH(drag.k, p[0], p[1], [p[0] - drag.p[0], p[1] - drag.p[1]]); drag.p = p; overlay(); calc(); });
for (const n of ['pointerup', 'pointercancel']) $('ov').addEventListener(n, () => { if (boxMode) { const r = rect && norm(rect); rect = null; if (r && n === 'pointerup' && r[2] - r[0] > photo.w * .03 && r[3] - r[1] > photo.h * .03) picked(r); else overlay(); return; } if (drag) { drag = null; keep(); } });
$('ov').addEventListener('keydown', e => { const k = e.target.dataset && e.target.dataset.h, d = {ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2]}[e.key]; if (!k || !d) return; e.preventDefault(); push(); moveH(k, +e.target.getAttribute('cx') + d[0], +e.target.getAttribute('cy') + d[1], d); overlay(); const n = $('ov').querySelector(`[data-h="${k}"]`); if (n) n.focus(); calc(); keep(); });
$('bAdd').onclick = () => { const p = S.m.prof; if (p.length >= 8) return toast('점은 8개까지 넣을 수 있어요'); push(); let b = 0, g = 0; for (let i = 1; i < p.length; i++) if (p[i][0] - p[i - 1][0] > g) { g = p[i][0] - p[i - 1][0]; b = i; } p.splice(b, 0, [(p[b][0] + p[b - 1][0]) / 2, (p[b][1] + p[b - 1][1]) / 2]); change(); };
$('bDel').onclick = () => { const p = S.m.prof; if (p.length < 3) return toast('위와 아래 점은 꼭 필요해요'); push(); let b = 1, g = 9; for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], c = p[i + 1], d = Math.abs(p[i][1] - (a[1] + (c[1] - a[1]) * (p[i][0] - a[0]) / (c[0] - a[0]))); if (d < g) { g = d; b = i; } } p.splice(b, 1); change(); };

/* ---- 화면 ---- */
function layout() {
  const w = $('wrap'), bw = w.clientWidth - 30, bh = w.clientHeight - 30, sheet = tab > 0; $('ov').style.display = sheet ? 'none' : ''; $('sheet').hidden = !sheet; $('addP').hidden = sheet || S.sec === 'tube' || !!boxMode; $('cancelB').hidden = sheet || !boxMode; $('tip').hidden = sheet;
  if (sheet) drawSheet(); else if (photo) { const s = Math.min(bw / photo.w, bh / photo.h) * zoom; $('ov').style.width = Math.max(50, photo.w * s) + 'px'; $('ov').style.height = Math.max(50, photo.h * s) + 'px'; overlay(); }
}
function drawSheet() { const c = $('sheet'), w = $('wrap'); if (!pages) { c.width = c.height = 0; c.style.width = c.style.height = '0'; return; } const s = Math.min((w.clientWidth - 30) / Sheets.PW, (w.clientHeight - 30) / Sheets.PH) * zoom, q = Math.min(window.devicePixelRatio || 1, 7000 / (Sheets.PW * s)) * (zoom < 1.5 ? 1.5 : 1); c.width = Math.round(Sheets.PW * s * q); c.height = Math.round(Sheets.PH * s * q); c.style.width = Sheets.PW * s + 'px'; c.style.height = Sheets.PH * s + 'px'; Sheets.paint(c.getContext('2d'), pages[tab - 1], s * q); }
$('tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tab = +b.dataset.t; zoom = 1; tabsUi(); layout(); }; const tabsUi = () => document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', +b.dataset.t === tab));
$('zI').onclick = () => { zoom = Math.min(8, zoom * 1.4); layout(); }; $('zO').onclick = () => { zoom = Math.max(.5, zoom / 1.4); layout(); }; $('zF').onclick = () => { zoom = 1; layout(); };
const ro = new ResizeObserver(() => layout()); ro.observe($('wrap'));

/* ---- 입력 칸 ---- */
const F = ['brand', 'name', 'fill', 'head', 'w', 'h', 'maxH', 'maxC', 'low', 'empty', 'must', 'count', 'depth', 'domed', 'dr', 'cr', 'rb', 'rs', 'loop', 'hole', 'kr', 'neck', 'desc', 'oc', 'mat', 'color', 'wall'];
$('neck').innerHTML = '<option value="auto">자동</option>' + Geom.neckList().map(n => `<option>${n}</option>`).join('');
function form() {
  F.forEach(k => { const e = $(k); if (e === document.activeElement && e.type !== 'checkbox') return; if (e.type === 'checkbox') e.checked = !!S[k]; else e.value = S[k] == null ? '' : S[k]; }); document.querySelectorAll('#sec button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.sec));
  document.querySelectorAll('#types button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.ct)); reqs(); $('secStep').hidden = S.sec === 'tube'; $('lowL').hidden = ONE.includes(S.ct); $('ocL').hidden = ONE.includes(S.ct); $('loopL').hidden = S.sec === 'tube'; $('bBox').hidden = $('bRot').hidden = S.demo; $('bClosed').hidden = S.demo || !S.oc; $('bClosed').textContent = S.closed ? '캡 닫은 모습 지우기' : '캡 닫은 모습 고르기'; $('tab0').textContent = S.demo ? '모양 맞추기' : '사진 맞추기';
  $('oFl').hidden = S.sec !== 'fluted'; $('oDr').hidden = S.sec !== 'oval' && S.sec !== 'rounded_rect'; $('oCr').hidden = S.sec !== 'rounded_rect'; $('oRs').hidden = S.sec === 'fluted' && S.domed; $('oLp').hidden = !S.loop; $('headO').textContent = S.head + '%'; $('depthO').textContent = S.depth + '%'; $('drO').textContent = S.dr + '%'; $('crO').textContent = S.cr + '%'; $('bUndo').disabled = !hist.length; if (S.w || S.h || S.maxH || S.maxC) $('dSize').open = true;
}
const change = () => { form(); if (!tab) overlay(); calc(); keep(); };
let editing = null; F.forEach(k => { const e = $(k); e.addEventListener('focus', () => editing = null); e.addEventListener('input', () => { if (editing !== k) { push(); editing = k; } touch(k); S[k] = e.type === 'checkbox' ? e.checked : e.type === 'range' || k === 'count' ? +e.value : e.value; if (k === 'must') applyMust(true); else told(); if ((k === 'must' || k === 'fill') && +S.fill > 0) S.name = S.name.replace(/^[\d.]+\s*ml/i, S.fill + 'ml'); if (S.demo && S.ct === 'mist' && (k === 'must' || k === 'fill')) ['w', 'h'].forEach(d => { if (!mine(d) && !auto(d) && (S[d] === '' || S[d] === DEF[d])) S[d] = +S.fill === DEF.fill ? DEF[d] : ''; }); if (e.type === 'checkbox') editing = null; change(); }); });
$('sec').onclick = e => { const b = e.target.closest('button'); if (b) { push(); touch('sec'); S.sec = b.dataset.v; change(); } };
/* 사진에서 잰 마개 조각을 종류에 맞는 부품 수로 바꾼다 */
function parts(st, ct, W, H0) {
  const T = Geom.STACK[ct]; if (!st.length) { const h = T.reduce((a, x) => a + x[2], 0), k = H0 ? H0 / h : W; return T.map(x => [x[1] * W, x[2] * k]); } if (st.length === T.length) return st;
  const D = Math.max(...st.map(s => s[0])), H = st.reduce((a, s) => a + s[1], 0), d = Math.max(...T.map(x => x[1])), h = T.reduce((a, x) => a + x[2], 0); if (T.length === 1) return [[D, H]];
  if (ct === 'mist' && st.length === 2) return [st[0], [st[1][0] * 1.08, st[1][1] * .2], [st[1][0], st[1][1] * .8]]; return T.map(x => [x[1] / d * D, x[2] / h * H]);
}
function setType(t) {   // 종류만 바꾸고 사진과 용량, 요청사항은 그대로
  const was = TY[S.ct].S || {}, now = TY[t].S || {}, m = S.m; const own = k => auto(k) ? S.auto[k][1] : S[k]; if (own('wall') === '' || +own('wall') === (was.wall || 1)) S.wall = pick('wall', now.wall || 1); if (!own('mat') || own('mat') === (was.mat || DEF.mat)) S.mat = pick('mat', now.mat || DEF.mat); if (t !== S.ct) S.neck = 'auto';
  if (t === 'tube') { S.sec = 'tube'; m.prof = [[0, 1], [1, .637]]; S.loop = false; } else if (S.sec === 'tube') { S.sec = 'round'; m.prof = [[0, 1], [1, 1]]; } if (t === 'jar') S.rs = pick('rs', 2); else if (S.ct === 'jar') S.rs = pick('rs', 12);
  m.stack = parts(m.stack, t, 2 * m.hw); S.ct = t; if (ONE.includes(t)) { S.oc = S.low = false; S.closed = null; }
}
function base(t) {   // 사진이 없을 때의 기본 모양
  const T = TY[t], one = ONE.includes(t), was = S.auto || {}, had = {touched: S.touched || {}, auto: {}}; for (const k of [...F, 'sec']) if (mine(k) && k !== 'neck' && !(k === 'sec' && (S.sec === 'tube' || t === 'tube')) && !(one && (k === 'oc' || k === 'low')) && !(t === 'tube' && k === 'loop')) had[k] = k in was && String(S[k]) === String(was[k][0]) ? was[k][1] : S[k], k in was && String(S[k]) !== String(was[k][0]) && (had.auto[k] = was[k]);   // 직접 넣은 값은 그대로 둔다
  const keepV = {brand: S.brand, must: S.must === DEF.must ? '' : S.must}, sizes = {}; S = clone(DEF); if (t === 'mist') { if (keepV.must) S.must = keepV.must; if (had.fill && !had.w && !had.h) Object.assign(sizes, {w: '', h: ''}); Object.assign(S, sizes, had, {brand: keepV.brand}); if (had.fill && !had.name) S.name = S.name.replace(/^[\d.]+\s*ml/i, S.fill + 'ml'); return; }
  const st = Geom.STACK[t], h = st.reduce((a, x) => a + x[2], 0), W = Math.min(430, 780 / (T.hr + h)); Object.assign(S, {...keepV, name: `${T.f}ml ${T.n}`, ct: t, fill: T.f, w: '', h: '', maxC: '', low: false, empty: false, sec: 'round', loop: false, oc: false, color: ''}, T.S || {}, had); if (!had.name) S.name = `${S.fill}ml ${T.n}`; S.m = {cx: 450, bottom: 900, top: 900 - W * T.hr, hw: W / 2, prof: [[0, 1], [1, T.top || 1]], stack: st.map(x => [x[1] * W, x[2] * W]), cap: [W * .7, W * .7]};
}
$('types').onclick = async e => {
  const b = e.target.closest('button'); if (!b || (b.dataset.v === S.ct && S.picked)) return; const t = b.dataset.v, nk = t !== S.ct && S.neck !== 'auto'; push(); if (ctl) ctl.abort();
  if (S.demo) { base(t); S.demo = true; } else { const turn = t === 'tube' && !S.rot; setType(t); if (turn) { await rotate(2); msg('튜브는 캡이 위로 가게 돌려서 맞춰요. 도면 첫 장에는 원래 방향으로 들어가요.'); } else if (det) use(det); }
  S.picked = true; tab = 0; tabsUi(); applyMust(true); layout(); change(); if (nk) toast('용기 종류가 바뀌어 넥 규격을 자동으로 돌렸어요');
};
function reqs() {
  const L = [...(TY[S.ct].req || []), ...REQ], has = linesOf(S.must), b = $('reqs'), key = L.join() + '|' + has.join(); if (b.dataset.k === key) return; b.dataset.k = key; const foc = b.contains(document.activeElement) && document.activeElement.textContent; b.textContent = '';
  L.forEach(t => { const e = document.createElement('button'), on = has.includes(t); e.textContent = t; e.setAttribute('aria-pressed', on); e.onclick = () => { push(); const l = linesOf(S.must); S.must = (on ? l.filter(x => x !== t) : [...l, t]).join('\n'); applyMust(true); change(); }; b.append(e); if (foc === t) e.focus(); });
}

/* ---- 저장 / 되돌리기 ---- */
const snap = () => JSON.stringify(S); function push() { const s = snap(); if (hist[hist.length - 1] !== s) hist.push(s); if (hist.length > 60) hist.shift(); $('bUndo').disabled = false; }
$('bUndo').onclick = () => { const s = hist.pop(); if (!s) return; const d = S.demo; const o = JSON.parse(s); if (!d && o.rot !== S.rot) { toast('사진을 돌리기 전으로는 되돌릴 수 없어요'); hist = []; form(); return; } S = o; S.demo = d; if (document.activeElement) document.activeElement.blur(); applyMust(false); change(); };
let full = ''; function store() {
  let none = false;
  clearTimeout(saveT); saveT = 0; const url = S.demo || !photo ? null : photo.url; try { localStorage.setItem(KEY, JSON.stringify({S, photo: url})); full = ''; }
  catch (e) { try { localStorage.setItem(KEY, JSON.stringify({S, photo: null})); } catch (e2) { none = true; } const now = none ? '글' : url ? '사진' : ''; if (now && now !== full) { full = now; toast(`브라우저 저장 공간이 부족해 ${none ? '작업이' : '사진은'} 자동 저장되지 않아요. 저장 버튼으로 파일을 받아 두세요`); } }
}
function keep() { clearTimeout(saveT); saveT = setTimeout(store, 500); }
addEventListener('pagehide', () => { if (saveT) store(); });
const safe = t => t.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '_') || '용기';
const saved = (t, name) => { const c = /\.json$/.test(name) ? [] : clash(); return t + (c.length ? `. 요청사항과 칸의 값이 달라 도면에 둘 다 들어가요: ${c.join(', ')}` : ''); };
async function out(name, blob) {
  if (dl) { try { await dl.save({filename: name, data: blob}); toast(saved('저장했어요', name)); } catch (e) { const c = e && e.code; toast(c === 'declined' ? '저장을 취소했어요' : c === 'rate_limited' ? '잠시 뒤에 다시 눌러 주세요' : c === 'host_unavailable' ? '이 앱에서는 저장이 안 돼요. 컴퓨터 브라우저에서 열어 주세요' : '저장하지 못했어요. 다시 눌러 주세요'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); toast(saved('내려받기 폴더에 저장했어요', name));
}
const ready = () => { clearTimeout(timer); try { build(); } catch (e) { model = pages = null; } results(); if (!model || !pages) { toast(badFill() ? '용량을 확인해 주세요' : fontsOk ? '계산이 안 되는 값이 있어요. 아래 안내를 확인해 주세요' : '글꼴을 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요'); return false; } return true; };
const pdfOut = async tiled => { if (!ready()) return; const n = safe(S.name) + '_도면' + (tiled ? '.ai' : '.pdf'); await out(n, await Sheets.pdf(pages, S.demo ? null : photo, tiled, S.name + ' 도면')); if (model.warn.some(w => w.bad)) toast(saved('저장했어요. 빨간 안내를 해결한 뒤 보내는 게 좋아요', n)); };
$('bPdf').onclick = () => pdfOut(false); $('bAi').onclick = () => pdfOut(true);
$('bPng').onclick = async () => { if (!ready()) return; const n = tab || 1, c = document.createElement('canvas'), s = 8; c.width = Sheets.PW * s; c.height = Sheets.PH * s; Sheets.paint(c.getContext('2d'), pages[n - 1], s); out(`${safe(S.name)}_도면${n}.png`, await new Promise(r => c.toBlob(r, 'image/png'))); };
$('bSave').onclick = () => out(safe(S.name) + '_작업.json', new Blob([JSON.stringify({kind: 'bottle-drawing', S, photo: S.demo || !photo ? null : photo.url})], {type: 'application/json'}));
$('bOpen').onclick = () => $('fOpen').click(); $('fOpen').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const o = JSON.parse(await f.text()); if (o.kind !== 'bottle-drawing') throw 0; await load(o); toast('작업을 불러왔어요'); } catch (x) { toast('이 작업기에서 저장한 파일이 아니에요'); } };
$('bNew').onclick = () => $('dlg').showModal(); $('dNo').onclick = () => $('dlg').close(); $('dYes').onclick = async () => { $('dlg').close(); if (ctl) ctl.abort(); hist = []; S = clone(DEF); det = null; boxMode = null; msg(''); await demo(); applyMust(false); tab = 0; tabsUi(); layout(); change(); };
async function load(o) { const s = Object.assign(clone(DEF), o.S || {}); if (!s.m || !Array.isArray(s.m.prof) || !Array.isArray(s.m.stack) || !NAMES[s.ct]) throw 0; S = s; if (o.photo && /^data:image\//.test(o.photo)) { S.demo = false; await setPhoto(o.photo); } else {
    if (S.demo === false) { const m = S.m, tall = m.bottom - m.top + m.stack.reduce((a, x) => a + x[1], 0), k = Math.min(780 / tall, 700 / (2 * m.hw * Math.max(...m.prof.map(p => p[1])))); S.m = {...m, cx: 450, bottom: 900, top: 900 - (m.bottom - m.top) * k, hw: m.hw * k, stack: m.stack.map(x => [x[0] * k, x[1] * k]), cap: m.cap.map(v => v * k)}; S.closed = null; S.rot = 0; }   // 사진이 빠진 작업: 모양만 빈 바탕에 맞춘다
    await demo();
  } applyMust(false); layout(); change(); }

/* ---- 사진 ---- */
const img = src => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });
async function setPhoto(src, q = 0) { const i = await img(src), k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); pw = Math.round(i.naturalWidth * k), ph = Math.round(i.naturalHeight * k); c.width = q % 2 ? ph : pw; c.height = q % 2 ? pw : ph; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); x.rotate(q * Math.PI / 2); x.drawImage(i, -pw / 2, -ph / 2, pw, ph); const url = c.toDataURL('image/jpeg', .88); photo = {w: c.width, h: c.height, url, el: await img(url), jpg: Uint8Array.from(atob(url.split(',')[1]), q => q.charCodeAt(0))}; }
async function demo() {   // 사진이 없을 때의 빈 바탕
  const c = document.createElement('canvas'); c.width = 900; c.height = 1000; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 1000); g.addColorStop(0, '#f1f3f8'); g.addColorStop(1, '#dde2ec'); x.fillStyle = g; x.fillRect(0, 0, 900, 1000); await setPhoto(c.toDataURL('image/png')); S.demo = true;
}
async function rotate(q) { if (busyRot) return; busyRot = true; try { if (ctl) ctl.abort(); await setPhoto(photo.url, q); S.rot = ((S.rot || 0) + q) % 4; S.closed = null; hist = []; find(); } finally { busyRot = false; } }
$('drop').onclick = () => $('fPhoto').click(); $('fPhoto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) take(f); };
for (const t of [$('drop'), $('wrap')]) { t.addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('on'); }); t.addEventListener('dragleave', () => $('drop').classList.remove('on')); t.addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('on'); const f = e.dataTransfer.files[0]; if (f) take(f); }); }
addEventListener('paste', e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); take(f); } });
const msg = t => { $('scanMsg').textContent = t; };
async function take(f) {
  const u = URL.createObjectURL(f), was = S.demo, keepT = S.picked; try { await setPhoto(u, S.ct === 'tube' && keepT ? 2 : 0); } catch (e) { return toast('이 사진은 열 수 없어요. JPG나 PNG로 바꿔 주세요'); } finally { URL.revokeObjectURL(u); } if (ctl) ctl.abort();
  hist = []; if (was) { const plain = S.sec === 'fluted' && S.ct === 'mist' && !mine('sec'), blank = {name: '', ...Object.fromEntries(['w', 'h', 'maxC'].map(k => [k, S[k] === DEF[k] ? '' : S[k]])), must: S.must === DEF.must ? '' : S.must, low: false, empty: false, loop: false, oc: false, sec: plain ? 'round' : S.sec, color: '', mat: S.ct === 'mist' ? '' : S.mat}; for (const k in blank) if (k === 'must' || !mine(k)) S[k] = blank[k]; }
  S.demo = false; S.rot = S.ct === 'tube' && keepT ? 2 : 0; S.closed = null; tab = 0; zoom = 1; tabsUi(); find();
  if (!S.name || /^[\d.]+ml 용기$/.test(S.name)) S.name = `${S.fill}ml ${keepT ? TY[S.ct].n : '용기'}`; applyMust(true); layout(); change(); if (sample) scan();
}
/* 자동으로 찾아보고, 안 되면 네모로 고르게 한다 */
function find() {
  boxMode = null; let r = Detect.run(photo.el, photo.w, photo.h); if (r) { const w = r.hw * 1.04; if ((!r.conf || ONE.includes(S.ct)) && r.solid) { const q = Detect.box(photo.el, [r.cx - w, r.bottom - r.total, r.cx + w, r.bottom]); if (q.conf) r = {...q, conf: true}; } }
  if (r && r.conf) { det = r; use(r); msg('용기를 찾았어요. 선이 어긋난 곳만 점을 끌어 맞춰 주세요. 다른 용기를 잡았으면 아래 버튼으로 골라 주세요.'); return; }
  det = null; const h = photo.h * .45, w = Math.min(photo.w * .3, h * .7), t = S.sec === 'tube' ? .637 : 1; S.m = {cx: photo.w / 2, bottom: photo.h * .88, top: photo.h * .88 - h, hw: w / 2, prof: [[0, 1], [1, t]], stack: parts([], S.ct, w), cap: [w * .7, w * .7]}; startBox('main');
}
function startBox(mode) { boxMode = mode; rect = null; tip(); tab = 0; zoom = 1; tabsUi(); msg(mode === 'main' ? '사진에서 도면으로 만들 용기 하나를 네모로 감싸 주세요. 고리나 체인은 빼고요.' : '캡을 닫은 용기를 네모로 감싸 주세요. 고리나 체인은 빼고요.'); layout(); }
function endBox() { boxMode = null; rect = null; tip(); layout(); }
function picked(b) {
  const mode = boxMode; if (ctl) ctl.abort(); const r = Detect.box(photo.el, b); push(); boxMode = null; tip();
  if (mode === 'closed') { const w = r.conf ? r.hw * Math.max(...r.prof.map(p => p[1])) : (b[2] - b[0]) / 2, cx = r.conf ? r.cx : (b[0] + b[2]) / 2, p = w * .1; S.closed = {crop: [Math.max(0, cx - w - p), Math.max(0, b[1] - p), Math.min(photo.w, cx + w * (S.loop ? 1.6 : 1.1)), Math.min(photo.h, b[3] + p)], left: cx - w, right: cx + w, bottom: b[3], top: b[1]}; msg('첫 장에 캡 닫은 사진도 넣었어요.'); layout(); change(); return; }
  det = r; use(r); msg('윤곽을 맞췄어요. 선이 어긋난 곳만 점을 끌어 고쳐 주세요.'); layout(); change();
}
$('bBox').onclick = () => startBox('main'); $('cancelB').onclick = () => { endBox(); msg(''); }; addEventListener('keydown', e => { if (e.key === 'Escape' && boxMode) { endBox(); msg(''); } });
$('bClosed').onclick = () => { if (S.closed) { push(); S.closed = null; change(); } else startBox('closed'); };
$('bRot').onclick = async () => { await rotate(1); layout(); change(); };
function use(r) {
  let st = r.stack.slice(0, 3).map(s => s.slice()), top = r.top; const W = 2 * r.hw, all = r.bottom - r.total;
  if (!S.picked) { if (st.length === 1 && S.ct !== 'jar') setType('cap'); else if (st.length > 1 && ONE.includes(S.ct)) setType('mist'); }
  const ct = S.ct; if (ct === 'tube' || (ONE.includes(ct) && !st.length)) { top = r.seam && r.seam > all + r.total * .08 ? r.seam : all + r.total * (ct === 'jar' ? .36 : .2); st = [[W * (ct === 'tube' ? .62 : ct === 'jar' ? .98 : .6), top - all]]; } else if (!st.length) top = Math.max(top, all + r.total * .25);
  st = parts(st, ct, W, top - all); const d = Math.max(...st.map(s => s[0])), h = st.reduce((a, s) => a + s[1], 0); S.m = {cx: r.cx, bottom: r.bottom, top, hw: r.hw, prof: ct === 'tube' ? [[0, 1], [1, .637]] : clone(r.prof), stack: st, cap: [d * 1.4, h * 1.12]};
}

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
Pick the one container that is most upright, seen most from the front, largest and complete. ${S.picked ? `The user says it is a ${S.ct}. ` : ''}If the same product appears with and without its outer cap, pick the one WITHOUT the cap so the sprayer/pump is visible.
Reply with only JSON: {"supported":bool,"why":"short Korean reason if not supported","box":[x0,y0,x1,y1],"section":"round|fluted|oval|rounded_rect","count":int,"flute_depth_pct":number,"domed":bool,"thickness_pct":number,"corner_pct":number,"closure":"mist|lotion|foam|cap|flip|jar|tube|dropper|trigger","cap_down":bool,"outer_cap":bool,"loop":bool,"color":"Korean","name":"short Korean product name without volume"}
box: tight box around that container including its closure, excluding key rings. section: fluted = repeated vertical rounded lobes all round. count = total lobes around the full circumference (use a top view if visible; about twice the lobes visible from the front). flute_depth_pct = groove depth / max width * 100 (usually 2-7). domed = each lobe ends in its own rounded top. thickness_pct = front-to-back thickness / width * 100. corner_pct = corner radius / width * 100. outer_cap = a separate cap that covers the sprayer/pump exists in the photo. loop = the body has a moulded ring for a key chain. closure: foam = large foaming pump, flip = flip-top cap on a bottle, jar = wide-mouth cream jar with screw lid, tube = squeeze tube with a flat sealed end. cap_down = the tube stands on its cap (cap at the bottom of the picture). supported=false only for pouches, compacts, handled jugs, figures or clearly asymmetric shapes.`, {images: [await gridShot(0, 0, W, H, true)], signal: my.signal});
    if (my.signal.aborted) return; const bx = (a.box || []).map(Number); if (bx.length !== 4 || bx.some(v => !isFinite(v)) || bx[2] - bx[0] < 15 || bx[3] - bx[1] < 15) throw {code: 'invalid_json'}; if (!S.picked && a.closure === 'tube' && a.cap_down && !S.rot) { S.ct = 'tube'; S.sec = 'tube'; S.picked = true; ctl = null; await rotate(2); endBox(); change(); return scan(); }
    msg('Claude가 비율을 재는 중이에요…'); const px = (bx[2] - bx[0]) * .22, py = (bx[3] - bx[1]) * .1, c = [Math.max(0, bx[0] - px), Math.max(0, bx[1] - py), Math.min(W, bx[2] + px), Math.min(H, bx[3] + py)].map(Math.round), ct = S.picked ? S.ct : NAMES[a.closure] ? a.closure : 'mist', partsT = {mist: 'collar (threaded skirt), sleeve (thin step between collar and button), button (actuator)', lotion: 'collar, neck/stem, pump head (without the spout)', foam: 'collar, neck/stem, pump head (without the spout)', cap: 'the cap', flip: 'the flip-top cap', jar: 'the screw lid', tube: 'the cap', dropper: 'collar, rubber bulb', trigger: 'collar, sprayer body'}[ct];
    const b = await sample.json(`Two crops of the same photo: first plain, second with a pixel grid (red x labels on vertical lines, blue y labels on horizontal lines). Labels are coordinates in the original photo. Measure the bottle as precisely as you can by interpolating between grid lines. Give every value in those coordinates.
Reply with only JSON: {"left":x,"right":x,"bottom":y,"shoulder":y,"widths":[[t,w],...],"parts":[[w,h],...],"cap":[w,h]|null}
left/right: outermost edges of the body at its widest. bottom: y where the straight side walls end at the base (if perspective makes the front of the base bulge downward, use the side edge plus its corner, not the lowest front point). shoulder: y of the top of the body, just below the neck or closure. widths: body width w at height fraction t (0=bottom, 1=shoulder); 2 points if the sides are straight, up to 6 for curved sides; ignore corner rounding. parts: from bottom to top, width and height of: ${partsT}. Exactly ${NAMES[ct].length} entries. cap: width and height of the separate outer cap if one is visible in the crop, else null.`, {images: [await gridShot(...c, false), await gridShot(...c, true)], signal: my.signal});
    if (my.signal.aborted) return; const l = +b.left, r = +b.right, bo = +b.bottom, sh = +b.shoulder; if (![l, r, bo, sh].every(isFinite) || r - l < 10 || bo - sh < 10) throw {code: 'invalid_json'}; if (JSON.stringify(S.m) !== before && !confirmMoved()) return;
    push(); endBox(); if (ct !== S.ct) setType(ct); let pr = (b.widths || []).map(p => [num(p[0], 0, 1, 0), num(p[1], 5, W, r - l)]).sort((p, q) => p[0] - q[0]).filter((p, i, A) => !i || p[0] - A[i - 1][0] > .03); if (pr.length < 2) pr = [[0, r - l], [1, r - l]]; pr[0][0] = 0; pr[pr.length - 1][0] = 1; const hw = pr[0][1] / 2;
    if (ct === 'tube') pr = [[0, 2 * hw], [1, 2 * hw * .637]]; Object.assign(S, {ct, sec: ct === 'tube' ? 'tube' : mine('sec') && S.sec !== 'tube' ? S.sec : ['round', 'fluted', 'oval', 'rounded_rect'].includes(a.section) ? a.section : 'round', count: pick('count', Math.round(num(a.count, 5, 40, 10))), depth: pick('depth', num(a.flute_depth_pct, 1, 12, 5)), domed: pick('domed', !!a.domed), dr: pick('dr', Math.round(num(a.thickness_pct, 25, 100, 60))), cr: pick('cr', Math.round(num(a.corner_pct, 2, 48, 12))), oc: !ONE.includes(ct) && pick('oc', !!a.outer_cap), loop: pick('loop', !!a.loop), color: S.color || String(a.color || '').slice(0, 24)}); if (a.name && /^[\d.]+ml 용기$/.test(S.name)) S.name = `${S.fill}ml ${String(a.name).slice(0, 26)}`;
    const st = (b.parts || []).slice(0, 3).map(p => [num(p[0], 6, W, 40), num(p[1], 4, H, 20)]), d = 2 * hw; S.m = {cx: (l + r) / 2, bottom: bo, top: sh, hw, prof: pr.map(p => [p[0], p[1] / 2 / hw]), stack: st.length === NAMES[ct].length ? st : Geom.STACK[ct].map(x => [x[1] * d, x[2] * d]), cap: [d * .68, d * .62]}; if (Array.isArray(b.cap)) S.m.cap = [num(b.cap[0], 6, W, d * .68), num(b.cap[1], 6, H, d * .62)]; else S.m.cap[1] = S.m.stack.reduce((q, x) => q + x[1], 0) * 1.05;
    applyMust(true); if (document.activeElement) document.activeElement.blur(); change(); msg(a.supported === false ? '이 모양은 정확히 그릴 수 없어요. ' + String(a.why || '').slice(0, 80) : '다 읽었어요. 선이 사진과 어긋난 곳만 끌어서 맞춰 주세요.');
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
const tip = () => { $('tip').firstChild.textContent = boxMode ? '사진 위에서 대각선으로 끌면 네모가 그려져요.' : '점을 끌어 용기 윤곽에 맞춰 주세요. 빨강은 본체, 파랑은 마개, 초록은 캡이에요.'; }; tip();
(async () => {
  let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) { } try { if (o && o.S) await load(o); else await demo(); } catch (e) { S = clone(DEF); await demo(); }
  tabsUi(); applyMust(false); layout(); change(); fonts().then(calc).catch(e => { console.error(e); toast('글꼴을 불러오지 못했어요. 새로고침해 주세요'); });
  if (CLA && CLA.use) { CLA.use('downloads').then(d => { dl = d; }).catch(() => { }); CLA.use('sample').then(async s => { if (!s) return; const l = await s.limits().catch(() => null); if (l && l.images) { sample = s; $('bScan').hidden = false; } }).catch(() => { }); }
})();
}
