/**
 * AKEIBY 패키지 자동 작업기 ↔ 구글 슬라이드 연결용 Apps Script
 *
 * 설치 (한 번만)
 * 1. script.google.com › 새 프로젝트 › 이 코드를 전부 붙여넣기
 * 2. 아래 KEY를 아무도 모르는 긴 문자열로 바꾸기 (작업기에 넣을 '연결 키')
 * 3. 배포 › 새 배포 › 유형: 웹 앱
 *      - 다음 사용자 인증정보로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자  (회사 정책상 안 보이면 '와이비케이코퍼레이션 내 모든 사용자')
 *    (키가 맞을 때만 응답해요. 슬라이드는 배포한 계정이 볼 수 있는 것만 읽혀요.
 *     '회사 내 사용자'로 배포했다면 작업기를 여는 브라우저가 회사 구글 계정에 로그인돼 있어야 해요.)
 * ※ 코드를 고친 뒤에는 배포 › 배포 관리 › 수정(연필) › 버전: 새 버전 › 배포 를 해야 반영돼요.
 * 4. 처음 배포할 때 나오는 권한 허용 › 웹 앱 URL(…/exec) 복사
 * 5. 작업기 › 2. 문안 › 'Apps Script 연결'에 URL과 키 입력
 */
const KEY = 'RnEEL3OTN7ymPFXnYU_dQN4E';

function doGet(e) {
  const p = e.parameter || {};
  CALLBACK = /^[A-Za-z_$][\w$]*$/.test(p.callback || '') ? p.callback : '';
  if (KEY === '여기에-연결-키를-넣으세요') return out({ error: 'Apps Script 코드의 KEY를 바꾸고 새 버전으로 다시 배포해 주세요' });
  if (!KEY || p.key !== KEY) return out({ error: '연결 키가 맞지 않아요' });
  try {
    const pres = SlidesApp.openById(p.id);
    const slides = pres.getSlides();
    if (p.list) return out({ slides: slides.map((s, i) => ({ n: i + 1, id: s.getObjectId(), title: firstText(s) })) });
    let slide = null;
    if (p.slide) slide = pres.getSlideById(p.slide);
    else if (p.n) slide = slides[Number(p.n) - 1];
    if (!slide) return out({ error: '슬라이드를 찾지 못했어요 (전체 ' + slides.length + '장)' });
    const elements = [];
    slide.getPageElements().forEach(pe => collect(pe, elements));
    return out({ id: slide.getObjectId(), n: slides.indexOf(slide) + 1, total: slides.length, elements });
  } catch (err) {
    return out({ error: '슬라이드를 열 수 없어요: ' + err.message });
  }
}

function collect(pe, list) {
  const T = SlidesApp.PageElementType, t = pe.getPageElementType();
  if (t === T.GROUP) { pe.asGroup().getChildren().forEach(c => collect(c, list)); return; }
  if (t === T.SHAPE) {
    const text = pe.asShape().getText().asString();
    if (text.trim()) list.push({ text, x: pe.getLeft(), y: pe.getTop() });
  } else if (t === T.TABLE) {
    const tb = pe.asTable(), rows = [];
    for (let r = 0; r < tb.getNumRows(); r++) {
      const cells = [];
      for (let c = 0; c < tb.getNumColumns(); c++) { try { cells.push(tb.getCell(r, c).getText().asString().trim()); } catch (e) { } }
      rows.push(cells.join(' '));
    }
    list.push({ text: rows.join('\n'), x: pe.getLeft(), y: pe.getTop() });
  }
}

function firstText(slide) {
  const els = [];
  slide.getPageElements().forEach(pe => collect(pe, els));
  els.sort((a, b) => a.y - b.y || a.x - b.x);
  const t = els.find(e => e.text.trim().length < 60);
  return t ? t.text.trim().split('\n')[0] : '';
}

let CALLBACK = '';
function out(o) {
  const json = JSON.stringify(o);
  if (CALLBACK) return ContentService.createTextOutput(CALLBACK + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
