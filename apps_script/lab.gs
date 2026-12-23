/**
 * 겨울 탐구 실험 선착순 신청 (parent.html 의 「탐구 실험 신청」 · js/lab.js) — 12-23
 * 카카오 로그인이 있어야 함: 로그인한 보호자와 이어진 자녀로만 신청된다. 자녀는 서버가 세션에서 찾고, 이름 · 번호는 요청에서 받지 않는다.
 * 정원 · 여는 시각 · 한 학생 한도 · 중복은 모두 여기(서버)에서 막는다. 화면 값은 믿지 않는다.
 *   LAB_SHEET_ID  신청 시트(비공개) · LAB_TEST_ID 시험용 시트 · LAB_TEST_KEY 시험 열쇠 — labSetup_run 이 만들어 넣음
 * 신청 시트에서 「상태」 를 「취소」 로 바꾸거나 줄을 지우면 자리가 다시 난다.
 * 화면으로 나가는 것은 남은 자리 숫자, 로그인한 보호자의 자녀 이름과 그 자녀의 신청뿐.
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
  ['수강료 안내', '', '화면에 그대로 보이는 글. 비우면 안 보임'], ['결제 안내', '', '화면에 그대로 보이는 글. 비우면 안 보임'],
  ['확인할 학생코드', '', '쉼표로 여럿. 이 학생이 신청하면 접수하되 「확인」 칸에 표시']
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
  var cache = CacheService.getScriptCache(), s = fresh ? null : cache.get(c.k + 'conf2');
  if (s) return JSON.parse(s);
  var m = {}, sh = labBook_(c).getSheetByName(LAB_CONF);
  sh.getRange(1, 1, Math.max(1, sh.getLastRow()), 2).getValues().forEach(function (r) { m[String(r[0]).trim()] = r[1]; });
  var n = function (v, d) { v = parseInt(v, 10); return v >= 0 ? v : d; };
  var o = { openAt: labTime_(m['여는 시각']), cap: n(m['정원'], 4), max: n(m['한 학생 한도'], 2), on: String(m['받기']).trim() === '예',
    wait: String(m['대기 학생']).trim() !== '안 받음', fee: str_(m['수강료 안내'], 200), pay: str_(m['결제 안내'], 300), chk: str_(m['확인할 학생코드'], 300) };
  cache.put(c.k + 'conf2', JSON.stringify(o), 30);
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

/* ── 재원 명단(서버 안에서만) : [맞춤용 이름, 학교, 학년, 번호해시 앞 16자, 코드, 재원 1/대기·휴원 0, 표시이름, 학교 원문, 학년 원문, 보호자번호] ── */
function labRoster_(c, fresh) {
  var cache = CacheService.getScriptCache(), k = c.k + 'ros2';
  if (!fresh) { var n = cache.get(k); if (n) { var ks = []; for (var i = 0; i < +n; i++) ks.push(k + i); var g = cache.getAll(ks), all = '';
    if (ks.every(function (x) { return g[x] !== undefined && g[x] !== null ? (all += g[x], true) : false; })) return JSON.parse(all); } }
  var rows;
  if (c.test) rows = pRows_(labBook_(c).getSheetByName(LAB_TROSTER));
  else { var sh = SpreadsheetApp.openById(prop_('PARENT_SHEET_ID')).getSheetByName('학생'); rows = pRows_(sh); }
  var out = [];
  rows.forEach(function (r) {
    var st = String(r['상태'] || '').trim(), live = pIn_(r);
    if (!live && !/대기|휴원/.test(st)) return;
    out.push([labName_(r['표시이름']), pSchool_(r['학교']), pGradeNow_(r['학년']), String(r['보호자번호해시'] || '').slice(0, 16), String(r['학생코드'] || ''), live ? 1 : 0, String(r['표시이름'] || ''), String(r['학교'] || ''), String(r['학년'] || ''), pTel_(r['보호자번호'])]);
  });
  var s = JSON.stringify(out), put = {}, m = 0;
  for (var j = 0; j < s.length; j += 25000) put[k + (m++)] = s.slice(j, j + 25000);
  put[k] = String(m); cache.putAll(put, 1200);
  return out;
}
/* ── 누구의 보호자인가: 신청표(lt, 6시간) · 학부모 세션(token) · 가입표(ticket — 카카오가 확인한 번호가 「대기」 학생의 보호자 번호일 때) → 학생코드들 ── */
function labCodes_(c, b, conf) {
  var cache = CacheService.getScriptCache(), hex = function (v) { v = str_(v, 80); return /^[0-9a-f]{64}$/.test(v) ? v : ''; };
  var lt = hex(b.lt), v = lt && cache.get(c.k + 'lt:' + lt);
  if (v) return JSON.parse(v);
  var se = b.token ? pSessionGet_(b.token) : null;                        // 세션의 자녀는 로그인 때 서버가 정한 것
  if (se) return c.test ? labTestKids_(se.k) : se.s;
  var tk = hex(b.ticket), o = tk ? mJ_(cache.get('px_' + tk) || '', null) : null;
  if (!o || !o.k) return null;
  if (c.test) return labTestKids_(o.k);
  return o.t && conf.wait ? labRoster_(c).filter(function (r) { return r[3] && r[3] === o.t.slice(0, 16); }).map(function (r) { return r[4]; }) : [];
}
function labKid_(c, code, conf) {   // 캐시에 없으면 명단을 한 번 더 새로 읽고 판단
  var f = function (ros) { return ros.filter(function (r) { return r[4] === code && (r[5] || conf.wait); })[0]; };
  return f(labRoster_(c)) || f(labRoster_(c, true)) || null;
}
function labMe_(c, b) {
  var conf = labConf_(c), codes = labCodes_(c, b, conf);
  if (!codes) return { ok: false, error: 'session' };
  var kids = codes.map(function (x) { return labKid_(c, x, conf); });
  if (!kids.some(function (x) { return x; })) return { ok: false, error: 'none' };
  var rows = conf.on && Date.now() >= conf.openAt ? labRows_(c) : [];
  var lt = pRandom_(); CacheService.getScriptCache().put(c.k + 'lt:' + lt, JSON.stringify(codes), 21600);
  return { ok: true, lt: lt, kids: kids.map(function (k, i) { return k && { i: i, n: k[6], g: pGradeLabel_(k[7], k[8]), can: LAB_GRADES.indexOf(k[2]) >= 0,
    mine: rows.filter(function (r) { return labSame_(r, labD_(k), k[4]); }).map(function (r) { return r.t; }) }; }).filter(function (x) { return x; }) };
}
function labD_(k) { return { key: k[0], school: k[7], grade: k[2], tel: k[9] }; }
function labSame_(r, d, code) {
  if (r.code && code) return r.code === code;
  return r.name === d.key && ((d.tel && r.tel === d.tel) || (r.school === pSchool_(d.school) && r.grade === d.grade));
}

