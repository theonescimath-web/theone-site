/**
 * 더원 수학·과학학원 홈페이지 — 접수 서버 (Google Apps Script 웹 앱)
 *
 * 홈페이지(theonemathsci.com)의 상담 신청서·관리 화면(admin.html)이 이 웹 앱 주소로 POST 합니다.
 * 비밀번호·시트 ID·알림 메일은 코드에 적지 않고 「스크립트 속성」에서 읽습니다.
 *   ADMIN_PW     관리 화면 비밀번호 (원장님이 직접 넣음, 필수)
 *   SHEET_ID     접수 시트 ID (비워 두면 처음 접수 때 「더원 홈페이지 접수」 시트를 새로 만들고 여기에 적어 둠)
 *   NOTIFY_EMAIL 접수 알림 받을 메일 (비워 두면 theonescimath@gmail.com)
 * 설치 방법: 같은 폴더 설치.md
 */

var DEFAULT_EMAIL = 'theonescimath@gmail.com';
var SHEET_CONSULT = '상담신청';
var HEAD_CONSULT = ['접수 시각', '종류', '캠퍼스', '학생', '학교', '학년', '연락처', '희망 시간', '문의',
                    '설명회', '참석 인원', '상태', '메모', 'ID'];
var TYPE_LABEL = { consult: '수강 상담', level: '레벨 테스트', seminar: '설명회 예약' };
var STATUS = ['연락 전', '연락 완료', '등록'];

/* ── 들어오는 길 ─────────────────────────────── */
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(body.action || 'apply');
    if (action === 'apply') return out_(apply_(body));
    // 아래는 관리 화면 전용 — 비밀번호가 맞을 때만
    if (!checkPw_(body.pw)) return out_({ ok: false, error: 'auth' });
    if (action === 'login') return out_({ ok: true });
    if (action === 'list') return out_(list_());
    if (action === 'update') return out_(update_(body));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: 'server' });
  }
}

function doGet(e) {
  return out_({ ok: true, service: 'theone-site' });
}

/* ── 상담 신청 ───────────────────────────────── */
function apply_(b) {
  // 숨은 함정 칸(website)이 차 있으면 스팸 — 성공한 척하고 버림
  if (str_(b.website, 200)) return { ok: true };
  var type = TYPE_LABEL[b.type] ? b.type : 'consult';
  var d = {
    type: TYPE_LABEL[type],
    campus: str_(b.campus, 20) || '울산',
    student: str_(b.student, 40),
    school: str_(b.school, 60),
    grade: str_(b.grade, 20),
    tel: str_(b.tel, 30),
    hope: str_(b.hope, 100),
    memo: str_(b.memo, 2000),
    seminar: type === 'seminar' ? str_(b.seminar, 120) : '',
    people: type === 'seminar' ? Math.max(1, Math.min(9, parseInt(b.people, 10) || 1)) : ''
  };
  if (!d.student || !d.grade || !d.tel || b.agree !== true) return { ok: false, error: 'missing' };
  if (!/^[0-9+\-\s()]{8,20}$/.test(d.tel)) return { ok: false, error: 'tel' };
  if (type === 'seminar' && !d.seminar) return { ok: false, error: 'seminar' };

  var id = Utilities.getUuid().slice(0, 8);
  var now = new Date();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sheet_(SHEET_CONSULT, HEAD_CONSULT).appendRow([
      now, d.type, d.campus, cell_(d.student), cell_(d.school), cell_(d.grade), cell_(d.tel), cell_(d.hope),
      cell_(d.memo), cell_(d.seminar), d.people, STATUS[0], '', id]);
  } finally { lock.releaseLock(); }

  try {
    MailApp.sendEmail({
      to: prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL,
      subject: '[홈페이지] ' + d.type + ' 신청 — ' + d.student + ' (' + d.grade + ')',
      body: [
        '홈페이지에서 새 신청이 들어왔습니다.', '',
        '종류: ' + d.type + (d.seminar ? ' · ' + d.seminar + ' · ' + d.people + '명' : ''),
        '캠퍼스: ' + d.campus,
        '학생: ' + d.student + ' · ' + d.school + ' · ' + d.grade,
        '연락처: ' + d.tel,
        '희망 시간: ' + (d.hope || '-'),
        '문의: ' + (d.memo || '-'), '',
        '접수 시각: ' + Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd HH:mm'),
        '관리 화면: https://theonemathsci.com/admin.html'
      ].join('\n')
    });
  } catch (err) { console.error('mail', err); }
  return { ok: true, id: id };
}

