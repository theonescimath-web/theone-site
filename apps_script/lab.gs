/**
 * 겨울 탐구 실험 선착순 신청 (lab-apply.html) — 12-23
 * 정원 · 여는 시각 · 한 학생 한도 · 중복은 모두 여기(서버)에서 막는다. 화면 값은 믿지 않는다.
 *   LAB_SHEET_ID  신청 시트(비공개) · LAB_TEST_ID 시험용 시트 · LAB_TEST_KEY 시험 열쇠 — labSetup_run 이 만들어 넣음
 * 신청 시트에서 「상태」 를 「취소」 로 바꾸거나 줄을 지우면 자리가 다시 난다.
 * 화면으로 나가는 것은 남은 자리 숫자와 그 신청의 결과뿐. 명단 · 이름 · 번호는 내보내지 않는다.
 */
var LAB_TOPICS = [
  ['밀도와 부력', '1월 20일(수)~22일(금) 12:30~2:30'], ['역학적 에너지', '1월 20일(수)~22일(금) 3:00~5:00'],
  ['빛의 간섭과 회절', '1월 24일(일)~26일(화) 12:30~2:30'], ['중화 적정', '1월 24일(일)~26일(화) 3:00~5:00'],
  ['전기저항', '1월 27일(수)~29일(금) 12:30~2:30'], ['영양소 검출과 소화', '1월 27일(수)~29일(금) 3:00~5:00'],
  ['산화·환원', '2월 10일(수)~12일(금) 12:30~2:30'], ['자유낙하', '2월 10일(수)~12일(금) 3:00~5:00'],
  ['카탈레이스의 활성', '2월 14일(일)~16일(화) 12:30~2:30'], ['축전기의 충전과 방전', '2월 14일(일)~16일(화) 3:00~5:00'],
  ['열대류', '2월 17일(수)~19일(금) 12:30~2:30'], ['비열', '2월 17일(수)~19일(금) 3:00~5:00'],
  ['어는점 내림', '2월 21일(일)~23일(화) 12:30~2:30'], ['식물 세포의 크기와 원형질 분리', '2월 21일(일)~23일(화) 3:00~5:00'],
  ['기체의 분자량', '2월 24일(수)~26일(금) 12:30~2:30'], ['전기 영동', '2월 24일(수)~26일(금) 3:00~5:00']
];
var LAB_HEAD = ['접수 시각', '상태', '확인', '이름', '학교', '학년', '학부모 휴대폰', '주제번호', '주제', '수업 날짜', '신청ID', '학생코드', '메모'];
var LAB_TAB = '신청', LAB_CONF = '설정', LAB_TROSTER = '시험명단';
var LAB_OPEN_DEFAULT = '2026-12-24 12:00:00';
var LAB_TEST_END = '2026-12-24 11:50:00';           // 이때부터 시험 길은 닫힘(여는 시각에 방해되지 않게)
var LAB_GRADES = ['초6', '중1', '중2', '중3'];
var LAB_CONF_ROWS = [
  ['여는 시각', LAB_OPEN_DEFAULT, '한국 시각. 이보다 이르면 서버가 받지 않음'],
  ['정원', 4, '주제마다'], ['한 학생 한도', 2, '한 학생이 고를 수 있는 주제 수'],
  ['받기', '예', '「아니오」 로 바꾸면 30초 안에 모두 닫힘'],
  ['대기 학생', '받음', '학생 명단에 「대기」 로 적힌 학생. 「안 받음」 이면 접수하지 않음'],
  ['수강료 안내', '', '화면에 그대로 보이는 글. 비우면 안 보임'], ['결제 안내', '', '화면에 그대로 보이는 글. 비우면 안 보임']
];

