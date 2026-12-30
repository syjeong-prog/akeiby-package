/**
 * AKEIBY 패키지 자동 작업기 ↔ 구글 슬라이드 연결용 Apps Script
 *
 * 키는 이 코드에 적지 않아요. 프로젝트 설정 › 스크립트 속성의 KEY 에만 저장돼요. (저장소가 공개라서 코드에 적으면 누구나 볼 수 있어요)
 *
 * [이미 쓰고 있는 연결의 코드나 키를 바꿀 때]
 * 1. 이 코드를 전부 붙여넣고 저장
 * 2. 위쪽 함수 목록에서 makeKey 를 고르고 실행 → 새 키가 만들어져 스크립트 속성에 저장돼요
 *    (KEY 가 이미 있으면 먼저 스크립트 속성에서 지우고 실행. 이 코드가 배포된 뒤에는 키만 바꾸면 바로 적용돼요)
 * 3. 왼쪽 톱니바퀴(프로젝트 설정) › 맨 아래 스크립트 속성 › KEY 의 값이 연결 키예요
 * 4. 배포 › 배포 관리 › 연필(수정) › 버전: 새 버전 › 배포
 *    ※ '새 배포'는 누르지 마세요. 새 주소가 생기고, 예전 배포에서 예전 키가 계속 통할 수 있어요.
 * 5. 배포 관리 목록에 다른 활성 배포가 있으면 보관처리
 * 6. 작업기 › 2. 문안 › '연결 키'에 새 키를 붙여넣고 저장
 *
 * [완전히 처음 설치할 때만]
 * 새 프로젝트에 위 1~3번을 한 뒤, 배포 › 새 배포 › 유형: 웹 앱
 *      - 다음 사용자 인증정보로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자  (회사 정책상 안 보이면 '와이비케이코퍼레이션 내 모든 사용자')
 * 나온 웹 앱 URL 은 작업기 › 연결 키 › '연결 주소 바꾸기'에 넣어요.
 */
function makeKey() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('KEY')) throw new Error('이미 키가 있어요. 바꾸려면 프로젝트 설정 › 스크립트 속성에서 KEY 를 지우고 다시 실행하세요.');
  props.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
}

function doGet(e) {
  const p = e.parameter || {};
  CALLBACK = /^[A-Za-z_$][\w$]*$/.test(p.callback || '') ? p.callback : '';
  const KEY = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!KEY || p.key !== KEY) return out({ error: '연결 키가 맞지 않아요' });
  if (p.check) return out({ ok: true });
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
