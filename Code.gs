/**
 * 경우의 수 — 비공개 구글 시트 백엔드 (Google Apps Script) v1.0.0
 * =========================================================================
 * 어떤 고민을 어떤 경우의 수로 견주어 결정했는지 한 줄씩 쌓아 두는 노트의 저장소입니다.
 *  · 모든 기록은 이 스프레드시트(비공개)에만 저장됩니다.
 *  · 피클과 앱이 같은 시트를 읽고 씁니다. 피클은 시트에 줄을 더해도 되고,
 *    GET/POST 로 saveRecord 를 불러도 됩니다.
 *
 * ■ 설치 (한 번만, 약 3분)
 *  1. 시트 「[비공개] 경우의 수」를 엽니다.
 *  2. 메뉴: 확장 프로그램 → Apps Script.
 *  3. ★ 먼저 왼쪽 위 프로젝트 이름을 「제목 없는 프로젝트」에서
 *     「경우의 수」로 바꿉니다. (권한 승인 화면에서 이 이름으로 보입니다)
 *  4. 기본 Code.gs 내용을 모두 지우고 이 파일 내용을 그대로 붙여 넣고 저장(Ctrl+S).
 *  5. 편집기에서 함수 `setup` 을 한 번 실행 → 시간대·탭·머리말을 준비합니다.
 *     (처음이면 권한 승인 창이 뜹니다. "고급 → (안전하지 않음)으로 이동 → 허용")
 *  6. 배포 → 새 배포 → 유형(⚙) = 웹 앱
 *       · 설명: 경우의 수 백엔드
 *       · 다음 사용자로 실행: 나
 *       · 액세스 권한: 모든 사용자   ← 앱(브라우저)에서 부르려면 반드시 이 값
 *     → 배포 → 웹 앱 URL(.../exec) 복사
 *  7. 앱 ⚙ 설정 → 「시트 연결」에 그 /exec 주소를 붙여 넣고 [연결].
 *     연결되면 주소창이 #s=... 로 바뀌고, 그 링크를 포털·북마크에 두면 다음부터 자동 연결됩니다.
 *
 *  ※ 코드를 고친 뒤에는 반드시 배포 → 배포 관리 → 수정(연필) → 버전: 새 버전 → 배포.
 *
 * ■ 시트 구성 (setup 이 자동으로 만듭니다)
 *  · 고민기록 : id | createdAt | updatedAt | category | title | situation | optionsJson |
 *               chosenOption | reason | outcome | outcomeDate | tags | status
 *      category = 학교·육아·돈·생활·기타
 *      status   = 고민 중·결정 완료·결과 기록
 *      optionsJson = [{"name":"A안","pros":"…","cons":"…","condition":"…","recommended":true}, …]
 *      tags     = 쉼표로 구분한 낱말 (예: 학년부장, 이동수업)
 *      id 가 비어 있으면 이 스크립트가 채워 줍니다(같은 id 는 덮어쓰기).
 *
 * ■ API (브라우저는 JSONP GET, 큰 저장은 text/plain POST 로 부릅니다)
 *  ?action=ping                     연결 확인 → {ok, version, now, sheet, timezone}
 *  ?action=load                     전체 읽기 → {ok, version, records:[...]}
 *  ?action=saveRecord  {record}     한 건 저장(없으면 추가, 있으면 덮어쓰기)
 *  ?action=saveRecords {records}    여러 건 저장(가져오기용, 최대 300건)
 *  ?action=deleteRecord {id}        한 건 삭제
 *  ?callback=함수이름                JSONP 로 감싸서 응답
 *
 * ■ 피클이 기록을 넣는 방법 (가장 간단)
 *  시트 「고민기록」 탭에 한 줄을 더하면 됩니다. id 는 비워도 됩니다.
 *  또는 GET 으로:
 *   {exec}?action=saveRecord&d={"title":"…","category":"육아","status":"고민 중",
 *            "situation":"…","options":[{"name":"A안","pros":"…","cons":"…","recommended":true}]}
 *
 * ■ 안전장치
 *  · 쓰기는 LockService 로 한 번에 하나씩 처리합니다.
 *  · 이 스크립트에는 시트를 통째로 지우거나 갈아 끼우는 요청이 없습니다.
 *    저장은 줄 단위 추가/덮어쓰기, 삭제는 지정한 id 한 줄뿐입니다.
 *  · 빈 요청(기록 0건·제목 없는 기록뿐인 요청)은 거부해 빈 화면이 시트를 덮지 않게 합니다.
 *  · 같은 id 는 덮어쓸 뿐, 다른 줄을 지우거나 통째로 바꾸지 않습니다.
 *
 * ■ 개인정보
 *  이 스크립트는 사용자 본인의 스프레드시트만 다룹니다.
 *  웹 앱 주소(.../exec)를 아는 사람은 이 시트의 기록을 읽고 쓸 수 있으니 주소는 비공개로 두세요.
 */

