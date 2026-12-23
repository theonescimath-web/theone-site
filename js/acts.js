/* 창체 활동 모음 그리기 — 12-23 activities.html 에서 옮김(학부모 화면 parent.html 이 씀). js/member.js 먼저.
   자료는 이 파일에 없음: 서버 parent_acts(연결된 자녀가 재원 중인 학부모 세션)가 보낸 것만 그림. 공개는 member_taste(이달의 활동 1개)뿐.
   MZ.acts($) → { data(자료), show('a' 활동 | 'x' 목록) } · MZ.actCard(활동) */
(function () {
  const { E, U } = MZ;
  let D = null, nat = false, pst = "접수중", mo = 0, fi = "전체", gr = "전체", how = "전체", q = "", ns = "전체", nk = "전체";
  const ms = a => [].concat(a.달 || []).map(Number);
  const school = a => MZ.teacher(a) || /학교 단체|선생님이 신청/.test(a.대상 || "");
  function grades(t) {
    t = String(t || ""); if (!t || /누구나|이상|학생·학부모/.test(t)) return ["초", "중", "고"];
    const g = new Set(); if (/초|유아/.test(t)) g.add("초"); if (/중/.test(t)) g.add("중"); if (/고/.test(t)) g.add("고"); if (/초\d?~고/.test(t)) g.add("중");
    return g.size ? [...g] : ["초", "중", "고"];
  }
  const chips = (k, L, c) => '<div class="f" role="group">' + L.map(x => `<button type="button" class="c ${x[0] == c ? "s" : ""}" data-k="${k}" data-x="${E(x[0])}" aria-pressed="${x[0] == c}">${E(x[1])}</button>`).join("") + "</div>";

  /* 신청 단추: 학교로 신청하는 것은 단추 대신 글, 통합예약 검색 주소가 있으면 그쪽, 없으면 링크 + 검색어 */
  function go(a, s) {
    if (MZ.teacher(a)) return `<div style="margin-top:auto"><span class="go t">${E(a.신청방법)}</span>${U(a.링크) ? `<p class="hint"><a target="_blank" rel="noopener" href="${E(U(a.링크))}">${E(a.링크글 || "안내 보기")} ↗</a></p>` : ""}</div>`;
    const u = U(a.검색주소) || U(a.링크);
    if (!u) return `<div style="margin-top:auto"><span class="go t">${E(a.신청방법 || "신청하는 곳은 기관 공지를 확인하세요")}</span></div>`;
    const lab = a.링크글 ? a.링크글 + " 보기" : s.k === "on" ? "신청하러 가기" : "안내 보러 가기";
    const hint = !U(a.검색주소) && a.찾는말 && a.링크상태 === "목록" ? `<p class="hint">열린 쪽 검색칸에 「${E(a.찾는말)}」</p>` : "";
    return `<div style="margin-top:auto">${hint}<a class="go ${s.k === "on" ? "" : "l"}" style="margin-top:8px" target="_blank" rel="noopener" href="${E(u)}">${E(lab)}</a></div>`;
  }
  function card(a) {
    const s = MZ.state(a);
    return `<div class="k"><span class="b ${s.k}">${E(s.b)}</span><h3>${E(a.이름)}</h3><div class="m">${E(a.갈래)} · ${E(a.대상 || "대상은 안내 확인")}</div>` +
      `<div class="tags">${MZ.sgTag(a.생기부)}</div><p class="t">${E(s.t)}</p><p class="m">${E(a.내용)}</p>${go(a, s)}</div>`;
  }
  /* 통합예약 프로그램 카드(기관 표시) */
  /* 12-23: 「접수중·접수예정」 은 시각이 지나면 넘김(예정→중→마감). 기관이 일찍 닫은 「접수마감」 은 그대로 */
  const pk = p => { if (p.지난해안내) return "지난해 안내"; if (!/^접수(중|예정)$/.test(p.상태 || "")) return p.상태; const n = MZ.now(), s = MZ.D(p.신청시작), e = MZ.D(p.신청마감, true); return e && n > e ? "접수마감" : s ? (n < s ? "접수예정" : "접수중") : p.상태; };
  const fr2 = v => { const m = /^(\S+)\s*~\s*(\S+)$/.exec(String(v || "")); return m && MZ.D(m[1]) ? MZ.fd(m[1]) + " ~ " + (m[1].slice(0, 10) === m[2].slice(0, 10) && m[2].length > 10 ? m[2].slice(11, 16) : MZ.fd(m[2], 1)) : String(v || ""); };
  function pr(p) {
    const k = pk(p), c = k === "접수중" ? "pst1" : k === "접수예정" ? "pst1" : k === "접수마감" ? "pst0" : "pst2", kl = k === "접수중" && p.대기 ? "접수중 · 정원 다 참(대기 신청)" : k;
    const rows = [["기관", p.기관], ["대상", p.대상], ["신청기간", MZ.fr(p.신청시작, p.신청마감) || (p.신청시작 === "" && p.신청마감 === "" ? "늘 열림(견학체험)" : "")], ["운영기간", fr2(p.운영기간)], ["모집인원", /^\d+$/.test(p.모집인원 || "") ? p.모집인원 + "명" : p.모집인원], ["장소", p.장소]].filter(x => x[1]);
    const u = U(p.안내창주소);
    return `<${u ? "a" : "div"} class="p"${u ? ` target="_blank" rel="noopener" href="${E(u)}"` : ""}><div class="h"><h3>${E(p.제목)}</h3><span class="${c}"${k === "접수예정" ? ' style="background:#0d3f8c"' : kl !== k ? ' style="white-space:normal;max-width:46%;text-align:center"' : ""}>${E(kl)}</span></div>` +
      `<dl>${rows.map(x => `<dt>${x[0]}</dt><dd>${E(x[1])}</dd>`).join("")}</dl><div class="tags" style="margin:0 0 10px">${MZ.sgTag(p.생기부)}</div>` +
      '<div style="margin-top:auto"></div>' +
      `<span class="go ${k === "접수중" ? "" : "l"}" style="margin-top:0">${k === "접수중" ? (p.대기 ? "안내 보고 대기 신청하기" : "안내 보고 신청하기") : "안내 보기"}</span></${u ? "a" : "div"}>`;
  }
  /* 전국 과학 행사 */
  const NST = { "접수중": ["on", 1], "접수예정": ["soon", 2], "모름": ["last", 3], "지난해 안내": ["last", 4], "접수마감": ["off", 5] };
  const nKind = n => /교육청/.test(n.기관) ? "다른 시도 교육청" : /국립/.test(n.기관) ? "국립과학관" : /창의재단|천문/.test(n.기관) ? "창의재단·천문연" : "대학";
  function ncard(n) {
    const st = NST[n.상태] || ["last", 3], s = MZ.sg(n.생기부) || ["n", ""];
    const b = n.상태 === "접수예정" && n.신청시작 ? MZ.fd(n.신청시작) + " 열림" : n.상태 === "모름" ? "일정 확인 중" : n.상태;
    const lab = s[0] === "n" ? "생기부에는 적히지 않음 · 탐구 주제 찾기용" : s[0] === "q" ? "생기부 기재는 학교에 확인 · 개인 참가는 탐구 주제 찾기용" : "생기부에 적을 수 있음 (그 시도 교육청 기관 · 학교장 승인)";
    const when = MZ.fr(n.신청시작, n.신청마감);
    const rows = [["대상", n.대상], ["비용", n.비용], ["장소", n.장소], ["신청", when || n.신청기간], ["자리", n.자리], ["운영", n.운영기간], ["열리는 달", (n.열리는달 || []).length ? n.열리는달.join("·") + "월" + (n.해마다 ? " · 해마다" : "") : ""]].filter(x => x[1]);
    const u = U(n.안내창주소);
    return `<div class="k"><span class="b ${st[0]}">${E(b)}</span><h3>${E(n.제목)}</h3><div class="m">${E(n.기관)}</div><span class="ntag ${s[0]}">${E(lab)}</span>` +
      `<dl style="display:grid;grid-template-columns:64px 1fr;gap:2px 10px;margin:4px 0 12px;font-size:14px">${rows.map(x => `<dt>${x[0]}</dt><dd>${E(x[1])}</dd>`).join("")}</dl>` +
      (u ? `<a class="go l" target="_blank" rel="noopener" href="${E(u)}">${n.링크상태 === "막힘" ? "기관 누리집 열기" : "안내 보기"}</a>` : "") + `</div>`;
  }
  function national() {
    const N = D.national || [];
    let h = `<section class="nat" id="national"><h2>전국 과학 행사 <span class="m" style="font-weight:400">· 울산 밖 · ${N.length}개</span></h2>` +
      `<div class="warn">대부분 생기부에는 적히지 않습니다 — 카드마다 표시를 보세요<span>국립과학관·과학창의재단·대학·연구소 행사에 개인으로 참가한 것은 학교생활기록부에 적을 수 없습니다(교육부 학교생활기록부 기재요령). 관심 분야를 넓히고 탐구 주제를 찾는 데 쓰세요. 다른 시도 교육청 기관 행사처럼 적을 수 있거나 학교에 확인할 것은 카드마다 따로 적었습니다.</span></div>`;
    const sts = ["전체", "접수중", "접수예정", "모름", "지난해 안내", "접수마감"].filter(x => x === "전체" || N.some(n => n.상태 === x));
    h += '<div class="fl"><b>상태</b>' + chips("ns", sts.map(x => [x, (x === "모름" ? "일정 확인 중" : x) + (x === "전체" ? "" : " " + N.filter(n => n.상태 === x).length)]), ns) + "</div>";
    h += '<div class="fl"><b>기관</b>' + chips("nk", ["전체", "국립과학관", "창의재단·천문연", "대학", "다른 시도 교육청"].map(x => [x, x]), nk) + "</div>";
    const L = N.filter(n => (ns === "전체" || n.상태 === ns) && (nk === "전체" || nKind(n) === nk))
      .sort((a, b) => (NST[a.상태] || [0, 9])[1] - (NST[b.상태] || [0, 9])[1] || String(a.신청시작 || "9").localeCompare(String(b.신청시작 || "9")));
    h += `<p class="m">${L.length}개 · ${E(MZ.cd(D.checked && D.checked.national))} 확인 · 일정은 기관 안내가 바뀔 수 있으니 신청 전에 꼭 다시 보세요</p><div class="g">${L.map(ncard).join("") || '<p class="m">맞는 행사가 없습니다.</p>'}</div></section>`;
    return h;
  }
  function ulsan() {
    const A = D.activities || [], P = D.programs || [];
    let h = "";
    const S = A.map(a => [a, MZ.state(a)]);
    const on = S.filter(x => x[1].k === "on").sort((x, y) => x[1].at - y[1].at), soon = S.filter(x => x[1].k === "soon").sort((x, y) => x[1].at - y[1].at);
    const recent = S.filter(x => x[1].k === "off" && x[1].at > +MZ.now() - 14 * 864e5).sort((x, y) => y[1].at - x[1].at);
    const m = MZ.month(), m2 = m % 12 + 1, last = S.filter(x => x[1].k === "last" && ms(x[0]).some(v => v === m || v === m2) && ms(x[0]).length < 12);
    h += `<h2>지금 신청할 수 있는 활동 <span class="m" style="font-weight:400">· ${E(MZ.today())} 기준</span></h2>`;
    h += `<h3 style="font-size:16px;margin:16px 0 8px">신청 중 ${on.length}</h3><div class="g">${on.map(x => card(x[0])).join("") || '<p class="m">지금 신청 중인 활동이 없습니다.</p>'}</div>`;
    h += `<h3 style="font-size:16px;margin:22px 0 8px">곧 열림 ${soon.length}</h3><div class="g">${soon.map(x => card(x[0])).join("") || '<p class="m">날짜가 나온 다음 일정이 아직 없습니다.</p>'}</div>`;
    if (last.length) h += `<h3 style="font-size:16px;margin:22px 0 8px">이번 달·다음 달 — 지난해 이맘때 열린 활동 ${last.length}</h3><p class="hint" style="margin:0 0 8px">올해 날짜가 아직 나오지 않았습니다. 지난해 일정을 보고 미리 준비하세요.</p><div class="g">${last.map(x => card(x[0])).join("")}</div>`;
    if (recent.length) h += `<h3 style="font-size:16px;margin:22px 0 8px">최근 마감 ${recent.length}</h3><div class="g">${recent.map(x => card(x[0])).join("")}</div>`;
    /* 프로그램 */
    const keys = ["접수중", "접수예정", "접수마감", "지난해 안내"].filter(k => P.some(p => pk(p) === k));
    if (!keys.includes(pst)) pst = keys[0] || "접수중";
    h += '<h2>통합예약 프로그램 — 안내창으로 바로</h2>' + chips("pst", keys.map(k => [k, k + " " + P.filter(p => pk(p) === k).length]), pst) +
      `<p class="sub">${E(MZ.cd(D.checked && D.checked.programs))} 기관 표시로 확인한 접수 상태입니다. 선착순이 차면 기간 안에도 마감됩니다.</p>` +
      `<div class="g g2">${P.filter(p => pk(p) === pst).sort((x, y) => (x.대기 ? 1 : 0) - (y.대기 ? 1 : 0)).map(pr).join("")}</div>`;
    /* 달별 */
    h += "<h2>달별로 모두 보기</h2>";
    h += '<div class="fl"><b>달</b>' + chips("mo", [[0, "전체"], ...Array.from({ length: 12 }, (_, i) => [i + 1, i + 1 + "월"])], mo) + "</div>";
    h += '<div class="fl"><b>갈래</b>' + chips("fi", ["전체", "과학", "수학", "정보·공학", "인문", "진로·자치", "예술·보건", "융합"].map(x => [x, x]), fi) + "</div>";
    h += '<div class="fl"><b>학년</b>' + chips("gr", [["전체", "전체"], ["초", "초등"], ["중", "중학생"], ["고", "고등학생"]], gr) + "</div>";
    h += '<div class="fl"><b>신청</b>' + chips("how", [["전체", "전체"], ["직접", "개인이 직접"], ["학교", "학교를 통해"]], how) + "</div>";
    h += `<input type="search" id="q" placeholder="활동 이름·기관 찾기" aria-label="활동 찾기" value="${E(q)}" style="margin:6px 0 4px">`;
    const L = A.filter(a => (!mo || ms(a).includes(mo)) && (fi === "전체" || fi.split("·").some(f => String(a.갈래).includes(f))) && (gr === "전체" || grades(a.대상).includes(gr)) &&
      (how === "전체" || (how === "학교") === school(a)) && (!q || (a.이름 + " " + (a.주관 || "") + " " + (a.내용 || "")).includes(q)));
    h += `<p class="m">${L.length}개</p>` + L.map(a => { const s = MZ.state(a);
      return `<div class="r"><div><h3>${E(a.이름)} <span class="b ${s.k}">${E(s.b)}</span></h3><div class="m">${E(a.갈래)}${a.대상 ? " · " + E(a.대상) : ""} · ${ms(a).length >= 12 ? "매달" : ms(a).join("·") + "월"}</div>` +
        `<div class="tags">${MZ.sgTag(a.생기부)}</div><div style="font-size:14.5px;margin-top:4px">${E(s.t)}</div></div>${go(a, s)}</div>`; }).join("");
    return h;
  }
  /* 서버가 주는 목록(list) — 제목·글도 서버 값만 씀 */
  let lg = "전체", lr = false, lq = "";
  const card2 = x => `<div class="k${x.r ? " rc" : ""}">${x.r && D.list.rec ? `<div class="tags" style="margin:0"><span class="rb">${E(D.list.rec)}</span></div>` : ""}<h3>${E(x.t)}</h3><div class="m">${E(x.m)}</div>` +
    (x.p || []).map(p => `<p>${E(p)}</p>`).join("") + (x.n || []).map(n => `<p class="x"><b>${E(n[0])}</b><br>${E(n[1])}</p>`).join("") +
    ((x.d || []).length ? `<details><summary>요약 더 보기</summary>${x.d.map(p => `<p>${E(p)}</p>`).join("")}</details>` : "") + (x.w ? `<p style="margin:12px 0 0"><span class="out">${E(x.w)}</span></p>` : "") +
    (x.a || []).map(a => U(a[1]) ? `<a class="go l" style="margin-top:12px" target="_blank" rel="noopener" href="${E(U(a[1]))}">${E(a[0])}</a>` : "").join(" ") + "</div>";
  function extra() {
    const V = D.list.items, G = [...new Set(V.map(x => x.g))];
    const L = V.filter(x => (lg === "전체" || x.g === lg) && (!lr || x.r) && (!lq || (x.t + " " + x.m).includes(lq)));
    return `<h2>${E(D.list.title)}</h2><p class="sub">${E(D.list.note)}</p><input type="search" id="lq" placeholder="제목이나 저자 찾기" aria-label="목록 찾기" value="${E(lq)}">` +
      '<div class="fl" style="margin-top:8px"><b>갈래</b>' + chips("lg", ["전체", ...G].map(g => [g, g]), lg) + "</div>" +
      (D.list.rec ? '<div class="fl"><b>보기</b>' + chips("lr", [["", "전체"], ["1", D.list.rec]], lr ? "1" : "") + "</div>" : "") +
      `<p class="m">${L.length}권</p><div class="g">${L.map(card2).join("")}</div>`;
  }
  MZ.actCard = card;
  MZ.acts = $ => {
    let view = "a";
    function draw() {
      if (!D) return;
      let h = '<div class="w">';
      if (view === "x" && D.list) h += extra();
      else h += `<h2>창체 활동 모음</h2><p class="sub">울산에서 중·고등학생이 신청할 수 있는 활동을 모았습니다. 단추를 누르면 기관의 신청 쪽이 새 창으로 열리고, 신청은 기관 사이트에서 직접 합니다.</p><div class="note">${E(MZ.NOTICE)}</div>` +
        chips("nat", [["", "울산 창체 활동"], ["1", "전국 과학 행사 · 탐구 주제 찾기용"]], nat ? "1" : "") + (nat ? national() : ulsan());
      $.innerHTML = h + "</div>";
    }
    $.addEventListener("click", e => {
      const t = e.target.closest("button"); if (!t || !$.contains(t)) return; const d = t.dataset;
      if (d.k === "nat") nat = !!d.x; else if (d.k === "pst") pst = d.x; else if (d.k === "mo") mo = +d.x; else if (d.k === "fi") fi = d.x; else if (d.k === "gr") gr = d.x; else if (d.k === "how") how = d.x;
      else if (d.k === "ns") ns = d.x; else if (d.k === "nk") nk = d.x; else if (d.k === "lg") lg = d.x; else if (d.k === "lr") lr = !!d.x; else return;
      const y = scrollY; draw(); scrollTo(0, y);
    });
    $.addEventListener("change", e => { if (e.target.id === "q") { q = e.target.value.trim(); draw(); } else if (e.target.id === "lq") { lq = e.target.value.trim(); draw(); } });
    return { data: x => { D = x; }, show: v => { view = v; draw(); } };
  };
})();
