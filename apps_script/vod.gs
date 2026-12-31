/* ══ 수업 영상 보기 (vod.gs) — 12-28 셋째 판 (MAT-1): 학생 계정 · 출석 열쇠 · 사람이 올리기 ═══════════════════
 * 설계: 검수/자동녹화_1228/보기화면/설계_v2.md · 지침: 지침/작업지침/자동녹화.md
 * 원장님 12-28: 결석으로 처리된 학생에게는 영상이 저절로 닫힘. 「영상」(보강(영상))은 열림. 값은 「출결」 탭 하나뿐(정산의 결석 이월과 같은 칸).
 *   출석 · 지각 · 조퇴 · 보강(영상) = 열림 / 결석 = 닫힘 / 저장 안 함 = 닫힘. 여기에 따로 적어 두는 「볼 수 있음」 표는 없음.
 * 볼 수 있는지는 모두 여기(서버)에서 정함. 결석 학생에게는 재생 주소를 만들지 않음. 보는 동안에도 1분마다 다시 봄.
 * 학생 계정 = 본인 카카오 + 원장님 · 실장님 승인. 세션 앞머리 vt_ — 학부모 pt_ · 선생님 tt_ 와 서로 통하지 않음(성적 · 수납은 열리지 않음).
 * 녹화를 완전히 막지는 못함(다른 폰으로 찍기 · 화면 녹화). 이름과 뒷번호를 띄우고, 주소를 빨리 죽이고, 기록을 남김.
 * 스크립트 속성(원장님이 직접): VOD_ON · VOD_LIB(라이브러리 번호) · VOD_KEY(재생 서명 열쇠) · VOD_API_KEY(라이브러리 API 열쇠, 올리기용)
 *   · VOD_COST_KEY(읽기만 되는 열쇠, 비용 알림용) · VOD_COST_MAX(한 달 원) · VOD_COST_MAIL(더 받을 메일) · KAKAO_VOD_REDIRECT_URI · VOD_DAYS(기본 30) · VOD_LIFE_SEC(기본 60) · VOD_BEAT_SEC(기본 60) */
var V_TAB = '영상_강의', V_ACC = '영상_계정', V_LOG = '영상_보기기록', V_SEEN = '영상_본자리', V_AGR = '영상_동의';
var V_HEAD = {
  영상_강의: ['ID', '자료', '고친때', '누가'],
  영상_계정: ['카카오해시', '학생코드', '적은이름', '적은학교', '적은학년', '뒷번호', '번호맞춤', '상태', '신청시각', '승인시각', '승인한사람'],   // 전화번호 원문은 적지 않음(뒤 네 자리만)
  영상_보기기록: ['때', '학생코드', '강의ID', '일', '자리초', '보기'],
  영상_본자리: ['학생코드', '강의ID', '처음본때', '마지막본때', '본초', '자리초', '가장멀리', '횟수'],
  영상_동의: ['때', '학생코드', '카카오해시', '판', '지문', '글']            // 덧붙이기만 함. 동의한 글을 통째로 남김(판 번호만으로는 나중에 무슨 글이었는지 모름)
};
var V_OPEN = { '출석': 1, '지각': 1, '조퇴': 1, '보강(영상)': 1 };
var V_ST = ['대기', '승인', '거절', '끊음'];
var V_ID = /^[A-Za-z0-9_.-]{1,80}$/, V_VIEW = /^[0-9a-f]{32}$/, V_VKEY = /^[A-Za-z0-9-]{1,80}$/, V_DAY = /^\d{4}-\d{2}-\d{2}$/;
var V_STEP = 7000;                                // 이름 표시가 자리를 옮기는 사이(ms) — watch.html 과 같아야 함
var V_TTL = 21600, V_TICKET = 900, V_PENDING_MAX = 200;                    // 로그인 · 보기는 길어야 6시간(캐시 한도)
var V_HOST = { 영상: 'https://video.bunnycdn.com', 재생: 'https://player.mediadelivery.net', 계정: 'https://api.bunny.net' };

/* ── 들어오는 길 ── Code.gs doPost: if (action.indexOf('vod_') === 0) return out_(vod_(action, body)); · doGet: vod_config */
function vodConfig_() {
  var on = vOn_() && !!vp_('KAKAO_REST_KEY') && !!vp_('KAKAO_VOD_REDIRECT_URI');
  return on ? { ok: true, ready: true, clientId: vp_('KAKAO_REST_KEY'), redirect: vp_('KAKAO_VOD_REDIRECT_URI') } : { ok: true, ready: false };
}
function vReq_(fn) {
  P_REQ = { on: true, book: null, sh: {}, rows: {}, log: [], links: [], fa: [] };
  try { vInit_(); return fn(); } finally { fAuditFlush_(); pFlush_(); P_REQ.on = false; }
}
function vod_(action, b) {
  b = b || {};
  return vReq_(function () {
    if (!vp_('PARENT_SHEET_ID') || !vp_('PARENT_SALT')) return { ok: false, error: 'not_ready' };
    if (V_STAFF[action]) {
      var me = tMe_(b.token); if (!me) return { ok: false, error: 'session' };
      if (action !== 'vod_todo' && me.role !== '원장' && me.role !== '실장') return { ok: false, error: 'forbidden' };
      return V_STAFF[action](b, me);
    }
    if (!vOn_()) return { ok: false, error: 'vod_off' };
    if (action === 'vod_login') return vLogin_(b);
    if (action === 'vod_apply') return vApply_(b);
    if (action === 'vod_logout') { var t = str_(b.token, 80); if (/^[0-9a-f]{64}$/.test(t)) vCache_().remove('vt_' + t); return { ok: true }; }
    var who = vWho_(b.token); if (!who.ok) return who;
    if (action === 'vod_list') return vList_(who);
    if (action === 'vod_agree') return vAgree_(who, b);
    var c = vConf_(); if (!c.ok) return c;
    if (action === 'vod_open') return vOpen_(c, who, b);
    if (action === 'vod_beat') return vBeat_(c, who, b);
    if (action === 'vod_close') return vClose_(who, b);
    return { ok: false, error: 'unknown action' };
  });
}
var V_STAFF = {
  vod_todo: function (b, me) { return vTodo_(me); },
  vod_peek: function (b) { return vPeek_(b); }, vod_adm: function () { return vAdm_(); }, vod_adm_lec: function (b) { return vAdmLec_(b); }, vod_acc_set: function (b, me) { return vAccSet_(b, me); },
  vod_up_start: function (b, me) { return vUpStart_(b, me); }, vod_up_check: function (b, me) { return vUpCheck_(b, me); }, vod_set: function (b, me) { return vSet_(b, me); }, vod_hand: function (b, me) { return vHandSet_(b, me); }
};
function vInit_() { F_TABS.vod = V_TAB; Object.keys(V_HEAD).forEach(function (t) { PH[t] = V_HEAD[t]; }); }
/* 스크립트 속성은 요청마다 한 번에 읽음(하루에 읽을 수 있는 횟수가 정해져 있고 온 홈페이지가 함께 씀) */
function vp_(k) { var P = P_REQ.on && P_REQ.vp || PropertiesService.getScriptProperties().getProperties(); if (P_REQ.on) P_REQ.vp = P; return P[k] === undefined ? null : P[k]; }
function vOn_() { return String(vp_('VOD_ON') || '').trim().toLowerCase() === 'on'; }
function vNum_(k, d, lo, hi) { var v = vp_(k), n = v === null || String(v).trim() === '' ? d : Number(v); return n >= lo && n <= hi ? Math.round(n) : d; }
function vDays_() { return vNum_('VOD_DAYS', 30, 1, 400); }
/* 잠금을 풀기 전에 시트에 다 씀 — 안 그러면 바로 뒤 요청이 옛 줄 수를 보고 같은 줄에 덮어쓸 수 있음 */
function vLocked_(fn) { return fLocked_(function () { try { return fn(); } finally { SpreadsheetApp.flush(); } }); }
function vConf_() {
  var c = { lib: String(vp_('VOD_LIB') || '').trim(), key: String(vp_('VOD_KEY') || '').trim(), api: String(vp_('VOD_API_KEY') || '').trim(), days: vDays_(), life: vNum_('VOD_LIFE_SEC', 60, 10, 600), beat: vNum_('VOD_BEAT_SEC', 60, 10, 300) };
  c.ok = /^\d{1,12}$/.test(c.lib) && c.key.length >= 16; if (!c.ok) return { ok: false, error: 'vod_conf' };
  return c;
}
function vHex_(L) { return L.map(function (x) { return ('0' + ((x + 256) % 256).toString(16)).slice(-2); }).join(''); }
function vSha_(t) { return vHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t), Utilities.Charset.UTF_8)); }
function vCache_() { return CacheService.getScriptCache(); }