/** 스프레드시트 ID. 시트에 붙인(컨테이너 바인딩) 스크립트라면 비워 두세요. */
var SHEET_ID = '';

var BACKEND_VERSION = '1.0.0';

var TABS = { records: '고민기록' };

var HEADERS = ['id', 'createdAt', 'updatedAt', 'category', 'title', 'situation', 'optionsJson',
  'chosenOption', 'reason', 'outcome', 'outcomeDate', 'tags', 'status'];

var CATEGORIES = ['학교', '육아', '돈', '생활', '기타'];
var STATUSES = ['고민 중', '결정 완료', '결과 기록'];

var MAX_RECORDS = 20000;
var MAX_BATCH = 300;

/* ------------------------------------------------------------------ 라우팅 */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var cb = p.callback || '';
  var action = p.action || 'ping';
  var req = {};
  if (p.d) {
    try {
      req = JSON.parse(p.d);
    } catch (err) {
      return out_({ ok: false, error: '요청 내용(d)을 읽지 못했습니다.' }, cb);
    }
  }
  Object.keys(p).forEach(function (k) {
    if (k === 'd' || k === 'callback' || k === 'action') return;
    if (!(k in req)) req[k] = p[k];
  });
  return handle_(action, req, cb);
}

function doPost(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, error: 'POST 본문을 읽지 못했습니다.' }, '');
  }
  return handle_(body.action || 'ping', body, body.callback || '');
}

function handle_(action, req, cb) {
  var lock = null;
  var readOnly = (action === 'ping' || action === 'status' || action === 'load');
  try {
    if (!readOnly) {
      lock = LockService.getScriptLock();
      lock.waitLock(25000);
    }
    setup_();
    switch (action) {
      case 'ping': return out_(ping_(), cb);
      case 'status': return out_(ping_(), cb);
      case 'load': return out_(load_(), cb);
      case 'saveRecord': return out_(saveRecord_(req), cb);
      case 'addRecord': return out_(saveRecord_(req), cb);
      case 'saveRecords': return out_(saveRecords_(req), cb);
      case 'deleteRecord': return out_(deleteRecord_(req), cb);
      default: return out_({ ok: false, error: '알 수 없는 요청: ' + action }, cb);
    }
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) }, cb);
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (e2) {} }
  }
}