function labTime_(v) {   // 시트가 날짜로 바꿔 놓아도, 글자로 있어도 읽음. 못 읽으면 기본 여는 시각
  if (v instanceof Date) return v.getTime();
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(v || '').trim());
  if (!m) { if (v !== LAB_OPEN_DEFAULT) console.error('lab: 여는 시각을 못 읽음'); return labTime_(LAB_OPEN_DEFAULT); }
  return Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 9, +m[5], +(m[6] || 0));
}
// 이 요청이 실제인지 시험인지. 시험 열쇠가 틀리면 null
function labCtx_(t) {
  if (!t) { var id = prop_('LAB_SHEET_ID'); return id ? { id: id, k: 'lab:', test: false } : null; }
  var key = prop_('LAB_TEST_KEY');
  if (!key || String(t) !== key || Date.now() >= labTime_(LAB_TEST_END)) return null;
  return { id: prop_('LAB_TEST_ID'), k: 'labT:', test: true };
}
function labBook_(c) { return c.book || (c.book = SpreadsheetApp.openById(c.id)); }
function labConf_(c, fresh) {
  var cache = CacheService.getScriptCache(), s = fresh ? null : cache.get(c.k + 'conf');
  if (s) return JSON.parse(s);
  var m = {}, sh = labBook_(c).getSheetByName(LAB_CONF);
  sh.getRange(1, 1, Math.max(1, sh.getLastRow()), 2).getValues().forEach(function (r) { m[String(r[0]).trim()] = r[1]; });
  var n = function (v, d) { v = parseInt(v, 10); return v >= 0 ? v : d; };
  var o = { openAt: labTime_(m['여는 시각']), cap: n(m['정원'], 4), max: n(m['한 학생 한도'], 2), on: String(m['받기']).trim() === '예',
    wait: String(m['대기 학생']).trim() !== '안 받음', fee: str_(m['수강료 안내'], 200), pay: str_(m['결제 안내'], 300) };
  cache.put(c.k + 'conf', JSON.stringify(o), 30);
  return o;
}
function labRows_(c) {
  var sh = labBook_(c).getSheetByName(LAB_TAB), n = sh.getLastRow();
  c.sh = sh; c.last = Math.max(1, n);
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, LAB_HEAD.length).getValues().map(function (r) {
    return { off: /취소/.test(String(r[1])), name: labName_(r[3]), school: pSchool_(r[4]), grade: pGrade_(r[5]), tel: pTel_(r[6]), t: parseInt(r[7], 10) || 0, id: String(r[10]), code: String(r[11] || '') };
  }).filter(function (r) { return r.t && !r.off; });   // 상태가 비었거나 다른 글이면 자리를 차지한 것으로 봄(넘치지 않는 쪽)
}
function labLeft_(rows, cap) {
  var left = LAB_TOPICS.map(function () { return cap; });
  rows.forEach(function (r) { if (left[r.t - 1] !== undefined) left[r.t - 1]--; });
  return left.map(function (x) { return Math.max(0, x); });
}
function labName_(v) { return String(v || '').replace(/\(.*?\)/g, '').replace(/\s+/g, '').replace(/[A-Za-z0-9]+$/, function (m, i) { return i ? '' : m; }); }

/* ── 남은 자리(GET) : 숫자만. 몰려도 시트는 10초에 한 번만 읽음 ── */
function labStatus_(p) {
  var c = labCtx_(p && p.t); if (!c) return { ok: false, error: 'closed' };
  var conf = labConf_(c), now = Date.now(), o = { ok: true, now: now, openAt: conf.openAt, on: conf.on, open: conf.on && now >= conf.openAt };
  if (!o.open) { labRoster_(c); o.now = Date.now(); return o; }          // 열기 전에 명단을 미리 데워 둠. 주제와 자리는 안 보냄
  var cache = CacheService.getScriptCache(), s = cache.get(c.k + 'left'), v = s ? JSON.parse(s) : null;
  if (!v || now - v.at > 10000) {
    if (!v || !cache.get(c.k + 'ref')) {
      cache.put(c.k + 'ref', '1', 10);
      var fresh = { at: now, left: labLeft_(labRows_(c), conf.cap) }, s2 = cache.get(c.k + 'left'), v2 = s2 ? JSON.parse(s2) : null;
      if (v2 && v2.at > now) v = v2;                                      // 그사이 접수가 더 새 값을 적었으면 그것을 씀
      else { v = fresh; cache.put(c.k + 'left', JSON.stringify(v), 600); }
    }
  }
  o.left = v.left; o.cap = conf.cap; o.max = conf.max; o.fee = conf.fee; o.pay = conf.pay; o.now = Date.now();
  return o;
}

