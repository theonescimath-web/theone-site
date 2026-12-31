/* DRAFT v4 공통 스크립트
   - 머리(유틸 바 + 메뉴)와 바닥을 모든 페이지에 똑같이 그린다.
   - 인터넷 없이 파일을 더블클릭해도 열리도록 fetch 없이 문자열로 넣는다.
   - 나중에 Claude Code에서 프레임워크(Astro/Next 등)로 옮길 때 Header/Footer 컴포넌트로 바꾸면 된다. */

const SITE = {
  name: "더원 수학·과학학원",
  campus: [
    { id: "us", label: "울산", tel: "052-915-1321", addr: "울산 남구 문수로 346, 2층", blog: "theonemathsciulsan" },
    { id: "bs", label: "부산 본원", tel: "051-506-8881", addr: "부산 동래구 여고로 1 삼주빌딩 8층", blog: "theonemathsci" }
  ],
  kakao: "https://pf.kakao.com/_eMUrn/chat", // 울산 카카오톡 채널 1:1 채팅. 부산 채널은 주소 몰라 전화로
  draft: "DRAFT v5",
  // 접수 서버(구글 Apps Script 웹 앱) 주소. 설치 뒤 받은 https://script.google.com/macros/s/…/exec 를 여기에.
  // 자리값(APPS_SCRIPT_URL)인 동안은 상담 신청서 대신 전화·카톡 안내가 뜬다. (apps_script/설치.md)
  formEndpoint: "https://script.google.com/macros/s/AKfycbwke0j_-JzhCmIQjCvrK0DNPmbqMGYKcDspfXqsXguNECP2tPus6dPY9mpXXYqexhvJ/exec"
};