/** callback이 있으면 JSONP(스크립트)로, 없으면 JSON으로 응답합니다. */
function out_(obj, cb) {
  var body = JSON.stringify(obj);
  if (cb && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(cb)) {
    return ContentService
      .createTextOutput(cb + '(' + body + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ 시트 준비 */

function ss_() {
  if (SHEET_ID) return SpreadsheetApp.openById(SHEET_ID);
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('스프레드시트를 찾지 못했습니다. SHEET_ID를 채워 주세요.');
  return active;
}

function sheet_(name, headers) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#f1f3f4');
    sh.setFrozenRows(1);
    sh.setColumnWidth(5, 260);
    sh.setColumnWidth(6, 320);
    sh.setColumnWidth(7, 320);
  } else {
    ensureColumns_(sh, headers);
    if (sh.getFrozenRows() === 0) sh.setFrozenRows(1);
  }
  return sh;
}

/** 기존 시트에 없던 열을 지금 열 끝에 덧붙입니다. 있던 열과 그 순서는 건드리지 않습니다. */
function ensureColumns_(sh, headers) {
  var last = Math.max(1, sh.getLastColumn());
  var row = sh.getRange(1, 1, 1, Math.max(last, headers.length)).getValues()[0];
  var have = {};
  for (var i = 0; i < row.length; i++) {
    var k = String(row[i] || '').trim();
    if (k) have[k] = true;
  }
  var missing = [];
  for (var j = 0; j < headers.length; j++) if (!have[headers[j]]) missing.push(headers[j]);
  if (!missing.length) return sh;
  sh.getRange(1, last + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#f1f3f4');
  return sh;
}

/** 1행 머리말을 읽어 '열 이름 → 0부터 시작하는 열 번호' 지도를 만듭니다. 없는 열은 -1. */
function headerMap_(sh, headers) {
  var width = Math.max(1, sh.getLastColumn(), headers.length);
  var row = sh.getRange(1, 1, 1, width).getValues()[0];
  var map = {};
  for (var i = 0; i < row.length; i++) {
    var k = String(row[i] || '').trim();
    if (k) map[k] = i;
  }
  for (var j = 0; j < headers.length; j++) if (!(headers[j] in map)) map[headers[j]] = -1;
  return map;
}

function cell_(r, map, name) {
  var i = map[name];
  return (i >= 0 && i < r.length) ? r[i] : '';
}

function setup_() {
  var ss = ss_();
  try {
    if (String(ss.getSpreadsheetTimeZone() || '') !== 'Asia/Seoul') ss.setSpreadsheetTimeZone('Asia/Seoul');
  } catch (e) {}
  sheet_(TABS.records, HEADERS);
}

/** 편집기에서 직접 실행해 시트를 준비할 때 사용합니다. */
function setup() {
  setup_();
  return ping_();
}

function ping_() {
  var ss = ss_();
  return {
    ok: true,
    version: BACKEND_VERSION,
    now: new Date().toISOString(),
    sheet: ss.getName(),
    timezone: ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone()
  };
}

/* ------------------------------------------------------------------ 읽기 */

function load_() {
  var ss = ss_();
  var sh = sheet_(TABS.records, HEADERS);
  repairIds_(sh);
  return {
    ok: true,
    version: BACKEND_VERSION,
    now: new Date().toISOString(),
    records: readRecords_(sh)
  };
}

/** id 가 비어 있는 줄(손으로 추가한 줄)에 id 를 채워 넣습니다. 그래야 앱이 같은 줄을 계속 같은 기록으로 봅니다. */
function repairIds_(sh) {
  var map = headerMap_(sh, HEADERS);
  var idCol = map['id'];
  if (idCol < 0 || sh.getLastRow() < 2) return;
  var n = sh.getLastRow() - 1;
  var ids = sh.getRange(2, idCol + 1, n, 1).getValues();
  var changed = false;
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim()) continue;
    ids[i][0] = newId_();
    changed = true;
  }
  if (changed) sh.getRange(2, idCol + 1, n, 1).setValues(ids);
}

function readRecords_(sh) {
  var out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var map = headerMap_(sh, HEADERS);
  var width = Math.max(1, sh.getLastColumn());
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues();
  rows.forEach(function (r) {
    var id = String(cell_(r, map, 'id') || '').trim();
    var title = String(cell_(r, map, 'title') || '').trim();
    if (!id || !title) return;   // 제목 없는 줄(빈 줄·메모 줄)은 기록으로 보지 않습니다
    out.push({
      id: id,
      createdAt: isoText_(cell_(r, map, 'createdAt')),
      updatedAt: isoText_(cell_(r, map, 'updatedAt')),
      category: String(cell_(r, map, 'category') || '').trim() || '기타',
      title: title,
      situation: String(cell_(r, map, 'situation') || '').trim(),
      options: optionsFrom_(cell_(r, map, 'optionsJson')),
      chosenOption: String(cell_(r, map, 'chosenOption') || '').trim(),
      reason: String(cell_(r, map, 'reason') || '').trim(),
      outcome: String(cell_(r, map, 'outcome') || '').trim(),
      outcomeDate: dateText_(cell_(r, map, 'outcomeDate')),
      tags: String(cell_(r, map, 'tags') || '').trim(),
      status: String(cell_(r, map, 'status') || '').trim() || '고민 중'
    });
  });
  return out;
}

