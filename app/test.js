/* 더원 앱을 만들기 전 시험: 홈 화면 앱에서 카카오 로그인을 하면 앱으로 돌아오는가.
   카카오가 준 값(code)은 쓰지 않고 바로 지움. 서버에는 카카오 앱 번호(REST 키, 공개 값)만 물음(지금 있는 parent_config). 개인정보를 읽거나 남기지 않음. */
(function () {
  "use strict";
  const API = location.hostname === "localhost" ? "/exec" : "https://script.google.com/macros/s/AKfycbwke0j_-JzhCmIQjCvrK0DNPmbqMGYKcDspfXqsXguNECP2tPus6dPY9mpXXYqexhvJ/exec";
  const KAKAO = location.hostname === "localhost" ? "/kakao" : "https://kauth.kakao.com/oauth/authorize";
  const BACK = location.origin + "/app/";
  const $ = id => document.getElementById(id), ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
  const app = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const ua = navigator.userAgent, ios = /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), 폰 = ios ? "아이폰" : /Android/.test(ua) ? "안드로이드" : "컴퓨터";
  const 곳 = app ? "홈 화면 앱" : /KAKAOTALK/i.test(ua) ? "카카오톡 안의 화면" : ios ? "사파리(인터넷 앱)" : "인터넷 앱";
  const now = () => new Date().toTimeString().slice(0, 5);
  async function hex(s) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), x => x.toString(16).padStart(2, "0")).join(""); }
  const four = async st => String(parseInt((await hex("숫자" + st)).slice(0, 8), 16) % 10000).padStart(4, "0");
  function log(t) { const L = ls.get("시험기록") || []; L.push(now() + " " + 폰 + ", " + t); ls.set("시험기록", L.slice(-12)); draw(); }
  function draw() { const L = ls.get("시험기록") || []; $("log").replaceChildren(...(L.length ? L : ["아직 없습니다"]).map(t => { const li = document.createElement("li"); li.textContent = t; return li; })); }

  $("where").className = app ? "ok" : "wn";
  $("where").textContent = app ? "지금 " + 폰 + "의 홈 화면 앱으로 열려 있습니다. 아래 노란 단추를 누르세요." : "지금은 " + 곳 + "입니다. " + (ios ? "아래(또는 위)의 공유 단추에서 「홈 화면에 추가」 를 누른 뒤, 홈 화면의 「더원 시험」 으로 다시 여세요." : "오른쪽 위 점 세 개에서 「홈 화면에 추가」(또는 「앱 설치」) 를 누른 뒤, 홈 화면의 「더원 시험」 으로 다시 여세요.");

  async function back(q) {
    history.replaceState(null, "", location.pathname);
    const st = String(q.get("state") || ""), my = ls.get("시험문");
    if (q.get("error")) { ls.del("시험문"); return log("카카오에서 취소하거나 막힘 (" + String(q.get("error")).slice(0, 30) + ")"); }
    if (my && my.st === st) { ls.del("시험문"); $("pad").hidden = true; return log(my.app === app ? "성공: " + 곳 + "에서 시작해 그대로 돌아옴" : "저장 칸은 같지만 " + (my.app ? "홈 화면 앱" : "인터넷 앱") + "에서 시작해 " + 곳 + "(으)로 돌아옴"); }
    if (!/^[0-9a-f]{64}$/.test(st)) return log("모르는 값으로 돌아옴");
    $("num").textContent = await four(st); $("stray").hidden = false; $("run").hidden = $("pad").hidden = true; log("앱이 아니라 " + 곳 + "(으)로 돌아옴");
  }
  function pad() { const my = ls.get("시험문"); $("pad").hidden = !(my && Date.now() - my.at < 600000 && !document.hidden && $("stray").hidden); }
  $("go").onclick = async () => {
    $("go").disabled = true; $("msg").textContent = "카카오로 가는 중입니다";
    try {
      const c = await (await fetch(API + "?action=parent_config")).json(); if (!c || !c.clientId) throw 0;
      const st = await hex(Array.from(crypto.getRandomValues(new Uint8Array(32))).join()); ls.set("시험문", { st, at: Date.now(), app });
      location.href = KAKAO + "?response_type=code&client_id=" + encodeURIComponent(c.clientId) + "&redirect_uri=" + encodeURIComponent(BACK) + "&state=" + st;
    } catch (e) { $("msg").textContent = "연결하지 못했습니다. 잠시 뒤 다시 눌러 주세요."; $("go").disabled = false; }
  };
  $("put").onclick = async () => {
    const my = ls.get("시험문"); if (!my) return pad();
    if ($("dg").value.trim() !== await four(my.st)) { $("pmsg").textContent = "숫자가 다릅니다. 방금 나온 숫자를 넣어 주세요."; return; }
    ls.del("시험문"); $("dg").value = ""; $("pad").hidden = true; log("성공: 숫자를 넣어 앱으로 이어짐");
  };
  $("pdf").onclick = () => {
    const o = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>", "<</Length 44>>stream\nBT /F 28 Tf 60 90 Td (THE ONE TEST) Tj ET    \nendstream", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
    let s = "%PDF-1.4\n"; const at = o.map((x, i) => { const p = s.length; s += (i + 1) + " 0 obj" + x + "endobj\n"; return p; }), z = s.length;
    s += "xref\n0 6\n0000000000 65535 f \n" + at.map(p => String(p).padStart(10, "0") + " 00000 n \n").join("") + "trailer<</Size 6/Root 1 0 R>>\nstartxref\n" + z + "\n%%EOF";
    const f = new File([s], "시험.pdf", { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).then(() => log("PDF: 공유 창으로 열림"), e => log("PDF: 공유 창 " + (e && e.name === "AbortError" ? "열었다가 닫음" : "안 열림")));
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); log("PDF: 내려받기로 열어 봄"); }
  };
  $("web").onclick = () => { log("홈페이지 열기를 누름"); location.href = "/index.html"; };
  addEventListener("pageshow", () => { $("go").disabled = false; $("msg").textContent = ""; pad(); }); document.addEventListener("visibilitychange", pad);
  draw(); const q = new URLSearchParams(location.search); if (q.get("code") || q.get("error")) back(q); else pad();
})();