/* 접수 서버가 연결됐는지 */
function apiReady() { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(SITE.formEndpoint || ""); }
/* 접수 서버에 POST — text/plain 이라 브라우저 사전 확인(CORS preflight) 없이 감. 응답은 JSON */
async function apiPost(data, timeoutMs = 20000) {
  if (!apiReady()) throw new Error("no-endpoint");
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(SITE.formEndpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data), signal: ctl.signal });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
/* 접수 서버에 GET (?action=…) — 공개 자료(후기·블로그 새 글)용 */
async function apiGet(action, timeoutMs = 15000) {
  if (!apiReady()) throw new Error("no-endpoint");
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(SITE.formEndpoint + "?action=" + encodeURIComponent(action), { signal: ctl.signal });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* 위 메뉴: 네 묶음. 올리거나 누르면 하위 메뉴가 한 번에 펼쳐짐 (12-28 원장님). [글, 주소, 지금 쪽 표시] */
const MENU = [
  ["강좌 · 시간표", [["강좌 안내", "courses.html", "courses"], ["시간표 · 교습비", "tuition.html", "tuition"], ["학교별 내신", "schools.html", "schools"], ["교재 안내", "index.html#books"]]],
  ["입시 정보", [["입시 일정", "calendar.html", "calendar"], ["공지 · 입시정보", "news.html", "board"], ["설명회 예약", "consult.html#seminar"]]],
  ["합격 · 후기", [["합격 · 성과", "results.html", "results"], ["수강 후기", "reviews.html", "reviews"]]],
  ["학원 소개", [["교육 방식", "about.html", "about"], ["강사진", "about.html#teachers"], ["수강 절차", "consult.html#steps"], ["오시는 길", "index.html#campus"]]]
];

/* 학부모 화면 — 새 창으로. 이미 그 화면이면 그 자리에서 */
const PARENT_A = c => `<a${c ? ` class="${c}"` : ""} href="parent.html"${/\/parent(\.html)?$/.test(location.pathname) ? "" : ' target="_blank" rel="noopener"'}>학부모 화면</a>`;

function headerHTML(page) {
  const li = x => `<a href="${x[1]}"${x[2] === page ? ' class="on" aria-current="page"' : ""}>${x[0]}</a>`;
  const nav = MENU.map(m => `<div class="tx-m1"><button type="button" aria-expanded="false"${m[1].some(x => x[2] === page) ? ' class="on"' : ""}>${m[0]}</button><div class="tx-m2">${m[1].map(li).join("")}</div></div>`).join("");
  const navM = MENU.map(m => `<div class="tx-mg"><b>${m[0]}</b>${m[1].map(li).join("")}</div>`).join("");
  const kakao = SITE.kakao || "consult.html#kakao";
  return `
<div class="util"><div class="wrap">
  <div class="campus">${SITE.campus.map(c => `<span><b>${c.label}</b>${c.tel}</span>`).join("")}</div>
  <div class="acc"><a href="consult.html#faq">고객센터</a></div>
</div></div>
<header>
  <div class="wrap hd">
    <a class="logo" href="index.html" aria-label="${SITE.name} 홈">
      <img src="img/logo_h80.png" alt="THE ONE" width="186" height="38">
      <span class="wm-ko">수학·과학학원</span>
    </a>
    <nav class="tx-gnb" aria-label="주 메뉴">${nav}</nav>
    <div class="hd-right">
      <a class="btn line pa tx-me" href="login.html">로그인</a>
      <a class="btn pri" href="consult.html">상담 신청</a>
      <button class="burger" id="burger" aria-label="메뉴 열기" aria-expanded="false" aria-controls="drawer"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div>
  </div>
  <div class="drawer" id="drawer" hidden><div class="wrap">${navM}<div class="tx-mg"><b>바로가기</b><a class="tx-me" href="login.html">로그인</a><a href="consult.html">상담 신청</a></div></div></div>
</header>`;
}

function footerHTML() {
  return `
<footer class="tx-ft">
  <div class="tx-f1"><div class="wrap"><a class="k" href="privacy.html">개인정보처리방침</a><a href="tuition.html">교습비 안내</a><a href="index.html#campus">오시는 길</a><a href="consult.html#faq">고객센터</a></div></div>
  <div class="tx-f2"><div class="wrap">
    <div class="lg"><img src="img/logo_h80_white.png" alt="THE ONE" width="186" height="38"><span>${SITE.name}</span></div>
    <div class="tl">${SITE.campus.map(c => `<div><span class="p">${c.label}</span><a class="n" href="tel:${c.tel.replace(/-/g, "")}">${c.tel}</a><span class="ad">${c.addr}</span></div>`).join("")}</div>
    <div class="ci">
      <p>울산: 상호 주식회사 더원수학과학 · 대표자 최유하 · 사업자등록번호 669-86-03571 · 울산광역시 남구 문수로 346, 2층 1호(옥동)</p>
      <p>울산: 학원등록번호 제6696호 · 학교교과교습학원(보습) · 교습과목 수학·과학 · 울산광역시강남교육지원청</p>
    </div>
    <div class="lk"><a href="about.html">학원 소개</a>${PARENT_A()}<a href="calendar.html">입시 일정</a><a href="ulsan-okdong.html">울산 옥동 수학·과학학원</a><a href="ulsan-science-hs.html">울산과학고 입시·내신</a><a href="ulsan-gifted.html">울산 영재학교 입시</a></div>
  </div></div>
  <div class="tx-f3"><div class="wrap">© THE ONE Math &amp; Science Academy · theonemathsci.com</div></div>
</footer>
<div class="float">
  <a class="f1" href="consult.html">상담<br>신청</a>
  <a class="f2" href="${SITE.kakao || "consult.html#kakao"}"${SITE.kakao ? ' target="_blank" rel="noopener"' : ""}>카톡<br>상담</a>
  <a class="f3" href="#" id="toTop" aria-label="맨 위로">TOP</a>
</div>
<nav class="mbar" aria-label="빠른 연락">
  <a href="tel:0529151321"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg><span>전화<small>052-915-1321</small></span></a>
  <a class="k" href="${SITE.kakao}" target="_blank" rel="noopener"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4C7 4 3 7.1 3 11c0 2.4 1.6 4.6 4 5.9L6.2 20l3.6-2.4c.7.1 1.4.2 2.2.2 5 0 9-3.1 9-7s-4-6.8-9-6.8z"/></svg><span>카톡 상담</span></a>
  <a class="c" href="consult.html"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 5h16v11H8l-4 4z"/><path d="M8 10h8M8 13h5"/></svg><span>상담 신청</span></a>
</nav>`;
}

(function mount() {
  const page = document.body.dataset.page || "";
  const h = document.getElementById("site-header");
  const f = document.getElementById("site-footer");
  if (h) h.outerHTML = headerHTML(page);
  if (f) f.outerHTML = footerHTML();

  // 모바일 메뉴
  const bg = document.getElementById("burger"), dr = document.getElementById("drawer");
  if (bg && dr) {
    /* 메뉴가 화면보다 길면 메뉴 안에서 내려 보게 — 아래 연락 줄에 가리지 않는 높이 (01-01) */
    const fit = () => { if (dr.hidden) return; const mb = document.querySelector(".mbar"); dr.style.maxHeight = Math.max(160, innerHeight - dr.getBoundingClientRect().top - (mb ? mb.offsetHeight : 0)) + "px"; };
    bg.onclick = () => { dr.hidden = !dr.hidden; bg.setAttribute("aria-expanded", String(!dr.hidden)); dr.scrollTop = 0; fit(); };
    addEventListener("resize", fit); addEventListener("scroll", fit, { passive: true });
    dr.addEventListener("click", e => { if (e.target.tagName === "A") { dr.hidden = true; bg.setAttribute("aria-expanded", "false"); } });
  }
  // 맨 위로
  const tt = document.getElementById("toTop");
  if (tt) tt.onclick = e => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); };


  // 하위 메뉴(subnav) 현재 위치 표시
  const sub = document.querySelectorAll(".subnav a[href^='#']");
  if (sub.length && "IntersectionObserver" in window) {
    const map = new Map([...sub].map(a => [a.getAttribute("href").slice(1), a]));
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting) { sub.forEach(x => x.classList.remove("on")); map.get(en.target.id)?.classList.add("on"); }
    }), { rootMargin: "-40% 0px -55% 0px" });
    map.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  }
})();

