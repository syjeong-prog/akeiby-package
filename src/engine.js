// AKEIBY package engine: copy parsing, template layout, text layout, primitives, PDF export.
// Units: mm, page origin top-left. Works in the browser (window.Engine) and in node (module.exports).
(function (root) {
  const PT = 72 / 25.4;

  /* ---------------- path helpers ---------------- */
  function parseD(d) {
    const out = []; const re = /([MLCZ])([^MLCZ]*)/g; let m;
    while ((m = re.exec(d))) {
      const n = m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [];
      if (m[1] === 'Z') out.push(['Z']);
      else if (m[1] === 'C') for (let i = 0; i < n.length; i += 6) out.push(['C', ...n.slice(i, i + 6)]);
      else for (let i = 0; i < n.length; i += 2) out.push([i && m[1] === 'M' ? 'L' : m[1], n[i], n[i + 1]]);
    }
    return out;
  }
  function xform(cmds, f) {
    return cmds.map(c => {
      if (c[0] === 'Z') return c;
      const o = [c[0]];
      for (let i = 1; i < c.length; i += 2) { const p = f(c[i], c[i + 1]); o.push(p[0], p[1]); }
      return o;
    });
  }
  function toD(cmds) { return cmds.map(c => c[0] + (c.length > 1 ? c.slice(1).map(v => +v.toFixed(3)).join(' ') : '')).join(''); }
  function rectCmds(x, y, w, h) { return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']]; }
  function bboxOf(cmds) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of cmds) for (let i = 1; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); }
    return { x0, y0, x1, y1 };
  }
  function rotAbout(cx, cy, deg) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return (x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
  }

  /* ---------------- fonts & text ---------------- */
  // fonts: {'kr-b':opentypeFont,'kr-m':..,'kr-r':..,'lat-b':..,'lat-r':..}
  let FONTS = {};
  function setFonts(f) { FONTS = f; }
  const FALLBACK = {};
  const FMAP = { 'kr-b': 'pt-b', 'kr-m': 'pt-m', 'kr-r': 'pt-r', 'lat-b': 'pt-b', 'lat-r': 'pt-m' };
  const fk_ = k => FONTS[k] ? k : (FMAP[k] || 'pt-m');
  function glyphsOf(fontKey, text) {
    fontKey = fk_(fontKey); const f = FONTS[fontKey]; const out = [];
    for (const ch of Array.from(text)) {
      let fk = fontKey, g = f.charToGlyph(ch);
      if ((!g || g.index === 0) && ch !== ' ' && FALLBACK[fontKey]) { fk = FALLBACK[fontKey]; g = FONTS[fk].charToGlyph(ch); }
      out.push({ ch, g, fk });
    }
    return out;
  }
  // width of a run in mm; size = em in mm; track = em/1000
  function runWidth(fontKey, text, size, track) {
    const gs = glyphsOf(fontKey, text); let w = 0;
    gs.forEach((o, i) => {
      const f = FONTS[o.fk]; w += o.g.advanceWidth / f.unitsPerEm * size + (track || 0) / 1000 * size;
      const n = gs[i + 1]; if (n && n.fk === o.fk) w += f.getKerningValue(o.g, n.g) / f.unitsPerEm * size;
    });
    return w;
  }
  // outline commands of a run, baseline at (x,y)
  function runCmds(fontKey, text, x, y, size, track) {
    const gs = glyphsOf(fontKey, text); const cmds = []; let cx = x;
    gs.forEach((o, i) => {
      const f = FONTS[o.fk];
      const p = o.g.getPath(cx, y, size);
      let last = [cx, y];
      for (const c of p.commands) {
        if (c.type === 'M') { cmds.push(['M', c.x, c.y]); last = [c.x, c.y]; }
        else if (c.type === 'L') { cmds.push(['L', c.x, c.y]); last = [c.x, c.y]; }
        else if (c.type === 'C') { cmds.push(['C', c.x1, c.y1, c.x2, c.y2, c.x, c.y]); last = [c.x, c.y]; }
        else if (c.type === 'Q') { const [x0, y0] = last; cmds.push(['C', x0 + 2 / 3 * (c.x1 - x0), y0 + 2 / 3 * (c.y1 - y0), c.x + 2 / 3 * (c.x1 - c.x), c.y + 2 / 3 * (c.y1 - c.y), c.x, c.y]); last = [c.x, c.y]; }
        else if (c.type === 'Z') cmds.push(['Z']);
      }
      cx += o.g.advanceWidth / f.unitsPerEm * size + (track || 0) / 1000 * size;
      const n = gs[i + 1]; if (n && n.fk === o.fk) cx += f.getKerningValue(o.g, n.g) / f.unitsPerEm * size;
    });
    return { cmds, w: cx - x };
  }
  // rich line wrapping. runs: [{t,font}]; returns lines of [{t,font}]
  // maxWs: 양끝 맞춤할 때 띄어쓰기를 이만큼보다 더 벌려야 하면, 다음 한글 낱말을 글자 단위로 나눠 줄을 채움
  function wrapRuns(runs, size, track, width, indent, maxWs) {
    const toks = [];
    for (const r of runs) for (const tk of r.t.split(/(\s+)/)) if (tk) toks.push({ t: tk, font: r.font, sp: /^\s+$/.test(tk) });
    const lines = []; let cur = [], w = 0;
    const at = k => typeof width === 'function' ? width(k) : width;   // width가 함수면 줄마다 폭이 다름 (바코드 옆 등)
    const lw = () => lines.length ? at(lines.length) - (indent || 0) : at(0);
    const push = () => { while (cur.length && cur[cur.length - 1].sp) cur.pop(); lines.push(cur); cur = []; w = 0; };
    for (let tk of toks) {
      if (tk.sp && !cur.length) continue;
      let tw = runWidth(tk.font, tk.t, size, track);
      if (w + tw <= lw() + 1e-6) { cur.push(tk); w += tw; continue; }
      if (tk.sp) { push(); continue; }
      if (maxWs && cur.length && /[가-힣]/.test(tk.t)) {
        let k = cur.length; while (k && cur[k - 1].sp) k--;
        const body = cur.slice(0, k), bw = body.reduce((s, q) => s + runWidth(q.font, q.t, size, track), 0);
        const nsp = body.filter(q => q.sp).reduce((s, q) => s + q.t.length, 0), free = lw() - bw;
        if (!nsp || free / nsp > maxWs) {
          // 이 줄 끝에 들어가는 만큼 글자를 붙이고 나머지는 다음 줄로 (앞 공백 포함)
          const sp = cur.slice(k), spw = sp.reduce((s, q) => s + runWidth(q.font, q.t, size, track), 0);
          const chars = Array.from(tk.t); let part = '';
          for (const ch of chars) { if (bw + spw + runWidth(tk.font, part + ch, size, track) > lw() + 1e-6) break; part += ch; }
          // 바코드 옆처럼 줄마다 폭이 다를 때: 닫는 괄호·마침표만 다음 줄 앞에 떨어지지 않게 한 글자 같이 넘김
          if (typeof width === 'function' && /^[\])}.,’”]/.test(tk.t.slice(part.length))) part = Array.from(part).slice(0, -1).join('');
          if (part.length >= 1 && part.length < chars.length) { cur.push({ t: part, font: tk.font }); push(); tk = { t: chars.slice(part.length).join(''), font: tk.font }; tw = runWidth(tk.font, tk.t, size, track); cur.push(tk); w = tw; continue; }
        }
      }
      // 낱말 중간에서 굵기가 바뀐 경우(예: **흡착판**을): 낱말이 두 줄로 갈라지지 않게 앞 조각도 같이 다음 줄로
      let glue = [], gw = 0;
      if (!tk.sp && cur.length && !cur[cur.length - 1].sp) {
        let k = cur.length; while (k && !cur[k - 1].sp) k--;
        const g = cur.slice(k), w2 = g.reduce((s, q) => s + runWidth(q.font, q.t, size, track), 0);
        if (k && w2 + tw <= at(lines.length + 1) - (indent || 0)) { glue = g; gw = w2; cur.length = k; }
      }
      if (cur.length) push();
      if (glue.length) { cur = [...glue, tk]; w = gw + tw; continue; }
      // word longer than line: split by characters
      if (tw > lw()) {
        let part = '';
        for (const ch of Array.from(tk.t)) {
          const t2 = part + ch;
          if (runWidth(tk.font, t2, size, track) > lw() && part) { cur.push({ t: part, font: tk.font }); push(); part = ch; }
          else part = t2;
        }
        tk = { t: part, font: tk.font }; tw = runWidth(tk.font, tk.t, size, track);
      }
      cur.push(tk); w = tw;
    }
    if (cur.length) push();
    // merge adjacent same-font tokens
    return lines.map(l => l.reduce((a, t) => { const p = a[a.length - 1]; if (p && p.font === t.font) p.t += t.t; else a.push({ t: t.t, font: t.font }); return a; }, []));
  }
  // 문단을 상자 너비에 고르게 나눔 (자간 자동 맞춤): 띄어쓰기를 벌리는 대신 줄마다 자간을 조금씩 좁혀 채움.
  // 문단 전체에서 벌어짐·좁힘이 가장 적은 줄 나눔을 고름. widthAt(k) = k번째 줄 폭(mm), tight = 좁힐 수 있는 최대 자간(1/1000em). 못 나누면 null
  const CW = new Map();
  function fitRuns(runs, size, track, widthAt, tight, force) {
    const A = [];
    for (const r of runs) for (const c of Array.from(r.t)) { const sp = /\s/.test(c); if (sp && (!A.length || A[A.length - 1].sp)) continue; const k = r.font + c; let w = CW.get(k); if (w === undefined) CW.set(k, w = runWidth(r.font, c, 1, 0)); A.push({ c: sp ? ' ' : c, font: r.font, w, sp }); }
    while (A.length && A[A.length - 1].sp) A.pop();
    const N = A.length; if (!N) return null;
    const P = [0]; for (const q of A) P.push(P[P.length - 1] + q.w);
    const HAN = /[가-힣]/, OPEN = /[\[({‘“㈜]/, CLOSE = /[\])}.,!?%’”·:;]/;
    // e 앞에서 줄을 나눌 때의 벌점 (낱말 사이 0, 한글 낱말 중간은 조금, 그 밖엔 못 나눔)
    const cut = e => {
      if (A[e].sp) return /\d/.test((A[e - 2] || {}).c || '') && A[e - 1].c === '.' ? 1 : 0;   // '3.' 만 줄 끝에 남지 않게
      const p = A[e - 1].c, n = A[e].c; if (A[e - 1].sp || CLOSE.test(n) || OPEN.test(p) || !(HAN.test(n) || HAN.test(p)) || /[A-Za-z0-9]/.test(p + n)) return null;
      const lone = !A[e - 2] || A[e - 2].sp || !A[e + 1] || A[e + 1].sp || CLOSE.test(A[e + 1].c);   // '제품/은'처럼 한 글자만 떨어지는 곳은 되도록 피함
      return lone ? 0.8 : 0.3;   // 낱말이 끊기는 것보다 자간이 벌어지는 것을 더 피함
    };
    const BP = []; for (let e = 1; e < N; e++) { const c = cut(e); BP.push(c === null && force && !A[e - 1].sp ? 400 : c); }   // force: 칸보다 긴 영어·숫자만 어쩔 수 없이 중간에서 나눔
    let cur = new Map([[0, { cost: 0, prev: null }]]), best = null;
    for (let k = 0; cur.size && k < 400; k++) {
      const W = widthAt(k) / size, next = new Map();
      for (const [st, node] of cur) {
        if (best && node.cost >= best.cost) continue;
        for (let e = st + 1; e <= N; e++) {
          const nat = P[e] - P[st] + (e - st - 1) * track / 1000, gaps = Math.max(1, e - st - 1), d = (W - nat) / gaps * 1000;
          if (d < -tight - 1e-6) break;
          const c0 = d < 0 ? (d / Math.min(38, tight)) ** 2 : 0;
          if (e === N) {   // 마지막 줄: 채우지 않음. 낱말 하나만 달랑 남는 줄은 피함
            const cost = node.cost + c0 + (k && nat < W * 0.22 ? 3 : 0);
            if (!best || cost < best.cost) best = { cost, at: e, prev: { at: st, node } };
            continue;
          }
          const pen = BP[e - 1]; if (pen === null) continue;
          const cost = node.cost + 0.05 + pen + (d > 0 ? (d / 14) ** 2 : c0), to = A[e].sp ? e + 1 : e, old = next.get(to);
          if (!old || cost < old.cost) next.set(to, { cost, end: e, prev: { at: st, node } });
        }
      }
      cur = next;
    }
    if (!best) return force ? null : fitRuns(runs, size, track, widthAt, tight, true);
    const lines = []; let end = N, p = best.prev;
    while (p) { lines.unshift(A.slice(p.at, end).reduce((a, q) => { const l = a[a.length - 1]; if (l && l.font === q.font) l.t += q.c; else a.push({ t: q.c, font: q.font }); return a; }, [])); end = p.node.end; p = p.node.prev; }
    return lines;
  }
  function lineWidth(line, size, track) { return line.reduce((s, r) => s + runWidth(r.font, r.t, size, track), 0); }
  // 줄을 낱말 단위로 늘어놓음: ws = 띄어쓰기마다 더할 폭(양끝 맞춤)
  function lineToks(line, size, track, ws) {
    const out = []; let cx = 0;
    for (const r of line) for (const p of r.t.split(/( +)/)) {
      if (!p) continue;
      if (/^ +$/.test(p)) { cx += runWidth(r.font, p, size, track) + (ws || 0) * p.length; continue; }
      out.push({ t: p, font: r.font, dx: cx }); cx += runWidth(r.font, p, size, track);
    }
    return out;
  }
  function drawLine(line, x, y, size, track, ws) {
    const cmds = [];
    if (!ws) { let cx = x; for (const r of line) { const o = runCmds(r.font, r.t, cx, y, size, track); cmds.push(...o.cmds); cx += o.w; } return cmds; }
    for (const k of lineToks(line, size, track, ws)) cmds.push(...runCmds(k.font, k.t, x + k.dx, y, size, track).cmds);
    return cmds;
  }
  // 글자 줄 목록 (글자 그대로 내보낼 때 씀): [{ line, x, y(기준선), size, track }]
  // 180° 돌린 글은 기준선 시작점도 돌린 자리로 주고 rot: 180을 붙임
  function textLines(el) {
    if (el.rot === 180) {
      const L = textLines({ ...unflip(el), rot: 0 }), w = el.type === 'flow' ? el.w : el._w, h = el.type === 'flow' ? el.h : el._h;
      return L.map(l => ({ ...l, x: 2 * el.x + w - l.x, y: 2 * el.y + h - l.y, rot: 180 }));
    }
    if (el.type === 'flow') return fitFlow(el).lines.map(L => ({ line: L.line, x: L.x, y: L.y, size: L.size, track: L.track != null ? L.track : el.track || 0, fill: L.fill, ws: L.ws || 0 }));
    const lines = [];
    for (const para of (el.text || '').split('\n')) {
      const runs = [{ t: para, font: el.font }];
      if (el.w) lines.push(...wrapRuns(runs, el.size, el.track || 0, el.w, 0)); else lines.push(runs);
      if (!para) lines.push([]);
    }
    const lh = el.size * (el.lh || 1.3);
    return lines.map((ln, i) => {
      const lw = lineWidth(ln, el.size, el.track || 0), bw = el.w || lw;
      const x = el.align === 'center' ? el.x + (bw - lw) / 2 : el.align === 'right' ? el.x + bw - lw : el.x;
      return { line: ln, x, y: el.y + el.size * 0.88 + i * lh, size: el.size, track: el.track || 0 };
    });
  }

  /* ---------------- copy parsing ---------------- */
  const HEAD_RE = /^(부착\s*방법|사용\s*방법|설치\s*방법|사용\s*(시|할\s*때의?)\s*주의\s*사항|주의\s*사항|제품\s*정보|제품\s*특징|세탁.*주의사항|세척.*방법|보관\s*방법|구성품?)$/;
  // product names on the box carry no brand word: '아케이바이 욕실 선반' -> '욕실 선반', 'Akeiby Adhesive …' -> 'Adhesive …'
  function stripBrand(s) { return String(s || '').replace(/^\s*(아케이\s*바이|akei\s*by)\s*[+·:\-]?\s*/i, '').trim(); }
  // 분리배출 도안 밑에 적는 글: 라벨:종이, 뚜껑:PP 같은 '부위:재질'과 재활용 등급
  const recNote = l => { const t = String(l || '').replace(/\*\*/g, '').trim(); let m;
    if ((m = /^재활용\s*(최우수|우수|보통|어려움)$/.exec(t))) return '재활용 ' + m[1];
    if ((m = /^(라벨|뚜껑|마개|본체|몸체|펌프|캡|포장)\s*[:：]\s*([가-힣A-Za-z]{1,10})$/.exec(t))) return m[1] + ':' + m[2];
    return ''; };
  // 디자이너에게 남긴 메모나 분리배출 재질처럼 상자 문안이 아닌 줄
  const MEMO_RE = /^[-·*※\s]*(분리\s*배출|재활용\s*(마크|어려움|우수|보통|최우수)|(비닐류?|플라스틱|종이팩?|캔류?|유리|(무색\s*)?페트|식품용)\s*마크|(뒷면\s*)?라벨|바코드|akei\.shop$|디자이너|아웃박스|도면|(PP|PE|PET|HDPE|LDPE|PS|OTHER)$|((무색\s*)?페트|플라스틱|비닐류?|캔류|유리|종이|일반팩|종이팩|멸균팩)$|\d+$)/i;
  const ASK_RE = /(마크|로고|라벨|바코드|이미지|볼드|굵게|문구).*(추가|넣어|빼|수정|교체|변경|처리).*(주세|부탁)/i;   // 디자이너에게 하는 부탁
  // 뒷면 표시사항으로 읽는 [항목] 이름. 그 밖의 [ … ]는 디자이너에게 남긴 메모일 수 있음
  const FIELD_RE = /^\[\s*(제품명|품명|품목|모델명|구성품?|(본품\s*)?규격|치수|크기|(권장\s*)?사이즈|직경|길이|볼륨|용량|중량|무게|(최대\s*(적재\s*)?|제한\s*)?하중|재질|소재|성분|색상|용도|사용\s*연령|섬유의\s*조성[^\]]*|취급\s*상\s*주의\s*사항|(사용\s*시\s*)?주의\s*사항|정격\s*(전압|전류|출력)|(KC\s*)?인증\s*번호|제조국|원산지|제조원|제조사|제조자|제조\s*연월일?|(사용|유통)\s*기한|수입[^\]]{0,8}원|판매원|소비자\s*상담실?)\s*\]/;
  function cleanLines(t) { return t.replace(/\u000b/g, '\n').split('\n').map(s => s.replace(/\s+$/, '')); }
  // 줄 맨 앞 [항목 이름]은 원래 굵게 나오므로 이름 안팎의 굵은 표시(**)를 뺌. [**제품명**] 값 → [제품명] 값
  // 그대로 두면 ** 글자가 상자에 인쇄됨. 값에 있던 굵은 표시는 유지
  function cleanLabel(l) {
    if (!/\*\*/.test(l) || !/^\s*(?:\*\*)?\s*\[/.test(l)) return l;
    const seg = l.split('**').map((t, i) => ({ t, b: i % 2 === 1 })), plain = seg.map(q => q.t).join(''), end = plain.indexOf(']') + 1;
    if (!end) return l;
    let at = 0, rest = '';
    for (const q of seg) { const t = q.t.slice(Math.max(0, end - at)); at += q.t.length; if (t) { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); rest += q.b && m[2] ? m[1] + '**' + m[2] + '**' + m[3] : t; } }
    return plain.slice(0, end).trim().replace(/^\[\s+|\s+\]$/g, t => t.trim()) + rest;
  }
  // elements: [{text, x, y}] from a slide
  // 아케이바이 뒷면: 소비자상담실 전화번호 뒤에 akei.shop이 꼭 들어가게 (이미 있으면 그대로)
  const SHOP = 'akei.shop', PHONE_RE = /\d{2,4}-\d{3,4}-\d{4}/;
  function withShop(text) {
    const t = String(text || ''); if (!t.trim() || /akei\.shop/i.test(t)) return t;
    const L = t.split('\n'), i = L.findIndex(l => /소비자\s*상담/.test(l));
    if (i >= 0) for (let k = i; k < Math.min(L.length, i + 3); k++) if (PHONE_RE.test(L[k])) {
      L[k] = L[k].replace(/\s+$/, '') + ' / ' + SHOP; return L.join('\n');
    }
    return t.replace(/\s+$/, '') + '\n' + SHOP;
  }
  // 뒷면 문안에서 인쇄 전에 확인할 줄 찾기 (문안은 바꾸지 않고, 고치는 방법만 fix로 돌려줌)
  // 돌려주는 값: [{ k, lv, msg, label, fix(text) }]
  const HOLD_RE = /[(\[<]?\s*(비워\s*주세요|비워\s*두기|비워\s*둘\s*것|추후\s*(기입|입력|전달)|미정|TBD|[xX○]{2,}\s*(cm|mm|g|ml)?)\s*[)\]>]?\s*$/;
  // 슬라이드에서 온 굵은 표시(**)는 괄호 밖·안 어디에나 있을 수 있음: **[제조연월]** · [**제조연월**]
  const DATE_RE = /^(\s*(?:\*\*)?\s*\[\s*(?:\*\*)?\s*제조\s*연월일?\s*(?:\*\*)?\s*\](?:\*\*)?)[ \t]*(\S.*)$/;
  function lintCopy(text) {
    const out = [], L = String(text || '').split('\n'), plain = l => l.replace(/\*\*/g, ''), P = L.map(plain);
    const cut = (t, n = 26) => { t = t.trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
    const some = (a, n = 3) => a.slice(0, n).map(t => `‘${cut(t)}’`).join(', ') + (a.length > n ? ` 외 ${a.length - n}줄` : '');
    const each = (t, f) => t.split('\n').map(f).join('\n');
    // 제조연월: 단상자는 비워 두고 나중에 찍음
    const di = L.findIndex(l => DATE_RE.test(l));
    if (di >= 0) {
      const v = plain(DATE_RE.exec(L[di])[2]).trim(), hold = HOLD_RE.test(v);
      out.push({ k: 'date', lv: hold ? 'err' : 'warn', msg: hold ? `제조연월 칸에 안내 글이 남아 있어요: ‘${cut(v)}’. 이대로 저장하면 상자에 인쇄돼요` : `제조연월 칸에 ${/\d/.test(v) ? '날짜가' : '글이'} 있어요: ‘${cut(v)}’. 나중에 따로 찍는 제품이면 비워 주세요`, label: '제조연월 비우기', fix: t => each(t, l => l.replace(DATE_RE, '$1')) });
    }
    const hold = P.filter((l, i) => i !== di && !/^##/.test(l) && HOLD_RE.test(l) && /\]|[(\[<]/.test(l));
    if (hold.length) out.push({ k: 'hold', lv: 'err', msg: `안내 글이 문안에 남아 있어요: ${some(hold)}` });
    // 디자이너에게 남긴 분리배출 메모 (예전에 불러온 작업에 남아 있을 수 있음)
    const memoAt = Q => { const a = Q.findIndex(l => /^[-·*※\s]*분리\s*배출\s*표기/.test(l)); if (a < 0) return null; let b = a + 1; while (b < Q.length && (!Q[b].trim() || MEMO_RE.test(Q[b].trim()))) b++; return [a, b]; };
    const memo = memoAt(P);
    if (memo) out.push({ k: 'memo', lv: 'err', msg: `분리배출 메모가 문안에 들어 있어요: ${some(P.slice(...memo).filter(l => l.trim()))}. 이대로 저장하면 상자에 인쇄돼요`, label: '메모 빼기', fix: t => { const T = t.split('\n'), at = memoAt(T.map(plain)); if (at) T.splice(at[0], at[1] - at[0]); return T.join('\n').replace(/\n{3,}/g, '\n\n').trim(); } });
    // 규격: 셋 이상 곱한 치수 중 하나만 m
    const odd = P.filter(l => /규격|크기|사이즈|[xX×]/.test(l)).filter(l => (l.match(/\d[\d.]*\s*(?:mm|cm|m)?(?:\s*[xX×*]\s*\d[\d.]*\s*(?:mm|cm|m)?(?![a-z]))+/g) || []).some(g => { const u = [...g.matchAll(/\d\s*(mm|cm|m)(?![a-z])/g)].map(m => m[1]); return u.length >= 3 && u.filter(x => x === 'm').length === 1; }));
    if (odd.length) out.push({ k: 'unit', lv: 'warn', msg: `규격 단위를 확인해 주세요. cm 사이에 m가 하나 있어요: ${some(odd, 2)}` });
    // 같은 줄이 두 번
    const seen = new Set(), dup = [];
    for (const l of P) { const q = l.replace(/^\s*\d+\.\s*/, '').replace(/\s/g, ''); if (/^##/.test(l) || q.length < 8) continue; if (seen.has(q)) dup.push(l); seen.add(q); }
    if (dup.length) out.push({ k: 'dup', lv: 'warn', msg: `같은 줄이 두 번 있어요: ${some(dup, 2)}` });
    // 번호가 건너뛰거나 겹침 (제목이 바뀌거나 1번부터 다시 시작하면 새 목록)
    const gap = []; let last = 0;
    for (const l of P) { if (/^##/.test(l)) { last = 0; continue; } const m = /^\s*(\d{1,2})\.\s*\D/.exec(l); if (!m) continue; const n = +m[1]; if (last && n !== 1 && n !== last + 1) gap.push(`${last}번 다음이 ${n}번`); last = n; }
    if (gap.length) out.push({ k: 'gap', lv: 'warn', msg: `번호 순서를 확인해 주세요: ${gap.slice(0, 3).join(', ')}` });
    // 띄어쓰기
    const sp = P.filter(l => /^\s*\d{1,2}\.[^\s\d]/.test(l) || /\S {2,}\S/.test(l));
    if (sp.length) out.push({ k: 'space', lv: 'warn', msg: `띄어쓰기를 확인해 주세요: ${some(sp.map(l => { const i = Math.max(0, l.search(/\S {2,}\S/)); return i > 12 ? '…' + l.slice(i - 10) : l; }))}`, label: '띄어쓰기 맞추기', fix: t => each(t, l => l.replace(/^((?:\*\*)?\s*\d{1,2}\.)(?=[^\s\d])/, '$1 ').replace(/(\S) {2,}(?=\S)/g, '$1 ')) });
    // 상담실 전화번호
    const ci = P.findIndex(l => /소비자\s*상담|고객\s*센터/.test(l));
    if (ci >= 0) { const near = P.slice(ci, ci + 3).join('\n'); if (!/(?<!\d)(\d{2,4}-\d{3,4}-\d{4}|1\d{3}-\d{4})(?!\d)/.test(near)) out.push({ k: 'phone', lv: 'warn', msg: `상담실 전화번호를 확인해 주세요: ${some([P[ci]])}` }); }
    return out;
  }
  // 영문 제품명에서 대문자가 잘못 이어진 낱말 (MIni, DOor)
  const oddCaps = s => (String(s || '').match(/\b[A-Z]{2}[a-z]{2,}\b/g) || []);
  function parseSlide(elements) {
    const els = elements.filter(e => e.text && e.text.trim());
    const all = els.map(e => e.text).join('\n');
    const res = { nameKo: '', nameEn: '', extra: [], back: '', notes: [], recycle: true, food: /식품용\s*마크/.test(all) };
    if (/재활용\s*마크\s*(X|x|빼)/.test(all) || /분리배출\s*표기\s*없/.test(all)) res.recycle = false;
    const front = els.find(e => /<\s*앞면/.test(e.text));
    const back = els.find(e => /<\s*뒷면/.test(e.text));
    const title = els.slice().sort((a, b) => a.y - b.y || a.x - b.x).find(e => !/</.test(e.text) && e.text.trim().length < 60);
    if (front) {
      for (let l of cleanLines(front.text)) {
        l = l.trim(); if (!l) continue;
        if (/디자이너가\s*해야/.test(l)) break;
        if (/<\s*앞면/.test(l) || /로고$/.test(l) || /^\(.*\)$/.test(l)) continue;
        if (!res.nameKo && /^(아케이|심플리프|살룸)/.test(l)) { res.nameKo = l; continue; }
        if (!res.nameEn && /^(akei|simpleef|saloom)/i.test(l)) { res.nameEn = l; continue; }
        res.extra.push(l.replace(/^-\s*/, ''));
      }
    }
    if (!res.nameKo && title) res.nameKo = title.text.trim().split('\n')[0].replace(/\s*\/.*$/, '');
    // 영문 제품명: 브랜드 이름으로 시작하지 않아도, 앞면 글 중 영어로만 된 첫 줄
    if (!res.nameEn) { const i = res.extra.findIndex(l => /^[A-Za-z][A-Za-z0-9 &'’.,()\-]+$/.test(l)); if (i >= 0) res.nameEn = res.extra.splice(i, 1)[0]; }
    // 그래도 없으면(<앞면> 표시가 없는 슬라이드 등) 뒷면이 아닌 글에서 Akeiby…로 시작하는 줄을 찾음. 자동으로 찾은 것이라 확인이 필요함
    if (!res.nameEn) { const l = els.filter(e => e !== back).flatMap(e => cleanLines(e.text)).map(t => t.trim()).find(t => /^(akei|simpleef|saloom)[a-z]*\s+[A-Za-z0-9]/i.test(t) && !/[가-힣]|\.shop/i.test(t)); if (l) { res.nameEn = l; res.enGuess = true; } }
    res.extra = res.extra.filter(l => l !== res.nameKo);
    // 어느 브랜드 문안인지
    res.brand = /심플리프|simpleef/i.test(all) ? 'simpleef' : /살룸|saloom/i.test(all) ? 'saloom' : /아케이|akei/i.test(all) ? 'akeiby' : '';
    // 분리배출표기: 재질 (예: 비닐류마크 · 플라스틱 PP)
    { const m = /분리\s*배출\s*표기([\s\S]{0,120})/.exec(all);
      if (m) { const t = m[1], k = /(무색\s*페트|일반팩|종이팩|멸균팩|플라스틱|비닐류|캔류|유리|종이)/.exec(t), sub = /(바이오\s*)?(PET|HDPE|LDPE|PP|PS|OTHER)\b/i.exec(t);
        if (k) { res.material = k[1].replace(/\s+/g, ''); res.materialSub = sub ? (sub[1] ? '바이오' : '') + sub[2].toUpperCase() : (/철/.test(t) ? '철' : /알루?미늄/.test(t) ? '알미늄' : ''); } } }
    const left = [];   // 슬라이드에 있지만 상자에 넣지 않은 글 (검수에서 알림)
    // 분리배출 메모에 적힌 표시 글 (라벨:종이, 재활용 어려움). 상자에 넣을지는 디자이너가 고름
    { const m = /분리\s*배출\s*표기(?!\s*없)([\s\S]{0,120})/.exec(all), t = m ? m[1].split(/<\s*(?:앞면|뒷면)/)[0] : '', n = [];
      for (const l of t.split(/[\n\u000b]/)) { const q = recNote(l); if (q && !n.includes(q)) n.push(q); }
      if (n.length && res.recycle) res.recMemo = n; }
    if (back) {
      const out = []; let blank = 0, shop = false, tail = false;
      // 슬라이드에서 굵게 한 글자는 **…** 로 같이 가져옴 (btext). 제목과 [항목 이름]은 원래 굵게 나오니 표시를 뺌
      for (let l of cleanLines(back.btext || back.text)) {
        const b = l.trim(), t = b.replace(/\*\*/g, '').trim();
        if (/<\s*뒷면/.test(t)) continue;
        if (!t) { blank++; continue; }
        // akei.shop 아래는 보통 분리배출·라벨 메모라 넣지 않지만, 제목이나 [항목]이 다시 나오면 상자에 들어갈 문안임
        if (tail && (HEAD_RE.test(t.replace(/\s+/g, ' ')) || FIELD_RE.test(t))) tail = false;
        else if (/^[-·*※\s]*분리\s*배출\s*표기/.test(t) || shop && (MEMO_RE.test(t) || ASK_RE.test(t) || /^\[/.test(t) && !FIELD_RE.test(t))) tail = true;   // 문안 뒤에 나온 메모. 분리배출표기는 akei.shop이 없는 슬라이드에서도 메모
        if (tail) { if (!MEMO_RE.test(t) && !recNote(t)) left.push(t); continue; }
        if (blank && out.length) out.push('');
        blank = 0;
        if (HEAD_RE.test(t.replace(/\s+/g, ' '))) out.push('## ' + t);
        else if (/^akei\.shop$/i.test(t)) shop = tail = true;
        else out.push(cleanLabel(b).replace(/\*\*\s*\*\*/g, ' ').replace(/\*\*\*\*/g, ''));
      }
      res.back = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    // 문안 안의 13자리 바코드 번호 (체크 숫자가 맞는 것만)
    for (const m of all.matchAll(/(?<!\d)(\d[\d \-]{11,17}\d)(?!\d)/g)) { const d = m[1].replace(/\D/g, ''); if (d.length === 13 && ean13(d)) { res.barcode = d; break; } }
    // 번호가 있는데 체크 숫자나 자릿수가 틀리면 따로 알려 줌
    if (!res.barcode) for (const m of all.matchAll(/바코드[^\d\n]{0,12}(\d[\d \-]{6,17}\d)(?!\d)|(?<!\d)(\d[\d \-]{11,17}\d)(?!\d)/g)) { const d = (m[1] || m[2]).replace(/\D/g, ''); if (m[1] || d.length === 13) { res.barBad = d; break; } }
    res.qty = qtyOf(res.back, res.extra, res.nameKo);
    { const q = res.extra.filter(isQty); if (q.length > 1) res.qtyAll = q; }   // 앞면에 개입수가 여러 줄 (중형 10개입 / 대형 10개입)
    left.unshift(...res.extra.filter(l => !MEMO_RE.test(l) && !isQty(l) && !(normQty(l) === res.qty && !/[\/,·]/.test(l))));
    if (left.length) res.left = left;
    res.nameKo = stripBrand(res.nameKo); res.nameEn = stripBrand(res.nameEn);
    for (const e of els) if (e !== front && e !== back && e !== title && !/^바코드$/.test(e.text.trim())) res.notes.push(e.text.trim());
    return res;
  }

  function normQty(v) {
    if (!v) return '';
    let m;
    if ((m = /(\d+)\s*개입/.exec(v))) return m[1] + '개입';
    if ((m = /(\d+)\s*(세트|매입|매|켤레|P|EA|pcs)/i.exec(v))) return m[1] + m[2];
    if ((m = /(\d+)\s*개/.exec(v))) return m[1] + '개입';
    return '';
  }
  const isQty = x => /개입|매입|세트|\d\s*(매|켤레|P|EA)$/i.test(x) && !!normQty(x);
  function qtyOf(back, extra, name) {
    // 앞면에 적힌 개입수, 제품명의 'N개입' 순서로 먼저 (뒷면 [구성]은 '본품 4개'처럼 낱개 수일 수 있음). 뒷면은 굵은 표시(**)를 빼고 읽음
    const m = /^\s*\[\s*구성\s*\]\s*(.+)$/m.exec(String(back || '').replace(/\*\*/g, ''));
    return normQty((extra || []).find(isQty)) || normQty((/(\d+\s*개입)/.exec(name || '') || [])[1]) || normQty(m && m[1]) || '';
  }

  /* ---------------- flow (back copy) ---------------- */
  // **강조** → 굵게
  function emph(t, base) {
    const out = []; const re = /\*\*(.+?)\*\*/g; let i = 0, m;
    while ((m = re.exec(t))) { if (m.index > i) out.push({ t: t.slice(i, m.index), font: base }); out.push({ t: m[1], font: 'pt-b' }); i = m.index + m[0].length; }
    if (i < t.length) out.push({ t: t.slice(i), font: base });
    return out.length ? out : [{ t: '', font: base }];
  }
  // 문안의 a~b 글자를 굵게 ↔ 원래대로. 줄마다 ** 를 다시 적음. 제목(##)과 [항목 이름]은 원래 굵어서 건너뜀
  // 돌려주는 값: 바꿀 범위(from~to)와 새 글(text), 바꾼 뒤 선택 범위. 바꿀 글자가 없으면 null
  function toggleBold(src, a, b) {
    const from = src.lastIndexOf('\n', a - 1) + 1; let to = src.indexOf('\n', Math.max(a, b - 1)); if (to < 0) to = src.length;
    let pos = from;
    const rows = src.slice(from, to).split('\n').map(raw => {
      const ch = [], put = (s, at, bold) => { for (let k = 0; k < s.length; k++) ch.push({ c: s[k], bold, sel: at + k >= a && at + k < b }); };
      const re = /\*\*(.+?)\*\*/g; let i = 0, m;
      while ((m = re.exec(raw))) { put(raw.slice(i, m.index), pos + i, false); put(m[1], pos + m.index + 2, true); i = m.index + m[0].length; }
      put(raw.slice(i), pos + i, false); pos += raw.length + 1;
      const t = ch.map(q => q.c).join(''), skip = /^\s*##/.test(t) ? t.length : (/^\s*\[[^\]]+\]\s*/.exec(t) || [''])[0].length;
      return { raw, ch, skip, hit: ch.filter((q, k) => k >= skip && q.sel && q.c.trim()) };
    });
    const hits = rows.flatMap(r => r.hit); if (!hits.length) return null;
    const on = !hits.every(q => q.bold);
    let text = '', s0 = -1, s1 = 0;
    rows.forEach((r, ri) => {
      if (ri) text += '\n';
      if (!r.hit.length) { text += r.raw; return; }
      r.ch.forEach((q, k) => { if (k < r.skip) q.bold = false; else if (q.sel) q.bold = on; });
      // 굵은 덩어리의 앞뒤 빈칸은 ** 밖으로
      const n = r.ch.length;
      for (let k = 0; k < n; k++) if (r.ch[k].bold && !r.ch[k].c.trim() && !(k && r.ch[k - 1].bold)) r.ch[k].bold = false;
      for (let k = n - 1; k >= 0; k--) if (r.ch[k].bold && !r.ch[k].c.trim() && !(k < n - 1 && r.ch[k + 1].bold)) r.ch[k].bold = false;
      let open = false; const first = r.ch.indexOf(r.hit[0]), last = r.ch.indexOf(r.hit[r.hit.length - 1]);
      r.ch.forEach((q, k) => {
        if (q.bold !== open) { text += '**'; open = q.bold; }
        if (k === first && s0 < 0) s0 = text.length;
        text += q.c;
        if (k === last) s1 = text.length;
      });
      if (open) text += '**';
    });
    return { from, to, text, selStart: from + s0, selEnd: from + s1 };
  }
  // 번호 항목 정렬 (el.items): 'lines' = 1. 2. 3.을 한 줄씩, 'join' = 이어진 번호 항목·[항목 이름]을 한 문단으로 붙여 씀. 없으면 입력한 그대로
  function itemsMode(markup, mode) {
    if (mode === 'lines') return markup.split('\n').map(l => /^\s*(\*\*)?\d+\.\s/.test(l) ? l.split(/\s+(?=(?:\*\*)?\d{1,2}\.\s)/).join('\n') : l).join('\n');
    if (mode === 'join') {
      // 번호 항목끼리, [항목 이름]끼리(바로 아래 이어진 주소 같은 줄도) 한 문단으로. 빈 줄·제목·소비자 상담 문구에서는 끊음. \u0001 = 이어 붙인 [항목 이름] 앞 표시(글꼴용)
      const out = []; let run = '';
      for (const l of markup.split('\n')) {
        const t = l.trim(), cs = CS_RE.test(t), k = /^(\*\*)?\d+\.\s/.test(t) ? 'num' : /^(\*\*)?\[[^\]]+\]/.test(t) && !cs ? 'kv' : run === 'kv' && t && !cs && !/^(##|[-•·※●*])/.test(t) ? 'tail' : '';
        if (k && (k === run || k === 'tail')) out[out.length - 1] = out[out.length - 1].replace(/\s+$/, '') + ' ' + (k === 'kv' ? '\u0001' : '') + t;
        else { out.push(l); run = k; }
      }
      return out.join('\n');
    }
    return markup;
  }
  function flowBlocks(markup, fonts, items) {
    markup = itemsMode(markup, items);
    const FB = (fonts && fonts.body) || 'pt-r', FH = (fonts && fonts.head) || 'pt-b', FK = (fonts && fonts.key) || 'pt-b';
    const B = [];
    // [항목 이름]은 원래 굵게 나오니, 이름까지 ** 로 감싼 줄은 이름 밖으로 ** 를 옮김 (예: **[제조원] 중국** → [제조원] **중국**)
    // (저장된 작업에 남은 [**제조원**] 모양도 여기서 정리됨)
    const kvNorm = q => cleanLabel(q).replace(/\*\*\s*\*\*/g, '');
    for (const raw of markup.split('\n')) {   // 입력한 그대로: 엔터를 친 곳에서만 줄을 나눔
      const l = raw.split('\u0001').map(kvNorm).join('\u0001').trim();
      if (!l) { B.push({ kind: 'gap' }); continue; }
      let m;
      if ((m = /^##\s*(.*)$/.exec(l))) B.push({ kind: 'head', runs: [{ t: m[1].replace(/\*\*/g, ''), font: FH }] });
      else if ((m = /^(\[[^\]]+\])\s*(.*)$/.exec(l))) B.push({ kind: 'kv', runs: l.split('\u0001').flatMap(q => { const n = /^(\[[^\]]+\])\s*(.*)$/.exec(q.trim()); return n ? [{ t: n[1] + ' ', font: FK }, ...emph(n[2], FB)] : emph(q, FB); }) });
      else if ((m = /^(\d+\.|[-•·※●])\s*(.*)$/.exec(l))) B.push({ kind: 'item', mark: m[1], runs: emph(m[1] + ' ' + m[2], FB) });
      else B.push({ kind: 'para', runs: emph(l, FB) });
    }
    return B;
  }
  // 문안이 피해 갈 자리(el.avoid, 문안 상자 기준 dx/dy): 상자 안에 걸친 바코드·분리배출·식품용 마크·올린 파일. k = 상자 크기 비율
  function flowAvoid(el, els, brand, k) {
    const r = v => Math.round(v * 1000) / 1000, q = Math.max(0.35, Math.min(1, k || 1)), px = 3 * q, py = 1.6 * q, out = [];
    for (const e of els) {
      if (e.hidden || !['barcode', 'recycle', 'food', 'image', 'vec'].includes(e.type)) continue;
      const b = elBox(e, brand), x = b.x - px, y = b.y - py, w = b.w + 2 * px, h = b.h + 2 * py;
      if (b.x < el.x + el.w && b.x + b.w > el.x && b.y < el.y + el.h && b.y + b.h > el.y) out.push({ dx: r(x - el.x), dy: r(y - el.y), w: r(w), h: r(h) });
    }
    return out;
  }
  // 뒷면 문안의 기본 자간: 직접 정하지 않았으면, 자간 자동 맞춤일 때 -50 (좁은 자간에서 시작해야 벌어지는 줄이 거의 없음)
  const flowFit = el => el.justify !== false && (el.wrap ? el.fit !== false : el.fit === true);
  const flowTrack = el => el.track != null ? el.track : flowFit(el) ? -50 : 0;
  // 바코드 등을 피해 흐르는 배치 (el.wrap): 줄마다 남은 폭을 재서 채움. 남은 폭이 너무 좁으면 그 아래로 내려감
  function flowLayoutWrap(el, size) {
    const ncol = el.cols || 1, gut = el.gutter || 5, cw0 = (el.w - gut * (ncol - 1)) / ncol, C = [];
    for (let c = 0; c < ncol; c++) C.push({ x: el.x + c * (cw0 + gut), y: el.y, w: cw0, h: el.h, fill: el.fill });
    for (const m of el.more || []) C.push({ x: el.x + m.dx, y: el.y + m.dy, w: m.w, h: m.h, fill: m.fill || el.fill });
    const base = flowTrack(el), tight = Math.max(0, Math.min(60, base + 100));   // 자간 자동 맞춤: 정한 자간에서 최대 60까지(38을 넘으면 되도록 피함), -100보다 좁히지는 않음
    const lh = size * (el.lh || 1.45), RL = el.rules, av = (el.avoid || []).map(a => ({ x: el.x + a.dx, y: el.y + a.dy, w: a.w, h: a.h }));
    // (col, y)부터 한 줄이 들어갈 첫 자리. 더 없으면 null
    const slotAt = (col, y) => {
      for (;;) {
        const c = C[col]; if (!c) return null;
        if (y + lh > c.h + 1e-6) { col++; y = 0; continue; }
        const t = c.y + y, hits = col < ncol ? av.filter(a => a.y < t + size * 1.12 && a.y + a.h > t && a.x < c.x + c.w && a.x + a.w > c.x).sort((p, q) => p.x - q.x) : [];
        if (!hits.length) return { col, y, x: c.x, w: c.w };
        let best = { x: c.x, w: 0 }, x = c.x;
        for (const a of [...hits, { x: c.x + c.w, w: 0 }]) { if (a.x - x > best.w + 1e-6) best = { x, w: a.x - x }; x = Math.max(x, a.x + a.w); }
        if (best.w >= Math.min(c.w * 0.9, Math.max(10, size * 5))) return { col, y, x: best.x, w: best.w };
        y = Math.min(...hits.map(a => a.y + a.h)) - c.y + 1e-4;
      }
    };
    const slotsFrom = s0 => { const A = [s0]; return k => { while (A.length <= k) { const p = A[A.length - 1]; A.push(p.dead ? p : slotAt(p.col, p.y + lh) || { dead: true, w: p.w }); } return A[k]; }; };
    const blocks = flowBlocks(el.text || '', el.fonts, el.items), out = [], rules = [];
    let col = 0, y = 0, ok = true, lastBase = 0, afterHead = false;
    for (let i = 0; i < blocks.length && ok; i++) {
      const b = blocks[i], head = b.kind === 'head';
      if (b.kind === 'gap') {
        if (!y) continue;
        if (!RL) { y += size * 0.55; continue; }
        if (blocks[i - 1] && blocks[i - 1].kind === 'gap') continue;
        const ry = lastBase + size * 1.36, th = RL.t || 0.7;
        if (ry - C[col].y + th > C[col].h) { col++; y = 0; if (col >= C.length) ok = false; continue; }
        const s = slotAt(col, ry - C[col].y - size * 0.5), on = s && s.col === col ? s : C[col];
        rules.push({ x: on.x, y: ry, w: on.w, h: th }); y = ry + th + size * 2.0 - C[col].y - size * 0.88; continue;
      }
      const sz = head ? size * (el.headScale || 1.08) : size, MW = el.justify !== false && !head ? sz * 0.5 : 0;
      let s0 = slotAt(col, y + (head && y && !RL ? size * 0.5 : 0));
      // 제목은 다음 줄과 떨어지지 않게: 다음 줄이 바코드 옆·다음 칸으로 넘어가면 제목도 같이
      if (head) for (let k = 0; s0 && k < 8; k++) {
        const y1 = s0.y + lh, s1 = slotAt(s0.col, y1); if (!s1) { if (blocks[i + 1]) s0 = null; break; }
        if (s1.col === s0.col && Math.abs(s1.x - s0.x) < 0.5 && s1.y - y1 < 0.01) break;
        s0 = s1;
      }
      if (!s0) { ok = false; break; }
      let slot, lines, trk, fit;
      const lay = () => {
        slot = slotsFrom(s0); trk = base; const wd = k => slot(k).w;
        fit = MW && el.fit !== false ? fitRuns(b.runs, sz, trk, wd, tight) : null;
        if (fit) { lines = fit; return; }
        lines = wrapRuns(b.runs, sz, trk, wd, 0, MW);
        if (lines.length === 2 && el.squeeze != null && el.squeeze < trk) { const l2 = wrapRuns(b.runs, sz, el.squeeze, wd, 0, MW); if (l2.length === 1) { lines = l2; trk = el.squeeze; } }
      };
      lay();
      // 단이 여러 개면 문단이 단 사이에서 갈라지지 않게 통째로 다음 단으로 (제목 바로 뒤는 그대로 이어 씀)
      if (s0.col < ncol - 1 && s0.y > 0 && !afterHead && lines.length && slot(lines.length - 1).col !== s0.col) { s0 = slotAt(s0.col + 1, 0) || s0; lay(); }
      for (let li = 0; li < lines.length; li++) {
        const s = slot(li), ln = lines[li]; if (s.dead) { ok = false; break; }
        let ws = 0, tr = trk;
        if (fit) {
          const n = ln.reduce((t, r) => t + Array.from(r.t).length, 0), nsp = ln.reduce((t, r) => t + (r.t.match(/ /g) || []).length, 0), free = s.w - lineWidth(ln, sz, trk) + trk / 1000 * sz;
          if (free < 0 && n > 1) {   // 넘치는 만큼 자간을 좁힘. -80보다 좁으면 글자끼리 닿으므로 나머지는 띄어쓰기를 조금(0.08em까지) 줄임
            tr = trk + free / (n - 1) / sz * 1000;
            const lim = Math.min(trk, -80);
            if (tr < lim && nsp) { ws = Math.max((tr - lim) / 1000 * sz * (n - 1) / nsp, -sz * 0.08); tr = trk + (free - ws * nsp) / (n - 1) / sz * 1000; }
          }
          else if (free > 0 && n > 1 && li < lines.length - 1 && !/^\[[^\]]*\]\s*$/.test(ln.map(r => r.t).join(''))) {   // '[소비자상담실]'처럼 제목만 있는 줄은 벌리지 않음
              // 남는 폭은 띄어쓰기에 몰지 않고 글자 사이에 고르게 나눔 (좁은 옆면 칸도 오른쪽 끝이 맞음)
            // 글자 사이 0.05em까지 → 그래도 남으면(긴 영어 낱말 앞 등) 띄어쓰기 0.2em까지 → 마지막으로 글자 사이 0.16em까지
            const g = n - 1; let up = Math.min(free / g, sz * 0.05);
            if (nsp) ws = Math.min(Math.max(0, free - up * g) / nsp, sz * 0.2);
            up = Math.min((free - ws * nsp) / g, sz * 0.16); tr = trk + up / sz * 1000;
          }
        } else if (MW && li < lines.length - 1) { const nsp = ln.reduce((n, r) => n + (r.t.match(/ /g) || []).length, 0), free = s.w - lineWidth(ln, sz, trk); if (nsp && free > 0) ws = Math.min(free / nsp, sz * 1.2); }
        lastBase = C[s.col].y + s.y + sz * 0.88; col = s.col; y = s.y + lh;
        out.push({ col, x: s.x, y: lastBase, line: ln, size: sz, fill: C[col].fill, track: tr, ws });
      }
      if (head && !RL) y += size * 0.15;
      afterHead = head;
    }
    if (ok && el.endRules && out.length) {
      const L = out[out.length - 1], c = C[L.col], ry = L.y + size * 1.44, er = el.endRules;
      if (ry + er.t + er.gap + er.T - c.y > c.h + 1e-6) ok = false;
      else rules.push({ x: c.x, y: ry, w: c.w, h: er.t }, { x: c.x, y: ry + er.t + er.gap, w: c.w, h: er.T });
    }
    return { ok, lines: out, size, rules };
  }
  // returns {ok, lines:[{col, y, x, line}], size, used}
  function flowLayout(el, size) {
    if (el.wrap || el.fit === true) return flowLayoutWrap(el, size);   // 자간 자동 맞춤도 같은 배치를 씀 (피할 자리는 wrap일 때만 있음)
    if (el.items === 'join') return flowLayoutWrap({ ...el, fit: false }, size);   // 이어 쓴 긴 문단: 통째로 넘기지 않고 줄 단위로 다음 칸에 이어 씀 (칸마다 폭에 맞춰 줄바꿈)
    const ncol = el.cols || 1, gut = el.gutter || 5;
    const cw0 = (el.w - gut * (ncol - 1)) / ncol;
    // 칸 목록: 본 칸(여러 단) + 이어지는 칸(el.more: 본 칸 기준 dx/dy, 다른 면으로 이어짐)
    const C = [];
    for (let c = 0; c < ncol; c++) C.push({ x: el.x + c * (cw0 + gut), y: el.y, w: cw0, h: el.h, fill: el.fill });
    for (const m of el.more || []) C.push({ x: el.x + m.dx, y: el.y + m.dy, w: m.w, h: m.h, fill: m.fill || el.fill });
    const lh = size * (el.lh || 1.45);
    const blocks = flowBlocks(el.text || '', el.fonts, el.items);
    const out = [], rules = []; let col = 0, y = 0, first = true, ok = true, lastBase = 0;
    // 섹션 구분선(el.rules): 빈 줄마다 얇은 선. 심플리프 뒷면 기준 — 앞 줄 기준선 아래 1.36배, 선 아래 다음 기준선까지 2배
    const RL = el.rules;
    const nextCol = () => { col++; y = 0; first = true; if (col >= C.length) ok = false; };
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.kind === 'gap') {
        if (first) continue;
        if (RL) {
          if (blocks[i - 1] && blocks[i - 1].kind === 'gap') continue;
          const ry = lastBase + size * 1.36, th = RL.t || 0.7;
          if (ry - C[col].y + th > C[col].h) { nextCol(); if (!ok) break; continue; }
          rules.push({ x: C[col].x, y: ry, w: C[col].w, h: th });
          // 다음 줄 기준선 = 선 아래 2배: y(줄 위끝) 기준으로 맞춤
          y = ry + th + size * 2.0 - C[col].y - size * 0.88;
          continue;
        }
        y += size * 0.55; continue;
      }
      const sz = b.kind === 'head' ? size * (el.headScale || 1.08) : size;
      // wrapped lines start flush left (no hanging indent)
      const MW = el.justify !== false && b.kind !== 'head' ? sz * 0.5 : 0;
      let trk = el.track || 0, lines = wrapRuns(b.runs, sz, trk, C[col].w, 0, MW);
      // 한 줄을 살짝 넘치는 문장은 자간을 조금 더 좁혀 한 줄로 (el.squeeze: 가장 좁힐 자간)
      if (lines.length === 2 && el.squeeze != null && el.squeeze < trk) { const l2 = wrapRuns(b.runs, sz, el.squeeze, C[col].w, 0, MW); if (l2.length === 1) { lines = l2; trk = el.squeeze; } }
      const before = b.kind === 'head' && !first && !RL ? size * 0.5 : 0;
      const need = before + lines.length * lh + (b.kind === 'head' ? lh : 0); // keep head with next line
      if (y + need > C[col].h + 1e-6 && !first) { nextCol(); if (!ok) break; if (Math.abs(C[col].w - C[col - 1].w) > 0.5) lines = wrapRuns(b.runs, sz, trk, C[col].w, 0, MW); }
      y += first ? 0 : before;
      for (let li = 0; li < lines.length; li++) {
        const ln = lines[li];
        if (y + lh > C[col].h + 1e-6) { nextCol(); if (!ok) break; }
        // 양끝 맞춤: 문단의 마지막 줄·제목이 아니면 띄어쓰기를 늘려 줄 끝 빈칸을 없앰 (el.justify === false면 끔)
        let ws = 0;
        if (el.justify !== false && b.kind !== 'head' && li < lines.length - 1) {
          const nsp = ln.reduce((s, r) => s + (r.t.match(/ /g) || []).length, 0), free = C[col].w - lineWidth(ln, sz, trk);
          if (nsp && free > 0) ws = Math.min(free / nsp, sz * 1.2);
        }
        out.push({ col, x: C[col].x, y: C[col].y + y + sz * 0.88, line: ln, size: sz, fill: C[col].fill, track: trk, ws });
        lastBase = C[col].y + y + sz * 0.88;
        y += lh; first = false;
      }
      if (!ok) break;
      if (b.kind === 'head' && !RL) y += size * 0.15;
    }
    // 끝 선(el.endRules): 마지막 줄 아래 얇은 선 + 굵은 선 (심플리프 뒷면 아래)
    if (ok && el.endRules && out.length) {
      const L = out[out.length - 1], c = C[L.col], ry = L.y + size * 1.44, er = el.endRules;
      if (ry + er.t + er.gap + er.T - c.y > c.h + 1e-6) ok = false;
      else rules.push({ x: c.x, y: ry, w: c.w, h: er.t }, { x: c.x, y: ry + er.t + er.gap, w: c.w, h: er.T });
    }
    return { ok, lines: out, size, rules };
  }
  // 180° 돌린 문안: 피할 자리·이어쓰기 칸을 돌리기 전 좌표로 바꿔서 배치한 뒤 통째로 돌림
  function unflip(el) {
    if (el.type !== 'flow' || el.rot !== 180) return el;
    const m = a => ({ ...a, dx: el.w - a.dx - a.w, dy: el.h - a.dy - a.h });
    return { ...el, rot: 0, ...(el.avoid ? { avoid: el.avoid.map(m) } : {}), ...(el.more ? { more: el.more.map(m) } : {}) };
  }
  function flowFits(el) { el = unflip(el); const r = flowLayout(el, Math.max(el.minSize || 0, el.size || 0)); return r.ok; }
  function fitFlow(el) {
    if (el.rot === 180) { const u = unflip(el), r = fitFlow(u); el.size = u.size; return r; }
    const min = Math.max(el.minSize || 0, el.floor != null ? el.floor : 6 * 25.4 / 72), max = Math.max(min, el.maxSize || 3.2);
    let r = null, size = Math.max(min, el.size || max);
    if (el.auto) {
      for (let s = max; s >= min - 1e-6; s -= 0.04) { r = flowLayout(el, s); if (r.ok) { size = +s.toFixed(2); break; } r = null; }
      if (!r) { size = min; r = flowLayout(el, min); r.overflow = true; }
      el.size = size;
    } else { size = Math.max(0.35, el.size || max); r = flowLayout(el, size); if (!r.ok) r.overflow = true; }   // 직접 정한 크기: 최소 크기 제한 없이 그대로
    // balance columns: shortest column height that still fits
    if ((el.cols || 1) > 1 && !(el.more && el.more.length) && !r.overflow && el.balance !== false) {
      let lo = 0, hi = el.h;
      for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (flowLayout({ ...el, h: mid }, size).ok) hi = mid; else lo = mid; }
      r = flowLayout({ ...el, h: hi + 0.01 }, size);
    }
    return r;
  }

  /* ---------------- element -> primitives ---------------- */
  // primitive: {cmds, fill, eo}
  function prims(el, brand) {
    const P = [];
    const rot = el.rot || 0;
    const add = (cmds, fill, eo) => P.push({ cmds, fill, eo: !!eo });
    if (el.type === 'rect') add(rectCmds(el.x, el.y, el.w, el.h), el.fill);
    else if (el.type === 'logo') {
      const k = el.w / brand.logo.w, h = brand.logo.h * k;
      let c = xform(LOGO(brand), (x, y) => [el.x + x * k, el.y + y * k]);
      if (rot) c = xform(c, rotAbout(el.x + el.w / 2, el.y + h / 2, rot));
      add(c, el.fill, true);
    } else if (el.type === 'icon') {
      const s = el.s;
      for (const part of ICON(brand, el.name)) {
        let c = xform(part.cmds, (x, y) => [el.x + x * s, el.y + (y + 26) * s]);
        if (rot) c = xform(c, rotAbout(el.x + 13 * s, el.y + 13 * s, rot));
        add(c, (el.map || {})[part.c] || part.c, part.eo);
      }
    } else if (el.type === 'text') {
      const lines = [];
      for (const para of (el.text || '').split('\n')) {
        const runs = [{ t: para, font: el.font }];
        if (el.w) lines.push(...wrapRuns(runs, el.size, el.track || 0, el.w, 0)); else lines.push(runs);
        if (!para) lines.push([]);
      }
      const lh = el.size * (el.lh || 1.3);
      let all = [];
      lines.forEach((ln, i) => {
        const lw = lineWidth(ln, el.size, el.track || 0);
        const bw = el.w || lw;
        const x = el.align === 'center' ? el.x + (bw - lw) / 2 : el.align === 'right' ? el.x + bw - lw : el.x;
        all.push(...drawLine(ln, x, el.y + el.size * 0.88 + i * lh, el.size, el.track || 0));
      });
      el._h = lines.length * lh;
      // 왼쪽 정렬 글자는 상자를 글자 폭에 딱 맞춤(옮기기 쉽게). 줄바꿈 폭은 el.w 그대로
      const fitW = Math.max(0, ...lines.map(l => lineWidth(l, el.size, el.track || 0)));
      el._w = el.w && (el.align === 'center' || el.align === 'right') ? el.w : el.w ? Math.min(el.w, fitW) || el.w : fitW;
      // 뒤집힌 글자(뒷면 180°)는 읽는 방향의 시작이 오른쪽이라, 글을 고쳐 폭이 바뀌면 오른쪽 아래를 붙잡아 둠
      if (el.flip) { if (rot === 180 && el._ft != null && el._ft !== el.text) { el.x += el._fw - el._w; el.y += el._fh - el._h; } el._ft = el.text; el._fw = el._w; el._fh = el._h; }
      if (rot) all = xform(all, rotAbout(el.x + el._w / 2, el.y + el._h / 2, rot));
      add(all, el.fill);
    } else if (el.type === 'flow') {
      const r = fitFlow(el); el._overflow = !!r.overflow;
      const byFill = {};
      for (const L of r.lines) (byFill[L.fill || el.fill] || (byFill[L.fill || el.fill] = [])).push(...drawLine(L.line, L.x, L.y, L.size, L.track != null ? L.track : el.track || 0, L.ws || 0));
      for (const [f, cmds] of Object.entries(byFill)) add(cmds, f);
      for (const q of r.rules || []) P.push({ cmds: rectCmds(q.x, q.y, q.w, q.h), fill: el.ruleFill || el.fill, eo: false, rule: true });
      if (rot === 180) for (const p of P) p.cmds = xform(p.cmds, rotAbout(el.x + el.w / 2, el.y + el.h / 2, 180));
    } else if (el.type === 'art') {   // 브랜드 그림(로고·도장 등): brand.art[name], 부분마다 색 (el.map으로 바꿀 수 있음)
      const A = brand.art && brand.art[el.name]; if (A) {
        const k = el.w / A.w, h = A.h * k;
        for (const part of ART(brand, el.name)) {
          let c = xform(part.cmds, (x, y) => [el.x + x * k, el.y + y * k]);
          if (rot) c = xform(c, rotAbout(el.x + el.w / 2, el.y + h / 2, rot));
          add(c, (el.map || {})[part.c] || (part.c === 'black' && el.fill ? el.fill : part.c), part.eo);
        }
      }
    } else if (el.type === 'cont') {   // 이어쓰기 칸: 그 자체는 인쇄되지 않음 (뒷면 문안이 흘러 들어가는 자리)
    } else if (el.type === 'box') {   // barcode / mark placeholder
      const t = 0.25;
      add(rectCmds(el.x, el.y, el.w, el.h), 'white');
      add([...rectCmds(el.x, el.y, el.w, t), ...rectCmds(el.x, el.y + el.h - t, el.w, t), ...rectCmds(el.x, el.y, t, el.h), ...rectCmds(el.x + el.w - t, el.y, t, el.h)], el.stroke || 'black');
      const sz = Math.min(2.6, el.h / 5);
      const tw = runWidth('pt-m', el.label || '', sz, 0);
      add(runCmds('pt-m', el.label || '', el.x + (el.w - tw) / 2, el.y + el.h / 2 + sz * 0.35, sz, 0).cmds, el.stroke || 'black');
    }
    else if (el.type === 'barcode') {
      const g = ean13(el.code); const k = el.scale || 1, mw = 0.33 * k, hk = el.hk || 1;
      const W = 113 * mw, H = (3.08 + 22.85 * hk) * k;
      add(rectCmds(el.x, el.y, W, H), 'white');
      if (g) {
        const bars = []; const x0 = el.x + 11 * mw, hb = 22.85 * k * hk, hg = hb + 1.65 * k, y0 = el.y + 0.0;
        for (let i = 0; i < 95; i++) if (g.bits[i] === '1') { const guard = i < 3 || (i >= 45 && i < 50) || i >= 92; bars.push(...rectCmds(x0 + i * mw, y0, mw * 1.0, guard ? hg : hb)); }
        add(bars, 'black');
        const ts = 2.75 * k, ty = y0 + hb + 0.35 * k + ts * 0.8, d = g.digits;
        const put = (t, cx) => { const w = runWidth('pt-m', t, ts, 0); add(runCmds('pt-m', t, cx - w / 2, ty, ts, 0).cmds, 'black'); };
        put(d[0], el.x + 5 * mw);
        for (let i = 0; i < 6; i++) put(d[1 + i], x0 + (3 + 7 * i + 3.5) * mw);
        for (let i = 0; i < 6; i++) put(d[7 + i], x0 + (50 + 7 * i + 3.5) * mw);
      } else {
        const sz = 2.4 * k, t = '바코드 번호를 넣어주세요', w = runWidth('pt-m', t, sz, 0);
        add(runCmds('pt-m', t, el.x + (W - w) / 2, el.y + H / 2, sz, 0).cmds, 'black');
      }
    }
    if (el.type === 'barcode' && rot) {
      const k = el.scale || 1, W = 113 * 0.33 * k, H = (3.08 + 22.85 * (el.hk || 1)) * k, f = rotAbout(el.x + W / 2, el.y + H / 2, rot);
      for (const p of P) p.cmds = xform(p.cmds, f);
    }
    if (el.type === 'recycle') {
      { const M = recOfficial(el, brand);
        if (M) {
          const b = recBox(el, brand), g = recFit(el, M), all = [];
          for (const part of M.cmds) { let c = xform(part.cmds, (x, y) => [g.x + x * g.k, g.y + y * g.k]); if (rot) c = xform(c, rotAbout(b.x + b.w / 2, b.y + b.h / 2, rot)); add(c, el.fill || 'black', part.eo); }
          g.lines.forEach((ln, i) => { const lw = runWidth('pt-b', ln, g.ts, 0), t = runCmds('pt-b', ln, b.x + b.w / 2 - lw / 2, g.y + g.h + g.ts * 1.25 * (i + 1) - g.ts * 0.18, g.ts, 0).cmds; add(rot ? xform(t, rotAbout(b.x + b.w / 2, b.y + b.h / 2, rot)) : t, el.fill || 'black', false); });
          g.note.n.forEach((ln, i) => { const N = g.note, lw = runWidth('pt-b', ln, N.ts, 0), t = runCmds('pt-b', ln, b.x + b.w / 2 - lw / 2, g.y + g.h + g.lh + N.ts * 0.2 + N.ts * 1.25 * (i + 1) - N.ts * 0.25, N.ts, 0).cmds; add(rot ? xform(t, rotAbout(b.x + b.w / 2, b.y + b.h / 2, rot)) : t, el.fill || 'black', false); });
        }
        else { const b = recBox(el, brand), c = recycleMark(el); add(rot ? xform(c, rotAbout(b.x + b.w / 2, b.y + b.h / 2, rot)) : c, el.fill || 'black', false); } }
    } else if (el.type === 'food') {   // 식품용 마크 (공식 도안을 벡터로 옮긴 것)
      const F = brand.food, k = el.w / F.w;
      let c = xform(_cache.food || (_cache.food = parseD(F.d)), (x, y) => [el.x + x * k, el.y + y * k]);
      if (rot) c = xform(c, rotAbout(el.x + el.w / 2, el.y + el.h / 2, rot));
      add(c, el.fill || 'black', true);
    } else if (el.type === 'image') {
      P.push({ image: el, cmds: [] });
    } else if (el.type === 'vec') {
      const k = el.w / el.vw; const all = [];
      for (const p of el.paths) all.push(...xform(p, (x, y) => [el.x + x * k, el.y + y * k]));
      add(rectCmds(el.x, el.y, el.w, el.h), 'white');
      add(rot === 180 ? xform(all, rotAbout(el.x + el.w / 2, el.y + el.h / 2, 180)) : all, el.fill || 'black', false);
    }
    return P;
  }
  /* EAN-13 */
  function ean13(code) {
    let c = String(code || '').replace(/\D/g, '');
    if (c.length === 12) { let s = 0; for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1); c += (10 - s % 10) % 10; }
    if (c.length !== 13) return null;
    let s = 0; for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1);
    if ((10 - s % 10) % 10 !== +c[12]) return null;
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const R = L.map(x => x.replace(/./g, b => b === '1' ? '0' : '1')), G = R.map(x => x.split('').reverse().join(''));
    const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    let bits = '101'; const par = PAR[+c[0]];
    for (let i = 0; i < 6; i++) bits += (par[i] === 'L' ? L : G)[+c[1 + i]];
    bits += '01010';
    for (let i = 0; i < 6; i++) bits += R[+c[7 + i]];
    bits += '101';
    return { bits, digits: c };
  }
  /* 분리배출 mark (simplified drawing; replace with the official artwork for print) */
  function arcPts(cx, cy, r, a0, a1, n) { const p = []; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; }
  // 공식 분리배출 표시 (환경부 배포 도안). 키 예: '종이', '플라스틱-PP', '캔류-철'
  const REC_ALIAS = { '종이팩': '일반팩', '페트': '무색페트', '알루미늄': '알미늄', '도포·첩합': '도포첩합' };
  function recKey(material, sub, brand) {
    const M = (brand && brand.recMarks) || {};
    let m = String(material || '종이').trim(); m = REC_ALIAS[m] || m;
    if (M[m] && !sub) return m;
    let s = String(sub || '').replace(/\s+/g, '').toUpperCase();
    s = REC_ALIAS[s] || s;
    if (M[m + '-' + s]) return m + '-' + s;
    if (M[m]) return m;
    if (M[m + '-OTHER']) return m + '-OTHER';
    return null;
  }
  function recOfficial(el, brand) {
    const k = recKey(el.material, el.sub, brand); if (!k) return null;
    const c = _cache['rec' + k]; if (c) return c;
    const M = brand.recMarks[k];
    return (_cache['rec' + k] = { w: M.w, h: M.h, cmds: M.p.map(p => ({ cmds: parseD(p.d), eo: p.eo })) });
  }
  // 공식 도안 자리: 폭 w, 높이 1.2w 칸 안에 비율 유지, 아래쪽 맞춤
  // 세부 표기(el.sub)는 도안 아래에. 쉼표로 나누면 여러 줄 (예: PP,PE → PP / PE)
  const subLines = s => String(s || '').split(/[,，\n]/).map(t => t.trim()).filter(Boolean);
  // 표시 글(el.notes)은 그 아래에. 도안 크기는 그대로 두고 도안이 글 높이만큼 위로 올라감 (아래 끝은 그대로)
  const noteFit = el => { const n = el.notes || []; if (!n.length) return { n, ts: 0, h: 0, sw: 0 }; const ts = el.subPt > 0 ? el.subPt * 25.4 / 72 : Math.max(el.w * 0.15, 4 * 25.4 / 72); return { n, ts, h: n.length * ts * 1.25 + ts * 0.2, sw: Math.max(...n.map(t => runWidth('pt-b', t, ts, 0))) }; };
  function recFit(el, M) {
    const lines = subLines(el.sub), ts = lines.length ? (el.subPt > 0 ? el.subPt * 25.4 / 72 : el.w * 0.15) : 0, sw = Math.max(0, ...lines.map(t => runWidth('pt-b', t, ts, 0))), lh = lines.length * ts * 1.25, note = noteFit(el);
    const k = Math.min(el.w / M.w, (el.w * 1.2 - lh) / M.h), w = M.w * k, h = M.h * k;
    return { k, w, h, x: el.x + (el.w - w) / 2, y: el.y + el.w - note.h - lh - h, ts, sw, lh, lines, note };
  }
  // sym: 표시 글을 뺀 도안과 세부 표기만의 자리 (식품용 마크를 도안과 나란히 맞출 때)
  function recBox(el, brand, sym) {
    const M = brand && recOfficial(el, brand);
    if (!M) return { x: el.x, y: el.y - el.w * 0.2, w: el.w, h: el.w * 1.2 };
    const g = recFit(el, M), w = Math.max(g.w, g.sw, sym ? 0 : g.note.sw);
    return { x: el.x + (el.w - w) / 2, y: g.y, w, h: g.h + g.lh + (sym ? 0 : g.note.h) };
  }
  function recycleMark(el) {
    const w = el.w, cx = el.x + w / 2, cy = el.y + w / 2, R = w * 0.47, t = w * 0.085, cmds = [];
    for (const [a0, a1] of [[-160, 0], [20, 180]]) {
      const outer = arcPts(cx, cy, R, a0, a1, 40), inner = arcPts(cx, cy, R - t, a1, a0, 40);
      const pts = [...outer];
      // arrow head at a1
      const a = a1 * Math.PI / 180, tx = -Math.sin(a), ty = Math.cos(a), rm = R - t / 2;
      const bx = cx + rm * Math.cos(a), by = cy + rm * Math.sin(a), hl = t * 2.2, hw = t * 1.35;
      pts.push([bx + Math.cos(a) * hw, by + Math.sin(a) * hw], [bx + tx * hl, by + ty * hl], [bx - Math.cos(a) * hw, by - Math.sin(a) * hw]);
      pts.push(...inner);
      cmds.push(['M', ...pts[0]], ...pts.slice(1).map(p => ['L', ...p]), ['Z']);
    }
    const ts = w * 0.14, lab = '분리배출', lw = runWidth('pt-b', lab, ts, -20);
    cmds.push(...runCmds('pt-b', lab, cx - lw / 2, el.y - ts * 0.35, ts, -20).cmds);
    const mat = el.material || '종이', ms = Math.min(w * 0.26, (w * 0.62) / Math.max(1, Array.from(mat).length * 0.95)), mw = runWidth('pt-k', mat, ms, -30);
    cmds.push(...runCmds('pt-k', mat, cx - mw / 2, cy + ms * 0.36, ms, -30).cmds);
    if (el.sub) { const ss = w * 0.13, sw = runWidth('pt-b', el.sub, ss, 0); cmds.push(...runCmds('pt-b', el.sub, cx - sw / 2, cy + ms * 0.36 + ss * 1.25, ss, 0).cmds); }
    return cmds;
  }
  const _cache = {};
  function LOGO(brand) { return _cache.logo || (_cache.logo = parseD(brand.logo.d)); }
  function ART(brand, n) { const key = 'art:' + brand.id + ':' + n; return _cache[key] || (_cache[key] = brand.art[n].p.map(p => ({ cmds: parseD(p.d), c: p.c, eo: p.eo }))); }
  function ICON(brand, n) { return _cache['i' + n] || (_cache['i' + n] = brand.icons[n].map(p => ({ cmds: parseD(p.d), c: p.c, eo: p.eo }))); }
  function elBox(el, brand) {
    if (el.type === 'logo') { const h = brand.logo.h * el.w / brand.logo.w; return (el.rot || 0) % 180 ? { x: el.x + el.w / 2 - h / 2, y: el.y + h / 2 - el.w / 2, w: h, h: el.w } : { x: el.x, y: el.y, w: el.w, h }; }
    if (el.type === 'icon') return { x: el.x, y: el.y, w: 26 * el.s, h: 26 * el.s };
    if (el.type === 'barcode') { const k = el.scale || 1, w = 113 * 0.33 * k, h = (3.08 + 22.85 * (el.hk || 1)) * k; return (el.rot || 0) % 180 ? { x: el.x + w / 2 - h / 2, y: el.y + h / 2 - w / 2, w: h, h: w } : { x: el.x, y: el.y, w, h }; }
    if (el.type === 'art') { const A = brand.art && brand.art[el.name]; const h = A ? A.h * el.w / A.w : el.w; return (el.rot || 0) % 180 ? { x: el.x + el.w / 2 - h / 2, y: el.y + h / 2 - el.w / 2, w: h, h: el.w } : { x: el.x, y: el.y, w: el.w, h }; }
    if (el.type === 'recycle') return recBox(el, brand);
    if (el.type === 'text') { const w = el._w || el.w || 10, h = el._h || el.size; return (el.rot || 0) % 180 ? { x: el.x + w / 2 - h / 2, y: el.y + h / 2 - w / 2, w: h, h: w } : { x: el.x, y: el.y, w, h }; }
    return { x: el.x, y: el.y, w: el.w, h: el.h };
  }

  /* ---------------- template: AKEIBY_아케이라인_단상자_시안1 (reference file) ---------------- */
  // 식품용 마크: 분리배출 마크와 같은 높이로, 그 왼쪽(분리배출이 없으면 그 자리)에
  function foodMark(brand, rx, ry, rw, rec) {
    const rb = rec ? { ...recBox(rec, brand, true), x: recBox(rec, brand).x } : { x: rx, y: ry - rw * 0.2, w: rw, h: rw * 1.2 };
    const h = Math.max(rb.h, rw * 0.9), w = h * brand.food.w / brand.food.h, gap = rw * 0.18;
    return { id: id(), blk: 'K-foot', type: 'food', role: 'food', x: rec ? rb.x - gap - w : rb.x + rb.w - w, y: rb.y + rb.h - h, w, h, fill: 'black' };
  }
  function foodW(brand, rw) { return rw * 1.2 * brand.food.w / brand.food.h + rw * 0.18; }
  let uid = 0; const id = () => 'e' + (++uid) + Math.random().toString(36).slice(2, 6);
  const ICONS9 = ['kettle', 'lamp', 'mug', 'plant', 'spray', 'chair', 'pot', 'pump', 'cup'];
  const PTMM = 25.4 / 72;
  // text element placed by its baseline
  const T = (o) => ({ id: id(), type: 'text', ...o, y: o.base - o.size * 0.88 });
  // 실제 글자 높이로 묶음의 아래 끝을 잼
  const bottomOf = (list, brand) => { stack(list, brand); return Math.max(...list.map(el => { prims(el, brand); const b = elBox(el, brand); return b.y + b.h; })); };
  const tag = (list, k) => { for (const el of list) el.blk = k; return list; };
  // 안전 여백: 가로 100mm 상자 기준 위아래 11mm · 양옆 8mm, 상자 크기(앞면 가로)에 비례
  // 가로가 높이보다 긴 상자는 기준 시안 비율(가로:높이 = 100:150)로 봤을 때의 폭을 기준으로 크기를 잡음
  const effW = a => (a.W > a.H ? Math.min(a.W, a.H / 1.5) : a.W) || 100;
  const effD = a => (a.W > a.H ? Math.min(a.D, a.H / 3) : a.D) || 50;
  // 뚜껑 판이 없을 때 앞면 위 날개의 안전 영역
  function topFlapZone(a) {
    if (a.lid || a.lay) return null;
    const F = a.cols.find(c => c.role === 'front'); if (!F || !(F.above > 15)) return null;
    const S = safe(a), v = Math.min(S.v, F.above * 0.2);
    return { x0: F.x0 + S.h, x1: F.x1 - S.h, y0: a.top - F.above + v, y1: a.top - v };
  }
  // 가로 배치(a.lay)를 세운 좌표로: 바탕색·안전 여백은 세로 배치와 같은 규칙을 그대로 씀
  function upright(a) {
    const P = a.P, box = z => z && ({ ...z, x0: P - z.y1, x1: P - z.y0, y0: z.x0, y1: z.x1 }), c0 = a.cols[0];
    return { ...a, lay: false, safeOv: null, W: a.H, H: a.W, top: c0.x0, bot: c0.x1, cols: a.cols.map(c => ({ ...c, x0: P - c.y1, x1: P - c.y0 })).reverse(), lid: box(a.lid), bottom: box(a.bottom),
      bbox: { x0: P - a.bbox.y1, x1: P - a.bbox.y0, y0: a.bbox.x0, y1: a.bbox.x1 }, pageW: a.pageH, pageH: a.pageW };
  }
  function safe(a, brand) {
    // 사람이 직접 정한 여백(a.safeOv: 위아래 v · 양옆 h, mm)이 있으면 그걸 씀
    if (a.safeOv && (a.safeOv.v != null || a.safeOv.h != null)) { const d = safe({ ...a, safeOv: null }, brand); return { h: a.safeOv.h != null ? a.safeOv.h : d.h, v: a.safeOv.v != null ? a.safeOv.v : d.v, k: d.k }; }
    if (a.lay) { const d = safe(upright(a), brand); return { h: d.v, v: d.h, k: d.k }; }
    if (brand && brand.safeMm) {   // 브랜드별 안전 여백 (기준 상자 크기에 비례)
      const F = a.cols.find(c => c.role === 'front'), r = brand.ref || { W: 100, H: 150 };
      const k = Math.max(0.12, Math.min(2, (F ? F.x1 - F.x0 : a.W) / r.W, a.H / r.H));
      return { h: brand.safeMm.h * k, v: brand.safeMm.v * k, k };
    }
    const k = Math.max(0.3, Math.min(2, effW(a) / 100)); return { h: 8 * k, v: 11 * k, k };
  }
  function buildTemplate(a, copy, brand, opt) {
    if (a.lay) return brand.template === 'simpleef' ? buildSimpleefLay(a, copy, brand) : buildLay(a, copy, brand);
    if (brand.template === 'simpleef') return buildSimpleef(a, copy, brand);
    opt = opt || {};
    const LR = brand.logo.h / brand.logo.w;
    const E = []; const B = 3;
    const col = r => a.cols.find(c => c.role === r);
    const F = col('front'), K = col('back'), R = col('right'), L = col('left');
    const top = a.top, bot = a.bot, H = a.H, SM = safe(a);
    const colorOf = { front: 'ivory', back: 'ivory', left: 'navy', right: 'navy', glue: null };
    // backgrounds: every colour field runs 3mm past the cut line (bleed)
    const xs0 = Math.min(...a.cols.map(c => c.x0)), xs1 = Math.max(...a.cols.map(c => c.x1));
    const body = a.cols.filter(c => colorOf[c.role]);
    for (const c of body) {
      const base = colorOf[c.role];
      const x0 = c.x0 - (c.x0 <= xs0 + 0.1 && a.bbox.x0 >= xs0 - 0.5 ? B : 0), x1 = c.x1 + (c.x1 >= xs1 - 0.1 ? B : 0);
      const up = c.above > 0.5 ? 0 : B, dn = c.below > 0.5 ? 0 : B;
      E.push({ id: id(), type: 'rect', role: 'bg', panel: c.role, x: x0, y: top - up, w: x1 - x0, h: H + up + dn, fill: base, lock: true });
      const xf = c.x0 - (c.x0 <= xs0 + 0.1 ? B : 0);
      if (c.above > 0.5) E.push({ id: id(), type: 'rect', role: 'bg', panel: c.role + '-top', x: xf, y: top - c.above - B, w: x1 - xf, h: c.above + B + 0.01, fill: 'navy', lock: true });
      if (c.below > 0.5) E.push({ id: id(), type: 'rect', role: 'bg', panel: c.role + '-bottom', x: xf, y: bot - 0.01, w: x1 - xf, h: c.below + B + 0.01, fill: 'navy', lock: true });
    }
    // glue flap (left or right of the panels): ivory with bleed
    if (a.bbox.x0 < xs0 - 1) {
      const nb = a.cols.find(c => c.x0 <= xs0 + 0.1);
      E.push({ id: id(), type: 'rect', role: 'bg', panel: 'glue', x: a.bbox.x0 - B, y: top - B, w: xs0 - a.bbox.x0 + B + 0.01, h: H + 2 * B, fill: 'ivory', lock: true });
    }
    if (a.bbox.x1 > xs1 + 1) {
      E.push({ id: id(), type: 'rect', role: 'bg', panel: 'glue', x: xs1 - 0.01, y: top - B, w: a.bbox.x1 - xs1 + B, h: H + 2 * B, fill: 'ivory', lock: true });
    }
    const nameKo = stripBrand(copy.nameKo) || '제품명', nameEn = stripBrand(copy.nameEn) || 'Product name', qty = copy.qty || '';
    const pt = v => v * PTMM;
    // FRONT  (reference: EN 9pt Medium -10, KO 11pt Black -40, qty 9pt Medium)
    // 제목 글자 7pt 하한: 지키면 아이콘이 원래 비율보다 줄어드는 작은 상자는 하한을 풀고 전체를 상자 비율대로 줄여 배치를 유지
    let keep7 = true;
    const CUBE = a.H <= a.W * 1.2 && a.D >= a.W * 0.6;   // 정육면체처럼 가로·깊이·높이가 비슷한 상자
    const BAR_BOTTOM = !!(a.bottom && CUBE);   // 정육면체(작은 상자)는 바코드를 아랫면에
    if (F) {
      const s = effW(a) / 100, x = F.x0 + SM.h, lw = Math.min(84 * s, F.x1 - F.x0 - 2 * SM.h), ly = top + SM.v;
      const k9 = .89, p = 30, gU = 2 * p + 26 * k9, bm = SM.v;
      // 정육면체처럼 앞면이 정사각형에 가까우면(높이 ≤ 가로×1.2) 아이콘 3개 한 줄
      const ROW = CUBE, gH = ROW ? 26 * k9 : gU, ICONS = ROW ? ICONS9.slice(0, 3) : ICONS9;
      const build = (ts) => {
        const fLogo = { id: id(), type: 'logo', x, y: ly, w: lw, fill: 'navy' };
        const lb = ly + lw * LR;
        const fEn = T({ x, base: lb + 10.7 * ts, size: pt(9) * ts, font: 'pt-m', track: -10, fill: 'navy', text: nameEn, w: lw, bind: 'nameEn' });
        const fKo = T({ x, base: lb + 16.7 * ts, size: pt(11) * ts, font: 'pt-k', track: -40, fill: 'navy', text: nameKo, w: lw, bind: 'nameKo', after: fEn.id, gap: 1.25 * ts });
        const fQ = T({ x, base: lb + 22.0 * ts, size: pt(9) * ts, font: 'pt-m', track: 0, fill: 'navy', text: qty, w: lw, bind: 'qty', after: fKo.id, gap: 0.88 * ts });
        const hb = bottomOf([fEn, fKo, fQ], brand) + SM.h;
        const gs = Math.max(0.05, Math.min(s, (F.x1 - F.x0 - 2 * SM.h) / gU, (bot - bm - hb) / gH));
        return { head: [fLogo, fEn, fKo, fQ], gs };
      };
      const tsN = Math.min(s, 1.45), tsF = Math.max(7 / 9, tsN);
      let r = build(tsF);
      if (tsF > tsN && r.gs < Math.min(s, (F.x1 - F.x0 - 2 * SM.h) / gU) - 1e-6) { keep7 = false; r = build(tsN); }
      E.push(...tag(r.head, 'F-head'));
      // 9칸 아이콘: 승인된 비율(크기 .89, 간격 30) — 맨 아랫줄은 안전 영역 아랫선에, 크기는 제품명 아래 남는 공간에 맞춤
      const gs = r.gs, gx = F.x0 + (F.x1 - F.x0 - gU * gs) / 2;
      const rows = ICONS.length / 3;
      E.push(...tag(ICONS.map((k, i) => ({ id: id(), type: 'icon', name: k, x: gx + (i % 3) * p * gs, y: bot - bm - (26 * k9 + (rows - 1 - Math.floor(i / 3)) * p) * gs, s: k9 * gs, map: {} })), 'F-foot'));
    }
    // SIDES: 아이콘 2개(크기 .9, 간격 35.3) — 위쪽 글자/로고 아래 공간에 맞춰 크기를 정함
    // 양 옆면 아이콘은 같은 크기로: 두 면에서 들어갈 수 있는 크기 중 작은 쪽
    const sideK = .9, sideU = 35.3 + 26 * sideK, sideJobs = [];
    const sideFit = (P, t, hb) => Math.max(0.05, Math.min(t, (P.x1 - P.x0 - 2 * SM.h) / (26 * sideK), (bot - SM.v - hb - SM.h) / sideU));
    const sideIcons = (P, t, n1, n2, hb) => sideJobs.push({ P, n1, n2, u: sideFit(P, t, hb) });
    const placeSideIcons = () => {
      const u = Math.min(...sideJobs.map(j => j.u));
      for (const { P, n1, n2 } of sideJobs) {
        const x = P.x0 + (P.x1 - P.x0 - 26 * sideK * u) / 2, lb = SM.v;
        E.push(...tag([{ id: id(), type: 'icon', name: n1, x, y: bot - lb - sideU * u, s: sideK * u, map: { navy: 'white' } },
          { id: id(), type: 'icon', name: n2, x, y: bot - lb - 26 * sideK * u, s: sideK * u, map: { navy: 'white' } }], P.role + '-foot'));
      }
    };
    if (R) {
      const t = effD(a) / 50, tt = keep7 ? Math.max(7 / 9, Math.min(t, 1.45)) : Math.min(t, 1.45), x = R.x0 + SM.h;
      // 제품명 글자 윗선을 안전 영역 윗선(다른 면 로고 윗선)에 맞춤
      const sEn = T({ x, base: top + SM.v + 0.72 * pt(9) * tt, size: pt(9) * tt, font: 'pt-m', track: -10, fill: 'white', text: nameEn, w: Math.min(38 * t, R.x1 - R.x0 - 2 * SM.h), bind: 'nameEn' });
      const sKo = T({ x, base: top + 17.4 * tt, size: pt(9) * tt, font: 'pt-k', track: -40, fill: 'white', text: nameKo, w: Math.min(38 * t, R.x1 - R.x0 - 2 * SM.h), bind: 'nameKo', after: sEn.id, gap: 1.05 * tt });
      E.push(...tag([sEn, sKo], 'R-head'));
      if (BAR_BOTTOM) {
        // 작은 상자: 오른쪽 옆면에 일러스트 4개 2×2 (왼쪽 옆면은 문안)
        const hb = bottomOf([sEn, sKo], brand) + SM.h, zw = R.x1 - R.x0 - 2 * SM.h, zh = bot - SM.v - hb, k = .9, g = 0.35;
        const u = Math.max(0.05, Math.min(t, zw / (26 * k * (2 + g)), zh / (26 * k * (2 + g)))), c = 26 * k * u, gx = R.x0 + (R.x1 - R.x0 - c * (2 + g)) / 2;
        E.push(...tag(['hanger', 'spray', 'plant', 'mug'].map((n, i) => ({ id: id(), type: 'icon', name: n, x: gx + (i % 2) * c * (1 + g), y: bot - SM.v - c - (1 - Math.floor(i / 2)) * c * (1 + g), s: k * u, map: { navy: 'white' } })), 'right-foot'));
      } else sideIcons(R, t, 'spray', 'mug', bottomOf([sEn, sKo], brand));
    }
    if (L && !BAR_BOTTOM) {
      const t = effD(a) / 50;
      const ly = top + SM.v, lw = Math.min(38 * t, L.x1 - L.x0 - 2 * SM.h);
      E.push({ id: id(), type: 'logo', x: L.x0 + SM.h, y: ly, w: lw, fill: 'white', blk: 'L-head' });
      sideIcons(L, t, 'hanger', 'plant', ly + lw * LR);
    }
    if (sideJobs.length) placeSideIcons();
    // 옆면에서 글자를 이어 쓸 수 있는 빈 자리 (위쪽 로고·이름 아래 ~ 아래쪽 아이콘 위)
    const sideRoom = (Ps, x0, y0, fill) => {
      const out = [];
      for (const P of Ps) {
        if (!P) continue;
        const inP = E.filter(q => q.role !== 'bg' && q.role !== 'chip' && (() => { const b = elBox(q, brand); return b.x + b.w / 2 > P.x0 && b.x + b.w / 2 < P.x1 && b.y + b.h / 2 > top && b.y + b.h / 2 < bot; })());
        const boxes = inP.map(q => elBox(q, brand)), mid = (top + bot) / 2;
        const hiEnd = Math.max(top + SM.v, ...boxes.filter(b => b.y + b.h / 2 < mid).map(b => b.y + b.h));
        const loTop = Math.min(bot - SM.v, ...boxes.filter(b => b.y + b.h / 2 >= mid).map(b => b.y));
        const g = 4 * SM.k, y = hiEnd + g, h = loTop - g - y, w = P.x1 - P.x0 - 2 * SM.h;
        if (h > 15 && w > 12) out.push({ dx: P.x0 + SM.h - x0, dy: y - y0, w, h, fill });
      }
      return out;
    };
    // BACK  (reference: logo 46w, KO 14.7pt Black -40, qty 12pt Medium, copy, barcode, 분리배출)
    if (K) {
      const s = effW(a) / 100, ts = keep7 ? Math.max(7 / 12.02, Math.min(s, 1.45)) : Math.min(s, 1.45), m = SM.h, mv = SM.v, x = K.x0 + m, ly = top + SM.v;
      E.push({ id: id(), type: 'logo', x, y: ly, w: 46 * s, fill: 'navy', blk: 'K-head' });
      const lb = ly + 46 * s * LR;
      const bKo = T({ x, base: lb + 11.5 * ts, size: pt(14.69) * ts, font: 'pt-k', track: -40, fill: 'navy', text: nameKo, w: a.W - 2 * m, bind: 'nameKo' });
      const bQ = T({ x, base: lb + 18.3 * ts, size: pt(12.02) * ts, font: 'pt-m', track: 0, fill: 'navy', text: qty, w: a.W - 2 * m, bind: 'qty', after: bKo.id, gap: 0.9 * ts });
      E.push(...tag([bKo, bQ], 'K-head'));
      const fy = lb + 25 * ts;
      const zw = K.x1 - K.x0 - 2 * m, rw = BAR_BOTTOM ? 7 : Math.max(8, Math.min(22, 15 * SM.k));
      if (BAR_BOTTOM) {
        // 정육면체(작은 상자): 바코드는 아랫면에 혼자, 뒷면은 문안 + 분리배출
        const ry = bot - mv - rw;
        // 문안 4.5pt: 뒷면에서 넘치면 왼쪽 옆면(흰 글자)으로 이어짐
        const more = L ? [{ dx: L.x0 + SM.h - x, dy: top + SM.v - fy, w: L.x1 - L.x0 - 2 * SM.h, h: H - 2 * SM.v, fill: 'white' }] : [];
        E.push({ id: id(), blk: 'K-head', type: 'flow', x, y: fy, w: zw, h: Math.max(5, ry - 3 - fy), cols: 1, gutter: 6, wrap: true, auto: false, size: 4.5 * PTMM, maxSize: 4.5 * PTMM, minSize: 4.5 * PTMM, floor: 4.5 * PTMM, lh: 1.32, more, fill: 'navy', text: copy.back || '', bind: 'back' });
        if (copy.recycle !== false) E.push({ id: id(), blk: 'K-foot', type: 'recycle', role: 'recycle', material: copy.material || '종이', sub: copy.materialSub || '', subPt: copy.materialSubPt || 0, notes: (copy.recNotes || []).slice(), x: K.x1 - m - rw, y: ry, w: rw, fill: 'black' });
        if (copy.food) E.push(foodMark(brand, K.x1 - m - rw, ry, rw, E.find(q => q.role === 'recycle')));
      } else {
      const bar = { id: id(), blk: 'K-foot', type: 'barcode', role: 'barcode', code: copy.barcode || '', x, y: 0, scale: 0.9 };
      prims(bar, brand); const bw0 = elBox(bar, brand).w; if (bw0 > zw) bar.scale = Math.max(0.8, 0.9 * zw / bw0);
      // 뒷면이 바코드 최소 폭(80%, 29.8mm)보다 좁은 아주 작은 상자: 바코드를 세로로 세워 넣음
      const ROT = 113 * 0.33 * 0.8 > zw + 0.5;
      let bh, zy;
      if (ROT) {
        bar.scale = 0.8; bar.rot = 90; bar.hk = Math.min(1, Math.max(0.35, (zw / 0.8 - 3.08) / 22.85));
        const uw = 113 * 0.33 * 0.8, uh = (3.08 + 22.85 * bar.hk) * 0.8;   // 돌리기 전 가로·세로
        bh = uw; zy = bot - mv - uw;
        bar.x = x + uh / 2 - uw / 2; bar.y = zy + uw / 2 - uh / 2; prims(bar, brand);
      } else {
      // 작은 상자: 바코드가 뒷면 높이의 1/3을 넘으면 막대 높이를 줄임 (가로 폭은 최소 80% 유지)
      const zh = bot - mv - (top + SM.v), full = 25.93 * bar.scale;
      if (full > zh / 3) bar.hk = Math.max(0.35, (zh / 3 / bar.scale - 3.08) / 22.85);
      bh = (3.08 + 22.85 * (bar.hk || 1)) * bar.scale; zy = bot - mv - bh; bar.y = zy; prims(bar, brand);
      }
      const bw = elBox(bar, brand).w;
      // 분리배출 마크: 바코드 오른쪽에 자리가 없으면 바코드 위 오른쪽으로
      const fw = copy.food && copy.recycle !== false ? foodW(brand, rw) : 0, side = x + bw + 3 + rw + fw <= K.x1 - m, ry = side ? zy + bh - rw : zy - 3 - rw;
      // 문안 상자는 뒷면 아래 끝까지 크게 하나로: 바코드·마크 자리는 글자가 알아서 비켜 감 (wrap)
      const KF = { id: id(), blk: 'K-head', type: 'flow', x, y: fy, w: zw, h: Math.max(5, bot - mv - fy), cols: a.W > 130 ? 2 : 1, gutter: 6, wrap: true, auto: false, size: 6 * PTMM, maxSize: Math.min(3.4, 2.8 * Math.max(1, s * 0.8)), minSize: 6 * PTMM, fill: 'navy', text: copy.back || '', bind: 'back' };
      E.push(KF);
      E.push(bar);
      if (copy.recycle !== false) E.push({ id: id(), blk: 'K-foot', type: 'recycle', role: 'recycle', material: copy.material || '종이', sub: copy.materialSub || '', subPt: copy.materialSubPt || 0, notes: (copy.recNotes || []).slice(), x: K.x1 - m - rw, y: ry, w: rw, fill: 'black' });
      if (copy.food) E.push(foodMark(brand, K.x1 - m - rw, ry, rw, E.find(q => q.role === 'recycle')));
      KF.avoid = flowAvoid(KF, E, brand, SM.k);
      // 바코드 옆까지 채워도 다 안 들어가면: 옆면(로고·제품명과 아이콘 사이)으로 흰 글자로 이어서 씀
      if (copy.back && !flowFits(KF)) { const more = sideRoom([L, R], x, fy, 'white'); if (more.length) KF.more = more; }
      }
    }
    // 택배 상자형(뚜껑 판 없이 앞뒤 날개가 가운데서 만남): 앞쪽 윗날개 가운데에 로고 (닫으면 윗면 앞쪽, 앞에서 바로 읽힘)
    const TF = topFlapZone(a);
    if (TF) {
      const zw = TF.x1 - TF.x0, zh = TF.y1 - TF.y0, w = Math.min(zw * 0.5, zh / LR, (F.x1 - F.x0) * .4), h = w * LR;
      E.push({ id: id(), type: 'logo', blk: 'TF', x: (TF.x0 + TF.x1) / 2 - w / 2, y: (TF.y0 + TF.y1) / 2 - h / 2, w, fill: 'white' });
    }
    if (a.lid) {
      const w = (a.lid.x1 - a.lid.x0) * .4, h = w * LR;
      E.push({ id: id(), type: 'logo', x: (a.lid.x0 + a.lid.x1) / 2 - w / 2, y: (a.lid.y0 + a.lid.y1) / 2 - h / 2, w, fill: 'white', rot: ({ front: 0, back: 180, right: 90, left: 270 })[a.lid.on] || 0 });   // 접었을 때 앞에서 바로 읽히게
    }
    if (a.bottom && BAR_BOTTOM) {
      // 아랫면 바코드: 안전 영역 가운데, 폭에 맞춰 (최대 90%), 높이가 모자라면 막대를 줄임
      const B = a.bottom, bzw = B.x1 - B.x0 - 2 * SM.h, bzh = B.y1 - B.y0 - 2 * SM.v;
      const bar = { id: id(), blk: 'B-bar', type: 'barcode', role: 'barcode', code: copy.barcode || '', x: 0, y: 0, scale: Math.max(0.5, Math.min(0.9, bzw / (113 * 0.33))) };
      if (25.93 * bar.scale > bzh) bar.hk = Math.max(0.35, (bzh / bar.scale - 3.08) / 22.85);
      prims(bar, brand); const bb = elBox(bar, brand);
      bar.x = (B.x0 + B.x1) / 2 - bb.w / 2; bar.y = (B.y0 + B.y1) / 2 - bb.h / 2;
      E.push(bar);
    }   // 아랫면에는 로고를 넣지 않음 (정육면체는 바코드만)
    // Pantone chip, outside the dieline (always)
    E.push(...pantoneChip(a, brand));
    return E;
  }
  // 묶음을 면 한가운데를 축으로 180° 뒤집음 (상자를 돌렸을 때 바로 읽히게)
  function flipFace(list, c, brand) {
    const sx = c.x0 + c.x1, sy = c.y0 + c.y1; stack(list, brand);
    for (const q of list) prims(q, brand);
    for (const q of list) {
      const b = elBox(q, brand), m = r => ({ ...r, dx: q.w - r.dx - r.w, dy: q.h - r.dy - r.h });
      q.x += sx - 2 * b.x - b.w; q.y += sy - 2 * b.y - b.h; q.rot = ((q.rot || 0) + 180) % 360; q.flip = true;
      if (q.avoid) q.avoid = q.avoid.map(m); if (q.more) q.more = q.more.map(m);
    }
  }
  /* ---------------- 가로 배치 (아케이바이): 칼선을 눕힌 채 긴 방향으로 글자가 읽히게 ---------------- */
  function buildLay(a, copy, brand) {
    const LR = brand.logo.h / brand.logo.w, SM = safe(a), E = [], pt = v => v * PTMM, U = upright(a);
    const col = r => a.cols.find(c => c.role === r), F = col('front'), K = col('back');
    const zoneOf = c => ({ x0: c.x0 + SM.h, x1: c.x1 - SM.h, y0: c.y0 + SM.v, y1: c.y1 - SM.v, w: c.x1 - c.x0 - 2 * SM.h, h: c.y1 - c.y0 - 2 * SM.v });
    const nameKo = stripBrand(copy.nameKo) || '제품명', nameEn = stripBrand(copy.nameEn) || 'Product name', qty = copy.qty || '';
    for (const q of buildTemplate(U, {}, brand)) if (q.role === 'bg') E.push({ ...q, x: q.y, y: a.P - q.x - q.w, w: q.h, h: q.w });
    // 글자 묶음(위에서 아래로): 폭 maxW·높이 maxH 안에 들어가는 가장 큰 배율, 세로 가운데
    const block = (defs, x, z, maxW, maxH, cap) => {
      const make = ts => { let prev = null; const list = defs.filter(d => d.text || d.bind === 'qty').map(d => { const t = T({ x, base: 0, size: pt(d.pt) * ts, font: d.font, track: d.track, fill: d.fill, text: d.text, bind: d.bind, ...(prev ? { after: prev.id, gap: 1.1 * ts } : {}) }); prev = t; return t; }); list[0].y = 0; stack(list, brand); list.forEach(t => prims(t, brand)); return list; };
      const size = l => { const v = l.filter(t => t.text); return { w: Math.max(...v.map(t => t._w)), h: Math.max(...v.map(t => t.y + t._h)) }; };
      const s1 = size(make(1)), ts = Math.max(0.05, Math.min(cap, maxW / s1.w, maxH / s1.h)), L = make(ts), s = size(L);
      const y = z.y0 + (z.h - s.h) / 2; L[0].y = y; stack(L, brand);
      return { L, w: s.w, h: s.h };
    };
    // 아이콘 한 줄: 오른쪽 끝에 맞춤
    const iconRow = (names, z, hgt, gap, map, blk) => {
      const s = hgt / 26, w = names.length * hgt + (names.length - 1) * gap, x = z.x1 - w, y = z.y0 + (z.h - hgt) / 2;
      E.push(...tag(names.map((n, i) => ({ id: id(), type: 'icon', name: n, x: x + i * (hgt + gap), y, s, map })), blk)); return x;
    };
    // 길쭉하지 않은 면은 세로 배치의 앞·뒷면 구성을 그 면에 그대로 씀
    const face = c => {
      const cc = { ...c, above: 0, below: 0 }, v = { ...a, lay: false, W: c.x1 - c.x0, H: c.y1 - c.y0, top: c.y0, bot: c.y1, cols: [cc], lid: null, bottom: null, bbox: { x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1 }, safeOv: { h: SM.h, v: SM.v } };
      E.push(...buildTemplate(v, copy, brand).filter(q => q.role !== 'bg' && q.role !== 'chip'));
    };
    const long = c => { const z = zoneOf(c); return z.w / z.h >= 4; };
    if (F && !long(F)) face(F);
    else if (F) {
      // 앞면: 로고 → 제품명 → 아이콘 한 줄
      const z = zoneOf(F), lw = Math.min(z.w * 0.22, z.h * 0.5 / LR), lh = lw * LR, g = z.h * 0.55;
      E.push({ id: id(), type: 'logo', x: z.x0, y: z.y0 + (z.h - lh) / 2, w: lw, fill: 'navy', blk: 'F-logo' });
      const ih = z.h * 0.62, ig = ih * 0.26, tx = z.x0 + lw + g;
      const b = block([{ text: nameEn, pt: 9, font: 'pt-m', track: -10, fill: 'navy', bind: 'nameEn' }, { text: nameKo, pt: 14, font: 'pt-k', track: -40, fill: 'navy', bind: 'nameKo' }, { text: qty, pt: 9, font: 'pt-m', track: 0, fill: 'navy', bind: 'qty' }], tx, z, z.w * 0.42, z.h * 0.94, 2.4);
      E.push(...tag(b.L, 'F-head'));
      const room = z.x1 - (tx + b.w + g), n = Math.min(9, Math.floor((room + ig) / (ih + ig)));
      if (n > 0) iconRow(ICONS9.slice(0, n), z, ih, ig, {}, 'F-foot');
    }
    // 옆면(위·아래 띠): 하나는 제품명, 하나는 로고. 오른쪽 끝에 아이콘 두 개
    const side = (c, withName, icons) => {
      if (!c) return;
      const z = zoneOf(c); if (z.h < 1 || z.w < 10) return;
      if (withName) {
        // 한 줄에 국문 + 영문
        let ks = Math.min(pt(16), z.h / 1.3); const gap = () => ks * 0.8, wid = () => runWidth('pt-k', nameKo, ks, -40) + gap() + runWidth('pt-m', nameEn, ks * 0.8, -10);
        ks *= Math.min(1, z.w * 0.6 / wid());
        const y = z.y0 + (z.h - ks * 1.3) / 2, base = y + ks * 0.88;
        E.push(...tag([T({ x: z.x0, base, size: ks, font: 'pt-k', track: -40, fill: 'white', text: nameKo, bind: 'nameKo' }), T({ x: z.x0 + runWidth('pt-k', nameKo, ks, -40) + gap(), base, size: ks * 0.8, font: 'pt-m', track: -10, fill: 'white', text: nameEn, bind: 'nameEn' })], c.role + '-head'));
      } else { const lh = Math.min(z.h * 0.8, z.w * 0.3 * LR), lw = lh / LR; E.push({ id: id(), type: 'logo', x: z.x0, y: z.y0 + (z.h - lh) / 2, w: lw, fill: 'white', blk: c.role + '-head' }); }
      const ih = Math.min(z.h * 0.96, z.w * 0.1); iconRow(icons, z, ih, ih * 0.4, { navy: 'white' }, c.role + '-foot');
    };
    side(col('right'), true, ['spray', 'mug']); side(col('left'), false, ['hanger', 'plant']);
    const k0 = E.length;
    if (K && !long(K)) face(K);
    else if (K) {
      // 뒷면: 로고·제품명 → 문안(여러 단) → 분리배출 → 바코드
      const z = zoneOf(K), g = Math.max(5, z.h * 0.35);
      const lw = Math.min(z.w * 0.12, z.h * 0.26 / LR), lh = lw * LR;
      const logo = { id: id(), type: 'logo', x: z.x0, y: z.y0, w: lw, fill: 'navy' };
      const zt = { ...z, y0: z.y0 + lh + z.h * 0.13, h: z.h * 0.87 - lh };
      const b = block([{ text: nameKo, pt: 14.69, font: 'pt-k', track: -40, fill: 'navy', bind: 'nameKo' }, { text: qty, pt: 12, font: 'pt-m', track: 0, fill: 'navy', bind: 'qty' }], z.x0, zt, Math.max(lw, z.w * 0.13), zt.h, 1.45);
      b.L[0].y = zt.y0; stack(b.L, brand); E.push(...tag([logo, ...b.L], 'K-head'));
      const bar = { id: id(), blk: 'K-foot', type: 'barcode', role: 'barcode', code: copy.barcode || '', x: 0, y: 0, scale: Math.max(0.8, Math.min(0.9, z.h / 25.93)) };
      if (25.93 * bar.scale > z.h) bar.hk = Math.max(0.35, (z.h / bar.scale - 3.08) / 22.85);
      prims(bar, brand); const bb = elBox(bar, brand); bar.x = z.x1 - bb.w; bar.y = z.y1 - bb.h; E.push(bar);
      let right = bar.x - 3; const rw = Math.max(8, Math.min(15, z.h * 0.5));
      if (copy.recycle !== false) { const rec = { id: id(), blk: 'K-foot', type: 'recycle', role: 'recycle', material: copy.material || '종이', sub: copy.materialSub || '', subPt: copy.materialSubPt || 0, notes: (copy.recNotes || []).slice(), x: right - rw, y: z.y1 - rw, w: rw, fill: 'black' }; E.push(rec); right -= rw; if (copy.food) { const fm = foodMark(brand, rec.x, rec.y, rw, rec); E.push(fm); right = Math.min(right, elBox(fm, brand).x); } right -= 3; }
      else if (copy.food) { const fm = foodMark(brand, right - rw, z.y1 - rw, rw, null); E.push(fm); right = elBox(fm, brand).x - 3; }
      const x = z.x0 + Math.max(lw, b.w) + g, w = Math.max(20, right - x), gutter = 5;
      const KF = { id: id(), blk: 'K-body', type: 'flow', x, y: z.y0, w, h: z.h, cols: Math.max(1, Math.round((w + gutter) / 65)), gutter, balance: false, wrap: true, auto: false, size: pt(6), maxSize: pt(6), minSize: pt(5), floor: pt(5), fill: 'navy', text: copy.back || '', bind: 'back' };
      // 6pt로 넘치면 5pt까지만 줄여 봄 (그래도 넘치면 검수에서 알려 줌)
      for (const s of [6, 5.5, 5]) { KF.size = pt(s); KF.maxSize = KF.minSize = KF.size; if (!KF.text || flowFits(KF)) break; }
      E.push(KF);
    }
    // 뒷면은 상자를 옆으로 돌렸을 때 바로 읽히게 180° 뒤집음
    if (K) flipFace(E.slice(k0), K, brand);
    // 왼쪽 끝 판: 로고 (세로 배치에서 뚜껑 로고와 같은 자리·방향)
    if (a.lid) { const L = a.lid, w = Math.min((L.y1 - L.y0) * 0.6, (L.x1 - L.x0) * 0.5 / LR); E.push({ id: id(), type: 'logo', x: (L.x0 + L.x1) / 2 - w / 2, y: (L.y0 + L.y1) / 2 - w * LR / 2, w, fill: 'white', rot: L.on === 'back' ? 90 : 270 }); }
    E.push(...pantoneChip(a, brand));
    return E;
  }
  /* ---------------- template: 심플리프 (261218_심플리프_슬라이딩_계란보관함_단상자, 193×70×300mm 기준) ---------------- */
  // 소비자 상담 문구는 뒷면 문안에서 빼서 옆면(바코드 위)에 세로로
  const CS_DEFAULT = ['본 제품에 이상이 있을 경우 공정거래위원회에서 고시한', '‘소비자분쟁해결기준’에 의해 보상해 드립니다.', '[ 소비자상담실 ] 02-2039-5655'];
  const CS_RE = /공정거래위원회|소비자\s*분쟁\s*해결\s*기준|소비자\s*상담/;
  function splitCS(back) {
    const keep = [], cs = [];
    for (const l of String(back || '').split('\n')) (CS_RE.test(l) ? cs : keep).push(l);
    return { back: keep.join('\n').replace(/\n{3,}/g, '\n\n').trim(), cs };
  }
  function buildSimpleef(a, copy, brand) {
    const E = [], B = 3, PT2 = PTMM;
    const col = r => a.cols.find(c => c.role === r);
    const F = col('front'), K = col('back');
    const top = a.top, bot = a.bot, H = a.H;
    const fw = F ? F.x1 - F.x0 : a.W, s = Math.max(0.12, Math.min(fw / 193, H / 298, 2));
    const sides = a.cols.filter(c => c.role === 'left' || c.role === 'right');
    // 바코드 옆면: 뒷면과 앞면 사이(없으면 뒷면 옆) / 글자 옆면: 나머지
    const between = c => K && F && c.x0 >= Math.min(K.x1, F.x1) - 1 && c.x1 <= Math.max(K.x0, F.x0) + 1;
    const SA = sides.find(between) || sides.find(c => K && (Math.abs(c.x0 - K.x1) < 1 || Math.abs(c.x1 - K.x0) < 1)) || sides[0];
    const SB = sides.find(c => c !== SA);
    const colorOf = { front: 'green', back: 'green', left: 'orange', right: 'orange' };
    // 바탕: 면 색이 날개까지 이어지고 칼선 밖 3mm 여유
    const xs0 = Math.min(...a.cols.map(c => c.x0)), xs1 = Math.max(...a.cols.map(c => c.x1));
    for (const c of a.cols) {
      const f = colorOf[c.role]; if (!f) continue;
      const x0 = c.x0 - (c.x0 <= xs0 + 0.1 ? B : 0), x1 = c.x1 + (c.x1 >= xs1 - 0.1 ? B : 0);
      const up = (c.above > 0.5 ? c.above : 0) + B, dn = (c.below > 0.5 ? c.below : 0) + B;
      E.push({ id: id(), type: 'rect', role: 'bg', panel: c.role, x: x0, y: top - up, w: x1 - x0, h: H + up + dn, fill: f, lock: true });
    }
    if (a.bbox.x0 < xs0 - 1) E.push({ id: id(), type: 'rect', role: 'bg', panel: 'glue', x: a.bbox.x0 - B, y: top - B, w: xs0 - a.bbox.x0 + B + 0.01, h: H + 2 * B, fill: 'green', lock: true });
    if (a.bbox.x1 > xs1 + 1) E.push({ id: id(), type: 'rect', role: 'bg', panel: 'glue', x: xs1 - 0.01, y: top - B, w: a.bbox.x1 - xs1 + B, h: H + 2 * B, fill: 'green', lock: true });
    const nameKo = copy.nameKo || '제품명', nameEn = (copy.nameEn || 'PRODUCT NAME').replace(/^simpleef\s+/i, '').toUpperCase();   // 영문 제목엔 브랜드명을 빼고(로고가 있으니), 국문은 그대로
    const pt = v => v * PT2 * s, A = n => brand.art[n];
    const art = (name, x, y, w, o) => ({ id: id(), type: 'art', name, x, y, w, ...(o || {}) });
    // 제목 묶음 (앞·뒤 공통): 영문 30pt Bold, 국문 21.8pt Bold
    // 국문은 영문 바로 아래에 붙어 따라감(after): 영문이 두 줄이 돼도 겹치지 않음
    const titles = (x0, y0, w, k) => {
      const en = T({ x: x0, base: y0, size: pt(30.02), font: 'pt-b', track: -38, lh: 1.0, fill: 'black', text: nameEn, w, bind: 'nameEn', caps: true, blk: k });
      const ko = T({ x: x0, base: y0 + 10.27 * s, size: pt(21.79), font: 'pt-s', track: -34, lh: 1.15, fill: 'black', text: nameKo, w, bind: 'nameKo', blk: k });
      ko.after = en.id; ko.gap = ko.y - en.y - en.size * 1.0;
      return [en, ko];
    };
    // FRONT
    if (F) {
      // 가로로 넓은 면이면 원본처럼 좌우 여백을 같게(가운데) — 원본 193mm 면에서 좌우 18.7mm
      const mx = Math.max(18.73 * s, (fw - 155.36 * s) / 2), x = F.x0 + mx + 0.07 * s, w = 154.76 * s;
      E.push(art('logo', F.x0 + mx, top + 19.83 * s, 155.36 * s, { fill: 'black', blk: 'F-head' }),
        { id: id(), type: 'rect', x, y: top + 53.86 * s, w, h: 3.46 * s, fill: 'black', blk: 'F-head' },
        ...titles(x, top + 71.4 * s, w, 'F-head'),
        { id: id(), type: 'rect', x, y: top + 89.82 * s, w, h: 0.71 * s, fill: 'black', blk: 'F-head' },
        art('stamp', F.x0 + mx + 98.65 * s, top + 63.49 * s, 64.88 * s, { blk: 'F-head' }),
        T({ x, base: bot - 18.5 * s, size: pt(20.19), font: 'pt-r', track: -24, fill: 'black', text: copy.tagline || 'A little comfort, woven into every day.', w, bind: 'tagline', blk: 'F-foot' }));
    }
    // BACK
    const { back, cs } = splitCS(copy.back);
    if (K) {
      const kw = K.x1 - K.x0, x = K.x0 + Math.max(19.09 * s, (kw - 154.76 * s) / 2), w = 154.76 * s;
      E.push({ id: id(), type: 'rect', x, y: top + 20.39 * s, w, h: 3.46 * s, fill: 'black', blk: 'K-head' },
        ...titles(x, top + 37.92 * s, w, 'K-head'),
        { id: id(), type: 'rect', x, y: top + 56.3 * s, w, h: 0.71 * s, fill: 'black', blk: 'K-head' });
      const size = 15.3 * PT2 * s, fy = top + 67.8 * s - size * 0.88;
      E.push({ id: id(), blk: 'K-body', type: 'flow', x, y: fy, w, h: bot - 18.5 * s - fy, cols: 1, auto: true, size, maxSize: size, minSize: 5 * PT2, floor: 5 * PT2, lh: 1.3725, track: -32, squeeze: -70,
        fonts: { body: 'pt-s', head: 'pt-b', key: 'pt-s' }, headScale: 1, rules: { t: 0.71 * s }, endRules: { t: 0.71 * s, gap: 2.36 * s, T: 3.42 * s }, fill: 'black', text: back, bind: 'back' });
    }
    const KF = E.find(q => q.type === 'flow');
    // 옆면 A: 아래에 바코드(세로), 그 위에 소비자 상담 문구(세로), 그 위에 분리배출·식품용 마크
    // 좁은·작은 상자: 안전 영역 안에 맞춰 바코드 막대 높이 → 상담 문구 크기 순으로 줄이고, 그래도 자리가 없으면 마크는 뒷면 아래로
    if (SA) {
      const sf = safe(a, brand), sd = Math.max(0.12, Math.min((SA.x1 - SA.x0) / 70, H / 298, 2)), cx = SA.x0 + 25.1 * sd;
      const ax0 = SA.x0 + sf.h, ax1 = SA.x1 - sf.h, ay0 = top + sf.v, ay1 = Math.min(bot - sf.v, bot - 18.5 * s);
      const bar = { id: id(), blk: 'A-foot', type: 'barcode', role: 'barcode', code: copy.barcode || '', x: 0, y: 0, scale: Math.max(0.8, Math.min(2, 1.15 * sd)), rot: 90 };
      const availW = ax1 - ax0;
      if (25.93 * bar.scale > availW) bar.hk = Math.max(0.35, (availW / bar.scale - 3.08) / 22.85);
      const bw = 113 * 0.33 * bar.scale, bh = (3.08 + 22.85 * (bar.hk || 1)) * bar.scale;   // 돌리기 전 크기
      // 돌린 뒤 보이는 상자: 가로 bh, 세로 bw. 아래 끝 = 앞면 하단 문구 기준선 높이 (안전 영역 안)
      const vx = Math.max(ax0, Math.min(cx - bh / 2, ax1 - bh)), vy = ay1 - bw;
      bar.x = vx + bh / 2 - bw / 2; bar.y = vy + bw / 2 - bh / 2;
      E.push(bar);
      const csLines = cs.length ? cs : CS_DEFAULT;
      const rw = Math.max(7, Math.min(20, 13 * sd)), markH = (copy.recycle !== false || copy.food) ? rw * 1.25 + 6 * sd + (copy.recycle !== false ? noteFit({ w: rw, subPt: copy.materialSubPt || 0, notes: copy.recNotes }).h : 0) : 0;
      const t = { id: id(), blk: 'A-foot', type: 'text', role: 'cs', x: 0, y: 0, size: 9.8 * PT2 * sd, lh: 1.33, font: 'pt-m', track: 0, fill: 'black', text: csLines.join('\n'), rot: 90 };
      prims(t, brand);
      const gap = 5 * sd, minTs = 4.5 * PT2;
      let room = vy - gap - ay0 - markH, marksHere = true;
      if (t._w > room) { t.size = Math.max(minTs, t.size * room / t._w); prims(t, brand); }
      if (t._w > room && markH) { marksHere = false; room = vy - gap - ay0; if (t._w > room) { t.size = Math.max(minTs, t.size * room / t._w); prims(t, brand); } }
      // 가장 작게 해도 옆면 높이에 안 들어가면: 상담 문구는 뒷면 문안 끝에 붙임
      const csFits = t._w <= vy - gap - ay0 + 0.5;
      const tw = csFits ? t._w : 0, th = t._h, tvx = vx, tvy = vy - (csFits ? gap + tw : 0);   // 돌린 뒤 왼쪽 위
      if (csFits) { t.x = tvx + th / 2 - tw / 2; t.y = tvy + tw / 2 - th / 2; E.push(t); }
      else if (KF) { KF.text = (KF.text ? KF.text + '\n' : '') + csLines.join('\n'); KF.csIn = true; }
      // 마크 자리: 옆면 상담 문구 위, 또는(자리가 없으면) 뒷면 오른쪽 아래
      let mx = vx, mBottom = tvy - 6 * sd, onBack = false;
      if (!marksHere && K && KF) {
        onBack = true; const kx1 = KF.x + KF.w; mBottom = bot - 18.5 * s;
        const fw0 = copy.food ? rw * 1.2 * brand.food.w / brand.food.h + rw * 0.18 : 0;
        mx = kx1 - rw - fw0;
      }
      if (copy.recycle !== false) {
        const rec = { id: id(), blk: onBack ? 'K-foot' : 'A-mark', type: 'recycle', role: 'recycle', material: copy.material || '종이', sub: copy.materialSub || '', subPt: copy.materialSubPt || 0, notes: (copy.recNotes || []).slice(), x: mx, y: 0, w: rw, fill: 'black' };
        const rb = recBox(rec, brand); rec.y += mBottom - (rb.y + rb.h); E.push(rec);
      }
      if (copy.food) {
        const rec = E.find(q => q.role === 'recycle'), rb = rec ? recBox(rec, brand) : null, rs = rec ? recBox(rec, brand, true) : null;
        const h = rs ? rs.h : rw * 1.2, w = h * brand.food.w / brand.food.h;
        E.push({ id: id(), blk: onBack ? 'K-foot' : 'A-mark', type: 'food', role: 'food', x: rb ? rb.x + rb.w + rw * 0.18 : mx, y: rs ? rs.y : mBottom - h, w, h, fill: 'black' });
      }
      // 마크가 뒷면으로 오면 뒷면 문안 칸을 그 위까지로
      if (onBack && KF) { const tops = E.filter(q => q.blk === 'K-foot' && (q.role === 'recycle' || q.role === 'food')).map(q => elBox(q, brand).y); if (tops.length) KF.h = Math.max(5, Math.min(...tops) - 3 * s - KF.y); }
    }
    // 최소 크기(5pt)로도 뒷면에 다 안 들어가면: 바코드 옆면 위쪽 빈 자리로 이어서 씀
    if (KF && SA && back) {
      const t = { ...KF, size: KF.minSize, auto: false };
      if (!flowFits(t)) {
        const sd = Math.max(0.12, Math.min((SA.x1 - SA.x0) / 70, H / 298, 2)), lowest = E.filter(q => q.blk === 'A-mark' || q.blk === 'A-foot').map(q => elBox(q, brand).y);
        const y = top + 8 * s, yEnd = (lowest.length ? Math.min(...lowest) : bot - 18.5 * s) - 6 * sd, w = SA.x1 - SA.x0 - 2 * 7 * sd;
        if (yEnd - y > 15 && w > 12) KF.more = [{ dx: SA.x0 + 7 * sd - KF.x, dy: y - KF.y, w, h: yEnd - y, fill: 'black' }];
      }
    }
    // 옆면 B: 큰 SIMPLEEF 세로 글자 (위아래 8.5mm 여백, 가운데)
    if (SB) {
      const W0 = A('word'), mh = H - 2 * 8.5 * s, cw = SB.x1 - SB.x0 - 2 * 8 * s;
      let w = W0.w * mh / W0.h; if (w > cw) w = cw;
      const h = w * W0.h / W0.w;
      E.push(art('word', (SB.x0 + SB.x1) / 2 - w / 2, top + (H - h) / 2, w, { fill: 'black', blk: 'B' }));
    }
    // 뚜껑: 작은 로고 가운데 (뚜껑 폭의 38%)
    if (a.lid) {
      const L0 = A('logoSmall'), w = Math.min((a.lid.x1 - a.lid.x0) * 0.38, (a.lid.y1 - a.lid.y0) * 0.6 * L0.w / L0.h), h = w * L0.h / L0.w;
      E.push(art('logoSmall', (a.lid.x0 + a.lid.x1) / 2 - w / 2, (a.lid.y0 + a.lid.y1) / 2 - h / 2, w, { fill: 'black', rot: ({ front: 0, back: 180, right: 90, left: 270 })[a.lid.on] || 0 }));
    } else {
      const TF = topFlapZone(a);
      if (TF) { const L0 = A('logoSmall'), w = Math.min((TF.x1 - TF.x0) * 0.5, (TF.y1 - TF.y0) * L0.w / L0.h), h = w * L0.h / L0.w; E.push(art('logoSmall', (TF.x0 + TF.x1) / 2 - w / 2, (TF.y0 + TF.y1) / 2 - h / 2, w, { fill: 'black', blk: 'TF' })); }
    }
    E.push(...pantoneChip(a, brand));
    return E;
  }
  // 팬톤(별색) 표기: 칼선 밖 오른쪽 위. 브랜드마다 brand.chips 순서대로 가로로 (아케이바이: 2736C 하나)
  /* ---------------- template: 심플리프 긴 상자 (가로형_예시_단상자 200×60×40mm 기준, 칼선은 누운 채로) ---------------- */
  // 앞면·윗면(큰 SIMPLEEF)은 바로, 뒷면은 180° 뒤집어서. 아랫면(바코드)은 뒷면 쪽에 붙어 있으면 뒷면처럼 뒤집음
  function buildSimpleefLay(a, copy, brand) {
    // 팬톤 칩: 오른쪽 여백이 좁아 그림을 덮게 되면, 위쪽 여백에 작은 칩을 한 줄로
    const chipRow = (a, brand, B) => {
      const std = pantoneChip(a, brand), bx = { x0: a.bbox.x0 - B, y0: a.bbox.y0 - B, x1: a.bbox.x1 + B, y1: a.bbox.y1 + B };
      if (!std.some(q => { prims(q, brand); const b = elBox(q, brand); return b.x < bx.x1 && b.x + b.w > bx.x0 && b.y < bx.y1 && b.y + b.h > bx.y0; })) return std;
      const sz = Math.max(3, Math.min(8, bx.y0 - 4)), y = Math.max(0.5, bx.y0 - 1.5 - sz), out = []; let x = bx.x0 + 12;
      for (const k of brand.chips) {
        const c = brand.colors[k] || {}, lab = c.label || k.toUpperCase(), short = c.spot ? lab.replace(/^PANTONE\s*/, '').replace(/\s+/g, '') : lab, sub = c.spot ? lab : 'K 100%', p = sz * 0.36, q = sz * 0.28;
        out.push({ id: id(), type: 'rect', role: 'chip', layer: 'info', x, y, w: sz, h: sz, fill: k },
          T({ role: 'chip', layer: 'info', x: x + sz * 1.25, base: y + sz * 0.42, size: p, font: 'pt-b', track: 0, lh: 1, fill: k, text: short }),
          T({ role: 'chip', layer: 'info', x: x + sz * 1.25, base: y + sz * 0.9, size: q, font: 'pt-m', track: 0, lh: 1, fill: 'black', text: sub }));
        x += sz * 1.25 + Math.max(runWidth('pt-b', short, p, 0), runWidth('pt-m', sub, q, 0)) + sz;
      }
      return out;
    };
    const E = [], B = 3, pt = v => v * PTMM, A = n => brand.art[n];
    const col = r => a.cols.find(c => c.role === r), F = col('front'), K = col('back'), sides = a.cols.filter(c => c.role === 'left' || c.role === 'right');
    const near = (p, q) => Math.abs(p - q) < 1.5;
    // 앞면 바로 위 = 윗면(글자), 바로 아래 = 아랫면(바코드). 한쪽만 붙어 있으면 나머지가 다른 쪽
    const up = F && sides.find(c => near(c.y1, F.y0)), dn = F && sides.find(c => near(c.y0, F.y1));
    const SB = up || sides.find(c => c !== dn), SA = dn || sides.find(c => c !== SB);
    // 바탕: 면 색 띠가 양 끝 날개까지 쭉 이어짐
    const bx = a.bbox.x0 - B, bw = a.bbox.x1 - a.bbox.x0 + 2 * B, ys0 = Math.min(...a.cols.map(c => c.y0)), ys1 = Math.max(...a.cols.map(c => c.y1));
    const band = (panel, y0, y1, fill) => E.push({ id: id(), type: 'rect', role: 'bg', panel, x: bx, y: y0, w: bw, h: y1 - y0, fill, lock: true });
    const g0 = a.bbox.y0 < ys0 - 1, g1 = a.bbox.y1 > ys1 + 1;   // 풀칠 날개
    // 위 띠가 아래 띠 밑으로 조금 들어가게 겹쳐서, 띠 사이에 흰 실선이 안 생기게 함
    if (g0) band('glue', a.bbox.y0 - B, ys0 + 0.5, 'green'); if (g1) band('glue', ys1 - 0.5, a.bbox.y1 + B, 'green');
    for (const c of a.cols.slice().sort((p, q) => p.y0 - q.y0)) {
      const f = ({ front: 'green', back: 'green', left: 'orange', right: 'orange' })[c.role]; if (!f) continue;
      const last = c.y1 >= ys1 - 0.1;
      band(c.role, c.y0 - (c.y0 <= ys0 + 0.1 && !g0 ? B : 0), c.y1 + (!last ? 0.5 : g1 ? 0 : B), f);
    }
    const nameKo = copy.nameKo || '제품명', nameEn = (copy.nameEn || 'PRODUCT NAME').replace(/^simpleef\s+/i, '').toUpperCase();
    const art = (name, x, y, w, o) => ({ id: id(), type: 'art', name, x, y, w, ...(o || {}) }), bar = (x, y, w, h, blk) => ({ id: id(), type: 'rect', x, y, w, h, fill: 'black', blk });
    // 면 배율: 원본 면(200×60, 옆면 200×40) 대비. 남는 높이는 위아래로 똑같이
    const fr = (c, h0) => { const W = c.x1 - c.x0, H = c.y1 - c.y0, s = Math.max(0.12, Math.min(H / h0, W / 200)); return { W, s, m: 6.35 * s, y: v => c.y0 + (H - h0 * s) / 2 + v * s }; };
    const fitS = (font, t, size, track, w) => size * Math.min(1, w / (runWidth(font, t, size, track) || 1));   // 이름이 길면 줄여서 한 줄로
    // 앞면: 로고 → 굵은 선 → 영문·국문 이름 → 얇은 선, 오른쪽에 도장
    if (F) {
      const { W, s, m, y } = fr(F, 60), x = F.x0 + m, L = W - 2 * m, sw = 39 * s, sx = F.x1 - m - sw, tw = sx - x - 4 * s;
      const en = T({ x, base: y(41.34), size: fitS('pt-b', nameEn, pt(20.2) * s, -38, tw), font: 'pt-b', track: -38, lh: 1.0, fill: 'black', text: nameEn, bind: 'nameEn', caps: true, blk: 'F' });
      const ko = T({ x, base: y(47.89), size: fitS('pt-s', nameKo, pt(14.66) * s, -34, tw), font: 'pt-s', track: -34, lh: 1.15, fill: 'black', text: nameKo, bind: 'nameKo', blk: 'F' });
      ko.after = en.id; ko.gap = ko.y - en.y - en.size;
      E.push(art('logo', x, y(7.3), 104.5 * s, { fill: 'black', blk: 'F' }), bar(x, y(30.2), L - 8.1 * s, 2.4 * s, 'F'), en, ko, bar(x, y(52.7), L - 27.8 * s, 0.4 * s, 'F'), art('stamp', sx, y(23.9), sw, { blk: 'F' }));
    }
    // 윗면: 큰 SIMPLEEF 가로 글자
    if (SB) {
      const { s } = fr(SB, 40), W0 = A('word'), w = 29.1 * s, h = w * W0.h / W0.w;   // 그림은 세로 글자라 90° 돌려 씀
      E.push(art('word', (SB.x0 + SB.x1) / 2 - w / 2, (SB.y0 + SB.y1) / 2 - h / 2, w, { fill: 'black', rot: 90, blk: 'B' }));
    }
    const { back, cs } = splitCS(copy.back), k0 = E.length;
    let KF = null;
    // 뒷면: 굵은 선 → 영문(왼쪽)·국문(오른쪽) → 얇은 선 → 문안 두 단 → 얇은 선·굵은 선
    if (K) {
      const { W, s, m, y } = fr(K, 60), x = K.x0 + m, L = W - 2 * m, size = pt(7.84) * s, min = Math.min(size, pt(5));
      const ens = fitS('pt-b', nameEn, pt(13.68) * s, -38, L * 0.56), kos = fitS('pt-s', nameKo, pt(9.93) * s, -34, L * 0.4);
      const fy = y(22.3) - size * 0.88;
      KF = { id: id(), blk: 'K', type: 'flow', x, y: fy, w: L, h: y(49.7) - fy, cols: 2, gutter: 5.4 * s, auto: true, size, maxSize: size, minSize: min, floor: min, lh: 1.276, track: -32, squeeze: -70,
        fonts: { body: 'pt-s', head: 'pt-b', key: 'pt-s' }, headScale: 1, fill: 'black', text: back, bind: 'back' };
      E.push(bar(x, y(6.4), L, 1.6 * s, 'K'),
        T({ x, base: y(13.94), size: ens, font: 'pt-b', track: -38, lh: 1.0, fill: 'black', text: nameEn, bind: 'nameEn', caps: true, blk: 'K' }),
        T({ x: x + L * 0.58, w: L * 0.42, align: 'right', base: y(13.5), size: kos, font: 'pt-s', track: -34, lh: 1.15, fill: 'black', text: nameKo, bind: 'nameKo', blk: 'K' }),
        bar(x, y(16.7), L, 0.3 * s, 'K'), KF, bar(x, y(50.7), L, 0.3 * s, 'K'), bar(x, y(51.8), L, 1.6 * s, 'K'));
    }
    const kEnd = E.length;
    // 아랫면: 왼쪽 아래 상담 문구, 오른쪽 아래 바코드, 그 왼쪽에 분리배출·식품용 마크
    let free = null;
    if (SA) {
      const { s, m, y } = fr(SA, 40), base = y(33.4), H = base - y(6);
      const bc = { id: id(), blk: 'A', type: 'barcode', role: 'barcode', code: copy.barcode || '', x: 0, y: 0, scale: Math.max(0.8, Math.min(2, 1.34 * s)) };
      bc.hk = Math.max(0.35, Math.min(1, (H / bc.scale - 3.08) / 22.85));
      const bb = elBox(bc, brand); bc.x = SA.x1 - m - bb.w; bc.y = Math.max(SA.y0 + 1, base - bb.h); E.push(bc);
      let right = bc.x - 4 * s; const rw = Math.max(7, Math.min(18, 13 * s));
      if (copy.recycle !== false) { const r = { id: id(), blk: 'A', type: 'recycle', role: 'recycle', material: copy.material || '종이', sub: copy.materialSub || '', subPt: copy.materialSubPt || 0, notes: (copy.recNotes || []).slice(), x: 0, y: 0, w: rw, fill: 'black' }, rb = recBox(r, brand); r.x += right - rb.x - rb.w; r.y += base - rb.y - rb.h; E.push(r); right -= rb.w + 2 * s; }
      if (copy.food) { const r = E.find(q => q.role === 'recycle'), rs = r ? recBox(r, brand, true) : null, h = rs ? rs.h : rw * 1.2, w = h * brand.food.w / brand.food.h; E.push({ id: id(), blk: 'A', type: 'food', role: 'food', x: right - w, y: rs ? rs.y : base - h, w, h, fill: 'black' }); right -= w + 2 * s; }
      const lines = cs.length ? cs : CS_DEFAULT, t = T({ x: SA.x0 + m, base: 0, size: pt(6.86) * s, lh: 1.603, font: 'pt-m', track: 0, fill: 'black', text: lines.join('\n'), role: 'cs', blk: 'A' });
      prims(t, brand); const room = right - 3 * s - t.x; t.size = Math.max(Math.min(t.size, pt(4.5)), t.size * Math.min(1, room / t._w)); prims(t, brand);
      t.y = base - t._h + t.size * (t.lh - 0.88 - 0.12); E.push(t);
      free = { x: t.x + t._w + 6 * s, y: y(6), w: right - 6 * s - t.x - t._w, h: H };
    }
    // 아랫면이 앞면 아래에 붙어 있으면 바로, 뒷면 쪽이면 뒷면처럼 뒤집음
    const turnA = SA && SA !== dn;
    // 최소 크기로도 뒷면에 다 안 들어가면 아랫면 가운데 빈 자리로 이어서 씀 (뒷면과 읽는 방향이 같을 때만)
    let more = null;
    if (KF && turnA && back && free && free.w > 20 && !flowFits({ ...KF, size: KF.minSize, auto: false })) more = { x: SA.x0 + SA.x1 - free.x - free.w, y: SA.y0 + SA.y1 - free.y - free.h, w: free.w, h: free.h };
    if (K) flipFace(E.slice(k0, kEnd), K, brand);
    if (turnA) flipFace(E.slice(kEnd), SA, brand);
    if (more) KF.more = [{ dx: more.x - KF.x, dy: more.y - KF.y, w: more.w, h: more.h, fill: 'black' }];
    // 끝 판: 작은 로고. 원본처럼 오른쪽 끝, 오른쪽에 판이 없으면 왼쪽 끝
    const P = a.bottom || a.lid;
    if (P) {
      const L0 = A('logoSmall'), pw = P.x1 - P.x0, ph = P.y1 - P.y0, w = Math.min(ph * 0.55, pw * 0.6 * L0.w / L0.h), h = w * L0.h / L0.w;
      E.push(art('logoSmall', (P.x0 + P.x1) / 2 - w / 2, (P.y0 + P.y1) / 2 - h / 2, w, { fill: 'black', rot: (P === a.bottom) === (P.on !== 'back') ? 90 : 270 }));
    }
    E.push(...chipRow(a, brand, B));
    return E;
  }
  function pantoneChip(a, brand) {
    const keys = brand.chips || ['navy'], sz = 19, gap = 14, b = a.bbox, n = keys.length, need = n * sz + (n - 1) * gap;
    let x = b.x1 + 10, y = Math.max(6, b.y0);
    if (x + need > a.pageW - 4) { x = a.pageW - need - 6; y = 6; }
    const out = [];
    keys.forEach((k, i) => {
      const c = brand.colors[k] || {}, lab = c.label || (c.spot || k.toUpperCase()), cx = x + i * (sz + gap);
      const short = c.spot ? lab.replace(/^PANTONE\s*/, '').replace(/\s+/g, '') : lab;
      const long = c.spot ? lab : (k === 'black' ? 'K 100%' : lab);
      out.push({ id: id(), type: 'rect', role: 'chip', layer: 'info', x: cx, y, w: sz, h: sz, fill: k },
        { id: id(), type: 'text', role: 'chip', layer: 'info', x: cx - 6, y: y + sz + 2.2, w: sz + 12, size: 9 * PTMM, font: 'pt-k', fill: k, text: short, align: 'center' },
        { id: id(), type: 'text', role: 'chip', layer: 'info', x: cx - 6, y: y + sz + 6.2, w: sz + 12, size: 6.5 * PTMM, font: 'pt-m', fill: 'black', text: long, align: 'center' });
    });
    return out;
  }

  // place elements that follow another one (el.after) right under it
  function stack(els, brand) {
    const byId = new Map(els.map(e => [e.id, e]));
    for (const el of els) {
      if (!el.after) continue;
      const p = byId.get(el.after); if (!p) continue;
      if (p._h == null) prims(p, brand);
      if (el.flip && el.rot === 180) { prims(el, brand); el.y = p.text ? p.y - (el.gap || 0) - el._h : p.y; continue; }   // 뒤집힌 묶음은 위로 쌓임
      el.y = p.y + (p.text ? p._h : 0) + (p.text ? el.gap || 0 : 0);
    }
  }

  /* ---------------- PDF export ---------------- */
  // opt: {spot: bool}; images: el.type==='image' with el.fmt png|jpg|pdf and el.bytes (Uint8Array)
  async function exportPDF(PDFLib, { pageW, pageH, dielineBytes, elements, brand, spot, liveText, fontBytes, fontkit, overprintBlack }) {
    const { PDFDocument, PDFName, PDFOperator, PDFNumber, PDFHexString, degrees } = PDFLib;
    const doc = await PDFDocument.create();
    doc.setTitle('AKEIBY package'); doc.setCreator('AKEIBY 패키지 자동 작업기');
    const page = doc.addPage([pageW * PT, pageH * PT]);
    const N = v => PDFNumber.of(+(+v).toFixed(4));
    const op = (n, a) => PDFOperator.of(n, a || []);
    const X = x => x * PT, Y = y => (pageH - y) * PT;
    const ocg = name => doc.context.register(doc.context.obj({ Type: 'OCG', Name: PDFHexString.fromText(name) }));
    const L0 = ocg('아트웍'), L1 = ocg('칼선'), L2 = ocg('팬톤 표기'), L3 = ocg('인쇄 정보');
    // spot colour space for navy
    // 별색: brand.colors 중 spot 이름이 있는 색마다 Separation 색공간 (CSP0, CSP1 …)
    const SPOTS = Object.entries(brand.colors).filter(([, c]) => c.spot).map(([k, c], i) => {
      // 대체색: Lab 값이 있으면 Lab(일러스트 팬톤 견본과 같은 방식), 없으면 CMYK
      const alt = c.lab ? doc.context.obj([PDFName.of('Lab'), doc.context.obj({ WhitePoint: [0.9505, 1, 1.089], Range: [-128, 127, -128, 127] })]) : PDFName.of('DeviceCMYK');
      const fn = doc.context.register(doc.context.obj({ FunctionType: 2, Domain: [0, 1], C0: c.lab ? [100, 0, 0] : [0, 0, 0, 0], C1: c.lab || c.cmyk, N: 1 }));
      return { k, name: 'CSP' + i, cs: doc.context.register(doc.context.obj([PDFName.of('Separation'), PDFName.of(c.spot), alt, fn])) };
    });
    const spotOf = Object.fromEntries(SPOTS.map(s => [s.k, s.name]));
    const xobjs = {}; let xi = 0;
    // 글자 그대로(편집 가능) 내보내기: Pretendard를 파일 안에 넣고 글자 객체로 씀
    const live = !!(liveText && fontBytes && fontkit);
    if (live) doc.registerFontkit(fontkit);
    const pfonts = {};
    const pfont = async k => {
      k = fk_(k);
      if (!pfonts[k]) { // 숫자 사이 줄표·쌍점 등을 다른 모양으로 바꾸는 폰트 기능은 끔: 바뀐 글자는 폭 정보가 없어 '02- 2039- 5655'처럼 벌어지고, 화면·인쇄 PDF와도 모양이 달라짐
        const f = await doc.embedFont(fontBytes[k], { subset: false, features: { calt: false, clig: false, liga: false, rlig: false, dlig: false } }); pfonts[k] = { f, key: page.node.newFontDictionary('F' + k.replace(/\W/g, ''), f.ref) }; }
      return pfonts[k];
    };
    const fillOps = (fill, forceSpot) => (spotOf[fill] && (spot || forceSpot)) ? [op('cs', [PDFName.of(spotOf[fill])]), op('scn', [N(1)])] : [op('k', brand.colors[fill].cmyk.map(N))];
    async function layer(tag, els, forceSpot) {
      const ops = [op('BDC', [PDFName.of('OC'), PDFName.of(tag)])];
      for (const el of els) {
        if (el.hidden) continue;
        if (live && ((el.type === 'text' && !(el.rot % 180)) || el.type === 'flow')) {
          if (el.type === 'text') prims(el, brand);
          for (const L of textLines(el)) {
            const d = L.rot === 180 ? -1 : 1;
            const toks = L.ws ? lineToks(L.line, L.size, L.track, L.ws).map(k => ({ t: k.t, font: k.font, x: L.x + d * k.dx })) : null;
            let cx = L.x;
            for (const r of (toks || L.line)) {
              if (!r.t) continue;
              if (toks) cx = r.x;
              const { f, key } = await pfont(r.font);
              const opt = overprintBlack && (L.fill || el.fill) === 'black';
              if (opt) ops.push(op('q'), op('gs', [PDFName.of('GOP')]));
              ops.push(op('BT'), ...fillOps(L.fill || el.fill, forceSpot), op('Tf', [key, N(L.size * PT)]), op('Tc', [N(L.track / 1000 * L.size * PT)]),
                op('Tm', [N(d), N(0), N(0), N(d), N(X(cx)), N(Y(L.y))]), op('Tj', [f.encodeText(r.t)]), op('ET'));
              if (opt) ops.push(op('Q'));
              cx += d * runWidth(r.font, r.t, L.size, L.track);
            }
          }
          if (el.type !== 'flow' || !prims(el, brand).some(p => p.rule)) continue;
        }
        const liveTxt = live && ((el.type === 'text' && !(el.rot % 180)) || el.type === 'flow');   // 글자는 위에서 썼으니 구분선만
        if (el.clip) ops.push(op('q'), op('re', [N(X(el.clip.x)), N(Y(el.clip.y + el.clip.h)), N(el.clip.w * PT), N(el.clip.h * PT)]), op('W'), op('n'));   // 날개 모양대로 잘라 보이기
        for (const p of prims(el, brand)) {
          if (liveTxt && !p.rule) continue;
          if (p.image) {
            const im = p.image; if (!im.bytes) continue;
            const name = 'Im' + (xi++);
            const at = im.rot === 180 ? { x: X(im.x + im.w), y: Y(im.y), rotate: degrees(180) } : { x: X(im.x), y: Y(im.y + im.h) };
            if (im.fmt === 'pdf') {
              const [emb] = await doc.embedPdf(im.bytes, [0]);
              page.pushOperators(...ops.splice(0)); ops.length = 0;
              page.drawPage(emb, { ...at, width: im.w * PT, height: im.h * PT });
              continue;
            }
            const img = im.fmt === 'png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
            page.pushOperators(...ops.splice(0)); ops.length = 0;
            page.drawImage(img, { ...at, width: im.w * PT, height: im.h * PT });
            continue;
          }
          if (!p.cmds.length || !p.fill) continue;
          const opb = overprintBlack && p.fill === 'black';   // 검정(K100)은 아래 색을 뚫지 않고 겹쳐 찍기
          if (opb) ops.push(op('q'), op('gs', [PDFName.of('GOP')]));
          ops.push(...fillOps(p.fill, forceSpot));
          for (const q of p.cmds) {
            if (q[0] === 'M') ops.push(op('m', [N(X(q[1])), N(Y(q[2]))]));
            else if (q[0] === 'L') ops.push(op('l', [N(X(q[1])), N(Y(q[2]))]));
            else if (q[0] === 'C') ops.push(op('c', [N(X(q[1])), N(Y(q[2])), N(X(q[3])), N(Y(q[4])), N(X(q[5])), N(Y(q[6]))]));
            else ops.push(op('h'));
          }
          ops.push(op(p.eo ? 'f*' : 'f'));
          if (opb) ops.push(op('Q'));
        }
        if (el.clip) ops.push(op('Q'));
      }
      ops.push(op('EMC'));
      page.pushOperators(...ops);
    }
    // a BDC must wrap images too: open marked content before each draw
    stack(elements, brand);
    await layer('L0', elements.filter(e => e.layer !== 'info' && e.layer !== 'print'));
    if (dielineBytes) {
      const [emb] = await doc.embedPdf(dielineBytes, [0]);
      page.pushOperators(op('BDC', [PDFName.of('OC'), PDFName.of('L1')]));
      page.drawPage(emb, { x: 0, y: 0, width: pageW * PT, height: pageH * PT });
      page.pushOperators(op('EMC'));
    }
    await layer('L2', elements.filter(e => e.layer === 'info'), true);
    const pr = elements.filter(e => e.layer === 'print');
    if (pr.length) await layer('L3', pr, false);
    const res = page.node.Resources();
    const gop = doc.context.register(doc.context.obj({ Type: 'ExtGState', OP: true, op: true, OPM: 1 }));
    const eg = res.get(PDFName.of('ExtGState')); if (eg) eg.set(PDFName.of('GOP'), gop); else res.set(PDFName.of('ExtGState'), doc.context.obj({ GOP: gop }));
    res.set(PDFName.of('Properties'), doc.context.obj(pr.length ? { L0, L1, L2, L3 } : { L0, L1, L2 }));
    const cs = res.get(PDFName.of('ColorSpace'));
    if (SPOTS.length) { const cso = cs || doc.context.obj({}); for (const s of SPOTS) cso.set(PDFName.of(s.name), s.cs); if (!cs) res.set(PDFName.of('ColorSpace'), cso); }
    // 넣은 글꼴 이름을 정확한 PostScript 이름으로 (라이브러리가 붙이는 임의 숫자 제거 → 일러스트레이터가 설치된 Pretendard와 바로 연결)
    for (const k of Object.keys(pfonts)) {
      const { f } = pfonts[k];
      try {
        await f.embed();
        const ps = (f.embedder && f.embedder.font && f.embedder.font.postscriptName) || null; if (!ps) continue;
        const t0 = doc.context.lookup(f.ref); t0.set(PDFName.of('BaseFont'), PDFName.of(ps));
        const ds = t0.lookup(PDFName.of('DescendantFonts')); const d0 = ds && ds.lookup(0);
        if (d0) { d0.set(PDFName.of('BaseFont'), PDFName.of(ps)); const fd = d0.lookup(PDFName.of('FontDescriptor')); if (fd) fd.set(PDFName.of('FontName'), PDFName.of(ps)); }
      } catch (er) { }
    }
    const Ls = pr.length ? [L0, L1, L2, L3] : [L0, L1, L2];
    doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({ OCGs: Ls, D: { Order: Ls, ON: Ls } }));
    return await doc.save();
  }

  const api = { withShop, cleanLabel, recBox, lintCopy, oddCaps, flowTrack, CS_DEFAULT, splitCS, flowAvoid, toggleBold, textLines, recKey, safe, topFlapZone, stripBrand, stack, ean13, pantoneChip, parseD, toD, xform, rectCmds, bboxOf, setFonts, runWidth, runCmds, wrapRuns, parseSlide, normQty, flowBlocks, flowLayout, fitFlow, prims, elBox, buildTemplate, exportPDF, PT };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