/* ── 영상 서비스(Bunny Stream) — 서비스를 바꾸면 이 네 개만 ── 공식 문서: bunny.net/docs/stream (12-28 읽음) */
function bAddr_(c, 키, 끝) {                                            // 재생 주소: token = SHA256(열쇠 + 영상 + 끝나는 때)
  return V_HOST.재생 + '/embed/' + c.lib + '/' + 키 + '?token=' + vSha_(c.key + 키 + 끝) + '&expires=' + 끝 +
    '&autoplay=false&preload=true&playsinline=true&disableIosPlayer=true&chromecast=false&disableAirPlay=true&rememberPosition=false&showSpeed=true' +
    '&levelCap=false&nativeHls=off&rememberSettings=true';                // 화질: 화면이 작아도 1080p 까지 · 사파리에서도 화질 메뉴 · 고른 것을 기억(12-29)
}
function bCall_(방법, 주소, 열쇠, 몸) {
  var o = { method: 방법, headers: { AccessKey: 열쇠, accept: 'application/json' }, muteHttpExceptions: true };
  if (몸) { o.contentType = 'application/json'; o.payload = JSON.stringify(몸); }
  var r = UrlFetchApp.fetch(주소, o), 답 = null; try { 답 = JSON.parse(r.getContentText()); } catch (err) { 답 = null; }
  return { st: r.getResponseCode(), 답: 답 };
}
function bNew_(c, 제목) {                                               // 빈 영상 하나 만들기 → 영상 번호
  var r = bCall_('post', V_HOST.영상 + '/library/' + c.lib + '/videos', c.api, { title: 제목 });
  return r.st === 200 && r.답 && V_VKEY.test(String(r.답.guid || '')) ? String(r.답.guid) : '';
}
function bSign_(c, 키) {                                                // 브라우저가 영상을 바로 올릴 표(6시간). 라이브러리 열쇠는 화면에 보내지 않음
  var 끝 = Math.floor(Date.now() / 1000) + 21600;
  return { 곳: V_HOST.영상 + '/tusupload', 머리: { AuthorizationSignature: vSha_(c.lib + c.api + 끝 + 키), AuthorizationExpire: String(끝), LibraryId: c.lib, VideoId: 키 } };
}
function bState_(c, 키) {                                               // 상태 번호(영상 조회): 0 만듦 1 올림 2 처리 3 변환 4 끝 5 · 6 실패 7 · 8 바로 보기
  var r = bCall_('get', V_HOST.영상 + '/library/' + c.lib + '/videos/' + 키, c.api); if (r.st !== 200 || !r.답) return null;
  var s = Number(r.답.status);
  return { 상태: s === 4 || s === 8 ? '보기됨' : s === 5 || s === 6 ? '실패' : s === 0 ? '올리는 중' : '준비중', 길이초: Math.max(0, Math.round(Number(r.답.length) || 0)), 진행: Math.max(0, Math.min(100, Number(r.답.encodeProgress) || 0)) };
}

/* ── 학생 계정 ── */
function vAccOf_(kh) { var L = pRowsT_(V_ACC); for (var i = 0; i < L.length; i++) if (L[i]['카카오해시'] === kh) return { i: i, r: L[i] }; return null; }
function vStu_(code) { return code ? pRowsT_('학생').filter(function (r) { return String(r['학생코드']) === code; })[0] || null : null; }
function vBad_(r) { return r['상태'] === '승인' ? '' : r['상태'] === '대기' ? 'pending' : 'blocked'; }
function vLogin_(b) {
  var code = str_(b.code, 512); if (!code || !/^[\w-]+$/.test(code)) return { ok: false, error: 'bad' };
  if (!vp_('KAKAO_REST_KEY') || !vp_('KAKAO_VOD_REDIRECT_URI')) return { ok: false, error: 'not_ready' };
  if (pGlobalBusy_()) return { ok: false, error: 'busy' }; pGlobalCount_();
  var ku = null; try { ku = kakaoUserId_(code, vp_('KAKAO_VOD_REDIRECT_URI')); } catch (err) { console.error('kakao'); }
  if (!ku) { pLog_('v_login_fail'); return { ok: false, error: 'kakao' }; }
  var kh = pHash_('k:' + ku.id), hit = vAccOf_(kh);
  if (!hit) {                                                           // 처음: 신청표 15분. 번호는 맞대기(해시)와 뒤 네 자리만 남기고 버림
    var ticket = pRandom_(); vCache_().put('vx_' + ticket, JSON.stringify({ k: kh, t: ku.tel ? pHash_('t:' + ku.tel) : '', e: ku.tel ? ku.tel.slice(-4) : '' }), V_TICKET);
    return { ok: false, error: 'need_apply', ticket: ticket, 글: vJoin_(), 먼저: vFirst_() };
  }
  var bad = vBad_(hit.r); if (bad) return { ok: false, error: bad, name: bad === 'pending' ? String(hit.r['적은이름'] || '') : '' };
  if (!pIn_(vStu_(hit.r['학생코드']))) return { ok: false, error: 'gone' };
  var token = pRandom_(); vCache_().put('vt_' + token, JSON.stringify({ k: kh }), V_TTL); pLog_('v_login_ok');
  return { ok: true, token: token, ttl: V_TTL };
}
function vApply_(b) {
  var ticket = str_(b.ticket, 80), raw = /^[0-9a-f]{64}$/.test(ticket) ? vCache_().get('vx_' + ticket) : null, k = raw ? fParse_(raw) : null;
  if (!k) return { ok: false, error: 'expired' };
  var name = str_(b.name, 20).replace(/\s+/g, ''), school = str_(b.school, 30), grade = str_(b.grade, 10);
  if (name.length < 2 || !school || !grade) return { ok: false, error: 'missing' };
  var 글 = vJoin_(); if (b.동의 !== true || str_(b.지문, 40) !== 글.지문) return { ok: false, error: 'join' };      // 동의가 없으면 아무것도 적지 않음
  if (pGlobalBusy_()) return { ok: false, error: 'busy' }; pGlobalCount_();
  var 번호 = '모름', code = '';
  if (k.t) { 번호 = '다름'; var L = pRowsT_('학생').filter(pIn_), 본 = L.filter(function (r) { return r['학생번호해시'] === k.t; });
    if (본.length === 1) { 번호 = '학생'; code = String(본[0]['학생코드']); }
    if (L.some(function (r) { return r['보호자번호해시'] === k.t; })) { 번호 = '보호자'; code = ''; } }      // 보호자 카카오로 신청한 것 — 승인 화면에 드러냄
  if (vFirst_()) {                                                       // 1월 5일 전: 22기가 아니면 적지 않고 돌려보냄
    var nh = pHash_('n:' + pName_(name)), 학교 = pSchool_(school);
    if (!pRowsT_('학생').some(function (r) { return vFirstIn_(r) && (code ? String(r['학생코드']) === code : r['이름해시'] === nh && pSchool_(r['학교']) === 학교); })) return { ok: false, error: 'first' };
  }
  var res = vLocked_(function () {
    P_REQ.rows[V_ACC] = null; if (vAccOf_(k.k)) return { ok: true, 있음: true };
    if (pRowsT_(V_ACC).filter(function (r) { return r['상태'] === '대기'; }).length >= V_PENDING_MAX) return { ok: false, error: 'busy' };
    vAdd_(V_ACC, { 카카오해시: k.k, 학생코드: cTxt_(code), 적은이름: cTxt_(name), 적은학교: cTxt_(school), 적은학년: cTxt_(grade), 뒷번호: cTxt_(k.e), 번호맞춤: 번호, 상태: '대기', 신청시각: new Date(), 승인시각: '', 승인한사람: '' });
    vAdd_(V_AGR, { 때: new Date(), 학생코드: cTxt_(code), 카카오해시: cTxt_(k.k), 판: cTxt_(글.판), 지문: cTxt_(글.지문), 글: cTxt_(vNoteTxt_(글)) });
    return { ok: true };
  });
  if (!res.ok) return res;
  vCache_().remove('vx_' + ticket); pLog_('v_apply'); if (!res.있음) vMail_('v_wmail', 10, '[수업 영상] 학생 계정 신청', '수업 영상 계정 신청이 들어왔습니다.\n\n· ' + maskName_(name) + ' 학생\n\n학생이 맞는지 보시고 승인해 주세요.\nhttps://theonemathsci.com/vod-admin.html');
  return { ok: true, pending: true };
}
function vAdd_(tab, v) { var sh = pSheet_(tab), head = pHead_(sh); sh.getRange(sh.getLastRow() + 1, 1, 1, head.length).setValues([head.map(function (h) { return v[h] === undefined ? '' : v[h]; })]); P_REQ.rows[tab] = null; }
function vMail_(열, 하루, 제목, 글, 더) {                               // 하루 몇 통까지(메일 한도 지킴)
  var k = 열 + '_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd'), n = Number(vCache_().get(k) || 0); if (n >= 하루) return false; vCache_().put(k, String(n + 1), V_TTL);
  try { MailApp.sendEmail({ to: [vp_('NOTIFY_EMAIL') || DEFAULT_EMAIL].concat(더 || []).join(','), subject: 제목, body: 글 + '\n\n시각: ' + fmt_(new Date()) }); return true; } catch (err) { console.error('vod mail'); return false; }
}
/* 누구인가: 요청마다 계정 줄과 학생 줄을 다시 봄. 계정을 끊거나 퇴원하면 로그인이 남아 있어도 바로 막힘. 요청에 학생 번호를 적어도 보지 않음 */
function vWho_(token) {
  token = str_(token, 80); var raw = /^[0-9a-f]{64}$/.test(token) ? vCache_().get('vt_' + token) : null, s = raw ? fParse_(raw) : null, hit = s && s.k ? vAccOf_(s.k) : null;
  if (!hit) return { ok: false, error: 'session' };
  if (hit.r['상태'] !== '승인') return { ok: false, error: 'blocked' };
  var sc = String(hit.r['학생코드'] || ''), st = vStu_(sc); if (!pIn_(st)) return { ok: false, error: 'gone' };
  return { ok: true, token: token, k: s.k, sc: sc, name: String(st['표시이름'] || '').trim(), 뒤: vTail_(hit.r['뒷번호']), bans: tBans_(st['반들']).map(tBanKey_).filter(String) };
}
function vTail_(v) { v = String(v === undefined || v === null ? '' : v).replace(/\D/g, ''); return v ? ('000' + v).slice(-4) : ''; }