/* ── 재원 명단(서버 안에서만) : [이름, 학교, 학년, 번호해시 앞 16자, 코드, 재원 1/대기·휴원 0] ── */
function labRoster_(c, fresh) {
  var cache = CacheService.getScriptCache(), k = c.k + 'ros';
  if (!fresh) { var n = cache.get(k); if (n) { var ks = []; for (var i = 0; i < +n; i++) ks.push(k + i); var g = cache.getAll(ks), all = '';
    if (ks.every(function (x) { return g[x] !== undefined && g[x] !== null ? (all += g[x], true) : false; })) return JSON.parse(all); } }
  var rows;
  if (c.test) rows = pRows_(labBook_(c).getSheetByName(LAB_TROSTER));
  else { var sh = SpreadsheetApp.openById(prop_('PARENT_SHEET_ID')).getSheetByName('학생'); rows = pRows_(sh); }
  var out = [];
  rows.forEach(function (r) {
    var st = String(r['상태'] || '').trim(), live = pIn_(r);
    if (!live && !/대기|휴원/.test(st)) return;
    out.push([labName_(r['표시이름']), pSchool_(r['학교']), pGradeNow_(r['학년']), String(r['보호자번호해시'] || '').slice(0, 16), String(r['학생코드'] || ''), live ? 1 : 0]);
  });
  var s = JSON.stringify(out), put = {}, m = 0;
  for (var j = 0; j < s.length; j += 25000) put[k + (m++)] = s.slice(j, j + 25000);
  put[k] = String(m); cache.putAll(put, 1200);
  return out;
}
// 이름이 명단에 없으면 null. 번호 · 학교가 다르면 접수하되 확인할 것으로 적음
function labWho_(ros, d, conf) {
  var h = pHash_('t:' + d.tel).slice(0, 16), sc = pSchool_(d.school), best = -1, hit = [];
  ros.forEach(function (r) {
    if (r[0] !== d.key || (!r[5] && !conf.wait)) return;
    var p = (r[3] && r[3] === h ? 4 : 0) + (r[1] && r[1] === sc ? 2 : 0) + (r[2] === d.grade ? 1 : 0);
    if (p > best) { best = p; hit = [r]; } else if (p === best) hit.push(r);
  });
  if (!hit.length) return null;
  var f = [];
  if (best < 4) f.push('번호 확인');
  if (!(best & 2)) f.push('학교 확인');
  if (!hit[0][5]) f.push('명단에 대기');
  if (hit.length > 1) f.push('같은 이름 여럿');
  return { code: hit.length === 1 && best >= 2 ? hit[0][4] : '', flag: f.join(' · ') };
}
function labSame_(r, d, code) {
  if (r.code && code) return r.code === code;
  return r.name === d.key && (r.tel === d.tel || (r.school === pSchool_(d.school) && r.grade === d.grade));
}