function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) {
    t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status");
    t.style.cssText = "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#111827;color:#fff;padding:10px 18px;border-radius:99px;font-size:13.5px;z-index:40;box-shadow:0 8px 24px rgba(0,0,0,.2);max-width:90vw;text-align:center";
    document.body.appendChild(t);
  }
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, 2600);
}

/* 날짜: "새 글" 표시는 오늘부터 7일 이내 */
function isNew(dateStr, days = 7) {
  const d = new Date(dateStr.replace(/\./g, "-") + "T00:00:00+09:00");
  return (Date.now() - d.getTime()) / 86400000 <= days;
}

/* ── 블로그 새 글: 접수 서버가 네이버 RSS(울산·부산)를 읽어 돌려줌. 실패하면 빈 목록 → 손 글(posts.js)만 ── */
async function blogPosts() {
  if (!apiReady()) return [];
  try { const r = await apiGet("blog"); return (r && r.ok && Array.isArray(r.posts)) ? r.posts : []; }
  catch (e) { return []; }
}

/* ── 수강 후기: 승인된 것만(이름은 김○수 — 가운데만 가림) 보여 주고, 「후기 남기기」 폼은 승인 대기로 보냄 ──
   box 안에 그림. 후기가 하나도 없고 쓰기도 못 하면 section 째 숨김
   12-18: 합격 수기·수강 후기를 한 목록으로. 합격 줄(학교+학과)마다 카드 위에 띠 하나 — 「○○대 합격 · ○○과」 / 학과 없으면 「울산과학고 합격」.
   시트 「합격 학교」「학과」 두 열에 여러 개를 「 / 」로 이어 적고 차례를 맞춤(학과 없는 줄은 빈 자리).
     예) 합격 학교 「울산과학고 / 서울대 / KAIST」 · 학과 「 / 물리학과 / 」 → [울산과학고] [서울대·물리학과] [KAIST]
   links:true 면 목록 아래 블로그 합격 소식 링크(옛 split:true 도 같은 뜻으로 받음) */