/* ── 출석이 열쇠 ── 출결 탭에서 같은 학생 · 반 · 날은 마지막 줄이 맞음(fAbsRows_ 와 같음) */
function vAtt_() {                                                       // {'날짜|반키': {학생코드: 상태}}
  if (P_REQ.vatt) return P_REQ.vatt; var m = {};
  pRowsT_('출결').forEach(function (r) {
    var c = String(r['학생코드'] || '').trim(), k = tBanKey_(r['반']), d = pDay_(r['날짜']); if (!c || !k || !d) return;
    (m[d + '|' + k] = m[d + '|' + k] || {})[c] = String(r['상태'] || '').trim();
  });
  return (P_REQ.vatt = m);
}
function vKeys_(d) { return (Array.isArray(d.반들) ? d.반들 : []).map(tBanKey_).filter(String); }
/* '' = 열림 · absent = 결석 · unsaved = 아직 저장 안 함 · not found = 이 학생의 수업이 아님. 헷갈리면 닫음
 * 반 이름이 바뀌면 옛 이름의 「출석」 과 새 이름의 「결석」 이 함께 남을 수 있음 → 강의의 반이 지금 출석부에 없는 이름이면 그날 다른 줄의 결석도 봄 */
/* 출석 없이 열기(12-29 원장님 「일단 이번주꺼만 올려놓고서 다 열자」 · 「지난주도 열어」) ── 강의마다 원장 · 실장이 켜는 표시(d.모두). 출결 자료는 만들지도 바꾸지도 않음
 * 이 표시가 켜진 강의는 출석을 저장하지 않아도 그 반 학생 모두에게 열림. 「결석」 으로 저장된 학생은 그대로 막힘
 * 듣는 수업은 V_ALL 안의 것뿐: 표시가 남아 있어도 날짜나 반이 벗어나면 평소 규칙(1월 4일 수업부터) */
var V_ALL = { 부터: '2026-12-23', 까지: '2027-01-03', 반: /^22기/ };
function vAllOk_(d) { var L = Array.isArray(d.반들) ? d.반들 : [], t = String(d.날짜 || ''); return V_DAY.test(t) && t >= V_ALL.부터 && t <= V_ALL.까지 && L.length > 0 && L.every(function (b) { return V_ALL.반.test(String(b).trim()); }); }
function vAll_(d) { return d.모두 === true && vAllOk_(d); }
/* 학생마다 열기 · 닫기(12-30 원장님) ── 강의의 「따로」 칸 {학생코드: {v: 열기|닫기, 누가, 때}}. 원장 · 실장만 바꾸고, 없으면 자동(아래 규칙)
 * 규칙보다 앞서지만 그 수업의 학생에게만 듣고, 끝나는 날(vCan_)과 동의(vOpen_)는 그대로 지킴. 출결 · 정산 탭은 건드리지 않음
 * 같은 수업의 1부 · 2부는 함께 바뀜(vMates_). 시트로 직접 옮긴 영상은 앞 부의 「따로」 를 베껴 넣을 것 */
function vHand_(d, sc) { var m = d.따로, x = m && typeof m === 'object' && Object.prototype.hasOwnProperty.call(m, sc) ? m[sc] : null; return x && (x.v === '열기' || x.v === '닫기') ? x : null; }
/* 한 수업 묶기(1-1 원장님) ── 날짜가 같고 반이 겹치는 영상은 한 수업의 1부 · 2부. 따로 적어 두는 칸은 없음(날짜 · 반을 고치면 저절로 다시 묶임). 숨긴 것 · 실패한 것은 세지 않음
 * 차례: 시작 시각(다 적혀 있을 때) → 제목 끝의 「n부」(다 적혀 있을 때) → 올린 차례 */
var V_BU = /\s*[(（]?\s*(\d{1,2})\s*부\s*[)）]?\s*$/;
function vSeenRow_(x) { return !x.doc.숨김 && x.doc.상태 !== '실패'; }
function vMates_(d, id, 날) {                                             // 같은 수업의 다른 영상(숨긴 것도 — 손으로 연 것을 함께 옮기려고). 날 = 그 날짜의 줄만 미리 고른 것
  var L = (날 || fRows_('vod').filter(function (x) { return x.doc.날짜 === d.날짜; })).filter(function (x) { return x.id !== id && x.doc.상태 !== '실패'; }), K = vKeys_(d), 짝 = [], 더 = true;
  function 겹(x) { return vKeys_(x.doc).some(function (k) { return K.indexOf(k) >= 0; }); }
  while (더) { 더 = false; L.forEach(function (x) { if (짝.indexOf(x) >= 0 || !vSeenRow_(x) || !겹(x)) return; 짝.push(x); K = K.concat(vKeys_(x.doc)); 더 = true; }); }
  return 짝.concat(L.filter(function (x) { return !vSeenRow_(x) && 겹(x); }));
}
/* 이 영상이 든 수업: {들: 차례대로 [{id, doc}], 부: 몇 부(하나뿐이면 0), 제목: 「n부」 를 뗀 수업 이름} */
function vClass_(d, id, 날) {
  var 나 = { id: id, doc: d }, 들 = vSeenRow_(나) ? [나].concat(vMates_(d, id, 날).filter(vSeenRow_)) : [나];
  function 번호(x) { var m = V_BU.exec(String(x.doc.제목 || '')); return m ? Number(m[1]) : 0; }
  var 시 = 들.every(function (x) { return !!x.doc.시작; }), 번 = 들.every(번호);
  들.sort(function (a, b) { return (시 ? (a.doc.시작 < b.doc.시작 ? -1 : a.doc.시작 > b.doc.시작 ? 1 : 0) : 0) || (번 ? 번호(a) - 번호(b) : 0) || (Number(a.doc.올린때) || 0) - (Number(b.doc.올린때) || 0) || (a.id < b.id ? -1 : 1); });
  var 제 = String(들[0].doc.제목 || ''); return { 들: 들, 부: 들.length > 1 ? 들.map(function (x) { return x.id; }).indexOf(id) + 1 : 0, 제목: str_(들.length > 1 ? 제.replace(V_BU, '') || 제 : 제, 120) };
}
function vByDay_() { var m = {}; fRows_('vod').forEach(function (x) { (m[x.doc.날짜] = m[x.doc.날짜] || []).push(x); }); return m; }
function vName_(d, id) { var g = vClass_(d, id); return g.제목 + (g.부 ? ' · ' + g.부 + '부' : ''); }
function vHandFrom_(d, id) { var L = vMates_(d, id).filter(function (x) { return !x.doc.숨김; }); return L.length ? JSON.parse(JSON.stringify(L[0].doc.따로 || {})) : null; }
/* 「출석 없이 열기」 도 수업 하나로: 새로 붙은 영상은 앞 부를 따름 */
function vAllFrom_(d, id) { return vAllOk_(d) && vMates_(d, id).filter(vSeenRow_).some(function (x) { return vAll_(x.doc); }); }
function vHandSet_(b, me) {
  var id = str_(b.강의ID, 80), c = str_(b.학생코드, 40), to = str_(b.값, 4); if (!V_ID.test(id) || ['자동', '열기', '닫기'].indexOf(to) < 0) return { ok: false, error: 'bad' };
  var st = vStu_(c); if (!pIn_(st)) return { ok: false, error: 'student' }; var bans = tBans_(st['반들']).map(tBanKey_).filter(String);
  return vLocked_(function () {
    var T = fOpen_('vod'), d = fDocAt_(T, id), n = 0; if (!d || !vMine_(d, c, bans)) return { ok: false, error: 'not found' }; if (!(Date.now() < vEndMs_(d))) return { ok: false, error: 'old' };
    var 앞 = (vHand_(d, c) || { v: '자동' }).v, 새 = { v: to, 누가: me.role === '원장' ? '원장님' : me.role === '실장' ? '실장님' : me.name, 때: Date.now() };
    [id].concat(vMates_(d, id).map(function (x) { return x.id; })).forEach(function (i) { var e = fDocAt_(T, i); if (!e || !vMine_(e, c, bans)) return; var m = e.따로 && typeof e.따로 === 'object' ? e.따로 : {}; if (to === '자동') delete m[c]; else m[c] = 새; e.따로 = m; if (i === id) d = e; fPut_(T, i, e, me.name, new Date()); n++; });
    fWrite_(T); fAudit_(me, '영상 학생별', 'vod/' + id, c + ' ' + 앞 + ' → ' + to + (n > 1 ? ' · 함께 ' + n + '개' : ''));
    return { ok: true, 닫힘: vDoor_(d, c, bans), 자동: vDoor_(d, c, bans, true), 따로: vHandOut_(d, c), 함께: n };
  });
}
function vHandOut_(d, c) { var h = vHand_(d, c); return h ? { v: h.v, 누가: String(h.누가 || ''), 때: fmt_(new Date(Number(h.때) || 0)) } : null; }
function vMine_(d, sc, bans) { var A = vAtt_(); return vKeys_(d).some(function (k) { var m = A[d.날짜 + '|' + k]; return !vOut_(d, sc, k, bans) && (vIn_(d, sc, k, bans) || !!m && m[sc] !== undefined); }); }
/* 반에서 빠진 학생(1-1 원장님) ── 학생 탭 「나간반」 칸, 쉼표로. 지금 그 반이면(다시 등록) 이 칸은 보지 않음
 * 과목을 그만둠 = 「반들」 에서 반이 빠짐 → 출석이 저장돼 있어도, 따로 열어 두었어도 그 과목 이전 영상까지 닫힘(적지 않아도 됨)
 * 같은 과목에서 반 · 요일만 옮김 = 「반~YYYY-MM-DD」 를 적음 → 그날까지의 수업 영상은 그대로
 * 반이 통째로 끝났거나 이름이 바뀜(지금 출석부에 없는 반) → 저장된 출석대로. 이때도 막으려면 「반~퇴원」
 * 학원을 퇴원하면(상태) 이 칸과 상관없이 vWho_ 가 모두 막음 */