/* ── 신청(POST) ── */
function lab_(action, b) {
  var c = labCtx_(b.t); if (!c) return { ok: false, error: 'closed' };
  if (action === 'lab_test') return c.test ? labTest_(c, b) : { ok: false, error: 'closed' };
  if (action === 'lab_me') return labMe_(c, b);
  if (action !== 'lab_apply') return { ok: false, error: 'unknown action' };
  var t0 = Date.now(), conf = labConf_(c);
  if (!conf.on) return { ok: false, error: 'closed' };
  if (t0 < conf.openAt) return { ok: false, error: 'early', now: t0, openAt: conf.openAt };
  var codes = labCodes_(c, b, conf); if (!codes) return { ok: false, error: 'session' };
  var id = str_(b.id, 40), topics = [];
  (Array.isArray(b.topics) ? b.topics.slice(0, 20) : []).forEach(function (x) { if (typeof x === 'number' && x % 1 === 0 && LAB_TOPICS[x - 1] && topics.indexOf(x) < 0) topics.push(x); });
  if (!topics.length) return { ok: false, error: 'topics' };
  if (topics.length > conf.max) return { ok: false, error: 'max', max: conf.max };
  if (b.agree !== true) return { ok: false, error: 'agree' };
  if (!/^[\w-]{16,40}$/.test(id)) return { ok: false, error: 'bad' };

  var code = typeof b.kid === 'number' ? codes[b.kid] : '', k = code ? labKid_(c, code, conf) : null;
  if (!k) return { ok: false, error: 'none' };
  if (LAB_GRADES.indexOf(k[2]) < 0) return { ok: false, error: 'grade' };
  var d = labD_(k), flag = [k[5] ? '' : '명단에 대기', conf.chk.split(/[\s,]+/).indexOf(code) >= 0 ? '명단 확인' : ''].filter(String).join(' · ');
  var cache = CacheService.getScriptCache(), rk = c.k + 'r:' + id, sig = pHash_([code, topics.join(',')].join('|')).slice(0, 24);
  var again = function () { var s = cache.get(rk); if (!s) return null; s = JSON.parse(s); return s.sig === sig ? s.out : null; };
  var prev = again(); if (prev) return prev;                              // 같은 요청이 다시 온 것 → 같은 결과
  labBook_(c);

  var lock = LockService.getScriptLock(), got = false;
  for (var i = 0; i < 6 && !got; i++) got = lock.tryLock(7000);
  if (!got) return { ok: false, error: 'busy' };                          // 화면이 같은 신청ID 로 스스로 다시 보냄
  var t1 = Date.now(), out;
  try {
    prev = again(); if (prev) return prev;
    var rows = labRows_(c), left = labLeft_(rows, conf.cap), mine = rows.filter(function (r) { return labSame_(r, d, code); }), n = mine.length, add = [];
    var res = topics.map(function (t) {
      var have = mine.filter(function (r) { return r.t === t; })[0];
      if (have) return { t: t, r: have.id === id ? 'ok' : 'dup' };
      if (left[t - 1] <= 0) return { t: t, r: 'full' };
      if (n >= conf.max) return { t: t, r: 'limit' };
      n++; left[t - 1]--; add.push(t); return { t: t, r: 'ok' };
    });
    if (add.length) {
      var at = "'" + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss.SSS'), q = function (v) { return "'" + v; };
      var tel = String(d.tel || '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
      c.sh.getRange(c.last + 1, 1, add.length, LAB_HEAD.length).setValues(add.map(function (t) {
        return [at, '접수', flag, q(k[6]), q(k[7]), q(k[2]), q(tel), t, LAB_TOPICS[t - 1][0], LAB_TOPICS[t - 1][1], q(id), q(code), '']; }));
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
function labTestKids_(kh) { var n = parseInt(String(kh).slice(0, 6), 16) % 30; return ['T' + (n + 1), 'T' + (n + 2)]; }   // 시험 길에서는 누가 로그인해도 지어낸 자녀 둘
function labTest_(c, b) {
  var cache = CacheService.getScriptCache(), bk = labBook_(c), sh = bk.getSheetByName(LAB_TAB);
  if (b.do === 'reset') {
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, LAB_HEAD.length).clearContent();
    var cf = bk.getSheetByName(LAB_CONF);
    cf.getRange(1, 2).setValue("'" + (b.openAt || '2026-12-23 00:00:00'));
    cf.getRange(2, 2, 3, 1).setValues([[4], [2], [b.on === false ? '아니오' : '예']]);
    SpreadsheetApp.flush();
    cache.removeAll(['conf2', 'left', 'ref', 'ros2'].map(function (x) { return c.k + x; }));
    return { ok: true };
  }
  if (b.do === 'sess') { var lt = pRandom_(); cache.put(c.k + 'lt:' + lt, JSON.stringify(b.codes), 21600); return { ok: true, lt: lt }; }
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
/* 설정 탭에 새 줄 더하기(있는 값은 그대로 둠) */
function labText_run() {
  ['LAB_SHEET_ID', 'LAB_TEST_ID'].forEach(function (k) {
    var sh = SpreadsheetApp.openById(prop_(k)).getSheetByName(LAB_CONF), have = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(function (r) { return String(r[0]).trim(); });
    LAB_CONF_ROWS.forEach(function (r) { if (have.indexOf(r[0]) < 0) { sh.appendRow(r); console.log(r[0] + ' 더함'); } });
  });
  labCheck_run();
}
