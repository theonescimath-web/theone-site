/* 출석을 저장하지 않아 영상이 닫혀 있는 수업 — 선생님 출석부(teacher.html)에서 부름. 선생님은 자기 반만, 원장님 · 실장님은 모두(서버 vod_todo 가 고름).
   쓰는 법: teacher.html 의 <section id="t-days"> 안 맨 위에 <div id="t-vod" hidden></div>, 로그인 뒤(useBoot)와 저장 뒤에 window.vodTodo && vodTodo(token()) */
window.vodTodo = async function (token) {
  const box = document.getElementById("t-vod"); if (!box || !token) return; let r; try { r = await apiPost({ action: "vod_todo", token }); } catch (e) { return; }
  box.replaceChildren(); box.hidden = !(r && r.ok && r.할일.length); if (box.hidden) return; const d = document.createElement("div"), h = document.createElement("b"), u = document.createElement("ul"); d.className = "tx-v-al"; h.textContent = "출석을 저장하지 않아 영상이 닫혀 있습니다"; d.append(h, u);
  r.할일.slice(0, 12).forEach(x => { const li = document.createElement("li"), p = x.날짜.split("-"); li.textContent = +p[1] + "월 " + +p[2] + "일 " + x.반 + (x.잠김 ? " (저장할 수 있는 날이 지났습니다. 실장님께 말씀해 주세요)" : ""); u.append(li); }); if (r.할일.length > 12) { const li = document.createElement("li"); li.textContent = "그 밖에 " + (r.할일.length - 12) + "개"; u.append(li); } box.append(d);
};