function vGone_() { if (P_REQ.vgone) return P_REQ.vgone; var G = {}; pRowsT_('학생').forEach(function (r) { tBans_(r['나간반']).forEach(function (x) { var m = /^(.+?)\s*~\s*(\d{4}-\d{2}-\d{2}|퇴원)$/.exec(String(x).trim()), k = m ? tBanKey_(m[1]) : '', c = String(r['학생코드'] || ''); if (k && c && pIn_(r)) { G[c] = G[c] || {}; if (G[c][k] !== '퇴원' && (m[2] === '퇴원' || !(G[c][k] >= m[2]))) G[c][k] = m[2]; } }); }); return P_REQ.vgone = G; }
function vLeft_(sc, k) { var g = vGone_()[sc]; return g && Object.prototype.hasOwnProperty.call(g, k) ? g[k] : ''; }
function vOut_(d, sc, k, bans) { if (vIn_(d, sc, k, bans)) return false; return vLeft_(sc, k) === '퇴원' || !!vT_()[k]; }
function vIn_(d, sc, k, bans) { if (bans.indexOf(k) >= 0) return true; var 날 = vLeft_(sc, k); return !!날 && 날 !== '퇴원' && String(d.날짜) <= 날; }
function vDoor_(d, sc, bans, 자동만) {
  var 손 = 자동만 ? null : vHand_(d, sc); if (손 && vMine_(d, sc, bans)) return 손.v === '열기' ? '' : 'shut';
  var K = vKeys_(d).filter(function (k) { return !vOut_(d, sc, k, bans); }), A = vAtt_(), 값 = [], 빈 = false, 속 = false; if (!K.length) return 'not found';
  K.forEach(function (k) { var m = A[d.날짜 + '|' + k], 내 = vIn_(d, sc, k, bans); if (내) 속 = true; if (m && m[sc] !== undefined) 값.push(m[sc]); else if (내 && !m) 빈 = true; });
  if (값.indexOf('결석') >= 0) return 'absent';
  var 모두 = vAll_(d); if ((값.length || 모두) && vOldAbs_(d)[sc]) return 'absent';
  if (모두) return 속 || 값.length ? '' : 'not found';
  if (값.length) return !빈 && 값.every(function (x) { return V_OPEN[x] === 1; }) ? '' : 'unsaved';      // 두 반을 이은 수업은 두 반 다 저장돼야 열림
  return 속 && 빈 ? 'unsaved' : 'not found';                             // 그 반은 저장됐는데 이 학생만 없으면(뒤에 들어온 학생) 이 학생의 수업이 아님
}
function vT_() { return P_REQ.vtc || (P_REQ.vtc = tClasses_()); }           // 지금 출석부의 반
/* 강의의 반 이름이 지금 출석부에 없을 때만: 그날 이 강의의 반이 아닌 이름으로 결석이 적힌 학생들 */
function vOldAbs_(d) {
  var K = vKeys_(d), T = vT_(), 표 = P_REQ.vold || (P_REQ.vold = {}), 열 = d.날짜 + '|' + K.join('|'), m; if (표[열]) return 표[열]; m = 표[열] = {};
  if (K.every(function (k) { return T[k]; })) return m; var A = vAtt_();
  Object.keys(A).forEach(function (x) { if (x.slice(0, 10) !== d.날짜 || K.indexOf(x.slice(11)) >= 0) return; Object.keys(A[x]).forEach(function (c) { if (A[x][c] === '결석') m[c] = 1; }); });
  return m;
}
function vMs_(v) { return V_DAY.test(String(v || '')) ? Date.parse(v + 'T00:00:00+09:00') : NaN; }
/* 끝나는 때는 여기 한 곳. 보기 · 남은 날 · 재생 주소 · 지우기가 모두 이 값을 따름
 * 보통은 수업 뒤 30일째 되는 날 끝까지. V_UNTIL 에 적힌 달의 수업은 그날 끝까지(더 늦은 쪽) — 12-29 원장님 「12월은 1월31일까지」 */
var V_UNTIL = { '2026-12': '2027-01-31' };
function vEndMs_(d) { var 끝 = vMs_(d.날짜) + (vDays_() + 1) * 864e5, 달 = V_UNTIL[String(d.날짜 || '').slice(0, 7)]; return 달 ? Math.max(끝, vMs_(달) + 864e5) : 끝; }
/* 처리방침 시행일(1월 5일) 전에는 22기 학생만 신청 · 승인됨. 그날부터는 저절로 풀림 */
var V_FIRST = { 까지: '2027-01-05', 반: /^22기/ };
function vFirst_() { return Date.now() < vMs_(V_FIRST.까지); }
function vFirstIn_(r) { return pIn_(r) && tBans_(r['반들']).some(function (b) { return V_FIRST.반.test(String(b).trim()); }); }
/* 도중에 꺼진 수업은 영상이 여러 토막 — 화면이 차례로 이어 틂. 한 토막이라도 이상하면 열지 않음 */
function vParts_(d) { var L = Array.isArray(d.토막들) ? d.토막들.slice() : []; if (L.length > 40 || !L.every(function (x) { return x && V_VKEY.test(String(x.영상키 || '')); })) return [];
  return L.sort(function (a, b) { return a.번호 - b.번호; }); }
function vCan_(who, d) {
  if (!d || d.상태 !== '보기됨' || d.숨김 || !vParts_(d).length) return 'not found';
  var a = vMs_(d.날짜), now = Date.now(); if (isNaN(a) || now < a) return 'not found';
  var 문 = vDoor_(d, who.sc, who.bans); if (문 === 'not found') return 문;
  return now >= vEndMs_(d) ? 'closed' : 문;
}
/* 새 날짜 먼저, 한 수업의 부는 붙여서 1부부터 */
function vOrder_(a, b) { return a.날짜 !== b.날짜 ? (a.날짜 < b.날짜 ? 1 : -1) : a.묶음 !== b.묶음 ? (a.시작 !== b.시작 ? (a.시작 < b.시작 ? 1 : -1) : a.묶음 < b.묶음 ? 1 : -1) : a.부 - b.부; }
function vList_(who) {
  var L = [], 본 = {}; pRowsT_(V_SEEN).forEach(function (r) { if (String(r['학생코드']) === who.sc) 본[r['강의ID']] = r; });
  var 날 = vByDay_(); fRows_('vod').forEach(function (x) {
    var d = x.doc, 왜 = vCan_(who, d); if (왜 === 'not found' || 왜 === 'closed') return; var s = 본[x.id], g = vClass_(d, x.id, 날[d.날짜]);
    L.push({ 강의ID: x.id, 묶음: g.들[0].id, 부: g.부, 수업: g.제목, 제목: str_(d.제목, 120), 날짜: d.날짜, 시작: d.시작 || '', 길이초: 왜 ? 0 : Number(d.길이초) || 0, 닫힘: 왜, 남은날: Math.max(0, Math.ceil((vEndMs_(d) - Date.now()) / 864e5) - 1), 본곳: 왜 || !s ? 0 : Number(s['자리초']) || 0 });
  });
  L.sort(vOrder_);
  return { ok: true, 이름: who.name, 강의: L };
}

/* ── 보기 전 안내와 동의(12-29 원장님) ── 영상을 처음 열 때 한 번. 동의한 줄이 없으면 vOpen_ 이 재생 주소를 주지 않음
 * 글을 고치면 V_NOTE_NO 를 하나 올림 → 모두에게 다시 물음. 번호를 잊어도 지문(글의 해시)이 달라져 다시 묻고, 볼 수 있는 날 수(VOD_DAYS)를 바꿔도 다시 물음
 * 적힌 것은 사실이어야 함: 저장하는 칸(V_HEAD)을 바꾸면 이 글도 함께 볼 것 */
var V_NOTE_NO = '2';                                                     // 2 = 12월 수업은 1월 31일까지 · 보관하는 곳(12-29)
function vNote_() {
  if (P_REQ.vnote) return P_REQ.vnote;
  var n = { 판: V_NOTE_NO, 제목: '영상을 보기 전에 읽어 주세요', 줄들: [
    ['본인만 봅니다', '내 계정을 다른 사람에게 빌려주지 않습니다.'],
    ['내려받기, 화면 녹화, 촬영, 공유를 하지 않습니다', '영상에는 선생님과 친구들의 목소리나 모습이 담길 수 있습니다.'],
    ['영상 위에 내 이름이 표시됩니다', '이름과 전화번호 뒤 네 자리가 보입니다.'],
    ['본 기록이 학원에 남습니다', '영상을 열고 닫은 때, 어디까지 얼마나 봤는지, 몇 번 열었는지, 중간에 멈춘 이유가 기록됩니다.'],
    ['정해진 기간에만 볼 수 있습니다', '수업한 날부터 ' + vDays_() + '일 동안 볼 수 있고, 그 뒤 지웁니다. 2026년 12월 수업은 2027년 1월 31일까지 볼 수 있습니다.'],
    ['영상은 독일에 있는 저장소에 보관합니다', 'BunnyWay(슬로베니아) 서비스를 이용합니다. 이름과 전화번호는 보내지 않지만, 영상을 볼 때의 접속 기록(IP 주소, 시각, 브라우저)은 그 서비스에 남을 수 있습니다.']
  ], 끝: '동의하면 동의한 때와 이 글이 함께 기록됩니다.', 확인: '위 내용을 읽었고 동의합니다' };
  n.지문 = 'h' + vSha_(n.판 + '\n' + vNoteTxt_(n)).slice(0, 12); return (P_REQ.vnote = n);
}
/* 신청할 때 받는 개인정보 동의(12-29) ── 처리방침 시행일 전에 쓰는 22기 때문에 신청 화면에서 따로 받음. 그 뒤에도 그대로 받음
 * 동의한 글은 영상_동의 탭에 판 「신청n」 으로 남음(보기 전 안내의 동의와는 따로) */
