/* 입시 자료실(창체 활동 모음 · 추천 도서) 공통 — 12-15 MAT
   - 전체 자료는 이 파일에 없음. 서버(앱스 스크립트 member_*)가 허가를 확인한 뒤에만 보냄(지침 「지킬 것」).
   - 공개 맛보기(책 10권 · 이달의 활동 1개)도 서버 member_taste 로 받음.
   - window.MZ_DEMO 가 있으면(견본 화면 만들 때만, 공개 사이트엔 없음) 서버 대신 그 자료를 씀.
   - 값은 모두 E() 로 막아서 넣음. 주소는 http(s) 만. */
(function () {
  const Q = new URLSearchParams(location.search);
  const DEMO = window.MZ_DEMO || null;
  const MZ = window.MZ = { demo: DEMO, view: DEMO ? (Q.get("v") || "member") : "" };
  const E = MZ.E = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const U = MZ.U = u => /^https?:\/\/[^\s"'<>]+$/.test(String(u || "")) ? String(u) : "";
  MZ.NOTICE = "참여해도 생기부에 꼭 적히는 것은 아닙니다. 적을 수 있는지는 학교가 정하니, 신청 전에 담임선생님께 확인하세요.";
  MZ.ERR = { session: "로그인이 끝났습니다. 다시 로그인해 주세요.", busy: "서버가 바쁩니다. 잠시 뒤 다시 눌러 주세요.", not_ready: "준비 중입니다. 조금 뒤 다시 와 주세요.",
             kakao: "카카오 로그인을 확인하지 못했습니다. 다시 눌러 주세요.", expired: "시간이 지났습니다. 카카오 로그인부터 다시 해 주세요.", bad: "다시 시도해 주세요.", maint: "잠시 점검 중입니다." };

  /* 회원 세션(localStorage m_token · m_exp). 허가 여부는 토큰이 아니라 서버가 자료를 줄 때마다 다시 봄 */
  MZ.token = () => { try { const t = localStorage.getItem("m_token"), e = Number(localStorage.getItem("m_exp") || 0); return t && e > Date.now() ? t : null; } catch (e) { return null; } };
  MZ.keep = (t, sec) => { try { localStorage.setItem("m_token", t); localStorage.setItem("m_exp", String(Date.now() + (sec || 7200) * 1000)); } catch (e) {} };
  MZ.drop = () => { try { localStorage.removeItem("m_token"); localStorage.removeItem("m_exp"); } catch (e) {} };

  MZ.post = async (data, ms) => {
    if (DEMO) return DEMO.post ? DEMO.post(data, MZ.view) : { ok: false, error: "not_ready" };
    if (typeof apiReady !== "function" || !apiReady()) return { ok: false, error: "not_ready" };
    try { return await apiPost(data, ms || 30000); } catch (e) { return { ok: false, error: "busy" }; }
  };
  MZ.get = async action => {
    if (DEMO) return DEMO.get ? DEMO.get(action, MZ.view) : { ok: false };
    if (typeof apiReady !== "function" || !apiReady()) return { ok: false, error: "not_ready" };
    try { return await apiGet(action); } catch (e) { return { ok: false, error: "busy" }; }
  };
  /* 자료 받기(part 'acts' = 활동 모음: 가입만 끝나면 바로, 허가 전이면 limited:true): 허가된 사람 → {ok:true, activities, programs, national, books, rank, …} / 아니면 맛보기 {taste:true, books(10), activity} */
  MZ.load = async part => {
    const t = MZ.token() || (DEMO && MZ.view === "member" ? "demo" : null);
    if (t) {
      const r = await MZ.post(Object.assign({ action: "member_data", token: t }, part ? { part } : {}), 40000);
      if (r && r.ok) return r;
      if (r && r.error === "session") MZ.drop();
      MZ.why = r && r.error;                                  // wait(승인 기다림) · off(허가 거둠·퇴원) · session
    }
    const g = await MZ.get("member_taste");
    return Object.assign({ taste: true }, g && g.ok ? g : { books: [], activity: null, failed: true });
  };

  /* 날짜 — 자료는 한국 시각 「2026-12-12T10:00」 또는 날만 「2026-12-25」(그날 끝까지) */
  const D = MZ.D = (s, end) => { s = String(s || ""); if (!/^\d{4}-\d\d-\d\d/.test(s)) return null; const t = s.length > 10 ? s.slice(0, 16) : s + (end ? "T23:59" : "T00:00"); const d = new Date(t + ":00+09:00"); return isNaN(d) ? null : d; };
  const two = n => (n < 10 ? "0" : "") + n;
  const WK = "일월화수목금토";
  MZ.fd = (s, end) => { const d = D(s, end); if (!d) return ""; const k = new Date(d.getTime() + 9 * 3600e3); let o = (k.getUTCMonth() + 1) + "월 " + k.getUTCDate() + "일(" + WK[k.getUTCDay()] + ")"; if (String(s).length > 10) o += " " + two(k.getUTCHours()) + ":" + two(k.getUTCMinutes()); return o; };
  MZ.fr = (a, b) => { const x = MZ.fd(a), y = MZ.fd(b, 1); return x && y ? x + " ~ " + y : x ? x + "부터" : y ? y + "까지" : ""; };
  MZ.now = () => DEMO && DEMO.now ? new Date(DEMO.now) : new Date();
  const dayLeft = d => Math.ceil((d - MZ.now()) / 864e5);
  MZ.today = () => { const k = new Date(MZ.now().getTime() + 9 * 3600e3); return (k.getUTCMonth() + 1) + "월 " + k.getUTCDate() + "일"; };
  MZ.month = () => new Date(MZ.now().getTime() + 9 * 3600e3).getUTCMonth() + 1;
  MZ.cd = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || "")); return m ? (+m[2]) + "월 " + (+m[3]) + "일" : ""; };

  /* 활동 상태: 자료의 「상태」(정원 마감 등) → 상시 → 날짜 → 지난해 이맘때 */
  MZ.state = a => {
    const now = MZ.now(), s = D(a.신청시작), e = D(a.신청마감, true);
    if (/마감/.test(a.상태 || "")) return { k: "off", b: "마감", t: "정원이 차서 신청이 끝났습니다" + (a.상태확인시각 || a.확인시각 ? " (" + MZ.cd(a.상태확인시각 || a.확인시각) + " 확인)" : ""), o: 3, at: e ? +e : 0 };
    if (a.상시) return { k: "on", b: "늘 열림", t: "언제든 신청할 수 있습니다", o: 1, at: 9e15 };
    if (s && now < s) { const n = dayLeft(s); return { k: "soon", b: n <= 0 ? "오늘 열림" : n + "일 뒤 열림", t: MZ.fd(a.신청시작) + " 열림" + (e ? " · " + MZ.fd(a.신청마감, 1) + " 마감" : ""), o: 2, at: +s }; }
    if ((s || e) && (!e || now <= e)) { const n = e ? dayLeft(e) : 0; return { k: "on", b: "신청 중", t: e ? MZ.fd(a.신청마감, 1) + " 마감" + (n <= 3 ? (n <= 0 ? " · 오늘 마감" : " · " + n + "일 남음") : "") : "신청 중", o: 1, at: e ? +e : 9e15 }; }
    if (e && now > e) return { k: "off", b: "마감", t: MZ.fd(a.신청마감, 1) + "에 마감", o: 3, at: +e };
    return { k: "last", b: "지난해 이맘때", t: a.지난해이맘때 || a.신청기간 || "일정은 기관 안내를 확인하세요", o: 4, at: 0 };
  };
  /* 생기부 구분 */
  MZ.sg = v => /^적을 수 있음/.test(v || "") ? ["y", "생기부에 적을 수 있음 (학교장 승인)"] : /^학교에 확인/.test(v || "") ? ["q", "생기부 기재는 학교에 확인"] : v ? ["n", "생기부에는 적히지 않음 · 탐구 주제 찾기용"] : null;
  MZ.sgTag = v => { const s = MZ.sg(v); return s ? `<span class="sg ${s[0]}">${E(s[1])}</span>` : ""; };
  MZ.teacher = a => /담임|학생대표|동아리 선생님|합창단/.test(a.신청방법 || "");
  MZ.lock = (what, how) => `<div class="lock"><b style="font-size:18px">${E(what)}</b><p>${E(how || "가입하신 뒤 학원에서 재원생인지 확인하면 전체를 보실 수 있습니다.")}</p><a class="go" href="join.html">학부모 가입하기</a></div>`;
  MZ.why2 = () => MZ.why === "wait" ? `<div class="note">가입하셨습니다. 책은 학원에서 확인한 뒤 전체가 열리고, <a href="activities.html">창체 활동 모음</a>은 지금 보실 수 있습니다. <a href="join.html">내 신청 보기</a></div>` :
                   MZ.why === "off" ? `<div class="note">지금은 맛보기만 보입니다. 궁금하신 점은 학원으로 문의해 주세요. <a href="join.html">내 신청 보기</a></div>` : "";

  /* 위 띠: 자료실 두 화면 + 가입 */
  MZ.bar = (page, data) => {
    const me = data && !data.taste;
    const out = MZ.token() ? `<button class="tab" type="button" id="mz-out" style="margin-left:auto;font-weight:500">나가기</button>` : `<a class="tab" href="join.html" style="margin-left:auto">${me ? "내 신청" : "학부모 가입 · 로그인"}</a>`;
    return `<nav class="tabs2" aria-label="입시 자료실"><div class="in"><a class="tab ${page == "a" ? "s" : ""}" href="activities.html">창체 활동 모음</a><a class="tab ${page == "b" ? "s" : ""}" href="library.html">읽은 책 · 추천 도서</a>${out}</div></nav>`;
  };
  document.addEventListener("click", async e => {
    if (e.target && e.target.id === "mz-out") { const t = MZ.token(); MZ.drop(); if (t) MZ.post({ action: "member_logout", token: t }); location.reload(); }
  });
})();