const RV_PASS_MAX = 10;   // 12-18 원장님: 대학 10곳 · 과고 9곳까지
/* 12-23 후기 쪽(reviews.html) 걸러 보기 — 과목 칸은 자유 글이라 낱말로 가름(「수물화생지」 같은 줄임말 포함) */
const RV_SUBJ = [["수학", /수학|수물|대수|미적|기하/], ["물리", /물리|수물|물화/], ["화학", /화학|물화|화생/], ["생명", /생명|생물|화생|생지/], ["지구", /지구|생지/], ["통합과학", /통합\s*과학|통과/], ["면접", /면접/]];
const RV_GRADE = ["초등", "중1", "중2", "중3", "고1", "고2", "고3", "졸업생", "학부모"];
/* 시트 두 칸(「 / 」로 이은 글) → [[학교, 학과], …] — 학교 빈 줄은 뺌 */
function rvPasses(sc, mj) {
  const a = String(sc ?? "").split("/").map(s => s.trim()), b = String(mj ?? "").split("/").map(s => s.trim());
  return a.map((s, i) => [s, b[i] || ""]).filter(p => p[0]).slice(0, RV_PASS_MAX);
}
function rvPassText(p) { return p[0] + " 합격" + (p[1] ? " · " + p[1] : ""); }
/* 01-01: 먼저 홈페이지에 있는 js/reviews.json(공개 후기 사본, tools/pull-reviews.mjs 로 새로 만듦)을 바로 보여 주고, 접수 서버의 지금 목록과 다르면 바꿔 그림.
   서버가 안 되면 사본 그대로, 둘 다 안 되면 「다시 불러오기」 */