var V_JOIN_NO = '신청1';
function vJoin_() {
  var n = { 판: V_JOIN_NO, 제목: '개인정보 수집 · 이용 안내', 줄들: [
    ['쓰는 곳', '학생 본인 확인과 수업 영상 보여 주기'],
    ['받는 정보', '카카오 회원번호(알아볼 수 없게 바꿔 보관), 전화번호(학원 기록과 같은지만 보고 뒤 네 자리만 보관), 이름, 학교, 학년, 영상을 본 기록'],
    ['보관 기간', '수강이 끝난 날부터 3년. 그 전이라도 지워 달라고 하면 바로 지웁니다.'],
    ['영상을 보관하는 곳', 'BunnyWay(슬로베니아) 서비스의 독일 저장소. 이름과 전화번호는 보내지 않습니다.'],
    ['동의하지 않아도 됩니다', '수업은 그대로 들을 수 있습니다. 영상이 필요하면 학원에 말씀해 주세요.']
  ], 끝: '', 확인: '만 14세 이상이고, 위 내용에 동의합니다' };
  n.지문 = 'h' + vSha_(n.판 + '\n' + vNoteTxt_(n)).slice(0, 12); return n;
}
function vNoteTxt_(n) { return [n.제목].concat(n.줄들.map(function (x) { return x[0] + ' — ' + x[1]; }), n.끝, n.확인).join('\n'); }
/* '' = 지금 글에 동의함 · 'old' = 옛 글에만 동의함 · 'new' = 처음. 학생과 카카오 계정이 둘 다 맞아야 함(계정을 바꿔 승인하면 다시 물음) */
function vAgreed_(who) {
  var n = vNote_(), L = pRowsT_(V_AGR).filter(function (r) { return String(r['학생코드']) === who.sc && String(r['카카오해시']) === who.k && !/^신청/.test(String(r['판'])); });
  return L.some(function (r) { return String(r['판']) === n.판 && String(r['지문']) === n.지문; }) ? '' : L.length ? 'old' : 'new';
}
/* 화면이 보여 준 글의 판 · 지문을 함께 받음 — 그 사이 글이 바뀌었으면 남기지 않고 새 글을 돌려줌 */
function vAgree_(who, b) {
  var n = vNote_(); if (b.동의 !== true) return { ok: false, error: 'bad' };
  if (str_(b.판, 40) !== n.판 || str_(b.지문, 40) !== n.지문) return { ok: false, error: 'agree', 글: n, 바뀜: true };
  return vLocked_(function () {
    P_REQ.rows[V_AGR] = null; if (!vAgreed_(who)) return { ok: true };      // 두 번 눌러도 한 줄
    vAdd_(V_AGR, { 때: new Date(), 학생코드: cTxt_(who.sc), 카카오해시: cTxt_(who.k), 판: cTxt_(n.판), 지문: cTxt_(n.지문), 글: cTxt_(vNoteTxt_(n)) }); return { ok: true };
  });
}

/* ── 이름 표시가 서 있을 자리(%) ── 화면(watch.html)과 똑같은 셈. 씨앗은 보기마다 다름 */
function vPos_(씨, k) { var n = (씨 + k * 7919) % 233280; n = (n * 9301 + 49297) % 233280; var x = 3 + n % 58; n = (n * 9301 + 49297) % 233280; return x + ',' + (5 + n % 80); }
function vProof_(id, 번, k, 글, 자리) { return vSha_([id, 번, k, 글, 자리].join('|')); }

function vView_(id) { return V_VIEW.test(id) ? fParse_(vCache_().get('vv_' + id)) : null; }
function vKeep_(id, v) { vCache_().put('vv_' + id, JSON.stringify(v), V_TTL); }
function vEnd_(id) { vCache_().remove('vv_' + id); }
function vLog_(sc, 강, 일, 초, id) { try { pSheet_(V_LOG).appendRow([new Date(), cTxt_(sc), cTxt_(강), 일, 초 || 0, cTxt_(id.slice(0, 6))]); } catch (err) { console.error('vod log'); } }
function vSec_(v) { return Math.max(0, Math.min(86400, Math.floor(Number(v) || 0))); }
function vAddr_(c, d) { var 끝 = Math.min(Math.floor(Date.now() / 1000) + c.life, Math.floor(vEndMs_(d) / 1000)); return vParts_(d).map(function (x) { return { 주소: bAddr_(c, x.영상키, 끝), 길이초: Number(x.길이초) || 0 }; }); }
/* 어디까지 봤는지: 학생 · 강의마다 한 줄. 5분마다와 닫을 때만 씀. 잠금을 못 잡으면 다음에(보는 것을 막지 않음) */
function vSeen_(v, 초, 새) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(2000)) return false;
  try {
    P_REQ.rows[V_SEEN] = null; var L = pRowsT_(V_SEEN), now = new Date(), at = -1;
    for (var i = 0; i < L.length; i++) if (String(L[i]['학생코드']) === v.sc && String(L[i]['강의ID']) === v.L) { at = i; break; }
    if (at < 0) vAdd_(V_SEEN, { 학생코드: cTxt_(v.sc), 강의ID: cTxt_(v.L), 처음본때: now, 마지막본때: now, 본초: v.본 || 0, 자리초: 초, 가장멀리: 초, 횟수: 1 });
    else { var r = L[at], sh = pSheet_(V_SEEN), col = colIndex_(pHead_(sh)), 적 = { 마지막본때: now, 본초: (Number(r['본초']) || 0) + (v.본 || 0), 가장멀리: Math.max(Number(r['가장멀리']) || 0, 초), 횟수: (Number(r['횟수']) || 0) + (새 ? 1 : 0) }; if (!새) 적.자리초 = 초;
      Object.keys(적).forEach(function (h) { sh.getRange(at + 2, col[h] + 1).setValue(적[h]); }); P_REQ.rows[V_SEEN] = null; }
    v.본 = 0; v.쓴 = Date.now(); return true;
  } catch (err) { console.error('vod seen'); return false; } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
/* ── 열기 ── 한 학생은 한 번에 한 기기에서만: 새로 열면 앞의 것이 다음 확인에서 멈춤 */
function vOpen_(c, who, b) {
  var 강 = str_(b.강의ID, 80); if (!V_ID.test(강)) return { ok: false, error: 'bad' };
  var d = fDocAt_(fOpen_('vod'), 강), 왜 = vCan_(who, d); if (왜) return { ok: false, error: 왜 };
  var 동 = vAgreed_(who); if (동) return { ok: false, error: 'agree', 글: vNote_(), 바뀜: 동 === 'old' };      // 동의 전에는 주소도 보기도 만들지 않음
  var id = vSha_(pRandom_() + '|' + who.sc).slice(0, 32), 씨 = parseInt(vSha_(id + '|seed|' + c.key).slice(0, 8), 16) % 233280, 글 = (who.name || '학생') + (who.뒤 ? ' ' + who.뒤 : ''), now = Date.now();
  var 전 = pRowsT_(V_SEEN).filter(function (r) { return String(r['학생코드']) === who.sc && String(r['강의ID']) === 강; })[0], v = { sc: who.sc, L: 강, 씨: 씨, 글: 글, 번: 0, k: 0, 연때: now, 앞: 0, 앞때: now, 본: 0, 동: vNote_().지문 };
  v.앞 = 전 ? Number(전['자리초']) || 0 : 0; vSeen_(v, v.앞, true); vKeep_(id, v); vCache_().put('vs_' + who.sc, id, V_TTL); vLog_(who.sc, 강, '열기', v.앞, id);
  return { ok: true, 보기ID: id, 씨앗: 씨, 표시글: 글, 강의: { 강의ID: 강, 제목: vName_(d, 강), 날짜: d.날짜, 길이초: Number(d.길이초) || 0 }, 이어볼곳: v.앞, 토막: vAddr_(c, d), 다음초: c.beat };
}
/* ── 미리 보기(12-30) ── 원장 · 실장만(V_STAFF). VOD_ON 이 꺼져 있어도, 숨긴 강의도 됨. 이름 자리에는 「미리 보기」
 * 시트에 아무것도 적지 않고 보기 번호도 만들지 않음 → 본 기록 · 본 학생 수에 섞이지 않고, 학생이 보던 것도 끊지 않음 */
function vPeek_(b) {
  var 강 = str_(b.강의ID, 80), c = vConf_(); if (!V_ID.test(강)) return { ok: false, error: 'bad' }; if (!c.ok) return c;
  var d = fDocAt_(fOpen_('vod'), 강); if (!d || d.상태 !== '보기됨' || !vParts_(d).length) return { ok: false, error: 'not found' }; if (!(Date.now() < vEndMs_(d))) return { ok: false, error: 'closed' };
  return { ok: true, 보기ID: 'peek', 씨앗: parseInt(vSha_(pRandom_()).slice(0, 8), 16) % 233280, 표시글: '미리 보기', 강의: { 강의ID: 강, 제목: vName_(d, 강), 날짜: d.날짜, 길이초: Number(d.길이초) || 0 }, 이어볼곳: 0, 토막: vAddr_(c, d), 다음초: c.beat };
}
/* ── 보는 동안 1분마다 ── b = {보기ID, 번(1부터 하나씩), k(이름 표시 자리 번호), 증(화면에서 읽어 낸 이름 표시의 해시), 자리초, 새주소}
 * 여기서 계정 · 재원 · 출석 · 기간 · 다른 기기 · 이름 표시를 모두 다시 봄. 결석으로 바뀌었으면 여기서 닫힘
 * 자리 번호는 연 뒤 흐른 시간으로 정해짐. 앞의 요청을 베껴 되풀이하거나 이름을 한 자리에 붙박으면 곧 낡은 것이 됨('late', 잇달아 다섯 번이면 끝냄) */
