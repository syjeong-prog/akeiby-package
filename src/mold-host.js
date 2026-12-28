/* 금형 제작 화면(mold/) 여닫기. 단상자 작업 내용은 뒤에 그대로 남는다. */
(() => {
  const id = i => document.getElementById(i), COLOR = { akeiby: '1f3a93', simpleef: '00843d' };
  let f = null, back = null;
  // 안쪽 화면은 claude.ai 기능을 직접 못 쓰므로, 이 페이지의 객체로 바꿔서 대신 부른다
  const blob = b => new Blob([b], { type: b.type || '' });
  const use = async name => {
    if (!window.claude || !window.claude.use) return null;
    const c = await window.claude.use(name); if (!c) return null;
    if (name === 'downloads') return { save: r => c.save({ filename: r.filename, data: blob(r.data) }) };
    if (name !== 'sample') return null;
    return {
      limits: () => c.limits(),
      json: (text, o) => { const a = new AbortController(); if (o.signal) { if (o.signal.aborted) a.abort(); o.signal.addEventListener('abort', () => a.abort()); } return c.json(String(text), { images: Array.from(o.images || [], blob), signal: a.signal }); },
    };
  };
  const theme = () => { try { const t = document.documentElement.getAttribute('data-theme'), d = f.contentDocument.documentElement; if (t) d.setAttribute('data-theme', t); else d.removeAttribute('data-theme'); } catch (e) { } };
  const show = () => {
    if (!f) {
      f = document.createElement('iframe'); f.id = 'moldF'; f.title = '금형 제작'; f.addEventListener('load', () => { theme(); f.focus(); });
      let c = COLOR.akeiby; try { c = COLOR[S.brand] || c; } catch (e) { }
      f.src = 'mold/index.html#in-' + c; document.body.append(f); new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    if (!f.classList.contains('on')) back = document.activeElement; f.classList.add('on'); f.focus();
  };
  const hide = () => { if (f) f.classList.remove('on'); if (back && back.focus) back.focus(); };
  const sync = () => (location.hash === '#mold' ? show() : hide());
  window.MoldHost = { claude: { use }, close: () => { history.replaceState(null, '', location.pathname + location.search); hide(); } };
  for (const b of ['goMold', 'bMold']) id(b).addEventListener('click', () => { location.hash = 'mold'; show(); });
  addEventListener('hashchange', sync); if (location.hash === '#mold') sync();
})();