const RV_STEP = 30;   /* 후기 쪽: 한 번에 보이는 수 */
function mountReviews(sec, { max = 60, form = true, links = false, split = false, page = false } = {}) {
  if (!sec || !apiReady()) return;
  const e = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const list = sec.querySelector("[data-rv-list]"), wbox = sec.querySelector("[data-rv-form]");
  const star = n => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
  let drawn = null, fresh = false, s = "", g = "", shown = RV_STEP;
  const paint = r => {
    const rv = r.reviews, key = JSON.stringify(rv);
    if (key === drawn) return;
    drawn = key;
    const tag = x => {
      const ps = Array.isArray(x.ps) ? x.ps.filter(p => p && String(p[0] || "").trim()).slice(0, RV_PASS_MAX) : rvPasses(x.sc, x.mj);
      return ps.length ? `<div class="rv-tags">${ps.map(p => `<span class="rv-pass">${e(rvPassText([String(p[0]).trim(), String(p[1] || "").trim()]))}</span>`).join("")}</div>`
        : `<span class="rv-k">${x.k === "합격 수기" ? "합격 수기" : "수강 후기"}</span>`;   /* 옛 후기(학교 칸 없음)는 전처럼 작은 글자 */
    };
    const card = x => `<figure class="rv">${tag(x)}<div class="st" aria-label="별점 ${x.st}점">${star(Math.max(1, Math.min(5, x.st | 0)))}</div><blockquote>${e(x.x)}</blockquote><figcaption><b>${e(x.n)}</b> · ${e(x.g)}${x.hs ? " · " + e(x.hs) : ""}${x.sj ? " · " + e(x.sj) : ""}${x.d ? `<small>${e(x.d)}</small>` : ""}</figcaption></figure>`;
    if (page) {   /* 후기 쪽: 과목 · 학년으로 걸러 보기 */
      const fb = sec.querySelector("[data-rv-filter]");
      if (!rv.length) { fb.hidden = true; list.innerHTML = `<p class="rv-sub">아직 올라온 후기가 없습니다. 첫 후기를 남겨 주세요.</p>`; return; }
      const S = RV_SUBJ.filter(s => rv.some(x => s[1].test(x.sj || ""))), G = RV_GRADE.filter(g => rv.some(x => x.g === g));
      if (!S.some(q => q[0] === s)) s = "";
      if (!G.includes(g)) g = "";
      const row = (k, h, o, v) => o.length < 2 ? "" : `<div class="rv-fl"><b>${h}</b><div class="tabs" role="group" aria-label="${h}">${["", ...o].map(n => `<button type="button" data-k="${k}" data-v="${n}" aria-pressed="${n === v}">${n || "전체"}</button>`).join("")}</div></div>`;
      const draw = () => {
        const L = rv.filter(x => (!g || x.g === g) && (!s || RV_SUBJ.find(q => q[0] === s)[1].test(x.sj || "")));
        fb.innerHTML = row("s", "과목", S.map(q => q[0]), s) + row("g", "학년", G, g);
        list.innerHTML = `<p class="rv-sub">${L.length}개</p>` + (L.length ? `<div class="rv-grid">${L.slice(0, shown).map(card).join("")}</div>` : `<p class="rv-sub">고르신 조건의 후기가 아직 없습니다.</p>`) + (L.length > shown ? `<button type="button" class="btn line rv-more">후기 더 보기 (${L.length - shown}개 남음)</button>` : "");
        const more = list.querySelector(".rv-more");
        if (more) more.onclick = () => { const at = shown; shown += RV_STEP; draw(); const c = list.querySelectorAll(".rv")[at]; if (c) { c.tabIndex = -1; c.focus({ preventScroll: true }); } };
      };
      fb.onclick = ev => { const b = ev.target.closest("button"); if (!b) return; const { k, v } = b.dataset; if (k === "s") s = v; else g = v; shown = RV_STEP; draw(); fb.querySelector(`[data-k="${k}"][data-v="${v}"]`).focus(); };
      fb.hidden = false; draw(); return;
    }
    if (links || split) {   /* 한 목록 + 아래에 블로그 합격 소식 링크 */
      const lk = typeof PASS_POSTS !== "undefined" && PASS_POSTS.length ? `<ul class="rv-links">${PASS_POSTS.map(p => `<li><a href="https://blog.naver.com/theonemathsciulsan/${p[0]}" target="_blank" rel="noopener">${e(p[1])} ↗</a>${p[2] ? ` <small>${e(p[2])}</small>` : ""}</li>`).join("")}</ul>` : "";
      if (!rv.length && !lk) { if (form && wbox) sec.hidden = false; }
      else {
        list.innerHTML = (rv.length ? `<div class="rv-grid">${rv.slice(0, max).map(card).join("")}</div>` : "") + (lk ? `<p class="rv-sub">블로그 합격 소식</p>${lk}` : "");
        list.hidden = false; sec.hidden = false;
      }
    } else if (rv.length) {
      list.innerHTML = rv.slice(0, max).map(card).join("");
      list.hidden = false; sec.hidden = false;
    } else { list.hidden = true; list.innerHTML = ""; if (form && wbox) sec.hidden = false; else sec.hidden = true; }
  };
  const good = r => { if (!r || !r.ok || !Array.isArray(r.reviews)) throw new Error("reviews"); return r; };
  const load = () => {
    const file = fetch("js/reviews.json").then(r => { if (!r.ok) throw new Error("http " + r.status); return r.json(); }).then(good).then(r => { if (!fresh) paint(r); });
    const live = apiGet("reviews").then(good).then(r => { fresh = true; paint(r); });
    Promise.allSettled([file, live]).then(() => {
      if (drawn !== null) return;
      if (page) { list.innerHTML = `<p class="rv-sub">후기를 불러오지 못했습니다.</p><button type="button" class="btn line">다시 불러오기</button>`; list.querySelector("button").onclick = () => { list.innerHTML = `<p class="rv-sub">후기를 불러오고 있습니다.</p>`; load(); }; }
      if (form && wbox) sec.hidden = false;
    });
  };
  load();
  if (!form || !wbox) return;
  wbox.hidden = false;
  const f = wbox.querySelector("form"), btn = f.querySelector("[type=submit]"), msg = f.querySelector(".sent"), open = wbox.querySelector("[data-rv-open]");
  const pbox = f.querySelector("[data-rv-pass]"), padd = f.querySelector("[data-rv-add]");
  const prows = () => [...pbox.querySelectorAll(".rv-prow")];
  const pfix = () => { const n = prows().length; padd.hidden = n >= RV_PASS_MAX; prows().forEach((r, i) => { r.querySelector("[data-rv-del]").hidden = n < 2; r.querySelector(".rv-pno").textContent = n > 1 ? (i + 1) + "." : ""; }); };
  padd.onclick = () => { if (prows().length >= RV_PASS_MAX) return; pbox.insertAdjacentHTML("beforeend", rvPassRowHTML()); pfix(); prows().at(-1).querySelector("[name=school]").focus(); };
  pbox.addEventListener("click", ev => { const d = ev.target.closest("[data-rv-del]"); if (!d) return; d.closest(".rv-prow").remove(); pfix(); });
  pfix();
  open.onclick = () => { f.hidden = !f.hidden; open.setAttribute("aria-expanded", String(!f.hidden)); open.textContent = f.hidden ? "후기 남기기" : "접기"; if (!f.hidden) f.elements.name.focus(); };
  const say = (m, bad) => { msg.hidden = false; msg.style.cssText = bad ? "border-color:var(--red);background:#fdecec;color:var(--red)" : ""; msg.textContent = m; };
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const fd = new FormData(f), d = { action: "review" };
    ["name", "grade", "attend", "subject", "stars", "text", "website"].forEach(k => d[k] = (fd.get(k) || "").toString().trim());
    const clean = v => String(v || "").replace(/\s*\/\s*/g, "·").trim();   /* 「/」는 시트에서 나눔표라 바꿈 */
    const ps = prows().map(r => [clean(r.querySelector("[name=school]").value), clean(r.querySelector("[name=major]").value)]).filter(p => p[0] || p[1]);
    if (ps.some(p => !p[0])) { say("학과를 적은 줄에 합격한 학교도 적어 주세요.", 1); return; }
    d.passes = ps.map(p => ({ s: p[0], m: p[1] }));
    d.school = ps.map(p => p[0]).join(" / ");                                  /* 서버가 passes 로 다시 만듦 — 참고용 */
    d.major = ps.some(p => p[1]) ? ps.map(p => p[1]).join(" / ") : "";
    d.kind = ps.length ? "합격 수기" : "수강 후기";
    d.agree = f.agree.checked;
    if (!d.name || !d.grade || !d.attend || !d.stars || !d.text || !d.agree) { say("이름·학년·다니던 학교·별점·후기와 동의를 채워 주세요.", 1); return; }
    if (d.text.length < 10) { say("후기를 열 글자 이상 적어 주세요.", 1); return; }
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = "보내는 중입니다"; f.inert = true;   /* 보내는 동안 고치거나 두 번 누르지 못하게 */
    try {
      const r = await apiPost(d, 40000);
      if (r && r.ok) { f.reset(); prows().slice(1).forEach(x => x.remove()); pfix(); say("고맙습니다. 원장님 확인 뒤 홈페이지에 올라갑니다."); }
      else say("보내지 못했습니다. 잠시 뒤 다시 해 주세요.", 1);
    }
    catch (err) { say(err && err.name === "AbortError" ? "응답이 늦어 접수되었는지 확인하지 못했습니다. 다시 보내기 전에 052-915-1321로 확인해 주세요." : "보내지 못했습니다. 적은 글은 그대로 있으니 잠시 뒤 다시 눌러 주세요.", 1); }
    finally { f.inert = false; btn.disabled = false; btn.textContent = "후기 보내기"; }
  });
}
function rvPassRowHTML() {
  return `<div class="rv-prow"><span class="rv-pno"></span><input name="school" maxlength="40" aria-label="합격한 학교" placeholder="학교 — 예: 울산과학고, 서울대"><input name="major" maxlength="40" aria-label="학과(계열)" placeholder="학과 — 대학이면 (예: 물리학과)"><button type="button" class="rv-pdel" data-rv-del aria-label="이 줄 지우기" hidden>×</button></div>`;
}
function reviewFormHTML() {
  return `<div class="rv-w" data-rv-form hidden>
  <button type="button" class="btn line" data-rv-open aria-expanded="false">후기 남기기</button>
  <form class="form rv-f" hidden novalidate>
    <div class="row3">
      <label class="fld"><span>이름<i>*</i></span><input name="name" maxlength="20" required placeholder="홍길동 (홈페이지에는 홍○동으로)"></label>
      <label class="fld"><span>학년<i>*</i></span><select name="grade" required><option value="">선택</option><option>초등</option><option>중1</option><option>중2</option><option>중3</option><option>고1</option><option>고2</option><option>고3</option><option>졸업생</option><option>학부모</option></select></label>
      <label class="fld"><span>다니던 학교<i>*</i></span><input name="attend" maxlength="30" required placeholder="예: 옥동중 (후기에 함께 실림)"></label>
    </div>
    <div class="row2">
      <label class="fld"><span>과목·반</span><input name="subject" maxlength="40" placeholder="예: 통합과학, 과고 면접반"></label>
      <div class="fld"><span>별점<i>*</i></span><div class="chips stars">${[5, 4, 3, 2, 1].map(n => `<label><input type="radio" name="stars" value="${n}"${n === 5 ? " checked" : ""}>${"★".repeat(n)}</label>`).join("")}</div></div>
    </div>
    <div class="fld rv-pf"><span>합격한 학교 · 학과 <small class="opt">(선택 · 여러 곳이면 줄을 더해 주세요)</small></span>
      <div class="rv-pbox" data-rv-pass>${rvPassRowHTML()}</div>
      <button type="button" class="btn line rv-padd" data-rv-add>+ 합격 학교 더하기</button>
      <p class="rv-hint">대학은 「서울대 합격 · 물리학과」, 과학고·영재학교처럼 학과가 없으면 학과 칸을 비워 「울산과학고 합격」으로 후기 위에 실립니다. 수강 후기만이면 모두 비워 두세요.</p>
    </div>
    <label class="fld"><span>후기<i>*</i></span><textarea name="text" maxlength="1500" required placeholder="수업에서 좋았던 점, 달라진 점을 적어 주세요."></textarea></label>
    <div class="hp" aria-hidden="true"><label>웹사이트<input name="website" tabindex="-1" autocomplete="off"></label></div>
    <label class="agree"><input type="checkbox" name="agree" required><span>이 후기를 학원 홈페이지에 싣는 데 동의합니다. 이름은 첫 글자와 끝 글자만 남기고 가운데를 가려(김○수) 싣고, 원장 확인 뒤 올라갑니다. 학년·다니던 학교·합격 학교는 적은 대로 함께 실립니다. 받은 이름·학년·학교는 <a href="privacy.html" target="_blank">개인정보처리방침</a>대로 다룹니다. (필수)</span></label>
    <button class="btn pri submit" type="submit">후기 보내기</button>
    <div class="sent" hidden role="status"></div>
  </form>
</div>`;
}