/* ------------------------------------------------------------------ 저장/삭제 */

function saveRecord_(req) {
  var rec = req.record || req;
  if (!rec || typeof rec !== 'object') return { ok: false, error: '기록이 없습니다.' };
  var title = String(rec.title || '').trim();
  if (!title) return { ok: false, error: '제목(title)이 없습니다.' };
  var sh = sheet_(TABS.records, HEADERS);
  var map = headerMap_(sh, HEADERS);
  var width = recordWidth_(map);
  var id = String(rec.id || '').trim();
  var row = 0;
  if (id) row = findRow_(sh, id, map);
  else id = newId_();

  var values = recordRow_(rec, map, width, id);
  if (row > 0) {
    sh.getRange(row, 1, 1, width).setValues([values]);
  } else {
    if (sh.getLastRow() >= MAX_RECORDS + 1) return { ok: false, error: '기록이 너무 많습니다(최대 ' + MAX_RECORDS + '건).' };
    sh.getRange(sh.getLastRow() + 1, 1, 1, width).setValues([values]);
  }
  return { ok: true, id: id, updated: row > 0 };
}

function saveRecords_(req) {
  var list = req.records;
  if (!Array.isArray(list) || !list.length) {
    return { ok: false, error: '저장할 기록이 없습니다. 빈 요청으로는 시트를 바꾸지 않습니다.' };
  }
  if (list.length > MAX_BATCH) return { ok: false, error: '한 번에 ' + MAX_BATCH + '건까지만 저장할 수 있습니다.' };

  var valid = list.filter(function (rec) {
    return rec && typeof rec === 'object' && String(rec.title || '').trim();
  });
  if (!valid.length) {
    return { ok: false, error: '제목이 있는 기록이 하나도 없습니다. 빈 요청으로는 시트를 바꾸지 않습니다.' };
  }

  var sh = sheet_(TABS.records, HEADERS);
  var map = headerMap_(sh, HEADERS);
  var width = recordWidth_(map);
  var added = 0, updated = 0, skipped = list.length - valid.length;
  var index = {};
  if (map['id'] >= 0 && sh.getLastRow() >= 2) {
    var ids = sh.getRange(2, map['id'] + 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      var k = String(ids[i][0] || '').trim();
      if (k) index[k] = i;
    }
  }
  var rows = [];
  valid.forEach(function (rec) {
    var id = String(rec.id || '').trim() || newId_();
    var values = recordRow_(rec, map, width, id);
    var at = index[id];
    if (typeof at === 'number') {
      sh.getRange(at + 2, 1, 1, width).setValues([values]);
      updated++;
    } else {
      rows.push(values);
      added++;
    }
  });
  if (rows.length) {
    if (sh.getLastRow() + rows.length > MAX_RECORDS + 1) return { ok: false, error: '기록이 너무 많습니다(최대 ' + MAX_RECORDS + '건).' };
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, width).setValues(rows);
  }
  return { ok: true, added: added, updated: updated, skipped: skipped };
}

function deleteRecord_(req) {
  var id = String(req.id || (req.record && req.record.id) || '').trim();
  if (!id) return { ok: false, error: '삭제할 기록 id가 없습니다.' };
  var sh = sheet_(TABS.records, HEADERS);
  var map = headerMap_(sh, HEADERS);
  var row = findRow_(sh, id, map);
  if (row > 0) sh.deleteRow(row);
  return { ok: true, id: id, deleted: row > 0 };
}

