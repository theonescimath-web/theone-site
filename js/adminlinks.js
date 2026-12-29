/* 관리 바로가기 (12-04 원장님 「관리자 페이지에서 한번에 들어가서 보면 좋겠는데」)
   teacher.html(원장·실장 로그인 뒤) · admin.html(출석부에 원장·실장으로 로그인해 둔 기기)에서 씀.
   이 파일엔 같은 사이트 화면 · 이미 공개된 설명회 설문 · 누구나 아는 콘솔 첫 화면만 적음.
   시트·스크립트·계정에 묶인 주소는 서버(admin_links)가 출석부 세션(원장·실장)을 확인한 뒤에만 건넴 — 여기·git 에 ID 없음. */
(function () {
  const GROUPS = [
    { g: "site", h: "홈페이지 관리 화면" },
    { g: "google", h: "구글 (시트 · Apps Script)" },
    { g: "seminar", h: "설명회 신청" },
    { g: "ext", h: "외부 서비스" }
  ];
  const APPLY = { g: "site", t: "학부모 신청 확인", u: "member-admin.html", n: "번호가 다른 학부모 승인 · 거절" };
  const STATIC = [
    APPLY,
    { g: "site", t: "상담 신청 · 후기 관리", u: "admin.html", n: "관리 비밀번호" },
    { g: "site", t: "수강 상담 기록", u: "counsel.html" },
    { g: "site", t: "수강료 정산", u: "fee.html" },
    { g: "site", t: "학부모 공지 · 면접 피드백", u: "notice.html" },
    { g: "site", t: "수업 영상 관리", u: "vod-admin.html" },
    { g: "site", t: "선생님 출석부", u: "teacher.html" },
    { g: "site", t: "학부모 화면", u: "parent.html", n: "학부모 카카오 로그인 화면" },
    { g: "ext", t: "카카오 비즈니스 (채널 목록)", u: "https://business.kakao.com/" },
    { g: "ext", t: "카카오 개발자 콘솔 (앱 목록)", u: "https://developers.kakao.com/console/app" },
    { g: "ext", t: "솔라피 콘솔 (알림톡)", u: "https://console.solapi.com/" },
    { g: "ext", t: "구글 애널리틱스", u: "https://analytics.google.com/" },
    { g: "ext", t: "네이버 서치어드바이저", u: "https://searchadvisor.naver.com/" },
    { g: "ext", t: "네이버 스마트플레이스", u: "https://smartplace.naver.com/" }
  ];
  const ERR = { session: "출석부 로그인이 끝났습니다. 선생님 출석부에서 다시 로그인해 주세요.",
                forbidden: "원장·실장만 볼 수 있습니다.", not_ready: "서버 준비 중입니다.", busy: "잠시 뒤 다시 눌러 주세요." };

  function css() {
    if (document.getElementById("alk-css")) return;
    const s = document.createElement("style"); s.id = "alk-css";
    s.textContent =
      ".alk h3{font-size:14px;font-weight:700;color:var(--sub,#6b7280);margin:14px 0 6px}" +
      ".alk h3:first-of-type{margin-top:0}" +
      ".alk ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px}" +
      ".alk li a,.alk li .ph{display:block;border:1px solid var(--line,#d1d5db);border-radius:10px;padding:8px 12px;font-size:14px;color:inherit;text-decoration:none;background:#fff;line-height:1.4}" +
      ".alk li a:hover{border-color:var(--brand,#1f5f8b)}" +
      ".alk li a:focus-visible{outline:2px solid var(--brand,#1f5f8b);outline-offset:2px}" +
      ".alk li a>span::after{content:\" \\2197\";color:var(--sub,#6b7280);font-size:12px}" +
      ".alk li small{display:block;font-size:12px;color:var(--sub,#6b7280)}" +
      ".alk li .ph{border-style:dashed;color:var(--sub,#6b7280);background:transparent}" +
      ".alk .alk-msg{font-size:13px;color:var(--sub,#6b7280);margin:4px 0 0}" +
      ".alk .alk-msg.err{color:#b45309}" +
      ".alk .alk-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}" +
      ".alk .alk-head b{font-size:16px;font-weight:900;flex:1}" +
      ".alk .alk-x{background:none;border:1px solid var(--line,#d1d5db);border-radius:8px;padding:4px 10px;font:inherit;font-size:13px;cursor:pointer;color:inherit}";
    document.head.appendChild(s);
  }
  function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; }
  const okUrl = u => /^https:\/\/[^\s"'<>]+$/.test(u) || /^[a-z-]+\.html$/.test(u);

  // 설명회 = js/data.js SEMINARS(이미 공개된 신청 설문) 중 2주 전 이후 것
  function seminars() {
    const list = (typeof SEMINARS !== "undefined" && Array.isArray(SEMINARS)) ? SEMINARS : [];
    const from = new Date(Date.now() + 9 * 3600e3 - 14 * 86400e3).toISOString().slice(0, 10);
    return list.filter(s => s && s.form && String(s.date || "") >= from)
               .map(s => ({ g: "seminar", t: (s.label || s.date) + " 신청서", u: s.form, n: s.title }));
  }

  function item(x) {
    const li = el("li");
    if (x.u && okUrl(x.u)) {
      const a = el("a"); a.appendChild(el("span", x.t)); a.href = x.u; a.target = "_blank"; a.rel = "noopener noreferrer";
      if (x.n) a.appendChild(el("small", x.n));
      li.appendChild(a);
    } else {
      const p = el("span", x.t, "ph");
      p.appendChild(el("small", "주소 넣을 자리" + (x.miss ? " — 스크립트 속성 " + x.miss : "")));
      li.appendChild(p);
    }
    return li;
  }

  /* mount({ btn, panel, token: () => 토큰|null, title }) — btn 누르면 panel 열고 닫음. 서버 목록은 처음 열 때 한 번 받음 */
  function mount(o) {
    css();
    const { btn, panel } = o;
    let server = null, state = "", err = "";
    panel.classList.add("alk");
    btn.setAttribute("aria-expanded", "false");
    if (panel.id) btn.setAttribute("aria-controls", panel.id);

    function draw() {
      panel.replaceChildren();
      const head = el("div", null, "alk-head"); head.appendChild(el("b", o.title || "관리 바로가기"));
      const x = el("button", "닫기", "alk-x"); x.type = "button"; x.onclick = () => toggle(false); head.appendChild(x);
      panel.appendChild(head);
      const all = STATIC.concat(seminars(), server || []);
      GROUPS.forEach(G => {
        const items = all.filter(i => i.g === G.g);
        if (!items.length && !(G.g === "google" && (state === "loading" || state === "fail"))) return;
        panel.appendChild(el("h3", G.h));
        if (items.length) { const ul = el("ul"); items.forEach(i => ul.appendChild(item(i))); panel.appendChild(ul); }
        if (G.g === "google" && state === "loading") panel.appendChild(el("p", "주소를 받는 중…", "alk-msg"));
        if (G.g === "google" && state === "fail") panel.appendChild(el("p", err, "alk-msg err"));
      });
    }
    async function load() {
      if (state === "loading" || state === "ok") return;
      const t = o.token();
      if (!t) { state = "fail"; err = ERR.session; draw(); return; }
      state = "loading"; draw();
      try {
        const r = await apiPost({ action: "admin_links", token: t }, 30000);
        if (r && r.ok) { server = (r.links || []).filter(i => i && i.g && i.t); state = "ok"; if (typeof r.wait === "number") { APPLY.t = "학부모 신청 확인" + (r.wait ? " (대기중 " + r.wait + ")" : ""); if (o.onWait) o.onWait(r.wait); } }
        else { state = "fail"; err = ERR[r && r.error] || "주소를 받지 못했습니다. 다시 열어 주세요."; }
      } catch (e) { state = "fail"; err = "서버에 닿지 않습니다. 다시 열어 주세요."; }
      draw();
    }
    function toggle(on) {
      panel.hidden = !on; btn.setAttribute("aria-expanded", String(on));
      if (on) { if (state === "fail") state = ""; draw(); load(); }
      else btn.focus();
    }
    btn.addEventListener("click", () => toggle(panel.hidden));
    return { reset() { server = null; state = ""; panel.hidden = true; btn.setAttribute("aria-expanded", "false"); },
             prefetch: async () => { await load(); return state === "ok"; } };
  }
  window.AdminLinks = { mount };
})();