function vBeat_(c, who, b) {
  var id = str_(b.보기ID, 40), v = vView_(id); if (!v || v.sc !== who.sc) return { ok: false, error: 'view' };
  var 초 = vSec_(b.자리초), now = Date.now(), 간 = 초 - v.앞; if (간 > 0) v.본 = (v.본 || 0) + Math.min(간, Math.ceil((now - v.앞때) / 1000 * 2) + 5); v.앞 = 초; v.앞때 = now;
  function 끝냄(왜, 일) { vSeen_(v, 초); vEnd_(id); if (일) vLog_(who.sc, v.L, 일, 초, id); return { ok: false, error: 왜 }; }
  var 산 = vCache_().get('vs_' + who.sc); if (산 && 산 !== id) return 끝냄('other', '다른 기기에서 엶');      // 캐시에서 이 칸만 먼저 사라졌으면 다른 기기가 아님
  var d = fDocAt_(fOpen_('vod'), v.L), 왜 = vCan_(who, d); if (왜) return 끝냄(왜, 왜 === 'absent' ? '결석으로 닫힘' : 왜 === 'shut' ? '학원에서 닫음' : '닫힘');
  if (v.동 !== vNote_().지문) return 끝냄('agree', '안내 글 바뀜');          // 보는 사이 글이 바뀌면 새 주소를 주지 않고 다시 물음
  var 번 = Number(b.번), k = Number(b.k);
  var 됨 = (번 === v.번 + 1 || (번 === v.번 && 번 > 0)) && k === Math.floor(k) && k >= v.k && k < 1e6 && str_(b.증, 64) === vProof_(id, 번, k, v.글, vPos_(v.씨, k));       // 같은 번은 답을 못 받아 다시 부른 것
  if (!됨) return 끝냄('mark', '이름 표시 없음');
  var 이제 = Math.floor((now - v.연때) / V_STEP);
  if (k < 이제 - 4 || k > 이제 + 1) { v.늦 = (v.늦 || 0) + 1; if (v.늦 >= 5) return 끝냄('view', '낡은 확인 되풀이'); vKeep_(id, v); return { ok: false, error: 'late', k: 이제 }; }
  v.번 = 번; v.k = k; v.늦 = 0; if (now - (v.쓴 || v.연때) > 300000) vSeen_(v, 초);
  vKeep_(id, v); vCache_().put('vs_' + who.sc, id, V_TTL); vCache_().put('vt_' + who.token, JSON.stringify({ k: who.k }), V_TTL);       // 보는 동안은 로그인을 이어 줌
  var out = { ok: true, 다음초: c.beat }; if (b.새주소 === true) out.토막 = vAddr_(c, d); return out;                                      // 주소는 필요할 때만 새로
}
function vClose_(who, b) {
  var id = str_(b.보기ID, 40), v = vView_(id); if (!v || v.sc !== who.sc) return { ok: true };
  var 초 = vSec_(b.자리초), 간 = 초 - v.앞; if (간 > 0) v.본 = (v.본 || 0) + Math.min(간, Math.ceil((Date.now() - v.앞때) / 1000 * 2) + 5);
  vSeen_(v, 초); vEnd_(id); vLog_(who.sc, v.L, '닫기', 초, id); return { ok: true };
}

/* ══ 원장님 · 실장님 ══ */
function vKnown_() {                                                     // 올릴 때 받아 주는 반: 지금 출석부의 반 + 출결에 적힌 반
  var m = {}; Object.keys(vT_()).forEach(function (k) { m[k] = 1; }); Object.keys(vAtt_()).forEach(function (x) { m[x.slice(11)] = 1; }); return m;
}
function vNow_(d) { var a = vMs_(d.날짜); return !isNaN(a) && a <= Date.now() && Date.now() < vEndMs_(d); }
function vUnsaved_(d) { if (vAll_(d)) return []; var A = vAtt_(), T = vT_(); return (d.반들 || []).filter(function (b) { var k = tBanKey_(b); return T[k] && !A[d.날짜 + '|' + k]; }); }
/* 출석부에 없는 반 이름(이름이 바뀐 반) — 저장된 출석이 없거나, 새 이름으로 결석이 적힌 학생이 있으면 다시 골라야 함 */
function vStale_(d) { var A = vAtt_(), T = vT_(), 옛 = vOldAbs_(d); return (d.반들 || []).filter(function (b) { var k = tBanKey_(b), m = A[d.날짜 + '|' + k]; return !T[k] && (!m || Object.keys(m).some(function (c) { return 옛[c]; })); }); }
/* 저장을 안 해서 영상이 닫혀 있는 수업 — 선생님은 자기 반만, 원장님 · 실장님은 모두 */
function vTodo_(me) {
  var L = [], 있 = {}, 날 = vByDay_(); fRows_('vod').forEach(function (x) { var d = x.doc; if (d.숨김 || !vNow_(d)) return; vUnsaved_(d).forEach(function (b) { var 열 = d.날짜 + '|' + tBanKey_(b); if (있[열] || !tCan_(me, tBanKey_(b))) return; 있[열] = 1; L.push({ 반: b, 날짜: d.날짜, 제목: vClass_(d, x.id, 날[d.날짜]).제목, 잠김: !tDay_(d.날짜, me).edit }); }); });
  L.sort(function (a, b) { return a.날짜 < b.날짜 ? 1 : -1; }); return { ok: true, 할일: L };
}
function vAdm_() {
  var stu = pRowsT_('학생').filter(pIn_), 학 = stu.map(function (r) { return { c: String(r['학생코드']), n: String(r['표시이름'] || ''), g: pGradeLabel_(r['학교'], r['학년']), b: tBans_(r['반들']) }; });
  학.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  var A = vAtt_(), T = vT_(), F = {}, 반학생 = {}, 학반 = {}; stu.forEach(function (r) { 학반[String(r['학생코드'])] = tBans_(r['반들']).map(tBanKey_); tBans_(r['반들']).map(tBanKey_).forEach(function (k) { if (k) (반학생[k] = 반학생[k] || []).push(String(r['학생코드'])); }); });
  try { F = fAbsBan_(fRows_('plan')); } catch (err) { F = {}; }
  var 계정 = pRowsT_(V_ACC).filter(function (r) { return /^[0-9a-f]{64}$/.test(String(r['카카오해시'] || '')); }).map(function (r) {
    var code = String(r['학생코드'] || ''), 추 = '', nh; if (!code && r['상태'] === '대기') { nh = pHash_('n:' + pName_(r['적은이름'])); var L = stu.filter(function (s) { return s['이름해시'] === nh && pSchool_(s['학교']) === pSchool_(r['적은학교']); }); if (L.length === 1) 추 = String(L[0]['학생코드']); }
    var s = vStu_(code);
    return { id: r['카카오해시'].slice(0, 16), 이름: r['적은이름'], 학교: r['적은학교'], 학년: r['적은학년'], 뒷번호: vTail_(r['뒷번호']), 번호: r['번호맞춤'], 상태: r['상태'], 신청: fmt_(r['신청시각']), 승인: fmt_(r['승인시각']), 승인한사람: r['승인한사람'], 학생: code || 추, 학생이름: s ? String(s['표시이름'] || '') : '', 재원: pIn_(s) };
  }).reverse();
  var 본 = {}; pRowsT_(V_SEEN).forEach(function (r) { 본[r['강의ID']] = (본[r['강의ID']] || 0) + 1; });
  var 날 = vByDay_(), 강의 = fRows_('vod').map(function (x) {
    var d = x.doc, g = vClass_(d, x.id, 날[d.날짜]), n = { 열림: 0, 결석: 0 }, 있 = {}, 따 = 0; vKeys_(d).forEach(function (k) { var m = A[d.날짜 + '|' + k] || {}; Object.keys(m).forEach(function (c) { 있[c] = 1; }); if (vAll_(d)) { (반학생[k] || []).forEach(function (c) { 있[c] = 1; }); Object.keys(vGone_()).forEach(function (c) { if (vIn_(d, c, k, [])) 있[c] = 1; }); } }); Object.keys(d.따로 || {}).forEach(function (c) { if (학반[c] && vMine_(d, c, 학반[c])) { 있[c] = 1; 따++; } });
    Object.keys(있).forEach(function (c) { if (!학반[c]) return; var w = vDoor_(d, c, 학반[c]); if (!w) n.열림++; if (w === 'absent') n.결석++; });
    var 없 = 0; vKeys_(d).forEach(function (k) { var m = A[d.날짜 + '|' + k]; if (m) (반학생[k] || []).forEach(function (c) { if (!있[c]) { 있[c] = 1; 없++; } }); });      // 저장할 때 명단에 없던 학생
    return { 강의ID: x.id, 묶음: g.들[0].id, 부: g.부, 수업: g.제목, 제목: d.제목, 반들: d.반들, 날짜: d.날짜, 시작: d.시작 || '', 상태: d.상태, 숨김: !!d.숨김, 모두: vAll_(d), 모두됨: vAllOk_(d), 길이초: Number(d.길이초) || 0, 기간: vNow_(d), 저장안함: vUnsaved_(d), 모르는반: vStale_(d),
      정산없음: (d.반들 || []).filter(function (b) { var k = tBanKey_(b); return T[k] && !(F[k] && F[k].length); }), 줄없음: 없, 열림: n.열림, 결석: n.결석, 따로: 따, 본사람: 본[x.id] || 0 };
  });
  강의.sort(vOrder_);
  var 반 = Object.keys(T).map(function (k) { return { 반: T[k].ban, n: T[k].n }; }); 반.sort(function (a, b) { return a.반.localeCompare(b.반, 'ko'); });
  return { ok: true, 오늘: tToday_(), 켜짐: vOn_(), 준비: vConf_().ok === true, 올리기: !!(vConf_().ok && vConf_().api), 날수: vDays_(), 계정: 계정, 학생: 학, 반: 반, 강의: 강의, 비용: fParse_(vp_('VOD_COST_LAST')) || null, 한도: Number(vp_('VOD_COST_MAX')) || 0, 비용열쇠: !!vp_('VOD_COST_KEY') };
}
/* 한 수업의 학생들: 출석 값 · 영상이 열리는지 · 어디까지 봤는지. 결석 ↔ 영상은 화면이 정산의 fee_absent 를 그대로 부름(값은 한 곳) */
function vAdmLec_(b) {
  var id = str_(b.강의ID, 80), d = V_ID.test(id) ? fDocAt_(fOpen_('vod'), id) : null; if (!d) return { ok: false, error: 'not found' };
  var A = vAtt_(), g = vClass_(d, id), 본 = {}, 계 = {}, out = []; pRowsT_(V_SEEN).forEach(function (r) { 본[r['강의ID'] + '|' + r['학생코드']] = r; }); pRowsT_(V_ACC).forEach(function (r) { if (r['상태'] === '승인') 계[String(r['학생코드'])] = 1; });
  var 반들 = []; g.들.forEach(function (x) { (x.doc.반들 || []).forEach(function (bn) { if (반들.map(tBanKey_).indexOf(tBanKey_(bn)) < 0) 반들.push(bn); }); });
  function 봄(r) { return { 자리초: r ? Number(r['자리초']) || 0 : 0, 가장멀리: r ? Number(r['가장멀리']) || 0 : 0, 본초: r ? Number(r['본초']) || 0 : 0, 횟수: r ? Number(r['횟수']) || 0 : 0, 때: r ? fmt_(r['마지막본때']) : '' }; }
  pRowsT_('학생').forEach(function (r) {
    var c = String(r['학생코드'] || ''), bans = tBans_(r['반들']).map(tBanKey_), 줄 = []; if (!c) return;
    반들.forEach(function (bn) { var k = tBanKey_(bn), m = A[d.날짜 + '|' + k]; if (m && m[c] !== undefined) 줄.push({ 반: bn, 값: m[c] }); else if (pIn_(r) && vIn_(d, c, k, bans)) 줄.push({ 반: bn, 값: '' }); });
    if (!줄.length) return; var 제 = vMine_(d, c, bans) ? { id: id, doc: d } : g.들.filter(function (x) { return vMine_(x.doc, c, bans); })[0] || { id: id, doc: d }, 왜 = pIn_(r) && !반들.map(tBanKey_).every(function (k) { return vOut_(d, c, k, bans); }) ? vDoor_(제.doc, c, bans) : 'gone';      // 한 부만 들은 학생은 그 부로 봄
    out.push(Object.assign({ c: c, n: String(r['표시이름'] || ''), 강의ID: 제.id, 줄: 줄, 닫힘: 왜, 자동: 왜 === 'gone' ? 왜 : vDoor_(제.doc, c, bans, true), 따로: 왜 === 'gone' ? null : vHandOut_(제.doc, c), 계정: !!계[c], 부: g.들.map(function (x) { return 봄(본[x.id + '|' + c]); }) }, 봄(본[id + '|' + c])));
  });
  out.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  return { ok: true, 강의ID: id, 제목: g.제목, 부들: g.들.map(function (x, i) { return { 강의ID: x.id, 부: g.부 ? i + 1 : 0, 길이초: Number(x.doc.길이초) || 0 }; }), 날짜: d.날짜, 길이초: Number(d.길이초) || 0, 끝남: !(Date.now() < vEndMs_(d)), 바꿀수있음: d.날짜 >= F_ABS_FROM, 학생: out };
}
/* 계정 승인 · 거절 · 끊기. 승인할 때 학생과 뒷번호를 이음. 한 학생에 계정은 하나 */
function vAccSet_(b, me) {
  var id = str_(b.id, 16), to = str_(b.상태, 4), code = str_(b.학생코드, 40), 뒤 = str_(b.뒷번호, 4);
  if (!/^[0-9a-f]{16}$/.test(id) || V_ST.indexOf(to) < 1) return { ok: false, error: 'bad' };
  if (to === '승인' && (!pIn_(vStu_(code)) || !/^\d{4}$/.test(뒤))) return { ok: false, error: 뒤 && /^\d{4}$/.test(뒤) ? 'student' : 'tail' };
  if (to === '승인' && vFirst_() && !vFirstIn_(vStu_(code))) return { ok: false, error: 'first' };
  return vLocked_(function () {
    P_REQ.rows[V_ACC] = null; var L = pRowsT_(V_ACC), at = [], 겹 = false;
    L.forEach(function (r, i) { var 내 = String(r['카카오해시']).slice(0, 16) === id; if (내) at.push(i); else if (to === '승인' && r['상태'] === '승인' && String(r['학생코드']) === code) 겹 = true; });
    if (at.length !== 1) return { ok: false, error: 'not found' }; if (겹) return { ok: false, error: 'dup' };
    var sh = pSheet_(V_ACC), col = colIndex_(pHead_(sh)), v = { 상태: to }; if (to === '승인') { v.학생코드 = cTxt_(code); v.뒷번호 = cTxt_(뒤); v.승인시각 = new Date(); v.승인한사람 = cTxt_(me.name); }
    Object.keys(v).forEach(function (h) { sh.getRange(at[0] + 2, col[h] + 1).setValue(v[h]); }); P_REQ.rows[V_ACC] = null;
    fAudit_(me, '영상 계정', '영상_계정/' + id.slice(0, 6), L[at[0]]['상태'] + ' → ' + to); return { ok: true };
  });
}
/* ── 사람이 올리기 ── 반 · 날짜를 고르고 파일을 고르면: 여기서 강의 줄과 빈 영상을 만들고, 브라우저가 Bunny 로 바로 올림(우리 서버를 지나지 않음)
 * 자동 녹화가 붙으면 같은 꼴의 줄을 녹화 쪽이 적음 */
