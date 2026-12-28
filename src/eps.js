// Minimal EPS reader for barcode files: runs the simple PostScript that barcode tools write
// (paths, rectfill, stroked bars, procedures, loops) and returns filled outlines in mm.
(function (root) {
  const PT = 25.4 / 72;
  function tokenize(src) {
    const t = []; let i = 0, n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '(') { let d = 1, s = ''; i++; while (i < n && d) { const ch = src[i]; if (ch === '\\') { s += src[i + 1] || ''; i += 2; continue; } if (ch === '(') d++; else if (ch === ')') { d--; if (!d) break; } s += ch; i++; } i++; t.push({ str: s }); continue; }
      if (c === '<' && src[i + 1] !== '<') { let s = ''; i++; while (i < n && src[i] !== '>') s += src[i++]; i++; t.push({ str: '' }); continue; }
      if (c === '{' || c === '}' || c === '[' || c === ']') { t.push(c); i++; continue; }
      if (c === '<' || c === '>') { t.push(src.substr(i, 2)); i += 2; continue; }
      let s = ''; while (i < n && !/[\s{}\[\]()<>%\/]/.test(src[i])) s += src[i++];
      if (c === '/') { i++; s = ''; while (i < n && !/[\s{}\[\]()<>%\/]/.test(src[i])) s += src[i++]; t.push({ lit: s }); continue; }
      if (s === '') { i++; continue; }
      t.push(/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? +s : s);
    }
    return t;
  }
  function parseProcs(toks) {
    const out = []; const st = [out];
    for (const k of toks) {
      if (k === '{') { const a = []; a.proc = true; st[st.length - 1].push(a); st.push(a); }
      else if (k === '}') { if (st.length > 1) st.pop(); }
      else st[st.length - 1].push(k);
    }
    return out;
  }
  function run(src) {
    let s = src;
    const bin = s.charCodeAt(0) === 0xC5;
    const bb = /%%(?:HiRes)?BoundingBox:\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/.exec(s);
    const prog = parseProcs(tokenize(s));
    const S = [], D = [{}];
    let ctm = [1, 0, 0, 1, 0, 0], path = [], cur = null, lw = 1, gray = 0;
    const gs = []; const out = []; const strs = []; let steps = 0;
    const ap = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
    const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    const look = k => { for (let i = D.length - 1; i >= 0; i--) if (k in D[i]) return D[i][k]; return undefined; };
    const pop = () => S.pop(), num = () => { const v = S.pop(); return typeof v === 'number' ? v : 0; };
    const fillPath = () => { if (path.length && gray < 0.5) out.push(path.slice()); path = []; cur = null; };
    const strokePath = () => {
      if (gray >= 0.5) { path = []; return; }
      // straight segments only, butt caps: bars drawn as thick lines
      let p0 = null; const w = lw * Math.hypot(ctm[0], ctm[1]) / 2;
      for (const c of path) {
        if (c[0] === 'M') p0 = [c[1], c[2]];
        else if (c[0] === 'L' && p0) {
          const [x1, y1] = p0, [x2, y2] = [c[1], c[2]], dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
          out.push([['M', x1 + nx, y1 + ny], ['L', x2 + nx, y2 + ny], ['L', x2 - nx, y2 - ny], ['L', x1 - nx, y1 - ny], ['Z']]); p0 = [x2, y2];
        }
      }
      path = []; cur = null;
    };
    const OPS = {
      def() { const v = pop(), k = pop(); if (k && k.lit != null) D[D.length - 1][k.lit] = v; },
      bind() { }, load() { const k = pop(); S.push(look(k.lit)); }, exec() { exec(pop()); },
      dict() { pop(); S.push({ dict: {} }); }, begin() { const d = pop(); D.push(d && d.dict ? d.dict : {}); }, end() { if (D.length > 1) D.pop(); },
      userdict() { S.push({ dict: D[0] }); }, currentdict() { S.push({ dict: D[D.length - 1] }); }, where() { const k = pop(); const v = look(k.lit); if (v !== undefined) { S.push({ dict: {} }); S.push(true); } else S.push(false); }, known() { pop(); pop(); S.push(false); },
      pop() { pop(); }, dup() { S.push(S[S.length - 1]); }, exch() { const a = pop(), b = pop(); S.push(a, b); }, clear() { S.length = 0; },
      index() { const n = num(); S.push(S[S.length - 1 - n]); }, copy() { const n = num(); S.push(...S.slice(S.length - n)); },
      roll() { const j = num(), n = num(); if (n > 0) { const a = S.splice(S.length - n, n); const k = ((j % n) + n) % n; S.push(...a.slice(n - k), ...a.slice(0, n - k)); } },
      mark() { S.push({ mark: 1 }); }, cleartomark() { while (S.length && !(S[S.length - 1] && S[S.length - 1].mark)) S.pop(); S.pop(); }, counttomark() { let i = S.length - 1, c = 0; while (i >= 0 && !(S[i] && S[i].mark)) { i--; c++; } S.push(c); },
      add() { const b = num(), a = num(); S.push(a + b); }, sub() { const b = num(), a = num(); S.push(a - b); }, mul() { const b = num(), a = num(); S.push(a * b); }, div() { const b = num(), a = num(); S.push(b ? a / b : 0); }, idiv() { const b = num(), a = num(); S.push(b ? Math.trunc(a / b) : 0); }, mod() { const b = num(), a = num(); S.push(b ? a % b : 0); },
      neg() { S.push(-num()); }, abs() { S.push(Math.abs(num())); }, round() { S.push(Math.round(num())); }, floor() { S.push(Math.floor(num())); }, ceiling() { S.push(Math.ceil(num())); }, truncate() { S.push(Math.trunc(num())); }, cvi() { S.push(Math.trunc(num())); }, cvr() { },
      eq() { S.push(pop() === pop()); }, ne() { S.push(pop() !== pop()); }, gt() { const b = num(), a = num(); S.push(a > b); }, lt() { const b = num(), a = num(); S.push(a < b); }, ge() { const b = num(), a = num(); S.push(a >= b); }, le() { const b = num(), a = num(); S.push(a <= b); }, not() { const a = pop(); S.push(typeof a === 'boolean' ? !a : ~a); }, and() { const b = pop(), a = pop(); S.push(typeof a === 'boolean' ? a && b : a & b); }, or() { const b = pop(), a = pop(); S.push(typeof a === 'boolean' ? a || b : a | b); }, true() { S.push(true); }, false() { S.push(false); },
      if() { const p = pop(), c = pop(); if (c) exec(p); }, ifelse() { const b = pop(), a = pop(), c = pop(); exec(c ? a : b); },
      repeat() { const p = pop(), n = num(); for (let i = 0; i < n && steps < 2e6; i++) exec(p); },
      for() { const p = pop(), lim = num(), inc = num(), ini = num(); if (!inc) return; for (let v = ini; inc > 0 ? v <= lim : v >= lim; v += inc) { if (steps > 2e6) break; S.push(v); exec(p); } },
      forall() { const p = pop(), a = pop(); if (Array.isArray(a)) for (const v of a) { S.push(v); exec(p); } else if (a && a.str != null) for (const ch of a.str) { S.push(ch.charCodeAt(0)); exec(p); } },
      length() { const a = pop(); S.push(Array.isArray(a) ? a.length : a && a.str != null ? a.str.length : 0); }, get() { const i = pop(), a = pop(); S.push(Array.isArray(a) ? a[i] : a && a.str != null ? a.str.charCodeAt(i) : 0); }, aload() { const a = pop(); if (Array.isArray(a)) S.push(...a); S.push(a); }, array() { S.push(new Array(num()).fill(0)); }, astore() { const a = pop(); if (Array.isArray(a)) { for (let i = a.length - 1; i >= 0; i--) a[i] = pop(); } S.push(a); }, string() { S.push({ str: '' }); },
      '[': () => S.push({ mark: 1 }), ']'() { const a = []; while (S.length && !(S[S.length - 1] && S[S.length - 1].mark)) a.unshift(S.pop()); S.pop(); S.push(a); },
      gsave() { gs.push([ctm.slice(), lw, gray]); }, grestore() { const g = gs.pop(); if (g) [ctm, lw, gray] = g; }, save() { gs.push([ctm.slice(), lw, gray]); S.push({ save: 1 }); }, restore() { pop(); const g = gs.pop(); if (g) [ctm, lw, gray] = g; },
      translate() { const y = num(), x = num(); ctm = mul(ctm, [1, 0, 0, 1, x, y]); }, scale() { const y = num(), x = num(); ctm = mul(ctm, [x, 0, 0, y, 0, 0]); }, rotate() { const a = num() * Math.PI / 180; ctm = mul(ctm, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }, concat() { const m = pop(); if (Array.isArray(m)) ctm = mul(ctm, m); },
      setlinewidth() { lw = num(); }, setgray() { gray = num(); }, setrgbcolor() { const b = num(), g = num(), r = num(); gray = (r + g + b) / 3; }, setcmykcolor() { const k = num(), y = num(), m = num(), c = num(); gray = 1 - Math.min(1, (c + m + y) / 3 + k); }, setcolor() { pop(); }, setcolorspace() { pop(); },
      newpath() { path = []; cur = null; }, moveto() { const y = num(), x = num(); cur = [x, y]; path.push(['M', ...ap(x, y)]); }, lineto() { const y = num(), x = num(); cur = [x, y]; path.push(['L', ...ap(x, y)]); },
      rmoveto() { const y = num(), x = num(); cur = [(cur || [0, 0])[0] + x, (cur || [0, 0])[1] + y]; path.push(['M', ...ap(...cur)]); }, rlineto() { const y = num(), x = num(); cur = [(cur || [0, 0])[0] + x, (cur || [0, 0])[1] + y]; path.push(['L', ...ap(...cur)]); },
      curveto() { const y3 = num(), x3 = num(), y2 = num(), x2 = num(), y1 = num(), x1 = num(); cur = [x3, y3]; path.push(['C', ...ap(x1, y1), ...ap(x2, y2), ...ap(x3, y3)]); },
      rcurveto() { const y3 = num(), x3 = num(), y2 = num(), x2 = num(), y1 = num(), x1 = num(); const [cx, cy] = cur || [0, 0]; cur = [cx + x3, cy + y3]; path.push(['C', ...ap(cx + x1, cy + y1), ...ap(cx + x2, cy + y2), ...ap(cx + x3, cy + y3)]); },
      closepath() { path.push(['Z']); }, fill() { fillPath(); }, eofill() { fillPath(); }, stroke() { strokePath(); }, clip() { }, eoclip() { }, showpage() { },
      rectfill() { const h = num(), w = num(), y = num(), x = num(); if (gray < 0.5) out.push([['M', ...ap(x, y)], ['L', ...ap(x + w, y)], ['L', ...ap(x + w, y + h)], ['L', ...ap(x, y + h)], ['Z']]); },
      rectstroke() { pop(); pop(); pop(); pop(); },
      findfont() { pop(); S.push({ font: 1 }); }, scalefont() { pop(); }, setfont() { pop(); }, selectfont() { pop(); pop(); }, makefont() { pop(); },
      show() { const s = pop(); if (s && s.str != null) strs.push(s.str); }, ashow() { const s = pop(); pop(); pop(); if (s && s.str != null) strs.push(s.str); }, widthshow() { const s = pop(); pop(); pop(); pop(); if (s && s.str != null) strs.push(s.str); }, xshow() { pop(); const s = pop(); if (s && s.str != null) strs.push(s.str); }, stringwidth() { const s = pop(); S.push((s && s.str ? s.str.length : 0) * 5, 0); }, currentpoint() { S.push(...(cur || [0, 0])); },
      currentmatrix() { }, setmatrix() { pop(); }, matrix() { S.push([1, 0, 0, 1, 0, 0]); }, defaultmatrix() { }, initmatrix() { ctm = [1, 0, 0, 1, 0, 0]; },
      stopped() { const p = pop(); try { exec(p); S.push(false); } catch (e) { S.push(true); } }, countdictstack() { S.push(D.length); }, count() { S.push(S.length); }, cvx() { }, cvlit() { }, readonly() { }, executeonly() { }, noaccess() { }, type() { pop(); S.push({ lit: 'nulltype' }); }, put() { pop(); pop(); pop(); }, null() { S.push(null); }, setdash() { pop(); pop(); }, setlinecap() { pop(); }, setlinejoin() { pop(); }, setmiterlimit() { pop(); }, setflat() { pop(); }, setoverprint() { pop(); }, setstrokeadjust() { pop(); }, setpacking() { pop(); }, currentpacking() { S.push(false); }, image() { }, colorimage() { }, imagemask() { }, flattenpath() { }
    };
    function exec(o) {
      if (++steps > 3e6) throw new Error('too long');
      if (Array.isArray(o) && o.proc) { for (const x of o) step(x); return; }
      if (typeof o === 'string') step(o); else if (o !== undefined) S.push(o);
    }
    function step(x) {
      if (++steps > 3e6) throw new Error('too long');
      if (typeof x === 'number' || (x && (x.lit != null || x.str != null)) || (Array.isArray(x) && x.proc)) { S.push(x); return; }
      if (typeof x !== 'string') return;
      const v = look(x);
      if (v !== undefined) { if (Array.isArray(v) && v.proc) exec(v); else if (typeof v === 'string' && OPS[v]) OPS[v](); else S.push(v); return; }
      if (OPS[x]) { OPS[x](); return; }
      // unknown operator: ignore
    }
    try { for (const x of prog) step(x); } catch (e) { }
    // bounding box (pt)
    let b = bb ? { x0: +bb[1], y0: +bb[2], x1: +bb[3], y1: +bb[4] } : null;
    if (out.length) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of out) for (const c of p) for (let i = 1; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); }
      if (!b) b = { x0, y0, x1, y1 };
    }
    // digits (human readable line) -> EAN
    const dg = strs.join('').replace(/\D/g, '') + ' ' + (s.match(/\b\d{12,13}\b/g) || []).join(' ');
    return { paths: out, bbox: b, digits: dg };
  }
  // convert to mm, origin top-left of bbox
  function toVector(text) {
    let src = text;
    if (src.charCodeAt(0) === 0xC5 && src.charCodeAt(1) === 0xD0) { // DOS EPS binary header
      const u = i => src.charCodeAt(i) | src.charCodeAt(i + 1) << 8 | src.charCodeAt(i + 2) << 16 | src.charCodeAt(i + 3) << 24;
      src = src.substr(u(4), u(8));
    }
    const r = run(src);
    if (!r.bbox) return { paths: [], w: 0, h: 0, digits: r.digits };
    const { x0, y0, x1, y1 } = r.bbox;
    const paths = r.paths.map(p => p.map(c => c[0] === 'Z' ? c : [c[0], ...c.slice(1).map((v, i) => i % 2 ? (y1 - v) * PT : (v - x0) * PT)]));
    return { paths, w: (x1 - x0) * PT, h: (y1 - y0) * PT, digits: r.digits };
  }
  const api = { toVector };
  if (typeof module !== 'undefined') module.exports = api; else root.EPS = api;
})(this);