/* ── 신청(POST) ── */
function lab_(action, b) {
  var c = labCtx_(b.t); if (!c) return { ok: false, error: 'closed' };
  if (action === 'lab_test') return c.test ? labTest_(c, b) : { ok: false, error: 'closed' };
  if (action !== 'lab_apply') return { ok: false, error: 'unknown action' };
  var t0 = Date.now(), conf = labConf_(c);
  if (!conf.on) return { ok: false, error: 'closed' };
  if (t0 < conf.openAt) return { ok: false, error: 'early', now: t0, openAt: conf.openAt };
  if (str_(b.website, 50)) return { ok: false, error: 'bad' };
  var clean = function (v, n) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : ''; };
  var d = { name: clean(b.name, 20), school: clean(b.school, 30), grade: clean(b.grade, 4), tel: pTel_(clean(b.tel, 20)), id: clean(b.id, 40), topics: [] };
  d.key = labName_(d.name);
  (Array.isArray(b.topics) ? b.topics.slice(0, 20) : []).forEach(function (x) { if (typeof x === 'number' && x % 1 === 0 && LAB_TOPICS[x - 1] && d.topics.indexOf(x) < 0) d.topics.push(x); });
  if (!/^[가-힣A-Za-z ]{2,20}$/.test(d.name)) return { ok: false, error: 'name' };
  if (d.school.length < 2 || !/[가-힣A-Za-z]/.test(d.school)) return { ok: false, error: 'school' };
  if (LAB_GRADES.indexOf(d.grade) < 0) return { ok: false, error: 'grade' };
  if (!/^01[016789]\d{7,8}$/.test(d.tel)) return { ok: false, error: 'tel' };
  if (!d.topics.length) return { ok: false, error: 'topics' };
  if (d.topics.length > conf.max) return { ok: false, error: 'max', max: conf.max };
  if (b.agree !== true) return { ok: false, error: 'agree' };
  if (!/^[\w-]{16,40}$/.test(d.id)) return { ok: false, error: 'bad' };

  var cache = CacheService.getScriptCache(), rk = c.k + 'r:' + d.id, sig = pHash_([d.key, d.school, d.grade, d.tel, d.topics.join(',')].join('|')).slice(0, 24);
  var again = function () { var s = cache.get(rk); if (!s) return null; s = JSON.parse(s); return s.sig === sig ? s.out : null; };
  var prev = again(); if (prev) return prev;                              // 같은 요청이 다시 온 것 → 같은 결과
  var fk = c.k + 'f:' + pHash_('t:' + d.tel).slice(0, 16), fails = parseInt(cache.get(fk), 10) || 0;
  if (fails >= 8) return { ok: false, error: 'roster' };
  var who = labWho_(labRoster_(c), d, conf) || labWho_(labRoster_(c, true), d, conf);   // 캐시에 없으면 명단을 한 번 더 새로 읽고 판단
  if (!who) { cache.put(fk, String(fails + 1), 600); return { ok: false, error: 'roster' }; }
  labBook_(c);

  var lock = LockService.getScriptLock(), got = false;
  for (var i = 0; i < 6 && !got; i++) got = lock.tryLock(7000);
  if (!got) return { ok: false, error: 'busy' };                          // 화면이 같은 신청ID 로 스스로 다시 보냄
  var t1 = Date.now(), out;
  try {
    prev = again(); if (prev) return prev;
    var rows = labRows_(c), left = labLeft_(rows, conf.cap), mine = rows.filter(function (r) { return labSame_(r, d, who.code); }), n = mine.length, add = [];
    var res = d.topics.map(function (t) {
      var have = mine.filter(function (r) { return r.t === t; })[0];
      if (have) return { t: t, r: have.id === d.id ? 'ok' : 'dup' };
      if (left[t - 1] <= 0) return { t: t, r: 'full' };
      if (n >= conf.max) return { t: t, r: 'limit' };
      n++; left[t - 1]--; add.push(t); return { t: t, r: 'ok' };
    });
    if (add.length) {
      var at = "'" + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss.SSS'), q = function (v) { return "'" + v; };
      var tel = d.tel.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
      c.sh.getRange(c.last + 1, 1, add.length, LAB_HEAD.length).setValues(add.map(function (t) {
        return [at, '접수', who.flag, q(d.name), q(d.school), q(d.grade), q(tel), t, LAB_TOPICS[t - 1][0], LAB_TOPICS[t - 1][1], q(d.id), q(who.code), '']; }));
      SpreadsheetApp.flush();
    }
    out = { ok: true, res: res, left: left, max: conf.max };
    var p = {}; p[rk] = JSON.stringify({ sig: sig, out: out }); p[c.k + 'left'] = JSON.stringify({ at: Date.now(), left: left });
    cache.putAll(p, 3600);
  } finally { lock.releaseLock(); }
  console.log('lab_apply 기다림 ' + (t1 - t0) + 'ms · 잠금 안 ' + (Date.now() - t1) + 'ms · ' + out.res.map(function (x) { return x.t + x.r; }).join(' '));
  if (c.test) { out = JSON.parse(JSON.stringify(out)); out.ms = [t1 - t0, Date.now() - t1]; }
  return out;
}

/* ── 시험용 시트만(시험 열쇠가 있을 때) ── */
function labTestNames_() { var a = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노도로모보소오조초코토'; return a.split('').map(function (x) { return '견본' + x; }); }
function labTest_(c, b) {
  var cache = CacheService.getScriptCache(), bk = labBook_(c), sh = bk.getSheetByName(LAB_TAB);
  if (b.do === 'reset') {
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, LAB_HEAD.length).clearContent();
    var cf = bk.getSheetByName(LAB_CONF);
    cf.getRange(1, 2).setValue("'" + (b.openAt || '2026-12-23 00:00:00'));
    cf.getRange(2, 2, 3, 1).setValues([[4], [2], [b.on === false ? '아니오' : '예']]);
    SpreadsheetApp.flush();
    cache.removeAll(['conf', 'left', 'ref', 'ros'].map(function (x) { return c.k + x; }));
    return { ok: true };
  }
  if (b.do === 'dump') return { ok: true, rows: sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, LAB_HEAD.length).getValues() };
  if (b.do === 'cancel') { sh.getRange(1 + (parseInt(b.row, 10) || 1), 2).setValue('취소'); SpreadsheetApp.flush(); return { ok: true }; }
  if (b.do === 'on') { bk.getSheetByName(LAB_CONF).getRange(4, 2).setValue(b.v ? '예' : '아니오'); SpreadsheetApp.flush(); return { ok: true }; }
  return { ok: false, error: 'bad' };
}

