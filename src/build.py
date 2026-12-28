# 단상자 인쇄파일 자동 작업기 — 빌드
#   python3 src/build.py                → 저장소 맨 위 index.html (사이트) 만들기
#   python3 src/build.py --test 파일.html → 라이브러리를 같은 폴더에서 읽는 시험용
#   python3 src/build.py --art 폴더      → 파일을 나눠 둔 버전 (claude.ai 툴용)
import json, base64, sys, os, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ORIG = os.getcwd(); os.chdir(HERE)
args = sys.argv[1:]
opt = lambda k: os.path.join(ORIG, args[args.index(k) + 1]) if k in args else None

h = open('shell.html', encoding='utf-8').read()
# 첫 화면 로고를 페이지에 미리 그려 둠 (스크립트가 돌기 전에도 글자 대신 로고가 보이게)
_A = json.load(open('brand.json', encoding='utf-8')); _S = json.load(open('simpleef.json', encoding='utf-8'))
def _svg(w, hh, paths): return f'<svg viewBox="0 0 {w} {hh}" overflow="visible" role="img" aria-hidden="true">{paths}</svg>'
_L = _S['art']['logo']
_logos = {'AKEIBY': _svg(_A['logo']['w'], _A['logo']['h'], f'<path d="{_A["logo"]["d"]}" fill="#fff" fill-rule="evenodd"/>'),
          'SIMPLEEF': _svg(_L['w'], _L.get('base', _L['h']), ''.join(f'<path d="{p["d"]}" fill="#fff"/>' for p in _L['p'])),
          'SALOOM': _svg(132, 32, '<text x="66" y="32" text-anchor="middle" font-size="30.5" font-weight="800" fill="#fff" font-family="Pretendard, system-ui, sans-serif" letter-spacing="1">SALOOM</text>')}
for _k, _v in _logos.items(): h = h.replace(f'<b>{_k}</b>', f'<b class="lg" aria-label="{_k}">{_v}</b>')

JS = ['dieline.js', 'eps.js', 'engine.js', 'app.js', 'mold-host.js']
OTF = [('pt-r', 'pt-reg.otf'), ('pt-m', 'pt-med.otf'), ('pt-b', 'pt-bol.otf'), ('pt-k', 'pt-bla.otf'), ('pt-s', 'pt-sem.otf')]

if '--art' in args:
    out_dir = opt('--art'); os.makedirs(out_dir + '/fonts', exist_ok=True)
    h2 = h.replace('/*INLINE*/', '\n'.join(f'<script src="{f}"></script>' for f in JS))
    h2 = h2.replace('<meta name="description"', '<meta name="claude:search"').replace('https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js', 'fontkit.umd.min.js')
    open(out_dir + '/index.html', 'w', encoding='utf-8').write(h2)
    for f in JS + ['brand.json', 'simpleef.json'] + [f for _, f in OTF]: shutil.copy(f, out_dir + '/' + f)
    shutil.copy('vendor/fontkit.umd.min.js', out_dir + '/fontkit.umd.min.js')
    for f in os.listdir(ROOT + '/fonts'): shutil.copy(ROOT + '/fonts/' + f, out_dir + '/fonts/' + f)
    shutil.copytree(ROOT + '/mold', out_dir + '/mold', dirs_exist_ok=True)
    print('art ->', out_dir); sys.exit()

fonts = {k: base64.b64encode(open(f, 'rb').read()).decode() for k, f in OTF}
inl = '<script>window.BRAND_DATA=' + open('brand.json', encoding='utf-8').read() + ';window.SIMPLEEF_DATA=' + open('simpleef.json', encoding='utf-8').read() + ';</script>\n'
inl += '<script>window.FONT_DATA=' + json.dumps(fonts) + ';</script>\n'
for f in JS: inl += '<script>\n' + open(f, encoding='utf-8').read().replace('</script', '<\\/script') + '\n</script>\n'
out = h.replace('/*INLINE*/', inl)
if '--test' in args:
    for a, b in [('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', '/'), ('https://cdnjs.cloudflare.com/ajax/libs/opentype.js/1.3.4/', '/'), ('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/', '/'), ('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/', '/'), ('https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/', '/')]: out = out.replace(a, b)
    open(opt('--test'), 'w', encoding='utf-8').write(out)
else:
    open(ROOT + '/index.html', 'w', encoding='utf-8').write(out)
print(len(out) // 1024, 'KB')
