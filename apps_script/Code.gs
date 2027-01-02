/**
 * 더원 수학·과학학원 홈페이지 — 접수 서버 (Google Apps Script 웹 앱)
 *
 * 홈페이지(theonemathsci.com)의 상담 신청서·후기 쓰기·관리 화면(admin.html)이 이 웹 앱 주소로 POST 하고,
 * 소식란(블로그 새 글)·후기 목록은 GET(?action=blog / ?action=reviews)으로 읽습니다.
 * 비밀번호·시트 ID·알림 메일은 코드에 적지 않고 「스크립트 속성」에서 읽습니다.
 *   ADMIN_PW     관리 화면 비밀번호 (원장님이 직접 넣음, 필수)
 *   SHEET_ID     접수 시트 ID (비워 두면 처음 접수 때 「더원 홈페이지 접수」 시트를 새로 만들고 여기에 적어 둠)
 *   NOTIFY_EMAIL 접수 알림 받을 메일 (비워 두면 theonescimath@gmail.com)
 *   학부모 화면(parent.html)용 KAKAO_REST_KEY · KAKAO_CLIENT_SECRET · KAKAO_REDIRECT_URI · PARENT_SHEET_ID · PARENT_SALT — 맨 아래 「학부모 화면」 참고
 *   선생님 출석부(teacher.html)용 KAKAO_TEACHER_REDIRECT_URI (나머지는 학부모 것과 같이 씀) — 맨 아래 「선생님 전자 출석부」 참고
 *   카카오 알림톡(솔라피) SOLAPI_KEY · SOLAPI_SECRET · SOLAPI_PFID · SOLAPI_FROM · ALIMTALK_TPL_* · ALIMTALK_ON · ALIMTALK_TEST_TO — 맨 아래 「카카오 알림톡」 참고
 *   활동 모음(join·activities·member-admin.html)용 KAKAO_MEMBER_REDIRECT_URI · MEMBER_SEED_FILE_ID · MEMBER_TASTE_FILE_ID · OPS_DB_SHEET_ID · PROMO_OPTOUT — 맨 아래 「입시 자료실」 참고
 * 설치 방법: 같은 폴더 설치.md
 */

var DEFAULT_EMAIL = 'theonescimath@gmail.com';
var SHEET_CONSULT = '상담신청';
var HEAD_CONSULT = ['접수 시각', '종류', '캠퍼스', '학생', '학교', '학년', '연락처', '희망 시간', '문의',
                    '설명회', '참석 인원', '상태', '메모', 'ID'];
var TYPE_LABEL = { consult: '수강 상담', level: '레벨 테스트', seminar: '설명회 예약' };
var STATUS = ['연락 전', '연락 완료', '등록'];
var SHEET_REVIEW = '후기';
var HEAD_REVIEW = ['접수 시각', '이름', '학년', '과목', '별점', '후기', '상태', 'ID', '종류', '합격 학교', '학과', '다니던 학교'];   // 종류: 수강 후기 / 합격 수기 (12-02 더함 — 빈 칸은 수강 후기)
// 12-18: 「합격 학교」「학과」 맨 끝에 더함(옛 열 차례 그대로, 옛 줄은 빈칸). 여러 곳은 「 / 」로 이어 적고 두 열 차례를 맞춤 — 학과 없는 줄은 빈 자리.
//   예) 합격 학교 「울산과학고 / 서울대 / KAIST」 · 학과 「 / 물리학과 / 」 → 울산과학고 합격 · 서울대 합격·물리학과 · KAIST 합격. 학과가 하나도 없으면 학과 칸은 빈칸.
// 12-18: L 「다니던 학교」(필수 — 옛 줄은 빈칸) 더함 — 공개 카드 아래줄 「김○수 · 중3 · ○○중」.
var REVIEW_PASS_MAX = 10;   // 12-18 원장님: 대학 10곳 · 과고 9곳까지
var REVIEW_KINDS = ['수강 후기', '합격 수기'];
var REVIEW_STATUS = ['대기', '승인', '숨김'];
var BLOG_FEEDS = [
  { c: 'us', blog: 'theonemathsciulsan', url: 'https://rss.blog.naver.com/theonemathsciulsan.xml' },
  { c: 'bs', blog: 'theonemathsci', url: 'https://rss.blog.naver.com/theonemathsci.xml' }
];

/* ── 들어오는 길 ─────────────────────────────── */
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(body.action || 'apply');
    if (MAINT_WRITES[action] && maintOn_()) return out_({ ok: false, error: 'maint', message: MAINT_MSG });   // 12-04 점검 중(스크립트 속성 MAINT=on) — 학부모 시트 쓰기만 멈춤, 읽기는 됨
    if (action === 'apply') return out_(apply_(body));
    if (action === 'review') return out_(review_(body));
    if (action.indexOf('vod_') === 0) return out_(vod_(action, body));         // 수업 영상 보기(vod.gs) — 학생 세션 vt_ / 관리 tt_
    if (action.indexOf('parent_') === 0) return out_(parent_(action, body));   // 학부모 화면 (자기 비밀번호 대신 카카오·세션 토큰)
    if (action.indexOf('teacher_') === 0) return out_(teacher_(action, body)); // 선생님 출석부 (카카오·세션 토큰)
    if (action.indexOf('consult_') === 0) return out_(consult_(action, body)); // 수강 상담 기록 (출석부 세션 · 원장·실장만)
    if (action.indexOf('fee_') === 0) return out_(fee_(action, body));
    if (action.indexOf('out_') === 0) return out_(outRoute_(action, body));    // 12-15 선생님 자료 출력 (출석부 세션 tt_ · PC 는 OUT_PC_KEY) — 아래 「선생님 자료 출력」
    if (action === 'admin_links') return out_(adminLinks_(body));   // 12-04 관리 바로가기 (출석부 세션 · 원장·실장만) — 시트·스크립트 주소는 여기서만
    if (action.indexOf('notice_') === 0 || action.indexOf('fb_') === 0) return out_(staff_(action, body));   // 12-04 공지·면접 피드백 쓰기 (출석부 세션 · 원장·실장만)         // 수강료 정산 (출석부 세션 · 원장 전부 / 실장 수납만)
    if (action.indexOf('lab_') === 0) return out_(lab_(action, body));   // 12-23 겨울 탐구 실험 선착순 신청 — lab.gs
    if (action.indexOf('member_') === 0) return out_(member_(action, body));   // 12-22 입시 자료실 — 회원(카카오·세션 토큰)
    if (action.indexOf('madmin_') === 0) return out_(madmin_(action, body));   // 12-22 입시 자료실 관리 (출석부 세션 · 원장·실장만)
    if (action.indexOf('adm_') === 0) return out_(adm_(action, body));   // 01-02 관리 화면 하나로 (출석부 세션 · 원장·실장만)
    // 아래는 비상용 — 카카오 로그인이 안 될 때 비밀번호로 상담 신청을 「보기만」. 승인 · 고치기 · 정산 · 성적은 모두 카카오 로그인 뒤에만(01-02)
    if (!checkPw_(body.pw)) return out_({ ok: false, error: 'auth' });
    if (action === 'login') return out_({ ok: true });
    if (action === 'list') return out_(list_());
    if (/^(update|reviews_list|review_update|tadmin_list|tadmin_update)$/.test(action)) return out_({ ok: false, error: 'kakao' });
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: 'server' });
  }
}

function doGet(e) {
  try {
    var action = String((e && e.parameter && e.parameter.action) || '');
    if (action === 'blog') return out_(blog_());
    if (action === 'reviews') return out_(reviewsPublic_());
    if (action === 'parent_config') return out_(parentConfig_());
    if (action === 'teacher_config') return out_(teacherConfig_());
    if (action === 'vod_config') return out_(vodConfig_());
    if (action === 'lab_status') return out_(labStatus_(e.parameter));   // 12-23 겨울 탐구 실험 남은 자리(숫자만)
    if (action === 'member_config') return out_(memberConfig_());   // 12-22 입시 자료실 카카오 설정(REST 키·리다이렉트만)
    if (action === 'member_taste') return out_(memberTaste_());     // 활동 모음 맛보기(이달의 활동 1개)
    return out_({ ok: true, service: 'theone-site' });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: 'server' });
  }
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
  // 12-02 원장님: 학교·문의도 필수
  if (!d.student || !d.grade || !d.tel || !d.school || !d.memo || b.agree !== true) return { ok: false, error: 'missing' };
  if (!/^[0-9+\-\s()]{8,20}$/.test(d.tel)) return { ok: false, error: 'tel' };
  if (type === 'seminar' && !d.seminar) return { ok: false, error: 'seminar' };

  var id = Utilities.getUuid().slice(0, 8);
  var now = new Date();
  var lock = LockService.getScriptLock();
  console.time('apply lock wait');
  var got = lock.tryLock(5000);                 // 12-03: 20초 waitLock → 5초 tryLock. 못 잡아도 appendRow 는 함(신청을 잃지 않게)
  console.timeEnd('apply lock wait');
  try {
    console.time('apply write');
    sheet_(SHEET_CONSULT, HEAD_CONSULT).appendRow([
      now, d.type, d.campus, cell_(d.student), cell_(d.school), cell_(d.grade), cell_(d.tel), cell_(d.hope),
      cell_(d.memo), cell_(d.seminar), d.people, STATUS[0], '', id]);
    console.timeEnd('apply write');
  } finally { if (got) lock.releaseLock(); }

  console.time('apply mail');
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
  console.timeEnd('apply mail');
  // 12-03 알림톡 「상담 접수 확인」 — 신청서 연락처로(번호는 발송에만, 발송 탭엔 접수ID 만). 실패해도 신청은 그대로
  try { if (prop_('PARENT_SHEET_ID')) { atQueue_('신청:' + id, '상담접수', d.tel, { 학생: d.student, 종류: d.type, 날짜: atDayLabel_(Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd')) }, ''); atFlush_(); } }
  catch (err) { console.error('apply alimtalk'); }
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
  if (!lock.tryLock(5000)) return { ok: false, error: 'busy' };     // 12-03: waitLock(20초) → tryLock(5초)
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

/* ── 블로그 새 글 (네이버 RSS 두 개, 6시간 캐시) ── */
function blog_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('blog');
  if (hit) return JSON.parse(hit);
  var posts = [];
  BLOG_FEEDS.forEach(function (f) {
    try {
      var res = UrlFetchApp.fetch(f.url, { muteHttpExceptions: true, followRedirects: true });
      if (res.getResponseCode() !== 200) return;
      var ch = XmlService.parse(res.getContentText('UTF-8')).getRootElement().getChild('channel');
      ch.getChildren('item').slice(0, 15).forEach(function (it) {
        var link = (it.getChildText('link') || '').trim();
        var m = link.match(/\/(\d{9,})(?:[?#]|$)/);
        if (!m) return;
        var html = it.getChildText('description') || '';
        var img = (html.match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1] || '';
        var text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                       .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
        var d = new Date(it.getChildText('pubDate'));
        posts.push({
          c: f.c, id: m[1],
          t: (it.getChildText('title') || '').trim().slice(0, 120),
          d: isNaN(d.getTime()) ? '' : Utilities.formatDate(d, 'Asia/Seoul', 'yyyy.MM.dd'),
          u: 'https://blog.naver.com/' + f.blog + '/' + m[1],
          s: text.length > 140 ? text.slice(0, 140) + '…' : text,
          img: /^https:\/\//.test(img) ? img : ''
        });
      });
    } catch (err) { console.error('rss ' + f.c, err); }
  });
  posts.sort(function (a, b) { return a.d < b.d ? 1 : (a.d > b.d ? -1 : 0); });
  var result = { ok: true, at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), posts: posts };
  if (posts.length) { try { cache.put('blog', JSON.stringify(result), 21600); } catch (err) { console.error(err); } }
  return result;
}

/* ── 수강 후기 ───────────────────────────────── */
function review_(b) {
  if (str_(b.website, 200)) return { ok: true };            // 스팸 함정
  var stars = parseInt(b.stars, 10);
  var d = { name: str_(b.name, 20), grade: str_(b.grade, 20), attend: str_(b.attend, 30), subject: str_(b.subject, 40), text: str_(b.text, 1500),
            kind: REVIEW_KINDS.indexOf(b.kind) >= 0 ? b.kind : REVIEW_KINDS[0] };
  var ps = reviewPassesIn_(b);                      // [[학교, 학과], …] 최대 10
  d.school = ps.map(function (p) { return p[0]; }).join(' / ');
  d.major = ps.some(function (p) { return p[1]; }) ? ps.map(function (p) { return p[1]; }).join(' / ') : '';
  if (ps.length) d.kind = '합격 수기';               // 학교가 있으면 합격 수기(옛 자료·관리 거르기 호환)
  if (!d.name || !d.grade || !d.attend || !d.text || !(stars >= 1 && stars <= 5) || b.agree !== true) return { ok: false, error: 'missing' };
  if (d.text.length < 10) return { ok: false, error: 'short' };
  var id = Utilities.getUuid().slice(0, 8);
  var lock = LockService.getScriptLock();
  var got = lock.tryLock(5000);                 // 12-03: waitLock(20초) → tryLock(5초), 못 잡아도 appendRow
  try {
    sheet_(SHEET_REVIEW, HEAD_REVIEW).appendRow([new Date(), cell_(d.name), cell_(d.grade), cell_(d.subject), stars,
                                                 cell_(d.text), REVIEW_STATUS[0], id, d.kind, cell_(d.school), cell_(d.major), cell_(d.attend)]);
  } finally { if (got) lock.releaseLock(); }
  console.time('review mail');
  try {
    MailApp.sendEmail({ to: prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL,
      subject: '[홈페이지] 새 ' + d.kind + ' (승인 대기) — ' + d.grade + ' ' + d.subject,
      body: '별점 ' + stars + ' · ' + d.name + ' · ' + d.grade + (d.attend ? ' · ' + d.attend : '') + ' · ' + d.subject +
            (ps.length ? '\n합격: ' + ps.map(function (p) { return p[0] + (p[1] ? ' ' + p[1] : ''); }).join(', ') : '') + '\n\n' + d.text +
            '\n\n관리 화면에서 「승인」해야 홈페이지에 보입니다: https://theonemathsci.com/admin.html' });
  } catch (err) { console.error('mail', err); }
  console.timeEnd('review mail');
  return { ok: true };
}
// 받은 합격 줄 → [[학교, 학과], …]. 새 폼은 passes:[{s,m}], 옛 폼·다른 꼴은 school/major 글(「 / 」로 이음)
function reviewPassesIn_(b) {
  var clean = function (v) { return str_(v, 40).replace(/\s*\/\s*/g, '·').trim(); };   // 「/」는 나눔표라 바꿈
  var ps = [];
  if (Object.prototype.toString.call(b.passes) === '[object Array]') {
    b.passes.forEach(function (p) { if (p && typeof p === 'object') ps.push([clean(p.s), clean(p.m)]); });
  } else if (b.school) {
    var a = String(b.school).split('/'), m = String(b.major || '').split('/');
    a.forEach(function (s, i) { ps.push([clean(s), clean(m[i])]); });
  }
  return ps.filter(function (p) { return p[0]; }).slice(0, REVIEW_PASS_MAX);
}
// 시트 두 칸 → [[학교, 학과], …] (학교 빈 줄은 뺌)
function reviewPassesOut_(sc, mj) {
  var a = String(sc == null ? '' : sc).split('/'), m = String(mj == null ? '' : mj).split('/');
  return a.map(function (s, i) { return [String(s).trim(), String(m[i] == null ? '' : m[i]).trim()]; })
          .filter(function (p) { return p[0]; }).slice(0, REVIEW_PASS_MAX);
}
// 12-18 원장님: 가운데만 가림 — 첫 글자와 끝 글자만 남김. 김철수 → 김○수, 남궁민수 → 남○○수, 이준 → 이○(두 글자는 끝 글자 가림)
function maskName_(n) {
  n = String(n || '').trim();
  if (n.length <= 1) return n;
  if (n.length === 2) return n.charAt(0) + '○';
  return n.charAt(0) + new Array(n.length - 1).join('○') + n.charAt(n.length - 1);
}
function reviewsPublic_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('reviews2');   // 12-18: 합격 줄(ps) 실은 뒤 새 이름 — 옛 캐시 안 씀
  if (hit) return JSON.parse(hit);
  var rows = readRows_(sheet_(SHEET_REVIEW, HEAD_REVIEW), HEAD_REVIEW)
    .filter(function (r) { return r['상태'] === '승인'; })
    .map(function (r) {
      var ps = reviewPassesOut_(r['합격 학교'], r['학과']);
      return { k: (r['종류'] === '합격 수기' || ps.length) ? '합격 수기' : '수강 후기', ps: ps,
               n: maskName_(r['이름']), g: String(r['학년']), hs: String(r['다니던 학교'] == null ? '' : r['다니던 학교']).trim(), sj: String(r['과목']), st: Number(r['별점']) || 5,
               x: String(r['후기']),
               d: r['접수 시각'] instanceof Date ? Utilities.formatDate(r['접수 시각'], 'Asia/Seoul', 'yyyy.MM') : '' };
    });
  rows.reverse();   // 새 것 먼저
  var result = { ok: true, reviews: rows.slice(0, 300) };
  try { cache.put('reviews2', JSON.stringify(result), 600); } catch (err) { console.error(err); }
  return result;
}
function reviewsList_() {
  var rows = readRows_(sheet_(SHEET_REVIEW, HEAD_REVIEW), HEAD_REVIEW).map(function (r) {
    return { id: r['ID'], at: fmt_(r['접수 시각']), name: r['이름'], grade: r['학년'], subject: r['과목'],
             stars: r['별점'], text: r['후기'], status: r['상태'], kind: r['종류'] === '합격 수기' ? '합격 수기' : '수강 후기',
             school: String(r['합격 학교'] == null ? '' : r['합격 학교']), major: String(r['학과'] == null ? '' : r['학과']),
             attend: String(r['다니던 학교'] == null ? '' : r['다니던 학교']) };
  });
  rows.reverse();
  return { ok: true, rows: rows, status: REVIEW_STATUS };
}
function reviewUpdate_(b) {
  var id = str_(b.id, 20);
  if (!id || REVIEW_STATUS.indexOf(b.status) < 0) return { ok: false, error: 'bad' };
  var sh = sheet_(SHEET_REVIEW, HEAD_REVIEW), col = colIndex_(HEAD_REVIEW);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { ok: false, error: 'busy' };     // 12-03: waitLock(20초) → tryLock(5초)
  try {
    var r = findRow_(sh, col['ID'], id);
    if (!r) return { ok: false, error: 'not found' };
    sh.getRange(r, col['상태'] + 1).setValue(b.status);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().removeAll(['reviews', 'reviews2']);   // 공개 목록 바로 새로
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
  if (id) { console.time('open 접수 sheet'); var bk = SpreadsheetApp.openById(id); console.timeEnd('open 접수 sheet'); return bk; }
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
  if (sh.getLastRow() > 0 && sh.getLastColumn() < head.length) {
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');   // 새 칸(예: 후기 「종류」) 머리만 더함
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
  sheet_(SHEET_REVIEW, HEAD_REVIEW);
  CacheService.getScriptCache().remove('blog');
  console.log('블로그 새 글: ' + blog_().posts.length + '개');
  console.log('시트: ' + book_().getUrl());
  console.log('알림 메일: ' + (prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL));
  console.log('비밀번호 속성: ' + (prop_('ADMIN_PW') ? '있음' : '없음 — 스크립트 속성에 ADMIN_PW 를 넣어 주세요'));
}


/* ══ 학부모 화면 (parent.html) — 12-03 뼈대 · 브랜치 parent-login ═══════════════════
 * 흐름: parent.html 의 카카오 로그인 → 카카오가 parent.html?code=…&state=… 로 돌려보냄
 *   → parent_login(code): 카카오 토큰 교환 → 회원번호 → (연결돼 있으면) 세션 토큰 2시간
 *                         (처음이면) 가입표(ticket 15분) → 가입 화면
 *   → 로그인 때 카카오가 확인한 번호 = 학생 탭 보호자 번호면 그 학생들(형제 모두) 바로 연결
 *   → parent_register(ticket 또는 token, students[], agree): 번호가 다른 분의 확인 신청 — 「회원신청」 탭에 기다림 줄만 만들고 아무것도 열지 않음.
 *       원장·실장이 member-admin.html 에서 전화로 확인한 뒤 허가하면 연결(12-23 원장님 「학부모인 사람만 권한」). 응답은 늘 같은 꼴.
 *       기록 학년이 「21기」 같은 울산과고 기수면 P_COHORT 표로 학년을 바꿔 맞춤
 *   → parent_data(token, pick): 토큰에 묶인 학생 줄만 읽어 돌려줌 (학생코드는 요청에서 받지 않음 — 남의 자료 못 봄)
 *   → parent_acts(token): 창체 활동 모음 · 목록(12-23 합침) — 연결된 자녀가 재원 중일 때만. 번호가 안 맞는 분은 parent_register 가 기다림 줄만 만듦(아무것도 안 열림)
 *       화면 넷 = 주간 테스트 성적(학원 주간 테스트 · 반 평균 · 자기 등수) · 출결 · 공지 · 면접반 피드백. 학교 시험 점수는 넣지 않음
 * 값은 모두 「스크립트 속성」(코드·git 에 넣지 않음):
 *   KAKAO_REST_KEY · KAKAO_CLIENT_SECRET · KAKAO_REDIRECT_URI · PARENT_SHEET_ID(「더원 학부모용」 시트) · PARENT_SALT(무작위 32자 이상)
 * 시트 꼴: 로컬 검수/_작업세션/학부모시트_꼴.md 와 아래 PH 가 글자까지 같아야 함. 이름·번호는 시트에 해시로만.
 * 시도 제한: 틀림 5번이면 그 카카오 계정 30분 잠금 · 하루 20번 · 전체 한 시간 300번 넘으면 잠시 멈춤.
 * 기록: 「기록」 탭에 종류와 시각만(번호·입력값·누가 무엇을 봤는지는 안 남김). */
var PH = {
  학생: ['학생코드', '표시이름', '지점', '학교', '학년', '이름해시', '보호자번호해시', '학생번호해시', '반들', '상태', '퇴원일', '성적요약', '출결요약', '고친때', '보호자번호'],   // 12-03 보호자번호 = 알림톡 발송용 원문(창구가 붙임) — 학부모 화면 응답엔 안 나감
  연결: ['카카오해시', '학생코드', '연결시각', '마지막로그인', '상태', '맞춤'],
  주간테스트: ['학생코드', '날짜', '회차', '시험', '점수', '만점', '반평균', '등수', '인원', '틀린단원', '반', '공개', '넣은사람', '넣은시각', '확인한사람', '확인한시각'],
  시험없음: ['주', '반', '적은사람', '적은시각'],   // 01-02 「이번 주 시험 없음」 — 주 = 그 주 월요일
    // 12-04 반(평균·등수 묶음) 더함 — testImport · 12-23 공개(대기 = 학부모에게 안 보임 · 빈 칸·공개 = 보임)
  출결: ['학생코드', '날짜', '지점', '반', '상태', '메모', '적은사람', '적은시각'],   // 12-03 뒤 두 칸 더함(선생님 출석부) — parentSetup 이 있는 탭에도 머리를 더함
  공지: ['공지ID', '날짜', '지점', '반', '제목', '본문', '보임', '끝날짜'],
  면접피드백: ['학생코드', '날짜', '회차', '제목', '요약', '파일ID', '피드백ID'],   // 12-04 피드백ID 더함 — notice.html 에서 고치기·지우기
  기록: ['시각', '종류'],
  선생님: ['카카오해시', '이름', '과목', '역할', '상태', '신청시각', '승인시각', '담당반', '출력과목'],  // 12-03 선생님 출석부 계정 · 12-15 출력과목(자료 출력 권한, 쉼표 — OUT_SUBJ 키)
  발송: ['시각', '학생코드', '종류', '날짜', '결과', '메시지ID'],   // 12-03 알림톡 발송 기록(번호·이름·내용 없음)
  상담: ['ID', '이름', '학교', '학년', '구분', '연락처', '상태', '과목', '테스트', '다음', '기록', '만든때', '고친때', '누가'],   // 12-03 수강 상담 기록(과목·기록 = JSON 글자)
  // 12-03 수강료 정산(fee.html) — 한 줄 = 문서 하나(자료 = JSON 글자). 정산_기록 = 누가 무엇을 고쳤는지
  정산_요금표: ['ID', '자료', '고친때', '누가'], 정산_등록: ['ID', '자료', '고친때', '누가'], 정산_청구: ['ID', '자료', '고친때', '누가'], 정산_달력: ['ID', '자료', '고친때', '누가'],
  정산_회차: ['ID', '자료', '고친때', '누가'], 정산_강사: ['ID', '자료', '고친때', '누가'], 정산_마감: ['ID', '자료', '고친때', '누가'],
  정산_학생: ['ID', '자료', '고친때', '누가'],   // 12-04 학생별 특별 1회 값(ID = 학생코드 — codeRemap 이 바꿈) · 12-05 형제 할인 없음(원장님) — 옛 「형제」 칸은 남아 있어도 화면·셈에서 안 씀
  정산_결제선생: ['ID', '자료', '고친때', '누가'],   // 12-05 결제선생 내려받은 파일 줄(발송수납내역 gb_ · 결제내역 gp_) — 첫 화면 요약 카드·입금 맞대기. 번호는 해시·끝 4자리만
  정산_별칭: ['ID', '자료', '고친때', '누가'],   // 12-05 입금자 별칭: 결제자 이름·번호해시 → 학생코드들 (번호 원문 없음)
  정산_기록: ['때', '누가', '무엇', '곳', '요지'],
  정산_승인대기: ['ID', '때', '누구', '누구표', '무엇', '요지', '바뀜', '지문', '남길말', '상태', '결정한때', '결정한사람', '결정말'],   // 01-02 원장님 승인을 기다리는 고침(승인 전에는 위 정산 탭에 안 들어감)
  정산_승인자료: ['ID', '차례', '자료'],   // 승인하면 그대로 넣을 요청 원문(길면 여러 줄). 결정하면 지움
  // 12-15 선생님 자료 출력 — 주문 한 줄 = 주문 하나(요청 = 감시기 요청 json 글자) · 색인 = PC(mk_out_catalog.py)가 out_catalog_put 으로 덮음(수만, 출처 이름 없음)
  출력주문: ['주문ID', '접수시각', '선생님', '이름', '역할', '과목', '종류', '요청글', '요청', '학생코드들', '상태', '시작', '끝', '걸린초', '결과파일', '문항수', '까닭', '색인시각', '확인'],
  출력색인: ['과목키', '과목', '과정', '소단원코드', '소단원', '소주제코드', '소주제', '객하', '객중', '객상', '서하', '서중', '서상', '갱신시각', '출처', '옛']
};
var P_SESSION_SEC = 7200, P_TICKET_SEC = 900;
var P_FAIL_MAX = 5, P_FAIL_LOCK_SEC = 1800, P_DAY_MAX = 20, P_GLOBAL_HOUR_MAX = 300, P_REG_MAX = 4;
var P_GRADES = ['초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
/* 울산과고 기수 → 지금 학년. 학원 기록 학년이 「NN기」인 학생은 이 표로 바꿔 대조·표시함.
 * ★ 해마다 3월 새 학년에 한 칸씩 고칠 것(새 기수 한 줄 더하고 졸업 기수 뺌). 2026-12 기준: 22기 = 2027 입학(지금 중3·합격 예정) */
var P_COHORT = { '22기': '중3', '21기': '고1', '20기': '고2', '19기': '고3' };

// clientId(REST 키)는 카카오 인가 주소에 어차피 드러나는 값이라 돌려줌. 시크릿은 절대 돌려주지 않음.
function parentConfig_() {
  var ready = parentReady_();
  return ready ? { ok: true, ready: true, clientId: prop_('KAKAO_REST_KEY'), redirect: prop_('KAKAO_REDIRECT_URI') } : { ok: true, ready: false };
}
function parentReady_() {
  return !!(prop_('KAKAO_REST_KEY') && prop_('KAKAO_REDIRECT_URI') && prop_('PARENT_SHEET_ID') && prop_('PARENT_SALT'));
}
// 한 요청 안에서만 쓰는 모음: 시트 한 번 열고, 탭은 한 번 읽고, 기록·연결은 끝에 한 번에 씀(12-03 속도)
var P_REQ = { on: false, book: null, sh: {}, rows: {}, log: [], links: [] };
function parent_(action, b) {
  if (!parentReady_()) return { ok: false, error: 'not_ready', message: '카카오 로그인 준비 중입니다.' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('parent ' + action);
  try { return parentRoute_(action, b); }
  finally { pFlush_(); console.timeEnd('parent ' + action); P_REQ.on = false; }
}
function parentRoute_(action, b) {
  if (action === 'parent_login') return parentLogin_(b);
  if (action === 'parent_register') return parentRegister_(b);
  if (action === 'parent_data') return parentData_(b);
  if (action === 'parent_acts') return parentActs_(b);            // 12-23 창체 활동 모음 · 목록 — 연결된 자녀가 재원 중일 때만
  if (action === 'parent_file') return parentFile_(b);            // 12-04 면접 피드백 PDF — 그 학생 줄의 파일만
  if (action === 'parent_logout') { var t = str_(b.token, 80); if (t) CacheService.getScriptCache().remove('pt_' + t); return { ok: true }; }
  return { ok: false, error: 'unknown action' };
}

/* 카카오: 인가 코드 → {id: 회원번호, tel: 카카오계정 전화번호(숫자만, 없으면 '')}. 토큰·전화번호는 여기서만 쓰고 버림(저장·로그 안 함). 실패면 null */
// redirect: 인가 때 쓴 리다이렉트와 같아야 함(학부모 = KAKAO_REDIRECT_URI, 선생님 = KAKAO_TEACHER_REDIRECT_URI)
// 카카오톡 채널 공개 ID(공개 값 — 채널 주소에 드러남). 부산은 스크립트 속성 KAKAO_CHANNEL_BUSAN 에 넣으면 같이 봄
var P_CH_ULSAN = '_eMUrn';
function pChannelIds_() { var o = { us: P_CH_ULSAN }, b = prop_('KAKAO_CHANNEL_BUSAN'); if (b) o.bs = String(b).trim(); return o; }
// 채널 관계(ADDED·BLOCKED·NONE). 동의항목 「카카오톡 채널 추가 상태 및 내역」(plusfriends)을 동의 안 했으면 {} — 실패해도 로그인은 그대로
function kakaoChannels_(at) {
  var ids = pChannelIds_(), want = Object.keys(ids).map(function (k) { return ids[k]; }), out = {};
  try {
    console.time('kakao channels');
    var r = UrlFetchApp.fetch('https://kapi.kakao.com/v2/api/talk/channels?channel_public_ids=' + encodeURIComponent(JSON.stringify(want)), {
      method: 'get', headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true });
    console.timeEnd('kakao channels');
    if (r.getResponseCode() !== 200) return out;
    ((JSON.parse(r.getContentText()) || {}).channels || []).forEach(function (c) {
      Object.keys(ids).forEach(function (k) { if (ids[k] === c.channel_public_id) out[k] = String(c.relation || ''); });
    });
  } catch (err) { console.error('kakao channels'); }
  return out;
}
function kakaoUserId_(code, redirect, wantCh) {
  var form = { grant_type: 'authorization_code', client_id: prop_('KAKAO_REST_KEY'),
               redirect_uri: redirect || prop_('KAKAO_REDIRECT_URI'), code: code };
  var secret = prop_('KAKAO_CLIENT_SECRET');
  if (secret) form.client_secret = secret;
  // 재시도 없음: 한 번 실패하면 바로 null(화면이 「다시 눌러 주세요」). UrlFetchApp 엔 시간 한도 옵션이 없어 느리면 그대로 기다림 → 이름표로 잼
  console.time('kakao token');
  var r = UrlFetchApp.fetch('https://kauth.kakao.com/oauth/token', {
    method: 'post', contentType: 'application/x-www-form-urlencoded;charset=utf-8', payload: form, muteHttpExceptions: true });
  console.timeEnd('kakao token');
  if (r.getResponseCode() !== 200) { console.error('kakao token ' + r.getResponseCode()); return null; }
  var at = (JSON.parse(r.getContentText()) || {}).access_token;
  if (!at) return null;
  console.time('kakao me');
  var me = UrlFetchApp.fetch('https://kapi.kakao.com/v2/user/me', {
    method: 'get', headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true });
  console.timeEnd('kakao me');
  if (me.getResponseCode() !== 200) { console.error('kakao me ' + me.getResponseCode()); return null; }
  var j = JSON.parse(me.getContentText()) || {}, id = j.id;
  if (id === undefined || id === null) return null;
  var tel = pTel_((j.kakao_account || {}).phone_number || '');          // 「+82 10-1234-5678」 → 01012345678
  return { id: String(id), tel: /^01\d{8,9}$/.test(tel) ? tel : '', ch: wantCh ? kakaoChannels_(at) : null };
}

function parentLogin_(b) {
  var code = str_(b.code, 512);
  if (!code || !/^[\w-]+$/.test(code)) return { ok: false, error: 'bad' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' };
  var ku = null;
  console.time('kakao');
  try { ku = kakaoUserId_(code, null, true); } catch (err) { console.error('kakao'); }
  console.timeEnd('kakao');
  if (!ku) { pLog_('login_fail'); return { ok: false, error: 'kakao' }; }
  var kh = pHash_('k:' + ku.id);
  // 12-03: 카카오계정 전화번호 = 학생 탭 보호자 번호면 그 학생들(형제 모두) 바로 연결. 번호·해시는 대조에만 쓰고 남기지 않음
  var ask = false;                                               // 번호는 맞지만 재원 중이 아님(대기·퇴원) 또는 거절된 신청 → 화면이 「학원에 문의」
  var kt = '';                                                   // 카카오 번호 해시 — 가입표(15분)에만, 확인 기다림 줄의 「같음·다름」 표시용
  if (ku.tel) {
    var th = pHash_('t:' + ku.tel); ku.tel = ''; kt = th;
    pRowsT_('학생').forEach(function (r) {
      if (!r['보호자번호해시'] || r['보호자번호해시'] !== th) return;
      if (pIn_(r)) { pLinkAdd_(kh, r['학생코드'], '카카오번호'); pLog_('link_kakao'); } else ask = true;
    });
    th = '';
  }
  var codes = pLinkedCodes_(kh);
  if (codes.length) { pTouchLinks_(kh); pLog_('login_ok'); var so = pSession_(kh, codes); so.ch = ku.ch || {}; so.chIds = pChannelIds_(); return so; }
  var ticket = pRandom_();
  CacheService.getScriptCache().put('px_' + ticket, JSON.stringify({ k: kh, t: kt }), P_TICKET_SEC);
  var mineW = pRowsT_('회원신청').filter(function (r) { return r['카카오해시'] === kh; });
  var waiting = mineW.some(function (r) { return r['상태'] === '기다림'; });   // 이미 낸 신청이 확인을 기다림
  if (mineW.some(function (r) { return r['상태'] === '거둠'; })) ask = true;
  return { ok: false, error: 'need_register', wait: waiting, ask: ask && !waiting, ticket: ticket, ch: ku.ch || {}, chIds: pChannelIds_() };
}

/* 확인 신청(12-23 원장님 「학부모인 사람만 권한」): 바로 열리는 길은 로그인 때 카카오가 확인한 번호 = 학생 탭 보호자 번호 하나뿐.
 * 번호가 다르면 적은 값이 학원 기록과 맞아도 열지 않고 「회원신청」 탭에 기다림 줄로 둠 → 원장·실장이 member-admin.html 에서 전화로 확인한 뒤 허가 → 연결.
 * 응답은 맞든 안 맞든 늘 같은 꼴(재원생인지 알리지 않음). 앞서 적은 값만으로 이어진 연결(12-23 전)은 그대로 둠. */
function parentRegister_(b) {
  var cache = CacheService.getScriptCache(), ticket = str_(b.ticket, 80), kh = null, kt = '';
  if (/^[0-9a-f]{64}$/.test(ticket)) { var tv = cache.get('px_' + ticket); if (tv) { if (tv.charAt(0) === '{') { var to = mJ_(tv, {}); kh = to.k || null; kt = to.t || ''; } else kh = tv; } }
  if (!kh && b.token) { var sess = pSessionGet_(b.token); if (sess) kh = sess.k; }      // 로그인한 채 「학생 더하기」
  if (!kh) return { ok: false, error: 'expired' };                                      // 카카오 로그인부터 다시
  if (b.agree !== true) return { ok: false, error: 'agree' };                           // 옛 화면(동의 칸 없음)에서 온 것도 여기서 멈춤
  var list = (Array.isArray(b.students) ? b.students.slice(0, P_REG_MAX) : []).map(function (x) { x = x || {};
    return { name: str_(x.name, 20), school: str_(x.school, 40), grade: pGrade_(str_(x.grade, 10)), tel: pTel_(str_(x.gtel, 30)) }; });
  if (!list.length || list.some(function (x) { return !x.name || !x.school || P_GRADES.indexOf(x.grade) < 0 || !/^01\d{8,9}$/.test(x.tel); })) return { ok: false, error: 'bad' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' };
  var day = Number(cache.get('pl_day_' + kh) || 0);
  if (day + list.length > P_DAY_MAX) return { ok: false, error: 'locked' };
  cache.put('pl_day_' + kh, String(day + list.length), 86400);
  list.forEach(function () { pGlobalCount_(); });
  var rows = pRowsT_('학생'), stu = mStuMap_(), now = new Date(), n = 0;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    P_REQ.rows['회원신청'] = null; mHeadAdd_('카카오번호');
    list.forEach(function (x) {
      var st = mStudent_(rows, x.name, x.school, x.grade, x.tel), s = st ? stu[st.code] : null, th = pHash_('t:' + x.tel);
      var own = !!(s && s['학생번호해시'] && s['학생번호해시'] !== s['보호자번호해시'] && (s['학생번호해시'] === kt || s['학생번호해시'] === th));   // 학생 본인 번호로 보임
      var v = { 학생이름: cTxt_(x.name), 학교: cTxt_(x.school), 학년: cTxt_(x.grade), 보호자휴대폰: cTxt_(mTelShow_(x.tel)), 학생코드: st ? cTxt_(st.code) : '',
                재원생: !!st, 재원생확인: !!(st && st.sure), 카카오번호: own ? '학생' : !kt ? '모름' : kt === th ? '같음' : '다름', 고친때: now };
      var L = mRows_(), hit = null;
      for (var i = 0; i < L.length; i++) if (L[i]['카카오해시'] === kh && L[i]['상태'] === '기다림' && pName_(L[i]['학생이름']) === pName_(x.name)) hit = { i: i, r: L[i] };
      if (hit) mPut_(hit, v);                                     // 같은 학생을 다시 냄 → 그 줄을 고침
      else { mAppend_(Object.assign({ id: 'm' + pRandom_().slice(0, 15), 신청시각: now, 카카오해시: kh, 상태: '기다림', 소식동의: false }, v)); n++; }
      x.tel = '';
    });
  } finally { lock.releaseLock(); }
  pLog_('link_wait');
  if (n) pWaitMail_(list);
  if (ticket) cache.remove('px_' + ticket);
  return { ok: false, error: 'wait' };
}
/* 확인 기다림이 새로 생기면 학원 메일로 알림 — 이름은 가린 꼴, 번호 없음. 하루 30통까지(메일 한도 지킴) */
function pWaitMail_(list) {
  var c = CacheService.getScriptCache(), k = 'pl_wmail_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd'), n = Number(c.get(k) || 0);
  if (n >= 30) return;
  c.put(k, String(n + 1), 21600);
  try {
    MailApp.sendEmail({ to: prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL, subject: '[학부모 화면] 학부모 신청 ' + list.length + '명',
      body: '카카오 번호가 학원 기록의 보호자 번호와 달라 확인을 기다립니다.\n\n' + list.map(function (x) { return '· ' + maskName_(x.name) + ' 학생 (' + x.grade + ')'; }).join('\n') +
            '\n\n전화로 보호자님이 맞는지 확인하신 뒤 아래에서 「승인」을 눌러 주세요. 승인하면 그 카카오 계정에 성적도 열립니다.\nhttps://theonemathsci.com/member-admin.html\n\n시각: ' + fmt_(new Date()) });
  } catch (err) { console.error('wait mail'); }
}

/* 12-23 창체 활동 모음 · 목록: 학부모 세션 + 지금도 「사용」 인 연결 + 그 자녀가 재원 중(퇴원 아님)일 때만. 자녀마다 다른 자료가 아님 */
function parentActs_(b) {
  var sess = pSessionGet_(b.token);
  if (!sess) return { ok: false, error: 'session' };
  if (!pLinkedCodes_(sess.k).some(function (c) { return sess.s.indexOf(c) >= 0; })) return { ok: false, error: 'gone' };
  var pl = mPayload_();
  if (!pl) return { ok: false, error: 'not_ready' };
  pLog_('p_acts');
  return pl;
}

function parentData_(b) {
  var sess = pSessionGet_(b.token);
  if (!sess) return { ok: false, error: 'session' };
  var i = parseInt(b.pick, 10); if (!(i >= 0 && i < sess.s.length)) i = 0;
  var sc = sess.s[i];                                            // 토큰에 묶인 학생만 — 요청의 학생 번호는 받지 않음
  var st = pRowsT_('학생').filter(function (r) { return r['학생코드'] === sc; })[0];
  // 12-04 학생코드를 바꾼 뒤 옛 세션(옛 코드)이면: 연결은 살아 있으니 「다시 로그인」으로(「자료 없음」 아님)
  if (!st && pLinkedCodes_(sess.k).length) return { ok: false, error: 'session' };
  if (!st || !pIn_(st)) return { ok: false, error: 'gone' };
  if (pLinkedCodes_(sess.k).indexOf(sc) < 0) return { ok: false, error: 'session' };   // 12-23 허가를 거두면 열려 있던 화면도 바로 닫힘
  var mine = function (tab) { return pRowsT_(tab).filter(function (r) { return r['학생코드'] === sc; }); };
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var since = Utilities.formatDate(new Date(Date.now() - 120 * 86400000), 'Asia/Seoul', 'yyyy-MM-dd');
  var bans = String(st['반들'] || '').split(',').map(function (x) { return tBanKey_(x); }).filter(String);   // 12-04 반 이름은 띄어쓰기 등 무시하고 맞춤
  var notices = pRowsT_('공지').filter(function (r) {
    var br = String(r['지점'] || '전체'), ban = tBanKey_(r['반']);
    return r['보임'] === '예' && (!pDay_(r['끝날짜']) || pDay_(r['끝날짜']) >= today) &&
           (br === '전체' || br === st['지점']) && (!ban || bans.indexOf(ban) >= 0);
  }).map(function (r) { return { d: pDay_(r['날짜']), t: String(r['제목']), x: String(r['본문']) }; });
  notices.sort(function (a, c) { return a.d < c.d ? 1 : -1; });
  return {
    ok: true,
    picks: sess.n,
    student: { n: String(st['표시이름'] || ''),   /* 12-03 원장님: 학부모 화면엔 전체 이름 */ br: String(st['지점']), g: pGradeLabel_(st['학교'], st['학년']), tests: String(st['성적요약'] || ''), attend: String(st['출결요약'] || '') },
    tests: mine('주간테스트').filter(tTestShown_).map(function (r) { return { d: pDay_(r['날짜']), no: r['회차'], e: String(r['시험']), sc: r['점수'], max: r['만점'], avg: r['반평균'], rk: r['등수'], of: r['인원'], miss: String(r['틀린단원'] || '') }; })
                            .sort(function (a, c) { return a.d < c.d ? 1 : a.d > c.d ? -1 : 0; }),
    attend: mine('출결').filter(function (r) { return pDay_(r['날짜']) >= since; })
                       .map(function (r) { return { d: pDay_(r['날짜']), ban: String(r['반']), s: String(r['상태']), m: String(r['메모'] || '') }; }),
    notices: notices.slice(0, 30),
    feedback: mine('면접피드백').map(function (r) { var f = String(r['파일ID'] || '').trim(); return { d: pDay_(r['날짜']), no: r['회차'], t: String(r['제목'] || ''), x: String(r['요약'] || ''), fk: f ? fbKey_(f) : '' }; })   // 12-04 파일은 fk 로 parent_file
  };
}

/* 편집기에서만 실행: 학생 한 명의 카카오 연결을 모두 끊음(학부모가 다시 가입해야 함). 기록에는 시각만 */
function parentUnlink(studentCode) {
  var sh = pSheet_('연결'), c = colIndex_(pHead_(sh)), n = sh.getLastRow(), k = 0;
  if (n > 1) sh.getRange(2, 1, n - 1, pHead_(sh).length).getValues().forEach(function (v, i) {
    if (String(v[c['학생코드']]) === String(studentCode) && v[c['상태']] === '사용') { sh.getRange(i + 2, c['상태'] + 1).setValue('끊음'); k++; } });
  pLog_('unlink');
  console.log(studentCode + ' 연결 ' + k + '개 끊음');
  return k;
}

/* 편집기에서만 실행: 「원본_가져오기」 탭(학원관리 stuinfo 에서 붙여 넣은 이름·번호 원문)을 해시로 바꿔 「학생」 탭에 넣고,
 * 원본 탭은 바로 비움 — 이름·번호 원문이 시트에 남지 않게. 소금(PARENT_SALT)은 스크립트 밖으로 나가지 않음.
 * 원본 칸: 학생코드 · 이름 · 지점 · 학교 · 학년(중3 꼴, 울산과고는 「21기」 그대로 — 대조 때 P_COHORT 로 바꿈) · 보호자휴대폰 · 학생휴대폰 · 반들 · 상태 · 퇴원일 */
function parentImportRaw() {
  var ss = pBook_(), raw = ss.getSheetByName('원본_가져오기');
  if (!raw || raw.getLastRow() < 2) { console.log('원본_가져오기 탭이 비어 있습니다'); return 0; }
  var src = pRows_(raw), sh = pSheet_('학생'), head = pHead_(sh), col = colIndex_(head), now = new Date(), n = 0, noSt = 0;
  src.forEach(function (x) {
    var code = String(x['학생코드'] || '').trim(); if (!code) return;
    var gt = pTel_(x['보호자휴대폰']), st = pTel_(x['학생휴대폰']);
    if (!st) noSt++;
    var v = { 학생코드: code, 표시이름: String(x['이름'] || '').trim(), 지점: x['지점'] || '울산', 학교: x['학교'], 학년: pGrade_(x['학년']),
              이름해시: pHash_('n:' + pName_(x['이름'])), 보호자번호해시: gt ? pHash_('t:' + gt) : '', 학생번호해시: st ? pHash_('t:' + st) : '',
              반들: x['반들'] || '', 상태: x['상태'] || '수강', 퇴원일: x['퇴원일'] || '', 고친때: now,
              보호자번호: gt ? "'" + gt : '' };   // 12-03 알림톡 발송용 원문(글자로 — 앞 0 이 안 빠지게)
    var r = findRow_(sh, col['학생코드'], code);
    if (!r) { sh.appendRow(head.map(function (h) { return h === '학생코드' ? cell_(code) : ''; })); r = sh.getLastRow(); }
    Object.keys(v).forEach(function (k) { if (col[k] !== undefined) sh.getRange(r, col[k] + 1).setValue(k === '고친때' ? v[k] : cell_(v[k])); });
    n++;
  });
  raw.getRange(2, 1, raw.getLastRow() - 1, Math.max(1, raw.getLastColumn())).clearContent();   // 원문 지움
  console.log('학생 ' + n + '명 넣음 · 학생 번호 없는 학생 ' + noSt + '명(보호자 번호만으로 맞춤) · 원본 탭 비움');
  return n;
}

/* ── 학부모 도우미 ── */
function pBook_() {
  if (P_REQ.book) return P_REQ.book;
  console.time('open sheet');
  var bk = SpreadsheetApp.openById(prop_('PARENT_SHEET_ID'));
  console.timeEnd('open sheet');
  if (P_REQ.on) P_REQ.book = bk;
  return bk;
}    // 자동으로 만들지 않음
function pSheet_(tab) {
  if (P_REQ.on && P_REQ.sh[tab]) return P_REQ.sh[tab];
  var ss = pBook_(), sh = ss.getSheetByName(tab);
  if (!sh) { sh = ss.insertSheet(tab); }
  if (sh.getLastRow() === 0) { sh.appendRow(PH[tab]); sh.setFrozenRows(1); sh.getRange(1, 1, 1, PH[tab].length).setFontWeight('bold'); }
  if (P_REQ.on) P_REQ.sh[tab] = sh;
  return sh;
}
function pHead_(sh) { return sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String); }
// 머리줄 이름으로 읽음(칸 순서가 바뀌어도 됨)
// 한 요청 안에서 탭을 한 번만 읽음(줄 순서 = 시트 줄 순서, i 번째 = 시트 i+2 줄)
function pRowsT_(tab) {
  if (P_REQ.on && P_REQ.rows[tab]) return P_REQ.rows[tab];
  console.time('read ' + tab);
  var r = pRows_(pSheet_(tab));
  console.timeEnd('read ' + tab);
  if (P_REQ.on) P_REQ.rows[tab] = r;
  return r;
}
function pRows_(sh) {
  var n = sh.getLastRow(); if (n < 2) return [];
  var head = pHead_(sh);
  return sh.getRange(2, 1, n - 1, head.length).getValues().map(function (row) {
    var o = {}; head.forEach(function (h, i) { o[h] = (typeof row[i] === 'string') ? row[i].trim() : row[i]; }); return o; });
}
function pDay_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : String(v || '').trim(); }
var P_SALT = null;
function pHash_(v) {
  if (P_SALT === null) P_SALT = prop_('PARENT_SALT') || '';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, P_SALT + '|' + v, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) hex += ('0' + ((bytes[i] + 256) % 256).toString(16)).slice(-2);
  return hex;
}
function pRandom_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
// 번호: 숫자만(하이픈·공백 무시), +82 10… → 010…
function pTel_(v) { var d = String(v || '').replace(/\D/g, ''); if (/^82(1\d{8,9})$/.test(d)) d = '0' + d.slice(2); if (/^1[016789]\d{7,8}$/.test(d)) d = '0' + d;   // 시트가 숫자로 읽어 앞 0 이 빠진 휴대폰
  return d; }
// 학교: 띄어쓰기·괄호 무시, 「고등학교/고」「중학교/중」「과학고/과고」 같은 꼴 차이를 너그럽게
function pSchool_(v) {
  var t = String(v || '').replace(/\(.*?\)/g, '').replace(/\s+/g, '').toLowerCase();
  t = t.replace(/고등학교$/, '고').replace(/중학교$/, '중').replace(/초등학교$/, '초').replace(/학교$/, '');
  t = t.replace(/과학고$/, '과고').replace(/외국어고$/, '외고').replace(/예술고$/, '예고').replace(/여자(고|중)$/, '여$1');
  return t;
}
function pName_(v) { return String(v || '').replace(/\s+/g, ''); }
function pGrade_(v) { return String(v || '').replace(/\s+/g, ''); }
// 대조용 학년: 「21기」 → P_COHORT 로 「고1」, 나머지는 그대로(띄어쓰기만 뺌). 표에 없는 기수는 '' (맞추지 않음)
function pGradeNow_(v) { var g = pGrade_(v); return /^\d{2}기$/.test(g) ? (P_COHORT[g] || '') : g; }
// 화면 표시: 기수면 「울산과학고 1학년(21기)」(지금 중3인 기수는 「울산과학고 입학 예정(22기)」), 아니면 「학교 학년」
function pGradeLabel_(school, v) {
  var g = pGrade_(v);
  if (/^\d{2}기$/.test(g)) { var now = P_COHORT[g] || '';
    return '울산과학고 ' + (/^고\d$/.test(now) ? now.slice(1) + '학년(' + g + ')' : (now ? '입학 예정(' + g + ')' : g)); }
  return [String(school || '').trim(), g].filter(String).join(' ');
}
// 연결 더하기: 읽어 둔 연결 탭과 대조만 하고, 쓰기는 요청 끝 pFlush_ 에서 한 번에
function pLinkAdd_(kh, code, match) {
  var rows = pRowsT_('연결');
  var have = rows.some(function (r) { return r['카카오해시'] === kh && r['학생코드'] === code && r['상태'] === '사용'; });
  if (have) return;
  var now = new Date();
  rows.push({ 카카오해시: kh, 학생코드: code, 연결시각: now, 마지막로그인: now, 상태: '사용', 맞춤: match, _new: 1 });
  P_REQ.links.push([kh, cell_(code), now, now, '사용', match]);
  if (!P_REQ.on) pFlush_();
}
function pFlush_() {
  var links = P_REQ.links, log = P_REQ.log;
  P_REQ.links = []; P_REQ.log = [];
  if (links.length) {
    console.time('write links');
    var lock = LockService.getScriptLock();
    if (lock.tryLock(5000)) {
      try { var sh = pSheet_('연결'); sh.getRange(sh.getLastRow() + 1, 1, links.length, links[0].length).setValues(links); }
      finally { lock.releaseLock(); }
    } else console.error('link lock');
    console.timeEnd('write links');
  }
  if (log.length) {
    console.time('write log');
    try { var lg = pSheet_('기록'); lg.getRange(lg.getLastRow() + 1, 1, log.length, 2).setValues(log); } catch (err) { console.error('plog'); }
    console.timeEnd('write log');
  }
  if (P_REQ.alim && P_REQ.alim.length) atFlush_();      // 12-03 알림톡: 요청 끝에 한 번에
}
// 12-23 원장님 「재원생에게만 열어두자」: 학부모에게 여는 것은 「수강」 인 학생만. 휴원(명단의 「대기」)·퇴원은 닫힘. 정산·출석부가 쓰는 「퇴원 아님」 과는 따로
function pIn_(r) { var s = String((r || {})['상태'] || '').trim(); return s === '수강' || s === '재원'; }
function pLinkedCodes_(kh) {
  var live = {};
  pRowsT_('학생').forEach(function (r) { if (pIn_(r)) live[r['학생코드']] = 1; });
  var out = [];
  pRowsT_('연결').forEach(function (r) {
    if (r['카카오해시'] === kh && r['상태'] === '사용' && live[r['학생코드']] && out.indexOf(r['학생코드']) < 0) out.push(r['학생코드']); });
  return out;
}
// 허가를 거두면 그 카카오 계정과 그 학생의 연결을 「끊음」 으로
function pUnlinkK_(kh, code) {
  if (!kh || !code) return;
  var sh = pSheet_('연결'), col = pHead_(sh).indexOf('상태') + 1;
  pRowsT_('연결').forEach(function (r, i) { if (!r._new && r['카카오해시'] === kh && r['학생코드'] === code && r['상태'] === '사용') { sh.getRange(i + 2, col).setValue('끊음'); r['상태'] = '끊음'; } });
}
function pTouchLinks_(kh) {
  try {
    var sh = pSheet_('연결'), col = PH['연결'].indexOf('마지막로그인') + 1, a1 = [];
    pRowsT_('연결').forEach(function (r, i) { if (!r._new && r['카카오해시'] === kh) a1.push(sh.getRange(i + 2, col).getA1Notation()); });
    if (a1.length) sh.getRangeList(a1).setValue(new Date());
  } catch (err) { console.error('touch'); }
}
// 세션: 토큰 → {k: 카카오해시, s: [학생코드…], n: [표시 이름…]} (CacheService 2시간). 쪽에는 토큰만 감
function pSession_(kh, codes) {
  var names = {};
  pRowsT_('학생').forEach(function (r) { names[r['학생코드']] = String(r['표시이름'] || '') + ' · ' + r['지점'];   /* 자녀 고르기 칸(학부모 본인에게만) */ });
  var token = pRandom_(), n = codes.map(function (c) { return names[c] || ''; });
  CacheService.getScriptCache().put('pt_' + token, JSON.stringify({ k: kh, s: codes, n: n }), P_SESSION_SEC);
  return { ok: true, token: token, picks: n, ttl: P_SESSION_SEC };
}
function pSessionGet_(token) {
  token = str_(token, 80);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  var v = CacheService.getScriptCache().get('pt_' + token);
  try { var o = v ? JSON.parse(v) : null; return (o && o.s && o.s.length) ? o : null; } catch (err) { return null; }
}
function pGlobalKey_() { return 'pl_glob_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMddHH'); }
function pGlobalBusy_() { return Number(CacheService.getScriptCache().get(pGlobalKey_()) || 0) >= P_GLOBAL_HOUR_MAX; }
function pGlobalCount_() {   // 대충 세기(동시에 들어오면 조금 덜 셀 수 있음 — 뼈대)
  var c = CacheService.getScriptCache(), k = pGlobalKey_();
  c.put(k, String(Number(c.get(k) || 0) + 1), 3600);
}
function pLog_(kind) {
  P_REQ.log.push([new Date(), kind]);
  if (!P_REQ.on) pFlush_();
}

/* 편집기에서 한 번: 학부모용 시트 탭·머리줄 만들고 설정 점검 (키 값은 찍지 않음) */
function parentSetup() {
  console.log('KAKAO_REST_KEY: ' + (prop_('KAKAO_REST_KEY') ? '있음' : '없음'));
  console.log('KAKAO_CLIENT_SECRET: ' + (prop_('KAKAO_CLIENT_SECRET') ? '있음' : '없음'));
  console.log('KAKAO_REDIRECT_URI: ' + (prop_('KAKAO_REDIRECT_URI') || '없음'));
  console.log('KAKAO_TEACHER_REDIRECT_URI: ' + (prop_('KAKAO_TEACHER_REDIRECT_URI') || '없음 — 선생님 출석부 로그인 안 됨'));
  console.log('PARENT_SALT: ' + (prop_('PARENT_SALT') ? '있음' : '없음'));
  if (!prop_('PARENT_SHEET_ID')) { console.log('PARENT_SHEET_ID 없음 — 「더원 학부모용」 시트를 만들고 ID 를 넣어 주세요'); return; }
  Object.keys(PH).forEach(function (t) {
    var sh = pSheet_(t), head = pHead_(sh);
    // 12-03: 있는 탭에 빠진 머리(예: 출결 「적은사람」「적은시각」)만 오른쪽 끝에 더함 — 머리 이름으로 읽으니 기존 값·순서는 그대로
    var miss = PH[t].filter(function (h) { return head.indexOf(h) < 0; });
    if (miss.length) { sh.getRange(1, head.length + 1, 1, miss.length).setValues([miss]).setFontWeight('bold'); console.log(t + ' 탭 머리 더함: ' + miss.join(', ')); }
  });
  // 12-07: 「주간테스트_가져오기」 탭은 PH 에 없음(가져온 뒤 비우는 임시 탭) → 없으면 머리줄째 만들어 둠
  testImportTab_();
  console.log('학부모용 시트: ' + pBook_().getUrl());
}


/* ══ 선생님 전자 출석부 (teacher.html) — 12-03 ══════════════════════════════
 * 원장님 12-03: 각 반 선생님이 직접 출석을 적게(실장님이 몰아서 적지 않게). 설계: 로컬 검수/_작업세션/전자출석부_설계.md
 * 흐름: teacher.html 카카오 로그인(리다이렉트 KAKAO_TEACHER_REDIRECT_URI) → teacher_login(code)
 *   → 「선생님」 탭에 카카오해시 줄이 없으면 신청표(ticket 15분) → teacher_apply(이름·과목) → 상태 「대기」 + 학원 메일
 *   → 원장님이 admin.html 「선생님 계정」(비밀번호)에서 승인·역할·담당반 / 끊기 (tadmin_list · tadmin_update)
 *   → 승인이면 세션 토큰(CacheService 'tt_' 8시간) + 처음 자료 한 번에(boot: 볼 반 전부의 명단 + 지난 14일 출결).
 *      화면은 받아 둔 범위 안에선 서버를 안 부름. 범위 밖 날짜만 teacher_roster. 다시 열 때는 teacher_boot.
 *   요청마다 「선생님」 탭을 다시 봐서 끊기·역할 바뀜이 바로 먹음(토큰엔 카카오해시만).
 * 권한(서버가 진실): 선생님(강사) = 담당반 중 클리닉 아닌 반 · 조교 = 담당반 중 「클리닉」 반(12-03 원장님 「클리닉은 조교 전용」)
 *                    둘 다 고치기 7일까지 · 보기 62일까지 / 실장·원장 = 모든 반 · 지난 날 제한 없음. 미래 날짜는 아무도 못 적음.
 * 반 = 학생 탭 「반들」 글자. 같음 판정은 tBanKey_(띄어쓰기·-·가운뎃점·괄호 빼고 소문자).
 * 출결 원본 = 이 시트 「출결」 탭 하나(학부모 화면 parentData_ 가 같은 탭을 읽음). 저장 = 그날·그 반 줄을 한 번에 덮어씀.
 * 로그: console.time 이름표만(번호·해시·이름 없음). 기록 탭엔 종류·시각만. 이름표 뜻은 설계.md 6절 표. */
var T_ROLES = ['선생님', '조교', '실장', '원장'];
var T_STATUS = ['대기', '승인', '끊음'];
var T_MARKS = ['출석', '결석', '지각', '조퇴', '보강(영상)'];
var T_SESSION_SEC = 28800, T_TICKET_SEC = 900, T_EDIT_DAYS = 7, T_VIEW_DAYS = 62, T_BOOT_DAYS = 14;
var T_PENDING_MAX = 30, T_ROWS_MAX = 120, T_LOCK_MS = 8000;

function teacherReady_() {
  return !!(prop_('KAKAO_REST_KEY') && prop_('KAKAO_TEACHER_REDIRECT_URI') && prop_('PARENT_SHEET_ID') && prop_('PARENT_SALT'));
}
function teacherConfig_() {
  return teacherReady_() ? { ok: true, ready: true, clientId: prop_('KAKAO_REST_KEY'), redirect: prop_('KAKAO_TEACHER_REDIRECT_URI') } : { ok: true, ready: false };
}
function teacher_(action, b) {
  if (!teacherReady_()) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('teacher ' + action);
  try { return teacherRoute_(action, b || {}); }
  finally { pFlush_(); console.timeEnd('teacher ' + action); P_REQ.on = false; }
}
function teacherRoute_(action, b) {
  if (action === 'teacher_login') return tLogin_(b);
  if (action === 'teacher_apply') return tApply_(b);
  if (action === 'teacher_boot' || action === 'teacher_home') return tBootReq_(b);
  if (action === 'teacher_more') return tMore_(b);
  if (action === 'teacher_roster') return tRoster_(b);
  if (action === 'teacher_save') return tSave_(b);
  if (action === 'teacher_test_boot') return tTestBoot_(b);     // 12-23 주간 테스트 점수
  if (action === 'teacher_test_save') return tTestSave_(b);
  if (action === 'teacher_test_open') return tTestOpen_(b);
  if (action === 'teacher_test_none') return tTestNone_(b);     // 01-02 이번 주 시험 없음
  if (action === 'teacher_logout') { var t = str_(b.token, 80); if (/^[0-9a-f]{64}$/.test(t)) CacheService.getScriptCache().remove('tt_' + t); return { ok: true }; }
  return { ok: false, error: 'unknown action' };
}

function tBanKey_(v) { return String(v || '').replace(/[\s\-·()（）]/g, '').toLowerCase(); }
function tBans_(v) { return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(String); }
function tToday_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function tDayAdd_(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
function tIsClinic_(v) { return tBanKey_(v).indexOf('클리닉') >= 0; }
// 담당반이 역할과 맞는지: 선생님(강사) = 클리닉 아닌 반 · 조교 = 클리닉 반 · 실장·원장 = 모두
function tRoleOk_(role, ban) { if (role === '조교') return tIsClinic_(ban); if (role === '선생님') return !tIsClinic_(ban); return true; }
function tFind_(kh) {
  var rows = pRowsT_('선생님');
  for (var i = 0; i < rows.length; i++) if (rows[i]['카카오해시'] === kh) return { i: i, r: rows[i] };
  return null;
}
// 카카오해시 → 지금 「선생님」 탭 줄(승인만)
function tMeOf_(kh) {
  var hit = kh ? tFind_(kh) : null;
  if (!hit || hit.r['상태'] !== '승인') return null;
  var role = T_ROLES.indexOf(String(hit.r['역할'])) >= 0 ? String(hit.r['역할']) : '선생님';
  var bans = tBans_(hit.r['담당반']).filter(function (bn) { return tRoleOk_(role, bn); });
  return { k: kh, name: String(hit.r['이름'] || ''), subj: String(hit.r['과목'] || ''), role: role,
           all: role === '실장' || role === '원장', bans: bans, keys: bans.map(tBanKey_),
           osubj: tBans_(hit.r['출력과목']) };   // 12-15 자료 출력 과목(요청마다 시트에서 다시 읽음 — 과목 빼기가 바로 먹음)
}
function tMe_(token) {
  token = str_(token, 80);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  var v = CacheService.getScriptCache().get('tt_' + token), s = null;
  try { s = v ? JSON.parse(v) : null; } catch (err) { s = null; }
  return (s && s.k) ? tMeOf_(s.k) : null;
}
function tCan_(me, key) { return me.all || (me.keys.indexOf(key) >= 0 && tRoleOk_(me.role, key)); }
// 재원 학생의 반들 → { 반키: { ban: 학생 탭 글자, n: 학생 수 } }
function tClasses_() {
  var m = {};
  pRowsT_('학생').forEach(function (r) {
    if (r['상태'] === '퇴원') return;
    tBans_(r['반들']).forEach(function (b) { var k = tBanKey_(b); if (!k) return; if (!m[k]) m[k] = { ban: b, n: 0 }; m[k].n++; });
  });
  return m;
}
// 그 반 재원 명단 [{c: 학생코드, n: 표시이름, g: 학교·학년(동명 구별용), br: 지점}] (이름순)
function tStudents_(key) {
  var out = [];
  pRowsT_('학생').forEach(function (r) {
    if (r['상태'] === '퇴원' || !r['학생코드']) return;
    if (tBans_(r['반들']).some(function (b) { return tBanKey_(b) === key; }))
      out.push({ c: String(r['학생코드']), n: String(r['표시이름'] || ''), g: pGradeLabel_(r['학교'], r['학년']), br: String(r['지점'] || '') });
  });
  out.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  return out;
}
// 날짜 검사: 형식·실제 날짜·미래 아님·선생님·조교는 보기 62일, 고치기 7일
function tDay_(v, me) {
  var d = str_(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: 'date' };
  var t = new Date(d + 'T00:00:00Z');
  if (isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d) return { ok: false, error: 'date' };
  var today = tToday_();
  if (d > today) return { ok: false, error: 'future' };
  var age = Math.round((new Date(today + 'T00:00:00Z').getTime() - t.getTime()) / 86400000);
  if (!me.all && age > T_VIEW_DAYS) return { ok: false, error: 'old' };
  return { ok: true, d: d, edit: me.all || age <= T_EDIT_DAYS };
}

/* 12-03 원장님 「로그인 뒤 불러오는 중 한참」(원장 = 72반 + 14일을 한 번에) → 둘로 나눔
 *   첫 응답(로그인·teacher_boot) = 볼 반 이름·학생 수 전부 + 「오늘 요일」 반만 명단 + 오늘 출결 → 화면이 바로 그림
 *   teacher_more(bans) = 그 반들 명단 + 지난 14일 출결 — 화면이 뒤에서 몇 묶음으로(또는 누른 반만 먼저) 부름
 * 오늘 요일 반 = 반 이름의 요일(앞 묶음 「화목 …」 + 끝 꼬리 「…-금」, 끝 괄호 선생님은 뗌). 이름에 요일이 없는 반은 뒤 묶음에서.
 * sg: 학생코드 → 「학교 학년」(12-03 원장님 — 한 반에 같은 이름이면 화면이 작게 붙임. 승인된 선생님 응답에만, 번호 없음) */
var T_DAYS = '월화수목금토일';
function tTodayDay_() { var u = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'u')); return T_DAYS.charAt(((u || 1) + 6) % 7); }   // u: 1=월 … 7=일
function tWeekdays_(ban) {
  var t = String(ban || '').trim().replace(/\([^()]*\)\s*$/, '').trim(), d = '';
  var a = t.match(/^([월화수목금토일]{1,3})\s+/); if (a) { d += a[1]; t = t.slice(a[0].length); }
  var z = t.match(/[\s\-]([월화수목금토일]{1,3})$/); if (z) d += z[1];
  return d;
}
// 볼 수 있는 반 전부 { 반키: { ban, n } } (선생님·조교는 학생 없는 담당반도 0명으로)
function tAllowed_(me) {
  var m = {};
  pRowsT_('학생').forEach(function (r) {
    if (r['상태'] === '퇴원' || !r['학생코드']) return;
    tBans_(r['반들']).forEach(function (bn) { var k = tBanKey_(bn); if (!k || !tCan_(me, k)) return; if (!m[k]) m[k] = { ban: bn, n: 0 }; m[k].n++; });
  });
  if (!me.all) me.bans.forEach(function (bn) { var k = tBanKey_(bn); if (k && !m[k]) m[k] = { ban: bn, n: 0 }; });
  return m;
}
/* want { 반키: 반 글자 } 의 명단 + [from, to] 출결 → { people, sg, classes: [{ ban, s, r: { 날짜: { 학생코드: [상태, 메모] } }, l: { 날짜: [적은사람, 적은시각] } }] } */
function tBuild_(want, from, to) {
  var keys = Object.keys(want);
  if (!keys.length) return { people: {}, sg: {}, classes: [] };
  var students = pRowsT_('학생'), att = pRowsT_('출결');
  var people = {}, sg = {}, cls = {}, lastAt = {};
  students.forEach(function (r) {
    var c = String(r['학생코드'] || ''); if (r['상태'] === '퇴원' || !c) return;
    tBans_(r['반들']).forEach(function (bn) {
      var k = tBanKey_(bn); if (!k || !want[k]) return;
      if (!cls[k]) cls[k] = { ban: bn, s: [], r: {}, l: {} };
      if (cls[k].s.indexOf(c) < 0) cls[k].s.push(c);
      people[c] = String(r['표시이름'] || ''); sg[c] = pGradeLabel_(r['학교'], r['학년']);
    });
  });
  keys.forEach(function (k) { if (!cls[k]) cls[k] = { ban: want[k], s: [], r: {}, l: {} }; });
  var need = {};
  att.forEach(function (r) {
    var d = pDay_(r['날짜']); if (d < from || d > to) return;
    var k = tBanKey_(r['반']), x = cls[k]; if (!x) return;
    var c = String(r['학생코드'] || '').trim(); if (!c) return;
    (x.r[d] = x.r[d] || {})[c] = [String(r['상태'] || ''), String(r['메모'] || '')];
    if (people[c] === undefined) need[c] = 1;
    var at = r['적은시각'] instanceof Date ? r['적은시각'] : null;
    if (at && (!lastAt[k + '|' + d] || at > lastAt[k + '|' + d])) { lastAt[k + '|' + d] = at; x.l[d] = [String(r['적은사람'] || ''), fmt_(at)]; }
  });
  if (Object.keys(need).length) students.forEach(function (r) { var c = String(r['학생코드'] || ''); if (need[c]) { people[c] = String(r['표시이름'] || ''); sg[c] = pGradeLabel_(r['학교'], r['학년']); } });
  var list = keys.map(function (k) {
    var x = cls[k]; x.s.sort(function (a, b) { return String(people[a] || '').localeCompare(String(people[b] || ''), 'ko'); }); return x; });
  return { people: people, sg: sg, classes: list };
}
function tBoot_(me) {
  var today = tToday_(), from = tDayAdd_(today, -(T_BOOT_DAYS - 1)), dc = tTodayDay_();
  pRowsT_('학생'); pRowsT_('출결');                     // 읽기는 여기서(이름표 read 학생 · read 출결) — 아래 이름표는 만드는 시간만
  console.time('boot build today');
  var all = tAllowed_(me), want = {};
  Object.keys(all).forEach(function (k) { if (tWeekdays_(all[k].ban).indexOf(dc) >= 0) want[k] = all[k].ban; });
  var part = tBuild_(want, today, today), byK = {};
  part.classes.forEach(function (x) { byK[tBanKey_(x.ban)] = x; });
  var list = Object.keys(all).map(function (k) { var x = byK[k]; if (x) { x.n = x.s.length; return x; } return { ban: all[k].ban, n: all[k].n }; });
  list.sort(function (a, c) { return a.ban.localeCompare(c.ban, 'ko'); });
  console.timeEnd('boot build today');
  return { ok: true, me: { name: me.name, role: me.role, subj: me.subj, out: outSubjOf_(me).length > 0 }, today: today, from: from,
           editDays: me.all ? 0 : T_EDIT_DAYS, viewDays: me.all ? 0 : T_VIEW_DAYS, marks: T_MARKS,
           people: part.people, sg: part.sg, classes: list, part: 1 };
}
// 뒤에서 채우기: 요청한 반(볼 수 있는 것만)의 명단 + 지난 14일. bans 가 없으면 볼 반 전부
function tMore_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  pRowsT_('학생'); pRowsT_('출결');
  console.time('boot build rest');
  var all = tAllowed_(me), want = {};
  if (Array.isArray(b.bans)) b.bans.slice(0, 200).forEach(function (x) { var k = tBanKey_(str_(x, 80)); if (all[k]) want[k] = all[k].ban; });
  else Object.keys(all).forEach(function (k) { want[k] = all[k].ban; });
  var today = tToday_(), from = tDayAdd_(today, -(T_BOOT_DAYS - 1));
  var part = tBuild_(want, from, today);
  console.timeEnd('boot build rest');
  return { ok: true, today: today, from: from, people: part.people, sg: part.sg, classes: part.classes };
}
function tBootReq_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  return tBoot_(me);
}

function tLogin_(b) {
  var code = str_(b.code, 512);
  if (!code || !/^[\w-]+$/.test(code)) return { ok: false, error: 'bad' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' };
  pGlobalCount_();
  var ku = null;
  try { ku = kakaoUserId_(code, prop_('KAKAO_TEACHER_REDIRECT_URI')); } catch (err) { console.error('kakao'); }
  if (!ku) { pLog_('t_login_fail'); return { ok: false, error: 'kakao' }; }
  var kh = pHash_('k:' + ku.id); ku = null;                       // 회원번호·전화번호는 여기서 버림
  var hit = tFind_(kh);
  if (!hit) {
    var ticket = pRandom_();
    CacheService.getScriptCache().put('tx_' + ticket, kh, T_TICKET_SEC);
    return { ok: false, error: 'need_apply', ticket: ticket };
  }
  var st = String(hit.r['상태'] || '');
  if (st === '끊음') { pLog_('t_login_blocked'); return { ok: false, error: 'blocked' }; }
  if (st !== '승인') return { ok: false, error: 'pending', name: String(hit.r['이름'] || '') };
  pLog_('t_login_ok');
  var token = pRandom_();
  CacheService.getScriptCache().put('tt_' + token, JSON.stringify({ k: kh }), T_SESSION_SEC);
  return { ok: true, token: token, ttl: T_SESSION_SEC, boot: tBoot_(tMeOf_(kh)) };   // 로그인과 처음 자료를 한 번에(왕복 하나 줄임)
}

/* 처음 한 번: 이름·담당 과목 → 「선생님」 탭에 대기 줄 하나(카카오 계정 하나에 한 줄) */
function tApply_(b) {
  var ticket = str_(b.ticket, 80), cache = CacheService.getScriptCache();
  var kh = /^[0-9a-f]{64}$/.test(ticket) ? cache.get('tx_' + ticket) : null;
  if (!kh) return { ok: false, error: 'expired' };
  var name = str_(b.name, 20).replace(/\s+/g, ''), subj = str_(b.subject, 30);
  if (name.length < 2 || !subj) return { ok: false, error: 'missing' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' };
  pGlobalCount_();
  if (tFind_(kh)) { cache.remove('tx_' + ticket); return { ok: true, pending: true }; }
  if (pRowsT_('선생님').filter(function (r) { return r['상태'] === '대기'; }).length >= T_PENDING_MAX) return { ok: false, error: 'busy' };
  var lock = LockService.getScriptLock();
  console.time('lock wait');
  var got = lock.tryLock(T_LOCK_MS);
  console.timeEnd('lock wait');
  if (!got) return { ok: false, error: 'busy' };
  try {
    console.time('write apply');
    var sh = pSheet_('선생님'), head = pHead_(sh);
    var v = { 카카오해시: kh, 이름: cell_(name), 과목: cell_(subj), 역할: '선생님', 상태: '대기', 신청시각: new Date(), 승인시각: '', 담당반: '' };
    sh.getRange(sh.getLastRow() + 1, 1, 1, head.length).setValues([head.map(function (h) { return v[h] !== undefined ? v[h] : ''; })]);
    console.timeEnd('write apply');
  } finally { lock.releaseLock(); }
  cache.remove('tx_' + ticket);
  pLog_('t_apply');
  console.time('mail');
  try {
    MailApp.sendEmail({ to: prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL,
      subject: '[선생님 출석부] 새 계정 신청 — 승인 대기 (' + name + ' · ' + subj + ')',
      body: '선생님 출석부에 새 계정 신청이 들어왔습니다.\n\n이름: ' + name + '\n담당 과목: ' + subj +
            '\n\n관리 화면 「선생님 계정」에서 승인·역할·담당반을 정해 주세요: https://theonemathsci.com/admin.html\n시각: ' + fmt_(new Date()) });
  } catch (err) { console.error('mail'); }
  console.timeEnd('mail');
  return { ok: true, pending: true };
}

/* 받아 둔 범위(지난 14일) 밖 날짜: 그날 그 반 명단 + 이미 적힌 값 */
function tRoster_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  var key = tBanKey_(str_(b.ban, 60));
  if (!key || !tCan_(me, key)) return { ok: false, error: 'forbidden' };
  var day = tDay_(b.date, me);
  if (!day.ok) return { ok: false, error: day.error };
  var students = tStudents_(key), have = {}, recs = {}, last = null;
  students.forEach(function (s) { have[s.c] = 1; });
  pRowsT_('출결').forEach(function (r) {
    if (pDay_(r['날짜']) !== day.d || tBanKey_(r['반']) !== key) return;
    var c = String(r['학생코드'] || '').trim(); if (!c) return;
    recs[c] = { s: String(r['상태'] || ''), m: String(r['메모'] || '') };
    var at = r['적은시각'] instanceof Date ? r['적은시각'] : null;
    if (at && (!last || at > last.at)) last = { at: at, by: String(r['적은사람'] || '') };
  });
  // 그날 적혔지만 지금 명단에 없는 학생(반 옮김·퇴원)도 보이게
  var miss = Object.keys(recs).filter(function (c) { return !have[c]; });
  if (miss.length) pRowsT_('학생').forEach(function (r) {
    var c = String(r['학생코드'] || ''); if (miss.indexOf(c) >= 0) students.push({ c: c, n: String(r['표시이름'] || ''), g: pGradeLabel_(r['학교'], r['학년']), x: 1 }); });
  students.forEach(function (s) { delete s.br; });
  return { ok: true, ban: (tClasses_()[key] || {}).ban || str_(b.ban, 60), date: day.d, canEdit: day.edit,
           students: students, recs: recs, last: last ? { by: last.by, at: fmt_(last.at) } : null };
}

/* 저장: 그날·그 반 줄을 한 번에 덮어씀. 옛 줄이 한 덩어리·같은 수면 그 자리에, 아니면 옛 줄 비우고 끝에 한 덩어리 */
/* 12-29 출석 견주기: base = 화면이 받았던 그날 값 { 학생코드: [상태, 메모] }. 없으면(옛 화면) 견주지 않음.
 * 시트가 이미 보낸 값과 같으면(저장은 됐는데 답만 못 받아 다시 보냄 · 같은 것을 누름) 다른 것으로 보지 않고 저장.
 * 다르면 changed(그 사이 다른 분이 고침), 지금 다니는 학생이 보낸 명단에 없으면 roster(못 본 새 학생). 둘 다 저장하지 않고 지금 값을 줌.
 * 반드시 잠근 안에서, 그 안에서 읽은 줄(oldBy)로 부름 — 밖에서 견주면 거의 동시에 누른 두 저장이 둘 다 지나감 */
function tDiff_(b, key, oldBy, col, list) {
  if (b.base === undefined) return null;
  var base = b.base;
  if (!base || typeof base !== 'object' || Array.isArray(base)) return { ok: false, error: 'bad' };
  var now = {}, sent = {}, sentV = {}, inBan = {}, last = null, students = tStudents_(key).map(function (s) { inBan[s.c] = 1; return { c: s.c, n: s.n, g: s.g }; });
  var was = function (c) { var v = Array.isArray(base[c]) ? base[c] : ['', '']; return [String(v[0] || '').trim(), String(v[1] || '').trim()]; };
  list.forEach(function (x) { var c = str_(x.c, 40); sent[c] = 1; sentV[c] = [String(x.s || '').trim(), String(x.m || '').trim()]; });
  Object.keys(oldBy).forEach(function (c) {
    var v = oldBy[c], m = v[col['메모']], at = v[col['적은시각']];
    now[c] = [String(v[col['상태']] || '').trim(), typeof m === 'string' || !m ? String(m || '').trim() : was(c)[1] || (sentV[c] || [])[1] || String(m)];   // 시트가 날짜 · 숫자로 바꾼 메모는 화면이 아는 글로
    if (at instanceof Date && (!last || at > last.at)) last = { at: at, by: String(v[col['적은사람']] || '') };
  });
  var differ = function (o, f) { return Object.keys(now).concat(Object.keys(o)).some(function (c) { var a = now[c] || ['', ''], z = f(c); return a[0] !== z[0] || a[1] !== z[1]; }); };
  var changed = differ(base, was) && differ(sentV, function (c) { return sentV[c] || ['', '']; });
  if (!changed && !students.some(function (s) { return !sent[s.c]; }) && !Object.keys(now).some(function (c) { return now[c][0] && !sent[c]; })) return null;
  var extra = Object.keys(now).filter(function (c) { return !inBan[c]; });       // 그날 적혔지만 지금 명단에 없는 학생(teacher_roster 와 같은 꼴)
  if (extra.length) pRowsT_('학생').forEach(function (r) { var c = String(r['학생코드'] || ''); if (extra.indexOf(c) >= 0) students.push({ c: c, n: String(r['표시이름'] || ''), g: pGradeLabel_(r['학교'], r['학년']), x: 1 }); });
  return { ok: false, error: changed ? 'changed' : 'roster', recs: now, students: students, last: last ? { by: last.by, at: fmt_(last.at) } : null };
}
function tSave_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  var key = tBanKey_(str_(b.ban, 60));
  if (!key || !tCan_(me, key)) return { ok: false, error: 'forbidden' };
  var day = tDay_(b.date, me);
  if (!day.ok) return { ok: false, error: day.error };
  if (!day.edit) return { ok: false, error: 'locked_day' };
  var list = Array.isArray(b.rows) ? b.rows.slice(0, T_ROWS_MAX) : [];
  if (!list.length) return { ok: false, error: 'bad' };
  for (var j = 0; j < list.length; j++) if (!list[j] || T_MARKS.indexOf(list[j].s) < 0) return { ok: false, error: 'mark' };
  var info = {};
  tStudents_(key).forEach(function (s) { info[s.c] = s; });
  var banName = (tClasses_()[key] || {}).ban || '';
  var lock = LockService.getScriptLock();
  console.time('lock wait');
  var got = lock.tryLock(T_LOCK_MS);
  console.timeEnd('lock wait');
  if (!got) return { ok: false, error: 'busy' };
  var now = new Date(), saved = 0, alerts = [];
  try {
    console.time('read 출결(lock)');
    var sh = pSheet_('출결'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    var vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [];
    console.timeEnd('read 출결(lock)');
    if (col['학생코드'] === undefined || col['날짜'] === undefined || col['반'] === undefined || col['상태'] === undefined) return { ok: false, error: 'sheet' };
    var old = [], oldBy = {};
    vals.forEach(function (v, i) {
      if (pDay_(v[col['날짜']]) === day.d && tBanKey_(v[col['반']]) === key) {
        old.push(i); oldBy[String(v[col['학생코드']]).trim()] = v;
        if (!banName) banName = String(v[col['반']]).trim();
      }
    });
    var diff = tDiff_(b, key, oldBy, col, list);                      // 12-29 그 사이 다른 분이 고쳤으면 저장하지 않고 지금 값을 돌려줌
    if (diff) return diff;
    if (!banName) banName = str_(b.ban, 60);
    var out = [], seen = {}, alerts = [];
    list.forEach(function (x) {
      var c = str_(x.c, 40);
      if (!c || seen[c] || (!info[c] && !oldBy[c])) return;          // 그 반 명단(또는 그날 이미 적힌 줄) 학생만
      seen[c] = 1;
      var was = oldBy[c] ? String(oldBy[c][col['상태']] || '').trim() : '';
      if ((x.s === '결석' || x.s === '지각') && x.s !== was) alerts.push({ c: c, s: x.s });   // 12-03 알림톡: 새로 결석·지각이 된 학생만
      var br = info[c] ? info[c].br : (col['지점'] !== undefined ? String(oldBy[c][col['지점']] || '') : '');
      var rec = { 학생코드: cell_(c), 날짜: "'" + day.d, 지점: cell_(br), 반: cell_(banName), 상태: x.s,
                  메모: cell_(str_(x.m, 200)), 적은사람: cell_(me.name), 적은시각: now };
      out.push(head.map(function (h) { return rec[h] !== undefined ? rec[h] : ''; }));
    });
    if (!out.length) return { ok: false, error: 'bad' };
    console.time('write 출결');
    var block = old.length && (old[old.length - 1] - old[0] === old.length - 1);
    if (block && old.length === out.length) sh.getRange(old[0] + 2, 1, out.length, head.length).setValues(out);
    else {
      if (old.length) sh.getRangeList(old.map(function (i) { return sh.getRange(i + 2, 1, 1, head.length).getA1Notation(); })).clearContent();
      sh.getRange(n + 1, 1, out.length, head.length).setValues(out);
    }
    SpreadsheetApp.flush();                                          // 12-29 다음 저장이 옛 값과 견주지 않게
    console.timeEnd('write 출결');
    saved = out.length;
  } finally { lock.releaseLock(); }
  pLog_('t_save');
  // 알림톡(결석·지각): 모아 두면 요청 끝 pFlush_ 에서 한 번에 보냄. 같은 학생·날·종류는 발송 탭으로 한 번만
  (alerts || []).forEach(function (a) {
    var nm = info[a.c] ? info[a.c].n : '';
    if (!nm) pRowsT_('학생').forEach(function (r) { if (String(r['학생코드']) === a.c) nm = String(r['표시이름'] || ''); });
    atQueue_(a.c, a.s, atTelOf_(a.c), { 학생: nm, 반: banName, 날짜: atDayLabel_(day.d) }, day.d);
  });
  return { ok: true, saved: saved, last: { by: me.name, at: fmt_(now) } };
}

/* ══ 주간 테스트 점수 (teacher.html 「주간 테스트」) — 12-23 ══════════════════════════════
 * 원본 = 학부모용 시트 「주간테스트」 탭 하나(testImport·parentData_ 와 같은 탭). 한 줄 = 학생 한 명의 한 회차.
 * 같은 줄 = 학생코드 + 시험 + 회차 + 반(반은 tBanKey_ 로 맞춤 — 이름·회차가 같아도 다른 반이면 다른 묶음).
 * 묶음 = 시험 + 회차 + 반. 반평균·등수·인원은 저장할 때마다 묶음 전체를 서버가 다시 셈(tTestStat_ — testImport 와 한 함수).
 * 결시 = 점수 칸에 「결시」 글자. 평균·인원·등수에서 빠지고 등수 칸은 빔.
 * 공개 칸: 「대기」 = 학부모 화면·성적 알림에서 뺌 · 「공개」 또는 빈 칸(옛 줄) = 보임. 판정은 tTestShown_ 하나로.
 *   값이 하나라도 바뀌어 저장되면 묶음 전체가 다시 대기(평균·등수가 같이 바뀌므로). 바뀐 것이 없으면 그대로 둠(다시 보내기로 공개가 풀리지 않게).
 * 권한 = 출석과 같음: 선생님·조교 = 담당반·7일 안, 실장·원장 = 모든 반. 공개는 실장·원장만, 공개한 점수를 고치는 것도 실장·원장만.
 * 안 넣은 반: 수업 요일(화면이 셈)과 휴강일로 그 주에 넣어야 하는지 가름. 시험이 없는 주는 「시험없음」 탭에 한 줄. */
var T_TEST_OPEN = 'confirm';   // 'confirm' = 원장·실장이 「확인하고 공개」 해야 학부모에게 보임 · 'now' = 저장하면 바로 보임
var T_DUTY = 'both';           // 「점수를 안 넣은 반」 표시: 'both' 보임 · 'none' 안 보임 (어느 값이든 입력은 막지 않음)
var T_DUTY_FROM = '2027-01-11';   // 이 날(월요일)이 든 주부터 셈 — 올리는 날에 맞춰 고침(앞 주까지 「안 넣음」으로 뜨지 않게)
var T_DUTY_SKIP = /클리닉|면접/;   // 주간 테스트를 보지 않는 반(반 이름으로 가름) — 표시에서만 뺌, 점수는 넣을 수 있음
var T_ABSENT = '결시', T_TEST_HOLD = '대기', T_TEST_SHOWN = '공개';
var T_TEST_MAX = 1000, T_TEST_UNITS = 12, T_TEST_RECENT = 12;
// 과목 단원(고르는 칸에만 씀 — 고쳐도 이미 저장한 줄은 그대로). re = 반 이름에서 과목을 알아보는 꼴, 위에서부터 먼저 맞는 것. 못 알아보면 선생님의 「과목」 칸으로
var T_UNITS = [
  { k: '통합과학', re: /통합과학|통과/, u: ['물질의 규칙성', '자연의 구성 물질', '역학적 시스템', '지구 시스템', '생명 시스템', '화학 변화', '생물 다양성', '에너지 전환'] },
  { k: '물리', re: /물리|역학|전자기/, u: ['힘과 운동', '운동량·충격량', '역학적 에너지', '열역학', '전기장', '자기장·전자기 유도', '파동', '빛과 물질'] },
  { k: '화학', re: /화학/, u: ['몰과 화학식량', '화학 반응식', '원자 구조', '전자 배치·주기율', '화학 결합', '분자 구조와 성질', '화학 평형', '산과 염기', '산화 환원'] },
  { k: '생명', re: /생명|생물|유전/, u: ['세포와 물질대사', '소화·순환·호흡·배설', '신경계', '호르몬·항상성', '방어 작용', '염색체와 세포 분열', '유전', '진화와 분류', '생태계'] },
  { k: '지구과학', re: /지구|지학|천문/, u: ['판 구조론', '암석과 지질 구조', '지층과 화석', '대기와 날씨', '해양', '기후 변화', '태양계', '별', '은하와 우주'] },
  { k: '확률과 통계', re: /확통|확률/, u: ['경우의 수', '확률', '통계'] },
  { k: '미적분', re: /미적/, u: ['함수의 극한과 연속', '미분', '적분'] },
  { k: '공통수학', re: /공수|공통수학/, u: ['다항식', '방정식과 부등식', '경우의 수', '행렬', '도형의 방정식', '집합과 명제', '함수와 그래프'] },
  { k: '대수', re: /대수/, u: ['지수함수와 로그함수', '삼각함수', '수열'] }
];
function tUnitKey_(ban, subj) {
  var hit = function (t) { for (var i = 0; i < T_UNITS.length; i++) if (T_UNITS[i].re.test(String(t || ''))) return T_UNITS[i].k; return ''; };
  return hit(ban) || hit(subj);
}
// 학부모에게 보여도 되는 줄인가(학부모 화면·성적 알림이 함께 씀)
function tTestShown_(r) { return String(r['공개'] === undefined || r['공개'] === null ? '' : r['공개']).trim() !== T_TEST_HOLD; }
// 회차 글자 맞춤: 숫자면 앞 0 을 뗌(「06」 = 6)
function tTestNo_(v) { var t = String(v === undefined || v === null ? '' : v).trim(); return /^\d{1,3}$/.test(t) ? String(Number(t)) : t; }
function tTestName_(v) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim(); }
function tTestKey_(ban, ex, no) { return tBanKey_(ban) + '|' + tTestName_(ex) + '|' + tTestNo_(no); }
function tTestScored_(v) { return v !== '' && v !== null && v !== undefined && !isNaN(Number(v)); }
// 점수 있는 줄들(배열)의 반평균·인원·등수 칸을 채움. 같은 점수 = 같은 등수. testImport 와 tTestSave_ 가 같이 씀
function tTestStat_(mem, col) {
  var scores = mem.map(function (v) { return Number(v[col['점수']]); }), avg = scores.reduce(function (s, x) { return s + x; }, 0) / (scores.length || 1);
  mem.forEach(function (v) { var s = Number(v[col['점수']]);
    v[col['반평균']] = Math.round(avg * 10) / 10; v[col['인원']] = scores.length; v[col['등수']] = 1 + scores.filter(function (o) { return o > s; }).length; });
  return { avg: scores.length ? Math.round(avg * 10) / 10 : '', of: scores.length };
}
// 시트에 다시 쓸 때: 날짜·숫자꼴·수식꼴 글자는 글자 그대로 남게 앞에 '
function tTestCells_(v, head) { return v.map(function (c, i) { return typeof c === 'string' && c && (/^(날짜|넣은시각|확인한시각)$/.test(head[i]) || /^[=+\-@0-9]/.test(c)) ? "'" + c : c; }); }
// 묶음의 지금 모습 도장 — 원장·실장이 「본 그대로」만 공개되게(보는 사이 고쳤으면 다시 봄)
function tTestMark_(g, rows) {
  return pHash_('test:' + g.max + '|' + g.d + '|' + rows.map(function (x) { return [x.c, x.sc, x.w.join('/')].join(':'); }).sort().join('|')).slice(0, 16);
}
// 묶음 하나 → 화면 자료. list = 머리 이름으로 읽은 줄들
function tTestGroup_(list) {
  var g = { e: '', no: '', d: '', d0: '', max: '', avg: '', of: 0, abs: 0, st: '', ban: '' }, rows = [], hold = false, shown = false;
  list.forEach(function (r) {
    var sc = r['점수'] === T_ABSENT ? T_ABSENT : (tTestScored_(r['점수']) ? Number(r['점수']) : ''), d = pDay_(r['날짜']);
    if (d >= g.d) g.d = d;                                             // d = 가장 늦은 날(화면에 보임) · d0 = 가장 이른 날(고칠 수 있는지)
    if (!g.d0 || d < g.d0) g.d0 = d;
    g.e = tTestName_(r['시험']); g.no = tTestNo_(r['회차']); g.ban = String(r['반'] || '').trim();
    var at = tTestAt_(r['넣은시각']); if (r['넣은사람'] && at >= (g.at || '')) { g.by = String(r['넣은사람']); g.at = at; }
    if (r['확인한사람']) { g.oby = String(r['확인한사람']); g.oat = tTestAt_(r['확인한시각']); }
    if (r['만점'] !== '' && g.max === '') g.max = Number(r['만점']) || '';
    if (sc === T_ABSENT) g.abs++; else if (sc !== '') { g.of++; g.avg = r['반평균']; }
    if (tTestShown_(r)) shown = true; else hold = true;
    rows.push({ c: String(r['학생코드'] || '').trim(), sc: sc, rk: r['등수'] === undefined ? '' : r['등수'], w: tBans_(r['틀린단원']) });
  });
  g.st = hold ? T_TEST_HOLD : (shown ? T_TEST_SHOWN : '');
  g.mark = tTestMark_(g, rows);
  rows.sort(function (a, b) { return (Number(a.rk) || 9999) - (Number(b.rk) || 9999); });
  return { g: g, rows: rows };
}
function tTestAt_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(v || '').trim(); }
function tTestNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
// 그 날이 든 주의 월요일
function tTestMon_(d) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7); return t.toISOString().slice(0, 10); }
function tTestAge_(d) { return Math.round((new Date(tToday_() + 'T00:00:00Z').getTime() - new Date(d + 'T00:00:00Z').getTime()) / 86400000); }
function tTestEdit_(me, d) { return me.all || !/^\d{4}-\d{2}-\d{2}$/.test(d) || tTestAge_(d) <= T_EDIT_DAYS; }

/* 받는 값 {token} → 볼 반 명단 + 반별 지난 회차 + 단원 + (실장·원장) 확인 기다리는 묶음
 *        {token, 반, 시험, 회차} → 그 묶음 하나(다시 열기) */
function tTestBoot_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  var one = b['시험'] !== undefined;
  if (one) {
    var k1 = tBanKey_(str_(b['반'], 60));
    if (!k1 || !tCan_(me, k1)) return { ok: false, error: 'forbidden' };
    var want = tTestKey_(k1, str_(b['시험'], 60), str_(b['회차'], 10));
    var list = pRowsT_('주간테스트').filter(function (r) { return r['학생코드'] && tTestKey_(r['반'], r['시험'], r['회차']) === want; });
    if (!list.length) return { ok: false, error: 'not found' };
    var G = tTestGroup_(list);
    if (!me.all && tTestAge_(G.g.d) > T_VIEW_DAYS) return { ok: false, error: 'old' };
    return tTestOut_(me, G);
  }
  var all = tAllowed_(me), cls = {}, people = {}, sg = {}, units = {};
  Object.keys(all).forEach(function (k) { cls[k] = { ban: all[k].ban, s: [], u: tUnitKey_(all[k].ban, me.all ? '' : me.subj), g: [] }; });
  pRowsT_('학생').forEach(function (r) {
    var c = String(r['학생코드'] || ''); if (r['상태'] === '퇴원' || !c) return;
    tBans_(r['반들']).forEach(function (bn) { var x = cls[tBanKey_(bn)]; if (!x) return; if (x.s.indexOf(c) < 0) x.s.push(c); people[c] = String(r['표시이름'] || ''); sg[c] = pGradeLabel_(r['학교'], r['학년']); });
  });
  var by = {};
  pRowsT_('주간테스트').forEach(function (r) {
    var k = tBanKey_(r['반']); if (!cls[k] || !r['학생코드']) return;
    var gk = tTestKey_(k, r['시험'], r['회차']); (by[gk] = by[gk] || { k: k, l: [] }).l.push(r);
  });
  var waits = [];
  Object.keys(by).forEach(function (gk) {
    var g = tTestGroup_(by[gk].l).g, x = cls[by[gk].k]; g.edit = tTestEdit_(me, g.d0) && tTestFree_(me, g); g.old = !me.all && tTestAge_(g.d) > T_VIEW_DAYS; delete g.mark; g.ban = x.ban; x.g.push(g);
    if (me.all && g.st === T_TEST_HOLD) waits.push(g);
  });
  var newer = function (a, c) { return a.d < c.d ? 1 : a.d > c.d ? -1 : (Number(c.no) || 0) - (Number(a.no) || 0); };
  var list2 = Object.keys(cls).map(function (k) {
    var x = cls[k]; x.g.sort(newer); x.g = x.g.slice(0, T_TEST_RECENT); if (x.u) units[x.u] = 1;
    x.s.sort(function (a, c) { return String(people[a]).localeCompare(String(people[c]), 'ko'); }); return x; });
  list2.sort(function (a, c) { return a.ban.localeCompare(c.ban, 'ko'); });
  T_UNITS.forEach(function (u) { if (units[u.k]) units[u.k] = u.u; });
  waits.sort(newer);
  // 안 넣은 반을 가리는 재료: 지난주 월요일부터 휴강일 · 「시험 없음」으로 적은 주. 휴강일은 정산 달력 것(날짜만 나감)
  var mon = tTestMon_(tToday_()), from = tDayAdd_(mon, -7), to = tDayAdd_(mon, 6);
  if (T_DUTY === 'both') {
    pRowsT_('시험없음').forEach(function (r) { var x = cls[tBanKey_(r['반'])], w = pDay_(r['주']); if (x && w >= from) (x.none = x.none || []).push(w); });
    var cal = fRows_('cal').reduce(function (a, x) { return a.concat(Array.isArray(x.doc.휴강일) ? x.doc.휴강일 : []); }, []).filter(function (q) { return q && q.날 >= from && q.날 <= to; });
    var codes = cal.some(function (q) { return q.반들 && q.반들.length; }) ? fAbsBan_(fRows_('plan')) : {};
    Object.keys(cls).forEach(function (k) {
      if (T_DUTY_SKIP.test(cls[k].ban)) cls[k].skip = true;
      cal.forEach(function (q) { if (!q.반들 || !q.반들.length || (codes[k] || []).some(function (c) { return q.반들.indexOf(c) >= 0; })) (cls[k].off = cls[k].off || []).push(q.날); });
    });
  }
  return { ok: true, today: tToday_(), editDays: me.all ? 0 : T_EDIT_DAYS, boss: me.all, open: T_TEST_OPEN, duty: T_DUTY, dutyFrom: tTestMon_(T_DUTY_FROM),
           ready: tTestReady_(), classes: list2, people: people, sg: sg, units: units, waits: waits };
}
// 선생님·조교는 확인 전(대기) 묶음만 고침 — 공개한 점수는 실장·원장만
function tTestFree_(me, g) { return me.all || T_TEST_OPEN === 'now' || g.st === T_TEST_HOLD; }
// 「공개」 칸이 있나(parentSetup 을 다시 돌렸나). 없으면 대기를 적을 수 없어 저장을 받지 않음 — 확인 전 점수가 그대로 보이는 일을 막음
function tTestReady_() { return T_TEST_OPEN === 'now' || pHead_(pSheet_('주간테스트')).indexOf('공개') >= 0; }
// 묶음 하나 답(다시 열기·저장·공개 뒤 같은 꼴): 지금 명단 밖 학생 이름도 같이
function tTestOut_(me, G, more) {
  var people = {}, sg = {}, need = {};
  G.rows.forEach(function (x) { need[x.c] = 1; });
  pRowsT_('학생').forEach(function (r) { var c = String(r['학생코드'] || ''); if (need[c]) { people[c] = String(r['표시이름'] || ''); sg[c] = pGradeLabel_(r['학교'], r['학년']); } });
  G.g.edit = tTestEdit_(me, G.g.d0) && tTestFree_(me, G.g);
  var out = { ok: true, g: G.g, rows: G.rows, people: people, sg: sg };
  Object.keys(more || {}).forEach(function (k) { out[k] = more[k]; });
  return out;
}

/* 저장. 받는 값 {token, 반, 날짜, 시험, 회차, 만점, rows: [{c, 점수: 숫자|'결시'|'', 틀린단원: []}], 고침}
 *   점수 '' = 이미 있던 줄이면 지움(비움), 없던 학생이면 건너뜀. 고침 = 이미 있는 회차를 열어서 고친다는 표시
 *   고침 없이 이미 있는 회차에 다른 점수·날짜를 보내면 'exists' (회차를 안 올려 지난 회차를 덮는 일을 막음) */
function tTestSave_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  var key = tBanKey_(str_(b['반'], 60));
  if (!key || !tCan_(me, key)) return { ok: false, error: 'forbidden' };
  var day = tDay_(b['날짜'], me);
  if (!day.ok) return { ok: false, error: day.error };
  if (!day.edit) return { ok: false, error: 'locked_day' };
  var ex = tTestName_(str_(b['시험'], 40)), no = tTestNo_(str_(b['회차'], 10)), num = /^\d{1,4}(\.\d{1,2})?$/;
  if (!ex) return { ok: false, error: 'exam' };
  var mxs = str_(b['만점'], 10), mx = num.test(mxs) ? Number(mxs) : 0;
  if (!(mx > 0 && mx <= T_TEST_MAX)) return { ok: false, error: 'max' };
  if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > T_ROWS_MAX) return { ok: false, error: 'bad' };
  var list = [], seen = {};
  for (var j = 0; j < b.rows.length; j++) {
    var x = b.rows[j], c = x ? str_(x.c, 40) : '';
    if (!c || seen[c]) return { ok: false, error: 'bad' };
    seen[c] = 1;
    var raw = typeof x['점수'] === 'number' || typeof x['점수'] === 'string' ? String(x['점수']).trim() : (x['점수'] === null || x['점수'] === undefined ? '' : 'x'), sc;
    if (raw === '' || raw === T_ABSENT) sc = raw;
    else { if (!num.test(raw) || Number(raw) > mx) return { ok: false, error: 'score', c: c }; sc = Number(raw); }
    var w = [];
    if (sc !== '' && sc !== T_ABSENT) (Array.isArray(x['틀린단원']) ? x['틀린단원'] : []).slice(0, T_TEST_UNITS).forEach(function (u) {
      u = str_(u, 30).replace(/[,\s]+/g, ' ').trim(); if (u && w.indexOf(u) < 0) w.push(u); });
    list.push({ c: c, sc: sc, w: w.join(', ') });
  }
  var info = {}; tStudents_(key).forEach(function (s) { info[s.c] = s; });
  var banName = (tClasses_()[key] || {}).ban || str_(b['반'], 60);
  var lock = LockService.getScriptLock();
  console.time('lock wait');
  var got = lock.tryLock(T_LOCK_MS);
  console.timeEnd('lock wait');
  if (!got) return { ok: false, error: 'busy' };
  var G = null, changed = false;
  try {
    console.time('read 주간테스트(lock)');
    var sh = pSheet_('주간테스트'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    var vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [];
    console.timeEnd('read 주간테스트(lock)');
    if (['학생코드', '날짜', '회차', '시험', '점수', '만점', '반평균', '등수', '인원', '틀린단원', '반'].some(function (h) { return col[h] === undefined; })) return { ok: false, error: 'sheet' };
    if (T_TEST_OPEN !== 'now' && col['공개'] === undefined) return { ok: false, error: 'setup' };
    var want = tTestKey_(key, ex, no), mine = {}, idx = [], last = '';
    vals.forEach(function (v, i) {
      var c0 = String(v[col['학생코드']]).trim(); if (!c0 || tTestKey_(v[col['반']], v[col['시험']], v[col['회차']]) !== want) return;
      if (mine[c0] === undefined) mine[c0] = i;
      idx.push(i); var d0 = pDay_(v[col['날짜']]); if (d0 > last) last = d0;
    });
    if (!idx.length && !/^\d{1,3}$/.test(no)) return { ok: false, error: 'no' };
    if (idx.some(function (i) { return !tTestEdit_(me, pDay_(vals[i][col['날짜']])); })) return { ok: false, error: 'locked_day' };   // 오늘 날짜로 보내 옛 회차를 고치는 길도 막음
    for (var q = 0; q < list.length; q++) if (!info[list[q].c] && mine[list[q].c] === undefined) return { ok: false, error: 'student' };   // 이 반 명단(또는 이 회차에 이미 있는 학생)만
    var same = function (v, y) { var o = v[col['점수']]; return (tTestScored_(o) ? Number(o) : String(o).trim()) === y.sc && tBans_(v[col['틀린단원']]).join(', ') === y.w; };
    if (idx.length && !b['고침'] && (last !== day.d || list.some(function (y) { return mine[y.c] !== undefined && y.sc !== '' && !same(vals[mine[y.c]], y); })))
      return { ok: false, error: 'exists', d: last, n: idx.length };
    var shown = idx.some(function (i) { return tTestShown_(tTestObj_(head, vals[i])); }), now = tTestNow_();
    var put = function (v, h, x) { if (col[h] !== undefined) v[col[h]] = x; };
    var stamp = function (v) { put(v, '넣은사람', me.name); put(v, '넣은시각', now); };
    var touch = {}, adds = [];
    list.forEach(function (y) {
      var i = mine[y.c];
      if (y.sc === '') { if (i !== undefined) { vals[i] = head.map(function () { return ''; }); touch[i] = 1; idx.splice(idx.indexOf(i), 1); changed = true; } return; }
      var v = i !== undefined ? vals[i] : head.map(function () { return ''; });
      if (i === undefined || !same(v, y)) { changed = true; stamp(v); }
      v[col['학생코드']] = y.c; v[col['점수']] = y.sc; v[col['틀린단원']] = y.w;
      if (i === undefined) { v[col['날짜']] = day.d; adds.push(v); }
    });
    var grp = idx.map(function (i) { return vals[i]; });
    grp.concat(adds).forEach(function (v) {                              // 묶음 공통 칸(날짜는 바꿨을 때만 — 늦게 본 학생의 자기 날짜를 지키려고)
      if (last !== day.d && pDay_(v[col['날짜']]) !== day.d) { v[col['날짜']] = day.d; changed = true; stamp(v); }
      if (Number(v[col['만점']]) !== mx) { v[col['만점']] = mx; changed = true; stamp(v); }
      v[col['회차']] = no; v[col['시험']] = ex; v[col['반']] = banName;
    });
    grp = grp.concat(adds);
    if (grp.some(function (v) { return tTestScored_(v[col['점수']]) && Number(v[col['점수']]) > mx; })) return { ok: false, error: 'score' };   // 안 보낸 줄이 새 만점을 넘음
    if (!grp.length && !Object.keys(touch).length) return { ok: false, error: 'bad' };
    if (changed && !me.all && T_TEST_OPEN !== 'now' && shown) return { ok: false, error: 'opened' };
    if (changed) {
      var st = tTestStat_(grp.filter(function (v) { return tTestScored_(v[col['점수']]); }), col);
      grp.forEach(function (v) {
        if (!tTestScored_(v[col['점수']])) { v[col['반평균']] = st.avg; v[col['인원']] = st.of; v[col['등수']] = ''; }
        if (col['공개'] !== undefined) v[col['공개']] = T_TEST_OPEN === 'now' ? T_TEST_SHOWN : T_TEST_HOLD;
        put(v, '확인한사람', ''); put(v, '확인한시각', '');
      });
      console.time('write 주간테스트');
      idx.forEach(function (i) { touch[i] = 1; });
      tTestWrite_(sh, head, vals, Object.keys(touch).map(Number));
      if (adds.length) sh.getRange(n + 1, 1, adds.length, head.length).setValues(adds.map(function (v) { return tTestCells_(v, head); }));
      SpreadsheetApp.flush();
      console.timeEnd('write 주간테스트');
    }
    G = grp.length ? tTestGroup_(grp.map(function (v) { return tTestObj_(head, v); })) : null;
  } finally { lock.releaseLock(); }
  if (changed) pLog_('t_test_save');
  if (!G) return { ok: true, gone: true, saved: 0 };
  return tTestOut_(me, G, { saved: G.rows.length, changed: changed });
}
function tTestObj_(head, v) { var o = {}; head.forEach(function (h, i) { o[h] = typeof v[i] === 'string' ? v[i].trim() : v[i]; }); return o; }
// 바뀐 줄만, 붙어 있는 줄은 한 덩어리로
function tTestWrite_(sh, head, vals, idx) {
  idx.sort(function (a, b) { return a - b; });
  for (var i = 0; i < idx.length;) {
    var j = i; while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    sh.getRange(idx[i] + 2, 1, j - i + 1, head.length).setValues(vals.slice(idx[i], idx[j] + 1).map(function (v) { return tTestCells_(v, head); }));
    i = j + 1;
  }
}

/* 확인하고 공개(원장·실장). 받는 값 {token, 반, 시험, 회차, mark} — mark = 미리 보기 때 받은 도장. 그 사이 점수가 바뀌었으면 'changed' + 새 모습 */
function tTestOpen_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  if (!me.all) return { ok: false, error: 'forbidden' };
  var key = tBanKey_(str_(b['반'], 60)), want = tTestKey_(key, str_(b['시험'], 60), str_(b['회차'], 10));
  if (!key) return { ok: false, error: 'bad' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(T_LOCK_MS)) return { ok: false, error: 'busy' };
  var G = null;
  try {
    var sh = pSheet_('주간테스트'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    if (col['공개'] === undefined) return { ok: false, error: 'setup' };
    var vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [], idx = [];
    vals.forEach(function (v, i) { if (String(v[col['학생코드']]).trim() && tTestKey_(v[col['반']], v[col['시험']], v[col['회차']]) === want) idx.push(i); });
    if (!idx.length) return { ok: false, error: 'not found' };
    var look = function () { return tTestGroup_(idx.map(function (i) { return tTestObj_(head, vals[i]); })); };
    G = look();
    if (str_(b.mark, 20) !== G.g.mark) { var now = tTestOut_(me, G); now.ok = false; now.error = 'changed'; return now; }
    var hold = idx.filter(function (i) { return String(vals[i][col['공개']]).trim() === T_TEST_HOLD; });
    if (hold.length) {
      var now2 = tTestNow_();
      hold.forEach(function (i) { vals[i][col['공개']] = T_TEST_SHOWN; if (col['확인한사람'] !== undefined) vals[i][col['확인한사람']] = me.name; if (col['확인한시각'] !== undefined) vals[i][col['확인한시각']] = now2; });
      tTestWrite_(sh, head, vals, hold);
      SpreadsheetApp.flush(); pLog_('t_test_open'); G = look();
    }
  } finally { lock.releaseLock(); }
  return tTestOut_(me, G);
}

/* 「이번 주 시험 없음」. 받는 값 {token, 반, 주(월요일), 끄기} — 이번 주와 지난주만(실장·원장도). 그 주에 넣은 점수가 있으면 'has' */
function tTestNone_(b) {
  var me = tMe_(b.token);
  if (!me) return { ok: false, error: 'session' };
  var key = tBanKey_(str_(b['반'], 60)), w = str_(b['주'], 10), mon = tTestMon_(tToday_());
  if (!key || !tCan_(me, key)) return { ok: false, error: 'forbidden' };
  if (w !== mon && w !== tDayAdd_(mon, -7)) return { ok: false, error: 'date' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(T_LOCK_MS)) return { ok: false, error: 'busy' };
  try {
    var ban = (tClasses_()[key] || {}).ban; if (!ban) return { ok: false, error: 'forbidden' };
    var end = tDayAdd_(w, 6);
    if (!b['끄기'] && pRows_(pSheet_('주간테스트')).some(function (r) { var d = pDay_(r['날짜']); return r['학생코드'] && tBanKey_(r['반']) === key && d >= w && d <= end; })) return { ok: false, error: 'has' };
    var sh = pSheet_('시험없음'), head = pHead_(sh), at = [];
    pRows_(sh).forEach(function (r, i) { if (tBanKey_(r['반']) === key && pDay_(r['주']) === w) at.push(i + 2); });
    if (b['끄기']) at.reverse().forEach(function (i) { sh.deleteRow(i); });
    else if (!at.length) { var v = { 주: "'" + w, 반: ban, 적은사람: me.name, 적은시각: "'" + tTestNow_() }; sh.appendRow(head.map(function (h) { return v[h] === undefined ? '' : v[h]; })); }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  pLog_('t_test_none');
  return { ok: true, 반: ban, 주: w, none: !b['끄기'] };
}

/* ── 관리 화면(admin.html) — 01-02 하나로: 원장·실장의 출석부 세션(카카오). 누가 했는지 알 수 있게 비밀번호로는 못 바꿈 ──
 * 원장님 본인: 권한 이름(「원장」)은 실장님 계정에도 있어 가를 수 없음 → 원장님 카카오 계정의 표시(해시)를 스크립트 속성 OWNER_KEY 에 한 번 넣고 그것만 봄.
 *   넣는 법: 속성 OWNER_NAME 에 원장님 이름(「선생님」 탭의 이름과 같게) → 편집기에서 ownerSet() 한 번(OWNER_NAME 은 저절로 지움). 화면·응답에는 값이 안 나감.
 *   값이 없으면 아무도 원장님으로 보지 않음(정산 승인 · 역할 바꾸기가 모두 막힘). */
function owner_(me) { var v = prop_('OWNER_KEY'); return !!(v && me && me.k && v === pHash_('owner|' + me.k)); }
function ownerSet() {
  var n = pName_(prop_('OWNER_NAME') || ''), hit = pRows_(pSheet_('선생님')).filter(function (r) { return n && r['상태'] === '승인' && r['역할'] === '원장' && pName_(r['이름']) === n && /^[0-9a-f]{64}$/.test(String(r['카카오해시'])); });
  if (hit.length !== 1) { console.log('못 정함: 속성 OWNER_NAME 과 이름이 같은 「원장 · 승인」 계정이 ' + hit.length + '개입니다(한 개여야 함)'); return false; }
  var P = PropertiesService.getScriptProperties();
  P.setProperty('OWNER_KEY', pHash_('owner|' + String(hit[0]['카카오해시']))); P.deleteProperty('OWNER_NAME');
  console.log('원장님 계정을 정했습니다'); return true;
}
function adm_(action, b) {
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('adm ' + action);
  try {
    b = b || {};
    var me = tMe_(b.token);
    if (!me) return { ok: false, error: 'session' };
    if (me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
    if (action === 'adm_me') return { ok: true, name: me.name, role: me.role, owner: owner_(me), ownerSet: !!prop_('OWNER_KEY') };
    if (action === 'adm_apply') return list_();
    if (action === 'adm_apply_set') return update_(b);
    if (action === 'adm_reviews') return reviewsList_();
    if (action === 'adm_review_set') return reviewUpdate_(b);
    if (action === 'adm_teachers') return tAdminList_();
    if (action === 'adm_teacher_set') return tAdminUpdate_(b, me);
    return { ok: false, error: 'unknown action' };
  } finally { pFlush_(); console.timeEnd('adm ' + action); P_REQ.on = false; }
}
// 줄 id = 카카오해시 앞 16자(해시 전체·카카오 값은 화면에 안 보냄)
function tAdminList_() {
  var rows = pRowsT_('선생님').filter(function (r) { return /^[0-9a-f]{64}$/.test(String(r['카카오해시'] || '')); }).map(function (r) {
    return { id: String(r['카카오해시']).slice(0, 16), name: String(r['이름'] || ''), subj: String(r['과목'] || ''),
             role: String(r['역할'] || '선생님'), status: String(r['상태'] || '대기'), at: fmt_(r['신청시각']), okAt: fmt_(r['승인시각']),
             bans: tBans_(r['담당반']), osubj: tBans_(r['출력과목']), own: owner_({ k: String(r['카카오해시']) }) };
  });
  rows.reverse();
  var m = tClasses_(), classes = Object.keys(m).map(function (k) { return { ban: m[k].ban, n: m[k].n, clinic: tIsClinic_(k) }; });
  classes.sort(function (a, c) { return a.ban.localeCompare(c.ban, 'ko'); });
  return { ok: true, rows: rows, classes: classes, roles: T_ROLES, status: T_STATUS,
           osubjAll: OUT_SUBJ.map(function (x) { return { k: x.k, n: x.n, c: x.c, g: x.g }; }) };   // 12-15 「출력 과목 고르기」 목록
}
function tAdminUpdate_(b, me) {
  var id = str_(b.id, 16);
  if (!/^[0-9a-f]{16}$/.test(id)) return { ok: false, error: 'bad' };
  if (T_STATUS.indexOf(b.status) < 0 || T_ROLES.indexOf(b.role) < 0) return { ok: false, error: 'bad' };
  var m = tClasses_(), bans = [], seen = {};
  (Array.isArray(b.bans) ? b.bans.slice(0, 80) : []).forEach(function (x) {
    var k = tBanKey_(str_(x, 60)); if (!k || seen[k]) return; seen[k] = 1;
    var bn = m[k] ? m[k].ban : str_(x, 60);                            // 학생 탭 글자로 맞춤(지금 학생 없는 반은 적은 그대로)
    if (tRoleOk_(b.role, bn)) bans.push(bn);                           // 강사 = 클리닉 뺌 · 조교 = 클리닉만
  });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(T_LOCK_MS)) return { ok: false, error: 'busy' };
  try {
    var sh = pSheet_('선생님'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    if (n < 2) return { ok: false, error: 'not found' };
    var vals = sh.getRange(2, 1, n - 1, head.length).getValues(), at = -1;
    for (var i = 0; i < vals.length; i++) if (String(vals[i][col['카카오해시']]).slice(0, 16) === id) { if (at >= 0) return { ok: false, error: 'dup' }; at = i; }
    if (at < 0) return { ok: false, error: 'not found' };
    var row = vals[at], boss = /^(실장|원장)$/;
    if (owner_({ k: String(row[col['카카오해시']]) })) return { ok: false, error: 'own' };                 // 01-02 원장님 계정은 화면에서 못 바꿈(스스로 막히지 않게)
    if (!owner_(me) && (boss.test(String(row[col['역할']])) || boss.test(b.role))) return { ok: false, error: 'owner_only' };   // 실장·원장 역할은 원장님 본인만 주고 뺌
    if (b.status === '승인' && row[col['상태']] !== '승인' && col['승인시각'] !== undefined) row[col['승인시각']] = new Date();
    row[col['상태']] = b.status; row[col['역할']] = b.role;
    if (col['담당반'] !== undefined) row[col['담당반']] = bans.join(', ');
    var osubj = null;   // 12-15 출력 과목: 보낸 때만 바꿈(OUT_SUBJ 키만). 칸이 없으면(parentSetup 전) 다른 칸은 저장하고 warn
    if (Array.isArray(b.osubj)) {
      osubj = []; b.osubj.slice(0, 40).forEach(function (x) { x = str_(x, 30); if (OUT_BY[x] && osubj.indexOf(x) < 0) osubj.push(x); });
      if (col['출력과목'] !== undefined) row[col['출력과목']] = osubj.join(', ');
    }
    // 읽어 온 글자를 다시 쓸 때 수식으로 읽히지 않게(이름·과목이 = 로 시작했으면 ' 를 다시 붙임)
    sh.getRange(at + 2, 1, 1, head.length).setValues([row.map(function (x) { return typeof x === 'string' ? cell_(x) : x; })]);
  } finally { lock.releaseLock(); }
  return { ok: true, bans: bans, osubj: osubj, warn: (osubj && col['출력과목'] === undefined) ? 'no_osubj_col' : '' };
}

/* ══ 수강 상담 기록 (counsel.html) — 12-03 원장님 「상담기록도 홈페이지에서」 ═══════════════════
 * 학원관리 아티팩트 「수강 상담」 탭(mk_consult.py · db consult)을 옮김. 원장·실장만(선생님 출석부 세션 tt_ 토큰 그대로 — 따로 로그인 없음).
 * 시트 = 학부모용 시트 「상담」 탭(PH['상담']). 학생 한 명 한 줄, 과목·기록은 JSON 글자 한 칸.
 * 액션: consult_list · consult_save(doc) · consult_delete(id) — doPost 에서 비밀번호 검사 앞. 서버가 역할 확인(선생님·조교 거부).
 * 한 요청: 시트 한 번 열기 · 탭 getValues 한 번 · 저장은 그 줄만 setValues(ID 로 찾고 없으면 붙임) · tryLock 8초.
 * 글자 칸은 앞에 ' 를 붙여 씀(번호·날짜처럼 보이는 글자가 숫자·날짜로 바뀌지 않게).
 * 로그: console.time 이름표만(이름·번호 없음). 연락처는 응답(원장·실장에게만)과 시트에만. */
var C_STATUS = ['확정', '상담 중', '테스트만', '미연락', '등록 안 함'];
function consult_(action, b) {
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('consult ' + action);
  try {
    var me = tMe_((b || {}).token);
    if (!me) return { ok: false, error: 'session' };
    if (me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
    if (action === 'consult_list') return cList_();
    if (action === 'consult_save') return cSave_(b, me);
    if (action === 'consult_delete') return cDelete_(b);
    return { ok: false, error: 'unknown action' };
  } finally { pFlush_(); console.timeEnd('consult ' + action); P_REQ.on = false; }
}
function cTxt_(v) { v = String(v == null ? '' : v); return v ? "'" + v : ''; }
function cJson_(v, d) { try { var o = JSON.parse(String(v || '')); return Array.isArray(o) ? o : d; } catch (err) { return d; } }
function cDoc_(r) {
  return { id: String(r['ID'] || ''), 이름: String(r['이름'] || ''), 학교: String(r['학교'] || ''), 학년: String(r['학년'] || ''),
           구분: String(r['구분'] || ''), 연락처: String(r['연락처'] || ''), 상태: String(r['상태'] || ''), 과목: cJson_(r['과목'], []),
           테스트: String(r['테스트'] || ''), 다음: String(r['다음'] || ''), 기록: cJson_(r['기록'], []),
           만든때: fmt_(r['만든때']), 고친때: fmt_(r['고친때']), 누가: String(r['누가'] || '') };
}
function cList_() {
  var rows = pRowsT_('상담');
  console.time('consult build');
  var list = rows.filter(function (r) { return String(r['ID'] || '').trim(); }).map(cDoc_);
  console.timeEnd('consult build');
  return { ok: true, rows: list, status: C_STATUS };
}
// 받은 doc → 시트 한 줄(머리 순서). 값 다듬기·길이 자르기
function cClean_(d) {
  d = d || {};
  var subj = (Array.isArray(d.과목) ? d.과목 : []).slice(0, 30).map(function (x) { return str_(x, 30); }).filter(String);
  var rec = (Array.isArray(d.기록) ? d.기록 : []).slice(0, 200).map(function (r) {
    r = r || {}; var day = str_(r.날, 10);
    return { 날: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '', 방법: str_(r.방법, 10), 내용: str_(r.내용, 2000) };
  }).filter(function (r) { return r.날 || r.내용; });
  return { 이름: str_(d.이름, 30), 학교: str_(d.학교, 40), 학년: str_(d.학년, 20), 구분: str_(d.구분, 20), 연락처: str_(d.연락처, 200),
           상태: str_(d.상태, 20), 과목: subj, 테스트: str_(d.테스트, 200), 다음: str_(d.다음, 2000), 기록: rec };
}
function cRowOut_(head, id, v, made, now, who) {
  var m = { ID: cTxt_(id), 이름: cTxt_(v.이름), 학교: cTxt_(v.학교), 학년: cTxt_(v.학년), 구분: cTxt_(v.구분), 연락처: cTxt_(v.연락처),
            상태: cTxt_(v.상태), 과목: cTxt_(JSON.stringify(v.과목)), 테스트: cTxt_(v.테스트), 다음: cTxt_(v.다음),
            기록: cTxt_(JSON.stringify(v.기록)), 만든때: made || now, 고친때: now, 누가: cTxt_(who) };
  return head.map(function (h) { return m[h] !== undefined ? m[h] : ''; });
}
// 읽은 줄에서 ID 로 줄 번호(시트 줄) 찾기. 없으면 0
function cFindRow_(vals, col, id) {
  for (var i = 0; i < vals.length; i++) if (String(vals[i][col['ID']]).trim() === id) return i + 2;
  return 0;
}
function cSave_(b, me) {
  var d = b.doc || {}, id = str_(d.id, 40);
  if (id && !/^c[0-9a-z]{4,30}$/.test(id)) return { ok: false, error: 'bad' };
  if (!id) id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  var v = cClean_(d);
  if (!v.이름) return { ok: false, error: 'missing' };
  var lock = LockService.getScriptLock();
  console.time('lock wait');
  var got = lock.tryLock(8000);
  console.timeEnd('lock wait');
  if (!got) return { ok: false, error: 'busy' };
  var now = new Date(), row;
  try {
    console.time('read 상담(lock)');
    var sh = pSheet_('상담'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    var vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [];
    console.timeEnd('read 상담(lock)');
    if (col['ID'] === undefined) return { ok: false, error: 'sheet' };
    var at = cFindRow_(vals, col, id);
    var made = at && col['만든때'] !== undefined ? vals[at - 2][col['만든때']] : '';
    row = cRowOut_(head, id, v, made || now, now, me.name);
    console.time('write 상담');
    sh.getRange(at || n + 1, 1, 1, head.length).setValues([row]);
    console.timeEnd('write 상담');
  } finally { lock.releaseLock(); }
  pLog_('c_save');
  var out = { id: id, 만든때: fmt_(made || now), 고친때: fmt_(now), 누가: me.name };
  Object.keys(v).forEach(function (k) { out[k] = v[k]; });
  return { ok: true, doc: out };
}
function cDelete_(b) {
  var id = str_(b.id, 40);
  if (!/^c[0-9a-z]{4,30}$/.test(id)) return { ok: false, error: 'bad' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, error: 'busy' };
  try {
    var sh = pSheet_('상담'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    if (n < 2 || col['ID'] === undefined) return { ok: false, error: 'not found' };
    var at = cFindRow_(sh.getRange(2, 1, n - 1, head.length).getValues(), col, id);
    if (!at) return { ok: false, error: 'not found' };
    sh.deleteRow(at);
  } finally { lock.releaseLock(); }
  pLog_('c_delete');
  return { ok: true };
}
/* 편집기에서 한 번: 「상담_가져오기」 탭 A열(한 칸에 {"id":…,"doc":{…}} JSON 한 건, 첫 줄은 머리 「JSON」)을 「상담」 탭에 넣고
 * 가져오기 탭은 바로 비움. 같은 ID 가 이미 있으면 그 줄을 덮음. (PC 의 검수/_작업세션/상담_시트붙이기_1203.tsv 를 붙여 넣음)
 * JSON 한 칸으로 옮기는 까닭: 칸마다 붙이면 시트가 연락처·테스트 일정 같은 글자를 숫자·날짜로 바꿀 수 있어서 */
function consultImport() {
  var ss = pBook_(), raw = ss.getSheetByName('상담_가져오기');
  if (!raw || raw.getLastRow() < 2) { console.log('상담_가져오기 탭이 비어 있습니다'); return 0; }
  var src = raw.getRange(2, 1, raw.getLastRow() - 1, 1).getValues();
  var sh = pSheet_('상담'), head = pHead_(sh), col = colIndex_(head), now = new Date(), put = 0, bad = 0;
  var n = sh.getLastRow(), vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [], add = [];
  src.forEach(function (x) {
    var o = null; try { o = JSON.parse(String(x[0] || '')); } catch (err) { o = null; }
    if (!o || !o.doc || !/^c[0-9a-z]{4,30}$/.test(String(o.id || ''))) { if (String(x[0] || '').trim()) bad++; return; }
    var v = cClean_(o.doc), made = o.doc.만든때 ? new Date(o.doc.만든때) : now, mod = o.doc.고친때 ? new Date(o.doc.고친때) : now;
    if (isNaN(made.getTime())) made = now; if (isNaN(mod.getTime())) mod = now;
    var row = cRowOut_(head, o.id, v, made, mod, '학원관리에서 옮김');
    var at = cFindRow_(vals, col, o.id);
    if (at) vals[at - 2] = row; else add.push(row);
    put++;
  });
  if (vals.length) sh.getRange(2, 1, vals.length, head.length).setValues(vals.map(function (r) { return r.map(function (c) { return typeof c === 'string' && c && c.charAt(0) !== "'" ? "'" + c : c; }); }));
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, head.length).setValues(add);
  raw.getRange(2, 1, raw.getLastRow() - 1, Math.max(1, raw.getLastColumn())).clearContent();   // 연락처가 든 원문 지움
  console.log('상담 ' + put + '건 넣음 · 읽지 못한 줄 ' + bad + '개 · 가져오기 탭 비움');
  return put;
}

/* ══ 수강료 정산 (fee.html) — 12-03 원장님 「1,2도 지금해」 ═══════════════════════════════
 * 학원관리 아티팩트 「수강료 정산」 탭(mk_fee.py · db fee_plan·enroll·pay·fee_cal·bill_run)을 옮김. 설계: 로컬 검수/_작업세션/정산_홈페이지_설계.md
 * 원장·실장만(선생님 출석부 세션 tt_ 토큰 그대로). Q304 ②: 실장은 수납 입력(fee_pay)·읽기(청구 탭)만, 나머지와 강사 정산은 원장만.
 * 시트 = 학부모용 시트 「정산_*」 탭(PH). 한 줄 = 문서 하나: ID · 자료(문서 JSON 글자 한 칸) · 고친때 · 누가.
 * 액션: fee_load · fee_save(t, docs) · fee_bill(run, pays, notify) · fee_pay(id, entry, notify) · fee_refund(id, 액, 날, 근거) — doPost 비밀번호 검사 앞.
 * 12-04 더함(Q303 ①): fee_pay_many(items — 결제선생 맞대기, 원장·실장) · fee_close(월, doc — ⑦ 월 마감) · fee_adjust(doc — 마감 뒤 「조정」 줄) ·
 *   fee_save 에 tpay(⑥ 강사 정산: 'set' = 강사별 몫 방식, 'YYYY-MM' = 그달 정산표)·stu(정산_학생: 특별 1회 값) 더함. (12-05 형제 할인 뺌)
 *   마감한 달(정산_마감 잠금): 그달 청구 확정·달력·회차·강사 정산 고침과 그달 날짜의 수납·환불·조정은 서버가 거절(error 'closed'). 풀기는 편집기 feeUnclose(월, 사유)만.
 *   fee_load 가 feat 목록을 돌려줌 — 옛 서버(feat 없음)면 화면이 그 기능을 흐리게 둠.
 * 한 요청: 시트 한 번 열기 · 탭 getValues 한 번 · 바뀐 줄만 setValues(이어진 줄은 묶어서) · 붙일 줄은 한 번에 · tryLock 8초.
 * 겹쳐 고침 막기: fee_save 는 화면이 본 고친때(base)와 시트의 고친때가 다르면 그 줄을 안 쓰고 stale 로 돌려줌. 수납은 잠금 안에서 다시 읽고 더함.
 * 알림톡: 청구 확정 = alimtalkBill · 수납 = alimtalkPaid (ALIMTALK_ON 이 꺼져 있으면 「발송」 탭에 「꺼짐」만). 학생코드는 줄의 학생코드, 없으면 「학생」 탭에서 이름+학교 딱 한 명.
 * 로그: console.time 이름표·건수만(이름·번호·금액 없음). 「정산_기록」 탭 = 때·누가(선생님 이름)·무엇·곳(탭/ID)·요지. */
var F_TABS = { plan: '정산_요금표', enroll: '정산_등록', pay: '정산_청구', cal: '정산_달력', run: '정산_회차', tpay: '정산_강사', close: '정산_마감', stu: '정산_학생', gs: '정산_결제선생', alias: '정산_별칭' };
var F_SAVE_OK = { plan: 1, enroll: 1, cal: 1, run: 1, tpay: 1, stu: 1 };      // fee_save 로 덮어쓰는 탭(원장만). pay 는 fee_bill·fee_pay·fee_refund·fee_adjust 로만, close 는 fee_close 로만
var F_FEAT = ['close', 'adjust', 'pay_many', 'tpay', 'stu', 'gs', 'alias', 'pay_undo', 'rows', 'views', 'gs_up', 'absent'];   // 12-05 rows = 수강료표 값 줄·등록 적용 단가(4단계)     // 12-04 이 서버가 하는 새 일 — 화면이 보고 켬
var F_ID = /^[A-Za-z0-9_.~-]{1,180}$/;
var F_DOC_MAX = 45000, F_PAY_WAYS = ['카드', '현금', '이체', '결제선생', '기타'];

function fee_(action, b) {
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [], fa: [] };
  console.time('fee ' + action);
  try {
    b = b || {};
    var me = tMe_(b.token);
    if (!me) return { ok: false, error: 'session' };
    if (me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
    var boss = me.role === '원장';
    if (action === 'fee_load') { var L = fLoad_(boss, owner_(me)); L.owner = owner_(me); L.asks = boss ? faRows_().filter(function (r) { return r['상태'] === FA_WAIT; }).length : 0; return L; }
    if (action === 'fee_ask_list') return boss ? faList_(me) : { ok: false, error: 'forbidden' };
    if (action === 'fee_ask_do') return boss ? faDo_(b, me) : { ok: false, error: 'forbidden' };
    var res = fDo_(action, b, me, boss);
    if (res && res.ok) fViewsAfter_(action, b, res);                  // 12-05 5단계: 「보기_」 읽기 전용 탭(바뀐 것만, 실패해도 저장은 그대로)
    return res;
  } finally { fAuditFlush_(); pFlush_(); console.timeEnd('fee ' + action); P_REQ.on = false; }
}
function fDo_(action, b, me, boss) {
    if (action === 'fee_save' && b.t === 'tpay' && !owner_(me)) return { ok: false, error: boss ? 'owner_only' : 'forbidden' };   // 01-02 강사 정산은 원장님 본인만(보지도 고치지도 않음)
    if (!owner_(me) && (boss || action === 'fee_pay_undo') && faNeed_(action, b)) return faAsk_(action, b, me);   // 01-02 원장님 본인이 아니면 승인 뒤에 반영
    if (action === 'fee_pay') return fPay_(b, me);
    if (action === 'fee_pay_many') return fPayMany_(b, me);        // 결제선생 맞대기 = 수납 입력이라 실장도
    if (action === 'fee_gs_save') return fGsSave_(b, me);          // 12-05 결제선생 파일 줄 저장(요약 카드) — 실장도
    if (action === 'fee_alias_save') return fAliasSave_(b, me);    // 12-05 입금자 별칭 — 실장도
    if (action === 'fee_pay_undo') return fPayUndo_(b, me);        // 12-05 결제선생에서 취소된 수납 표시 — 실장도
    if (action === 'fee_absent') return fAbsent_(b, me);           // 12-28 결석 ↔ 보강(영상) — 실장도
    if (!boss) return { ok: false, error: 'forbidden' };          // Q304 ② 실장은 수납 입력만
    if (action === 'fee_save') return fSave_(b, me);
    if (action === 'fee_bill') return fBill_(b, me);
    if (action === 'fee_refund') return fRefund_(b, me);
    if (action === 'fee_close') return fClose_(b, me);
    if (action === 'fee_adjust') return fAdjust_(b, me);
    if (action === 'fee_gs_tel') return fGsTel_(b, me);            // 12-05 결제선생 청구서 올리기 파일 — 원장만
    return { ok: false, error: 'unknown action' };
}
/* ── 01-02 정산 승인(원장님 본인) ── 셈과 저장 함수는 그대로. 원장님이 아닌 「원장」 권한이 고치면 여기서 멈춰 「정산_승인대기」에만 쌓음.
 *   바로 저장: 수납 넣기 · 결제선생 파일과 맞추기 · 입금자 별칭 · 결석 ↔ 영상 · 청구 초안. 나머지(수강료표 · 등록 · 달력 · 특별 값 · 청구 확정 · 환불 · 조정 · 마감 · 수납 취소)는 승인 뒤. 강사 정산은 원장님 본인만(승인으로도 못 올림).
 *   요청 때: 같은 저장 함수를 「쓰지 않고」 한 번 돌려(P_REQ.dry) 잘못된 것은 바로 돌려주고, 바뀔 줄(지금 값 → 고친 값)과 바탕 값의 지문을 적음.
 *   승인 때: 다시 한 번 쓰지 않고 돌려 지문이 같을 때만 그대로 저장. 그사이 바탕 값이 바뀌었으면 'changed' 로 멈춤. 알림톡도 승인 때 나감. */
var FA_ACT = { fee_save: '', fee_bill: '월 청구 확정', fee_refund: '환불', fee_close: '월 마감', fee_adjust: '조정', fee_pay_undo: '수납 취소' };
var FA_TAB = { plan: '수강료표', enroll: '수강 등록', cal: '휴강 · 달력', run: '월 청구', tpay: '강사 정산', stu: '특별 수강료' };
var FA_WAIT = '대기중', FA_CELL = 45000, FA_MAX = 3000000, FA_LINES = 60, FA_PAST = 30;
var FA_SKIP = { 고친때: 1, 누가: 1, 만든때: 1, id: 1, _id: 1, 확정때: 1, 잠근때: 1, 잠근이: 1, pay: 1, 학생: 1, 학생코드: 1, run: 1, 확정: 1, 갈: 1 };
function faRows_() { return pRowsT_('정산_승인대기').filter(function (r) { return r['ID']; }); }
function faNeed_(action, b) {
  if (FA_ACT[action] === undefined) return false;
  if (action !== 'fee_save' || b.t !== 'run') return true;
  var R = fOpen_('run');                                                // 청구 초안만 바로 — 확정한 줄을 초안으로 덮는 것은 승인
  return !(Array.isArray(b.docs) && b.docs.every(function (x) { var old = x && fDocAt_(R, str_(x.id, 180)); return !!x && !!x.doc && x.doc.상태 === '초안' && (!old || old.상태 === '초안'); }));
}
function faRun_(action, b, me) {
  return action === 'fee_save' ? fSave_(b, me) : action === 'fee_bill' ? fBill_(b, me) : action === 'fee_refund' ? fRefund_(b, me) : action === 'fee_close' ? fClose_(b, me)
       : action === 'fee_adjust' ? fAdjust_(b, me) : action === 'fee_pay_undo' ? fPayUndo_(b, me) : { ok: false, error: 'bad' };
}
function faBad_(r) { return !r || !r.ok ? (r || { ok: false, error: 'bad' }) : (r.closed || []).length ? { ok: false, error: 'closed' } : (r.stale || []).length ? { ok: false, error: 'stale' } : null; }
function faDry_(action, b, me) {
  var c = JSON.parse(JSON.stringify(b)), n = P_REQ.log.length, r, recs; c.notify = false;
  P_REQ.dry = [];
  try { r = faRun_(action, c, me); } finally { recs = P_REQ.dry; P_REQ.dry = null; P_REQ.log.length = n; }
  return { bad: faBad_(r) || (recs.length && !(action === 'fee_bill' && !recs.some(function (x) { return x.t === 'pay'; })) ? null : { ok: false, error: 'same' }), recs: recs };
}
// 바탕 값의 지문: 바뀔 줄의 지금 값 + 그 셈이 딛고 있는 줄들
function faMark_(action, recs) {
  var out = recs.map(function (x) { return x.t + '/' + (x.old || action === 'fee_save' || action === 'fee_bill' ? x.id : '새') + '=' + (x.old ? JSON.stringify(x.old) : ''); }).sort();
  var pick = function (t, f) { var T = fOpen_(t); Object.keys(T.at).sort().forEach(function (id) { var v = String(T.vals[T.at[id]][T.col['자료']]); if (!f || f(id, v)) out.push(t + '|' + id + '|' + v); }); };
  var who = {}, mine = function (id) { return !!who[id.split('_')[0]]; };
  recs.forEach(function (x) { if (x.t === 'pay' && x.doc.학생) { who[x.doc.학생] = 1; if (x.doc.학생코드) who[x.doc.학생코드] = 1; } });
  if (action === 'fee_bill') {
    var bans = {}, mon = ''; recs.forEach(function (x) { if (x.t === 'pay') { mon = x.doc.월 || mon; (x.doc.줄 || []).forEach(function (z) { bans[z.반] = 1; }); } });
    pick('enroll', mine); pick('pay', mine); pick('stu', mine); pick('cal', function (id) { return id === mon; }); pick('plan', function (id, v) { var d = fParse_(v); return !!d && !!bans[d.코드]; });
    fAbsRows_().forEach(function (q) { if (who[q.c]) out.push('abs|' + [q.c, q.b, q.d, q.s].join('|')); });
  } else if (action === 'fee_close') { pick('pay'); pick('tpay'); }
  else if (action !== 'fee_save') pick('pay', mine);
  return pHash_(out.join('\n'));
}
function faTxt_(v) { var s = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v).replace(/[{}"\[\]]/g, '').replace(/,/g, ', ').replace(/:/g, ' ') : String(v); return s.length > 90 ? s.slice(0, 90) + '…' : s; }
function faLines_(recs) {
  var nm = {}, L = [];
  if (recs.some(function (x) { return x.t === 'stu'; })) pRowsT_('학생').forEach(function (r) { nm[String(r['학생코드'])] = String(r['표시이름'] || ''); });
  recs.forEach(function (x) {
    if (x.t === 'run' && recs.length > 1) return;                       // 청구 확정의 묶음 줄은 사람에게 안 보임
    if (x.t === 'pay' && x.old && recs.some(function (y) { return y.t === 'pay' && y.doc.갈 === '환불' && y.doc.원청구 === x.id; })) return;   // 환불은 새 환불 줄 하나로 보임
    var d = x.doc, o = x.old || {}, c = [], fresh = !x.old && x.t === 'pay';
    Object.keys(d).concat(Object.keys(o).filter(function (k) { return !(k in d); })).forEach(function (k) {
      if (FA_SKIP[k] || k === '이름' || k === '학교' || (fresh && ['월', '반', '갈', '학생', '학생코드', '원청구', '법정최소'].indexOf(k) >= 0)) return;
      var a = faTxt_(o[k]), z = faTxt_(d[k]); if (a !== z) c.push([k, a, z]); });
    if (!x.old) c = c.filter(function (q) { return q[2] !== '' && q[2] !== '0' && q[2] !== 'false' && ['검산', '손', '줄', '제안이월', '비고', '경고'].indexOf(q[0]) < 0; });
    L.push({ t: x.t, n: String(d.이름 || d.반이름 || nm[x.id] || d.코드 || x.id), s: String(d.학교 || ''), m: String(d.월 || ''), b: String(d.반 || ''), c: c.slice(0, 8), add: !x.old && !(fresh && d.갈 !== '청구') });
  });
  return L;
}
function faAsk_(action, b, me) {
  return fLocked_(function () {
    var body = JSON.parse(JSON.stringify(b)); delete body.token; delete body.남길말; delete body.action;
    var D = faDry_(action, body, me); if (D.bad) return D.bad;
    var raw = JSON.stringify({ a: action, b: body }); if (raw.length > FA_MAX) return { ok: false, error: 'big' };
    var L = faLines_(D.recs), what = FA_ACT[action] || FA_TAB[b.t] || '정산', mark = faMark_(action, D.recs), who = me.k.slice(0, 16), old = faRows_();
    var sum = action === 'fee_bill' ? L.reduce(function (a, x) { var q = x.c.filter(function (z) { return z[0] === '청구'; })[0]; return a + (q ? Number(q[2]) || 0 : 0); }, 0) : 0;
    var txt = JSON.stringify({ n: L.length, 합: sum, 월: str_((b.run && b.run.doc && b.run.doc.월) || b.월, 7), 알림: action === 'fee_bill' && !!b.notify, same: pHash_(raw) });
    var twin = old.filter(function (r) { return r['상태'] === FA_WAIT && r['누구표'] === who && (fParse_(r['요지']) || {}).same === pHash_(raw); })[0];
    if (twin) return { ok: false, error: 'asked', ask: String(twin['ID']) };                  // 같은 것을 두 번 누름
    if (old.filter(function (r) { return r['상태'] === FA_WAIT; }).length >= 200) return { ok: false, error: 'full' };
    while (L.length && JSON.stringify(L).length > FA_CELL) L = L.slice(0, Math.floor(L.length * 0.7));
    var id = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), rows = [];
    for (var i = 0; i * FA_CELL < raw.length; i++) rows.push([cTxt_(id), i, cTxt_(raw.slice(i * FA_CELL, (i + 1) * FA_CELL))]);
    var S2 = pSheet_('정산_승인자료'); S2.getRange(S2.getLastRow() + 1, 1, rows.length, 3).setValues(rows);
    var v = { ID: id, 때: new Date(), 누구: me.name, 누구표: who, 무엇: what, 요지: txt, 바뀜: JSON.stringify(L.slice(0, FA_LINES)), 지문: mark, 남길말: str_(b.남길말, 300), 상태: FA_WAIT };
    var sh = pSheet_('정산_승인대기'); sh.appendRow(pHead_(sh).map(function (h) { return v[h] === undefined ? '' : v[h] instanceof Date ? v[h] : cTxt_(v[h]); }));
    fAudit_(me, '승인 요청', 'ask/' + id, what);
    return { ok: false, error: 'asked', ask: id };
  });
}
function faList_(me) {
  var own = owner_(me), rows = faRows_().filter(function (r) { return own || r['무엇'] !== FA_TAB.tpay; }).map(function (r) { var x = fParse_(r['요지']) || {}, L = []; try { L = JSON.parse(String(r['바뀜'] || '[]')); } catch (err) { L = []; }
    if (!own) L.forEach(function (q) { q.c = (q.c || []).filter(function (z) { return z[0] !== '요약'; }); });   // 마감 요약에 강사 지급 합이 있음
    return { id: String(r['ID']), at: fmt_(r['때']), who: String(r['누구']), mine: r['누구표'] === me.k.slice(0, 16), what: String(r['무엇']), n: x.n || 0, sum: x.합 || 0, mon: x.월 || '', alim: !!x.알림, lines: L, why: String(r['남길말'] || ''),
             st: String(r['상태']), dAt: fmt_(r['결정한때']), dBy: String(r['결정한사람'] || ''), dWhy: String(r['결정말'] || '') }; });
  return { ok: true, owner: owner_(me), ownerSet: !!prop_('OWNER_KEY'), wait: rows.filter(function (r) { return r.st === FA_WAIT; }), past: rows.filter(function (r) { return r.st !== FA_WAIT; }).slice(-FA_PAST).reverse() };
}
function faDo_(b, me) {
  var id = str_(b.id, 30), act = str_(b.do, 6), own = owner_(me), after = null;
  if (['승인', '거절', '취소'].indexOf(act) < 0 || !/^q[a-z0-9]{6,24}$/.test(id)) return { ok: false, error: 'bad' };
  if (act !== '취소' && !own) return { ok: false, error: 'owner_only' };
  var res = fLocked_(function () {
    P_REQ.rows['정산_승인대기'] = null;
    var sh = pSheet_('정산_승인대기'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow(), at = -1, vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [];
    vals.forEach(function (v, i) { if (String(v[col['ID']]) === id) at = i; });
    if (at < 0) return { ok: false, error: 'not found' };
    var row = vals[at]; if (row[col['상태']] !== FA_WAIT) return { ok: false, error: 'done' };
    if (act === '취소' && row[col['누구표']] !== me.k.slice(0, 16)) return { ok: false, error: 'forbidden' };
    var S2 = pSheet_('정산_승인자료'), m = S2.getLastRow(), all = m > 1 ? S2.getRange(2, 1, m - 1, 3).getValues() : [], mine = [], out = { ok: true, st: act };
    all.forEach(function (v, i) { if (String(v[0]) === id) mine.push({ i: i + 2, n: Number(v[1]), v: String(v[2]) }); });
    if (act === '승인') {
      var q = fParse_(mine.slice().sort(function (x, y) { return x.n - y.n; }).map(function (x) { return x.v; }).join(''));
      if (!q || FA_ACT[q.a] === undefined) return { ok: false, error: 'bad' };
      var by = { name: String(row[col['누구']]), role: '원장', k: '' }, D = faDry_(q.a, q.b, by);
      if (D.bad) return { ok: false, error: D.bad.error === 'closed' ? 'closed' : 'changed' };
      if (faMark_(q.a, D.recs) !== String(row[col['지문']])) return { ok: false, error: 'changed' };
      var r = faRun_(q.a, q.b, by), bad = faBad_(r); if (bad) return bad;
      after = { a: q.a, b: q.b, r: r }; out.sent = r.sent || 0; out.nocode = r.nocode || 0;
    }
    var put = { 상태: act, 결정한때: new Date(), 결정한사람: cTxt_(me.name), 결정말: cTxt_(str_(b.why, 300)) };
    Object.keys(put).forEach(function (h) { sh.getRange(at + 2, col[h] + 1).setValue(put[h]); });
    mine.sort(function (x, y) { return y.i - x.i; }).forEach(function (x) { S2.deleteRow(x.i); });
    fAudit_(me, act === '취소' ? '승인 요청 취소' : act, 'ask/' + id, String(row[col['무엇']]) + ' (' + String(row[col['누구']]) + ')');
    return out;
  });
  if (res.ok && after) fViewsAfter_(after.a, after.b, after.r);
  pLog_('f_ask');
  return res;
}
// 12-05 원장님 「우리 홈피에서도 양식 다운로드해서 결제선생에 입력가능하게」: 학생코드들 → 보호자 번호(010-1234-5678 꼴). 퇴원·번호 없음은 뺌. 원장만, 감사 기록에 수만 남김
function fGsTel_(b, me) {
  var want = Array.isArray(b.codes) ? b.codes.slice(0, 800).map(function (c) { return str_(c, 40); }).filter(Boolean) : [];
  if (!want.length) return { ok: false, error: 'bad' };
  var set = {}, tel = {};
  want.forEach(function (c) { set[c] = 1; });
  pRowsT_('학생').forEach(function (r) {
    var c = String(r['학생코드'] || '');
    if (!set[c] || r['상태'] === '퇴원') return;
    var t = pTel_(r['보호자번호'] || '');
    if (/^01\d{8,9}$/.test(t)) tel[c] = t.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
  });
  fAudit_(me, '번호', '결제선생 올리기 파일', want.length + '명 중 ' + Object.keys(tel).length + '명');
  pLog_('f_gs_tel');
  return { ok: true, tel: tel };
}
function fParse_(v) { try { var o = JSON.parse(String(v || '')); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null; } catch (err) { return null; } }
// 탭 하나 읽기(요청에서 한 번): 줄 값 · ID → 줄 차례
function fOpen_(t) {
  console.time('read ' + t);
  var sh = pSheet_(F_TABS[t]), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
  var vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [], at = {};
  if (col['ID'] !== undefined) vals.forEach(function (r, i) { var id = String(r[col['ID']]).trim(); if (id) at[id] = i; });
  console.timeEnd('read ' + t);
  return { t: t, sh: sh, head: head, col: col, vals: vals, at: at, dirty: {}, add: [], addAt: {} };
}
function fDocAt_(T, id) {
  if (T.at[id] !== undefined) return fParse_(T.vals[T.at[id]][T.col['자료']]);
  if (T.addAt[id] !== undefined) return fParse_(String(T.add[T.addAt[id]][T.col['자료']]).replace(/^'/, ''));
  return null;
}
function fPut_(T, id, doc, who, now) {
  if (P_REQ.dry) P_REQ.dry.push({ t: T.t, id: id, old: fDocAt_(T, id), doc: JSON.parse(JSON.stringify(doc)) });   // 01-02 승인 요청: 쓰지 않고 바뀔 것만 모음
  var m = { ID: cTxt_(id), 자료: cTxt_(JSON.stringify(doc)), 고친때: now, 누가: cTxt_(who) };
  var row = T.head.map(function (h) { return m[h] !== undefined ? m[h] : ''; });
  if (T.at[id] !== undefined) { T.vals[T.at[id]] = row; T.dirty[T.at[id]] = 1; }
  else if (T.addAt[id] !== undefined) T.add[T.addAt[id]] = row;
  else { T.addAt[id] = T.add.length; T.add.push(row); }
}
// 바뀐 줄만 쓰기: 이어진 줄은 한 번에, 새 줄은 끝에 한 번에
function fWrite_(T) {
  if (T.col['ID'] === undefined || T.col['자료'] === undefined) throw new Error('fee sheet head');
  if (P_REQ.dry) return;
  console.time('write ' + T.t);
  var idx = Object.keys(T.dirty).map(Number).sort(function (a, b) { return a - b; });
  for (var i = 0; i < idx.length;) {
    var j = i; while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    T.sh.getRange(idx[i] + 2, 1, j - i + 1, T.head.length).setValues(T.vals.slice(idx[i], idx[j] + 1));
    i = j + 1;
  }
  if (T.add.length) T.sh.getRange(T.sh.getLastRow() + 1, 1, T.add.length, T.head.length).setValues(T.add);
  console.timeEnd('write ' + T.t);
}
function fLocked_(fn) {
  if (P_REQ.held) return fn();                                          // 01-02 승인: 이미 잠근 채 안쪽 저장을 부름(안에서 먼저 풀리지 않게)
  var lock = LockService.getScriptLock();
  console.time('lock wait');
  var got = lock.tryLock(T_LOCK_MS);
  console.timeEnd('lock wait');
  if (!got) return { ok: false, error: 'busy' };
  P_REQ.held = true;
  try { return fn(); } finally { P_REQ.held = false; lock.releaseLock(); }
}
function fAudit_(me, what, where, why) { if (!P_REQ.dry) (P_REQ.fa = P_REQ.fa || []).push([new Date(), cTxt_(me.name), what, cTxt_(where), cTxt_(str_(why, 300))]); }
function fAuditFlush_() {
  var a = P_REQ.fa || []; P_REQ.fa = [];
  if (!a.length) return;
  try { var sh = pSheet_('정산_기록'); sh.getRange(sh.getLastRow() + 1, 1, a.length, 5).setValues(a); } catch (err) { console.error('fee audit'); }
}
function fRows_(t) {
  console.time('rows ' + t);
  var out = [];
  pRowsT_(F_TABS[t]).forEach(function (r) { var id = String(r['ID'] || '').trim(), d = fParse_(r['자료']); if (id && d) out.push({ id: id, doc: d }); });
  console.timeEnd('rows ' + t);
  return out;
}
// 12-04 마감한 달 {YYYY-MM: 1} — 요청에서 한 번 읽음(쓰기 함수는 잠금 안에서 부름)
function fClosed_() {
  if (P_REQ.fc) return P_REQ.fc;
  var m = {};
  fRows_('close').forEach(function (x) { if (x.doc.잠금) m[String(x.doc.월 || x.id).slice(0, 7)] = 1; });
  P_REQ.fc = m;
  return m;
}
// 01-02 강사 몫(정산_강사)은 원장님 본인 계정에만 내려감. 다른 계정에는 마감 요약의 강사 · 남음도 빼고, 저장된 달 이름만 보냄
function fLoad_(boss, own) {
  var rows = {};
  (boss ? ['plan', 'enroll', 'pay', 'cal', 'run', 'close', 'stu'].concat(own ? ['tpay'] : []) : ['pay', 'close']).forEach(function (t) { rows[t] = fRows_(t); });
  if (!own) rows.close.forEach(function (x) { if (x.doc.요약) F_OWN_SUM.forEach(function (k) { delete x.doc.요약[k]; }); });
  var since = new Date(Date.now() + 9 * 3600e3 - 400 * 864e5).toISOString().slice(0, 10);       // 결제선생 줄은 13달 남짓만(무거워지지 않게)
  rows.gs = fRows_('gs').filter(function (x) { return String(x.doc.때 || '') >= since; });
  rows.alias = fRows_('alias');
  var res = { ok: true, role: boss ? '원장' : '실장', rows: rows, feat: F_FEAT, gsSalt: pHash_('fee-gs-salt').slice(0, 32) };
  res.abs = fAbs_(boss);
  if (boss && !own) res.tsaved = fRows_('tpay').map(function (x) { return x.id; }).filter(function (v) { return /^\d{4}-\d{2}$/.test(v); });
  if (boss) res.students = pRowsT_('학생').filter(function (r) { return r['학생코드'] && r['상태'] !== '퇴원'; }).map(function (r) {
    return { c: String(r['학생코드']), n: String(r['표시이름'] || ''), s: String(r['학교'] || ''), g: pGradeLabel_(r['학교'], r['학년']) }; });
  return res;
}
// 받은 문서 다듬기: 평범한 객체 · 크기 제한. 아니면 null
function fClean_(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  var s = JSON.stringify(d); if (s.length > F_DOC_MAX) return null;
  return JSON.parse(s);
}
function fSave_(b, me) {
  var t = str_(b.t, 10), list = Array.isArray(b.docs) ? b.docs.slice(0, 400) : [], clean = [];
  if (!F_SAVE_OK[t] || !list.length) return { ok: false, error: 'bad' };
  for (var i = 0; i < list.length; i++) {
    var x = list[i] || {}, id = str_(x.id, 180), doc = fClean_(x.doc);
    if (!F_ID.test(id) || !doc) return { ok: false, error: 'bad' };
    clean.push({ id: id, doc: doc, base: str_(x.base, 40), why: str_(x.why, 300) });
  }
  return fLocked_(function () {
    var T = fOpen_(t), now = new Date(), iso = now.toISOString(), done = [], stale = [], shut = [], closed = fClosed_();
    clean.forEach(function (x) {
      var old = fDocAt_(T, x.id);
      var mon = t === 'cal' ? x.id : (t === 'run' ? String(x.doc.월 || (old && old.월) || '') : (t === 'tpay' && /^\d{4}-\d{2}$/.test(x.id) ? x.id : ''));
      if (mon && closed[mon.slice(0, 7)]) { shut.push(x.id); return; }          // 마감한 달 — 다음 달 조정 줄로
      if (old && String(old.고친때 || '') !== x.base) { stale.push(x.id); return; }
      if (t === 'enroll' || t === 'pay') x.doc.id = x.id;
      if (t === 'stu') x.doc.학생 = x.id;                                        // ID = 학생코드(codeRemap 이 ID·학생 둘 다 바꿈)
      x.doc.고친때 = iso; x.doc.누가 = me.name;
      fPut_(T, x.id, x.doc, me.name, now);
      done.push({ id: x.id, doc: x.doc });
      fAudit_(me, old ? '고침' : '만듦', t + '/' + x.id, x.why);
    });
    if (done.length) fWrite_(T);
    pLog_('f_save');
    return { ok: true, docs: done, stale: stale, closed: shut };
  });
}
// 학생코드 찾기: 줄의 학생코드가 「학생」 탭에 있으면 그것, 아니면 이름(띄어쓰기 뺌)+학교(pSchool_)가 딱 한 명일 때
function fCode_(doc) {
  var rows = pRowsT_('학생'), c = String(doc.학생코드 || '');
  if (c && rows.some(function (r) { return String(r['학생코드']) === c; })) return c;
  var n = pName_(doc.이름), s = pSchool_(doc.학교);
  if (!n) return '';
  var hit = rows.filter(function (r) { return r['학생코드'] && pName_(r['표시이름']) === n && (!s || pSchool_(r['학교']) === s); });
  return hit.length === 1 ? String(hit[0]['학생코드']) : '';
}
function fBill_(b, me) {
  var run = b.run || {}, runId = str_(run.id, 60), runDoc = fClean_(run.doc), list = Array.isArray(b.pays) ? b.pays.slice(0, 1500) : [], pays = [];
  if (!F_ID.test(runId) || !runDoc || !list.length) return { ok: false, error: 'bad' };
  for (var i = 0; i < list.length; i++) {
    var x = list[i] || {}, id = str_(x.id, 180), doc = fClean_(x.doc);
    if (!F_ID.test(id) || !doc || doc.갈 !== '청구' || !(Number(doc.청구) > 0 || (Number(doc.청구) === 0 && Number(doc.이월) > 0))) return { ok: false, error: 'bad' };
    pays.push({ id: id, doc: doc });
  }
  var res = fLocked_(function () {
    var closed = fClosed_();
    if (closed[String(runDoc.월 || '').slice(0, 7)] || pays.some(function (x) { return closed[String(x.doc.월 || '').slice(0, 7)]; })) return { ok: false, error: 'closed' };
    var P = fOpen_('pay'), R = fOpen_('run'), now = new Date(), iso = now.toISOString(), done = [], skip = 0, sum = 0;
    pays.forEach(function (x) {
      if (P.at[x.id] !== undefined || P.addAt[x.id] !== undefined) { skip++; return; }     // 같은 줄 두 번 막기(다시 누름)
      x.doc.id = x.id; x.doc.만든때 = x.doc.만든때 || iso; x.doc.고친때 = iso; x.doc.누가 = me.name; x.doc.수납내역 = [];
      fPut_(P, x.id, x.doc, me.name, now); done.push(x); sum += Number(x.doc.청구) || 0;
    });
    var old = fDocAt_(R, runId) || {};
    runDoc.pay = (Array.isArray(old.pay) ? old.pay : []).concat(done.map(function (x) { return x.id; }));
    runDoc.줄수 = runDoc.pay.length; runDoc.고친때 = iso; runDoc.누가 = me.name; runDoc.만든때 = old.만든때 || runDoc.만든때 || iso; runDoc.확정때 = iso;
    fPut_(R, runId, runDoc, me.name, now);
    if (done.length) fWrite_(P);
    fWrite_(R);
    fAudit_(me, '확정', 'run/' + runId, String(runDoc.월 || '') + ' ' + done.length + '명 ' + sum + '원');
    return { ok: true, docs: done, run: { id: runId, doc: runDoc }, skip: skip };
  });
  if (!res.ok) return res;
  var sent = 0, nocode = 0;
  if (b.notify) {
    console.time('fee bill alim');
    res.docs.forEach(function (x) {
      if (!(Number(x.doc.청구) > 0)) return;                       // 이월로 0원이 된 청구는 알림 없음
      var code = fCode_(x.doc);
      if (code && alimtalkBill(code, x.doc.청구, atDayLabel_(x.doc.기한))) sent++; else nocode++;
    });
    console.timeEnd('fee bill alim');
  }
  pLog_('f_bill');
  res.sent = sent; res.nocode = nocode;
  return res;
}
function fPay_(b, me) {
  var id = str_(b.id, 180), e = b.entry || {}, day = str_(e.날, 10), amt = Math.floor(Number(e.액));
  if (!F_ID.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(amt > 0 && amt <= 100000000)) return { ok: false, error: 'bad' };
  var way = F_PAY_WAYS.indexOf(str_(e.수단, 10)) >= 0 ? str_(e.수단, 10) : '기타';
  var res = fLocked_(function () {
    if (fClosed_()[day.slice(0, 7)]) return { ok: false, error: 'closed' };      // 마감한 달 날짜로는 못 넣음(늦게 받은 돈은 받은 날로)
    var P = fOpen_('pay'), doc = fDocAt_(P, id), now = new Date(), iso = now.toISOString();
    if (!doc) return { ok: false, error: 'not found' };
    if (doc.갈 === '환불' || doc.취소) return { ok: false, error: 'bad' };
    var list = Array.isArray(doc.수납내역) ? doc.수납내역 : [];         // 잠금 안에서 다시 읽고 더함 — 같이 넣은 수납을 덮지 않게
    list.push({ 날: day, 액: amt, 수단: way, 메모: str_(e.메모, 200), 적은때: iso, 누가: me.name });
    doc.수납내역 = list; doc.고친때 = iso; doc.누가 = me.name;
    fPut_(P, id, doc, me.name, now); fWrite_(P);
    fAudit_(me, '수납', 'pay/' + id, String(doc.월 || '') + ' ' + amt + '원 ' + way);
    return { ok: true, doc: doc };
  });
  if (!res.ok) return res;
  res.sent = 0;
  if (b.notify) { var code = fCode_(res.doc); if (code && alimtalkPaid(code, amt)) res.sent = 1; else res.nocode = 1; }
  pLog_('f_pay');
  return res;
}
// Q305 ①: 환불액 셈(남은 회수 × 실제 1회, 법정 최소와 견줌)은 화면이 하고, 서버는 낸 돈 안인지 보고 환불 줄을 붙임
function fRefund_(b, me) {
  var id = str_(b.id, 180), amt = Math.floor(Number(b.액)), day = str_(b.날, 10);
  if (!F_ID.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(amt > 0 && amt <= 100000000)) return { ok: false, error: 'bad' };
  return fLocked_(function () {
    if (fClosed_()[day.slice(0, 7)]) return { ok: false, error: 'closed' };
    var P = fOpen_('pay'), src = fDocAt_(P, id), now = new Date(), iso = now.toISOString();
    if (!src || src.갈 === '환불' || src.취소) return { ok: false, error: 'not found' };
    var paid = (src.수납내역 || []).reduce(function (a, q) { return a + (q && !q.취소 ? (Number(q.액) || 0) : 0); }, 0);   // 12-05 결제선생 취소 표시한 수납은 뺌
    var done = (src.환불 || []).reduce(function (a, q) { return a + (Number(q && q.액) || 0); }, 0);
    if (amt > paid - done) return { ok: false, error: 'over' };
    var rid = String(src.학생 || 'x').slice(0, 120) + '_r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    var row = { id: rid, 학생: src.학생 || '', 이름: src.이름 || '', 학교: src.학교 || '', 갈: '환불', 월: src.월 || '', 반: src.반 || '', 청구: 0, 환불액: amt, 날: day,
                원청구: id, 근거: str_(b.근거, 1000), 법정최소: Math.max(0, Math.floor(Number(b.법정) || 0)), 수납내역: [], 만든때: iso, 고친때: iso, 누가: me.name };
    src.환불 = (Array.isArray(src.환불) ? src.환불 : []).concat([{ id: rid, 액: amt, 날: day }]); src.고친때 = iso; src.누가 = me.name;
    fPut_(P, id, src, me.name, now); fPut_(P, rid, row, me.name, now); fWrite_(P);
    fAudit_(me, '환불', 'pay/' + id, String(src.월 || '') + ' ' + amt + '원');
    pLog_('f_refund');
    return { ok: true, docs: [{ id: id, doc: src }, { id: rid, doc: row }] };
  });
}
/* 12-04 결제선생 맞대기(★13): 화면이 내보내기 파일을 청구 줄과 맞댄 뒤 원장님이 고른 것만 한 번에 넣음 — 줄마다 fee_pay 와 같은 검사.
 * entry.열쇠 = 파일 줄에서 만든 짧은 해시(이름 원문 아님). 그 줄 수납내역에 같은 열쇠가 있으면 건너뜀(같은 파일 두 번 올림). */
function fPayMany_(b, me) {
  var list = Array.isArray(b.items) ? b.items.slice(0, 500) : [], items = [];
  if (!list.length) return { ok: false, error: 'bad' };
  for (var i = 0; i < list.length; i++) {
    var x = list[i] || {}, id = str_(x.id, 180), e = x.entry || {}, day = str_(e.날, 10), amt = Math.floor(Number(e.액)), key = str_(e.열쇠, 40);
    if (!F_ID.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(amt > 0 && amt <= 100000000) || (key && !/^[A-Za-z0-9]{4,40}$/.test(key))) return { ok: false, error: 'bad' };
    items.push({ id: id, day: day, amt: amt, way: F_PAY_WAYS.indexOf(str_(e.수단, 10)) >= 0 ? str_(e.수단, 10) : '기타', memo: str_(e.메모, 200), key: key, src: ['결제선생', '현장', '은행'].indexOf(str_(e.출처, 10)) >= 0 ? str_(e.출처, 10) : '' });
  }
  var res = fLocked_(function () {
    var P = fOpen_('pay'), closed = fClosed_(), now = new Date(), iso = now.toISOString(), got = {}, skip = [], n = 0, sum = 0;
    items.forEach(function (x, i) {
      var doc = got[x.id] || fDocAt_(P, x.id);
      if (!doc || doc.갈 === '환불' || doc.취소) { skip.push({ i: i, why: 'not found' }); return; }
      if (closed[x.day.slice(0, 7)]) { skip.push({ i: i, why: 'closed' }); return; }
      var q = Array.isArray(doc.수납내역) ? doc.수납내역 : [];
      if (x.key && q.some(function (z) { return z && (z.열쇠 === x.key || String(z.메모 || '').indexOf('#' + x.key) >= 0); })) { skip.push({ i: i, why: 'dup' }); return; }
      var row = { 날: x.day, 액: x.amt, 수단: x.way, 메모: x.memo, 적은때: iso, 누가: me.name };
      if (x.key) row.열쇠 = x.key;
      if (x.src) row.출처 = x.src;
      q.push(row); doc.수납내역 = q; doc.고친때 = iso; doc.누가 = me.name;
      got[x.id] = doc; fPut_(P, x.id, doc, me.name, now); n++; sum += x.amt;
    });
    if (n) { fWrite_(P); fAudit_(me, '수납 묶음', 'pay', n + '건 ' + sum + '원 ' + str_(b.src, 20)); }
    return { ok: true, n: n, skip: skip, docs: Object.keys(got).map(function (k) { return { id: k, doc: got[k] }; }) };
  });
  pLog_('f_pay_many');
  return res;
}
/* 12-05 입금자 별칭(정산 설계 a-2): 결제선생 「이름」은 결제자(부모)라 학생과 다를 수 있음 → 맞대기에서 고른 짝을 기억.
 * ID = al_<해시24>(화면이 gsSalt 로: 입금자 이름 + 번호해시). 자료 = {입금자, 번호해시, 학생코드들[], 보기이름, 쓴수, 마지막}. 번호 원문 없음. */
var F_AL_ID = /^al_[0-9a-f]{24}$/;
function fAliasSave_(b, me) {
  var list = Array.isArray(b.items) ? b.items.slice(0, 200) : [], clean = [];
  if (!list.length) return { ok: false, error: 'bad' };
  for (var i = 0; i < list.length; i++) {
    var x = list[i] || {}, id = str_(x.id, 40), d = x.doc || {}, codes = Array.isArray(d.학생코드들) ? d.학생코드들.slice(0, 6).map(function (c) { return str_(c, 120); }) : [];
    if (!F_AL_ID.test(id) || !codes.length || codes.some(function (c) { return !F_ID.test(c); })) return { ok: false, error: 'bad' };
    var hash = str_(d.번호해시, 16); if (hash && !/^[0-9a-f]{16}$/.test(hash)) return { ok: false, error: 'bad' };
    clean.push({ id: id, doc: { 입금자: str_(d.입금자, 40), 번호해시: hash, 학생코드들: codes, 보기이름: str_(d.보기이름, 80), 메모: str_(d.메모, 200) } });
  }
  var res = fLocked_(function () {
    var T = fOpen_('alias'), now = new Date(), iso = now.toISOString(), out = [];
    clean.forEach(function (x) {
      var old = fDocAt_(T, x.id) || {};
      x.doc.만든때 = old.만든때 || iso; x.doc.고친때 = iso; x.doc.누가 = me.name; x.doc.쓴수 = (Number(old.쓴수) || 0) + 1; x.doc.마지막 = iso.slice(0, 10);
      fPut_(T, x.id, x.doc, me.name, now); out.push({ id: x.id, doc: x.doc });
    });
    fWrite_(T); fAudit_(me, '별칭', 'alias', out.length + '건');
    return { ok: true, docs: out };
  });
  pLog_('f_alias');
  return res;
}
/* 12-05 결제선생에서 취소된 결제(정산 설계 a-3): 넣어 둔 수납 한 줄에 취소 표시(지우지 않음) — 낸 돈 셈에서 빠짐. 그 수납 날짜가 마감한 달이면 'closed'(⑦ 조정 줄로). */
function fPayUndo_(b, me) {
  var id = str_(b.id, 180), key = str_(b.열쇠, 40), why = str_(b.why, 300);
  if (!F_ID.test(id) || !/^[A-Za-z0-9]{4,40}$/.test(key) || !why) return { ok: false, error: 'bad' };
  var res = fLocked_(function () {
    var P = fOpen_('pay'), doc = fDocAt_(P, id), now = new Date(), iso = now.toISOString();
    if (!doc) return { ok: false, error: 'not found' };
    var q = (Array.isArray(doc.수납내역) ? doc.수납내역 : []).filter(function (z) { return z && z.열쇠 === key && !z.취소; })[0];
    if (!q) return { ok: false, error: 'not found' };
    if (fClosed_()[String(q.날 || '').slice(0, 7)]) return { ok: false, error: 'closed' };
    q.취소 = { 때: iso, 누가: me.name, 사유: why }; doc.고친때 = iso; doc.누가 = me.name;
    fPut_(P, id, doc, me.name, now); fWrite_(P);
    fAudit_(me, '수납 취소 표시', 'pay/' + id, String(doc.월 || '') + ' ' + (Number(q.액) || 0) + '원');
    return { ok: true, doc: doc };
  });
  pLog_('f_pay_undo');
  return res;
}
/* 12-05 결제선생 파일 줄 저장(정산 설계 A·a): 화면이 「발송수납내역」·「결제내역」 엑셀을 읽어 한 줄 = 문서 하나로 보냄.
 * ID = gb_<해시24>(발송: 발송일시·이름·번호·청구금액·품목) · gp_<해시24>(결제: 승인번호·결제일시 분). 해시는 화면이 gsSalt 로 만듦 — 번호 원문은 오지 않음.
 * 같은 ID 는 새 값으로 덮되 우리가 붙인 칸(맞춤·처리)은 남김. 바뀐 것이 없으면 안 씀. 실장도 씀(수납 입력과 같은 급). */
var F_GS_ID = /^g[bp]_[0-9a-f]{24}$/;
var F_GS_KEEP = ['맞춤', '처리'];
function fGsSave_(b, me) {
  var list = Array.isArray(b.docs) ? b.docs.slice(0, 600) : [], clean = [];
  if (!list.length) return { ok: false, error: 'bad' };
  for (var i = 0; i < list.length; i++) {
    var x = list[i] || {}, id = str_(x.id, 40), doc = fClean_(x.doc);
    if (!F_GS_ID.test(id) || !doc || JSON.stringify(doc).length > 4000) return { ok: false, error: 'bad' };
    if ((id.charAt(1) === 'b') !== (doc.갈 === '발송') || !/^\d{4}-\d{2}-\d{2}/.test(String(doc.때 || ''))) return { ok: false, error: 'bad' };
    F_GS_KEEP.forEach(function (k) { delete doc[k]; });
    clean.push({ id: id, doc: doc });
  }
  var res = fLocked_(function () {
    var T = fOpen_('gs'), now = new Date(), iso = now.toISOString(), add = 0, up = 0, same = 0;
    clean.forEach(function (x) {
      var old = fDocAt_(T, x.id);
      if (old) {
        F_GS_KEEP.forEach(function (k) { if (old[k] !== undefined) x.doc[k] = old[k]; });
        var a = JSON.parse(JSON.stringify(old)), c = JSON.parse(JSON.stringify(x.doc));
        ['고친때', '누가', '올린때'].forEach(function (k) { delete a[k]; delete c[k]; });
        if (JSON.stringify(a) === JSON.stringify(c)) { same++; return; }
        x.doc.올린때 = old.올린때 || iso; up++;
      } else { x.doc.올린때 = iso; add++; }
      x.doc.고친때 = iso; x.doc.누가 = me.name;
      fPut_(T, x.id, x.doc, me.name, now);
    });
    if (add || up) { fWrite_(T); fAudit_(me, '결제선생 파일', 'gs', '새 ' + add + ' · 바뀜 ' + up + ' · 같음 ' + same + ' ' + str_(b.src, 20)); }
    return { ok: true, add: add, up: up, same: same };
  });
  pLog_('f_gs');
  return res;
}
// 편집기 확인용(쓰기 없음): 정산_결제선생 줄 수 · 상태별 · 달마다 받은 돈(결제일 달 +, 취소일 달 −) — 로그에 이름·번호 없음
function feeGsCheck_run() {
  var n = { 발송: 0, 결제: 0 }, st = {}, mon = {};
  fRows_('gs').forEach(function (x) {
    var d = x.doc; n[d.갈] = (n[d.갈] || 0) + 1;
    if (d.갈 === '발송') { st[d.상태] = (st[d.상태] || 0) + 1; return; }
    var a = Number(d.결제금액) || 0;
    if (d.결제일시) { var m = String(d.결제일시).slice(0, 7); mon[m] = (mon[m] || 0) + a; }
    if (d.취소일시) { var m2 = String(d.취소일시).slice(0, 7); mon[m2] = (mon[m2] || 0) - a; }
  });
  console.log('정산_결제선생: 발송 ' + n.발송 + '줄 · 결제 ' + n.결제 + '줄');
  console.log('발송 상태: ' + Object.keys(st).map(function (k) { return k + ' ' + st[k]; }).join(' · '));
  console.log('받은 돈(결제선생): ' + Object.keys(mon).sort().map(function (k) { return k + ' ' + mon[k]; }).join(' · '));
  var undo = 0, keyed = 0; fRows_('pay').forEach(function (x) { (x.doc.수납내역 || []).forEach(function (q) { if (q && q.열쇠) keyed++; if (q && q.취소) undo++; }); });
  console.log('정산_별칭 ' + fRows_('alias').length + '줄 · 열쇠 있는 수납 ' + keyed + ' · 취소 표시 ' + undo);
  return n;
}
/* 12-05 정산 4단계 — 수강료표 「값 줄」(적용 시작일·대상) + 등록 줄 적용 단가 고정. 편집기에서:
 *   feeRowsCheck_run()  — 확인만(아무것도 안 씀): 바꿀 요금표 줄·채울 등록 줄 수와 값 갈래를 로그로(학생 이름 안 찍음)
 *   feeRowsApply_run()  — 적용: 정산_요금표·정산_등록을 사본 탭(「…_4단계전_MMdd_HHmm」)으로 남긴 뒤, 같은 줄의 자료(JSON)에 칸을 더함.
 *                         옛 줄·옛 칸(값·적용부터·옛값·구분값·단가)은 지우지 않음. 두 번 돌려도 같은 결과(이미 된 줄은 건너뜀).
 * 요금표 값들 = [{부터:'YYYY-MM-DD', 값, 대상:'전원'|'새 등록만', 메모}] — 그날의 값 = 대상이 맞는 줄 중 부터가 가장 늦은 것
 *   (새 등록만 = 등록 시작일 ≥ 부터인 학생만). 화면(fee.html 정산셈 값줄들·표값)과 같은 셈.
 * 등록 단가(= 적용 단가)가 비었으면 시작일의 요금표 값(구분 칸이 있으면 그 구분값)으로 채우고 단가때·단가근거를 더함. */
var F_NEWSTART = '2026-07-01';
// 12-05 4단계 고침: 2027 표 92코드는 값 하나 — 20·21기 정규(SHS2 = 울과2 · SHS3 = 울과3 내신, 특강 뺌) 65,000 은 처음부터 55,000 전원 + 2026-07-01 65,000 새 등록만(fee.html 기존반과 같음)
var F_KEEP_RE = /^SHS[23]-(수학|물리|화학|생명|지구)/, F_KEEP_OLD = 55000, F_KEEP_NEW = 65000;
function fKeepPlan_(p) { var c = String(p && (p.코드 || '') || ''); return F_KEEP_RE.test(c) && !/특강/.test(c) && Number(p.값) === F_KEEP_NEW && !(Array.isArray(p.옛값) && p.옛값.length); }   // 과고 구분값 「재등록·신규」의 적용 시작일(원장님 Q311·Q315 — 20·21기 정규 55,000 → 65,000 새 등록만)
function fPlanRows_(p) {
  if (!p) return [];
  var by = function (a, b) { return a.부터 < b.부터 ? -1 : (a.부터 > b.부터 ? 1 : 0); };
  if (Array.isArray(p.값들) && p.값들.length) return p.값들.filter(function (q) { return q && q.부터; }).slice().sort(by);
  var g = p.구분값 || {}, a = Number(g['기존']) || 0, b = Number(g['재등록·신규']) || 0;
  if (a && b) return [{ 부터: '2000-01-01', 값: a, 대상: '전원', 메모: '옮김: 과고 구분값 기존' }, { 부터: F_NEWSTART, 값: b, 대상: '새 등록만', 메모: '옮김: 과고 구분값 재등록·신규' }];
  if (fKeepPlan_(p)) return [{ 부터: '2000-01-01', 값: F_KEEP_OLD, 대상: '전원', 메모: '옮김: 20·21기 기존(Q311·Q315)' }, { 부터: F_NEWSTART, 값: F_KEEP_NEW, 대상: '새 등록만', 메모: '옮김: 재등록·신규' }];
  var rows = [], from = '2000-01-01';
  (Array.isArray(p.옛값) ? p.옛값 : []).filter(function (q) { return q && q.까지 && Number(q.값) > 0; })
    .sort(function (x, y) { return String(x.까지) < String(y.까지) ? -1 : 1; })
    .forEach(function (q) { var to = String(q.까지).slice(0, 7) + '-01'; if (to > from) { rows.push({ 부터: from, 값: Number(q.값), 대상: '전원', 메모: '옮김: 옛 값' }); from = to; } });
  var v = Number(p.값) || a || b;
  if (v) rows.push({ 부터: from, 값: v, 대상: '전원', 메모: rows.length ? '옮김: 지금 값' : '옮김: 값' });
  return rows;
}
function fPlanAt_(p, day, start) {
  var rows = fPlanRows_(p), at = null;
  rows.forEach(function (q) { var ok = q.대상 === '새 등록만' ? String(start || day) >= q.부터 : String(day) >= q.부터; if (ok) at = q; });
  if (!at && rows.length) at = rows[0];
  return { 값: at ? Number(at.값) || 0 : 0, 줄: at };
}
function fBackupTab_(tab, suffix) {
  var ss = pBook_(), src = ss.getSheetByName(tab); if (!src) return '';
  var name = tab + suffix; if (ss.getSheetByName(name)) return name;
  var nr = src.getLastRow(), nc = src.getLastColumn(), v = nr && nc ? src.getRange(1, 1, nr, nc).getValues() : [];
  var dst = ss.insertSheet(name); if (v.length) dst.getRange(1, 1, v.length, nc).setValues(v);
  return name;
}
function fRowsMigrate_(apply) {
  return fLocked_(function () {
    var P = fOpen_('plan'), E = fOpen_('enroll'), now = new Date(), iso = now.toISOString(), who = '4단계 옮김(편집기)', today = tToday_();
    var rep = { ok: true, 모드: apply ? '적용' : '확인만', 요금표: 0, 값들있음: 0, 값들만듦: 0, 꼴: {}, 등록: 0, 옛등록취소: 0, 단가있음: 0, 채움: 0, 요금표없음: 0, 값없음: 0, 채운값: {}, 근거: {}, 사본: [] };
    var plans = {}, pChg = [], eChg = [];
    Object.keys(P.at).forEach(function (id) {
      var d = fDocAt_(P, id); if (!d) return; rep.요금표++; plans[d.코드 || id] = d;
      if (Array.isArray(d.값들) && d.값들.length) { rep.값들있음++; return; }
      var g = d.구분값 || {}, k = (Number(g['기존']) && Number(g['재등록·신규'])) ? '과고 구분값 둘' : ((Array.isArray(d.옛값) && d.옛값.length) ? '옛 값 있음' : (fKeepPlan_(d) ? '20·21기 정규 55,000/65,000 둘' : '값 하나'));
      rep.꼴[k] = (rep.꼴[k] || 0) + 1;
      var rows = fPlanRows_(d).map(function (q) { return { 부터: q.부터, 값: Number(q.값) || 0, 대상: q.대상, 메모: q.메모, 만든때: iso, 누가: who }; });
      if (!rows.length) return;
      d.값들 = rows; rep.값들만듦++; pChg.push({ id: id, doc: d });
    });
    Object.keys(E.at).forEach(function (id) {
      var r = fDocAt_(E, id); if (!r) return; rep.등록++;
      if (r.옛등록 || r.취소) { rep.옛등록취소++; return; }
      if (Number(r.단가) > 0) { rep.단가있음++; return; }
      var p = plans[r.반]; if (!p) { rep.요금표없음++; return; }
      var g = p.구분값 || {}, v = 0, why = '';
      if (r.구분 && Number(g[r.구분]) > 0) { v = Number(g[r.구분]); why = '구분값 ' + r.구분; }
      else { var at = fPlanAt_(p, r.시작 || today, r.구분 === '기존' ? '2000-01-01' : (r.시작 || today)); v = at.값; why = '요금표 ' + (at.줄 ? at.줄.부터 + ' ' + at.줄.대상 : '') + ' 값'; }
      if (!(v > 0)) { rep.값없음++; return; }
      rep.채움++; rep.채운값[v] = (rep.채운값[v] || 0) + 1; var wk = why.replace(/\d{4}-\d{2}-\d{2}/, function (m) { return m; }); rep.근거[wk] = (rep.근거[wk] || 0) + 1;
      r.단가 = v; r.단가때 = r.시작 || today; r.단가근거 = why + ' (4단계 옮김)'; eChg.push({ id: id, doc: r });
    });
    if (!apply || (!pChg.length && !eChg.length)) return rep;
    var suf = '_4단계전_' + Utilities.formatDate(now, 'Asia/Seoul', 'MMdd_HHmm');
    rep.사본 = [fBackupTab_(F_TABS.plan, suf), fBackupTab_(F_TABS.enroll, suf)];
    if (!rep.사본[0] || !rep.사본[1]) return { ok: false, error: 'no backup', 사본: rep.사본 };
    pChg.forEach(function (x) { x.doc.고친때 = iso; x.doc.누가 = who; fPut_(P, x.id, x.doc, who, now); });
    eChg.forEach(function (x) { x.doc.고친때 = iso; x.doc.누가 = who; fPut_(E, x.id, x.doc, who, now); });
    if (pChg.length) fWrite_(P);
    if (eChg.length) fWrite_(E);
    try { rep.보기 = fViews_({ plan: pChg.length ? 1 : 0, enroll: eChg.length ? 1 : 0 }); } catch (err) { console.error('fee views migrate'); }
    fAudit_({ name: who }, '4단계 옮김', 'plan·enroll', '요금표 값들 ' + pChg.length + '줄 · 등록 단가 채움 ' + eChg.length + '줄 · 사본 ' + rep.사본.join(', '));
    fAuditFlush_();
    return rep;
  });
}
function fRowsLog_(rep) {
  console.log('[' + (rep.모드 || '') + '] ' + (rep.ok === false ? '멈춤 — ' + rep.error : '끝'));
  console.log('요금표 ' + rep.요금표 + '줄 · 값들 이미 ' + rep.값들있음 + ' · 값들 만듦 ' + rep.값들만듦 + ' (' + Object.keys(rep.꼴 || {}).map(function (k) { return k + ' ' + rep.꼴[k]; }).join(' · ') + ')');
  console.log('등록 ' + rep.등록 + '줄 · 옛등록/취소 ' + rep.옛등록취소 + ' · 단가 있음(그대로) ' + rep.단가있음 + ' · 단가 채움 ' + rep.채움 + ' · 요금표 없음 ' + rep.요금표없음 + ' · 값 없음 ' + rep.값없음);
  console.log('채운 값: ' + Object.keys(rep.채운값 || {}).sort().map(function (k) { return k + '원 ' + rep.채운값[k] + '줄'; }).join(' · '));
  console.log('근거: ' + Object.keys(rep.근거 || {}).map(function (k) { return k + ' ' + rep.근거[k]; }).join(' · '));
  if (rep.사본 && rep.사본.length) console.log('사본 탭: ' + rep.사본.join(', '));
  if (rep.보기) console.log('보기_ 탭 다시: ' + Object.keys(rep.보기).map(function (k) { return k + ' ' + rep.보기[k] + '줄'; }).join(' · '));
  return rep;
}
function feeRowsCheck_run() { return fRowsLog_(fRowsMigrate_(false)); }
function feeRowsApply_run() { return fRowsLog_(fRowsMigrate_(true)); }

/* 12-05 정산 5단계 — 시트에서 읽기만 하는 「보기_」 탭 넷(원장님 Q7 ①). 원본(정산_* 의 자료 JSON)은 그대로, 서버가 칸으로 펴서 덮어씀.
 *   보기_청구 · 보기_수납 ← 정산_청구 / 보기_등록 ← 정산_등록 / 보기_요금표 ← 정산_요금표
 * 만드는 때: 화면 저장(fee_save plan·enroll · fee_bill · fee_pay · fee_pay_many · fee_refund · fee_adjust · fee_pay_undo)이 끝난 뒤 바뀐 탭만,
 *   편집기 feeViews_run()(넷 다), 4단계 옮김 적용 · feeImport · codeRemap 뒤. 1줄 = 「여기서 고치지 마세요」 안내, 2줄 = 머리, 3줄부터 자료.
 *   탭 보호는 「경고만」(원장 계정이 실수로 고치려 하면 경고). 만들다 실패해도 저장 응답은 그대로(로그만). 보기 탭을 지워도 다음 저장 때 다시 생김. */
var F_VIEWS = { 청구: '보기_청구', 수납: '보기_수납', 등록: '보기_등록', 요금표: '보기_요금표' };
var F_VIEW_NOTE = '읽기 전용 — 여기서 고치지 마세요. 홈페이지 정산(fee.html)에서 고치면 저장할 때마다 이 탭을 다시 만들어 덮습니다.';
function fViewNum_(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function fViewTxt_(v) { return cTxt_(Array.isArray(v) ? v.join(', ') : (v == null ? '' : v)); }
function fViewDocs_(t) { var T = fOpen_(t), out = []; Object.keys(T.at).forEach(function (id) { var d = fDocAt_(T, id); if (d) out.push({ id: id, doc: d }); }); return out; }
function fViewSort_(a, b) { for (var i = 0; i < a.length; i++) { var x = String(a[i]), y = String(b[i]); if (x !== y) return x < y ? -1 : 1; } return 0; }
function fViewPay_(docs, today) {
  var head = ['월', '갈', '학생코드', '이름', '학교', '반들', '회수합', '청구', '할인', '이월', '받은 돈', '환불', '남은 돈', '상태', '기한', '마지막 받은 날', '청구ID', '결석으로 뺀 돈'];
  var rows = [], keys = [], by = {}, cut = fAbsCut_(docs);
  docs.forEach(function (x) { by[x.id] = x.doc; });
  docs.forEach(function (x) {
    var d = x.doc, 줄 = Array.isArray(d.줄) ? d.줄 : [], 갈 = String(d.갈 || '청구'), src = d.원청구 ? by[d.원청구] || {} : {}, code = d.학생코드 || src.학생코드 || '';   // 환불 줄은 원청구의 학생코드
    var paid = 0, last = '';
    (Array.isArray(d.수납내역) ? d.수납내역 : []).forEach(function (q) { if (q && !q.취소) { paid += fViewNum_(q.액); if (String(q.날 || '') > last) last = String(q.날 || ''); } });
    var 환 = (Array.isArray(d.환불) ? d.환불 : []).reduce(function (a, q) { return a + fViewNum_(q && q.액); }, 0);
    var 청 = fViewNum_(d.청구), 회 = 줄.reduce(function (a, z) { return a + fViewNum_(z && z.회); }, 0);
    var 할 = d.할인합 !== undefined ? fViewNum_(d.할인합) : 줄.reduce(function (a, z) { return a + fViewNum_(z && z.회) * fViewNum_(z && z.할인); }, 0) + fViewNum_(d.월할인);
    var 반들 = 줄.length ? 줄.map(function (z) { return z && z.반; }).filter(Boolean).join(', ') : String(d.반 || '');
    var 기한 = String(d.기한 || (d.월 ? d.월 + '-10' : '')), 뺌 = cut[x.id] || 0, 남 = 갈 === '환불' ? 0 : Math.max(0, 청 - 뺌 - paid), st;
    if (d.취소) st = '취소';
    else if (갈 === '환불') st = '환불';
    else if (갈 === '조정' && fViewNum_(d.크레딧) > 0) st = '돌려줄 돈 ' + fViewNum_(d.크레딧);
    else if (paid >= 청 - 뺌) st = '완납';
    else st = (기한 && today > 기한) ? '연체' : (paid > 0 ? '부분' : '미납');
    rows.push([fViewTxt_(d.월), fViewTxt_(갈), fViewTxt_(code), fViewTxt_(d.이름), fViewTxt_(d.학교), fViewTxt_(반들), 회, 갈 === '환불' ? -fViewNum_(d.환불액) : 청, 할, fViewNum_(d.이월),
               paid, 환, 남, fViewTxt_(st), fViewTxt_(기한), fViewTxt_(last), fViewTxt_(x.id), 뺌]);
    keys.push([String(d.월 || ''), String(d.이름 || ''), x.id]);
  });
  return fViewOrder_(head, rows, keys, function (a, b) { return a[0] !== b[0] ? (a[0] < b[0] ? 1 : -1) : fViewSort_(a.slice(1), b.slice(1)); });   // 달은 최근 먼저
}
function fViewPaid_(docs) {
  var head = ['받은 날', '학생코드', '이름', '월', '금액', '수단', '출처', '메모', '누가', '적은때', '취소', '청구ID'];
  var rows = [], keys = [];
  docs.forEach(function (x) {
    var d = x.doc;
    (Array.isArray(d.수납내역) ? d.수납내역 : []).forEach(function (q) {
      if (!q) return;
      var c = q.취소 ? ('취소 ' + String(q.취소.때 || '').slice(0, 10) + (q.취소.사유 ? ' · ' + q.취소.사유 : '')) : '';
      rows.push([fViewTxt_(q.날), fViewTxt_(d.학생코드), fViewTxt_(d.이름), fViewTxt_(d.월), fViewNum_(q.액), fViewTxt_(q.수단), fViewTxt_(q.출처), fViewTxt_(q.메모), fViewTxt_(q.누가), fViewTxt_(q.적은때), fViewTxt_(c), fViewTxt_(x.id)]);
      keys.push([String(q.날 || ''), String(q.적은때 || ''), x.id]);
    });
  });
  return fViewOrder_(head, rows, keys, function (a, b) { return -fViewSort_(a, b); });       // 최근 받은 날 먼저
}
function fViewEnroll_(docs, today) {
  var head = ['학생코드', '이름', '학교', '반(코드)', '시작', '종료', '적용 단가', '단가 정한 날', '단가 근거', '단가 바뀜', '할인', '할인 사유', '상태', '옛등록', '등록ID'];
  var rows = [], keys = [];
  docs.forEach(function (x) {
    var d = x.doc, st = d.취소 ? '취소' : ((d.종료 && String(d.종료) <= today) ? '퇴원' : String(d.상태 || '수강'));
    rows.push([fViewTxt_(d.학생코드), fViewTxt_(d.이름), fViewTxt_(d.학교), fViewTxt_(d.반), fViewTxt_(d.시작), fViewTxt_(d.종료), fViewNum_(d.단가), fViewTxt_(d.단가때), fViewTxt_(d.단가근거),
               (Array.isArray(d.단가기록) ? d.단가기록.length : 0), fViewNum_(d.할인), fViewTxt_(d.할인사유), fViewTxt_(st), d.옛등록 ? cTxt_('옛 등록') : '', fViewTxt_(x.id)]);
    keys.push([d.옛등록 ? 1 : 0, String(d.이름 || ''), String(d.반 || ''), String(d.시작 || ''), x.id]);
  });
  return fViewOrder_(head, rows, keys, fViewSort_);
}
function fViewPlan_(docs, today) {
  var head = ['코드', '반이름', '과목', '강사', '요일', '때', '지금 1회 값', '값 줄(적용 시작일·대상)', '개강', '종강', '방식'];
  var rows = [], keys = [];
  docs.forEach(function (x) {
    var d = x.doc, code = d.코드 || x.id, at = fPlanAt_(d, today, today);
    var lines = fPlanRows_(d).map(function (q) { return (q.부터 <= '2000-01-01' ? '처음부터' : q.부터 + '부터') + ' ' + fViewNum_(q.값) + '원' + (q.대상 === '새 등록만' ? ' 새 등록만' : ''); }).join(' / ');
    rows.push([fViewTxt_(code), fViewTxt_(d.반이름), fViewTxt_(d.과목), fViewTxt_(d.강사), fViewTxt_(d.요일), fViewTxt_(d.때), at.값, fViewTxt_(lines), fViewTxt_(d.개강일), fViewTxt_(d.종강일), fViewTxt_(d.방식)]);
    keys.push([String(code)]);
  });
  return fViewOrder_(head, rows, keys, fViewSort_);
}
function fViewOrder_(head, rows, keys, cmp) {
  var idx = rows.map(function (r, i) { return i; }).sort(function (a, b) { return cmp(keys[a], keys[b]); });
  return { head: head, rows: idx.map(function (i) { return rows[i]; }) };
}
function fViewWrite_(name, v) {
  var ss = pBook_(), sh = ss.getSheetByName(name), fresh = !sh;
  if (!sh) sh = ss.insertSheet(name);
  var w = v.head.length, when = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  var note = [F_VIEW_NOTE + ' · 만든 때 ' + when + ' · ' + v.rows.length + '줄'];
  while (note.length < w) note.push('');
  var all = [note, v.head].concat(v.rows), nr = sh.getLastRow(), lc = sh.getLastColumn(), nc = lc > w ? lc : w;   // 전보다 줄·칸이 줄어도 남지 않게 다 지우고 씀
  if (nr) sh.getRange(1, 1, nr, nc).clearContent();
  sh.getRange(1, 1, all.length, w).setValues(all);
  if (fresh) {
    try {
      sh.setFrozenRows(2);
      sh.getRange(2, 1, 1, w).setFontWeight('bold');
      if (sh.protect) { var p = sh.protect(); p.setDescription('보기 탭 — fee.html 에서 고칩니다'); p.setWarningOnly(true); }
    } catch (err) { console.error('view look ' + name); }
  }
  return v.rows.length;
}
// want: { pay:1, enroll:1, plan:1 } (없으면 넷 다). 잠금 안에서 부름. 돌려줌 { 탭이름: 줄 수 }
function fViews_(want) {
  want = want || { pay: 1, enroll: 1, plan: 1 };
  var today = tToday_(), n = {};
  console.time('fee views');
  if (want.pay) { var P = fViewDocs_('pay'); n[F_VIEWS.청구] = fViewWrite_(F_VIEWS.청구, fViewPay_(P, today)); n[F_VIEWS.수납] = fViewWrite_(F_VIEWS.수납, fViewPaid_(P)); }
  if (want.enroll) n[F_VIEWS.등록] = fViewWrite_(F_VIEWS.등록, fViewEnroll_(fViewDocs_('enroll'), today));
  if (want.plan) n[F_VIEWS.요금표] = fViewWrite_(F_VIEWS.요금표, fViewPlan_(fViewDocs_('plan'), today));
  console.timeEnd('fee views');
  return n;
}
var F_VIEW_ON = { fee_bill: 'pay', fee_pay: 'pay', fee_pay_many: 'pay', fee_refund: 'pay', fee_adjust: 'pay', fee_pay_undo: 'pay', fee_absent: 'pay' };
function fViewsAfter_(action, b, res) {
  var t = action === 'fee_save' ? String(b.t || '') : F_VIEW_ON[action];
  if (t !== 'pay' && t !== 'enroll' && t !== 'plan') return;
  if (action === 'fee_save' && !(res.docs && res.docs.length)) return;
  if (action === 'fee_pay_many' && !res.n) return;
  var want = {}; want[t] = 1;
  try {
    var r = fLocked_(function () { return fViews_(want); });
    res.views = r && r.ok === false ? 'busy' : 'ok';
  } catch (err) { console.error('fee views ' + action + ' ' + (err && err.message)); res.views = 'fail'; }
}
// 편집기에서: feeViews_run() — 보기_ 탭 넷을 다시 만듦(로그엔 탭 이름·줄 수만)
function feeViews_run() {
  var r = fLocked_(function () { return fViews_(); });
  if (r && r.ok === false) { console.log('잠금 못 잡음 — 잠시 뒤 다시'); return r; }
  Object.keys(r).forEach(function (k) { console.log(k + ' ' + r[k] + '줄'); });
  return r;
}

/* ══ 결석 이월 — 12-28 원장님 「영상을 누르면 이월이 안되고, 결석만 누르면 이월처리」 ═════════════════════════════
 * 돈 줄을 따로 쓰지 않음: 출결 탭의 「결석」(F_ABS_FROM 수업부터)을 fee_load 가 같이 주고, 화면 정산셈(결석셈)이 청구 줄의 수업 날과 견줘 1회 값을 뺌.
 * 그래서 결석을 영상 · 출석으로 고치면 이월도 저절로 없어지고, 저장하지 않은 날은 아무 일도 없음. 되돌리기 = F_FEAT 에서 'absent' 를 빼고 fLoad_ 의 res.abs 줄을 지움.
 * F_ABS_BAN = 출석부 반 → 정산 반(수강료표 코드). 새 반은 요금표 줄의 「화면반」(화면 「결석 이월」 아래에서 이음)이 이 표보다 먼저. */
var F_ABS_FROM = '2027-01-01', F_ABS_MARKS = ['결석', '보강(영상)'];
var F_ABS_BAN = [
  '20기 물리(김창옥T)=SHS3-물리 내신A',
  '20기 생명-금(최유하T)=SHS3-생명 내신A',
  '20기 수학(편창호T)=SHS3-수학 내신A',
  '21기 물리(김창옥T)=SHS2-물리 내신A',
  '21기 생명(최유하T)=SHS2-생명 내신A',
  '21기 수학(편창호T)=SHS2-수학 내신A',
  '21기 화학(김유진T)=SHS2-화학 내신A',
  '22기 기하(편창호T)=SHS1-기하 기본A 특강',
  '22기 대수기본(임승택T)=SHS1-대수 기본A 특강',
  '22기 대수심화(편창호T)=SHS1-대수 심화A 특강',
  '22기 물리(김창옥T)=SHS1-물리·지구 내신A|SHS1-물리·지구 내신A 특강',
  '22기 미적기본(임승택T)=SHS1-미적2 기본A 특강',
  '22기 미적심화(편창호T)=SHS1-미적2 심화A 특강',
  '22기 생명(최유하T)=SHS1-생명 내신A',
  '22기 수학(추T+편)=SHS1-수학 내신A|SHS1-공수 심화A 특강',
  '22기 지구(김창옥T)=SHS1-지구 내신A',
  '22기 화학(김유진T)=SHS1-화학 내신A|SHS1-화학 내신A 특강',
  '22기 확통(편창호T)=SHS1-확통 내신A 특강',
  '금 통합과학(김T+최T)=HIG1-통과 내신A 물지|HIG1-통과 내신A 화생',
  '금토 특목반 대수기본(이기탁T)=SPC-대수 기본A',
  '금토 특목반 미적분1기본(이기탁T)=SPC-미적1 기본A',
  '목 고등물리기본(김창옥T)=MID-물리 기본A',
  '목 특목반 기하(편창호T)=SPC-기하 기본A',
  '목 특목반 확통(편창호T)=SPC-확통 기본A',
  '목 한과영 물리(김창옥T)=KSA-물리 내신A',
  '수 고2 물리(김창옥T)=HIG2-물리 내신A',
  '수 고3 물리(김창옥T)=HIG3-전자기양자 내신A',
  '수 고등물리심화(김창옥T)=MID-물리 심화A',
  '월 특목반 미적분2기본(편창호T)=SPC-미적2 기본A',
  '월 특목반생명(최유하T)=SPC-생명 심화A',
  '월금 중등3-1기본(채소원T)=MID-중3-2 기본A',
  '월수 공수심화(김장표T)=HIG1-수학 심화A 공수2',
  '월수 공수준심화(김장표T)=HIG1-수학 준심화A 공수2',
  '월수 미적분1응용(채소원T)=MID-미적1 응용A',
  '일 고2 물리(김창옥T)=HIG2-물리 내신C',
  '일 고3 생명(최유하T)=HIG3-세포대사 내신B',
  '일 고3 화학(최유하T)=HIG3-물질에너지 내신A',
  '일 중등물리(손성희T)=MID-중등물리 기본A',
  '일 중등물화심화(손성희T)=MID-중등물화 심화A',
  '일 중등화학(손성희T)=MID-중등화학 기본A',
  '일 통합과학(최유하T)=HIG1-통과 내신B 물지|HIG1-통과 내신B 화생',
  '토 고2 물리(김창옥T)=HIG2-물리 내신B',
  '토 고2생명(최유하T)=HIG2-생명 내신B',
  '토 고2화학(최유하T)=HIG2-화학 내신A',
  '토 고3 물리(김창옥T)=HIG3-전자기양자 내신B',
  '토 고3 생명(최유하T)=HIG3-생명유전 내신B',
  '토 고3 화학(최유하T)=HIG3-화학반응 내신B',
  '토 고등물리기본(김창옥T)=MID-물리 기본B',
  '토 고등물리심화(김창옥T)=MID-물리 심화B',
  '토 고등화학심화(최유하T)=MID-화학 심화A',
  '토 공수응용(이기탁T)=HIG1-수학 심화E 공수1',
  '토 중등물화심화(손성희T)=MID-중등물화 심화B',
  '토일 특목반 공수1심화(편창호T)=SPC-공수1 심화A',
  '토일 특목반 대수심화(편창호T)=SPC-대수 심화A',
  '화 특목반물리(김창옥T)=SPC-물리 심화A',
  '화 특목반화학(김유진T)=SPC-화학 심화A',
  '화 한과영 생명(최유하T)=KSA-생명 내신A',
  '화목 공수1기본(김장표T)=MID-공수1·2 준심화A',
  '화목 공수1기본(채소원T)=MID-공수1 기본B',
  '화목 공수심화(김장표T)=HIG1-수학 심화B 공수1',
  '화목 대수기본(이기탁T)=MID-미적2 기본C',
  '화목 미적분1기본(이기탁T)=MID-대수 기본B'
];
function fAbsBan_(plans) {                                            // {tBanKey: [정산 반 코드]} — 요금표에 있는 코드만
  var have = {}, own = {}, m = {};
  plans.forEach(function (x) { var c = String(x.doc.코드 || x.id); have[c] = 1; if (x.doc.화면반) own[c] = tBanKey_(x.doc.화면반); });
  F_ABS_BAN.forEach(function (l) { var i = l.indexOf('='), k = tBanKey_(l.slice(0, i)); m[k] = l.slice(i + 1).split('|').filter(function (c) { return have[c] && !own[c]; }); });
  Object.keys(own).forEach(function (c) { (m[own[c]] = m[own[c]] || []).push(c); });
  return m;
}
function fAbsRows_() {                                                // 기준일부터의 출결 — 같은 학생·반·날은 마지막 줄 하나
  var by = {};
  pRowsT_('출결').forEach(function (r) {
    var d = pDay_(r['날짜']), c = String(r['학생코드'] || '').trim(), b = String(r['반'] || '').trim();
    if (!c || !b || !(d >= F_ABS_FROM)) return;
    by[c + '|' + tBanKey_(b) + '|' + d] = { c: c, b: b, d: d, s: String(r['상태'] || '').trim(), w: String(r['적은사람'] || ''), t: r['적은시각'] instanceof Date ? fmt_(r['적은시각']) : String(r['적은시각'] || '') };
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}
function fAbs_(boss) {
  var all = fAbsRows_(), key = fAbsBan_(fRows_('plan')), stu = pRowsT_('학생'), name = {}, 반 = {}, 이름 = {}, 저장날 = {}, 들은 = {}, 휴강 = {}, 명단반 = {};
  stu.forEach(function (r) { var c = String(r['학생코드'] || ''); if (c) name[c] = [String(r['표시이름'] || ''), String(r['학교'] || '')];
    if (r['상태'] !== '퇴원') tBans_(r['반들']).forEach(function (b) { 명단반[b] = 1; }); });
  function 잇(b) { if (!반[b]) 반[b] = key[tBanKey_(b)] || []; }
  Object.keys(명단반).forEach(잇);
  var rows = all.filter(function (x) { 잇(x.b); return F_ABS_MARKS.indexOf(x.s) >= 0; });
  rows.forEach(function (x) { if (name[x.c]) 이름[x.c] = name[x.c]; });
  fRows_('cal').forEach(function (x) { if (x.id >= F_ABS_FROM.slice(0, 7) && Array.isArray(x.doc.휴강일)) 휴강[x.id] = x.doc.휴강일.map(function (q) { return { 날: q.날, 반들: q.반들 || [] }; }); });
  var res = { from: F_ABS_FROM, rows: rows, 반: 반, 이름: 이름, 휴강: 휴강 };
  if (boss) {
    all.forEach(function (x) {
      var a = 저장날[x.b] = 저장날[x.b] || []; if (a.indexOf(x.d) < 0) a.push(x.d);
      if (x.s === '결석') return;
      var m = 들은[x.d.slice(0, 7)] = 들은[x.d.slice(0, 7)] || {}, l = m[x.b] = m[x.b] || [];
      if (l.indexOf(x.c) < 0) { l.push(x.c); if (name[x.c]) 이름[x.c] = name[x.c]; }
    });
    res.저장날 = 저장날; res.들은 = 들은; res.명단반 = Object.keys(명단반);
  }
  return res;
}
// 「영상으로 바꾸기」 · 「결석(이월)으로 바꾸기」: 출결 탭의 그 줄 상태만 바꿈(원장·실장). 알림톡은 보내지 않음
function fAbsent_(b, me) {
  var code = str_(b.code, 40), key = tBanKey_(str_(b.ban, 60)), day = str_(b.date, 10), to = str_(b.to, 10);
  if (!code || !key || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < F_ABS_FROM || F_ABS_MARKS.indexOf(to) < 0) return { ok: false, error: 'bad' };
  var res = fLocked_(function () {
    var sh = pSheet_('출결'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow(), hit = [];
    if (['학생코드', '날짜', '반', '상태', '적은사람', '적은시각'].some(function (h) { return col[h] === undefined; })) return { ok: false, error: 'server' };
    (n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : []).forEach(function (v, i) {
      if (String(v[col['학생코드']]).trim() === code && pDay_(v[col['날짜']]) === day && tBanKey_(v[col['반']]) === key) hit.push([i + 2, String(v[col['상태']]).trim()]); });
    if (!hit.length || F_ABS_MARKS.indexOf(hit[hit.length - 1][1]) < 0) return { ok: false, error: 'not found' };   // 그사이 출석 등으로 바뀜 — 새로고침
    if (hit[hit.length - 1][1] === to) return { ok: true };
    hit.forEach(function (h) {
      sh.getRange(h[0], col['상태'] + 1).setValue(to);
      sh.getRange(h[0], col['적은사람'] + 1).setValue(cell_(me.name));
      sh.getRange(h[0], col['적은시각'] + 1).setValue(new Date());
    });
    fAudit_(me, '결석 이월', '출결/' + code + ' ' + day, hit[hit.length - 1][1] + ' → ' + to);
    SpreadsheetApp.flush();
    return { ok: true };
  });
  if (!res.ok) return res;
  P_REQ.rows['출결'] = null;
  res.abs = fAbs_(me.role === '원장');
  pLog_('f_absent');
  return res;
}
// 「보기_청구」 탭용: 청구 줄마다 결석으로 뺀 돈 — fee.html 정산셈.결석셈 의 「뺌」과 같은 셈
function fAbsCut_(docs) {
  var out = {}, key = fAbsBan_(fRows_('plan')), abs = {}, off = {};
  fAbsRows_().forEach(function (x) { if (x.s === '결석') (key[tBanKey_(x.b)] || []).forEach(function (c) { abs[x.c + '|' + c + '|' + x.d] = 1; }); });
  if (!Object.keys(abs).length) return out;
  fRows_('cal').forEach(function (x) { off[x.id] = Array.isArray(x.doc.휴강일) ? x.doc.휴강일 : []; });
  docs.forEach(function (x) {
    var d = x.doc, 줄 = Array.isArray(d.줄) ? d.줄 : []; if (d.취소 || String(d.갈 || '청구') !== '청구') return;
    var 합 = 줄.reduce(function (a, z) { return a + fViewNum_(z.회) * (fViewNum_(z.단가) - fViewNum_(z.할인)); }, 0), 비 = 합 > 0 ? 1 - Math.min(합, Math.max(0, fViewNum_(d.월할인))) / 합 : 1, cut = 0;
    줄.forEach(function (z) {
      var n = (Array.isArray(z.날) ? z.날 : []).filter(function (q) { var g = d.월 + '-' + ('0' + q).slice(-2);
        return abs[d.학생 + '|' + z.반 + '|' + g] && !(off[d.월] || []).some(function (h) { return h && h.날 === g && (!h.반들 || !h.반들.length || h.반들.indexOf(z.반) >= 0); }); }).length;
      cut += Math.min(n, fViewNum_(z.회)) * Math.round(Math.max(0, fViewNum_(z.단가) - fViewNum_(z.할인)) * 비);
    });
    if (cut) out[x.id] = cut;
  });
  return out;
}
/* 12-28 정산 학생 번호 맞추기(편집기에서 한 번): 옛 번호(학생 탭에 없는 열쇠)로 된 정산_등록 · 정산_청구 줄을 학생 탭의 번호로. 이름 + 학교가 딱 한 명이고, 그 번호로 된 정산 줄이 아직 없을 때만.
 *   feeKeyFix('check') = 셈만 · feeKeyFix('go') = 바꿈. 줄 ID 는 그대로 두고 자료의 학생 · 학생코드만 바꿈(금액 · 반은 안 건드림). 로그엔 수만. */
function feeKeyFixCheck() { return feeKeyFix('check'); }
function feeKeyFixGo() { return feeKeyFix('go'); }
function feeKeyFix(mode) {
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [], fa: [] };
  try {
    return fLocked_(function () {
      var live = {}, by = {}, map = {}, no = 0, cnt = {}, E = fOpen_('enroll'), P = fOpen_('pay'), used = {}, now = new Date(), iso = now.toISOString();
      pRowsT_('학생').forEach(function (r) { var c = String(r['학생코드'] || ''); if (!c) return; live[c] = 1; var k = pName_(r['표시이름']) + '|' + pSchool_(r['학교']); (by[k] = by[k] || []).push(c); });
      [E, P].forEach(function (T) { Object.keys(T.at).forEach(function (id) { var d = fDocAt_(T, id); if (d && !d.옛등록 && live[d.학생]) used[d.학생] = 1; }); });
      [E, P].forEach(function (T) { Object.keys(T.at).forEach(function (id) { var d = fDocAt_(T, id); if (!d || d.옛등록 || !d.학생 || live[d.학생] || map[d.학생] !== undefined) return;
        var h = by[pName_(d.이름) + '|' + pSchool_(d.학교)] || []; map[d.학생] = h.length === 1 && !used[h[0]] ? h[0] : ''; if (!map[d.학생]) no++; }); });
      [E, P].forEach(function (T) { var n = 0; Object.keys(T.at).forEach(function (id) { var d = fDocAt_(T, id); if (!d || d.옛등록 || !map[d.학생]) return;
        n++; d.학생 = map[d.학생]; d.학생코드 = d.학생; d.고친때 = iso; if (mode === 'go') fPut_(T, id, d, '번호 맞춤', now); }); cnt[T.t] = n; if (mode === 'go' && n) fWrite_(T); });
      var m = Object.keys(map).filter(function (k) { return map[k]; }).length;
      if (mode === 'go') fAudit_({ name: '번호 맞춤' }, '번호 맞춤', 'enroll · pay', m + '명 · 등록 ' + cnt.enroll + '줄 · 청구 ' + cnt.pay + '줄');
      console.log((mode === 'go' ? '바꿈' : '셈만') + ': 맞는 학생 ' + m + '명 · 못 정한 학생 ' + no + '명 · 등록 ' + cnt.enroll + '줄 · 청구 ' + cnt.pay + '줄');
      return { ok: true, m: m, no: no, n: cnt };
    });
  } finally { fAuditFlush_(); P_REQ.on = false; }
}

// 12-04 ⑦ 월 마감(Q12 ①): 끝난 달만. 요약 = 화면이 셈한 숫자들(이름 없음). 그 뒤 그달 고침은 서버가 거절 → 다음 달 「조정」 줄
var F_SUM_KEYS = ['청구', '할인', '이월', '조정', '수납', '환불', '미수', '강사', '남음', '줄수'], F_OWN_SUM = ['강사', '남음'];
function fClose_(b, me) {
  var mon = str_(b.월, 7), src = (b.doc && b.doc.요약) || {}, sum = {};
  if (!/^\d{4}-\d{2}$/.test(mon)) return { ok: false, error: 'bad' };
  if (mon >= tToday_().slice(0, 7)) return { ok: false, error: 'early' };      // 아직 안 끝난 달
  F_SUM_KEYS.forEach(function (k) { var v = Math.round(Number(src[k])); if (isFinite(v)) sum[k] = v; });
  var res = fLocked_(function () {
    var T = fOpen_('close'), old = fDocAt_(T, mon) || {}, now = new Date(), iso = now.toISOString();
    if (old.잠금) return { ok: false, error: 'closed' };
    sum.강사 = Math.round(Number((fDocAt_(fOpen_('tpay'), mon) || {}).합계)) || 0; sum.남음 = (sum.수납 || 0) - (sum.환불 || 0) - sum.강사;   // 01-02 화면이 모를 수 있어 서버가 셈
    var doc = { 월: mon, 잠금: true, 요약: sum, 잠근때: iso, 잠근이: me.name, 푼기록: Array.isArray(old.푼기록) ? old.푼기록 : [], 만든때: old.만든때 || iso, 고친때: iso, 누가: me.name };
    fPut_(T, mon, doc, me.name, now); fWrite_(T);
    fAudit_(me, '마감', 'close/' + mon, '청구 ' + (sum.청구 || 0) + '원 · 수납 ' + (sum.수납 || 0) + '원');
    return { ok: true, docs: [{ id: mon, doc: doc }] };
  });
  pLog_('f_close');
  return res;
}
// 12-04 조정 줄(마감 뒤 고침): 정산_청구에 갈=조정. 조정액 > 0 = 더 받을 돈(청구처럼 수납) · < 0 = 돌려줄 돈(크레딧 — 과납처럼 다음 달 청구에서 뺌)
function fAdjust_(b, me) {
  var d = fClean_(b.doc), key = d ? str_(d.학생, 120) : '', mon = d ? str_(d.월, 7) : '', amt = d ? Math.round(Number(d.조정액)) : 0, why = d ? str_(d.사유, 300) : '';
  if (!d || !F_ID.test(key) || key.indexOf('_') >= 0 || !/^\d{4}-\d{2}$/.test(mon) || !amt || !isFinite(amt) || Math.abs(amt) > 100000000 || !why) return { ok: false, error: 'bad' };
  var src = str_(d.원청구, 180); if (src && !F_ID.test(src)) src = '';
  var res = fLocked_(function () {
    if (fClosed_()[mon]) return { ok: false, error: 'closed' };
    var P = fOpen_('pay'), now = new Date(), iso = now.toISOString(), id = key + '_a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    var doc = { id: id, 학생: key, 학생코드: str_(d.학생코드, 40), 이름: str_(d.이름, 40), 학교: str_(d.학교, 40), 갈: '조정', 월: mon, 대상월: str_(d.대상월, 7), 반: str_(d.반, 120),
                조정액: amt, 청구: amt > 0 ? amt : 0, 크레딧: amt < 0 ? -amt : 0, 사유: why, 원청구: src, 기한: /^\d{4}-\d{2}-\d{2}$/.test(str_(d.기한, 10)) ? str_(d.기한, 10) : mon + '-10',
                수납내역: [], 만든때: iso, 고친때: iso, 누가: me.name };
    var ak = str_(d.결석키, 160);                                    // 12-28 「결석 이월」에서 금액을 적은 줄: 같은 결석에 두 번 못 넣음
    if (ak) { if (Object.keys(P.at).some(function (q) { var o = fDocAt_(P, q); return o && o.결석키 === ak && !o.취소; })) return { ok: false, error: 'bad' }; doc.결석키 = ak; }
    fPut_(P, id, doc, me.name, now); fWrite_(P);
    fAudit_(me, '조정', 'pay/' + id, mon + ' ' + amt + '원 (대상 ' + doc.대상월 + ')');
    return { ok: true, docs: [{ id: id, doc: doc }] };
  });
  pLog_('f_adjust');
  return res;
}
// 편집기에서만: 마감 풀기 feeUnclose('2026-12', '사유') — 화면엔 없음(★ 기본안은 조정 줄). 푼 기록을 남김
function feeUnclose(mon, why) {
  mon = String(mon || ''); why = String(why || '').trim();
  if (!/^\d{4}-\d{2}$/.test(mon) || !why) { console.log('feeUnclose(\'YYYY-MM\', \'사유\') 로 불러 주세요'); return false; }
  var T = fOpen_('close'), old = fDocAt_(T, mon), now = new Date();
  if (!old || !old.잠금) { console.log(mon + ' 은 마감되어 있지 않음'); return false; }
  old.잠금 = false; old.푼기록 = (Array.isArray(old.푼기록) ? old.푼기록 : []).concat([{ 때: now.toISOString(), 사유: why.slice(0, 300) }]); old.고친때 = now.toISOString();
  fPut_(T, mon, old, '편집기', now); fWrite_(T);
  fAudit_({ name: '편집기' }, '마감 풂', 'close/' + mon, why); fAuditFlush_();
  console.log(mon + ' 마감 풂');
  return true;
}
/* 편집기에서 한 번: 「정산_가져오기」 탭 A열(첫 줄 머리 「JSON」, 한 칸에 {"t":"enroll","id":…,"doc":{…}} 한 건)을 정산_* 탭에 넣고
 * 가져오기 탭은 바로 비움. 같은 ID 는 덮음. (PC 의 검수/_작업세션/정산_시트붙이기_1203_<탭>.tsv 를 붙여 넣음 — 여러 탭 섞여도 됨)
 * t: plan(요금표) · enroll(등록) · pay(청구) · cal(달력) · run(회차) · tpay(강사) · close(마감) */
function feeImport() {
  var ss = pBook_(), raw = ss.getSheetByName('정산_가져오기');
  if (!raw || raw.getLastRow() < 2) { console.log('정산_가져오기 탭이 비어 있습니다'); return 0; }
  var src = raw.getRange(2, 1, raw.getLastRow() - 1, 1).getValues(), by = {}, bad = 0, put = 0, now = new Date(), said = [];
  src.forEach(function (x) {
    var o = fParse_(x[0]), id = o ? String(o.id || '') : '', doc = o ? fClean_(o.doc) : null;
    if (!o || !F_TABS[o.t] || !F_ID.test(id) || !doc) { if (String(x[0] || '').trim()) bad++; return; }
    (by[o.t] = by[o.t] || []).push({ id: id, doc: doc });
  });
  Object.keys(by).forEach(function (t) {
    var T = fOpen_(t);
    by[t].forEach(function (x) { if (t === 'enroll' || t === 'pay') x.doc.id = x.id; fPut_(T, x.id, x.doc, '학원관리에서 옮김', now); });
    fWrite_(T); put += by[t].length; said.push(F_TABS[t] + ' ' + by[t].length);
  });
  raw.getRange(2, 1, raw.getLastRow() - 1, Math.max(1, raw.getLastColumn())).clearContent();   // 이름이 든 원문 지움
  console.log((said.join(' · ') || '없음') + ' 넣음 · 읽지 못한 줄 ' + bad + '개 · 가져오기 탭 비움');
  if (put) { try { fViews_({ pay: by.pay ? 1 : 0, enroll: by.enroll ? 1 : 0, plan: by.plan ? 1 : 0 }); } catch (err) { console.error('fee views import'); } }
  return put;
}

/* 12-05 편집기에서: 등록 초안(tsv)을 화면 「등록 한꺼번에 넣기」와 같은 규칙으로 정산_등록에 넣음 — 원장님 「너가 우선 정산 시스템에 넣어주고 내가 수정」
 * 1) 「정산_초안」 탭(없으면 만듦) A1 에 초안 tsv 를 머리줄째 붙여 넣음(이름 · 학교 · 학년 · 학생코드 · 반 · 구분 · 적용단가 · 1회할인 · 할인비율 · 할인사유 · 과대비 · 시작 · 확인 · 근거 · 이전단가 · 바뀐날)
 * 2) feeDraftCheck() — 쓰지 않고 넣음/건넘/틀림·노랑 수와 틀린 줄(줄 번호·까닭)만 로그
 * 3) feeDraftImport() — 정산_등록에 넣고(같은 학생·같은 반 이미 있으면 건넘) 「보기_등록」 다시 쓰고 「정산_초안」 탭을 비움
 * 학생 = 학생코드 → 이름+학교 → 이름 하나(학교 다르면 노랑) · 「확인」 칸 까닭 → 확인(노랑) · 로그에 이름 없음 */
var F_DRAFT_COLS = { 이름: [/^이름$/, /학생\s*이름/, /성명/], 학교: [/^학교/], 학년: [/학년/], 학생코드: [/학생\s*코드/], 반: [/^반(\s*코드)?$/, /^반\s*\(코드\)$/], 구분: [/^구분/],
  단가: [/적용\s*단가/, /^단가/], 할인: [/^1회\s*할인$/, /^할인$/, /할인\s*금액/], 할인비율: [/할인\s*비율/], 할인사유: [/할인\s*사유/], 과대비: [/과대비/], 시작: [/^시작/],
  확인: [/^확인/], 근거: [/근거/], 메모: [/^메모/], 이전단가: [/이전\s*단가/, /앞\s*단가/], 바뀐날: [/바뀐\s*날/, /바뀜\s*날/] };
function feeDraftCheck() { return fDraft_(false); }
function feeDraftImport() { return fDraft_(true); }
function fDraft_(go) {
  var ss = pBook_(), raw = ss.getSheetByName('정산_초안');
  if (!raw) { ss.insertSheet('정산_초안'); console.log('「정산_초안」 탭을 만들었습니다 — A1 에 초안 tsv 를 머리줄째 붙여 넣고 다시 돌리세요'); return 0; }
  var all = raw.getDataRange().getDisplayValues();
  if (all.length < 2) { console.log('정산_초안 탭이 비어 있습니다'); return 0; }
  var head = all[0].map(function (c) { return String(c || '').trim(); }), col = {};
  Object.keys(F_DRAFT_COLS).forEach(function (k) { for (var j = 0; j < F_DRAFT_COLS[k].length; j++) { var i = -1; head.some(function (h, x) { if (F_DRAFT_COLS[k][j].test(h)) { i = x; return true; } return false; }); if (i >= 0) { col[k] = i; break; } } });
  if (col.이름 == null || col.반 == null) { console.log('머리줄에 「이름」과 「반」 칸이 있어야 합니다'); return 0; }
  var tz = 'Asia/Seoul', today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var num = function (t) { var n = parseInt(String(t == null ? '' : t).replace(/[^0-9-]/g, ''), 10); return isNaN(n) ? 0 : n; };
  var rate = function (v) { var x = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isFinite(x) ? Math.max(0, Math.min(100, x)) : 0; };
  var rateAmt = function (u, r) { return u > 0 && r > 0 ? Math.floor(u * Math.min(100, r) / 100 / 100) * 100 : 0; };
  var sch = function (v) { return String(v || '').replace(/\s+/g, '').replace(/고등학교$/, '고').replace(/중학교$/, '중'); };
  var nm = function (v) { return String(v || '').replace(/\s+/g, ''); };
  var oldKey = function (n, s) { var t = (n || '') + '|' + (s || ''), h = 5381; for (var i = 0; i < t.length; i++) { h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; } return 'p' + h.toString(36) + '-' + t.length; };
  var gwago = function (c) { var m = String(c || '').match(/^\s*(\d{2})기\s*(수학|물리|화학|생명|지구)(.*)$/); return !!(m && !/특강/.test(m[3])); };
  var keepCls = function (c) { c = String(c || ''); return F_KEEP_RE.test(c) && !/특강/.test(c); };
  var split = function (c) { return gwago(c) || keepCls(c); };
  var students = pRowsT_('학생').filter(function (r) { return r['학생코드'] && r['상태'] !== '퇴원'; })
    .map(function (r) { return { c: String(r['학생코드']), n: String(r['표시이름'] || ''), s: String(r['학교'] || '') }; });
  var plan = {}; fRows_('plan').forEach(function (x) { if (x.doc.코드) { var p = JSON.parse(JSON.stringify(x.doc)); p._id = x.id; plan[x.doc.코드] = p; } });
  var have = {}, seen = {};
  var keys = function (k, c, n, s, cls) { return [k ? k + '|' + cls : '', c ? c + '|' + cls : '', nm(n) + '|' + sch(s) + '|' + cls]; };
  fRows_('enroll').forEach(function (x) { var r = x.doc; if (r.옛등록) return; if (r.종료 && r.종료 <= today) return;
    var k = r.학생 || r.학생코드 || oldKey(r.이름, r.학교); keys(k, r.학생코드, r.이름, r.학교, r.반).forEach(function (q) { if (q) have[q] = 1; }); });
  var rows = all.slice(1).map(function (r, i) { var o = { 줄: i + 2 }; Object.keys(col).forEach(function (k) { o[k] = String(r[col[k]] == null ? '' : r[col[k]]).trim(); }); return o; })
    .filter(function (o) { return o.이름 && o.반; });
  var cnt = { 넣음: 0, 건넘: 0, 틀림: 0, 노랑: 0 }, bad = [], put = [];
  rows.forEach(function (o) {
    o.노 = o.확인 ? o.확인.split(/\s*·\s*/).filter(Boolean) : []; o.틀 = ''; o.건 = ''; o.k = ''; o.코 = ''; o.n = o.이름; o.s = o.학교;
    var x = null;
    if (o.학생코드) x = students.filter(function (q) { return q.c === o.학생코드; })[0] || null;
    if (!x) {
      var same = students.filter(function (q) { return nm(q.n) === nm(o.이름); }), both = same.filter(function (q) { return o.학교 && sch(q.s) === sch(o.학교); });
      if (both.length === 1) x = both[0];
      else if (both.length > 1) o.틀 = '같은 이름·학교 ' + both.length + '명';
      else if (same.length === 1) { x = same[0]; if (o.학교) o.노.push('학교 다름(학생 탭: ' + (x.s || '-') + ')'); }
      else if (same.length > 1) o.틀 = '같은 이름 ' + same.length + '명(학교로 못 가름)';
    }
    if (x) { o.k = x.c; o.코 = x.c; o.n = x.n; o.s = x.s || o.학교; }
    else if (!o.틀) { o.k = oldKey(o.이름, o.학교); o.노.push('학생 탭에 없음'); }
    var p = plan[o.반];
    if (!o.틀 && !p) o.틀 = '요금표에 없는 반 코드 ' + o.반;
    if (!o.틀) ['단가', '할인', '과대비'].forEach(function (f) { if (o[f] && !/^[0-9,\s원]+$/.test(o[f])) o.틀 = f + ' 칸이 숫자가 아님'; });
    if (!o.틀 && o.할인비율 && !/^[0-9.\s%]+$/.test(o.할인비율)) o.틀 = '할인비율 칸이 숫자가 아님';
    if (!o.틀 && o.시작 && !/^\d{4}-\d{2}-\d{2}$/.test(o.시작)) o.틀 = '시작일 꼴(YYYY-MM-DD) 아님';
    if (!o.틀 && o.구분 && ['기존', '재등록·신규'].indexOf(o.구분) < 0) o.틀 = '구분은 「기존」 또는 「재등록·신규」';
    if (!o.틀 && (o.이전단가 || o.바뀐날) && !(/^[0-9,\s원]+$/.test(o.이전단가 || '') && /^\d{4}-\d{2}-\d{2}$/.test(o.바뀐날 || ''))) o.틀 = '이전단가·바뀐날은 둘 다';
    o.시 = o.시작 || (today.slice(0, 7) + '-01'); o.단 = num(o.단가); o.할 = Math.max(0, num(o.할인)); o.율 = o.할인비율 ? rate(o.할인비율) : 0; o.채움 = 0;
    if (!o.틀) {
      if (o.율 > 0 && !o.할) o.할 = -1;
      var unknown = split(o.반) && !o.구분 && fPlanRows_(p).some(function (q) { return q.대상 === '새 등록만'; });
      var start = split(o.반) && o.구분 === '기존' ? '2000-01-01' : o.시;
      if (!o.단 && !unknown) { o.채움 = fPlanAt_(p, o.시, start).값; o.단 = o.채움; }
      else if (o.단) o.채움 = fPlanAt_(p, o.시, start).값;
      if (unknown && !o.단 && o.노.indexOf('구분 모름') < 0) o.노.push('구분 모름');
      o.앞단 = o.바뀐날 ? num(o.이전단가) : 0;
      if (o.앞단 && o.바뀐날 <= o.시) o.틀 = '바뀐날이 시작일보다 앞';
      if (o.앞단 && !o.단) o.틀 = '이전단가가 있으면 적용단가도 넣어야 함';
      if (o.할 === -1) o.할 = rateAmt(o.단, o.율);
      if (o.할 > o.단 && o.단 > 0) o.틀 = '할인이 1회 수강료보다 큼';
      if (p.종강일 && p.종강일 < today) o.노.push('폐강 반');
    }
    if (!o.틀) {
      var ks = keys(o.k, o.코, o.n, o.s, o.반);
      if (ks.some(function (q) { return q && have[q]; })) o.건 = '이미 등록';
      else if (ks.some(function (q) { return q && seen[q]; })) o.건 = '파일 안에서 겹침';
      else ks.forEach(function (q) { if (q) seen[q] = 1; });
    }
    if (o.틀) { cnt.틀림++; bad.push(o.줄 + '줄: ' + o.틀); return; }
    if (o.건) { cnt.건넘++; return; }
    cnt.넣음++; if (o.노.length) cnt.노랑++;
    put.push(o);
  });
  console.log((go ? '넣기' : '시험') + ' — 줄 ' + rows.length + ' · 넣음 ' + cnt.넣음 + '(노랑 ' + cnt.노랑 + ') · 건넘 ' + cnt.건넘 + ' · 틀림 ' + cnt.틀림 + ' · 학생 ' + Object.keys(put.reduce(function (a, o) { a[o.k] = 1; return a; }, {})).length + '명');
  if (bad.length) console.log('틀린 줄(넣지 않음): ' + bad.slice(0, 60).join(' / '));
  if (!go || !put.length) return cnt.넣음;
  return fLocked_(function () {
    var T = fOpen_('enroll'), now = new Date(), iso = now.toISOString(), base = Date.now().toString(36), me = { name: '편집기(등록 초안)' };
    put.forEach(function (o, i) {
      var p = plan[o.반], id = o.k + '_e' + base + i.toString(36) + Math.random().toString(36).slice(2, 4);
      var doc = { id: id, 학생: o.k, 학생코드: o.코 || '', 이름: o.n, 학교: o.s || '', 반: o.반, 상태: '수강', 단가: o.단, 할인: o.할, 할인사유: o.할 ? (o.할인사유 || '') : '',
        과대비: num(o.과대비) || 0, 구분: split(o.반) ? o.구분 : '', 시작: o.시, 종료: '', 담당: '', 메모: (o.메모 || '등록 초안에서 넣음').slice(0, 200), 만든때: iso, plan: p && p._id ? p._id : '' };
      if (o.율 > 0 && o.할 > 0) doc.할인비율 = o.율;
      if (o.단 > 0) { doc.단가때 = o.시; doc.단가근거 = (o.채움 && o.단 === o.채움 ? '요금표 값(초안에서 넣음)' : '초안 값(요금표 ' + (o.채움 ? o.채움 : '-') + ')') + ' · 등록 초안 12-05'; }
      if (o.앞단) doc.단가기록 = [{ 때: o.바뀐날, 옛: o.앞단, 새: o.단, 왜: (o.근거 || '초안').slice(0, 120), 적은때: iso }];
      if (o.근거) doc.초안근거 = o.근거.slice(0, 300);
      if (o.노.length) doc.확인 = o.노.join(' · ').slice(0, 300);
      doc.고친때 = iso; doc.누가 = me.name;
      var clean = fClean_(doc); if (!clean || !F_ID.test(id)) return;
      fPut_(T, id, clean, me.name, now);
    });
    fWrite_(T);
    fAudit_(me, '만듦', 'enroll/등록 초안', put.length + '줄(노랑 ' + cnt.노랑 + ')'); fAuditFlush_();
    try { fViews_({ enroll: 1 }); } catch (err) { console.error('fee views draft'); }
    raw.getRange(1, 1, raw.getLastRow(), Math.max(1, raw.getLastColumn())).clearContent();   // 이름이 든 원문 지움
    console.log('정산_등록에 ' + put.length + '줄 넣음 · 정산_초안 탭 비움 — 정산 화면 ② 「확인할 줄만」으로 노랑을 봅니다');
    return put.length;
  });
}

/* ══ 카카오 알림톡 (솔라피) — 12-03 원장님 「알림톡도 가보자」 ═══════════════════════════
 * 알림 여섯: 결석 · 지각(출석부 저장) · 성적(alimtalkTests) · 청구(alimtalkBill) · 입금(alimtalkPaid) · 상담접수(홈페이지 상담 신청)
 * 스크립트 속성(값은 코드에 안 넣음):
 *   SOLAPI_KEY · SOLAPI_SECRET · SOLAPI_PFID(카카오 채널 연동 pfId) · SOLAPI_FROM(솔라피에 등록한 발신 번호, 숫자만)
 *   ALIMTALK_TPL_ABSENT · _LATE · _TEST · _BILL · _PAID · _CONSULT (검수 통과한 템플릿 ID)
 *   ALIMTALK_ON = 'on' 일 때만 실제로 보냄(아니면 「발송」 탭에 「꺼짐」만) · ALIMTALK_TEST_TO = 있으면 모든 알림을 그 번호로만(결과 「시험…」)
 * 보내는 길: 한 요청에서 모아(atQueue_) 요청 끝(pFlush_ / 함수 끝)에 send-many 한 번. UrlFetch 실패는 기록만(화면·저장은 그대로).
 * 기록: 학부모용 시트 「발송」 탭 = 시각 · 학생코드 · 종류 · 날짜(수업·시험 날 — 같은 알림 두 번 막기) · 결과 · 메시지ID. 번호·이름·내용은 안 남김.
 * 같은 학생·같은 날짜·같은 종류(결석·지각·성적)는 결과가 「성공」·「꺼짐」인 줄이 있으면 다시 안 보냄. 청구·입금은 부를 때마다 보냄.
 * 로그: console.time 이름표·건수만(번호 없음). */
var AT_KINDS = { 결석: 'ALIMTALK_TPL_ABSENT', 지각: 'ALIMTALK_TPL_LATE', 성적: 'ALIMTALK_TPL_TEST', 청구: 'ALIMTALK_TPL_BILL', 입금: 'ALIMTALK_TPL_PAID', 상담접수: 'ALIMTALK_TPL_CONSULT' };
var AT_ONCE = { 결석: 1, 지각: 1, 성적: 1 };
// 템플릿마다 쓰는 변수(검수 받은 템플릿과 같아야 함 — 알림톡_템플릿_1203.md)
var AT_VARS = { 결석: ['학생', '반', '날짜'], 지각: ['학생', '반', '날짜'], 성적: ['학생', '시험', '점수', '날짜'],
                청구: ['학생', '금액', '기한'], 입금: ['학생', '금액', '날짜'], 상담접수: ['학생', '종류', '날짜'] };
var AT_URL = 'https://api.solapi.com/messages/v4/send-many/detail';
// 한 건 모으기: code = 학생코드(상담접수는 '신청:접수ID'), kind = 위 종류, tel = 받는 번호(원문 아무 꼴), vars = {'학생':…, '반':…} (#{ } 는 여기서 붙임), day = 막기용 날짜 글자
function atQueue_(code, kind, tel, vars, day) {
  var v = {}; (AT_VARS[kind] || []).forEach(function (k) { v['#{' + k + '}'] = String((vars || {})[k] == null ? '' : vars[k]); });
  (P_REQ.alim = P_REQ.alim || []).push({ code: String(code || ''), kind: kind, tel: pTel_(tel), vars: v, day: String(day || '') });
}
// 학생코드 → 보호자 번호(학생 탭 「보호자번호」 칸). 없으면 ''
function atTelOf_(code) {
  var r = pRowsT_('학생').filter(function (x) { return String(x['학생코드']) === String(code); })[0];
  return r ? pTel_(r['보호자번호'] || '') : '';
}
function atDayLabel_(d) { var m = String(d || '').match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? Number(m[1]) + '월 ' + Number(m[2]) + '일' : String(d || ''); }
function atWon_(n) { var x = Number(String(n).replace(/[^\d]/g, '')); return isNaN(x) ? String(n) : x.toLocaleString('en-US') + '원'; }
function atAuth_() {
  var date = new Date().toISOString(), salt = Utilities.getUuid().replace(/-/g, '');
  var sig = Utilities.computeHmacSha256Signature(date + salt, prop_('SOLAPI_SECRET') || ''), hex = '';
  for (var i = 0; i < sig.length; i++) hex += ('0' + ((sig[i] + 256) % 256).toString(16)).slice(-2);
  return 'HMAC-SHA256 apiKey=' + prop_('SOLAPI_KEY') + ', date=' + date + ', salt=' + salt + ', signature=' + hex;
}
/* 모은 것 보내고 「발송」 탭에 한 번에 적음. P_REQ 가 꺼져 있어도 부를 수 있음(편집기 함수·상담 신청) */
function atFlush_() {
  var list = P_REQ.alim || []; P_REQ.alim = [];
  if (!list.length || !prop_('PARENT_SHEET_ID')) return;
  console.time('alimtalk');
  try {
    var on = prop_('ALIMTALK_ON') === 'on', testTo = pTel_(prop_('ALIMTALK_TEST_TO') || ''), now = new Date();
    var ready = !!(prop_('SOLAPI_KEY') && prop_('SOLAPI_SECRET') && prop_('SOLAPI_PFID') && prop_('SOLAPI_FROM'));
    var sent = {};                                            // 막기: 학생코드|종류|날짜 → 이미 성공·꺼짐
    pRowsT_('발송').forEach(function (r) { var res = String(r['결과'] || ''); if (res === '성공' || res === '꺼짐') sent[r['학생코드'] + '|' + r['종류'] + '|' + pDay_(r['날짜'])] = 1; });
    var rows = [], msgs = [], seen = {};
    list.forEach(function (it) {
      var k = it.code + '|' + it.kind + '|' + it.day;
      if (AT_ONCE[it.kind] && (sent[k] || seen[k])) return;   // 같은 알림 두 번 안 감
      seen[k] = 1;
      var row = [now, cell_(it.code), it.kind, it.day ? "'" + it.day : '', '', ''];
      var tpl = prop_(AT_KINDS[it.kind] || '');
      if (!/^01\d{8,9}$/.test(it.tel)) row[4] = '번호없음';
      else if (!on) row[4] = '꺼짐';
      else if (!ready) row[4] = '설정없음';
      else if (!tpl) row[4] = '템플릿없음';
      else {
        var to = testTo || it.tel;
        msgs.push({ row: row, to: to, test: !!testTo,
                    m: { to: to, from: pTel_(prop_('SOLAPI_FROM')), type: 'ATA',
                         kakaoOptions: { pfId: prop_('SOLAPI_PFID'), templateId: tpl, variables: it.vars, disableSms: true } } });
      }
      rows.push(row);
    });
    if (msgs.length) atSend_(msgs);
    if (rows.length) {
      console.time('write 발송');
      var sh = pSheet_('발송'), head = pHead_(sh), w = Math.max(head.length, 6);
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, w).setValues(rows.map(function (r) { while (r.length < w) r.push(''); return r.slice(0, w); }));
      console.timeEnd('write 발송');
    }
    console.log('알림톡 ' + rows.length + '건 기록 · 보냄 시도 ' + msgs.length + '건');
  } catch (err) { console.error('alimtalk ' + (err && err.message ? String(err.message).slice(0, 80) : '')); }
  finally { console.timeEnd('alimtalk'); }
}
// send-many/detail 한 번. 결과를 row[4](결과)·row[5](메시지ID)에 적음. 재시도 없음
function atSend_(msgs) {
  console.time('alimtalk send');
  var res = null, code = 0;
  try {
    res = UrlFetchApp.fetch(AT_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: atAuth_() },
      payload: JSON.stringify({ messages: msgs.map(function (x) { return x.m; }), allowDuplicates: true, showMessageList: true }) });
    code = res.getResponseCode();
  } catch (err) { code = -1; }
  console.timeEnd('alimtalk send');
  if (code !== 200) { msgs.forEach(function (x) { x.row[4] = code < 0 ? '실패 연결' : '실패 HTTP ' + code; }); console.error('alimtalk http ' + code); return; }
  var j = {}; try { j = JSON.parse(res.getContentText()) || {}; } catch (err) { j = {}; }
  // 응답 줄을 받는 번호 순서대로 맞춤(같은 번호가 여럿이면 앞에서부터)
  var done = [];
  function take(to) { to = pTel_(to); for (var i = 0; i < msgs.length; i++) if (!done[i] && pTel_(msgs[i].to) === to) { done[i] = 1; return msgs[i]; } return null; }
  (Array.isArray(j.failedMessageList) ? j.failedMessageList : []).forEach(function (f) {
    var x = take(f.to); if (x) x.row[4] = '실패 ' + String(f.statusCode || f.statusMessage || '').slice(0, 20); });
  var ml = j.messageList, arr = Array.isArray(ml) ? ml : (ml && typeof ml === 'object' ? Object.keys(ml).map(function (k) { var o = ml[k] || {}; if (!o.messageId) o.messageId = k; return o; }) : []);
  arr.forEach(function (m) {
    var x = take(m.to); if (!x) return;
    var ok = !m.statusCode || String(m.statusCode) === '2000' || /^[23]/.test(String(m.statusCode));
    x.row[4] = ok ? (x.test ? '시험' : '성공') : '실패 ' + String(m.statusCode).slice(0, 20);
    x.row[5] = String(m.messageId || '').slice(0, 40);
  });
  msgs.forEach(function (x, i) { if (!done[i]) x.row[4] = (x.test ? '시험' : '접수') + '(결과 없음)'; });   // 그룹은 받았는데 줄 결과가 안 온 경우
}

/* 편집기에서: 「주간테스트」 탭의 그 날(·그 시험) 줄 학생 보호자에게 성적 알림. 예) alimtalkTests('2026-12-05', '통합과학 3회')
 * 같은 학생·같은 날·같은 시험은 한 번만(발송 탭). 시험을 비우면 그 날 줄 전부 */
function alimtalkTests(day, exam) {
  day = String(day || ''); exam = String(exam || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { console.log('날짜를 2026-12-05 꼴로 주세요'); return 0; }
  var names = {}; pRowsT_('학생').forEach(function (r) { if (r['상태'] !== '퇴원') names[r['학생코드']] = String(r['표시이름'] || ''); });
  var n = 0, wait = 0;
  pRowsT_('주간테스트').forEach(function (r) {
    if (pDay_(r['날짜']) !== day || (exam && String(r['시험']).trim() !== exam) || names[r['학생코드']] === undefined) return;
    if (!tTestShown_(r)) { wait++; return; }                          // 12-23 확인 대기 점수는 알림도 안 나감
    if (r['점수'] === T_ABSENT) return;                                // 결시는 점수가 없음
    var sc = String(r['점수']) + (r['만점'] ? ' / ' + r['만점'] : '') + '점';
    atQueue_(r['학생코드'], '성적', atTelOf_(r['학생코드']), { 학생: names[r['학생코드']], 시험: String(r['시험'] || ''), 점수: sc, 날짜: atDayLabel_(day) }, day + '|' + String(r['시험'] || ''));
    n++;
  });
  atFlush_();
  console.log('성적 알림 ' + n + '명 모음(이미 보낸 학생은 빠짐)' + (wait ? ' · 확인 대기라 뺀 줄 ' + wait + '개' : ''));
  return n;
}
/* 정산에서 부름: 수강료 청구 · 입금 확인. amount = 숫자(원), due = '12월 10일' 같은 글자 */
function alimtalkBill(code, amount, due) {
  var r = pRowsT_('학생').filter(function (x) { return String(x['학생코드']) === String(code); })[0];
  if (!r) { console.log('학생코드 없음'); return false; }
  atQueue_(code, '청구', r['보호자번호'], { 학생: String(r['표시이름'] || ''), 금액: atWon_(amount), 기한: String(due || '') }, tToday_());
  if (!P_REQ.on) atFlush_();
  return true;
}
function alimtalkPaid(code, amount) {
  var r = pRowsT_('학생').filter(function (x) { return String(x['학생코드']) === String(code); })[0];
  if (!r) { console.log('학생코드 없음'); return false; }
  atQueue_(code, '입금', r['보호자번호'], { 학생: String(r['표시이름'] || ''), 금액: atWon_(amount), 날짜: atDayLabel_(tToday_()) }, tToday_());
  if (!P_REQ.on) atFlush_();
  return true;
}
/* ── 솔라피 목록 읽기(편집기용) — 경로·응답 꼴은 솔라피 공식 SDK(solapi-nodejs) 기준 ──
 *   채널: GET /kakao/v2/channels → { channelList: [{ channelId(= kakaoOptions.pfId), searchId, … }], nextKey }
 *   템플릿: GET /kakao/v2/templates → { templateList: [{ templateId, name, channelId, status: PENDING|INSPECTING|APPROVED|REJECTED }], nextKey }
 *   발신번호: GET /senderid/v1/numbers/active (SDK 에 없어 문서 기억 기준 — 안 되면 /senderid/v1/numbers 로 다시) — 꼴을 너그럽게 읽음
 * 로그엔 이름·개수·상태만. 키·번호·pfId·templateId 값은 찍지 않음. */
var AT_TPL_NAMES = { ABSENT: '결석 안내', LATE: '지각 안내', TEST: '주간 테스트 결과', BILL: '수강료 청구', PAID: '수강료 입금 확인', CONSULT: '상담 접수 확인' };
function atGet_(path) {
  var r = null;
  try { r = UrlFetchApp.fetch('https://api.solapi.com' + path, { method: 'get', headers: { Authorization: atAuth_() }, muteHttpExceptions: true }); }
  catch (err) { return { code: -1, body: null }; }
  var body = null; try { body = JSON.parse(r.getContentText()); } catch (err) { body = null; }
  return { code: r.getResponseCode(), body: body };
}
// 페이지 넘김(limit·startKey ← nextKey). keys = 목록 칸 이름 후보. 못 읽으면 unknown = 응답 키 이름들(값 없음)
function atList_(path, keys) {
  var out = [], start = '';
  for (var p = 0; p < 20; p++) {
    var res = atGet_(path + (path.indexOf('?') < 0 ? '?' : '&') + 'limit=100' + (start ? '&startKey=' + encodeURIComponent(start) : ''));
    if (res.code !== 200 || !res.body) return { ok: false, code: res.code, list: out };
    var b = res.body, arr = Array.isArray(b) ? b : null;
    for (var i = 0; !arr && i < keys.length; i++) if (Array.isArray(b[keys[i]])) arr = b[keys[i]];
    if (!arr && !Array.isArray(b)) Object.keys(b).forEach(function (k) { if (!arr && Array.isArray(b[k])) arr = b[k]; });
    if (!arr) return { ok: false, unknown: Object.keys(b).join(','), list: out };
    out = out.concat(arr);
    var next = Array.isArray(b) ? '' : String(b.nextKey || '');
    if (!next || next === start) break;
    start = next;
  }
  return { ok: true, list: out };
}
function atWhy_(r) { return r.unknown !== undefined ? '응답 꼴 모름: 키 ' + r.unknown : 'HTTP ' + r.code; }
function atNorm_(v) { return String(v || '').replace(/[\s@]/g, '').toLowerCase(); }
// 템플릿 여섯의 상태 { ABSENT: { st: '승인'|'검수 중(…)'|'반려'|'없음', id } }. pf 가 있으면 그 채널 것만
function atTplStatus_(pf) {
  var r = atList_('/kakao/v2/templates', ['templateList', 'templates', 'list']);
  if (!r.ok) return { err: '템플릿 목록 못 받음 (' + atWhy_(r) + ')' };
  var list = r.list.filter(function (t) { return t && (!pf || !t.channelId || String(t.channelId) === pf); }), out = {};
  Object.keys(AT_TPL_NAMES).forEach(function (k) {
    var want = atNorm_(AT_TPL_NAMES[k]);
    var c = list.filter(function (t) { return atNorm_(t.name).indexOf(want) >= 0; });
    var ok = c.filter(function (t) { return /APPROV/i.test(String(t.status || '')); });
    ok.sort(function (a, b) { return String(b.dateUpdated || b.dateCreated || '') < String(a.dateUpdated || a.dateCreated || '') ? -1 : 1; });
    if (ok.length) out[k] = { st: ok.length > 1 ? '승인(여럿 — 가장 최근 것)' : '승인', id: String(ok[0].templateId || '') };
    else if (c.some(function (t) { return /REJECT/i.test(String(t.status || '')); }) && !c.some(function (t) { return !/REJECT/i.test(String(t.status || '')); })) out[k] = { st: '반려', id: '' };
    else if (c.length) { var pend = c.filter(function (t) { return !/REJECT/i.test(String(t.status || '')); }); out[k] = { st: '검수 중(' + String((pend[0] || c[0]).status || '?').slice(0, 12) + ')', id: '' }; }
    else out[k] = { st: '없음', id: '' };
  });
  out.n = list.length;
  return out;
}
/* 편집기에서 인자 없이 한 번(템플릿이 더 승인되면 다시): 솔라피에서 pfId·템플릿 ID·발신번호를 찾아 스크립트 속성에 넣음 */
function alimtalkSetup() {
  if (!prop_('SOLAPI_KEY') || !prop_('SOLAPI_SECRET')) { console.log('SOLAPI_KEY · SOLAPI_SECRET 을 먼저 넣어 주세요'); return; }
  var props = PropertiesService.getScriptProperties();
  function put(k, v) { var old = prop_(k); if (old === v) console.log(k + ': 그대로'); else { props.setProperty(k, v); console.log(k + ': ' + (old ? '바뀜' : '넣음')); } }
  // (1) 카카오 채널 → pfId
  var ch = atList_('/kakao/v2/channels', ['channelList', 'channels', 'list']), pf = '';
  if (!ch.ok) console.log('채널 목록 못 받음 (' + atWhy_(ch) + ')');
  else {
    var want = atNorm_('더원수학과학학원');
    var hits = ch.list.filter(function (c) { return c && [c.searchId, c.name, c.channelName, c.profileName].some(function (x) { return atNorm_(x).indexOf(want) >= 0; }); });
    if (!hits.length && ch.list.length === 1) hits = ch.list;
    console.log('카카오 채널 ' + ch.list.length + '개 · 「더원수학과학학원」 맞는 것 ' + hits.length + '개');
    if (hits.length === 1) {
      pf = String(hits[0].channelId || hits[0].pfId || '');
      if (pf) put('SOLAPI_PFID', pf); else console.log('채널 ID 칸을 못 찾음: 키 ' + Object.keys(hits[0]).join(','));
    } else if (hits.length > 1) console.log('맞는 채널이 여럿 — SOLAPI_PFID 는 손으로');
  }
  pf = pf || prop_('SOLAPI_PFID') || '';
  // (2) 템플릿 → 승인된 것만 ALIMTALK_TPL_*
  var ts = atTplStatus_(pf);
  if (ts.err) console.log(ts.err);
  else {
    console.log('알림톡 템플릿 ' + ts.n + '개');
    Object.keys(AT_TPL_NAMES).forEach(function (k) {
      var s = ts[k], prop = 'ALIMTALK_TPL_' + k;
      if (s.id) { console.log(AT_TPL_NAMES[k] + ': ' + s.st); put(prop, s.id); }
      else console.log(AT_TPL_NAMES[k] + ': ' + s.st + (prop_(prop) ? ' (속성엔 이전 값 있음 — 그대로 둠)' : ''));
    });
  }
  // (3) 발신번호 → 활성 번호가 하나면 SOLAPI_FROM
  var sn = atList_('/senderid/v1/numbers/active', ['numberList', 'senderIdList', 'senderIds', 'list']);
  if (!sn.ok) sn = atList_('/senderid/v1/numbers', ['senderIdList', 'numberList', 'senderIds', 'list']);
  if (!sn.ok) console.log('발신번호 목록 못 받음 (' + atWhy_(sn) + ')');
  else {
    var nums = [];
    sn.list.forEach(function (x) {
      var n = typeof x === 'string' || typeof x === 'number' ? String(x) : String((x && (x.phoneNumber || x.number || x.senderId)) || '');
      var st = typeof x === 'object' && x ? String(x.status || x.state || '') : '';
      if (n && (!st || /ACTIVE|APPROV|DONE|COMPLETE/i.test(st))) { n = n.replace(/\D/g, ''); if (n && nums.indexOf(n) < 0) nums.push(n); }
    });
    var cur = String(prop_('SOLAPI_FROM') || '').replace(/\D/g, '');
    if (!nums.length) console.log('발신번호 없음(활성 번호가 아직 없음)');
    else if (nums.length === 1) put('SOLAPI_FROM', nums[0]);
    else if (cur && nums.indexOf(cur) >= 0) console.log('SOLAPI_FROM: 그대로(활성 번호 ' + nums.length + '개 중 지금 값)');
    else console.log('활성 발신번호 ' + nums.length + '개 — SOLAPI_FROM 은 손으로');
  }
  console.log('끝 — alimtalkCheck() 로 전체 상태를 보세요');
}
/* 편집기에서: 설정 점검(값은 찍지 않음) + 템플릿 여섯 검수 상태 + kind 를 주면 시험 번호로 한 건(ALIMTALK_TEST_TO 와 ALIMTALK_ON=on 일 때만)
 * 예) alimtalkCheck() · alimtalkCheck('지각') — 솔라피 잔액이 적으니 시험 발송은 몇 건만 */
function alimtalkCheck(kind) {
  ['SOLAPI_KEY', 'SOLAPI_SECRET', 'SOLAPI_PFID', 'SOLAPI_FROM', 'ALIMTALK_ON', 'ALIMTALK_TEST_TO'].concat(Object.keys(AT_KINDS).map(function (k) { return AT_KINDS[k]; }))
    .forEach(function (k) { console.log(k + ': ' + (prop_(k) ? (k === 'ALIMTALK_ON' ? prop_(k) : '있음') : '없음')); });
  if (prop_('SOLAPI_KEY') && prop_('SOLAPI_SECRET')) {
    var ts = atTplStatus_(prop_('SOLAPI_PFID') || '');
    if (ts.err) console.log(ts.err);
    else Object.keys(AT_TPL_NAMES).forEach(function (k) {
      var p = prop_('ALIMTALK_TPL_' + k);
      console.log('템플릿 ' + AT_TPL_NAMES[k] + ': ' + ts[k].st + (ts[k].id ? (p === ts[k].id ? ' · 속성 맞음' : ' · 속성 다름 — alimtalkSetup() 다시') : ''));
    });
  }
  if (!kind) return;
  if (!prop_('ALIMTALK_TEST_TO')) { console.log('ALIMTALK_TEST_TO 가 없어 시험 발송은 안 함'); return; }
  var v = { 학생: '홍길동', 반: '시험 반', 날짜: atDayLabel_(tToday_()), 시험: '시험', 점수: '100 / 100점', 금액: '100,000원', 기한: '12월 10일', 종류: '수강 상담' };
  atQueue_('시험', kind, prop_('ALIMTALK_TEST_TO'), v, 'check' + Date.now());
  atFlush_();
}

/* ══ 학부모 화면 채우기 (12-04) — 공지 쓰기 · 면접 피드백 올리기/열기 · 주간 테스트 가져오기 ══════════════
 * 설계: 로컬 검수/_작업세션/학부모화면_채우기_설계.md
 * 공지·면접 피드백 쓰기 = notice.html (원장·실장 — 선생님 출석부 세션 tt_ 토큰 그대로). 액션 notice_* · fb_* (비밀번호 검사 앞, 서버가 역할 확인)
 * 면접 피드백 PDF: Drive 파일 링크·ID 를 붙이거나(그 파일을 이 스크립트 주인 계정이 열 수 있어야 함) PDF 를 바로 올림(속성 FEEDBACK_FOLDER_ID 폴더에 저장).
 *   학부모가 열 때(parent_file) 서버가 「그 학생 줄」의 파일만 DriveApp 으로 읽어 건넴 — 공유 링크를 만들지 않음, 파일 ID 는 화면에 안 감.
 * 로그: console.time 이름표만(이름·번호 없음). */
var N_BRANCH = ['전체', '울산', '부산'];
function staff_(action, b) {
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('staff ' + action);
  try {
    var me = tMe_((b || {}).token);
    if (!me) return { ok: false, error: 'session' };
    if (me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
    if (action === 'notice_list') return nList_();
    if (action === 'notice_save') return nSave_(b, me);
    if (action === 'notice_delete') return sDelete_('공지', '공지ID', b.id, 'n_delete');
    if (action === 'fb_list') return fbList_();
    if (action === 'fb_save') return fbSave_(b);
    if (action === 'fb_delete') return sDelete_('면접피드백', '피드백ID', b.id, 'fb_delete');
    return { ok: false, error: 'unknown action' };
  } finally { pFlush_(); console.timeEnd('staff ' + action); P_REQ.on = false; }
}
function sId_(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
// 탭 하나에서 ID 칸으로 줄 찾아 그 줄만 쓰기(없으면 붙임). vals = { 머리: 값 } — 글자는 ' 붙여 그대로
function sUpsert_(tab, idCol, id, vals) {
  var lock = LockService.getScriptLock();
  console.time('lock wait');
  var got = lock.tryLock(8000);
  console.timeEnd('lock wait');
  if (!got) return false;
  try {
    var sh = pSheet_(tab), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow(), at = 0;
    if (col[idCol] === undefined) return false;
    if (n > 1) { var ids = sh.getRange(2, col[idCol] + 1, n - 1, 1).getValues(); for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === id) { at = i + 2; break; } }
    var row = head.map(function (h) { var v = h === idCol ? id : vals[h]; return v === undefined ? '' : (typeof v === 'string' && v ? "'" + v : v); });
    if (at) { var old = sh.getRange(at, 1, 1, head.length).getValues()[0];
      row = row.map(function (v, i) { if (vals[head[i]] !== undefined || head[i] === idCol) return v; var o = old[i]; return typeof o === 'string' && o ? "'" + o : o; }); }
    console.time('write ' + tab);
    sh.getRange(at || n + 1, 1, 1, head.length).setValues([row]);
    console.timeEnd('write ' + tab);
    return true;
  } finally { lock.releaseLock(); }
}
function sDelete_(tab, idCol, id, logKind) {
  id = str_(id, 40);
  if (!/^[a-z]{1,2}[0-9a-z]{4,30}$/.test(id)) return { ok: false, error: 'bad' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, error: 'busy' };
  try {
    var sh = pSheet_(tab), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    if (n < 2 || col[idCol] === undefined) return { ok: false, error: 'not found' };
    var ids = sh.getRange(2, col[idCol] + 1, n - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === id) { sh.deleteRow(i + 2); pLog_(logKind); return { ok: true }; }
    return { ok: false, error: 'not found' };
  } finally { lock.releaseLock(); }
}
// 반 고르기 목록(학생 탭 반들, 재원) — 공지 반 칸에 그대로 씀
function sBans_() { var m = tClasses_(); return Object.keys(m).map(function (k) { return { ban: m[k].ban, n: m[k].n }; }).sort(function (a, c) { return a.ban.localeCompare(c.ban, 'ko'); }); }

/* ── 공지 ── */
function nList_() {
  var rows = pRowsT_('공지').filter(function (r) { return String(r['공지ID'] || '').trim(); }).map(function (r) {
    return { id: String(r['공지ID']), d: pDay_(r['날짜']), br: String(r['지점'] || '전체'), ban: String(r['반'] || ''), t: String(r['제목'] || ''), x: String(r['본문'] || ''),
             show: r['보임'] === '예', end: pDay_(r['끝날짜']) };
  });
  rows.sort(function (a, c) { return a.d < c.d ? 1 : a.d > c.d ? -1 : 0; });
  return { ok: true, rows: rows, bans: sBans_(), branches: N_BRANCH };
}
function nSave_(b, me) {
  var d = b.doc || {}, id = str_(d.id, 40);
  if (id && !/^n[0-9a-z]{4,30}$/.test(id)) return { ok: false, error: 'bad' };
  var t = str_(d.t, 100), x = str_(d.x, 3000), day = str_(d.d, 10), end = str_(d.end, 10);
  if (!t || !x) return { ok: false, error: 'missing' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = tToday_();
  if (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) return { ok: false, error: 'date' };
  var br = N_BRANCH.indexOf(d.br) >= 0 ? d.br : '전체', ban = str_(d.ban, 60);
  if (ban) { var m = tClasses_(), k = tBanKey_(ban); ban = m[k] ? m[k].ban : ban; }        // 학생 탭 반들 글자로 맞춤
  id = id || sId_('n');
  if (!sUpsert_('공지', '공지ID', id, { 날짜: day, 지점: br, 반: ban, 제목: t, 본문: x, 보임: d.show === false ? '아니오' : '예', 끝날짜: end })) return { ok: false, error: 'busy' };
  pLog_('n_save');
  return { ok: true, id: id };
}

/* ── 면접 피드백 ── */
function fbList_() {
  var st = pRowsT_('학생'), names = {}, students = [];
  st.forEach(function (r) {
    var c = String(r['학생코드'] || ''); if (!c) return;
    names[c] = String(r['표시이름'] || '');
    if (r['상태'] !== '퇴원') students.push({ c: c, n: names[c], g: pGradeLabel_(r['학교'], r['학년']), br: String(r['지점'] || '') });
  });
  students.sort(function (a, c) { return a.n.localeCompare(c.n, 'ko'); });
  var rows = pRowsT_('면접피드백').filter(function (r) { return String(r['피드백ID'] || '').trim(); }).map(function (r) {
    return { id: String(r['피드백ID']), c: String(r['학생코드'] || ''), n: names[String(r['학생코드'] || '')] || '', d: pDay_(r['날짜']), no: String(r['회차'] || ''),
             t: String(r['제목'] || ''), x: String(r['요약'] || ''), file: !!String(r['파일ID'] || '').trim() };
  });
  rows.sort(function (a, c) { return a.d < c.d ? 1 : a.d > c.d ? -1 : 0; });
  return { ok: true, rows: rows, students: students, upload: !!prop_('FEEDBACK_FOLDER_ID') };
}
// 링크·ID 글자 → 파일 ID (드라이브 주소 /d/ID/ · ?id=ID · ID 그대로)
function fbFileId_(v) {
  v = String(v || '').trim();
  var m = v.match(/\/d\/([-\w]{20,})/) || v.match(/[?&]id=([-\w]{20,})/) || v.match(/^([-\w]{20,})$/);
  return m ? m[1] : '';
}
function fbSave_(b) {
  var d = b.doc || {}, id = str_(d.id, 40);
  if (id && !/^f[0-9a-z]{4,30}$/.test(id)) return { ok: false, error: 'bad' };
  var code = str_(d.c, 40), have = false;
  pRowsT_('학생').forEach(function (r) { if (String(r['학생코드']) === code) have = true; });
  if (!have) return { ok: false, error: 'student' };
  var vals = { 학생코드: code, 날짜: /^\d{4}-\d{2}-\d{2}$/.test(str_(d.d, 10)) ? str_(d.d, 10) : tToday_(), 회차: str_(d.no, 10), 제목: str_(d.t, 100), 요약: str_(d.x, 3000) };
  // 파일: ① 올린 PDF(b64) → FEEDBACK_FOLDER_ID 폴더에 저장 ② 드라이브 링크·ID → 열 수 있는지 확인 ③ 둘 다 없으면 파일 칸은 그대로(고칠 때) / 빈칸(새로)
  if (d.b64) {
    var folder = prop_('FEEDBACK_FOLDER_ID');
    if (!folder) return { ok: false, error: 'no_folder' };
    var bytes = null; try { bytes = Utilities.base64Decode(String(d.b64)); } catch (err) { bytes = null; }
    if (!bytes || bytes.length < 5 || bytes.length > 15 * 1024 * 1024) return { ok: false, error: 'file' };
    if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') return { ok: false, error: 'pdf' };
    console.time('drive upload');
    var f = DriveApp.getFolderById(folder).createFile(Utilities.newBlob(bytes, 'application/pdf', 'feedback_' + code + '_' + Date.now() + '.pdf'));
    console.timeEnd('drive upload');
    vals.파일ID = f.getId();
  } else if (d.link) {
    var fid = fbFileId_(d.link);
    if (!fid) return { ok: false, error: 'link' };
    try { console.time('drive check'); var ff = DriveApp.getFileById(fid); ff.getName(); console.timeEnd('drive check'); } catch (err) { return { ok: false, error: 'link' }; }
    vals.파일ID = fid;
  } else if (!id) vals.파일ID = '';
  id = id || sId_('f');
  if (!sUpsert_('면접피드백', '피드백ID', id, vals)) return { ok: false, error: 'busy' };
  pLog_('fb_save');
  return { ok: true, id: id };
}
// 학부모: 자기 학생 줄의 파일만. fk = 파일ID 해시 앞 16자(화면에 파일 ID 를 안 보냄)
function fbKey_(fid) { return pHash_('f:' + fid).slice(0, 16); }
function parentFile_(b) {
  var sess = pSessionGet_(b.token);
  if (!sess) return { ok: false, error: 'session' };
  var i = parseInt(b.pick, 10); if (!(i >= 0 && i < sess.s.length)) i = 0;
  var sc = sess.s[i], fk = str_(b.fk, 20), fid = '';
  if (pLinkedCodes_(sess.k).indexOf(sc) < 0) return { ok: false, error: 'session' };   // 12-23 연결이 끊겼거나 퇴원
  pRowsT_('면접피드백').forEach(function (r) { var f = String(r['파일ID'] || '').trim(); if (!fid && f && r['학생코드'] === sc && fbKey_(f) === fk) fid = f; });
  if (!fid) return { ok: false, error: 'gone' };
  try {
    console.time('drive read');
    var blob = DriveApp.getFileById(fid).getBlob();
    console.timeEnd('drive read');
    var bytes = blob.getBytes();
    if (bytes.length > 20 * 1024 * 1024) return { ok: false, error: 'big' };
    pLog_('p_file');
    return { ok: true, mime: blob.getContentType() || 'application/pdf', name: '면접피드백.pdf', b64: Utilities.base64Encode(bytes) };
  } catch (err) { console.error('drive read'); return { ok: false, error: 'file' }; }
}

/* ── 주간 테스트 가져오기(편집기) ──
 * 「주간테스트_가져오기」 탭: 머리 = 이름 · 학교 · 학생코드(선택) · 날짜 · 회차 · 시험 · 반 · 점수 · 만점 · 틀린단원
 *   (PC 의 검수/_작업세션/주간테스트_옮기기.py 가 학원관리 db integ_* 에서 만든 TSV 를 붙임)
 * 학생코드가 비면 이름(띄어쓰기 무시)+학교(너그럽게)로 학생 탭에서 딱 한 명일 때만 맞춤.
 * 「주간테스트」 탭에 (학생코드·시험·회차) 로 덮거나 붙이고, 그 (시험·회차·반) 묶음의 반평균·등수·인원을 다시 셈(자기 아이 등수만 화면에 감).
 * 끝나면 가져오기 탭을 비움(이름이 든 원문). 알림톡 성적 알림은 따로 alimtalkTests(날짜, 시험). */
var TEST_IMPORT_HEAD = ['이름', '학교', '학생코드', '날짜', '회차', '시험', '반', '점수', '만점', '틀린단원'];
function testImportTab_() {   // 12-07: 없으면 머리줄째 만듦(있으면 그대로)
  var ss = pBook_(), sh = ss.getSheetByName('주간테스트_가져오기');
  if (sh) return sh;
  sh = ss.insertSheet('주간테스트_가져오기');
  sh.getRange(1, 1, 1, TEST_IMPORT_HEAD.length).setValues([TEST_IMPORT_HEAD]).setFontWeight('bold');
  console.log('「주간테스트_가져오기」 탭을 만들었습니다 — 2줄부터 TSV 를 붙여 넣고 testImport() 를 돌리세요');
  return sh;
}
function testImport() {
  var raw = testImportTab_();
  if (raw.getLastRow() < 2) { console.log('주간테스트_가져오기 탭이 비어 있습니다'); return 0; }
  var src = pRows_(raw), stu = pRows_(pSheet_('학생')), byName = {};
  stu.forEach(function (r) { if (r['상태'] === '퇴원') return; var k = pName_(r['표시이름']); (byName[k] = byName[k] || []).push(r); });
  var sh = pSheet_('주간테스트'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
  if (col['반'] === undefined) { console.log('주간테스트 탭에 「반」 머리가 없습니다 — parentSetup() 을 먼저'); return 0; }
  var vals = n > 1 ? sh.getRange(2, 1, n - 1, head.length).getValues() : [];
  var key = function (code, ex, no) { return code + '|' + String(ex).trim() + '|' + String(no).trim(); }, at = {};
  vals.forEach(function (v, i) { at[key(String(v[col['학생코드']]).trim(), v[col['시험']], v[col['회차']])] = i; });
  // 12-23 선생님 화면이 넣은 줄(「공개」 칸이 참)이 있는 학생·시험·회차는 반까지 맞을 때만 덮음 — 이름·회차가 같은 다른 반 점수를 빼앗지 않게. 옛 줄만 있으면 지금처럼
  var own = {};
  if (col['공개'] !== undefined) vals.forEach(function (v) { if (String(v[col['공개']] || '').trim()) own[key(String(v[col['학생코드']]).trim(), v[col['시험']], v[col['회차']])] = 1; });
  vals.forEach(function (v, i) { var k0 = key(String(v[col['학생코드']]).trim(), v[col['시험']], v[col['회차']]); if (own[k0]) at[k0 + '|' + tBanKey_(v[col['반']])] = i; });
  // 01-02 PC 에서 채점해 넣은 점수도 확인 뒤 공개: 값이 바뀐 묶음만 「대기」(같은 것을 다시 넣으면 공개가 안 풀림)
  var members = function (g) { return vals.filter(function (v) { return String(v[col['시험']]).trim() + '|' + String(v[col['회차']]).trim() + '|' + String(v[col['반']]).trim() === g; }); };
  var sig = function (g) { return members(g).map(function (v) { return [v[col['학생코드']], pDay_(v[col['날짜']]), v[col['점수']], v[col['만점']], v[col['틀린단원']]].join('~'); }).sort().join('|'); }, sigs = {};
  vals.forEach(function (v) { var g = [v[col['시험']], v[col['회차']], v[col['반']]].map(function (z) { return String(z).trim(); }).join('|'); if (sigs[g] === undefined) sigs[g] = sig(g); });
  var put = 0, miss = 0, groups = {};
  src.forEach(function (x) {
    var code = String(x['학생코드'] || '').trim();
    if (!code) {
      var c = (byName[pName_(x['이름'])] || []).filter(function (r) { return !x['학교'] || pSchool_(r['학교']) === pSchool_(x['학교']); });
      if (c.length !== 1) { miss++; return; }
      code = String(c[0]['학생코드']);
    }
    var ex = String(x['시험'] || '').trim(), no = String(x['회차'] || '').trim(), sc = Number(x['점수']);
    if (!ex || isNaN(sc)) { miss++; return; }
    var row = head.map(function () { return ''; }), k = key(code, ex, no);
    if (own[k]) k += '|' + tBanKey_(x['반']);
    if (at[k] !== undefined) row = vals[at[k]];
    row[col['학생코드']] = code; row[col['날짜']] = pDay_(x['날짜']); row[col['회차']] = no; row[col['시험']] = ex; row[col['반']] = String(x['반'] || '').trim();
    row[col['점수']] = sc; row[col['만점']] = Number(x['만점']) || ''; row[col['틀린단원']] = String(x['틀린단원'] || '');
    if (at[k] === undefined) { at[k] = vals.length; vals.push(row); } else vals[at[k]] = row;
    groups[ex + '|' + no + '|' + row[col['반']]] = 1; put++;
  });
  // 묶음마다 반평균·등수·인원 다시 셈
  Object.keys(groups).forEach(function (g) {
    var mem = vals.filter(function (v) { return String(v[col['시험']]).trim() + '|' + String(v[col['회차']]).trim() + '|' + String(v[col['반']]).trim() === g && v[col['점수']] !== '' && !isNaN(Number(v[col['점수']])); });
    tTestStat_(mem, col);                                              // 12-23 선생님 화면 저장(tTestSave_)과 한 함수
    if (T_TEST_OPEN !== 'now' && col['공개'] !== undefined && sig(g) !== sigs[g]) members(g).forEach(function (v) { var t = { 공개: T_TEST_HOLD, 넣은사람: 'PC 채점', 넣은시각: tTestNow_(), 확인한사람: '', 확인한시각: '' };
      Object.keys(t).forEach(function (h) { if (col[h] !== undefined) v[col[h]] = t[h]; }); });
  });
  var out = vals.map(function (v) { return tTestCells_(v, head); });
  if (out.length) sh.getRange(2, 1, out.length, head.length).setValues(out);
  raw.getRange(2, 1, raw.getLastRow() - 1, Math.max(1, raw.getLastColumn())).clearContent();
  console.log('주간 테스트 ' + put + '줄 넣음 · 못 맞춘 줄 ' + miss + '개 · 묶음 ' + Object.keys(groups).length + '개 평균·등수 다시 셈 · 가져오기 탭 비움');
  return put;
}

/* 편집기에서만: 출결 탭의 빈 줄(덮어쓰기로 비운 줄)을 지움 — 손님 없는 시간에 */
function attendCompact() {
  var sh = pSheet_('출결'), n = sh.getLastRow(), w = Math.max(1, sh.getLastColumn());
  if (n < 2) return 0;
  var vals = sh.getRange(2, 1, n - 1, w).getValues();
  // 다시 쓸 때: 글자 날짜(2026-12-03)는 글자 그대로, = + - @ 로 시작하는 글자는 수식이 안 되게
  var keep = vals.filter(function (v) { return v.some(function (x) { return String(x) !== ''; }); })
                 .map(function (v) { return v.map(function (x) { return typeof x !== 'string' ? x : (/^\d{4}-\d{2}-\d{2}$/.test(x) ? "'" + x : cell_(x)); }); });
  if (keep.length === vals.length) { console.log('빈 줄 없음'); return 0; }
  sh.getRange(2, 1, n - 1, w).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, w).setValues(keep);
  console.log('빈 줄 ' + (vals.length - keep.length) + '개 지움');
  return vals.length - keep.length;
}

/* ── 점검 중 · 학생코드 바꾸기 (12-04) ─────────────────────────
 * 점검: 스크립트 속성 MAINT=on 이면 학부모용 시트에 쓰는 요청은 모두 「잠시 점검 중」(error 'maint').
 *   읽기(parent_data·teacher_boot·fee_load·consult_list 등)는 그대로. 상담 신청(apply)·후기·관리 화면 접수 시트는 다른 시트라 그대로.
 *   parent_login 도 멈춤 — 카카오 번호가 맞으면 연결 줄을 새로 쓰기 때문(이미 로그인한 학부모는 계속 봄).
 *   편집기에서 maintSet('on') / maintSet('off') 로 켜고 끔(또는 스크립트 속성에 직접).
 * 바꾸기: 편집기에서 codeRemap() — 「코드_바꿈」 탭(머리 옛코드 · 새코드, 이름 없음)대로 학생코드를 한 번에 바꿈.
 *   codeRemap('back') = 새 → 옛(되돌리기). 같은 방향으로 두 번 돌려도 이미 바뀐 칸은 그대로(두 번째는 0개).
 *   MAINT=on 일 때만 돎. 로그에는 탭별 줄 수·바꾼 수·표에 없는 코드 수만(이름·코드 원문 없음). 바꿈 탭은 지우지 않음(되돌리기에 씀). */
var MAINT_WRITES = { parent_login: 1, parent_register: 1, teacher_apply: 1, teacher_save: 1, teacher_test_save: 1, teacher_test_open: 1, teacher_test_none: 1, consult_save: 1, consult_delete: 1,
  fee_save: 1, fee_bill: 1, fee_pay: 1, fee_refund: 1, fee_pay_many: 1, fee_close: 1, fee_adjust: 1, fee_absent: 1, fee_pay_undo: 1, fee_ask_do: 1, adm_teacher_set: 1,
  vod_apply: 1, vod_agree: 1, vod_open: 1, vod_beat: 1, vod_close: 1, vod_acc_set: 1, vod_up_start: 1, vod_up_check: 1, vod_set: 1,   // 수업 영상
  notice_save: 1, notice_delete: 1, fb_save: 1, fb_delete: 1, tadmin_update: 1,
  member_login: 1, member_apply: 1, madmin_update: 1, madmin_act_save: 1, madmin_prog_add: 1, madmin_db_sync: 1, madmin_promo_off: 1, madmin_promo_send: 1,   // 12-22 입시 자료실
  out_order: 1, out_cancel: 1, out_review: 1, out_pull: 1, out_done: 1, out_catalog_put: 1 };   // 12-15 자료 출력(out_beat·읽기는 그대로)
var MAINT_MSG = '잠시 점검 중입니다. 조금 뒤 다시 해 주세요.';
function maintOn_() { return String(prop_('MAINT') || '').trim().toLowerCase() === 'on'; }
function maintSet(v) {
  var on = String(v || '').toLowerCase() === 'on';
  if (on) PropertiesService.getScriptProperties().setProperty('MAINT', 'on'); else PropertiesService.getScriptProperties().deleteProperty('MAINT');
  console.log('MAINT ' + (on ? 'on — 쓰기 멈춤' : 'off — 쓰기 풂'));
  return on;
}
var CR_TAB = '코드_바꿈';
var CR_PLAIN = ['학생', '연결', '주간테스트', '출결', '면접피드백', '발송', '영상_계정', '영상_보기기록', '영상_본자리', '영상_동의'];          // 「학생코드」 칸을 바꾸는 탭
var CR_DOC = ['정산_등록', '정산_청구', '정산_회차', '정산_마감', '정산_강사', '정산_달력', '정산_학생', '정산_결제선생', '정산_별칭'];   // ID·자료(JSON) 안의 학생 열쇠를 바꾸는 탭(정산_기록은 지난 글이라 그대로) · 12-04 정산_학생(ID = 학생코드) 더함
var CR_NEW = /^S[2-9A-HJ-NP-Z]{8}$/;
// 바꿈 표 읽기 → {fwd: 옛→새, back: 새→옛} 또는 {err}
function crTable_() {
  var sh = pBook_().getSheetByName(CR_TAB);
  if (!sh || sh.getLastRow() < 2) return { err: CR_TAB + ' 탭이 없거나 비어 있음' };
  var head = pHead_(sh), io = head.indexOf('옛코드'), in_ = head.indexOf('새코드');
  if (io < 0 || in_ < 0) { io = 0; in_ = 1; }
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(2, head.length)).getValues(), fwd = {}, back = {}, bad = 0, dupO = 0, dupN = 0, fmt = 0, n = 0;
  vals.forEach(function (r) {
    var o = String(r[io] || '').trim(), w = String(r[in_] || '').trim();
    if (!o && !w) return;
    if (!o || !w) { bad++; return; }
    if (!CR_NEW.test(w)) fmt++;
    if (fwd[o] !== undefined) dupO++; if (back[w] !== undefined) dupN++;
    fwd[o] = w; back[w] = o; n++;
  });
  var cross = Object.keys(fwd).filter(function (o) { return back[o] !== undefined; }).length;   // 옛 코드가 새 코드 칸에도 있으면 꼬임
  if (bad || dupO || dupN || fmt || cross || !n) return { err: '바꿈 표 확인: 줄 ' + n + ' · 한 칸만 빈 줄 ' + bad + ' · 옛 겹침 ' + dupO + ' · 새 겹침 ' + dupN + ' · 새 꼴 틀림 ' + fmt + ' · 옛=새 ' + cross };
  return { fwd: fwd, back: back, n: n };
}
function crStr_(s, M) {
  if (M[s] !== undefined) return M[s];
  var i = s.indexOf('_');
  return (i > 0 && M[s.slice(0, i)] !== undefined) ? M[s.slice(0, i)] + s.slice(i) : s;   // 줄 ID <열쇠>_e… · _c… · _r…
}
function crWalk_(v, M) {
  if (typeof v === 'string') return crStr_(v, M);
  if (Array.isArray(v)) return v.map(function (x) { return crWalk_(x, M); });
  if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[crStr_(k, M)] = crWalk_(v[k], M); }); return o; }
  return v;
}
// 연결 탭 점검: 줄 수 · 「사용」 줄 수 · 「사용」이면서 학생 탭에 있는 코드(살아 있는 연결) 수
function crLinks_() {
  var live = {}; pRows_(pSheet_('학생')).forEach(function (r) { if (r['학생코드']) live[String(r['학생코드'])] = 1; });
  var rows = pRows_(pSheet_('연결')), use = rows.filter(function (r) { return r['상태'] === '사용'; });
  return { 줄: rows.length, 사용: use.length, 이어짐: use.filter(function (r) { return live[String(r['학생코드'])]; }).length };
}
// 한 탭의 한 칸(또는 ID·자료 두 칸)을 바꿈. 읽기만 하려면 dry=true. 돌려줌 {줄, 바꿈, 남은옛, 이미새, 모름}
function crTab_(tab, M, other, dry) {
  var ss = pBook_(), sh = ss.getSheetByName(tab), res = { 탭: tab, 줄: 0, 바꿈: 0, 남은옛: 0, 이미새: 0, 모름: 0 };
  if (!sh || sh.getLastRow() < 2) return res;
  var head = pHead_(sh), n = sh.getLastRow() - 1;
  res.줄 = n;
  var key = function (s) { var i = s.indexOf('_'); return i > 0 ? s.slice(0, i) : s; };
  var tally = function (s, isId) {   // 바꾸기 전 값 s 를 셈
    if (!s) return; var k = isId ? key(s) : s;
    if (M[k] !== undefined) res.남은옛++; else if (other[k] !== undefined) res.이미새++; else if (!/^신청:/.test(k)) res.모름++;
  };
  if (CR_DOC.indexOf(tab) < 0) {
    var c = head.indexOf('학생코드'); if (c < 0) return res;
    var rg = sh.getRange(2, c + 1, n, 1), vals = rg.getValues(), ch = 0;
    var out = vals.map(function (r) {
      var v = r[0]; if (typeof v !== 'string' || v === '') return [v];
      var s = v.trim(); tally(s, false);
      var w = M[s] !== undefined ? M[s] : s; if (w !== s) ch++;
      return ["'" + w];
    });
    res.바꿈 = ch;
    if (ch && !dry) rg.setValues(out);
    return res;
  }
  var ci = head.indexOf('ID'), cd = head.indexOf('자료'); if (ci < 0 || cd < 0) return res;
  var ids = sh.getRange(2, ci + 1, n, 1).getValues(), docs = sh.getRange(2, cd + 1, n, 1).getValues(), ch2 = 0, oi = [], od = [];
  var person = tab === '정산_등록' || tab === '정산_청구' || tab === '정산_학생';
  for (var i = 0; i < n; i++) {
    var id = String(ids[i][0] || '').trim(), raw = String(docs[i][0] || ''), nid = id, nraw = raw;
    if (person) tally(id, true);
    if (id) nid = crStr_(id, M);
    if (raw) { try { var d = JSON.parse(raw), nd = crWalk_(d, M), s2 = JSON.stringify(nd); if (s2 !== JSON.stringify(d)) nraw = s2; } catch (err) { /* JSON 아닌 칸은 그대로 */ } }
    if (nid !== id || nraw !== raw) ch2++;
    oi.push([typeof ids[i][0] === 'string' && ids[i][0] !== '' ? "'" + nid : ids[i][0]]);
    od.push([typeof docs[i][0] === 'string' && docs[i][0] !== '' ? "'" + nraw : docs[i][0]]);
  }
  res.바꿈 = ch2;
  if (ch2 && !dry) { sh.getRange(2, ci + 1, n, 1).setValues(oi); sh.getRange(2, cd + 1, n, 1).setValues(od); }
  return res;
}
// 편집기에서: codeRemap() 옛→새 · codeRemap('back') 새→옛 · codeRemap('check') 바꾸지 않고 셈만
function codeRemap(dir) {
  dir = String(dir || 'fwd');
  var check = dir === 'check';
  if (!check && !maintOn_()) { console.log('MAINT 가 on 이 아님 — maintSet(\'on\') 먼저'); return { ok: false, error: 'maint_off' }; }
  var T = crTable_();
  if (T.err) { console.log(T.err); return { ok: false, error: T.err }; }
  var M = dir === 'back' ? T.back : T.fwd, other = dir === 'back' ? T.fwd : T.back;
  var lock = LockService.getScriptLock();
  if (!check && !lock.tryLock(30000)) { console.log('잠금 못 잡음 — 잠시 뒤 다시'); return { ok: false, error: 'busy' }; }
  try {
    var before = crLinks_(), tabs = [];
    console.log('바꿈 표 ' + T.n + '줄 · 방향 ' + (dir === 'back' ? '새→옛' : '옛→새') + (check ? ' (셈만)' : ''));
    console.log('연결 전: 줄 ' + before.줄 + ' · 사용 ' + before.사용 + ' · 이어짐 ' + before.이어짐);
    CR_PLAIN.concat(CR_DOC).forEach(function (tab) {
      var r = crTab_(tab, M, other, check); tabs.push(r);
      console.log(tab + ': 줄 ' + r.줄 + ' · 바꿈 ' + r.바꿈 + ' · (전) 옛 ' + r.남은옛 + ' · 이미 새 ' + r.이미새 + ' · 표에 없음 ' + r.모름);
    });
    if (!check) SpreadsheetApp.flush();
    var after = crLinks_();
    console.log('연결 뒤: 줄 ' + after.줄 + ' · 사용 ' + after.사용 + ' · 이어짐 ' + after.이어짐 +
                (after.줄 === before.줄 && after.사용 === before.사용 && after.이어짐 === before.이어짐 ? ' — 같음' : ' — ★ 다름: 되돌리기 검토'));
    if (!check) { try { fViews_(); console.log('보기_ 탭 다시 만듦'); } catch (err) { console.error('fee views remap'); } }   // 12-05 보기_ 탭은 remap 대상 아님 — 원본에서 다시
    if (!check) pLog_('code_remap_' + (dir === 'back' ? 'back' : 'fwd'));
    return { ok: true, dir: dir, n: T.n, before: before, after: after, tabs: tabs };
  } finally { if (!check) lock.releaseLock(); }
}

/* ══ 관리 바로가기 (teacher.html · admin.html 「관리 바로가기」) — 12-04 원장님 「관리자 페이지에서 한번에」 ═══════════
 * 원장·실장 출석부 세션(tt_ 토큰)일 때만 구글 시트·스크립트·계정에 묶인 주소를 돌려줌. 홈페이지 화면·공개 설문·일반 콘솔 주소는 화면(js/adminlinks.js)에.
 * ID 는 코드·HTML 에 적지 않음 — 스크립트 속성과 ScriptApp.getScriptId() 로 그 자리에서 주소를 만듦. 로그엔 이름표만(ID·주소 없음).
 * 속성(없으면 그 칸은 「주소 넣을 자리」로 감):
 *   SHEET_ID · PARENT_SHEET_ID (이미 씀) · KAKAO_CHANNEL_BUSAN (이미 씀, 있으면 부산 채널도)
 *   KAKAO_APP_ID    카카오 개발자 앱 번호(숫자) — 없으면 화면의 일반 콘솔 주소만
 *   SEMINAR_LINKS   설명회 신청 설문 편집·응답 시트 주소. 한 줄에 「이름|https://…」 (예: 12/1 응답 시트|https://docs.google.com/spreadsheets/d/…/edit)
 * 응답: { ok, links: [{ g: 'google'|'seminar'|'ext', t: 이름, u: 주소 또는 '', miss: 비었을 때 속성 이름, n: 덧말 }] } */
var ADMIN_GITHUB = 'https://github.com/theonescimath-web/theone-site';
function adminLinks_(b) {
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('admin_links');
  try {
    var me = tMe_((b || {}).token);
    if (!me) return { ok: false, error: 'session' };
    if (me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
    return { ok: true, links: owner_(me) ? aLinks_() : [], wait: pRowsT_('회원신청').filter(function (r) { return r['상태'] === '기다림'; }).length };   // wait = 「학부모 신청 확인」 단추에 보일 수
  } finally { console.timeEnd('admin_links'); P_REQ.on = false; }
}
function aId_(v) { v = String(v || '').trim(); return /^[\w-]{10,}$/.test(v) ? v : ''; }
function aSheet_(t, k) { var id = aId_(prop_(k)); return id ? { g: 'google', t: t, u: 'https://docs.google.com/spreadsheets/d/' + id + '/edit' } : { g: 'google', t: t, u: '', miss: k }; }
function aLinks_() {
  var L = [aSheet_('「더원 홈페이지 접수」 시트', 'SHEET_ID'), aSheet_('「더원 학부모용」 시트', 'PARENT_SHEET_ID')];
  var sid = '';
  try { sid = aId_(ScriptApp.getScriptId()); } catch (err) { sid = ''; }
  if (sid) {
    var P = 'https://script.google.com/home/projects/' + sid;
    L.push({ g: 'google', t: 'Apps Script 편집기', u: P + '/edit' },
           { g: 'google', t: '실행 기록', u: P + '/executions' },
           { g: 'google', t: '배포 관리', u: P + '/edit', n: '편집기 오른쪽 위 「배포 → 배포 관리」' },
           { g: 'google', t: '트리거', u: P + '/triggers' },
           { g: 'google', t: '스크립트 속성', u: P + '/settings', n: '프로젝트 설정 맨 아래' });
  }
  var sem = String(prop_('SEMINAR_LINKS') || '').split(/\r?\n/), nsem = 0;
  sem.forEach(function (line) {
    var i = line.indexOf('|'); if (i < 1) return;
    var t = line.slice(0, i).trim().slice(0, 60), u = line.slice(i + 1).trim();
    if (t && /^https:\/\/[^\s"'<>]+$/.test(u) && nsem < 20) { L.push({ g: 'seminar', t: t, u: u }); nsem++; }
  });
  if (!nsem) L.push({ g: 'seminar', t: '설명회 설문 편집·응답 시트', u: '', miss: 'SEMINAR_LINKS' });
  L.push({ g: 'ext', t: '카카오 채널 관리자 (울산) · 채팅', u: 'https://business.kakao.com/' + P_CH_ULSAN + '/chats' });
  var bs = String(prop_('KAKAO_CHANNEL_BUSAN') || '').trim();
  if (/^_\w+$/.test(bs)) L.push({ g: 'ext', t: '카카오 채널 관리자 (부산) · 채팅', u: 'https://business.kakao.com/' + bs + '/chats' });
  var app = String(prop_('KAKAO_APP_ID') || '').trim();
  L.push(/^\d{3,12}$/.test(app) ? { g: 'ext', t: '카카오 개발자 — 더원 앱', u: 'https://developers.kakao.com/console/app/' + app }
                                : { g: 'ext', t: '카카오 개발자 — 더원 앱', u: '', miss: 'KAKAO_APP_ID' });
  L.push({ g: 'ext', t: 'GitHub 저장소 (홈페이지 파일)', u: ADMIN_GITHUB });
  return L;
}

/* ══ 선생님 자료 출력 (teacher.html 「자료 출력」) — 12-15 원장님 「선생님용 자료 출력 시스템 반영해서 시작하자」 ═══════════
 * 설계: 로컬 검수/_작업세션/홈페이지_정리_설계_1205_출력.md 4장 · …_원장님답_1618.md · 지침/작업지침/선생님_자료출력.md
 * 틀: 홈페이지 = 주문서, WIN PC = 공장. 이 서버는 주문을 쌓고(학부모용 시트 「출력주문」) PC 가 끌어가 만든 PDF 를 받아 둠.
 *   선생님(출석부 세션 tt_): out_catalog · out_order · out_list · out_cancel · out_file · out_review(원장·실장)
 *   PC(스크립트 속성 OUT_PC_KEY): out_pull · out_beat · out_done · out_catalog_put
 * 권한(서버가 진실, 요청마다 「선생님」 탭을 다시 읽음): 원장·실장 = 모든 과목 · 선생님·조교 = 「출력과목」 칸 과목만(비면 아무것도 못 뽑음).
 * 출처(원장님 Q308·Q312): 선생님 주문은 과학 = 족보+모의고사(pool 'JM') 고정 · 수학 = 일반고 학교 내신 기출. 화면엔 출처 고르기·출처 이름 없음.
 *   주문 json 에 who:'선생님' — PC 다리도 이 표시를 보고 같은 묶음만 허용(화면을 우회한 주문도 막힘).
 * 셈(관문 통과 수): 「출력색인」 탭 = PC 가 mkexam candidates() 로 센 수(의심·격리·풀 제외·old 뺌). 최대 = Σ(소단원마다 내림(수 ÷ 회차)) — mkexam capM.
 *   수학은 단원을 돌아가며 뽑으므로 내림(합 ÷ 회차). 수학은 난이도 칸 없음 · 원장·실장 확인을 거친 뒤 선생님에게 감(창구 결정 12-05).
 * 파일: PC 가 out_done 에 PDF 를 base64 로 실어 보냄 → 속성 OUT_FOLDER_ID 폴더에 저장 → out_file 이 주문 주인에게만 건넴(파일 ID 화면에 안 감). 20MB 아래 · 30일.
 *   선생님 = PDF 만 · 원장·실장 = 한글(hwpx)·정리표도.
 * 한도: 한 명 대기(접수+만드는 중) 3건 · 회차 10 · 객관식 40 · 서술형 30.
 * PC 꺼짐: 마지막 out_beat 3분 넘고 만드는 중 없음 → 「켜지면 차례대로」. 편집기 트리거 outSweep_run(10분마다)이 30분 넘게 꺼짐·15분 넘게 만드는 중·
 *   24시간 넘은 확인 대기를 원장님 메일로 한 번씩 알리고, 30일 지난 파일을 휴지통으로.
 * 로그: console.time 이름표만(이름·학생 없음). 기록 탭엔 종류·시각만. */
var OUT_SUBJ = [
  { k: '통합과학1', n: '통합과학1', c: '고1 공통', g: '과학' }, { k: '통합과학2', n: '통합과학2', c: '고1 공통', g: '과학' },
  { k: '물리학', n: '물리학', c: '고2 일반선택', g: '과학' }, { k: '화학', n: '화학', c: '고2 일반선택', g: '과학' },
  { k: '생명과학', n: '생명과학', c: '고2 일반선택', g: '과학' }, { k: '지구과학', n: '지구과학', c: '고2 일반선택', g: '과학' },
  { k: '역학과에너지', n: '역학과 에너지', c: '진로선택', g: '과학' }, { k: '전자기와양자', n: '전자기와 양자', c: '진로선택', g: '과학' },
  { k: '물질에너지', n: '물질과 에너지', c: '진로선택', g: '과학' }, { k: '화학반응', n: '화학 반응의 세계', c: '진로선택', g: '과학' },
  { k: '세포대사', n: '세포와 물질대사', c: '진로선택', g: '과학' }, { k: '유전', n: '생물의 유전', c: '진로선택', g: '과학' },
  { k: '지구시스템과학', n: '지구시스템과학', c: '진로선택', g: '과학' }, { k: '행성우주과학', n: '행성우주과학', c: '진로선택', g: '과학' },
  // 수학(Q309·Q312): 난이도 칸 없음(lv 0) · 원장·실장 확인 거침(check 1). 기하는 문항이 없어 뺌(색인에 0 이면 어차피 안 보임)
  { k: '공통수학1', n: '공통수학1', c: '고1', g: '수학', lv: 0, check: 1 }, { k: '공통수학2', n: '공통수학2', c: '고1', g: '수학', lv: 0, check: 1 },
  { k: '대수', n: '대수', c: '고2', g: '수학', lv: 0, check: 1 }, { k: '미적분Ⅰ', n: '미적분Ⅰ', c: '고2', g: '수학', lv: 0, check: 1 },
  { k: '확률과 통계', n: '확률과 통계', c: '고2', g: '수학', lv: 0, check: 1 }, { k: '미적분Ⅱ', n: '미적분Ⅱ', c: '고2~3', g: '수학', lv: 0, check: 1 }
];
var OUT_BY = {}; OUT_SUBJ.forEach(function (x, i) { x.i = i; if (x.lv === undefined) x.lv = 1; OUT_BY[x.k] = x; });
var OUT_POOL_SCI = 'JM';                                   // 족보 + 모의고사(학평·수능) — 원장님 Q308 ②
// 12-27 원장님 「시중 교재랑 EBS 원문 등도 다 나오게 … 굳이 자료 숨기지말고 일단 다 출력되게 하자」 — 출처를 보이고 고름. O = 고른 출처의 2017년 이전 문항도 넣기
// 옛 14칸 목록(출처 칸 없음)이 올라와 있으면 과학 = JM 한 덩어리, 수학 = G 로 봄(srcs 를 안 보냄 → PC 가 옛 방식으로 만듦)
var OUT_SRC = [{ k: 'J', n: '족보' }, { k: 'M', n: '모의고사(학평·모평·수능)' }, { k: 'D', n: '시중 교재' }, { k: 'X', n: 'EBS(수특·수완)' }, { k: 'G', n: '학교 기출' }, { k: 'JM', n: '족보 + 모의고사' }];
var OUT_SRC_BY = {}; OUT_SRC.forEach(function (x) { OUT_SRC_BY[x.k] = x; });
var OUT_LIM = { wait: 3, rounds: 10, mc: 40, sr: 30, topics: 400 };
var OUT_FILE_MAX = 20 * 1024 * 1024, OUT_UP_MAX = 34 * 1024 * 1024, OUT_KEEP_DAYS = 30;
var OUT_BEAT_OFF_MS = 3 * 60000, OUT_OFF_MAIL_MS = 30 * 60000, OUT_LONG_MS = 15 * 60000, OUT_LONG_MAX_MS = 40 * 60000, OUT_CHECK_MAIL_MS = 24 * 3600000;
var OUT_LIVE = { '접수': 1, '만드는 중': 1 };             // 한 명 대기 한도에 세는 상태
var OUT_ST = ['접수', '만드는 중', '원장확인대기', '다 됨', '못 만듦', '되돌림', '취소'];
var OUT_LAYOUT = { auto: 1, col1: 1, page1: 1 };
var OUT_CAT_CUT = 30000;
var OUT_CAT_TTL = 600;                                     // 색인 캐시 10분(out_catalog_put 이 바로 비움)

function outRoute_(action, b) {
  b = b || {};
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('out ' + action);
  try {
    // PC 쪽(열쇠) — 세션 없음
    if (action === 'out_pull' || action === 'out_beat' || action === 'out_done' || action === 'out_catalog_put') {
      if (!outKeyOk_(b.key)) { if (outOnce_('badkey_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMddHH'))) pLog_('o_pc_badkey'); return { ok: false, error: 'auth' }; }   // 기록은 한 시간 한 줄만
      if (action === 'out_beat') return outBeat_(b);
      if (action === 'out_pull') return outPull_(b);
      if (action === 'out_done') return outDone_(b);
      return outCatPut_(b);
    }
    var me = tMe_(b.token);
    if (!me) return { ok: false, error: 'session' };
    if (action === 'out_catalog') return outCatalog_(me);
    if (action === 'out_order') return outOrder_(b, me);
    if (action === 'out_list') return outList_(b, me);
    if (action === 'out_cancel') return outCancel_(b, me);
    if (action === 'out_file') return outFile_(b, me);
    if (action === 'out_review') return outReview_(b, me);
    return { ok: false, error: 'unknown action' };
  } finally { pFlush_(); console.timeEnd('out ' + action); P_REQ.on = false; }
}
// 열쇠 비교(길이 24 이상 · 글자마다 같은 시간)
function outKeyOk_(k) {
  var real = String(prop_('OUT_PC_KEY') || '');
  if (real.length < 24 || typeof k !== 'string' || k.length !== real.length) return false;
  var d = 0; for (var i = 0; i < real.length; i++) d |= real.charCodeAt(i) ^ k.charCodeAt(i);
  return d === 0;
}
// 이 사람이 뽑을 수 있는 과목(OUT_SUBJ 차례). 원장·실장 = 전부 · 선생님·조교 = 출력과목 칸(12-15 창구: 조교도 원장님이 과목을 붙이면 됨)
function outSubjOf_(me) {
  if (!me) return [];
  if (me.all) return OUT_SUBJ.slice();
  var mine = me.osubj || [];
  return OUT_SUBJ.filter(function (x) { return mine.indexOf(x.k) >= 0; });
}
function outBoss_(me) { return !!me && (me.role === '원장' || me.role === '실장'); }
function outNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function outInt_(v, lo, hi) { var n = Number(v); return (isFinite(n) && Math.floor(n) === n && n >= lo && n <= hi) ? n : null; }

/* ── 색인 ── 시트 「출력색인」 → { at, subj: { 과목키: [{ c: 소단원코드, s: 소단원, t: [{ c, t, m: [하,중,상], s: [하,중,상] }] }] } }
 * 캐시: 과목마다 'oc_<과목>_<조각>' + 'oc_at'(과목별 조각 수). 옛 판의 oc_at(ks 가 목록)은 버리고 다시 읽음. */
function outCatRead_() {
  var cache = CacheService.getScriptCache(), head = null;
  try { head = JSON.parse(cache.get('oc_at') || 'null'); } catch (err) { head = null; }
  if (head && head.ks && !Array.isArray(head.ks)) {                        // ks = { 과목: 조각 수 } · 조각이 하나라도 밀려났으면 시트에서 다시
    var keys = [], subj = {}, miss = false;
    Object.keys(head.ks).forEach(function (k) { for (var i = 0; i < head.ks[k]; i++) keys.push('oc_' + k + '_' + i); });
    var got = keys.length ? cache.getAll(keys) : {};
    Object.keys(head.ks).forEach(function (k) {
      var a = []; for (var i = 0; i < head.ks[k]; i++) { var v = got['oc_' + k + '_' + i]; if (!v) { miss = true; return; } a.push(v); }
      try { subj[k] = JSON.parse(a.join('')); } catch (err) { miss = true; }
    });
    if (!miss) return { at: head.at || '', subj: subj, bl: head.bl || {} };
  }
  console.time('read 출력색인');
  var rows = pRows_(pSheet_('출력색인'));
  console.timeEnd('read 출력색인');
  var subj = {}, at = '', secAt = {};
  var num = function (v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.floor(n) : 0; };
  rows.forEach(function (r) {
    var k = String(r['과목키'] || '').trim(); if (!OUT_BY[k]) return;
    var sc = String(r['소단원코드'] || '').trim(), tc = String(r['소주제코드'] || '').trim();
    if (!sc || !tc) return;
    var m = [num(r['객하']), num(r['객중']), num(r['객상'])], s = [num(r['서하']), num(r['서중']), num(r['서상'])];
    if (m[0] + m[1] + m[2] + s[0] + s[1] + s[2] === 0) return;            // 0 인 소주제는 안 보임(창구 결정 4)
    var L = subj[k] = subj[k] || [], key = k + '|' + sc, sec = secAt[key];
    if (!sec) { sec = secAt[key] = { c: sc, s: String(r['소단원'] || '').trim(), t: [] }; L.push(sec); }
    var src = String(r['출처'] || '').trim() || (OUT_BY[k].g === '수학' ? 'G' : 'JM'); if (!OUT_SRC_BY[src]) return;
    var xk = src + (Number(r['옛']) === 1 ? 'o' : ''), hit = null;
    sec.t.forEach(function (t) { if (t.c === tc) hit = t; });
    if (!hit) { hit = { c: tc, t: String(r['소주제'] || '').trim(), x: {} }; sec.t.push(hit); }
    if (!hit.x[xk]) hit.x[xk] = m.concat(s);                               // 같은 소주제·출처가 두 번이면 앞 것
    if (!at) at = r['갱신시각'] instanceof Date ? fmt_(r['갱신시각']) : String(r['갱신시각'] || '').trim();
  });
  var bl = {}; try { bl = JSON.parse(prop_('OUT_BLOCKED') || '{}') || {}; } catch (err) { bl = {}; }
  var ks = {};                                                             // 한 칸 100KB 라 30,000자(한글 3바이트 = 90KB)씩 나눔 · 과목마다 따로 넣고 oc_at 을 마지막에
  try {
    Object.keys(subj).forEach(function (k) {
      var v = JSON.stringify(subj[k]), put = {}, n = 0;
      for (var i = 0; i < v.length; i += OUT_CAT_CUT) put['oc_' + k + '_' + n++] = v.slice(i, i + OUT_CAT_CUT);
      ks[k] = n; cache.putAll(put, OUT_CAT_TTL + 60);
    });
    cache.put('oc_at', JSON.stringify({ at: at || '', ks: ks, bl: bl }), OUT_CAT_TTL);
  } catch (err) { console.error('cat cache'); }
  return { at: at || '', subj: subj, bl: bl };
}
// 고른 출처만 더한 [객하,객중,객상,서하,서중,서상]
function outCnt_(t, srcs, old) {
  var a = [0, 0, 0, 0, 0, 0];
  srcs.forEach(function (k) { [k].concat(old ? [k + 'o'] : []).forEach(function (q) { var v = t.x[q]; if (v) for (var i = 0; i < 6; i++) a[i] += v[i] || 0; }); });
  return a;
}
// 이 과목 색인에 실제로 있는 출처(OUT_SRC 차례)와 옛 문항이 있는지
function outSrcOf_(secs) {
  var has = {}, old = false;
  (secs || []).forEach(function (sec) { sec.t.forEach(function (t) { Object.keys(t.x).forEach(function (q) { if (q.slice(-1) === 'o') old = true; has[q.replace(/o$/, '')] = 1; }); }); });
  return { srcs: OUT_SRC.filter(function (x) { return has[x.k]; }).map(function (x) { return x.k; }), old: old };
}
function outDefSrc_(x, have) { return have.filter(function (k) { return x.g === '수학' ? k === 'G' : (k === 'J' || k === 'M' || k === 'JM'); }); }   // 출처를 안 보낸 옛 화면
function outCatDrop_() { try { CacheService.getScriptCache().remove('oc_at'); } catch (err) {} }   // 조각 수가 oc_at 에 있어 이것만 비우면 다시 읽음
function outSum_(a) { return (a[0] || 0) + (a[1] || 0) + (a[2] || 0); }
// 고른 소주제들 → 회차 R 기준 최대 { mc, sr } (과학 = 소단원마다 내림 합 · 수학 = 합의 내림)
function outMax_(subj, secs, R, srcs, old) {
  var mc = 0, sr = 0, am = 0, as = 0;
  secs.forEach(function (sec) {
    var m = 0, s = 0; sec.t.forEach(function (t) { var a = outCnt_(t, srcs, old); m += outSum_(a.slice(0, 3)); s += outSum_(a.slice(3)); });
    mc += Math.floor(m / R); sr += Math.floor(s / R); am += m; as += s;
  });
  if (OUT_BY[subj] && OUT_BY[subj].g === '수학') { mc = Math.floor(am / R); sr = Math.floor(as / R); }
  return { mc: mc, sr: sr };
}

/* ── PC 상태 ── out_beat 가 캐시에 { at(ms), doing, sync, sa } · 판정은 화면 말로
 * 12-27 sync = PC 가 새 문항을 넣는 중(그동안 가져간 주문도 기다림), sa = 마지막으로 sync 였던 때 → 「오래 걸림」은 그 뒤부터 셈 */
function outBeatRead_() { try { return JSON.parse(CacheService.getScriptCache().get('out_beat') || 'null') || {}; } catch (err) { return {}; } }
function outBeatPut_(doing, sync) {
  var now = Date.now(), old = outBeatRead_(), v = { at: now, doing: doing || '', sync: sync ? 1 : 0, sa: sync ? now : Number(old.sa) || 0 };
  CacheService.getScriptCache().put('out_beat', JSON.stringify(v), 21600);
}
function outLong_(start, v, now) {                                         // 15분 넘게 만드는 중인가 — 새 문항 넣느라 기다린 동안은 빼되, 모두 40분을 넘으면 무조건
  var el = now - start;
  return el > OUT_LONG_MS && (el > OUT_LONG_MAX_MS || now - Math.max(start, Number(v.sa) || 0) > OUT_LONG_MS);
}
function outPc_(rows) {
  var v = outBeatRead_(), now = Date.now(), last = Number(v.at) || 0;
  var sync = !!v.sync && now - last <= OUT_BEAT_OFF_MS;
  var making = (rows || []).filter(function (r) { return r['상태'] === '만드는 중'; });
  var long = making.some(function (r) { var t = r['시작'] instanceof Date ? r['시작'].getTime() : 0; return t && outLong_(t, v, now); });
  if (long) return { st: 'long', last: last, msg: '오래 걸리고 있어요 — 원장님께 알렸어요.' };
  if (making.length && sync) return { st: 'busy', last: last, sync: true, msg: '새 문항을 넣고 있어요. 끝나면 바로 만듭니다(15분쯤 걸릴 수 있어요).' };
  if (making.length) return { st: 'busy', last: last, msg: '만드는 중이에요.' };
  if (!last || now - last > OUT_BEAT_OFF_MS) return { st: 'off', last: last, msg: '출력 PC 가 꺼져 있어요. 주문은 받아 두었고, 켜지면 차례대로 만듭니다.' };
  if (sync) return { st: 'on', last: last, sync: true, msg: '새 문항을 넣고 있어요. 지금 주문하면 15분쯤 걸릴 수 있어요.' };
  return { st: 'on', last: last, msg: '출력 PC 가 켜져 있어요.' };
}
// 주문 하나 걸리는 시간 어림(초): 회차당 20초 + 40초(설계 1-3: 모의고사 평균 82초 · 10회 183초)
function outEta1_(req) { var R = 1; try { var q = JSON.parse(req || '{}'); R = Number((q.db || q.math || {}).rounds) || 1; } catch (err) {} return 40 + 20 * R; }

/* ── 고르는 화면 자료 ── */
function outCatalog_(me) {
  var mine = outSubjOf_(me);
  if (!mine.length) return { ok: true, need: true, me: { role: me.role, all: me.all }, subjects: [], lim: OUT_LIM };
  var cat = outCatRead_(), subjects = [];
  mine.forEach(function (x) {
    var secs = cat.subj[x.k]; if (!secs || !secs.length) return;          // 0 인 과목은 안 보임(기하 등)
    var hv = outSrcOf_(secs), def = outDefSrc_(x, hv.srcs);
    subjects.push({ k: x.k, n: x.n, c: x.c, g: x.g, lv: !!x.lv, check: !!x.check, bl: Number(cat.bl[x.k]) || 0, old: hv.old,
                    srcs: hv.srcs.map(function (k) { return { k: k, n: OUT_SRC_BY[k].n }; }),
                    secs: secs.map(function (sec) { return { c: sec.c, s: sec.s, t: sec.t.map(function (t) {
                      var a = outCnt_(t, def, false); return { c: t.c, t: t.t, x: t.x, m: a.slice(0, 3), s: a.slice(3) }; }) }; }) });   // m·s = 옛 화면(출처 칸 없는 판)이 읽는 칸
  });
  return { ok: true, need: false, me: { role: me.role, all: me.all }, subjects: subjects, at: cat.at, lim: OUT_LIM,
           files: outBoss_(me) ? 'all' : 'pdf' };
}

/* ── 주문 ── o = { subj, kind: 'unit'|'mock', rounds, mc, sr, t: [소주제코드…], layout, srcs: ['J','M','D','X','G'…], old: true|false }  (srcs 없으면 옛 화면 = 족보+모의고사 / 학교 기출) */
function outOrder_(b, me) {
  var o = b.o || {}, subj = str_(o.subj, 30), x = OUT_BY[subj];
  if (!x) return { ok: false, error: 'bad' };
  if (!outSubjOf_(me).some(function (y) { return y.k === subj; })) { pLog_('o_forbid'); return { ok: false, error: 'forbidden' }; }   // 화면을 우회한 주문 — 거절 + 기록
  var kind = o.kind === 'mock' ? 'mock' : 'unit';
  var R = kind === 'unit' ? 1 : outInt_(o.rounds, 2, OUT_LIM.rounds);
  var mc = outInt_(o.mc, 0, OUT_LIM.mc), sr = outInt_(o.sr, 0, OUT_LIM.sr);
  if (R === null || mc === null || sr === null) return { ok: false, error: 'range' };
  if (mc + sr < 1) return { ok: false, error: 'empty' };
  var layout = OUT_LAYOUT[o.layout] ? o.layout : 'auto';
  var want = {}; (Array.isArray(o.t) ? o.t.slice(0, OUT_LIM.topics) : []).forEach(function (c) { c = str_(c, 40); if (c) want[c] = 1; });
  var cat = outCatRead_(), secsAll = cat.subj[subj] || [], secs = [];
  secsAll.forEach(function (sec) {
    var t = sec.t.filter(function (y) { return want[y.c]; });
    if (t.length) secs.push({ c: sec.c, s: sec.s, t: t, all: t.length === sec.t.length });
  });
  var picked = secs.reduce(function (n, s) { return n + s.t.length; }, 0);
  if (picked !== Object.keys(want).length) return { ok: false, error: 'stale', message: '고른 단원 일부가 지금 색인에 없습니다. 화면을 새로 열어 주세요.' };
  if (!picked) return { ok: false, error: 'topics' };
  // 출처: 이 과목 색인에 있는 것만. 옛 14칸 색인의 'JM' 은 PC 에 srcs 를 안 보내 옛 방식으로
  var hv = outSrcOf_(secsAll), given = o.srcs !== undefined && o.srcs !== null, old = given && o.old === true;
  var srcs = given ? OUT_SRC.map(function (y) { return y.k; }).filter(function (k) { return Array.isArray(o.srcs) && o.srcs.indexOf(k) >= 0; }) : outDefSrc_(x, hv.srcs);
  if (given && (!Array.isArray(o.srcs) || !srcs.length || srcs.length !== o.srcs.length)) return { ok: false, error: 'src' };
  if (srcs.some(function (k) { return hv.srcs.indexOf(k) < 0; }) || (old && !hv.old)) return { ok: false, error: 'stale', message: '고른 출처 일부가 지금 색인에 없습니다. 화면을 새로 열어 주세요.' };
  var has = function (y) { return outCnt_(y, srcs, old).some(function (n) { return n > 0; }); };
  secs = secs.map(function (sec) {                                          // 고른 출처에 문항이 하나도 없는 소주제는 주문에서 뺌
    var t = sec.t.filter(has), full = secsAll.filter(function (y) { return y.c === sec.c; })[0].t.filter(has);
    return { c: sec.c, s: sec.s, t: t, all: t.length === full.length };   // 「(일부)」 는 선생님이 소주제를 골라 뺐을 때만(화면도 문항 없는 소주제를 빼고 보냄)
  }).filter(function (sec) { return sec.t.length; });
  if (!secs.length) return { ok: false, error: 'topics' };
  var mx = outMax_(subj, secs, R, srcs, old);
  if (mc > mx.mc || sr > mx.sr) return { ok: false, error: 'too_many', max: mx };
  // 한 명 대기 한도
  var rows = pRowsT_('출력주문'), who = me.k.slice(0, 16);
  if (rows.filter(function (r) { return r['선생님'] === who && OUT_LIVE[r['상태']]; }).length >= OUT_LIM.wait) return { ok: false, error: 'limit', max: OUT_LIM.wait };
  var id = sId_('o'), label = kind === 'unit' ? '단원평가' : '모의고사 ' + R + '회';
  var names = secs.map(function (s) { return x.g === '수학' ? s.t.map(function (t) { return t.t.replace(/^\d+\s*/, ''); }).join('·') : s.s.replace(/^\d+-\d+\s*/, '') + (s.all ? '' : '(일부)'); });
  var line = '[' + label + '][' + x.n + '] ' + names.slice(0, 2).join(' · ') + (names.length > 2 ? ' 외 ' + (names.length - 2) : '') +
             ' · 객관식' + mc + '+서술형' + sr + (R > 1 ? ' · ' + R + '회' : '') +
             ' · 출처 ' + srcs.map(function (k) { return OUT_SRC_BY[k].n.replace(/\(.*\)/, ''); }).join('·') + (old ? '(2017년 이전 포함)' : '') + ' — 홈페이지 주문(' + me.name + ')';
  var req = { ver: 1, src: false, layout: layout, line: line, who: '선생님', web: { id: id, role: me.role, name: me.name, subj: subj, kind: kind } };
  if (x.g === '수학') {
    req.tab = 'math';
    req.math = { units: [].concat.apply([], secs.map(function (s) { return s.t.map(function (t) { return x.k + ' > ' + s.s + ' > ' + t.t; }); })),
                 mode: 'exam', rounds: R, mc: mc, sr: sr, keys: null };
  } else {
    req.tab = 'db';
    req.db = { subj: x.k, name: x.n, mode: 'exam', pool: OUT_POOL_SCI, keys: null, legacy: false, rounds: R, mc: mc, sr: sr,
               secs: secs.map(function (s) { return { code: s.c, sec: s.s, topics: s.t.map(function (t) { return t.t; }) }; }) };
  }
  if (given && srcs.indexOf('JM') < 0) (req.db || req.math).srcs = srcs.concat(old ? ['O'] : []);   // 작업②와 맞춘 칸(12-27 주고받는꼴.md)
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(T_LOCK_MS)) return { ok: false, error: 'busy' };
  try {
    var sh = pSheet_('출력주문'), head = pHead_(sh);
    var live = pRows_(sh).filter(function (r) { return r['선생님'] === who && OUT_LIVE[r['상태']]; }).length;   // 잠금 안에서 다시 셈(동시 주문)
    if (live >= OUT_LIM.wait) return { ok: false, error: 'limit', max: OUT_LIM.wait };
    var v = { 주문ID: id, 접수시각: new Date(), 선생님: "'" + who, 이름: cell_(me.name), 역할: me.role, 과목: "'" + x.k, 종류: label, 요청글: cell_(line),
              요청: "'" + JSON.stringify(req), 학생코드들: '', 상태: '접수', 문항수: "'" + (mc + sr) * R + '/', 색인시각: "'" + (cat.at || '') };
    sh.getRange(sh.getLastRow() + 1, 1, 1, head.length).setValues([head.map(function (h) { return v[h] !== undefined ? v[h] : ''; })]);
  } finally { lock.releaseLock(); }
  pLog_('o_order');
  var ahead = rows.filter(function (r) { return r['상태'] === '접수'; }).length;
  return { ok: true, id: id, pos: ahead + 1, line: line };
}

/* ── 내 주문(원장·실장은 all 이면 전체) ── */
function outFiles_(r) { try { var a = JSON.parse(String(r['결과파일'] || '[]')); return Array.isArray(a) ? a : []; } catch (err) { return []; } }
// 선생님이 받을 수 있는 파일: PDF · 이름에 「선생님」이 든 정리표(md) — 원장 판 정리표(출처 칸 있음)는 다리가 잘못 올려도 선생님에게 안 감
function outTeacherOk_(f) { return f.t === 'pdf' || (f.t === 'md' && /선생님/.test(String(f.n || ''))); }
function outCanSee_(me, r) { return outBoss_(me) || r['선생님'] === me.k.slice(0, 16); }
function outTime_(v) { return v instanceof Date ? v.getTime() : 0; }
function outList_(b, me) {
  var rows = pRowsT_('출력주문').filter(function (r) { return String(r['주문ID'] || '').trim(); });
  var pc = outPc_(rows), beat = outBeatRead_(), boss = outBoss_(me), all = boss && b.all === true, who = me.k.slice(0, 16), now = Date.now();
  var queue = rows.filter(function (r) { return r['상태'] === '접수'; });
  var making = rows.filter(function (r) { return r['상태'] === '만드는 중'; });
  var base = making.reduce(function (s, r) { return s + Math.max(20, outEta1_(r['요청']) - (now - outTime_(r['시작'])) / 1000); }, 0);
  var etaAt = {}, acc = base;
  queue.forEach(function (r, i) { etaAt[r['주문ID']] = { pos: i + 1, eta: Math.round(acc + outEta1_(r['요청'])) }; acc += outEta1_(r['요청']); });
  var mine = rows.filter(function (r) { return all || r['선생님'] === who; });
  var list = mine.slice(-(all ? 150 : 40)).reverse().map(function (r) {
    var st = String(r['상태'] || ''), files = outFiles_(r), age = now - outTime_(r['끝']);
    var showFiles = st === '다 됨' || (boss && st === '원장확인대기');
    var why = String(r['까닭'] || ''), chk = null; try { chk = JSON.parse(String(r['확인'] || 'null')); } catch (err) { chk = null; }
    var o = { id: String(r['주문ID']), at: fmt_(r['접수시각']), subj: (OUT_BY[r['과목']] || {}).n || String(r['과목'] || ''), k: String(r['과목'] || ''),
              kind: String(r['종류'] || ''), line: String(r['요청글'] || '').replace(/ — 홈페이지 주문\(.*\)$/, ''), st: st,
              mine: r['선생님'] === who, n: String(r['문항수'] || ''), done: fmt_(r['끝']), sec: Number(r['걸린초']) || 0,
              why: boss ? why : why.split('\n')[0], gone: !!(outTime_(r['끝']) && age > OUT_KEEP_DAYS * 86400000) };
    if (all) o.who = String(r['이름'] || '') + ' · ' + String(r['역할'] || '');
    if (etaAt[o.id]) { o.pos = etaAt[o.id].pos; o.eta = etaAt[o.id].eta; }
    if (st === '만드는 중' && outLong_(outTime_(r['시작']), beat, now)) o.long = true;   // 원장·실장 화면에 「닫기」
    if (st === '되돌림' && chk) o.why = '원장님이 되돌림: ' + String(chk.why || '');
    if (showFiles && !o.gone) o.files = files.map(function (f, i) { return { i: i, n: f.n, t: f.t, sz: f.sz, big: f.sz > OUT_FILE_MAX }; })
      .filter(function (f) { return boss || outTeacherOk_(f); });   // 선생님 = PDF + 선생님 판 정리표(md) · 한글·원장 판 정리표는 원장·실장만
    if (o.mine || boss) o.req = outReqBack_(r['요청']);                  // 「다시」(같은 고름으로 채움)
    return o;
  });
  var checks = boss ? rows.filter(function (r) { return r['상태'] === '원장확인대기'; }).length : 0;
  outWatch_(rows, pc);
  return { ok: true, pc: { st: pc.st, msg: pc.msg, sync: !!pc.sync }, rows: list, queue: queue.length, checks: checks, all: all, boss: boss };
}
// 요청 json → 화면 고름 { subj, kind, rounds, mc, sr, t: [소주제 글…] } (코드는 색인이 바뀌어도 글로 다시 맞춤)
function outReqBack_(raw) {
  try {
    var q = JSON.parse(String(raw || '')), w = q.web || {}, d = q.db || q.math || {};
    var t = q.db ? [].concat.apply([], (d.secs || []).map(function (s) { return (s.topics || []).map(function (x) { return s.sec + ' > ' + x; }); }))
                 : (d.units || []).map(function (u) { return u.split(' > ').slice(1).join(' > '); });
    return { subj: w.subj || d.subj || '', kind: w.kind || (Number(d.rounds) > 1 ? 'mock' : 'unit'), rounds: Number(d.rounds) || 1, mc: Number(d.mc) || 0, sr: Number(d.sr) || 0, t: t, layout: q.layout || 'auto',
             srcs: Array.isArray(d.srcs) ? d.srcs.filter(function (k) { return k !== 'O'; }) : null, old: Array.isArray(d.srcs) && d.srcs.indexOf('O') >= 0 };
  } catch (err) { return null; }
}
function outFind_(id) {
  id = str_(id, 40); if (!/^o[0-9a-z]{4,30}$/.test(id)) return null;
  var rows = pRowsT_('출력주문');
  for (var i = 0; i < rows.length; i++) if (String(rows[i]['주문ID']).trim() === id) return { i: i, r: rows[i] };
  return null;
}
// 한 줄의 몇 칸만 고쳐 씀(머리 이름으로) — 잠금 안에서 그 줄을 다시 읽어 상태가 그대로인지 확인(want)
function outPatch_(id, want, vals) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(T_LOCK_MS)) return 'busy';
  try {
    var sh = pSheet_('출력주문'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    if (n < 2 || col['주문ID'] === undefined) return 'gone';
    var ids = sh.getRange(2, col['주문ID'] + 1, n - 1, 1).getValues(), at = 0;
    for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === id) { at = i + 2; break; }
    if (!at) return 'gone';
    var row = sh.getRange(at, 1, 1, head.length).getValues()[0];
    if (want && want.indexOf(String(row[col['상태']])) < 0) return 'state';
    Object.keys(vals).forEach(function (h) { if (col[h] !== undefined) row[col[h]] = vals[h]; });
    // 그대로 둔 글자 칸은 ' 를 다시 붙여 씀(「6/6」·「2026-12-15 10:00」·16진 해시가 날짜·숫자로 바뀌지 않게 — sUpsert_ 와 같음)
    sh.getRange(at, 1, 1, head.length).setValues([row.map(function (x, j) { return (typeof x === 'string' && x && vals[head[j]] === undefined) ? "'" + x : x; })]);
    return '';
  } finally { lock.releaseLock(); }
}
function outCancel_(b, me) {
  var hit = outFind_(b.id); if (!hit || !outCanSee_(me, hit.r)) return { ok: false, error: 'not found' };
  // 15분 넘게 「만드는 중」에 멈춘 주문(PC 가 죽음 등)은 원장·실장이 「못 만듦」으로 닫음 — 한도가 풀리고 선생님은 「다시」로 새로 주문
  if (hit.r['상태'] === '만드는 중' && outBoss_(me) && outLong_(outTime_(hit.r['시작']), outBeatRead_(), Date.now())) {
    var e0 = outPatch_(hit.r['주문ID'], ['만드는 중'], { 상태: '못 만듦', 끝: new Date(), 까닭: "'" + '오래 멈춰 원장님이 닫았어요 — 「다시」로 새로 주문해 주세요\n닫은 사람: ' + me.name });
    if (e0) return { ok: false, error: e0 };
    pLog_('o_close'); return { ok: true, closed: true };
  }
  if (hit.r['선생님'] !== me.k.slice(0, 16) && me.role !== '원장') return { ok: false, error: 'forbidden' };   // 남의 주문 취소는 원장만
  var e = outPatch_(hit.r['주문ID'], ['접수'], { 상태: '취소', 끝: new Date(), 까닭: '취소함(' + me.name + ')' });
  if (e === 'state') return { ok: false, error: 'started' };                 // 만드는 중은 못 멈춤
  if (e) return { ok: false, error: e };
  pLog_('o_cancel');
  return { ok: true };
}
// 파일 받기: 그 주문을 볼 수 있는 사람만 · 선생님 = 「다 됨」 PDF · 원장·실장 = 확인 대기 포함 모든 파일
function outFile_(b, me) {
  var hit = outFind_(b.id); if (!hit || !outCanSee_(me, hit.r)) return { ok: false, error: 'not found' };
  var st = hit.r['상태'], boss = outBoss_(me);
  if (!(st === '다 됨' || (boss && st === '원장확인대기'))) return { ok: false, error: 'not_ready' };
  var files = outFiles_(hit.r), i = parseInt(b.i, 10), f = files[i];
  if (!f || !f.id) return { ok: false, error: 'gone' };
  if (!boss && !outTeacherOk_(f)) return { ok: false, error: 'forbidden' };
  if (Date.now() - outTime_(hit.r['끝']) > OUT_KEEP_DAYS * 86400000) return { ok: false, error: 'gone' };
  if (f.sz > OUT_FILE_MAX) return { ok: false, error: 'big' };
  try {
    console.time('drive read');
    var blob = DriveApp.getFileById(f.id).getBlob();
    console.timeEnd('drive read');
    var bytes = blob.getBytes();
    if (bytes.length > OUT_FILE_MAX) return { ok: false, error: 'big' };
    pLog_('o_file');
    return { ok: true, name: String(f.n || '자료.pdf'), mime: f.t === 'pdf' ? 'application/pdf' : f.t === 'md' ? 'text/markdown' : 'application/octet-stream', b64: Utilities.base64Encode(bytes) };
  } catch (err) { console.error('drive read'); return { ok: false, error: 'gone' }; }
}
// 원장·실장 확인(수학): 넘김 → 다 됨 · 되돌림 → 되돌림(까닭 + 걸린 문항 코드 — PC 다리가 확인되돌림.tsv 로)
function outReview_(b, me) {
  if (!outBoss_(me)) return { ok: false, error: 'forbidden' };
  var hit = outFind_(b.id); if (!hit) return { ok: false, error: 'not found' };
  var ok = b.ok === true, why = str_(b.why, 300), items = str_(b.items, 500);
  if (!ok && !why) return { ok: false, error: 'missing' };
  var chk = { by: me.name, at: outNow_(), ok: ok, why: why, items: items };
  var e = outPatch_(hit.r['주문ID'], ['원장확인대기'], { 상태: ok ? '다 됨' : '되돌림', 확인: "'" + JSON.stringify(chk) });
  if (e) return { ok: false, error: e };
  pLog_(ok ? 'o_pass' : 'o_back');
  return { ok: true, st: ok ? '다 됨' : '되돌림' };
}

/* ── PC(다리) ── */
function outBeat_(b) {
  outBeatPut_(str_(b.doing, 40), String(b.sync || '') === '1');
  return { ok: true };
}
// 「접수」 가장 오래된 것 하나 → 「만드는 중」 + 요청 json. 없으면 order: null
function outPull_(b) {
  outBeat_({ doing: '', sync: b.sync });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(T_LOCK_MS)) return { ok: false, error: 'busy' };
  try {
    var sh = pSheet_('출력주문'), head = pHead_(sh), col = colIndex_(head), n = sh.getLastRow();
    if (n < 2) return { ok: true, order: null };
    var vals = sh.getRange(2, 1, n - 1, head.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][col['상태']]) !== '접수') continue;
      var id = String(vals[i][col['주문ID']]).trim(), req = null;
      try { req = JSON.parse(String(vals[i][col['요청']] || '')); } catch (err) { req = null; }
      if (!req || !req.web || req.web.id !== id || req.who !== '선생님') {   // 망가진 줄은 못 만듦으로
        sh.getRange(i + 2, col['상태'] + 1).setValue('못 만듦'); if (col['까닭'] !== undefined) sh.getRange(i + 2, col['까닭'] + 1).setValue('주문 글이 망가짐 — 다시 주문해 주세요');
        continue;
      }
      sh.getRange(i + 2, col['상태'] + 1).setValue('만드는 중');
      if (col['시작'] !== undefined) sh.getRange(i + 2, col['시작'] + 1).setValue(new Date());
      outBeatPut_(id, String(b.sync || '') === '1');
      pLog_('o_pull');
      return { ok: true, order: { id: id, req: req } };
    }
    return { ok: true, order: null };
  } finally { lock.releaseLock(); }
}
/* 끝 알림: { id, ok, why(선생님 말 한 줄), whyAll(원장·실장용 자세히), took(초), got(실제 문항 수), files: [{ name, b64 }] }
 * 파일 꼴은 이름 끝으로: .pdf · .hwpx · .md. md 는 「선생님 판 정리표」(정답·소주제·난이도·우리 코드만 — 출처·검증·비고 칸 뺀 것)만 올릴 것(원장님 Q5 ①).
 * 하나 34MB(풀어서) 넘으면 거절. 20MB 넘는 PDF 는 저장은 하되 받기는 막고 원장님 메일. */
function outDone_(b) {
  var hit = outFind_(b.id); if (!hit) return { ok: false, error: 'not found' };
  if (hit.r['상태'] !== '만드는 중') return { ok: false, error: 'state' };   // 다리: 「state」 = 이미 끝남(다시 보내지 말 것)
  var x = OUT_BY[hit.r['과목']] || {}, ok = b.ok === true, saved = [];
  var files = Array.isArray(b.files) ? b.files.slice(0, 30) : [];
  if (ok && files.length) {
    var folderId = prop_('OUT_FOLDER_ID');
    if (!folderId) return { ok: false, error: 'no_folder' };
    var folder = null;
    try { folder = DriveApp.getFolderById(folderId); } catch (err) { return { ok: false, error: 'no_folder' }; }
    var ready = [];                                                        // 먼저 모두 검사 → 하나라도 틀리면 아무것도 안 올림(주인 없는 파일 안 남게)
    for (var j = 0; j < files.length; j++) {
      var f = files[j] || {}, name = str_(f.name, 200).replace(/[\\\/:*?"<>|]/g, '·'), t = /\.pdf$/i.test(name) ? 'pdf' : /\.hwpx$/i.test(name) ? 'hwpx' : /\.md$/i.test(name) ? 'md' : '';
      if (!name || !t) return { ok: false, error: 'file_type', file: name };
      var bytes = null; try { bytes = Utilities.base64Decode(String(f.b64 || '')); } catch (err) { bytes = null; }
      if (!bytes || bytes.length < 5 || bytes.length > OUT_UP_MAX) return { ok: false, error: 'file_size', file: name };
      if (t === 'pdf' && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') return { ok: false, error: 'pdf', file: name };
      ready.push({ name: name, t: t, bytes: bytes });
    }
    ready.forEach(function (f) {
      var mime = f.t === 'pdf' ? 'application/pdf' : f.t === 'md' ? 'text/markdown' : 'application/octet-stream';
      console.time('drive upload');
      var df = folder.createFile(Utilities.newBlob(f.bytes, mime, hit.r['주문ID'] + '_' + f.name));
      console.timeEnd('drive upload');
      saved.push({ n: f.name, id: df.getId(), t: f.t, sz: f.bytes.length });
    });
  }
  if (ok && !saved.some(function (f) { return f.t === 'pdf'; })) { ok = false; b.why = b.why || 'PDF 가 만들어지지 않았어요 — 원장님께 알렸어요'; }
  var big = saved.some(function (f) { return f.t === 'pdf' && f.sz > OUT_FILE_MAX; });
  var st = !ok ? '못 만듦' : (x.check ? '원장확인대기' : '다 됨');
  var why = str_(b.why, 200).split('\n')[0], whyAll = str_(b.whyAll, 1500);
  if (!ok && !why) why = '못 만들었어요 — 원장님께 알렸어요';            // 선생님에게 보이는 첫 줄은 늘 why(whyAll 은 원장·실장만)
  if (big) why = (why ? why + ' · ' : '') + '파일이 20MB 넘어 홈페이지로 못 받아요 — 원장님께 알렸어요';
  var asked = String(hit.r['문항수'] || '').split('/')[0];
  var vals = { 상태: st, 끝: new Date(), 걸린초: Math.max(0, Math.round(Number(b.took) || 0)), 결과파일: "'" + JSON.stringify(saved),
               문항수: "'" + asked + '/' + (outInt_(b.got, 0, 100000) === null ? '' : b.got), 까닭: why || whyAll ? "'" + [why, whyAll].filter(String).join('\n') : '' };
  var e = outPatch_(hit.r['주문ID'], ['만드는 중'], vals);
  if (e) {                                                                 // 그 사이 원장님이 닫았거나 두 번 보냄 → 올린 파일은 휴지통
    saved.forEach(function (f) { try { DriveApp.getFileById(f.id).setTrashed(true); } catch (err) {} });
    return { ok: false, error: e };
  }
  outBeatPut_('', false);
  if (big || !ok) outMail_('[자료 출력] ' + (big ? '큰 파일' : '못 만듦') + ' — ' + hit.r['종류'] + ' ' + (x.n || ''),
    '주문 ' + hit.r['주문ID'] + ' (' + String(hit.r['이름'] || '') + ' 선생님)\n' + String(hit.r['요청글'] || '') + '\n\n' + [why, whyAll].filter(String).join('\n') +
    (big ? '\n\n20MB 넘는 PDF 는 홈페이지로 못 받습니다. 결과는 PC 50_제작물 에 있습니다 — 선생님께 전해 주세요.' : ''));
  pLog_(ok ? 'o_done' : 'o_fail');
  return { ok: true, st: st, files: saved.length };
}
/* 색인 덮기: { at, head(16칸 · 옛 14칸도 받음), rows, part, parts, blocked: { 과목키: 고치는 중이라 뺀 수 }(part 1 에만) } — part 1 이 비우고 씀, 나머지는 이어 붙임, 마지막에 캐시 비움 */
function outCatPut_(b) {
  var H = PH['출력색인'], head = Array.isArray(b.head) ? b.head.map(String) : [];
  var W = head.length;
  if ((W !== H.length && W !== H.length - 2) || head.join('\t') !== H.slice(0, W).join('\t')) return { ok: false, error: 'head' };
  var part = outInt_(b.part, 1, 200), parts = outInt_(b.parts, 1, 200), at = str_(b.at, 20);
  if (part === null || parts === null || part > parts || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at)) return { ok: false, error: 'bad' };
  var rows = Array.isArray(b.rows) ? b.rows : [];
  if (rows.length > 2000) return { ok: false, error: 'too_many' };
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i]; if (!Array.isArray(r) || r.length !== W) return { ok: false, error: 'row', at: i };
    if (!OUT_BY[String(r[0])]) return { ok: false, error: 'subj', at: i };
    var line = [];
    var src = W > 14 ? String(r[14]) : '';
    if (W > 14 && (!OUT_SRC_BY[src] || src === 'JM' || (Number(r[15]) !== 0 && Number(r[15]) !== 1))) return { ok: false, error: 'src', at: i };
    for (var j = 0; j < H.length; j++) {
      if (j >= W) { line.push(''); continue; }
      if (j === 15) { line.push(Number(r[15])); continue; }
      if (j >= 7 && j <= 12) { var n = outInt_(r[j], 0, 1000000); if (n === null) return { ok: false, error: 'num', at: i }; line.push(n); }
      else line.push(cTxt_(str_(r[j], 200)));                               // 글자 칸은 ' 붙여(「04」가 4 로 바뀌지 않게)
    }
    out.push(line);
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    var sh = pSheet_('출력색인'), have = pHead_(sh);
    if (have.join('\t') !== H.join('\t')) sh.getRange(1, 1, 1, H.length).setValues([H]).setFontWeight('bold');
    if (part === 1 && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(H.length, sh.getLastColumn())).clearContent();
    if (out.length) sh.getRange(sh.getLastRow() + 1, 1, out.length, H.length).setValues(out);
  } finally { lock.releaseLock(); }
  if (part === 1) {
    var bl = {}, B = b.blocked && typeof b.blocked === 'object' ? b.blocked : {};
    OUT_SUBJ.forEach(function (x) { var n = outInt_(B[x.k], 0, 1000000); if (n) bl[x.k] = n; });
    PropertiesService.getScriptProperties().setProperty('OUT_BLOCKED', JSON.stringify(bl));
  }
  if (part === parts) { outCatDrop_(); pLog_('o_catalog'); }
  return { ok: true, part: part, rows: out.length };
}

/* ── 알림·정리 ── */
function outMail_(subject, body) {
  try { MailApp.sendEmail({ to: prop_('NOTIFY_EMAIL') || DEFAULT_EMAIL, subject: subject, body: body + '\n\n시각: ' + fmt_(new Date()) }); } catch (err) { console.error('out mail'); }
}
// 한 번만 알림(같은 열쇠는 6시간 캐시 + 속성에 마지막 열쇠)
function outOnce_(key) {
  var c = CacheService.getScriptCache(); if (c.get('om_' + key)) return false;
  c.put('om_' + key, '1', 21600); return true;
}
function outWatch_(rows, pc) {
  var now = Date.now(), beat = outBeatRead_();
  var waiting = rows.filter(function (r) { return r['상태'] === '접수'; }).length;
  if (pc.st === 'off' && waiting && (!pc.last || now - pc.last > OUT_OFF_MAIL_MS) && outOnce_('off_' + (pc.last || 0)))
    outMail_('[자료 출력] 출력 PC 가 30분 넘게 꺼져 있어요', '홈페이지 선생님 주문 ' + waiting + '건이 기다리고 있습니다. WIN PC(출력 감시기)를 켜 주세요.');
  rows.forEach(function (r) {
    var id = String(r['주문ID'] || ''), st = r['상태'];
    if (st === '만드는 중' && outLong_(outTime_(r['시작']), beat, now) && outOnce_('long_' + id))
      outMail_('[자료 출력] 15분 넘게 만드는 중', '주문 ' + id + ' (' + String(r['이름'] || '') + ' 선생님)\n' + String(r['요청글'] || '') + '\nPC 감시기를 확인해 주세요.');
    if (st === '원장확인대기' && now - outTime_(r['끝']) > OUT_CHECK_MAIL_MS && outOnce_('chk_' + id))
      outMail_('[자료 출력] 확인할 수학 자료가 하루 넘게 기다려요', '주문 ' + id + ' (' + String(r['이름'] || '') + ' 선생님)\n' + String(r['요청글'] || '') +
        '\n출석부(teacher.html) → 자료 출력 → 「확인할 자료」에서 넘김·되돌림을 눌러 주세요.');
  });
}
/* 편집기 트리거(시간 기반 10분마다): 알림 + 30일 지난 파일 휴지통 */
function outSweep_run() {
  if (!prop_('PARENT_SHEET_ID')) return 0;
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  try {
    var rows = pRowsT_('출력주문').filter(function (r) { return String(r['주문ID'] || '').trim(); });
    outWatch_(rows, outPc_(rows));
    var now = Date.now(), gone = 0;
    rows.forEach(function (r) {
      var end = outTime_(r['끝']); if (!end || now - end <= OUT_KEEP_DAYS * 86400000) return;
      var fs = outFiles_(r); if (!fs.some(function (f) { return f.id; })) return;
      fs.forEach(function (f) { if (!f.id) return; try { DriveApp.getFileById(f.id).setTrashed(true); gone++; } catch (err) {} f.id = ''; f.gone = 1; });
      outPatch_(String(r['주문ID']), null, { 결과파일: "'" + JSON.stringify(fs) });
    });
    console.log('자료 출력 정리: 휴지통 ' + gone + '개');
    return gone;
  } finally { pFlush_(); P_REQ.on = false; }
}
/* 편집기에서 한 번: PC 열쇠 만들기(속성 OUT_PC_KEY 에 넣고 로그엔 앞 4자만 — 값은 속성 화면에서 복사해 PC 로컬 파일에) */
function outKeyMake_run() {
  if (prop_('OUT_PC_KEY')) { console.log('OUT_PC_KEY 이미 있음 — 바꾸려면 속성에서 지운 뒤 다시'); return false; }
  PropertiesService.getScriptProperties().setProperty('OUT_PC_KEY', pRandom_());
  console.log('OUT_PC_KEY 만듦(64자) — 프로젝트 설정 → 스크립트 속성에서 값을 복사해 WIN PC 열쇠 파일에 넣어 주세요');
  return true;
}

// ── 편집기 실행 단추용 (인자 없는 한 줄, 12-04 배포 v18 과 같음) ──
function remapCheck_run() { return codeRemap('check'); }
function remapGo_run() { return codeRemap(); }
function remapBack_run() { return codeRemap('back'); }
function maintOn_run() { return maintSet('on'); }
function maintOff_run() { return maintSet('off'); }
// 12-05 형제 할인 없음(원장님) — 뺀 뒤 확인용: 정산_학생 탭에 「형제」 값이 든 줄 수·금액만 찍음(이름·학생코드 안 찍음, 아무것도 안 고침)
function stuSiblingCheck_run() {
  var n = 0, won = 0, pct = [];
  fRows_('stu').forEach(function (x) { var s = x.doc && x.doc['형제']; if (s && Number(s['값']) > 0) { n++; if (s['꼴'] === '비율') pct.push(Number(s['값'])); else won += Number(s['값']); } });
  console.log('정산_학생 형제 할인 든 줄 ' + n + ' · 정액 합 ' + won + '원 · 비율 ' + pct.length + '줄' + (pct.length ? '(' + pct.join(', ') + '%)' : ''));
  return n;
}


/* ══ 활동 모음 (activities.html · join.html · member-admin.html) — 12-22 합침(WIN 작업③) ══════════════
 * 지침: 로컬 지침/작업지침/회원자료실.md · 서버 약속: 검수/회원자료실_1214/결과/고친점.md 「서버(앱스 스크립트)에 만들 것」 + 12-15 절들.
 * 흐름: join.html 카카오 로그인(리다이렉트 KAKAO_MEMBER_REDIRECT_URI) → member_login(code)
 *   → 「회원신청」 줄이 있으면 세션(mt_ 2시간), 없으면 가입표(mx_ 15분, 카카오 회원 해시만)
 *   → member_apply: 화면이 카카오 확인 팝업을 한 번 더 열어 받은 code 를 같이 보냄(WIN 1030) — 서버가 그 자리에서
 *      ① 같은 카카오 계정인지 ② 카카오 계정 전화번호 = 적은 번호인지(다르면 tel_mismatch, 5번 틀리면 30분 locked) 대조하고 번호·해시는 바로 버림.
 *      맞으면 「학생」 탭(퇴원 아님)과 이름·학교·학년(+보호자 번호 해시)으로 대조해 재원생·재원생확인을 적음. 결과는 늘 같은 꼴(재원생 여부 안 알림).
 *   → 원장·실장이 member-admin.html(출석부 세션 t_token)에서 허가. 허가 때 서버가 채널(ADDED)·재원생을 다시 봄.
 *   → member_data: 줄 때마다 ① 채널 ADDED(로그인 때 값) ② 재원생(학생 탭, 퇴원 아님) ③ 허가 셋 다 보고 전체 자료를 줌.
 *   → member_data part:'acts'(12-23 원장님 「가입까지 열도록」): 활동 모음은 가입 신청만 끝나면 바로 전부(허가 전이면 limited:true). list 는 허가된 재원생 학부모에게만. 거둠·탈퇴·허가 뒤 퇴원은 안 줌.
 * 시트(「학부모용」 파일 = PARENT_SHEET_ID, 탭 꼴은 PH): 회원신청 · 활동 · 자료실_프로그램 · 자료실_전국 · 자료실_목록 · 자료실_설정.
 *   휴대폰 원문은 「회원신청」 보호자휴대폰 칸에만(관리 화면에만 보임). 카카오 전화번호는 어디에도 남기지 않음(시트·캐시·로그 없음).
 *   기록 탭엔 종류·시각만(m_login_ok …).
 * 자료(활동·프로그램·전국 행사·목록)는 공개 html·js 에 없음 — 편집기에서 memberSeed_run 으로 처음 한 번 넣음(드라이브 JSON 파일).
 * 스크립트 속성(값은 코드에 없음): KAKAO_REST_KEY · KAKAO_CLIENT_SECRET(학부모와 같음) · KAKAO_MEMBER_REDIRECT_URI(https://theonemathsci.com/join.html) ·
 *   PARENT_SHEET_ID · PARENT_SALT(학부모와 같음) · MEMBER_SEED_FILE_ID · MEMBER_TASTE_FILE_ID(처음 자료 넣기 때만) ·
 *   OPS_DB_SHEET_ID · PROMO_OPTOUT(학원 운영 DB·홍보 — 아래 code_member_db 조각).
 * 보관(12-22 원장님 「탈퇴해도 개인정보는 … 저장해두면 좋겠어」 · 「탈퇴해도 3년 보관(구글 드라이브에는 지속적으로 삭제하지 않고 남겨둠)」):
 *   탈퇴(동의 거둠) = 열람을 막고 그 줄을 「회원보관」 탭으로 옮김(지우지 않음) · 관리 화면 「보관」 단추도 옮기기만 · 지우는 길·지우기 트리거 없음.
 *   (홍보 소식 동의를 거둔 번호의 「홍보 수신 동의」 줄만 학원 운영 DB 에서 빠짐 — 수신 거부 명단에 번호·때. 회원 줄은 그대로.) */
PH['회원신청'] = ['id', '신청시각', '학생이름', '학교', '학년', '보호자휴대폰', '카카오해시', '학생코드', '채널', '채널본때', '재원생', '재원생확인',
                 '상태', '허가한때', '허가한사람', '거둔때', '거둔까닭', '퇴원본때', '소식동의', '소식동의한때', '소식거둔때', '소식알린때', '고친때', '카카오번호'];   // 12-23 카카오번호 = 같음·다름·학생·모름(번호 아님)
PH['회원보관'] = PH['회원신청'].concat(['옮긴때', '옮긴까닭']);                             // 12-22 탈퇴·보관 줄 — 지우지 않고 여기로 옮김
PH['활동'] = ['ID', '이름', '공개', '자료', '고친때', '누가'];                                   // 자료 = 활동 하나(JSON). 공개 칸 「아니오」면 숨김(손으로 바꿔도 됨)
PH['자료실_프로그램'] = ['ID', '활동id', '제목', '상태', '안내창주소', '자료', '고친때', '누가'];   // ID = P + 통합예약 번호. 활동id·제목·상태·안내창주소 칸이 자료(JSON)보다 앞섬 — 손으로 고쳐도 됨. 제목 빈 줄은 안 보임
PH['자료실_전국'] = ['ID', '자료'];
PH['자료실_목록'] = ['ID', '자료'];
PH['자료실_설정'] = ['키', '값', '고친때'];                                                   // v · checked · minRead · rank · taste_books · taste_month
CR_PLAIN.push('회원신청');   // 학생코드를 바꿀 때(codeRemap) 자료실 신청 줄도 같이 — 아니면 허가된 회원이 「퇴원」처럼 보임
var M_ST = ['기다림', '허가', '거둠'];
var M_DO = ['허가', '거둠', '보관', '동의거둠', '소식끄기', '소식알림'];
var M_CACHE_SEC = 600, M_CHUNK = 25000;
var M_PROG_RE = /^https:\/\/use\.go\.kr\/booking\/user\/reservation\/(Edu|Tour)\/BD_selectReservationMng\.do\?q_rsvtRegSn=(\d{1,8})$/;
var M_ACT_TXT = ['이름', '갈래', '대상', '주관', '신청기간', '내용', '지난해이맘때', '신청방법', '생기부', '찾는말', '상태', '링크글'];
var M_ACT_URL = ['링크', '검색주소'];

var M_MOVED = true;                                            // 12-23 학부모 화면(parent.html)으로 합침 — 옛 가입 길(member_*)은 닫음. 시험에서만 false
function memberReady_() { return !!(prop_('KAKAO_REST_KEY') && prop_('KAKAO_MEMBER_REDIRECT_URI') && prop_('PARENT_SHEET_ID') && prop_('PARENT_SALT')); }
function memberConfig_() {
  return memberReady_() && !M_MOVED ? { ok: true, ready: true, clientId: prop_('KAKAO_REST_KEY'), redirect: prop_('KAKAO_MEMBER_REDIRECT_URI') } : { ok: true, ready: false };
}
function member_(action, b) {
  if (M_MOVED && action !== 'member_logout') return { ok: false, error: /^member_(data|status)$/.test(action) ? 'session' : 'not_ready' };
  if (!memberReady_()) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('member ' + action);
  try {
    b = b || {};
    if (action === 'member_login') return mLogin_(b);
    if (action === 'member_apply') return mApply_(b);
    if (action === 'member_status') return mStatusReq_(b);
    if (action === 'member_data') return mData_(b);
    if (action === 'member_logout') { var t = str_(b.token, 80); if (/^[0-9a-f]{64}$/.test(t)) CacheService.getScriptCache().remove('mt_' + t); return { ok: true }; }
    return { ok: false, error: 'unknown action' };
  } finally { pFlush_(); console.timeEnd('member ' + action); P_REQ.on = false; }
}

/* ── 회원 쪽 ── */
function mLogin_(b) {
  var code = str_(b.code, 512);
  if (!code || !/^[\w-]+$/.test(code)) return { ok: false, error: 'bad' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' };
  var ku = null;
  try { ku = kakaoUserId_(code, prop_('KAKAO_MEMBER_REDIRECT_URI'), true); } catch (err) { console.error('kakao'); }
  if (!ku) { pLog_('m_login_fail'); return { ok: false, error: 'kakao' }; }
  ku.tel = '';                                                   // 12-15 WIN 1030: 로그인 때 카카오 번호는 쓰지 않고 버림(대조는 신청 때 팝업 code 로)
  var kh = pHash_('k:' + ku.id), ch = ku.ch || {}, us = String(ch.us || ''), hit = mFindK_(kh);
  if (hit) {
    mPut_(hit, { 채널: us, 채널본때: new Date() });
    pLog_('m_login_ok');
    var so = mSession_(kh, hit.r.id, us);
    so.status = mStatus_(hit.r, us); so.ch = ch; so.chIds = pChannelIds_();
    return so;
  }
  var ticket = pRandom_();
  CacheService.getScriptCache().put('mx_' + ticket, kh, P_TICKET_SEC);
  return { ok: false, error: 'need_apply', ticket: ticket, ch: ch, chIds: pChannelIds_() };
}

function mApply_(b) {
  var cache = CacheService.getScriptCache(), ticket = str_(b.ticket, 80), kh = null;
  if (/^[0-9a-f]{64}$/.test(ticket)) kh = cache.get('mx_' + ticket);
  if (!kh && b.token) { var s0 = mSessionGet_(b.token); if (s0) kh = s0.k; }
  if (!kh) return { ok: false, error: 'expired' };
  var name = str_(b.name, 20), school = str_(b.school, 30), grade = pGrade_(str_(b.grade, 10)), tel = pTel_(str_(b.tel, 30)), code = str_(b.code, 512);
  if (!name || !school || P_GRADES.indexOf(grade) < 0 || !/^01\d{8,9}$/.test(tel) || b.agree !== true) return { ok: false, error: 'bad' };
  if (!code || !/^[\w-]+$/.test(code)) return { ok: false, error: 'kakao' };
  // 횟수 막기(parentRegister_ 방식): 틀림 5번 → 30분 잠금 · 하루 20번 · 전체 한 시간 300번
  if (cache.get('ml_lock_' + kh)) return { ok: false, error: 'locked' };
  var day = Number(cache.get('ml_day_' + kh) || 0);
  if (day >= P_DAY_MAX) return { ok: false, error: 'locked' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' };
  cache.put('ml_day_' + kh, String(day + 1), 86400);
  pGlobalCount_();
  var ku = null;
  try { ku = kakaoUserId_(code, prop_('KAKAO_MEMBER_REDIRECT_URI'), true); } catch (err) { console.error('kakao'); }
  if (!ku) { pLog_('m_apply_kakao'); return { ok: false, error: 'kakao' }; }
  if (pHash_('k:' + ku.id) !== kh) { ku.tel = ''; pLog_('m_apply_other'); return { ok: false, error: 'expired' }; }   // 가입표와 다른 카카오 계정
  if (!ku.tel) { pLog_('m_apply_notel'); return { ok: false, error: 'no_kakao_tel' }; }
  var same = ku.tel === tel; ku.tel = '';                        // 대조 뒤 카카오 번호 바로 버림(시트·캐시·로그 없음)
  if (!same) {
    var fails = Number(cache.get('ml_fail_' + kh) || 0) + 1;
    if (fails >= P_FAIL_MAX) { cache.put('ml_lock_' + kh, '1', P_FAIL_LOCK_SEC); cache.remove('ml_fail_' + kh); pLog_('m_locked'); }
    else cache.put('ml_fail_' + kh, String(fails), P_FAIL_LOCK_SEC);
    pLog_('m_tel_mismatch');
    return { ok: false, error: fails >= P_FAIL_MAX ? 'locked' : 'tel_mismatch' };
  }
  cache.remove('ml_fail_' + kh);
  var us = String((ku.ch || {}).us || ''), st = mStudent_(pRowsT_('학생'), name, school, grade, tel), now = new Date();
  var news = b.news === true, row = null;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    var hit = mFindK_(kh);
    var v = { 학생이름: cTxt_(name), 학교: cTxt_(school), 학년: cTxt_(grade), 보호자휴대폰: cTxt_(mTelShow_(tel)), 학생코드: st ? cTxt_(st.code) : '',
              채널: us, 채널본때: now, 재원생: !!st, 재원생확인: !!(st && st.sure), 소식동의: news, 소식동의한때: news ? now : '', 고친때: now };
    if (hit && hit.r['상태'] === '기다림') { mPut_(hit, v); row = hit; }          // 기다리는 신청을 다시 냄 → 그 줄을 고침
    else if (hit && hit.r['상태'] === '허가') row = hit;                         // 이미 열린 분 — 줄은 그대로
    else row = mAppend_(Object.assign({ id: 'm' + pRandom_().slice(0, 15), 신청시각: now, 카카오해시: kh, 상태: '기다림' }, v));   // 처음 · 거둠 뒤 다시 신청
  } finally { lock.releaseLock(); }
  if (ticket) cache.remove('mx_' + ticket);
  pLog_('m_apply');
  if (news && row.r['상태'] === '기다림') { try { if (prop_('OPS_DB_SHEET_ID')) dbConsentOn_({ name: name, grade: grade, tel: tel, src: '자료실 가입' }); } catch (err) { console.error('db consent on'); } }
  tel = '';
  var so = mSession_(kh, row.r.id, us);
  so.status = mStatus_(row.r, us); so.ch = ku.ch || {};
  return so;
}
function mStatusReq_(b) {
  var s = mSessionGet_(b.token); if (!s) return { ok: false, error: 'session' };
  var hit = mFindId_(s.id); if (!hit) return { ok: false, error: 'session' };
  return { ok: true, status: mStatus_(hit.r, s.ch), ch: { us: s.ch } };
}
function mData_(b) {
  var s = mSessionGet_(b.token); if (!s) return { ok: false, error: 'session' };
  var hit = mFindId_(s.id); if (!hit || hit.r['카카오해시'] !== s.k) return { ok: false, error: 'session' };   // 지운 신청이면 다시 로그인
  var st = mStatus_(hit.r, s.ch), acts = b.part === 'acts';       // 줄 때마다 허가·재원생(학생 탭)·채널(로그인 때 값) 셋 다
  if (acts && (st === 'ok' || st === 'wait')) {                  // 12-23 활동 모음: 가입만 끝나면 바로
    var pa = mPayload_(st === 'ok' ? 'acts' : 'open');
    if (!pa) return { ok: false, error: 'not_ready' };
    pLog_(st === 'ok' ? 'm_acts' : 'm_acts_open');
    return pa;
  }
  if (st !== 'ok') { pLog_('m_data_' + st); return { ok: false, error: st }; }
  var pl = mPayload_();
  if (!pl) return { ok: false, error: 'not_ready' };
  pLog_('m_data');
  return pl;
}
// 'ok' = 허가 + 재원생(학생 탭, 퇴원 아님) + 채널 ADDED · 'off' = 거둠·동의 거둠·허가 뒤 퇴원 · 그 밖 'wait'(재원생 아님도 'wait' — 알리지 않음)
function mStatus_(r, us) {
  if (r['상태'] === '거둠' || r['거둔까닭']) return 'off';
  if (r['상태'] !== '허가') return 'wait';
  if (!mLive_(r)) return 'off';
  return us === 'ADDED' ? 'ok' : 'wait';
}
function mStuMap_() { var m = {}; pRowsT_('학생').forEach(function (r) { if (r['학생코드']) m[String(r['학생코드'])] = r; }); return m; }
// 「학생」 탭 맨 끝 「허가메모」 칸(사람이 적음 — 코드엔 이름·까닭을 적지 않음). 글이 있으면 관리 화면에 그대로 보이고 원장만 허가
function mHold_(s) { return s ? String(s['허가메모'] || '').trim() : ''; }
function mLive_(r) { var c = String(r['학생코드'] || ''); if (!c) return false; var s = mStuMap_()[c]; return !!s && pIn_(s); }
/* 「학생」 탭과 대조: 이름(해시)·학년(기수는 P_COHORT)·학교(pSchool_, 과고 합격 예정 기수는 안 봄), 퇴원 아님.
 * 보호자 번호 해시까지 맞는 줄이 하나면 sure(재원생확인). 아니면 이름·학교·학년으로 딱 한 줄일 때만 재원생(sure 아님). 둘 이상이면 null */
function mStudent_(rows, name, school, grade, tel) {
  var nh = pHash_('n:' + pName_(name)), sc = pSchool_(school), th = /^01\d{8,9}$/.test(tel) ? pHash_('t:' + tel) : '';
  var c = rows.filter(function (r) {
    if (!pIn_(r) || r['이름해시'] !== nh || pGradeNow_(r['학년']) !== grade) return false;
    var preIn = /^\d{2}기$/.test(pGrade_(r['학년'])) && /^중/.test(pGradeNow_(r['학년']));
    return preIn || pSchool_(r['학교']) === sc;
  });
  var t = th ? c.filter(function (r) { return r['보호자번호해시'] && r['보호자번호해시'] === th; }) : [];
  th = '';
  if (t.length === 1) return { code: String(t[0]['학생코드']), sure: true };
  if (c.length === 1) return { code: String(c[0]['학생코드']), sure: false };
  return null;
}
function mTelShow_(t) { t = pTel_(t); return t.length === 11 ? t.slice(0, 3) + '-' + t.slice(3, 7) + '-' + t.slice(7) : t.length === 10 ? t.slice(0, 3) + '-' + t.slice(3, 6) + '-' + t.slice(6) : t; }

/* 회원 세션: 토큰 → {k: 카카오해시, id: 신청 id, ch: 로그인 때 채널 관계}. 허가 여부는 넣지 않음(자료 줄 때마다 시트를 봄) */
function mSession_(kh, id, us) {
  var token = pRandom_();
  CacheService.getScriptCache().put('mt_' + token, JSON.stringify({ k: kh, id: id, ch: us || '' }), P_SESSION_SEC);
  return { ok: true, token: token, sec: P_SESSION_SEC };
}
function mSessionGet_(token) {
  token = str_(token, 80);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  var v = CacheService.getScriptCache().get('mt_' + token);
  try { var o = v ? JSON.parse(v) : null; return (o && o.k && o.id) ? o : null; } catch (err) { return null; }
}

/* ── 「회원신청」 탭 도우미 (i 번째 = 시트 i+2 줄, 한 요청 안에서 읽은 줄을 같이 고침) ── */
function mRows_() { return pRowsT_('회원신청'); }
function mFindK_(kh) { var L = mRows_(), hit = null; for (var i = 0; i < L.length; i++) if (L[i]['카카오해시'] === kh) hit = { i: i, r: L[i] }; return hit; }   // 같은 계정이면 가장 아래(새) 줄
function mFindId_(id) { id = String(id || ''); if (!/^m[0-9a-f]{6,20}$/.test(id)) return null; var L = mRows_(); for (var i = 0; i < L.length; i++) if (String(L[i]['id']) === id) return { i: i, r: L[i] }; return null; }
// 있는 탭에 새 머리 칸이 없으면 맨 끝에 더함
function mHeadAdd_(h) { var sh = pSheet_('회원신청'), head = pHead_(sh); if (head.indexOf(h) < 0) sh.getRange(1, head.length + 1).setValue(h); }
function mPut_(hit, v) {
  var sh = pSheet_('회원신청'), head = pHead_(sh);
  Object.keys(v).forEach(function (k) {
    var c = head.indexOf(k); if (c < 0) return;
    sh.getRange(hit.i + 2, c + 1).setValue(v[k]);
    hit.r[k] = (typeof v[k] === 'string' && v[k].charAt(0) === "'") ? v[k].slice(1) : v[k];
  });
}
/* 12-22 보관: 「회원신청」 줄을 「회원보관」 탭 끝에 그대로 적고(옮긴때·옮긴까닭 더함) 신청 탭에서 뺌 — 지우는 길 없음 */
function mKeep_(hit, now, why) {
  var head = pHead_(pSheet_('회원신청')), ksh = pSheet_('회원보관'), kh = pHead_(ksh);
  var miss = PH['회원보관'].filter(function (h) { return kh.indexOf(h) < 0; });
  if (miss.length) { ksh.getRange(1, kh.length + 1, 1, miss.length).setValues([miss]); kh = kh.concat(miss); }
  var src = pSheet_('회원신청').getRange(hit.i + 2, 1, 1, head.length).getValues()[0], v = {};
  head.forEach(function (h, c) { v[h] = src[c]; });
  v['옮긴때'] = now; v['옮긴까닭'] = why;
  ksh.appendRow(kh.map(function (h) { return v[h] === undefined ? '' : v[h]; }));
  pSheet_('회원신청').deleteRow(hit.i + 2); mRows_().splice(hit.i, 1);
}
function mAppend_(v) {
  var sh = pSheet_('회원신청'), head = pHead_(sh);
  sh.appendRow(head.map(function (h) { return v[h] === undefined ? '' : v[h]; }));
  var L = mRows_(), r = {};
  head.forEach(function (h) { var x = v[h] === undefined ? '' : v[h]; r[h] = (typeof x === 'string' && x.charAt(0) === "'") ? x.slice(1) : x; });
  L.push(r);
  return { i: L.length - 1, r: r };
}
function mT_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm") : String(v == null ? '' : v); }
function mB_(v) { return v === true || /^(true|예)$/i.test(String(v == null ? '' : v)); }

/* ── 관리(원장·실장, 출석부 세션 t_token) ── */
function madmin_(action, b) {
  if (!prop_('PARENT_SHEET_ID') || !prop_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  console.time('madmin ' + action);
  try {
    b = b || {};
    var me = tMe_(b.token);
    if (!me) return { ok: false, error: 'session' };
    if (me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
    if (/^madmin_(db|promo)_/.test(action)) {                     // 학원 운영 DB · 홍보 문자 (code_member_db 조각)
      try { return madminDb_(action, b, me) || { ok: false, error: 'unknown action' }; }
      catch (err) { console.error('madmin db'); return { ok: false, error: prop_('OPS_DB_SHEET_ID') ? 'server' : 'not_ready' }; }
    }
    if (action === 'madmin_list') return { ok: true, rows: mAdminRows_() };
    if (action === 'madmin_update') return mAdminUpdate_(b, me);
    if (action === 'madmin_acts') return { ok: true, activities: mActs_(true) };
    if (action === 'madmin_act_save') return mActSave_(b, me);
    if (action === 'madmin_prog_add') return mProgAdd_(b, me);
    return { ok: false, error: 'unknown action' };
  } finally { pFlush_(); console.timeEnd('madmin ' + action); P_REQ.on = false; }
}
/* 관리 화면 줄. 학생코드가 빈 신청은 지금 「학생」 탭과 다시 맞춰 봄(학생 탭이 늦게 채워진 경우). 퇴원을 처음 본 날은 퇴원본때에 적음 */
function mAdminRows_() {
  var stu = mStuMap_(), L = mRows_(), stuRows = null, out = [];
  L.forEach(function (r, i) {
    var hit = { i: i, r: r }, code = String(r['학생코드'] || '');
    if (!code && r['상태'] !== '거둠' && !r['거둔까닭']) {
      stuRows = stuRows || pRowsT_('학생');
      var m = mStudent_(stuRows, r['학생이름'], r['학교'], pGrade_(r['학년']), pTel_(r['보호자휴대폰']));
      if (m) { mPut_(hit, { 학생코드: cTxt_(m.code), 재원생: true, 재원생확인: m.sure }); code = m.code; }
    }
    var s = code ? stu[code] : null, gone = !!s && s['상태'] === '퇴원', here = !!s && pIn_(s);
    if (gone && !pDay_(s['퇴원일']) && !r['퇴원본때']) mPut_(hit, { 퇴원본때: new Date() });
    out.push({ id: String(r['id']), 신청시각: mT_(r['신청시각']), 학생이름: String(r['학생이름'] || ''), 학교: String(r['학교'] || ''), 학년: String(r['학년'] || ''),
               보호자휴대폰: String(r['보호자휴대폰'] || ''), 채널: String(r['채널'] || ''), 카카오번호: String(r['카카오번호'] || ''), 허가메모: mHold_(s), 재원생: here, 재원생확인: here && mB_(r['재원생확인']), 대기: !!s && !gone && !here,
               퇴원: gone, 퇴원한때: gone ? (pDay_(s['퇴원일']) || mT_(r['퇴원본때'])) : '', 소식동의: mB_(r['소식동의']), 소식동의한때: mT_(r['소식동의한때']),
               소식거둔때: mT_(r['소식거둔때']), 소식알린때: mT_(r['소식알린때']), 상태: M_ST.indexOf(String(r['상태'])) >= 0 ? String(r['상태']) : '기다림',
               허가한때: mT_(r['허가한때']), 허가한사람: String(r['허가한사람'] || ''), 거둔때: mT_(r['거둔때']), 거둔까닭: String(r['거둔까닭'] || '') });
  });
  out.sort(function (a, c) { return a.신청시각 < c.신청시각 ? 1 : a.신청시각 > c.신청시각 ? -1 : 0; });
  return out;
}
function mAdminUpdate_(b, me) {
  var what = String(b.do || ''); if (M_DO.indexOf(what) < 0) return { ok: false, error: 'bad' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  var after = null, now = new Date();
  try {
    P_REQ.rows['회원신청'] = null;                                  // 잠근 뒤 새로 읽음
    var hit = mFindId_(b.id); if (!hit) return { ok: false, error: 'not_found' };
    var r = hit.r, tel = pTel_(r['보호자휴대폰']);
    if (what === '허가') {
      if (r['거둔까닭'] === '동의 거둠') return { ok: false, error: 'quit' };             // 탈퇴한 줄은 다시 신청을 받아야 함
      if (!mLive_(r)) return { ok: false, error: 'not_student' };
      if (mHold_(mStuMap_()[String(r['학생코드'])]) && me.role !== '원장') return { ok: false, error: 'hold' };   // 12-23 「허가메모」 가 적힌 학생은 원장만 허가
      if (b.called !== true) return { ok: false, error: 'need_call' };                   // 12-23 허가 = 이 카카오 계정에 자녀 성적까지 열림 → 전화로 보호자 확인했다는 표시가 있어야
      var s = mStuMap_()[String(r['학생코드'])];                                       // 적은 보호자 번호 = 학생 탭 보호자 번호(해시)인지 다시 봄(만 14세 미만 보호자 확인)
      var sure = !!(s && s['보호자번호해시'] && /^01\d{8,9}$/.test(tel) && s['보호자번호해시'] === pHash_('t:' + tel));
      mPut_(hit, { 상태: '허가', 허가한때: now, 허가한사람: cTxt_(me.name || me.role), 거둔때: '', 거둔까닭: '', 재원생확인: sure, 고친때: now });
      pLinkAdd_(String(r['카카오해시']), String(r['학생코드']), '학원 확인');
    } else if (what === '거둠') {
      mPut_(hit, { 상태: '거둠', 거둔때: now, 거둔까닭: '허가 거둠', 고친때: now }); pUnlinkK_(String(r['카카오해시']), String(r['학생코드']));
    } else if (what === '동의거둠') {                                                  // 탈퇴 = 열람 막고 「회원보관」으로 옮김(12-22). 홍보 동의(학원 운영 DB)는 따로 — 거두려면 「소식 끄기」
      mPut_(hit, { 상태: '거둠', 거둔때: now, 거둔까닭: '동의 거둠', 고친때: now }); pUnlinkK_(String(r['카카오해시']), String(r['학생코드']));
      mKeep_(hit, now, '탈퇴(동의 거둠)');
    } else if (what === '보관') {                                                      // 12-22: 지우기 대신 — 「회원보관」으로 옮기기만
      if (r['상태'] === '허가') pUnlinkK_(String(r['카카오해시']), String(r['학생코드']));
      mKeep_(hit, now, '손으로 보관');
    } else if (what === '소식끄기') {
      mPut_(hit, { 소식동의: false, 소식거둔때: now, 고친때: now }); after = 'off';
    } else if (what === '소식알림') {
      mPut_(hit, { 소식알린때: now, 고친때: now }); after = 're';
    }
  } finally { lock.releaseLock(); }
  pLog_('m_admin_' + ({ 허가: 'ok', 거둠: 'off', 보관: 'keep', 동의거둠: 'quit', 소식끄기: 'news_off', 소식알림: 'news_re' })[what]);   // 기록엔 영어 종류만
  try {
    if (after && prop_('OPS_DB_SHEET_ID')) { if (after === 'off') dbConsentOff_(tel); else dbConsentRenewed_(tel); }
  } catch (err) { console.error('db consent'); }
  tel = '';
  return { ok: true, rows: mAdminRows_() };
}

/* ── 자료(활동·프로그램·전국·목록) ── */
function mJ_(v, d) { try { var o = JSON.parse(String(v || '')); return o == null ? d : o; } catch (err) { return d; } }
function mSet_() { var o = {}; pRowsT_('자료실_설정').forEach(function (r) { o[String(r['키'])] = r['값']; }); return o; }
function mOpen_(v) { return !/^(아니오|false|숨김|0)$/i.test(String(v == null ? '' : v).trim()); }
function mActs_(all) {
  return pRowsT_('활동').map(function (r) {
    var a = mJ_(r['자료'], null); if (!a || typeof a !== 'object') return null;
    a.id = String(r['ID'] || a.id || ''); if (r['이름']) a.이름 = String(r['이름']);
    a.공개 = mOpen_(r['공개']);
    return a;
  }).filter(function (a) { return a && a.id && (all || a.공개); });
}
function mProgs_() {
  return pRowsT_('자료실_프로그램').map(function (r) {
    var p = mJ_(r['자료'], {}); if (typeof p !== 'object' || Array.isArray(p)) p = {};
    ['활동id', '제목', '상태', '안내창주소'].forEach(function (k) { if (String(r[k] || '').trim()) p[k] = String(r[k]).trim(); });
    return p;
  }).filter(function (p) { return p.제목; });
}
function mPayloadBuild_(kind) {                                 // 'open' = 허가 전 회원(limited:true).
  var set = mSet_(), acts = mActs_(false);
  if (!acts.length) return null;                                // 아직 memberSeed_run 전
  acts.forEach(function (a) { delete a.공개; });
  var parse = function (tab) { return pRowsT_(tab).map(function (r) { return mJ_(r['자료'], null); }).filter(Boolean); };
  var progs = mProgs_();
  mClean_(acts); mClean_(progs);                                 // 학생부에서 나온 수는 시트에 남아 있어도 내보내지 않음(12-23 원장님, 초·중등교육법 학생부 영업 이용 금지)
  var o = { ok: true, v: String(set.v || ''), checked: mJ_(set.checked, {}), minRead: Number(set.minRead) || 1,
            activities: acts, programs: progs, national: parse('자료실_전국'), books: [], rank: [] };
  if (kind !== 'open') {                                         // 확인된 재원생 학부모(허가)에게만. 새 꼴(t·id)인 줄만 — 옛 꼴은 안 내보냄
    var li = mClean_(parse('자료실_목록')).filter(function (x) { return x.t && x.id; });
    if (li.length) o.list = Object.assign({}, mJ_(set.list, {}), { items: li });
  }
  if (kind === 'open') o.limited = true;
  return o;
}
// 모든 회원에게 같은 자료 → 10분 캐시(25,000자씩 나눠 둠). 관리 화면에서 고치면 바로 지움
function mPayload_(kind) {
  var K = 'mz_pl_' + (kind ? kind + '_' : ''), c = CacheService.getScriptCache(), n = Number(c.get(K + 'n') || 0);
  if (n > 0) {
    var keys = []; for (var i = 0; i < n; i++) keys.push(K + i);
    var got = c.getAll(keys);
    if (keys.every(function (k) { return got[k] != null; })) { var o = mJ_(keys.map(function (k) { return got[k]; }).join(''), null); if (o) return o; }
  }
  var pl = mPayloadBuild_(kind); if (!pl) return null;
  try {
    var s = JSON.stringify(pl), put = {}, m = Math.ceil(s.length / M_CHUNK);
    for (var j = 0; j < m; j++) put[K + j] = s.slice(j * M_CHUNK, (j + 1) * M_CHUNK);
    c.putAll(put, M_CACHE_SEC); c.put(K + 'n', String(m), M_CACHE_SEC);
  } catch (err) { console.error('payload cache'); }
  return pl;
}
function mCacheDrop_() { var c = CacheService.getScriptCache(); ['mz_pl_n', 'mz_pl_acts_n', 'mz_pl_open_n', 'mz_taste'].forEach(function (k) { c.remove(k); }); }
/* 공개 맛보기(doGet): 이번 달 활동 1개(설정 taste_month 의 달 → 활동 id, 숨긴 활동이면 없음) */
function mClean_(L) { L.forEach(function (x) { ['이수인원', '생기부_근거', '읽은인원', '기재인원'].forEach(function (k) { delete x[k]; }); }); return L; }
function memberTaste_() {
  if (!prop_('PARENT_SHEET_ID')) return { ok: false, error: 'not_ready' };
  var c = CacheService.getScriptCache(), hit = c.get('mz_taste');
  if (hit) { var o = mJ_(hit, null); if (o) return o; }
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [] };
  try {
    var set = mSet_(), mon = String(Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'M'))), id = String((mJ_(set.taste_month, {}) || {})[mon] || '');
    var act = mActs_(false).filter(function (a) { return a.id === id; })[0] || null;
    if (act) { delete act.공개; mClean_([act]); }
    var out = { ok: true, books: [], activity: act, minRead: Number(set.minRead) || 1 };
    try { c.put('mz_taste', JSON.stringify(out), M_CACHE_SEC); } catch (err) { console.error('taste cache'); }
    return out;
  } finally { P_REQ.on = false; }
}

/* 활동 저장(더하기·고치기·숨기기). 받은 doc 에서 아는 칸만 고르고, 앞 자료의 다른 칸(생기부_근거·이수인원 …)은 그대로 둠 */
function mDT_(v) { v = str_(v, 16); return /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(v) ? v : ''; }
function mUrl_(v) { v = str_(v, 500); return /^https?:\/\/[^\s"'<>]+$/.test(v) ? v : ''; }
function mActSave_(b, me) {
  var d = b.doc; if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: 'bad' };
  var name = str_(d.이름, 120); if (!name) return { ok: false, error: 'bad' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    P_REQ.rows['활동'] = null;
    var sh = pSheet_('활동'), head = pHead_(sh), L = pRowsT_('활동'), id = str_(d.id, 10), at = -1, max = 0;
    L.forEach(function (r, i) { var x = String(r['ID'] || ''), n = Number(x.replace(/^A/, '')) || 0; if (n > max) max = n; if (x && x === id) at = i; });
    var old = at >= 0 ? mJ_(L[at]['자료'], {}) : {};
    if (at < 0) id = 'A' + ('0' + (max + 1)).slice(-2);
    var a = Object.assign({}, old, { id: id });
    M_ACT_TXT.forEach(function (k) { if (d[k] !== undefined) a[k] = str_(d[k], k === '내용' ? 2000 : 300); });
    M_ACT_URL.forEach(function (k) { if (d[k] !== undefined) a[k] = mUrl_(d[k]); });
    if (d.신청시작 !== undefined) a.신청시작 = mDT_(d.신청시작);
    if (d.신청마감 !== undefined) a.신청마감 = mDT_(d.신청마감);
    if (d.달 !== undefined) a.달 = [].concat(d.달 || []).map(Number).filter(function (x) { return x >= 1 && x <= 12; }).slice(0, 12);
    if (d.행사일 !== undefined) a.행사일 = [].concat(d.행사일 || []).map(function (x) { return str_(x, 10); }).filter(function (x) { return /^\d{4}-\d\d-\d\d$/.test(x); }).slice(0, 40);
    if (d.상시 !== undefined) a.상시 = d.상시 === true;
    a.이름 = name; delete a.공개;
    var open = d.공개 === false ? '아니오' : '예', now = new Date(), v = { ID: id, 이름: cTxt_(name), 공개: open, 자료: cTxt_(JSON.stringify(a)), 고친때: now, 누가: cTxt_(me.name || me.role) };
    var vals = head.map(function (h) { return v[h] === undefined ? '' : v[h]; });
    if (at >= 0) sh.getRange(at + 2, 1, 1, head.length).setValues([vals]); else sh.appendRow(vals);
    P_REQ.rows['활동'] = null;
  } finally { lock.releaseLock(); }
  mCacheDrop_(); pLog_('m_act_save');
  return { ok: true, activities: mActs_(true) };
}
/* 통합예약 프로그램 더하기: 안내창 주소(번호) + 활동id. 안내창은 한 번만 읽어 보고(막히면 우회하지 않음) 상태만 채움 — 제목·기간은 시트에서 손으로 */
function mProgAdd_(b, me) {
  var u = str_(b.url, 300), m = M_PROG_RE.exec(u), aid = str_(b['활동id'], 10);
  if (!m) return { ok: false, error: 'bad' };
  if (!mActs_(true).some(function (a) { return a.id === aid; })) return { ok: false, error: 'bad' };
  var st = '', title = '', read = false;
  try {
    var r = UrlFetchApp.fetch(u, { method: 'get', muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() === 200) {
      var t = r.getContentText().replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
      var k = /HOME (?:교육신청|견학신청|\S+) (접수중|접수마감|접수예정|마감)/.exec(t); if (k) { st = k[1] === '마감' ? '접수마감' : k[1]; read = true; }
    }
  } catch (err) { console.error('use.go.kr'); }
  var id = 'P' + m[2], now = new Date();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    P_REQ.rows['자료실_프로그램'] = null;
    var sh = pSheet_('자료실_프로그램'), head = pHead_(sh), L = pRowsT_('자료실_프로그램'), at = -1, same = null;
    L.forEach(function (r, i) { if (String(r['ID']) === id) at = i; if (!same && String(r['활동id']) === aid) same = mJ_(r['자료'], {}); });
    var doc = at >= 0 ? mJ_(L[at]['자료'], {}) : { 기관: (same && same.기관) || '', 대상: '', 신청시작: '', 신청마감: '', 운영기간: '', 모집인원: '', 장소: '', 지난해안내: false, 생기부: (same && same.생기부) || '' };
    if (same && same.이수인원 && !doc.이수인원) doc.이수인원 = same.이수인원;     // 같은 활동이면 이수 인원은 그대로 이어 씀
    doc.확인한때 = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    var v = { ID: id, 활동id: aid, 안내창주소: u, 자료: cTxt_(JSON.stringify(doc)), 고친때: now, 누가: cTxt_(me.name || me.role) };
    if (st) v.상태 = st;
    if (at >= 0) Object.keys(v).forEach(function (k) { var c = head.indexOf(k); if (c >= 0) sh.getRange(at + 2, c + 1).setValue(v[k]); });
    else { v.제목 = title; v.상태 = st; sh.appendRow(head.map(function (h) { return v[h] === undefined ? '' : v[h]; })); }
    P_REQ.rows['자료실_프로그램'] = null;
  } finally { lock.releaseLock(); }
  mCacheDrop_(); pLog_('m_prog_add');
  return { ok: true, prog: { id: id, 상태: st, 읽음: read, 제목있음: at >= 0 && !!String(L[at]['제목'] || '').trim() } };
}

/* 편집기에서 처음 한 번(▶ memberSeed_run): 드라이브의 공개용 자료 JSON 두 개를 시트 탭에 넣음.
 *   MEMBER_SEED_FILE_ID = member_payload_v9.json 을 theonescimath 드라이브에 올린 파일 ID · MEMBER_TASTE_FILE_ID = member_taste_v9.json
 *   memberSeed_run: 활동·자료실_프로그램 탭은 비었을 때만 채움(관리 화면에서 고친 것 지킴) · 전국·목록·설정은 늘 새로.
 *   memberSeedAll_run: 활동·프로그램도 덮음(먼저 「탭이름_백업_날짜」 탭으로 사본). 로그엔 줄 수만. */
function memberSeed_(force) {
  var pid = prop_('MEMBER_SEED_FILE_ID'), tid = prop_('MEMBER_TASTE_FILE_ID');
  if (!pid || !tid) { console.log('MEMBER_SEED_FILE_ID · MEMBER_TASTE_FILE_ID 스크립트 속성을 넣어 주세요'); return null; }
  var pay = JSON.parse(DriveApp.getFileById(pid).getBlob().getDataAsString('UTF-8'));
  var taste = JSON.parse(DriveApp.getFileById(tid).getBlob().getDataAsString('UTF-8'));
  if (!pay || !Array.isArray(pay.activities) || !Array.isArray(pay.books) || !taste || !Array.isArray(taste.books)) throw new Error('자료 꼴이 다릅니다');
  var now = new Date(), stamp = Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMddHHmm'), out = {};
  var put = function (tab, rows, keep) {
    var sh = pSheet_(tab), n = sh.getLastRow();
    if (keep && n > 1) { out[tab] = '그대로 ' + (n - 1); return; }
    if (n > 1 && keep === false) fBackupTab_(tab, '_백업_' + stamp);
    var head = pHead_(sh);
    if (n > 1) sh.getRange(2, 1, n - 1, head.length).clearContent();
    var vals = rows.map(function (v) { return head.map(function (h) { return v[h] === undefined ? '' : v[h]; }); });
    if (vals.length) sh.getRange(2, 1, vals.length, head.length).setValues(vals);
    out[tab] = vals.length;
  };
  var J = function (o) { return cTxt_(JSON.stringify(o)); };
  put('활동', pay.activities.map(function (a) { return { ID: a.id, 이름: cTxt_(a.이름), 공개: a.공개 === false ? '아니오' : '예', 자료: J(a), 고친때: now, 누가: '처음 자료' }; }), force ? false : true);
  put('자료실_프로그램', pay.programs.map(function (p) { var m = M_PROG_RE.exec(p.안내창주소 || ''), q = Object.assign({}, p);
    ['활동id', '제목', '상태', '안내창주소'].forEach(function (k) { delete q[k]; });
    return { ID: m ? 'P' + m[2] : 'P' + pRandom_().slice(0, 8), 활동id: p.활동id, 제목: cTxt_(p.제목), 상태: cTxt_(p.상태), 안내창주소: p.안내창주소 || '', 자료: J(q), 고친때: now, 누가: '처음 자료' }; }), force ? false : true);
  put('자료실_전국', (pay.national || []).map(function (x) { return { ID: x.id, 자료: J(x) }; }));
  put('자료실_목록', pay.books.map(function (x) { return { ID: x.id, 자료: J(x) }; }));
  put('자료실_설정', [{ 키: 'v', 값: cTxt_(pay.v || ''), 고친때: now }, { 키: 'checked', 값: J(pay.checked || {}), 고친때: now }, { 키: 'minRead', 값: Number(pay.minRead) || 1, 고친때: now },
                     { 키: 'rank', 값: J(pay.rank || []), 고친때: now }, { 키: 'list', 값: J(pay.list || {}), 고친때: now }, { 키: 'taste_books', 값: J(taste.books), 고친때: now }, { 키: 'taste_month', 값: J(taste.month || {}), 고친때: now }]);
  pSheet_('회원신청');
  mCacheDrop_();
  console.log('입시 자료실 자료 넣음: ' + JSON.stringify(out));
  return out;
}
/* 12-23 여는 날 한 번(▶ memberSetup_run): 비밀값 없음 — 가입 화면 주소와 자료 파일 번호만 속성에 넣고, 탭을 만들고, 자료를 넣음.
 *   자료 파일 두 개는 「선생님 출력」 폴더(OUT_FOLDER_ID)에 올려 둔 것을 이름으로 찾음(딱 하나씩일 때만).
 *   닫기 = memberOff_run: 주소 속성만 지워 화면이 「준비 중」 이 됨(회원 줄·자료는 그대로). 다시 열기 = memberSetup_run. */
var M_REDIRECT = 'https://theonemathsci.com/join.html', M_SEED_NAMES = ['member_payload_v13.json', 'member_taste_v13.json'];
function memberSetup_run() {
  var dir = DriveApp.getFolderById(prop_('OUT_FOLDER_ID')), ids = M_SEED_NAMES.map(function (nm) {
    var it = dir.getFilesByName(nm), f = it.hasNext() ? it.next() : null;
    if (!f || it.hasNext()) throw new Error('자료 파일이 딱 하나가 아님: ' + nm);
    return f.getId();
  });
  var P = PropertiesService.getScriptProperties();
  P.setProperty('MEMBER_SEED_FILE_ID', ids[0]); P.setProperty('MEMBER_TASTE_FILE_ID', ids[1]);
  Object.keys(PH).filter(function (t) { return /^(회원신청|회원보관|활동|자료실_)/.test(t); }).forEach(function (t) { pSheet_(t); });
  var out = memberSeed_(true);                                    // 통째로 바꿔 넣음(먼저 「탭_백업_날짜」 사본)
  P.setProperty('KAKAO_MEMBER_REDIRECT_URI', M_REDIRECT);         // 자료가 들어간 뒤 맨 끝에 — 이때부터 가입 화면이 열림
  console.log('입시 자료실 열림: ' + memberReady_());
  return out;
}
function memberOff_run() { PropertiesService.getScriptProperties().deleteProperty('KAKAO_MEMBER_REDIRECT_URI'); console.log('입시 자료실 닫음: ' + !memberReady_()); }
function memberSeed_run() { return memberSeed_(false); }
function memberSeedAll_run() { return memberSeed_(true); }

/* ══ 학원 운영 DB 맞추기 · 홍보 문자 (12-15 원장님 결정, WIN 1032 — MAT 일꾼 B 가 쓴 꼴) ══════════════════
 * 이 파일은 Code.gs 에 그대로 붙이는 조각(합치기·배포는 WIN). 자료출력 일꾼이 고친 `검수/자료출력_1215/site_사본/apps_script/Code.gs` 와
 * 겹치는 함수 이름 없음(모두 db*_ · promo*_ · madmin_db_* · madmin_promo_*). Code.gs 의 prop_ · pBook_ · pRowsT_ · pRows_ · pHead_ · pTel_ ·
 * pRandom_ · pLog_ · cell_ 를 씀. 탭 꼴은 `결과/DB시트_설계.md`.
 * 스크립트 속성: OPS_DB_SHEET_ID(새 파일 「학원 운영 DB」) · PROMO_OPTOUT(무료 수신 거부 방법 글, 예: 「무료수신거부 080-…」 — 원장님이 정한 값) ·
 *               SOLAPI_* (알림톡과 같은 것, SOLAPI_FROM = 등록 발신 번호).
 * 「회원신청」 탭(학부모용 파일, member_* 가 씀) 칸 이름 가정: id · 신청시각 · 학생이름 · 학교 · 학년 · 보호자휴대폰 · 상태 · 소식동의 ·
 *   소식동의한때 · 소식거둔때 · 소식알린때 — member_* 를 만들 때 이 이름을 쓰거나 아래 MB 를 고칠 것.
 * 실제 문자 보내기(솔라피 SMS/LMS)는 넣지 않음 — promoSend_ 는 받는 사람·글을 만들어 돌려주기까지만(지시: 서버 몫 꼴만).
 */
var DBH = {
  '재원생·보호자': ['학생코드', '이름', '지점', '학교', '학년', '반들', '상태', '퇴원일', '보호자번호', '자료실', '홍보동의', '맞춘때'],
  '홍보 수신 동의': ['동의ID', '학생이름', '학년', '보호자번호', '동의한때', '마지막재동의알림', '받은곳', '재원', '고친때'],
  '수신 거부': ['보호자번호', '거둔때']
};
var MB = { tab: '회원신청', tel: '보호자휴대폰', name: '학생이름', grade: '학년', st: '상태', news: '소식동의', newsAt: '소식동의한때', newsOff: '소식거둔때', newsRe: '소식알린때' };
var PROMO_HEAD = '(광고) 더원 수학·과학학원 울산';

function dbNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function dbBook_() { var id = prop_('OPS_DB_SHEET_ID'); if (!id) throw new Error('OPS_DB_SHEET_ID 없음'); return SpreadsheetApp.openById(id); }
function dbSheet_(tab) {
  var ss = dbBook_(), sh = ss.getSheetByName(tab);
  if (!sh) sh = ss.insertSheet(tab);
  if (sh.getLastRow() === 0) { sh.appendRow(DBH[tab]); sh.setFrozenRows(1); sh.getRange(1, 1, 1, DBH[tab].length).setFontWeight('bold'); }
  return sh;
}
function dbRows_(tab) { return pRows_(dbSheet_(tab)); }          // [{칸: 값}] — i 번째 = 시트 i+2 줄
function dbDelRows_(sh, idx) { idx.sort(function (a, b) { return b - a; }).forEach(function (i) { sh.deleteRow(i + 2); }); }

/* 동의 켬: 가입 신청(member_apply)에서 news 가 true 일 때. o = {name, grade, tel, src} */
function dbConsentOn_(o) {
  var tel = pTel_(o.tel); if (!/^01\d{8,9}$/.test(tel)) return;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var off = dbSheet_('수신 거부'), del = [];
    pRows_(off).forEach(function (r, i) { if (pTel_(r['보호자번호']) === tel) del.push(i); });
    dbDelRows_(off, del);
    var sh = dbSheet_('홍보 수신 동의'), now = dbNow_(), hit = -1;
    pRows_(sh).forEach(function (r, i) { if (pTel_(r['보호자번호']) === tel && String(r['학생이름']) === String(o.name)) hit = i; });
    if (hit >= 0) { var head = pHead_(sh); sh.getRange(hit + 2, head.indexOf('동의한때') + 1).setValue(now); sh.getRange(hit + 2, head.indexOf('고친때') + 1).setValue(now); }
    else sh.appendRow(['c' + pRandom_().slice(0, 12), cell_(o.name), cell_(o.grade), "'" + tel, now, '', o.src || '자료실 가입', dbLive_(tel), now]);
    pLog_('db_consent_on');
  } finally { lock.releaseLock(); }
}
/* 동의 거둠: 그 번호의 동의 줄을 모두 지우고(이름·학년도) 수신 거부에 번호·때만 */
function dbConsentOff_(tel) {
  tel = pTel_(tel); if (!/^01\d{8,9}$/.test(tel)) return;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = dbSheet_('홍보 수신 동의'), del = [];
    pRows_(sh).forEach(function (r, i) { if (pTel_(r['보호자번호']) === tel) del.push(i); });
    dbDelRows_(sh, del);
    var off = dbSheet_('수신 거부');
    if (!pRows_(off).some(function (r) { return pTel_(r['보호자번호']) === tel; })) off.appendRow(["'" + tel, dbNow_()]);
    pLog_('db_consent_off');
  } finally { lock.releaseLock(); }
}
/* 2년 동의 사실 알림을 보냈음 */
function dbConsentRenewed_(tel) {
  tel = pTel_(tel); var sh = dbSheet_('홍보 수신 동의'), head = pHead_(sh), c = head.indexOf('마지막재동의알림') + 1, now = dbNow_();
  pRows_(sh).forEach(function (r, i) { if (pTel_(r['보호자번호']) === tel) sh.getRange(i + 2, c).setValue(now); });
}
/* 「학생」 탭 보호자번호로 재원/퇴원 */
function dbLive_(tel) {
  var st = '모름';
  pRowsT_('학생').forEach(function (r) { if (pTel_(r['보호자번호']) === tel) st = (r['상태'] === '퇴원' && st !== '재원') ? '퇴원' : '재원'; });
  return st;
}

/* 전체 맞추기: 하루 한 번(트리거) + 관리 화면 「지금 맞추기」 */
function dbSyncAll_() {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var out = { added: 0, removed: 0, students: 0, consent: 0, optout: 0 };
  try {
    var stu = pRowsT_('학생'), msh = pBook_().getSheetByName(MB.tab), mem = msh ? pRows_(msh) : [];
    var offSh = dbSheet_('수신 거부'), offs = {}; pRows_(offSh).forEach(function (r) { offs[pTel_(r['보호자번호'])] = 1; });
    var cSh = dbSheet_('홍보 수신 동의'), cons = pRows_(cSh);
    // ① 회원신청에서 소식 거둔 번호 → 수신 거부 + 동의 줄 지움
    mem.forEach(function (m) {
      var tel = pTel_(m[MB.tel]); if (!tel) return;
      if (m[MB.newsOff] && !truthy_(m[MB.news]) && !offs[tel]) { offSh.appendRow(["'" + tel, pDay_(m[MB.newsOff]) || dbNow_()]); offs[tel] = 1; }
    });
    var del = []; cons.forEach(function (r, i) { if (offs[pTel_(r['보호자번호'])]) del.push(i); });
    dbDelRows_(cSh, del); out.removed = del.length; cons = pRows_(cSh);
    // ② 회원신청에서 소식 동의(거부 명단에 없는 것)인데 동의 탭에 없으면 더함
    mem.forEach(function (m) {
      var tel = pTel_(m[MB.tel]); if (!tel || !truthy_(m[MB.news]) || offs[tel]) return;
      if (cons.some(function (r) { return pTel_(r['보호자번호']) === tel && String(r['학생이름']) === String(m[MB.name]); })) return;
      cSh.appendRow(['c' + pRandom_().slice(0, 12), cell_(m[MB.name]), cell_(m[MB.grade]), "'" + tel, pDay_(m[MB.newsAt]) || dbNow_(), pDay_(m[MB.newsRe]) || '', '자료실 가입', '', dbNow_()]);
      out.added++;
    });
    // ③ 동의 탭 재원 칸
    var live = {}; stu.forEach(function (r) { var t = pTel_(r['보호자번호']); if (t) live[t] = (r['상태'] !== '퇴원' || live[t] === '재원') ? '재원' : '퇴원'; });
    cons = pRows_(cSh); var head = pHead_(cSh), cj = head.indexOf('재원') + 1;
    if (cons.length) cSh.getRange(2, cj, cons.length, 1).setValues(cons.map(function (r) { return [live[pTel_(r['보호자번호'])] || '모름']; }));
    out.consent = cons.length; out.optout = Object.keys(offs).length;
    // ④ 재원생·보호자 탭 통째로
    var mst = {}; mem.forEach(function (m) { mst[pTel_(m[MB.tel]) + '|' + m[MB.name]] = m[MB.st]; });
    var hasC = {}; cons.forEach(function (r) { hasC[pTel_(r['보호자번호'])] = 1; });
    var now = dbNow_(), mir = dbSheet_('재원생·보호자');
    var rows = stu.map(function (r) { var t = pTel_(r['보호자번호']);
      return [r['학생코드'], cell_(r['표시이름']), r['지점'], cell_(r['학교']), r['학년'], cell_(r['반들']), r['상태'], pDay_(r['퇴원일']), t ? "'" + t : '',
              mst[t + '|' + r['표시이름']] || '', offs[t] ? '거부' : hasC[t] ? '예' : '', now]; });
    if (mir.getLastRow() > 1) mir.getRange(2, 1, mir.getLastRow() - 1, DBH['재원생·보호자'].length).clearContent();
    if (rows.length) mir.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    out.students = rows.length;
    PropertiesService.getScriptProperties().setProperty('DB_SYNCED_AT', now);
    out.at = now; pLog_('db_sync');
  } finally { lock.releaseLock(); }
  return out;
}
function truthy_(v) { return v === true || /^(true|예|1|o|y)$/i.test(String(v || '')); }
/* 트리거: 매일 새벽 4시 dbDaily — 편집기 왼쪽 「트리거」 화면에서 손으로 만듦(12-23: 코드로 만들면 새 구글 권한이 붙어, 승인 전까지 학부모 로그인까지 멈춤) */
function dbDaily() { try { dbSyncAll_(); } catch (e) { console.error('dbDaily ' + e.message); } }

/* ── 홍보 문자 — 받는 사람 = 홍보 수신 동의 − 수신 거부 ── */
function promoTargets_() {
  var offs = {}; dbRows_('수신 거부').forEach(function (r) { offs[pTel_(r['보호자번호'])] = 1; });
  var seen = {}, list = [], excl = 0;
  dbRows_('홍보 수신 동의').forEach(function (r) {
    var t = pTel_(r['보호자번호']); if (!/^01\d{8,9}$/.test(t)) return;
    if (offs[t]) { excl++; return; }
    if (seen[t]) { seen[t].names.push(String(r['학생이름'])); return; }   // 한 번호엔 한 통(형제 이름은 묶음)
    seen[t] = { id: r['동의ID'], tel: t, names: [String(r['학생이름'])], grade: r['학년'], at: pDay_(r['동의한때']), live: r['재원'] };
    list.push(seen[t]);
  });
  return { list: list, excluded: excl };
}
/* 보내는 글: (광고) 머리 + 본문 + 무료 수신 거부 꼬리 — 화면도 같은 꼴로 미리 보여 줌 */
function promoText_(body) { return PROMO_HEAD + '\n' + String(body || '').trim() + '\n\n' + (prop_('PROMO_OPTOUT') || '무료수신거부 [원장님이 정할 번호]'); }
function promoNight_() { var h = +Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'); return h >= 21 || h < 8; }   // 밤 9시~아침 8시 광고 전송은 따로 동의가 있어야 함 → 막음

/* doPost 에 더할 관리 동작(원장·실장 t_token — 지금 madmin_* 와 같은 검사 뒤에 부름). 돌려주는 꼴은 member-admin.html 이 씀 */
function madminDb_(action, b, who) {
  if (action === 'madmin_db_sync') return { ok: true, synced: dbSyncAll_() };
  if (action === 'madmin_promo_list') {
    var t = promoTargets_();
    return { ok: true, syncedAt: prop_('DB_SYNCED_AT') || '', excluded: t.excluded, optout: dbRows_('수신 거부').length, head: PROMO_HEAD, tail: prop_('PROMO_OPTOUT') || '',
             rows: t.list.map(function (x) { return { id: x.id, 이름: x.names.join(', '), 학년: x.grade, 번호끝: x.tel.slice(-4), 동의한때: x.at, 재원: x.live }; }) };   // 번호 전체는 화면에 보내지 않음
  }
  if (action === 'madmin_promo_off') {   // 받은 것 {id: 동의ID} — 「소식 그만」·080 수신 거부 연락을 받은 때(가입 정보가 이미 지워진 분도)
    var hit = dbRows_('홍보 수신 동의').filter(function (r) { return r['동의ID'] === String(b.id || ''); })[0];
    if (!hit) return { ok: false, error: 'not_found' };
    dbConsentOff_(hit['보호자번호']); return { ok: true };
  }
  if (action === 'madmin_promo_send') {
    // 받는 것: {text, confirm: true(원장님 확인 칸)} — 원장 역할만, 확인 칸 없으면 거절
    if (who.role !== '원장') return { ok: false, error: 'forbidden' };
    if (b.confirm !== true) return { ok: false, error: 'need_confirm' };
    if (promoNight_()) return { ok: false, error: 'night' };
    var body = String(b.text || '').slice(0, 1800); if (!body.trim()) return { ok: false, error: 'bad' };
    var t = promoTargets_(), text = promoText_(body);
    pLog_('promo_preview');
    // ↓ 실제 보내기는 여기에 (지시: 꼴만). 솔라피 /messages/v4/send-many — type 'LMS'(90바이트 넘으면)·from SOLAPI_FROM·to 각 번호·text.
    //   보낸 결과는 「발송」 탭에 시각·종류('홍보')·결과만(번호·내용 없음). 한 번에 보내는 수 상한·하루 한 번 등은 원장님과 정할 것.
    return { ok: false, error: 'not_ready', preview: { count: t.list.length, excluded: t.excluded, text: text } };
  }
  return null;
}
/* 기존 동작에 붙일 곳(member_* 를 만들 때):
 *   member_apply 끝(줄 쓴 뒤): if (news) dbConsentOn_({ name: name, grade: grade, tel: tel, src: '자료실 가입' });
 *   madmin_update  '소식끄기'          → 「회원신청」 소식동의 false·소식거둔때 지금 + dbConsentOff_(row.보호자휴대폰)
 *                  '소식알림'          → 「회원신청」 소식알린때 지금 + dbConsentRenewed_(row.보호자휴대폰)
 *                  '동의거둠'(탈퇴)    → 상태 거둠·거둔까닭 '동의 거둠' 뒤 「회원보관」 탭으로 옮김(12-22, 지우지 않음). 홍보 동의 탭은 그대로(따로 거둘 땐 「소식 끄기」나 홍보 탭 「수신 거부로」)
 *                  '보관'              → 「회원신청」 줄을 「회원보관」으로 옮김(12-22, 지우기 없앰 · 홍보 동의 탭은 그대로)
 *   doPost: if (/^madmin_(db|promo)_/.test(action)) { 원장·실장 검사 → return madminDb_(action, b, who) }
 */