/* ── 편집기에서 한 번 : 시트 둘 만들기(이미 있으면 그대로 둠) ── */
function labSetup_run() {
  var P = PropertiesService.getScriptProperties();
  [['LAB_SHEET_ID', '겨울 탐구 실험 신청 2027'], ['LAB_TEST_ID', '[시험용] 겨울 탐구 실험 신청']].forEach(function (x, i) {
    if (P.getProperty(x[0])) { console.log(x[1] + ' 이미 있음'); return; }
    var ss = SpreadsheetApp.create(x[1]); ss.setSpreadsheetTimeZone('Asia/Seoul');
    var a = ss.getSheets()[0]; a.setName(LAB_TAB); a.appendRow(LAB_HEAD); a.setFrozenRows(1); a.getRange(1, 1, 1, LAB_HEAD.length).setFontWeight('bold');
    var s = ss.insertSheet(LAB_CONF); s.getRange(1, 1, LAB_CONF_ROWS.length, 3).setValues(LAB_CONF_ROWS.map(function (r) { return [r[0], r[0] === '여는 시각' ? "'" + r[1] : r[1], r[2]]; }));
    if (i) { var t = ss.insertSheet(LAB_TROSTER); t.appendRow(['학생코드', '표시이름', '학교', '학년', '보호자번호해시', '상태']);
      t.getRange(2, 1, 40, 6).setValues(labTestNames_().map(function (n, k) { return ['T' + (k + 1), n, '견본중학교', '중' + (k % 3 + 1), pHash_('t:0100000' + ('000' + (k + 1)).slice(-4)), k === 39 ? '퇴원' : k === 38 ? '대기' : '수강']; })); }
    P.setProperty(x[0], ss.getId()); console.log(x[1] + ' 만듦');
  });
  if (!P.getProperty('LAB_TEST_KEY')) P.setProperty('LAB_TEST_KEY', Utilities.getUuid().replace(/-/g, ''));
  labCheck_run();
}
/* 열기 전 점검 — 수만 찍음(이름 · 번호 안 찍음) */
function labCheck_run() {
  var c = labCtx_(''), conf = labConf_(c, true), ros = labRoster_(c, true), n = labRows_(c).length, g = {}, nm = {};
  ros.forEach(function (r) { g[r[2]] = (g[r[2]] || 0) + 1; var k = r[0]; nm[k] = (nm[k] || 0) + 1; });
  var mid = ros.filter(function (r) { return LAB_GRADES.indexOf(r[2]) >= 0; });
  console.log('신청 ' + n + '줄 · 여는 시각 ' + Utilities.formatDate(new Date(conf.openAt), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') + ' · 정원 ' + conf.cap + ' · 한도 ' + conf.max + ' · 받기 ' + conf.on + ' · 시간대 ' + labBook_(c).getSpreadsheetTimeZone());
  console.log('명단 ' + ros.length + ' (재원 ' + ros.filter(function (r) { return r[5]; }).length + ') · 초6~중3 ' + mid.length + ' · 그중 번호 없음 ' + mid.filter(function (r) { return !r[3]; }).length + ' · 학교 없음 ' + mid.filter(function (r) { return !r[1]; }).length
    + ' · 이름 꼴 이상 ' + mid.filter(function (r) { return !/^[가-힣]{2,5}$/.test(r[0]); }).length + ' · 같은 이름 ' + mid.filter(function (r) { return nm[r[0]] > 1; }).length + ' · 학년 ' + JSON.stringify(g));
}
/* 시험용 시트 주소와 열쇠 — 로그로만 */
function labTestInfo_run() { console.log('t=' + prop_('LAB_TEST_KEY') + '\n시험 ' + prop_('LAB_TEST_ID') + '\n실제 ' + prop_('LAB_SHEET_ID')); }
/* 수강료 · 결제 안내 글 넣기 */
function labText_run() {
  ['LAB_SHEET_ID', 'LAB_TEST_ID'].forEach(function (k) {
    var sh = SpreadsheetApp.openById(prop_(k)).getSheetByName(LAB_CONF);
    if (sh.getRange(6, 1).getValue() !== '수강료 안내' || sh.getRange(7, 1).getValue() !== '결제 안내') throw new Error('설정 줄이 다름');
    sh.getRange(6, 2, 2, 1).setValues([['한 주제 30만 원 (2시간씩 3회)'], ['결제는 신청하신 뒤 따로 안내해 드리며, 12월 28일(월)까지 결제해 주시면 확정됩니다.']]);
  });
  labCheck_run();
}