/* 「가 · 나 · 다」 를 낱말 묶음으로 끊기게 (강좌 카드 · 시간표) */
const txSep = t => String(t).split(" · ").map((x, i, a) => `<span class="tx-nw">${x}${i < a.length - 1 ? " ·" : ""}</span>`).join(" ");

/* 위 메뉴 움직임 */
(() => {
  const init = () => { const h = document.querySelector("header"), g = h && h.querySelector(".tx-gnb"); if (!g) return;
    const bs = [...g.querySelectorAll("button")]; let t = 0, byKey = false;
    const set = v => { clearTimeout(t); h.classList.toggle("tx-mo", v); bs.forEach(b => b.setAttribute("aria-expanded", String(v))); };
    g.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { clearTimeout(t); t = setTimeout(() => set(true), 90); } });
    h.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { clearTimeout(t); t = setTimeout(() => set(false), 180); } });
    g.addEventListener("pointerdown", e => { byKey = e.pointerType !== "mouse"; });
    bs.forEach(b => b.addEventListener("click", e => { if (e.detail === 0 || byKey) set(!h.classList.contains("tx-mo")); else set(true); }));
    g.addEventListener("click", e => { if (e.target.closest(".tx-m2 a")) set(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && h.classList.contains("tx-mo")) { const i = g.contains(document.activeElement); set(false); if (i) document.activeElement.closest(".tx-m1").querySelector("button").focus(); } });
    document.addEventListener("pointerdown", e => { if (!h.contains(e.target)) set(false); });
    h.addEventListener("focusout", e => { if (e.relatedTarget && !h.contains(e.relatedTarget)) set(false); });
  };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();