function vWhen_(b) {
  var K = vKnown_(), T = vT_(), 반 = [], 본 = {}; (Array.isArray(b.반들) ? b.반들.slice(0, 6) : []).forEach(function (x) { var k = tBanKey_(str_(x, 80)); if (k && K[k] && !본[k]) { 본[k] = 1; 반.push(T[k] ? T[k].ban : str_(x, 80)); } });
  var day = str_(b.날짜, 10), t = vMs_(day); if (!반.length || 반.length !== (b.반들 || []).length) return { error: 'ban' };
  if (isNaN(t) || Utilities.formatDate(new Date(t), 'Asia/Seoul', 'yyyy-MM-dd') !== day || day > tToday_()) return { error: 'date' };
  return { 반들: 반, 날짜: day };
}
function vUpStart_(b, me) {
  var c = vConf_(); if (!c.ok || !c.api) return { ok: false, error: 'vod_conf' };
  if (b.강의ID) {                                                        // 올리다 끊긴 것: 같은 영상에 이어서
    var 옛 = V_ID.test(str_(b.강의ID, 80)) ? fDocAt_(fOpen_('vod'), str_(b.강의ID, 80)) : null; if (!옛 || 옛.상태 !== '올리는 중' || !vParts_(옛).length) return { ok: false, error: 'not found' };
    return Object.assign({ ok: true, 강의ID: 옛.강의ID }, bSign_(c, vParts_(옛)[0].영상키));
  }
  var w = vWhen_(b); if (w.error) return { ok: false, error: w.error };
  if (vEndMs_({ 날짜: w.날짜 }) <= Date.now()) return { ok: false, error: 'old' };
  var id = 'L' + w.날짜.replace(/-/g, '') + '_M' + pRandom_().slice(0, 8), 키 = bNew_(c, id); if (!키) return { ok: false, error: 'service' };        // Bunny 에는 강의 번호만 보냄(반 · 이름 없음)
  var 제목 = str_(b.제목, 80) || w.반들.join(' · '), res = vLocked_(function () {
    var T = fOpen_('vod'); fPut_(T, id, { 따로: vHandFrom_(w, id) || {}, 모두: vAllFrom_(w, id), 강의ID: id, 반들: w.반들, 날짜: w.날짜, 시작: /^\d{2}:\d{2}$/.test(b.시작 || '') ? b.시작 : '', 제목: 제목, 상태: '올리는 중', 길이초: 0, 토막들: [{ 번호: 1, 영상키: 키, 길이초: 0 }], 올린사람: me.name, 올린때: Date.now() }, me.name, new Date()); fWrite_(T);
    var 부 = vMates_(w, id).filter(vSeenRow_).length; fAudit_(me, '영상 올림', 'vod/' + id, 제목 + (부 ? ' · ' + (부 + 1) + '부' : '')); return { ok: true, 부: 부 ? 부 + 1 : 0 };
  });
  return res.ok ? Object.assign({ ok: true, 강의ID: id, 부: res.부 }, bSign_(c, 키)) : res;
}
/* 변환이 끝났는지 물어보고, 끝났으면 학생에게 보이게 함 */
function vUpCheck_(b, me) { var c = vConf_(), id = str_(b.강의ID, 80); if (!c.ok || !c.api) return { ok: false, error: 'vod_conf' }; return V_ID.test(id) ? vCheck_(c, id, me.name) : { ok: false, error: 'bad' }; }
function vCheck_(c, id, 누) {
  var d = fDocAt_(fOpen_('vod'), id), P = d ? vParts_(d) : []; if (!P.length) return { ok: false, error: 'not found' }; if (d.상태 === '보기됨') return { ok: true, 상태: d.상태, 진행: 100 };
  var 답 = P.map(function (x) { return bState_(c, x.영상키); }); if (답.some(function (x) { return !x; })) return { ok: false, error: 'service' };
  var 차례 = ['실패', '올리는 중', '준비중', '보기됨'], 상 = 차례[Math.min.apply(null, 답.map(function (x) { return 차례.indexOf(x.상태); }))], 진 = Math.min.apply(null, 답.map(function (x) { return x.상태 === '보기됨' ? 100 : x.진행; }));
  if (상 !== d.상태) { var res = vLocked_(function () {
    var T = fOpen_('vod'), e = fDocAt_(T, id); if (!e) return { ok: false, error: 'not found' }; e.상태 = 상;
    if (상 === '보기됨') { e.토막들.forEach(function (x) { P.forEach(function (p, i) { if (p.영상키 === x.영상키) x.길이초 = 답[i].길이초; }); }); e.길이초 = 답.reduce(function (a, x) { return a + x.길이초; }, 0); }
    fPut_(T, id, e, 누, new Date()); fWrite_(T); return { ok: true }; }); if (!res.ok) return res; }
  return { ok: true, 상태: 상, 진행: 진 };
}
/* 잘못 이은 것 고치기 · 숨기기(영상을 지우지는 않음) */
function vSet_(b, me) {
  var id = str_(b.강의ID, 80), q = b.바꿈; if (!V_ID.test(id) || !q || typeof q !== 'object') return { ok: false, error: 'bad' };
  return vLocked_(function () {
    var T = fOpen_('vod'), d = fDocAt_(T, id); if (!d) return { ok: false, error: 'not found' };
    if (q.숨김 !== undefined) d.숨김 = q.숨김 === true; if (q.제목 !== undefined) d.제목 = str_(q.제목, 80) || d.제목;
    if (q.반들 !== undefined || q.날짜 !== undefined) { var w = vWhen_({ 반들: q.반들 === undefined ? d.반들 : q.반들, 날짜: q.날짜 === undefined ? d.날짜 : q.날짜 }); if (w.error) return { ok: false, error: w.error }; d.반들 = w.반들; d.날짜 = w.날짜; var 손 = vHandFrom_(d, id); if (손) { d.따로 = 손; d.모두 = vAllFrom_(d, id); } if (d.모두 && !vAllOk_(d)) d.모두 = false; }
    if (q.모두 !== undefined) { if (q.모두 === true && !vAllOk_(d)) return { ok: false, error: 'week' }; d.모두 = q.모두 === true; if (!d.숨김) vMates_(d, id).filter(vSeenRow_).forEach(function (x) { var e = fDocAt_(T, x.id); if (!e || (d.모두 && !vAllOk_(e))) return; e.모두 = d.모두; fPut_(T, x.id, e, me.name, new Date()); }); }
    fPut_(T, id, d, me.name, new Date()); fWrite_(T); fAudit_(me, '영상 고침', 'vod/' + id, Object.keys(q).map(function (k) { return k + ' ' + str_(Array.isArray(q[k]) ? q[k].join(',') : q[k], 60); }).join(' · ')); return { ok: true };
  });
}

