# 단상자 인쇄파일 자동 작업기

사이트: https://syjeong-prog.github.io/akeiby-package/

칼선 PDF와 구글 슬라이드 문안을 넣으면 브랜드별 단상자 디자인(AKEIBY · SIMPLEEF, SALOOM 준비 중)을 자동으로 배치하고, 인쇄용 PDF · 일러스트 .ai · 미리보기 PNG로 내보내요.

## 폴더 구성

| 위치 | 내용 |
|---|---|
| `index.html` | **사이트 그 자체 (빌드 결과물).** 직접 고치지 마세요 — 아래 `src/`를 고친 뒤 빌드하면 다시 만들어져요. |
| `src/shell.html` | 화면 틀(HTML·CSS) |
| `src/app.js` | 화면 동작: 편집, 검수, 저장, 내보내기 버튼 등 |
| `src/engine.js` | 디자인 자동 배치(브랜드별 템플릿), 글자 줄바꿈, PDF·.ai 만들기 |
| `src/dieline.js` | 칼선 PDF 읽기 (면 나누기, 뚜껑·바닥 찾기) |
| `src/eps.js` | EPS 파일 읽기 |
| `src/brand.json` | AKEIBY 색·로고·아이콘 + 공식 분리배출 도안 + 식품용 마크 |
| `src/simpleef.json` | SIMPLEEF 색·로고·도장·옆면 글자 |
| `mold/` | **금형 제작** 작업기 (용기 도면, 미스트·펌프·크림·튜브 등 9종). 빌드 없이 이 폴더 파일이 그대로 열려요 |
| `src/mold-host.js` | 단상자 작업기에서 금형 제작 화면을 여닫는 연결 부분 |
| `src/pt-*.otf` | 글자 폭 계산용 Pretendard |
| `fonts/*.ttf` | 수정 가능한 .ai에 넣는 Pretendard |
| `AKEIBY_슬라이드연결_AppsScript.gs` | 구글 슬라이드 문안을 읽어 오는 Apps Script |

## 고치는 방법

1. `src/` 안의 파일을 고쳐요.
2. 저장소 맨 위에서 빌드해요 (파이썬 3, 추가 설치 없음):

   ```
   python3 src/build.py
   ```

   `index.html`이 새로 만들어져요.
3. `src/` 변경과 새 `index.html`을 같이 커밋해서 올려요. 1~2분 뒤 사이트에 반영돼요 (안 보이면 Cmd/Ctrl + Shift + R).

GitHub 웹에서 `src/` 파일만 고쳐 올려도 자동 빌드(Actions)가 `index.html`을 다시 만들어 올려요.

## 함께 작업할 때

- 고치기 전에 항상 최신으로 받아요: `git pull`
- `index.html`은 손으로 고치지 않아요. 여러 사람이 동시에 고치면 이 파일은 충돌이 나기 쉬운데, 충돌이 나면 `src/`만 정리하고 `python3 src/build.py`로 다시 만들면 돼요.
- 브랜드 추가(예: SALOOM): `src/simpleef.json`처럼 브랜드 파일을 만들고, `src/engine.js`에 템플릿 함수(`buildSimpleef` 참고), `src/app.js`의 `setupBrands`·`BRAND_INFO`, `src/shell.html` 첫 화면 버튼을 맞춰요.