function recordRow_(rec, map, width, id) {
  var values = new Array(width);
  for (var i = 0; i < width; i++) values[i] = '';
  function put(name, v) { var i = map[name]; if (i >= 0 && i < width) values[i] = v; }
  var now = new Date().toISOString();
  var cat = String(rec.category || '기타').trim();
  if (CATEGORIES.indexOf(cat) < 0) cat = '기타';
  var status = String(rec.status || '고민 중').trim();
  if (STATUSES.indexOf(status) < 0) status = '고민 중';
  put('id', String(id || ''));
  put('createdAt', isoText_(rec.createdAt) || now);
  put('updatedAt', now);
  put('category', cat);
  put('title', String(rec.title || '').slice(0, 200));
  put('situation', String(rec.situation || '').slice(0, 4000));
  put('optionsJson', optionsTo_(rec.options));
  put('chosenOption', String(rec.chosenOption || '').slice(0, 200));
  put('reason', String(rec.reason || '').slice(0, 4000));
  put('outcome', String(rec.outcome || '').slice(0, 4000));
  put('outcomeDate', dateText_(rec.outcomeDate));
  put('tags', tagsTo_(rec.tags));
  put('status', status);
  return values;
}

function recordWidth_(map) {
  var w = 1;
  for (var i = 0; i < HEADERS.length; i++) {
    var idx = map[HEADERS[i]];
    if (idx >= 0) w = Math.max(w, idx + 1);
  }
  return w;
}

function findRow_(sh, id, map) {
  if (map['id'] < 0 || sh.getLastRow() < 2) return 0;
  var n = sh.getLastRow() - 1;
  var ids = sh.getRange(2, map['id'] + 1, n, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === String(id)) return i + 2;
  }
  return 0;
}

/* ------------------------------------------------------------------ 값 다루기 */

/** 앱이 보낸 선택지 배열을 JSON 문자열로. 잘못된 값은 빈 배열. */
function optionsTo_(v) {
  var list = [];
  if (Array.isArray(v)) list = v;
  else if (typeof v === 'string' && v.trim()) {
    try { list = JSON.parse(v); } catch (e) { list = []; }
  }
  if (!Array.isArray(list)) list = [];
  var out = [];
  list.slice(0, 30).forEach(function (o) {
    if (!o || typeof o !== 'object') return;
    var name = String(o.name || o.option || '').trim();
    var pros = String(o.pros || '').trim();
    var cons = String(o.cons || '').trim();
    var cond = String(o.condition || '').trim();
    if (!name && !pros && !cons && !cond) return;
    out.push({
      name: name.slice(0, 120),
      pros: pros.slice(0, 1000),
      cons: cons.slice(0, 1000),
      condition: cond.slice(0, 500),
      recommended: o.recommended === true || String(o.recommended) === 'true' || String(o.recommended) === '1'
    });
  });
  return out.length ? JSON.stringify(out) : '';
}

function optionsFrom_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return [];
  var list = null;
  try { list = JSON.parse(s); } catch (e) { list = null; }
  if (!Array.isArray(list)) return [];
  return list.filter(function (o) { return o && typeof o === 'object'; }).map(function (o) {
    return {
      name: String(o.name || '').slice(0, 120),
      pros: String(o.pros || '').slice(0, 1000),
      cons: String(o.cons || '').slice(0, 1000),
      condition: String(o.condition || '').slice(0, 500),
      recommended: o.recommended === true
    };
  });
}

/** 태그는 쉼표로 구분한 한 줄로 저장합니다. 배열로 와도 받습니다. */
function tagsTo_(v) {
  var arr;
  if (Array.isArray(v)) arr = v;
  else arr = String(v == null ? '' : v).split(/[,，#\n]/);
  var out = [], seen = {};
  arr.forEach(function (t) {
    var s = String(t == null ? '' : t).trim().replace(/^#+/, '');
    if (!s || seen[s]) return;
    seen[s] = true;
    out.push(s.slice(0, 40));
  });
  return out.slice(0, 20).join(', ');
}

/* ------------------------------------------------------------------ 작은 도구 */

function newId_() {
  return 'dl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function tz_() {
  return Session.getScriptTimeZone() || 'Asia/Seoul';
}

/** 날짜 칸 → 'YYYY-MM-DD'. 시트가 날짜 값으로 바꿔 둔 경우도 있어 날짜 타입을 따로 살립니다. */
function dateText_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var s = String(v).trim();
  var m = s.match(/(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return s.slice(0, 10);
}

/** ISO 문자열 칸. 시트가 날짜 값으로 바꿔 둔 경우도 ISO 로 돌려줍니다. */
function isoText_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return new Date(v.getTime()).toISOString();
  return String(v).trim();
}
