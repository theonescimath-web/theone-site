/* 관리 화면(admin.html) 안에 들어가는 쪽(01-02). <script src="js/inadm.js" data-to="fee/all"> 를 head 에.
   따로 열면 관리 화면의 그 칸으로 보내고, 안에서는 머리 · 꼬리를 숨김. 다른 사이트가 끼워 넣으면 아무것도 안 보임. */
(function () {
  const me = document.currentScript, H = document.documentElement;
  if (window.top === window) {
    let to = me.dataset.to; const h = location.hash;
    if (me.dataset.hash) { const m = JSON.parse(me.dataset.hash); if (m[h]) to = m[h]; }
    H.style.visibility = "hidden"; location.replace("admin.html#" + to); return;
  }
  try { if (window.parent.location.origin !== location.origin) throw 0; } catch (e) { H.style.display = "none"; return; }
  H.classList.add("inadm");
  const s = document.createElement("style");
  s.textContent = "#site-header,#site-footer,body>.util,body>header,body>footer,body>.mbar,.float,.draft,.inadm-hide{display:none!important}html.inadm,html.inadm body{background:#f4f6fa;padding-top:0!important;padding-bottom:0!important}";
  document.head.appendChild(s);
  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("a[href]"); if (!a || a.target || a.hasAttribute("download")) return; const u = a.getAttribute("href"); if (/^(#|tel:|mailto:|blob:|data:)/.test(u)) return; a.target = "_top"; }, true);
})();