/* 오른쪽 빠른 메뉴: 접기 · 열기. 화면이 좁아 본문을 가릴 때는 접힌 채로 시작 */
(() => {
  const f = document.querySelector(".float"); if (!f) return;
  const b = document.createElement("button"); b.type = "button"; b.className = "tx-fold";
  const set = v => { f.classList.toggle("tx-shut", v); b.textContent = v ? "열기" : "접기"; b.setAttribute("aria-label", v ? "빠른 메뉴 열기" : "빠른 메뉴 접기"); b.setAttribute("aria-expanded", String(!v)); };
  b.onclick = () => set(!f.classList.contains("tx-shut")); f.append(b); set(innerWidth < (document.body.dataset.page === "home" ? 1420 : 1340));
})();

/* 머리의 「로그인」: 이 탭(학부모) · 이 기기(선생님, 8시간)에 로그인되어 있으면 「내 화면」 */
function txMe() {
  let to = "";
  try { if (sessionStorage.getItem("p_token")) to = "parent.html"; else if (localStorage.getItem("t_token") && Number(localStorage.getItem("t_exp") || 0) > Date.now()) to = "teacher.html"; } catch (e) {}
  document.querySelectorAll("a.tx-me").forEach(a => { a.href = to || "login.html"; a.textContent = to ? "내 화면" : "로그인"; });
}
txMe(); addEventListener("pageshow", txMe);
