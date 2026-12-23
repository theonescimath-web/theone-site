/* 탐구 실험 선착순 신청 — parent.html 안의 #p-lab 을 움직임. 정원 · 여는 시각 · 한도 · 누구의 자녀인지는 모두 서버(lab.gs)가 정함 */
const LAB = (() => {
const LAB_API = "https://script.google.com/macros/s/AKfycbx3Z4x537eIeCACl7zehxkUZvM-lN6g9j_cq_i4508pIMm0mOyBpn5nk705MgYCbB8Z/exec";   // 신청 서버(다른 화면과 따로 둔 배포)
const T = [["물리", "밀도와 부력", "아르키메데스 원리 검증, 미지 물질의 밀도 측정", "1월 20일(수) ~ 22일(금)", 0], ["물리", "역학적 에너지", "빗면 사고 실험 재현, 에너지 손실률 분석", "1월 20일(수) ~ 22일(금)", 1], ["물리", "빛의 간섭과 회절", "회절 격자 분광기 제작, LED 빛의 파장 측정", "1월 24일(일) ~ 26일(화)", 0], ["화학", "중화 적정", "식초 속 아세트산 함량 분석", "1월 24일(일) ~ 26일(화)", 1], ["물리", "전기저항", "LED 저항값 계산, 가장 밝은 직병렬 회로 설계", "1월 27일(수) ~ 29일(금)", 0], ["생명과학", "영양소 검출과 소화", "식품 속 영양소 검출, 소화 효소의 활성 비교", "1월 27일(수) ~ 29일(금)", 1], ["화학", "산화·환원", "비타민 C의 항산화 작용, 아이오딘 적정", "2월 10일(수) ~ 12일(금)", 0], ["물리", "자유낙하", "영상 분석, 시간과 낙하 거리, 중력 가속도 구하기", "2월 10일(수) ~ 12일(금)", 1], ["생명과학", "카탈레이스의 활성", "온도와 pH에 따른 감자 효소의 반응 속도", "2월 14일(일) ~ 16일(화)", 0], ["물리", "축전기의 충전과 방전", "회로의 전압 변화 측정, 시간 상수", "2월 14일(일) ~ 16일(화)", 1], ["물리", "열대류", "시온 3층 액체탑, 온도와 밀도 변화에 따른 대류", "2월 17일(수) ~ 19일(금)", 0], ["물리", "비열", "물질별 비열 측정, 열 출입과 온도 변화 분석", "2월 17일(수) ~ 19일(금)", 1], ["화학", "어는점 내림", "용질의 종류와 농도에 따른 어는점, 분자량 추정", "2월 21일(일) ~ 23일(화)", 0], ["생명과학", "식물 세포의 크기와 원형질 분리", "현미경으로 세포 길이 측정", "2월 21일(일) ~ 23일(화)", 1], ["화학", "기체의 분자량", "이산화 탄소와 산소의 질량과 부피로 분자량 계산", "2월 24일(수) ~ 26일(금)", 0], ["생명과학", "전기 영동", "장치를 직접 만들어 색소 분리", "2월 24일(수) ~ 26일(금)", 1]];
const HOUR = ["12:30 ~ 2:30", "3:00 ~ 5:00"];
const $ = id => document.getElementById(id), F = $("l-form").elements;
const TK = (() => { try { return sessionStorage.getItem("lab_tk") || ""; } catch (e) { return ""; } })(), SK = "lab_" + (TK ? "t" : "r");
const sleep = ms => new Promise(r => setTimeout(r, ms));
let off = 0, st = null, left = null, busy = false, opened = false, max = 2, on = false, need = null, kids = null, kid = null, seen = false;
const now = () => Date.now() + off;
const store = { get(k) { try { return JSON.parse(sessionStorage.getItem(SK + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? sessionStorage.removeItem(SK + k) : sessionStorage.setItem(SK + k, JSON.stringify(v)); } catch (e) {} } };

async function call(url, opt, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...opt, signal: c.signal }); if (!r.ok) throw new Error("http " + r.status); return await r.json(); } finally { clearTimeout(t); }
}
async function status() {
  const a = Date.now(), r = await call(LAB_API + "?action=lab_status" + (TK ? "&t=" + encodeURIComponent(TK) : ""), {}, 20000), b = Date.now();
  if (r.now) off = st ? Math.min(r.now - a, Math.max(r.now - b, off)) : r.now - (a + b) / 2;
  return r;
}
function leftText(i) { return left ? (left[i] > 0 ? "남은 자리 " + left[i] : "마감") : "확인 중"; }
const mine = i => !!kid && kid.mine.includes(i + 1);
const room = () => max - (kid ? kid.mine.length : 0);
function draw() {
  const gone = [];
  T.forEach((t, i) => { const e = $("tp" + i), my = mine(i), full = !my && !!left && left[i] <= 0, c = e.querySelector("input");
    e.classList.toggle("full", full); e.classList.toggle("my", my); c.disabled = full || my; if ((full || my) && c.checked) { c.checked = false; if (full) gone.push(t[1]); } e.querySelector(".lf").textContent = my ? "신청함" : leftText(i); });
  if (gone.length && !busy && $("l-out").hidden) toast(gone.join(", ") + " 주제가 마감되었습니다.");
  picked();
}
function drawKids() {
  $("l-kd").replaceChildren(...(kids || []).map(k => { const l = document.createElement("label"), i = document.createElement("input"), w = document.createElement("span"), m = document.createElement("small");
    i.type = "radio"; i.name = "kid"; i.disabled = !k.can; i.checked = kid === k; i.onchange = () => { kid = k; T.forEach((t, n) => $("tp" + n).querySelector("input").checked = false); say(""); draw(); };
    l.className = k.can ? "" : "no"; w.textContent = k.n; m.textContent = k.g + (k.can ? "" : " · 이번 실험은 중학생과 예비 중1이 대상입니다"); w.append(m); l.append(i, w); return l; }));
}
function sel() { return T.map((t, i) => i + 1).filter(n => $("tp" + (n - 1)).querySelector("input").checked); }
function picked() { const s = sel(); $("l-pick").textContent = s.length ? "고른 주제: " + s.map(n => T[n - 1][1]).join(", ") + won(s.length) : kid && room() <= 0 ? kid.n + " 학생은 " + max + "개를 모두 신청했습니다." : "고른 주제가 없습니다."; $("l-go").disabled = busy || (!!kid && room() <= 0); }
function won(n) { const m = /(\d+)만 원/.exec((st && st.fee) || ""); return m ? (n > 1 ? " · 합계 " : " · ") + m[1] * n + "만 원" : ""; }   // 결제는 이 쪽에서 받지 않음 — 안내용 합계
function build() {
  const box = $("l-tp"); let day = "";
  T.forEach((t, i) => {
    if (t[3] !== day) { day = t[3]; const h = document.createElement("div"); h.className = "day"; h.textContent = day; box.append(h); }
    const l = document.createElement("label"); l.className = "tp"; l.id = "tp" + i;
    l.innerHTML = `<input type="checkbox"><span class="w"><span class="sj ${t[0] === "화학" ? "c" : t[0] === "생명과학" ? "b" : ""}">${t[0]}</span><b>${t[1]}</b><small>${HOUR[t[4]]}</small><small>${t[2]}</small></span><span class="lf"></span>`;
    l.querySelector("input").onchange = e => { if (sel().length > room()) { e.target.checked = false; toast(kid && kid.mine.length ? "이미 신청한 주제와 합해 " + max + "개까지입니다." : "한 학생이 " + max + "개까지 고를 수 있습니다."); } else say(""); picked(); };
    box.append(l);
  });
}
let tt = 0; function toast(m) { $("l-toast").textContent = m; $("l-toast").hidden = false; clearTimeout(tt); tt = setTimeout(() => $("l-toast").hidden = true, 3500); }
function say(m, ing) { $("l-msg").textContent = m || ""; $("l-msg").classList.toggle("ing", !!ing); }
function panel(b, s) { $("l-wait").hidden = !b; $("l-wt").textContent = b || ""; $("l-ws").textContent = s || ""; $("l-cd").hidden = true; }
function info() {
  const li = [st.fee && "수강료: " + st.fee, st.pay, "대상: 더원 수학·과학학원 재원생 (중학생, 예비 중1)", "정원 " + (st.cap || 4) + "명이 차면 바로 마감되고, 대기는 받지 않습니다.", "신청이 2명보다 적은 주제는 열리지 않을 수 있습니다. 이때는 미리 연락드리고 다른 주제로 옮겨 드리거나 결제하신 금액을 돌려드립니다."].filter(Boolean);
  $("l-info").replaceChildren(...li.map(x => { const e = document.createElement("li"); e.textContent = x; return e; }));
  $("l-max").textContent = "한 학생 " + max + "개까지";
}
function openForm() { opened = true; panel(""); $("l-form").hidden = !$("l-out").hidden; if (st.max) max = st.max; info(); drawKids(); draw(); }
async function refresh(n = 0) {   // 남은 자리. 실패해도 신청은 됨(자리는 서버가 셈)
  try { const r = await status(); if (!r.ok || r.on === false) { if (!busy) { $("l-form").hidden = true; panel("지금은 신청을 받지 않습니다", "문의는 카카오톡 채널로 해 주세요."); opened = false; } return; }
    if (r.open) { st = r; left = r.left; if (!busy) { if (!opened) openForm(); max = r.max; info(); draw(); } } } catch (e) { if (!left && !busy && n < 6) { await sleep(1000 + Math.random() * 1500); return refresh(n + 1); } }
}
/* 로그인한 보호자의 자녀와 그 신청. 신청표(lt)는 이 탭에만 두고 6시간 */
async function who(auth) {
  const p = { action: "lab_me", ...(TK ? { t: TK } : {}), ...auth }; let r = null;
  for (let i = 0; i < 6; i++) { try { r = await call(LAB_API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(p) }, 30000); if (r.error !== "server" && r.error !== "busy") break; } catch (e) { r = null; } $("l-ws").textContent = "연결이 늦어지고 있습니다. 창을 닫지 말고 잠시만 기다려 주세요."; await sleep(700 + Math.random() * 1500); }
  if (r && r.ok) { store.set("lt", r.lt); const was = kid && kid.i; kids = r.kids; kid = kids.find(k => k.i === was && k.can) || kids.find(k => k.can) || null; }
  return r || { ok: false, error: "net" };
}
async function open(auth, h) {   // auth = {token} | {ticket} | {}(이 탭의 신청표). h.login(글) = 다시 로그인으로
  need = h; const lt = store.get("lt");
  panel("불러오고 있습니다");
  let r = lt ? await who({ lt }) : null;
  if ((!r || r.error === "session") && (auth.token || auth.ticket)) r = await who(auth);
  if (!r || !r.ok) { if (r && r.error === "net") { panel("연결하지 못했습니다", "새로고침해 주세요."); return true; } store.set("lt", null); return false; }
  if (!kid) { panel("신청할 수 있는 자녀가 없습니다", "이번 실험은 중학생과 예비 중1이 대상입니다. 문의는 카카오톡 채널로 해 주세요."); return true; }
  on = true;
  if (!seen) { seen = true; start(); } else if (opened) { openForm(); refresh(); } else location.reload();
  return true;
}
function close() { on = false; }
function forget() { on = false; ["lt", "req"].forEach(k => store.set(k, null)); kids = kid = null; }
async function start() {
  build();
  if (TK) $("l-test").hidden = false;
  for (let i = 0; !st; i++) { try { const r = await status(); if (r.ok) st = r; else { panel("지금은 신청을 받지 않습니다", "문의는 카카오톡 채널로 해 주세요."); return; } } catch (e) { if (i > 1) $("l-ws").textContent = "연결이 늦어지고 있습니다. 창을 닫지 말고 잠시만 기다려 주세요."; await sleep(700 + Math.random() * 1500); } }
  if (st.on === false) { panel("지금은 신청을 받지 않습니다", "문의는 카카오톡 채널로 해 주세요."); return; }
  if (!st.open) {
    const d = new Date(st.openAt + 9 * 36e5), h = d.getUTCHours();
    panel(`${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${h === 12 ? "낮 12" : h < 12 ? "오전 " + h : "오후 " + (h - 12)}시${d.getUTCMinutes() ? " " + d.getUTCMinutes() + "분" : ""}에 열립니다`, "이 창을 열어 두시면 시간이 되었을 때 신청 칸이 저절로 나옵니다.");
    $("l-cd").hidden = false;
    let sync = Date.now();
    while (now() < st.openAt + 150) {
      const s = Math.max(0, Math.ceil((st.openAt - now()) / 1000)), p = n => String(n).padStart(2, "0");
      $("l-cd").textContent = (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + p(Math.floor(s / 60) % 60) + ":" + p(s % 60);
      if (Date.now() - sync > (s > 600 ? 300000 : 120000) && s > 20) { sync = Date.now(); status().then(r => { if (r.ok) st = { ...st, openAt: r.openAt }; }).catch(() => {}); }
      await sleep(Math.min(250, Math.max(20, st.openAt + 150 - now())));
    }
    openForm();
    await sleep(Math.random() * 2500);
    await refresh();
  } else { left = st.left; openForm(); }
  const p = store.get("req"); if (p) { const k = kids.find(x => x.i === p.kid && x.n === p.who); if (k) { kid = k; drawKids(); F.agree.checked = true; T.forEach((t, i) => $("tp" + i).querySelector("input").checked = p.topics.includes(i + 1)); picked(); send(p); } }   // 보내던 중에 새로고침하거나 다시 로그인한 것 → 같은 신청을 이어서 확인
  setInterval(() => { if (on && !document.hidden && !busy) refresh(); }, 20000 + Math.random() * 5000);
  document.addEventListener("visibilitychange", () => { if (on && opened && !document.hidden && !busy) refresh(); });
}
const ERR = { topics: "주제를 골라 주세요.", agree: "개인정보 수집과 이용에 동의해 주세요.", kid: "자녀를 골라 주세요.", grade: "이번 실험은 중학생과 예비 중1이 대상입니다.",
  none: "학원에 등록된 정보와 달라 접수하지 못했습니다. 카카오톡으로 문의해 주세요.", closed: "지금은 신청을 받지 않습니다.", bad: "접수하지 못했습니다. 새로고침한 뒤 다시 해 주세요." };
function uid() { return crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join(""); }
$("l-back").onclick = () => need && need.back(); $("l-out2").onclick = () => need && need.out();
$("l-form").onsubmit = e => {
  e.preventDefault(); if (busy) return;
  const p = { action: "lab_apply", id: uid(), lt: store.get("lt"), kid: kid ? kid.i : -1, who: kid ? kid.n : "", topics: sel(), agree: F.agree.checked };
  const miss = !kid ? "kid" : !p.topics.length ? "topics" : !p.agree ? "agree" : "";
  if (miss) { say(ERR[miss]); if (F[miss]) F[miss].focus(); return; }
  if (TK) p.t = TK;
  send(p);
};
async function send(p) {
  busy = true; p.lt = store.get("lt") || p.lt; $("l-go").disabled = true; $("l-go").textContent = "접수하고 있습니다"; say("접수하고 있습니다. 창을 닫지 말고 기다려 주세요.", 1); store.set("req", p);
  const body = { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(p) };
  let r = null; const end = Date.now() + 120000;
  while (Date.now() < end) {
    try { r = await call(LAB_API, body, 60000); } catch (e) { r = null; }
    if (r && r.error !== "busy" && r.error !== "server" && r.error !== "early") break;   // 이 셋과 연결 끊김만 같은 신청ID 로 다시 보냄
    if (!r || r.error !== "early") say("신청이 몰려 순서를 기다리고 있습니다. 창을 닫지 마세요.", 1);
    await sleep(r && r.error === "early" ? Math.min(5000, Math.max(200, r.openAt - r.now + 100)) : 500 + Math.random() * 1500);
    r = null;
  }
  busy = false; $("l-go").disabled = false; $("l-go").textContent = "신청하기";
  if (!r) { say("결과를 확인하지 못했습니다. 아래 단추를 다시 눌러 주세요. 두 번 접수되지 않습니다."); $("l-go").textContent = "결과 다시 확인"; const old = $("l-form").onsubmit; $("l-form").onsubmit = e => { e.preventDefault(); $("l-form").onsubmit = old; send(p); }; return; }
  if (r.error === "session") { store.set("lt", null); need.login("로그인 시간이 지났습니다. 다시 로그인하시면 방금 하신 신청을 이어서 보냅니다."); return; }   // 보내던 신청(req)은 남겨 둠
  store.set("req", null);
  if (!r.ok) { say(r.error === "max" ? "한 학생이 " + r.max + "개까지 신청할 수 있습니다." : ERR[r.error] || ERR.bad); if (r.error === "none") kakao(); return; }
  left = r.left; say(""); T.forEach((t, i) => $("tp" + i).querySelector("input").checked = false);
  r.res.forEach(x => { if ((x.r === "ok" || x.r === "dup") && !kid.mine.includes(x.t)) kid.mine.push(x.t); });
  draw(); show(r);
}
function kakao() { const a = document.createElement("a"); a.href = SITE.kakao; a.target = "_blank"; a.rel = "noopener"; a.textContent = " 카카오톡 채널 열기"; a.style.textDecoration = "underline"; $("l-msg").append(a); }
function show(d) {
  const W = { ok: ["접수되었습니다", 1], dup: ["이미 접수되어 있습니다", 1], full: ["마감되었습니다", 0], limit: ["한 학생 " + d.max + "개까지라 접수되지 않았습니다", 0] };
  const got = d.res.some(x => W[x.r][1]), o = $("l-out");
  o.innerHTML = `<h2>신청 결과 <small id="l-kn" style="font-size:15px;font-weight:500"></small></h2>` + d.res.map(x => { const t = T[x.t - 1]; return `<div class="r ${W[x.r][1] ? "ok" : "no"}"><b>${W[x.r][0]}</b>${t[1]}<br><span>${t[3]} · ${HOUR[t[4]]}</span></div>`; }).join("")
    + (got ? `<p style="margin:8px 0 0">${won(d.res.filter(x => W[x.r][1]).length).replace(/^ · (합계 )?/, "수강료 $1")}${won(1) ? "<br>" : ""}${st && st.pay ? st.pay.replace(/[<>&]/g, "") : "수업과 결제는 학원에서 따로 안내해 드립니다."} 취소나 변경은 카카오톡으로 말씀해 주세요.</p>` : "")
    + `<div class="ln">${kids.some(k => k.can && k.mine.length < max) ? `<button type="button" class="btn pri" id="l-more">${room() > 0 ? "다른 주제 고르기" : "다른 자녀 신청하기"}</button>` : '<button type="button" class="btn line" id="l-more">신청 내역 보기</button>'}<a class="btn line" href="${SITE.kakao}" target="_blank" rel="noopener">카카오톡으로 문의</a></div>`;
  $("l-kn").textContent = kid.n; o.hidden = false; $("l-form").hidden = true;
  const m = $("l-more"); if (m) m.onclick = () => { o.hidden = true; if (room() <= 0) kid = kids.find(k => k.can && k.mine.length < max) || kid; $("l-form").hidden = false; drawKids(); draw(); refresh(); $("l-form").scrollIntoView({ behavior: "smooth" }); };
  o.scrollIntoView({ block: "center" }); o.focus({ preventScroll: true });
}
return { open, close, forget, has: () => !!store.get("lt"), relogin: () => store.set("lt", null) };
})();