/* ── 관리: 목록·상태 바꾸기 ───────────────────── */
function list_() {
  var sh = sheet_(SHEET_CONSULT, HEAD_CONSULT);
  var rows = readRows_(sh, HEAD_CONSULT).map(function (r) {
    return { id: r['ID'], at: fmt_(r['접수 시각']), type: r['종류'], campus: r['캠퍼스'], student: r['학생'],
             school: r['학교'], grade: r['학년'], tel: r['연락처'], hope: r['희망 시간'], memo: r['문의'],
             seminar: r['설명회'], people: r['참석 인원'], status: r['상태'], note: r['메모'] };
  });
  rows.reverse(); // 새 것 먼저
  return { ok: true, rows: rows, status: STATUS };
}

function update_(b) {
  var id = str_(b.id, 20);
  if (!id) return { ok: false, error: 'id' };
  var sh = sheet_(SHEET_CONSULT, HEAD_CONSULT);
  var col = colIndex_(HEAD_CONSULT);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var r = findRow_(sh, col['ID'], id);
    if (!r) return { ok: false, error: 'not found' };
    if (b.status !== undefined) {
      if (STATUS.indexOf(b.status) < 0) return { ok: false, error: 'status' };
      sh.getRange(r, col['상태'] + 1).setValue(b.status);
    }
    if (b.note !== undefined) sh.getRange(r, col['메모'] + 1).setValue(cell_(str_(b.note, 1000)));
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/* ── 도우미 ──────────────────────────────────── */
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function checkPw_(pw) {
  var real = prop_('ADMIN_PW');
  if (!real || typeof pw !== 'string' || !pw) return false;
  if (pw.length !== real.length) return false;
  var diff = 0;
  for (var i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ pw.charCodeAt(i);
  return diff === 0;
}
function str_(v, max) { return (v === undefined || v === null) ? '' : String(v).trim().slice(0, max || 500); }
// 시트 수식으로 읽히지 않게(=, +, -, @ 로 시작하면 앞에 ' )
function cell_(v) { v = String(v === undefined || v === null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function fmt_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(v || '');
}
function book_() {
  var id = prop_('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var ss = SpreadsheetApp.create('더원 홈페이지 접수');
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  return ss;
}
// 탭이 없으면 만들고, 머리줄이 없으면 씀
function sheet_(name, head) {
  var ss = book_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    var first = ss.getSheets()[0];
    if (first.getName() === 'Sheet1' || first.getName() === '시트1') {
      if (first.getLastRow() === 0) ss.deleteSheet(first);
    }
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(head);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
  }
  return sh;
}
function colIndex_(head) { var m = {}; head.forEach(function (h, i) { m[h] = i; }); return m; }
function readRows_(sh, head) {
  var n = sh.getLastRow();
  if (n < 2) return [];
  var vals = sh.getRange(2, 1, n - 1, head.length).getValues();
  return vals.map(function (row) { var o = {}; head.forEach(function (h, i) { o[h] = row[i]; }); return o; });
}
function findRow_(sh, colIdx, id) {
  var n = sh.getLastRow();
  if (n < 2) return 0;
  var ids = sh.getRange(2, colIdx + 1, n - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}

/* 설치 직후 한 번 실행(편집기에서 ▶ 실행): 권한 승인 + 시트·머리줄 만들기 */
function setup() {
  sheet_(SHEET_CONSULT, HEAD_CONSULT);
  console.log('시트: ' + book_().getUrl());
  console.log('알림 메일: ' + (prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL));
  console.log('비밀번호 속성: ' + (prop_('ADMIN_PW') ? '있음' : '없음 — 스크립트 속성에 ADMIN_PW 를 넣어 주세요'));
}