/* ══ 저절로 도는 것 ══ 편집기에서 vodSetup() 한 번 → 탭 네 개. vodTick 은 편집기 「트리거」 화면에서 10분마다로 만듦
 * (12-29 WIN: 코드로 트리거를 만들면 홈페이지 서버에 없던 권한이 새로 필요해져 뺌) */
function vodSetup() {
  vReq_(function () { Object.keys(V_HEAD).forEach(function (t) { pSheet_(t); }); });
  console.log('영상 탭 준비됨 · 켜짐 ' + vOn_() + ' · 설정 ' + (vConf_().ok ? '됨' : '빠진 것 있음') + ' · 올리기 열쇠 ' + (vp_('VOD_API_KEY') ? '있음' : '없음') + ' · 비용 열쇠 ' + (vp_('VOD_COST_KEY') ? '있음' : '없음'));
}
/* 설정 확인(편집기에서 돌림): 있음/없음과 Bunny 응답만 적음. 값은 적지 않음 */
function vodCheck() {
  var 있 = function (k) { return k + ' ' + (String(vp_(k) || '').trim() ? '있음' : '없음'); }, c = vConf_(), st = 0;
  if (c.ok && c.api) try { st = bCall_('get', V_HOST.영상 + '/library/' + c.lib + '/videos?page=1&itemsPerPage=1', c.api).st; } catch (err) { st = -1; }
  console.log(['VOD_LIB', 'VOD_API_KEY', 'VOD_KEY', 'VOD_COST_KEY', 'VOD_COST_MAX', 'KAKAO_VOD_REDIRECT_URI', 'KAKAO_REST_KEY'].map(있).join(' · ') + '\n꼴 ' + (c.ok ? '맞음' : '틀림') + ' · 카카오 주소 ' + (String(vp_('KAKAO_VOD_REDIRECT_URI') || '').trim() === 'https://theonemathsci.com/watch.html' ? '맞음' : '다름') +
    ' · Bunny 응답 ' + (st === 200 ? '성공' : '실패 ' + st) + ' · 학생에게 ' + (vOn_() ? '열림' : '닫힘') + ' · 지우기 ' + (vDelOn_() ? '켜짐' : '꺼짐') + ' · 지울 영상 ' + vReq_(function () { return vOldLec_().length; }) + '개');
}
/* 한 달 지난 영상 지우기 — 스크립트 속성 VOD_DEL = on 일 때만. 학생에게 닫히고 하루 뒤 Bunny 에서 지움(되돌릴 수 없음). 강의 줄과 본 기록은 남김. 한 번에 3개 */
function vDelOn_() { return String(vp_('VOD_DEL') || '').trim().toLowerCase() === 'on'; }
function vOldLec_() { return fRows_('vod').filter(function (x) { return x.doc.상태 !== '지움' && vParts_(x.doc).length && Date.now() >= vEndMs_(x.doc) + 864e5; }); }
function vDelOld_(c) {
  if (!vDelOn_() || !c.api) return;
  vOldLec_().slice(0, 3).forEach(function (x) {
    var ok = vParts_(x.doc).every(function (p) { var st = bCall_('delete', V_HOST.영상 + '/library/' + c.lib + '/videos/' + p.영상키, c.api).st; return st === 200 || st === 404; }); if (!ok) { console.error('vod del'); return; }
    vLocked_(function () { var T = fOpen_('vod'), d = fDocAt_(T, x.id); if (!d) return; d.상태 = '지움'; d.지운때 = Date.now(); fPut_(T, x.id, d, '자동', new Date()); fWrite_(T); });
  });
}
function vodTick() {
  if (!vOn_() || maintOn_()) return; var c = vConf_(); if (!c.ok) return;
  vReq_(function () {
    if (c.api) fRows_('vod').filter(function (x) { return !x.doc.숨김 && (x.doc.상태 === '준비중' || (x.doc.상태 === '올리는 중' && Date.now() - (Number(x.doc.올린때) || 0) < 2 * 864e5)); })      // 이틀 넘게 멈춘 올리기는 묻지 않음(이어 올리기 한도)
      .sort(function (a, b) { return (a.doc.상태 === '준비중' ? 0 : 1) - (b.doc.상태 === '준비중' ? 0 : 1) || (Number(b.doc.올린때) || 0) - (Number(a.doc.올린때) || 0); }).slice(0, 10).forEach(function (x) { try { vCheck_(c, x.id, '자동'); } catch (err) { console.error('vod check'); } });
    try { vDelOld_(c); } catch (err) { console.error('vod del'); }
    var 오늘 = tToday_(), 앞 = fParse_(vp_('VOD_COST_LAST')) || {}; if (vp_('VOD_COST_KEY') && 앞.날 !== 오늘) { try { vCost_(c, 오늘, 앞); } catch (err) { console.error('vod cost'); } }
  });
}
/* 한 달 비용 어림 = 지금 쌓인 양 × 저장 값 + 이달 내보낸 양 × 전송 값(싼 전송망 0.005달러). 가장 적어도 1달러. 1달러 = VOD_WON(기본 1,450원, 가정) */
function vCost_(c, 오늘, 앞) {
  var r = bCall_('get', V_HOST.계정 + '/videolibrary/' + c.lib, String(vp_('VOD_COST_KEY')).trim()), 답 = r.답 || {}, 저 = Number(답.StorageUsage), 전 = Number(답.TrafficUsage);
  var 새 = { 날: 오늘, 알림: 앞.알림 || '' }, 달 = 오늘.slice(0, 7), 한 = Number(vp_('VOD_COST_MAX')) || 0, 글;
  if (r.st !== 200 || !(저 >= 0) || !(전 >= 0)) { 새.틀림 = true; PropertiesService.getScriptProperties().setProperty('VOD_COST_LAST', JSON.stringify(새)); return; }
  새.저장GB = Math.round(저 / 1e8) / 10; 새.전송GB = Math.round(전 / 1e8) / 10; 새.원 = Math.round(Math.max(1, 저 / 1e9 * 0.01 + 전 / 1e9 * (Number(vp_('VOD_NET_USD')) || 0.005)) * (Number(vp_('VOD_WON')) || 1450));
  if (한 > 0 && 새.원 >= 한 && 새.알림 !== 달) {
    글 = '이달 수업 영상 비용이 정하신 금액을 넘었습니다.\n\n어림 ' + 새.원 + '원 (정한 금액 ' + 한 + '원)\n쌓인 영상 ' + 새.저장GB + 'GB · 이달 내보낸 양 ' + 새.전송GB + 'GB\n\nBunny 화면의 청구 금액과 견주어 보시고, 멈추시려면 창구에 「수업 영상을 꺼 주세요」 라고 말씀해 주세요.';
    if (vMail_('v_cost', 2, '[수업 영상] 이달 비용 ' + 새.원 + '원 — 정한 금액을 넘음', 글, String(vp_('VOD_COST_MAIL') || '').split(',').map(function (x) { return x.trim(); }).filter(String))) 새.알림 = 달;
  }
  PropertiesService.getScriptProperties().setProperty('VOD_COST_LAST', JSON.stringify(새));
}
