<script>
/* =========================================================
   UI
   ========================================================= */
const main = $("#main");
const ICON = {
  play: `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11l9-5.5z"/></svg>`,
  cam: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
  up: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12V3M4 7l4-4 4 4M3 14h10"/></svg>`,
  yt: `<svg width="18" height="13" viewBox="0 0 24 17"><rect width="24" height="17" rx="4" fill="#E62117"/><path d="M9.6 4.6v7.8l6.6-3.9z" fill="#fff"/></svg>`,
};

/* ---------- theme ---------- */
function applyTheme() { if (S.set.theme) document.documentElement.dataset.theme = S.set.theme; else delete document.documentElement.dataset.theme; }

/* ---------- popovers / dialogs ---------- */
let popEl = null;
function closePop() { popEl?.remove(); popEl = null; }
function openPop(anchor, html, onMount) {
  closePop();
  const p = document.createElement("div"); p.className = "pop"; p.innerHTML = html; document.body.append(p); popEl = p;
  const r = anchor.getBoundingClientRect(), pw = p.offsetWidth;
  p.style.top = Math.min(innerHeight - p.offsetHeight - 10, r.bottom + 6) + "px";
  p.style.left = Math.max(10, Math.min(innerWidth - pw - 10, r.right - pw)) + "px";
  onMount && onMount(p);
  setTimeout(() => document.addEventListener("pointerdown", function h(e) { if (!p.contains(e.target)) { closePop(); document.removeEventListener("pointerdown", h); } }), 0);
  return p;
}
document.addEventListener("keydown", e => { if (e.key === "Escape") { closePop(); $(".lightbox")?.remove(); } });
function ask({ title, html, ok = "확인", wide }) {
  const d = $("#dlgAsk"); $("#askTitle").textContent = title; $("#askBody").innerHTML = html; $("#askOk").textContent = ok;
  d.style.width = wide ? "min(860px,calc(100vw - 24px))" : "";
  d.returnValue = ""; d.showModal();
  setTimeout(() => $("#askBody").querySelector("input,textarea,select")?.focus(), 30);
  return new Promise(res => d.addEventListener("close", () => res(d.returnValue === "ok" ? Object.fromEntries(new FormData($("#formAsk"))) : null), { once: true }));
}
function lightbox(src) { const l = document.createElement("div"); l.className = "lightbox"; l.innerHTML = `<img alt="" src="${src}">`; l.onclick = () => l.remove(); document.body.append(l); }

/* ---------- meters (top bar) ---------- */
function renderMeters(deducted) {
  const el = $("#meters"); if (!el || !S.ws) return;
  const parts = [];
  if (S.set.mode === "api") {
    const left = anthLeft(), spent = anthSpent();
    const lvl = left == null ? "" : left <= 0 ? "out" : left < 2 ? "low" : "ok";
    const pct = left == null || !S.set.balance ? 0 : Math.max(0, Math.min(100, left / S.set.balance * 100));
    parts.push(`<button class="meter ${lvl}" data-m="anth" title="Claude API 크레딧"><span class="dot"></span><span class="lbl">Claude API</span><b>${left == null ? (S.set.anthKey ? "사용 " + fmtUSD(spent) : "키 없음") : fmtUSD(left)}</b>${left != null ? `<span class="bar"><i style="width:${pct}%"></i></span>` : ""}${deducted ? `<span class="minus">−${fmtUSD(deducted)}</span>` : ""}</button>`);
  } else parts.push(`<button class="meter ok" data-m="anth" title="Claude 구독으로 생성 — API 크레딧 차감 없음"><span class="dot"></span><b>Claude 구독</b></button>`);
  const d = EL.data, used = +d?.character_count || 0, lim = +d?.character_limit || 0, left = Math.max(0, lim - used);
  const elLvl = EL.state === "ok" ? (left <= 0 ? "out" : left / lim < 0.15 ? "low" : "ok") : EL.state === "nokey" ? "" : "err";
  const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n);
  parts.push(`<button class="meter ${elLvl}" data-m="el" title="TateScribe (ElevenLabs) 크레딧"><span class="dot"></span><span class="lbl">Scribe</span><b>${EL.state === "ok" ? short(left) : EL.state === "nokey" ? "키 없음" : EL.state === "noperm" ? "권한" : "—"}</b>${EL.state === "ok" ? `<span class="bar"><i style="width:${lim ? left / lim * 100 : 0}%"></i></span>` : ""}</button>`);
  const act = upMgr.active(), run = upMgr.running;
  const upTxt = run ? `${Math.round((run.live ?? run.offset / run.size) * 100)}%` : act.length ? (act.some(u => u.state === "needauth") ? "연결 필요" : act.some(u => u.state === "needfile") ? "파일 필요" : act.some(u => u.state === "error") ? "오류" : "대기 " + act.length) : `${ytQuota()}/100`;
  const upLvl = run ? "ok" : act.some(u => ["needauth", "needfile", "error"].includes(u.state)) ? "low" : "";
  parts.push(`<button class="meter ${upLvl}" data-m="yt" title="YouTube 업로드">${ICON.yt}<b>${upTxt}</b></button>`);
  const needDrive = S.set.sync && !dValid();
  const gLvl = !S.set.gClient ? "" : !gValid() || needDrive ? "low" : SY.state === "err" ? "err" : "ok";
  parts.push(`<button class="meter ${gLvl}" data-m="g" title="Google 계정 · 동기화"><span class="dot"></span><b>${!S.set.gClient ? "Google 설정" : !gValid() ? "Google 연결" : needDrive ? "Drive 연결" : SY.state === "run" ? "동기화 중" : S.set.sync ? "동기화됨" : "YouTube 연결됨"}</b></button>`);
  el.innerHTML = parts.join("");
}
$("#meters").addEventListener("click", e => {
  const b = e.target.closest(".meter"); if (!b) return;
  const k = b.dataset.m;
  if (k === "anth") return anthPop(b);
  if (k === "el") { refreshEL(true); const d = EL.data; return openPop(b, EL.state === "ok" ? `<b>TateScribe · ElevenLabs</b><p class="small muted" style="margin:6px 0">${(+d.character_limit - +d.character_count).toLocaleString()} / ${(+d.character_limit).toLocaleString()} 크레딧 남음 · ${esc(d.tier || "")}</p><p class="small faint" style="margin:0">전사에 쓰인 만큼 자동으로 줄어들어요. 키는 TateScribe와 공유해요.</p>` : `<b>ElevenLabs</b><p class="small muted">${EL.state === "nokey" ? "키가 없어요. 설정에서 넣거나 TateScribe에 먼저 넣으세요." : EL.state === "noperm" ? "키에 'User → Read' 권한이 없어서 잔액을 못 읽어요. 전사는 됩니다." : "잔액을 불러오지 못했어요."}</p><button class="mi" data-a="set">설정 열기</button>`, p => p.querySelector("[data-a=set]")?.addEventListener("click", () => { closePop(); openSettings(); })); }
  if (k === "yt") return upPop(b);
  if (k === "g") return gPop(b);
});
function anthPop(b) {
  if (S.set.mode !== "api") return openPop(b, `<b>Claude 구독 모드</b><p class="small muted">회의록은 claude.ai 동반 페이지에서 Tate 님의 Claude 계정으로 만들어요. API 크레딧은 차감되지 않아요.</p><button class="mi" data-a="set">설정에서 바꾸기</button>`, p => p.querySelector("[data-a=set]").onclick = () => { closePop(); openSettings(); });
  const left = anthLeft(), rows = S.ws.ledger.slice(-8).reverse();
  openPop(b, `<b>Claude API 크레딧</b>
    <p class="small muted" style="margin:6px 0">${left == null ? "잔액을 입력하면 남은 금액이 여기 보여요." : `입력한 잔액 ${fmtUSD(S.set.balance)} − 사용 ${fmtUSD(anthSpent())} = <b>${fmtUSD(left)}</b>`}</p>
    ${rows.length ? `<div class="small" style="max-height:220px;overflow:auto">${rows.map(l => `<div class="row" style="justify-content:space-between;padding:3px 0;border-bottom:1px solid var(--line)"><span>${new Date(l.at).toLocaleDateString("ko-KR", { month: "short", day: "numeric" })} · ${modelName(l.model)} · ${(l.in / 1000).toFixed(1)}k→${(l.out / 1000).toFixed(1)}k</span><b class="mono">−${fmtUSD(l.cost)}</b></div>`).join("")}</div>` : `<p class="small faint">아직 사용 기록이 없어요.</p>`}
    <div class="hr"></div><button class="mi" data-a="bal">잔액 다시 입력</button><a class="mi" href="https://console.anthropic.com/settings/billing" target="_blank" rel="noopener">Anthropic Console 열기 ↗</a>
    <p class="small faint" style="margin:6px 4px 0">Anthropic은 일반 API 키로 잔액을 조회할 수 없어서, 실제 토큰 사용량 × 공식 단가로 계산해 차감해요.</p>`, p => p.querySelector("[data-a=bal]").onclick = async () => {
    closePop(); const r = await ask({ title: "현재 API 잔액", html: `<label class="f">console.anthropic.com → Billing 에 보이는 금액 (USD)<input type="number" step="0.01" min="0" name="b" value="${left != null ? left.toFixed(2) : ""}"></label>`, ok: "저장" });
    if (r && r.b !== "") { S.set.balance = +r.b; S.set.balanceAt = Date.now(); saveSet(); renderMeters(); }
  });
}
function upPop(b) {
  const list = upMgr.list.filter(u => u.state !== "canceled").slice(-8).reverse();
  const stTxt = u => ({ queued: "대기", uploading: "올리는 중", paused: "잠시 멈춤", needauth: "Google 다시 연결 필요", needfile: "원본 파일 필요", error: "오류", done: "완료" }[u.state] || u.state);
  openPop(b, `<b>YouTube 업로드</b> <span class="small faint">오늘 ${ytQuota()}/100회 (태평양시 자정 초기화)</span>
    ${list.length ? list.map(u => { const p = u === upMgr.running ? (u.live ?? u.offset / u.size) : u.offset / u.size; return `<div class="uprow"><div class="row" style="justify-content:space-between"><span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px">${esc(u.title)}</span><span class="small muted">${stTxt(u)}</span></div>${u.state !== "done" ? `<div class="bar"><i style="width:${p * 100}%"></i></div><div class="small faint">${fmtSize(u.offset)} / ${fmtSize(u.size)}${u.err ? " · " + esc(u.err) : ""}</div>` : ""}<div class="row">${u.state === "needauth" ? `<button class="btn sm" data-a="auth">Google 다시 연결</button>` : ""}${["error", "paused"].includes(u.state) ? `<button class="btn sm" data-a="retry" data-id="${u.id}">다시 시도</button>` : ""}${u.state === "needfile" ? `<button class="btn sm" data-a="open" data-m="${u.meetingId}">회의 열기</button>` : ""}${u.state !== "done" ? `<button class="btn sm ghost danger" data-a="cancel" data-id="${u.id}">취소</button>` : `<a class="btn sm ghost" href="https://youtu.be/${esc(u.videoId)}" target="_blank" rel="noopener">YouTube ↗</a>`}</div></div>`; }).join("") : `<p class="small faint">업로드 기록이 없어요.</p>`}
    <p class="small faint" style="margin:8px 2px 0">폰에서는 앱이 화면에 떠 있는 동안 올라가요. 다른 앱으로 넘어가면 멈췄다가, 다시 열면 끊긴 곳부터 자동으로 이어 올려요.</p>`, p => p.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]"); if (!a) return; const u = upMgr.list.find(x => x.id === a.dataset.id);
    if (a.dataset.a === "auth") { closePop(); await gSignIn().catch(err => toast(err.message)); for (const x of upMgr.list) if (x.state === "needauth") { x.state = "queued"; await upMgr.save(x); } upMgr.kick(); }
    if (a.dataset.a === "retry" && u) { u.state = "queued"; u.err = ""; await upMgr.save(u); upMgr.kick(); closePop(); }
    if (a.dataset.a === "cancel" && u) { await upMgr.cancel(u); closePop(); }
    if (a.dataset.a === "open") { closePop(); go("#/m/" + a.dataset.m); }
  }));
}
function gPop(b) {
  if (!S.set.gClient) return openSettings("Google OAuth Client ID를 넣으면 YouTube 보관과 동기화가 켜져요.");
  if (gValid() && S.set.sync && !dValid()) return dSignIn().catch(e => toast(e.message)); // one tap = one popup
  openPop(b, `<b>Google</b><p class="small muted" style="margin:6px 0">YouTube: ${gValid() ? "연결됨 · " + esc(GA.tok.email || "") : "연결 안 됨"}<br>Drive 백업: ${dValid() ? "연결됨" : "연결 안 됨"} <span class="faint">(토큰은 1시간마다 만료돼요)</span><br>동기화: ${S.set.sync ? (SY.last ? new Date(SY.last).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) + " 마지막" : "아직 안 함") : "꺼짐"}${SY.err ? `<br><span style="color:var(--bad)">${esc(SY.err)}</span>` : ""}</p>
    ${localStorage.getItem("tm.folder") ? `<a class="mi" href="https://drive.google.com/drive/folders/${esc(localStorage.getItem("tm.folder"))}" target="_blank" rel="noopener">Drive의 TateMinutes 폴더 열기 ↗</a>` : ""}${SY.moveHint ? `<p class="small" style="margin:4px 8px;color:var(--warn)">TateMinutes 폴더가 내 드라이브에 만들어졌어요 — Drive에서 Backups 폴더로 옮겨 주세요 (한 번만).</p>` : ""}<button class="mi" data-a="conn">${gValid() ? "YouTube 다시 연결" : "Google(YouTube) 연결"}</button><button class="mi" data-a="drive">${dValid() ? "Drive 백업 다시 연결" : "Drive 백업 연결"}</button>${S.set.sync ? `<button class="mi" data-a="sync">지금 동기화</button>` : ""}${gValid() ? `<button class="mi" data-a="out">연결 해제</button>` : ""}`, p => p.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return; closePop();
    if (a === "conn") gSignIn(gValid() ? "select_account" : undefined).then(() => toast("Google 연결됨")).catch(err => toast(err.message));
    if (a === "drive") dSignIn(dValid() ? "select_account" : undefined).then(() => toast("Drive 백업 연결됨")).catch(err => toast(err.message));
    if (a === "sync") syncNow(true);
    if (a === "out") gSignOut();
  }));
}

/* ---------- sidebar tree ---------- */
function countFor(f) { return S.meetings.filter(m => (!f.co || m.companyId === f.co) && (!f.pj || m.projectId === f.pj)).length; }
function renderTree() {
  if (!S.ws) return;
  $("#cntAll").textContent = S.meetings.length || "";
  const h = location.hash;
  $("#navAll").setAttribute("aria-current", h === "" || h === "#/" ? "true" : "false");
  $("#tree").innerHTML = S.ws.companies.map(c => `
    <div class="nav-item" role="button" tabindex="0" data-go="#/c/${c.id}" aria-current="${h === "#/c/" + c.id}"><span class="sw" style="background:${c.color}"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span><span class="count">${countFor({ co: c.id }) || ""}</span><button class="gear" data-edit-co="${c.id}" aria-label="${esc(c.name)} 템플릿 편집" title="회사 템플릿">⚙</button></div>
    ${S.ws.projects.filter(p => p.companyId === c.id).map(p => `<div class="nav-item proj" role="button" tabindex="0" data-go="#/p/${p.id}" aria-current="${h === "#/p/" + p.id}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</span>${!p.inherit ? `<span class="chip" style="padding:0 6px;font-size:11px">전용 양식</span>` : ""}<span class="count">${countFor({ pj: p.id }) || ""}</span><button class="gear" data-edit-pj="${p.id}" aria-label="${esc(p.name)} 설정" title="프로젝트 설정">⚙</button></div>`).join("")}
    <button class="nav-item proj faint small" data-add-pj="${c.id}" style="min-height:30px">+ 프로젝트</button>`).join("");
}
$("#side").addEventListener("click", e => {
  const ec = e.target.closest("[data-edit-co]"), ep = e.target.closest("[data-edit-pj]"), ap = e.target.closest("[data-add-pj]");
  if (ec) { e.stopPropagation(); return editCompany(ec.dataset.editCo); }
  if (ep) { e.stopPropagation(); return editProject(ep.dataset.editPj); }
  if (ap) return editProject(null, ap.dataset.addPj);
  const g = e.target.closest("[data-go]"); if (g) { go(g.dataset.go); document.body.classList.remove("drawer"); }
});
$("#side").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("[data-go]")) e.target.click(); });
$("#btnAddCo").onclick = () => editCompany(null);
$("#btnMenu").onclick = () => document.body.classList.toggle("drawer");
$("#scrim").onclick = () => document.body.classList.remove("drawer");
$("#btnHome").onclick = () => go("#/");
$("#btnSettings").onclick = () => openSettings();

/* ---------- routing ---------- */
function go(h) { if (location.hash === h) route(); else location.hash = h; }
addEventListener("hashchange", route);
function route() {
  closePop(); S.editing = false;
  const h = location.hash || "#/";
  let mm;
  if (h === "#/new") { S.view = "new"; renderNew(); }
  else if ((mm = /^#\/m\/(.+)$/.exec(h))) { const m = S.meetings.find(x => x.id === mm[1]); if (!m) return go("#/"); S.view = "meeting"; S.cur = m; renderMeeting(); }
  else { S.view = "home"; S.cur = null; const c = /^#\/c\/(.+)$/.exec(h), p = /^#\/p\/(.+)$/.exec(h); S.filter = { co: c?.[1] || null, pj: p?.[1] || null }; renderHome(); }
  renderTree(); scrollTo(0, 0);
}

/* ---------- home ---------- */
function statusOf(m) {
  const st = m.steps;
  if (S.gen?.[m.id] || st.minutes.state === "run") return ["회의록 작성 중", "ok"];
  for (const k of ["frames", "audio", "transcribe"]) if (st[k].state === "run") return [`${STEP_LABEL[k]} ${Math.round((st[k].p || 0) * 100)}%`, "ok"];
  if (STEP_KEYS.some(k => st[k].state === "err")) return ["확인 필요", "warn"];
  if (st.minutes.state === "done") return ["회의록 완성", ""];
  if (st.minutes.state === "wait") return ["회의록 대기", "warn"];
  return ["준비 중", ""];
}
function renderHome() {
  const co = S.filter.co && coById(S.filter.co), pj = S.filter.pj && pjById(S.filter.pj), pco = pj && coById(pj.companyId);
  const q = S.q.trim().toLowerCase();
  const list = S.meetings.filter(m => (!S.filter.co || m.companyId === S.filter.co) && (!S.filter.pj || m.projectId === S.filter.pj) && (!q || (m.title + " " + (m.minutes?.md || "")).toLowerCase().includes(q)));
  const tpl = pj ? effTpl(pj) : co ? co.tpl : null;
  main.innerHTML = `
    <div class="head"><div style="flex:1 1 300px"><h1>${esc(pj ? pj.name : co ? co.name : "모든 회의록")}</h1><p class="sub">${pj ? `${esc(pco?.name || "")} · ${pj.inherit ? "회사 양식 사용" : "프로젝트 전용 양식"} · ${esc(LANGS[tpl.lang] || "")}` : co ? `회사 양식: ${esc(PRESETS[co.tpl.preset]?.name || "사용자 지정")} · ${esc(LANGS[co.tpl.lang] || "")}` : "화면 녹화를 올리면 전사, 스크린샷, 회의록까지 한 번에 만들어요."}</p></div>
      <input type="text" class="search" id="q" placeholder="회의록 검색" value="${esc(S.q)}" aria-label="회의록 검색">
      ${pj ? `<button class="btn" data-pj="${pj.id}" id="btnPjEdit">양식 편집</button>` : co ? `<button class="btn" id="btnCoEdit">회사 양식</button>` : ""}
      <button class="btn primary" id="btnNew">${ICON.up} 새 회의록</button></div>
    ${list.length ? `<div class="mlist">${list.map(m => { const c = coById(m.companyId), p = pjById(m.projectId), [s, lv] = statusOf(m), th = m.thumb || Object.values(m.shots || {})[0]?.data;
      return `<a class="mrow" href="#/m/${m.id}"><span class="thumb" style="${th ? `background-image:url('${th}')` : ""}"></span><span><div class="t">${esc(m.title)}</div><div class="m">${c ? `<span class="chip"><span class="sw" style="background:${c.color}"></span>${esc(c.name)}${p ? " · " + esc(p.name) : ""}</span>` : `<span class="chip">미분류</span>`}<span>${fmtDateK(m.date)}</span>${m.duration ? `<span>${fmtTime(m.duration)}</span>` : ""}${m.youtube?.videoId ? `<span>${ICON.yt}</span>` : ""}</div></span><span class="act"><span class="chip ${lv}">${s}</span></span></a>`; }).join("")}</div>`
      : `<div class="empty card"><h2>${q ? "검색 결과가 없어요" : "아직 회의록이 없어요"}</h2><p>${q ? "" : "회의 화면 녹화 영상을 올려 보세요. 폰에서 찍은 영상도 돼요."}</p>${q ? "" : `<button class="btn primary" onclick="go('#/new')">${ICON.up} 영상 올리기</button>`}</div>`}`;
  $("#q").oninput = e => { S.q = e.target.value; const pos = e.target.selectionStart; renderHome(); const n = $("#q"); n.focus(); n.setSelectionRange(pos, pos); };
  $("#btnNew").onclick = () => go("#/new");
  $("#btnPjEdit")?.addEventListener("click", () => editProject(pj.id));
  $("#btnCoEdit")?.addEventListener("click", () => editCompany(co.id));
}

/* ---------- new meeting ---------- */
const NW = { file: null, url: null, ts: null };
function renderNew() {
  const lastPj = pjById(S.filter.pj || localStorage.getItem("tm.lastPj")) || S.ws.projects[0];
  const coSel = lastPj?.companyId || S.ws.companies[0]?.id;
  main.innerHTML = `
    <div class="head"><div style="flex:1"><h1>새 회의록</h1><p class="sub">영상을 고르면 화면 분석 · 오디오 추출 · 전사 · YouTube 업로드가 동시에 시작돼요.</p></div></div>
    <form id="fNew" class="newgrid" autocomplete="off">
      <div class="opts">
        <label class="drop" id="drop" tabindex="0"><input type="file" id="inFile" accept="video/*,audio/*,.mkv,.mov,.webm,.m4a" hidden>
          ${ICON.up}<b>회의 녹화 영상 선택</b><span class="small muted">끌어다 놓거나 눌러서 선택 · MP4, MOV, WebM, MKV, 오디오도 가능</span></label>
        <div id="fileCard"></div>
        <button type="button" class="btn ghost small" id="btnFromScribe" style="align-self:flex-start">TateScribe에 이미 있는 전사로 만들기…</button>
        <div id="tsCard"></div>
      </div>
      <div class="opts card">
        <div class="grid2">
          <label class="f">회사<select name="co" id="selCo">${S.ws.companies.map(c => `<option value="${c.id}" ${c.id === coSel ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
          <label class="f">프로젝트<select name="pj" id="selPj"></select></label>
        </div>
        <label class="f">회의 제목<input type="text" name="title" id="inTitle" placeholder="비워 두면 AI가 내용 보고 지어요"></label>
        <div class="grid2">
          <label class="f">날짜<input type="date" name="date" value="${todayStr()}"></label>
          <label class="f">장소 / 방식<input type="text" name="location" placeholder="Teams, 본사 3층 회의실…"></label>
        </div>
        <label class="f">참석자<input type="text" name="attendees" id="inAtt" placeholder="쉼표로 구분 · 이름을 알면 AI가 화자를 맞춰요"></label>
        <label class="f">작성자<input type="text" name="author" value="${esc(localStorage.getItem("tm.author") || "")}"></label>
        <div id="tplNote" class="small muted"></div>
        <label class="check"><input type="checkbox" name="yt" id="chkYt" ${S.set.gClient ? "checked" : ""}> <span>YouTube에 보관 (${esc(S.set.gHint || "Google 계정")}) ${S.set.gClient ? "" : `<span class="faint">— 설정에서 Google Client ID 필요</span>`}</span></label>
        <div class="row small"><span class="muted">회의록 AI</span><div class="seg" id="segNewMode"><button type="button" data-v="api" aria-pressed="${S.set.mode === "api"}">API ${S.set.anthKey ? "" : "(키 없음)"}</button><button type="button" data-v="claude" aria-pressed="${S.set.mode === "claude"}">Claude 구독</button></div></div>
        <button class="btn primary" id="btnStart" disabled>시작</button>
        <p class="small faint" style="margin:0">폰에서 올릴 때는 업로드가 끝날 때까지 이 앱을 화면에 띄워 두는 게 제일 빨라요. 중간에 나가도 다시 열면 이어서 올려요.</p>
      </div>
    </form>`;
  NW.file = null; NW.ts = null;
  const fillPj = () => {
    const co = $("#selCo").value, pjs = S.ws.projects.filter(p => p.companyId === co);
    $("#selPj").innerHTML = pjs.map(p => `<option value="${p.id}" ${p.id === lastPj?.id ? "selected" : ""}>${esc(p.name)}</option>`).join("") + `<option value="__new">+ 새 프로젝트…</option>`;
    tplNote();
  };
  const tplNote = () => { const pj = pjById($("#selPj").value), t = effTpl(pj); $("#tplNote").innerHTML = `양식: <b>${esc(pj?.inherit === false ? "프로젝트 전용" : PRESETS[t.preset]?.name || "사용자 지정")}</b> · ${esc(LANGS[t.lang] || "")} · 스크린샷 ${+t.shots ? "최대 " + t.shots + "장" : "필요한 만큼"}`; $("#inAtt").placeholder = t.attendees ? "기본: " + t.attendees : "쉼표로 구분 · 이름을 알면 AI가 화자를 맞춰요"; };
  $("#selCo").onchange = fillPj;
  $("#selPj").onchange = async () => { if ($("#selPj").value === "__new") { const id = await editProject(null, $("#selCo").value); fillPj(); if (id) $("#selPj").value = id; } tplNote(); };
  fillPj();
  $("#segNewMode").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.set.mode = b.dataset.v; saveSet(); $$("#segNewMode button").forEach(x => x.setAttribute("aria-pressed", x === b)); renderMeters(); };
  const drop = $("#drop"), inp = $("#inFile");
  drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } };
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => e.dataTransfer.files[0] && pickFile(e.dataTransfer.files[0]));
  inp.onchange = () => inp.files[0] && pickFile(inp.files[0]);
  $("#btnFromScribe").onclick = pickScribe;
  $("#fNew").onsubmit = e => { e.preventDefault(); startNew(); };
}
function pickFile(f) {
  if (NW.url) URL.revokeObjectURL(NW.url);
  NW.file = f; NW.url = URL.createObjectURL(f);
  $("#fileCard").innerHTML = `<div class="filecard"><video src="${NW.url}" muted playsinline preload="metadata" controls></video><div><b style="word-break:break-all">${esc(f.name)}</b><div class="small muted">${fmtSize(f.size)} <span id="fDur"></span></div><button type="button" class="btn sm ghost" id="btnClearFile">다른 파일</button></div></div>`;
  const v = $("#fileCard video"); v.onloadedmetadata = () => { if (isFinite(v.duration)) $("#fDur").textContent = "· " + fmtTime(v.duration); };
  $("#btnClearFile").onclick = () => { NW.file = null; $("#fileCard").innerHTML = ""; updStart(); };
  if (!$("#inTitle").value) $("#inTitle").placeholder = f.name.replace(/\.[^.]+$/, "") + " (또는 비워 두면 AI가 지어요)";
  updStart();
}
function updStart() { $("#btnStart").disabled = !(NW.file || NW.ts); $("#btnStart").textContent = NW.file ? "시작" : NW.ts ? "이 전사로 회의록 만들기" : "시작"; }
async function pickScribe() {
  const docs = await listTateScribeDocs();
  if (!docs.length) return toast("이 브라우저의 TateScribe에 저장된 전사가 없어요.");
  const r = await ask({ title: "TateScribe 전사 선택", html: `<label class="f">전사<select name="d">${docs.slice(0, 200).map(d => `<option value="${esc(d.id)}">${esc(d.title)} · ${new Date(d.createdAt).toLocaleDateString("ko-KR")}${d.duration ? " · " + fmtTime(d.duration) : ""}</option>`).join("")}</select></label><p class="small muted" style="margin:0">영상도 같이 고르면 스크린샷과 YouTube 보관까지 해요. 전사는 다시 하지 않아요.</p>`, ok: "선택" });
  if (!r) return;
  NW.ts = docs.find(d => d.id === r.d);
  $("#tsCard").innerHTML = `<div class="notice info">TateScribe 전사 사용: <b>${esc(NW.ts.title)}</b> <button type="button" class="btn sm ghost" id="btnClearTs">해제</button></div>`;
  $("#btnClearTs").onclick = () => { NW.ts = null; $("#tsCard").innerHTML = ""; updStart(); };
  if (!$("#inTitle").value) $("#inTitle").value = NW.ts.title.replace(/ \(TateMinutes\)$/, "");
  updStart();
}
async function startNew() {
  const f = Object.fromEntries(new FormData($("#fNew")));
  if (f.pj === "__new") return toast("프로젝트를 골라 주세요");
  localStorage.setItem("tm.lastPj", f.pj); localStorage.setItem("tm.author", f.author || "");
  const file = NW.file;
  // ask Google first, while the tap still counts as a user gesture (popups get blocked later)
  if (file && f.yt === "on" && S.set.gClient && !gValid()) await gSignIn().catch(err => toast("Google 연결 실패: " + err.message + " — 나중에 업로드 메뉴에서 이어서 올릴 수 있어요"));
  const m = newMeeting({ title: f.title.trim() || (file ? file.name.replace(/\.[^.]+$/, "") : "회의"), titleSet: !!f.title.trim(), date: f.date || todayStr(), companyId: f.co, projectId: f.pj,
    location: f.location, attendees: f.attendees, author: f.author, fileName: file?.name || "", fileSize: file?.size || 0, auto: true });
  if (NW.ts) {
    m.transcript = { segments: stripWords(NW.ts.segments || []), speakers: NW.ts.speakers || speakersFor(NW.ts.segments || []), language: NW.ts.language || "" };
    m.duration = NW.ts.duration || 0;
    m.steps.audio = { state: "done", p: 1, msg: "TateScribe에서 가져옴" }; m.steps.transcribe = { state: "done", p: 1, msg: "TateScribe에서 가져옴" };
  }
  if (!file) { m.steps.frames = { state: "skip", p: 0, msg: "영상 없음" }; m.steps.youtube = { state: "idle", p: 0, msg: "영상 없음" }; }
  await saveMeeting(m, true);
  if (file) {
    memSources[m.id] = file;
    await putSource(m.id, file);
    if (f.yt === "on" && S.set.gClient) {
      await upMgr.add(m, file); setStep(m, "youtube", "run", 0, "대기 중");
    }
  }
  try { if ("Notification" in window && Notification.permission === "default" && isMobile()) Notification.requestPermission(); } catch {}
  go("#/m/" + m.id);
  runPipeline(m);
}

/* ---------- meeting view ---------- */
function renderMeeting() {
  const m = S.cur; if (!m) return;
  const c = coById(m.companyId), p = pjById(m.projectId);
  main.innerHTML = `
    <div class="mhead"><div class="ttl"><div class="small muted"><a href="#/${p ? "p/" + p.id : ""}" style="text-decoration:none">${c ? `<span class="chip"><span class="sw" style="background:${c.color}"></span>${esc(c.name)}${p ? " · " + esc(p.name) : ""}</span>` : "미분류"}</a> <button class="btn sm ghost" id="btnMove">이동</button> · ${fmtDateK(m.date)}${m.duration ? " · " + fmtTime(m.duration) : ""}</div>
      <h1 contenteditable="plaintext-only" spellcheck="false" id="mTitle">${esc(m.title)}</h1></div>
      <div class="row"><button class="btn" id="btnInfo">회의 정보</button><button class="btn ghost danger" id="btnDel" aria-label="회의 삭제">삭제</button></div></div>
    <div class="steps" id="steps"></div>
    <div class="mgrid">
      <section class="left" id="left"></section>
      <section id="docWrap"></section>
    </div>`;
  const t = $("#mTitle");
  t.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); t.blur(); } };
  t.onblur = () => { const v = t.textContent.trim(); if (v && v !== m.title) { m.title = v; m.titleSet = true; saveMeeting(m); } };
  $("#btnDel").onclick = () => deleteMeeting(m);
  $("#btnInfo").onclick = () => editInfo(m);
  $("#btnMove").onclick = () => moveMeeting(m);
  renderSteps(); renderSide(); renderDoc();
  if (m.youtube?.videoId && !m.youtube.processed) checkYouTube(m);
}
function renderSteps() {
  const m = S.cur, el = $("#steps"); if (!m || !el) return;
  el.innerHTML = STEP_KEYS.map(k => {
    const s = m.steps[k] || {}; if (s.state === "skip") return "";
    const cls = { run: "run", done: "done", err: "err", wait: "wait" }[s.state] || "";
    let act = "";
    if (s.state === "err" && /원본 파일/.test(s.msg)) act = `<button data-a="file">파일 선택</button>`;
    else if (s.state === "err" && k !== "youtube" && k !== "minutes") act = `<button data-a="retry">다시</button>`;
    if (k === "youtube" && upMgr.list.some(u => u.meetingId === m.id && u.state === "needauth")) act = `<button data-a="auth">Google 연결</button>`;
    if (k === "youtube" && (s.state === "idle" || s.state === "err") && (!m.youtube || m.youtube.failed) && S.set.gClient && !upMgr.active().some(u => u.meetingId === m.id)) act = `${/verify|인증/.test(s.msg) ? `<a href="https://www.youtube.com/verify" target="_blank" rel="noopener" class="small" style="font-weight:600">인증하기 ↗</a>` : ""}<button data-a="yt">${m.youtube?.failed || s.state === "err" ? "다시 올리기" : "올리기"}</button>`;
    if (k === "minutes" && ["wait", "err", "idle"].includes(s.state) && m.transcript) act = `<button data-a="gen">${S.set.mode === "claude" ? "Claude로 만들기" : "생성"}</button>`;
    return `<div class="step ${cls}" data-k="${k}"><span class="ic"></span><span>${STEP_LABEL[k]}</span>${s.msg ? `<span class="msg">${esc(s.msg)}</span>` : ""}${act}${s.state === "run" ? `<span class="pg" style="width:${(s.p || 0) * 100}%"></span>` : ""}</div>`;
  }).join("");
  el.onclick = async e => {
    const b = e.target.closest("button[data-a]"); if (!b) return; const a = b.dataset.a, k = b.closest(".step").dataset.k;
    if (a === "retry") { m.steps[k].state = "idle"; if (k === "audio") m.steps.transcribe.state = "idle"; runPipeline(m); }
    if (a === "file") reattach(m);
    if (a === "auth") { await gSignIn().catch(err => toast(err.message)); for (const u of upMgr.list) if (u.state === "needauth") { u.state = "queued"; await upMgr.save(u); } upMgr.kick(); }
    if (a === "yt") { const src = await getSource(m.id); if (!src) return reattach(m, true); if (!gValid()) await gSignIn().catch(() => {}); if (m.youtube?.failed) m.youtube = null; await upMgr.add(m, src); setStep(m, "youtube", "run", 0, "대기 중"); }
    if (a === "gen") regenDialog(m);
  };
}
function reattach(m, thenUpload) {
  const i = document.createElement("input"); i.type = "file"; i.accept = "video/*,audio/*";
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return;
    memSources[m.id] = f; await putSource(m.id, f);
    for (const u of upMgr.list) if (u.meetingId === m.id && u.state === "needfile") { if (u.size !== f.size) { u.state = "canceled"; await upMgr.save(u); await upMgr.add(m, f); } else { u.state = "queued"; await upMgr.save(u); } }
    for (const k of ["frames", "audio", "transcribe"]) if (m.steps[k].state === "err") m.steps[k].state = "idle";
    if (thenUpload) { await upMgr.add(m, f); setStep(m, "youtube", "run", 0, "대기 중"); }
    upMgr.kick(); m.auto = true; runPipeline(m); renderPlayer();
  };
  i.click();
}

/* left column: player + transcript / screenshots */
let leftTab = "tr";
function renderSide() {
  const el = $("#left"); if (!el) return;
  el.innerHTML = `<div class="player" id="player"></div><div class="ptools" id="ptools"></div>
    <div class="tabs" role="tablist"><button role="tab" data-t="tr" aria-selected="${leftTab === "tr"}">대본</button><button role="tab" data-t="fr" aria-selected="${leftTab === "fr"}">스크린샷 후보</button><button role="tab" data-t="mat" aria-selected="${leftTab === "mat"}">자료${(S.cur?.materials || []).length ? " " + S.cur.materials.length : ""}</button></div>
    <div class="pane" id="pane"></div>`;
  el.querySelector(".tabs").onclick = e => { const b = e.target.closest("[data-t]"); if (b) { leftTab = b.dataset.t; renderSide(); } };
  renderPlayer(); renderPane();
}
let PL = { kind: null, v: null, yt: null, poll: null };
async function renderPlayer() {
  const m = S.cur, box = $("#player"); if (!m || !box) return;
  clearInterval(PL.poll); PL = { kind: null, v: null, yt: null, poll: null };
  const src = await getSource(m.id);
  if (src && S.local[m.id]?.src !== src) { if (S.local[m.id]) URL.revokeObjectURL(S.local[m.id].url); S.local[m.id] = { src, url: URL.createObjectURL(src) }; }
  const pref = S.playPref?.[m.id] || (src ? "local" : "yt");
  const yt = m.youtube?.failed ? null : m.youtube?.videoId;
  if (src && (pref === "local" || !yt)) {
    box.innerHTML = `<video controls playsinline preload="metadata" src="${S.local[m.id].url}"></video>`;
    PL.kind = "local"; PL.v = box.querySelector("video"); PL.v.ontimeupdate = () => hiliteSeg(PL.v.currentTime);
  } else if (yt) {
    box.innerHTML = `<div id="ytbox"></div>`; PL.kind = "yt";
    loadYT().then(() => {
      if (!$("#ytbox")) return;
      PL.yt = new YT.Player("ytbox", { videoId: yt, playerVars: { rel: 0, playsinline: 1, modestbranding: 1 },
        events: { onError: () => { box.innerHTML = `<div class="none"><div>YouTube 안에서 재생할 수 없는 영상이에요${m.youtube.privacy === "private" ? " (비공개 영상은 다른 사이트에 넣어 재생이 안 될 수 있어요)" : ""}.<br><a href="https://youtu.be/${esc(yt)}" target="_blank" rel="noopener" style="color:#8fd">YouTube에서 열기 ↗</a></div></div>`; PL.kind = "ytlink"; } } });
      PL.poll = setInterval(() => { try { const t = PL.yt?.getCurrentTime?.(); if (t != null) hiliteSeg(t); } catch {} }, 1000);
    }).catch(() => { box.innerHTML = `<div class="none"><a href="https://youtu.be/${esc(yt)}" target="_blank" rel="noopener" style="color:#8fd">YouTube에서 열기 ↗</a></div>`; PL.kind = "ytlink"; });
  } else {
    box.innerHTML = `<div class="none"><div>${upMgr.active().some(u => u.meetingId === m.id) ? "YouTube에 올리는 중이에요. 끝나면 여기서 재생돼요." : "이 기기에 영상이 없어요."}<br><button class="btn sm" id="btnAttach" style="margin-top:10px">원본 영상 열기</button></div></div>`;
    $("#btnAttach").onclick = () => reattachLocal(m);
  }
  const tools = [];
  if (PL.kind === "local") tools.push(`<button class="btn sm" id="btnCap" title="지금 화면을 회의록에 넣기">${ICON.cam} 지금 화면 캡처</button>`);
  else tools.push(`<button class="btn sm" id="btnAttach2" title="이 기기의 원본 파일을 열면 직접 캡처할 수 있어요">${ICON.cam} 원본 열고 캡처</button>`);
  if (src && yt) tools.push(`<button class="btn sm ghost" id="btnSwap">${PL.kind === "local" ? "YouTube로 보기" : "이 기기 영상으로 보기"}</button>`);
  if (yt) tools.push(`<a class="btn sm ghost" href="https://youtu.be/${esc(yt)}" target="_blank" rel="noopener">${ICON.yt} YouTube ↗</a>${m.youtube.privacy === "private" && m.youtube.requested !== "private" ? `<span class="chip warn" title="감사 안 받은 API 프로젝트로 올린 영상은 YouTube가 비공개로 잠가요">비공개로 잠김</span>` : ""}`);
  $("#ptools").innerHTML = tools.join("");
  $("#btnCap")?.addEventListener("click", () => captureNow(m));
  $("#btnAttach2")?.addEventListener("click", () => reattachLocal(m));
  $("#btnSwap")?.addEventListener("click", () => { S.playPref = { ...(S.playPref || {}), [m.id]: PL.kind === "local" ? "yt" : "local" }; renderPlayer(); });
}
function reattachLocal(m) {
  const i = document.createElement("input"); i.type = "file"; i.accept = "video/*";
  i.onchange = async () => { const f = i.files[0]; if (!f) return; memSources[m.id] = f; if (S.set.keepLocal) await putSource(m.id, f); S.playPref = { ...(S.playPref || {}), [m.id]: "local" }; renderPlayer(); };
  i.click();
}
let ytReady;
function loadYT() {
  if (window.YT?.Player) return Promise.resolve();
  if (!ytReady) ytReady = new Promise((res, rej) => { window.onYouTubeIframeAPIReady = res; const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = rej; document.head.append(s); setTimeout(rej, 15000); });
  return ytReady;
}
function seek(t) {
  if (PL.kind === "local" && PL.v) { PL.v.currentTime = t; PL.v.play().catch(() => {}); }
  else if (PL.kind === "yt" && PL.yt?.seekTo) { PL.yt.seekTo(t, true); PL.yt.playVideo?.(); }
  else if (S.cur?.youtube?.videoId) { window.open(`https://youtu.be/${S.cur.youtube.videoId}?t=${Math.floor(t)}`, "_blank", "noopener"); return; }
  else return toast("재생할 영상이 없어요");
  if (innerWidth < 1100) $("#player")?.scrollIntoView({ behavior: "smooth", block: "center" });
}
let lastHi = null;
function hiliteSeg(t) {
  if (leftTab !== "tr") return;
  const rows = $$("#pane .seg-row"); let hit = null;
  for (const r of rows) { if (+r.dataset.s <= t + 0.2) hit = r; else break; }
  if (hit === lastHi) return; lastHi?.classList.remove("now"); hit?.classList.add("now"); lastHi = hit;
}
async function renderPane() {
  const m = S.cur, el = $("#pane"); if (!m || !el) return;
  if (leftTab === "tr") {
    const segs = m.transcript?.segments || [];
    el.innerHTML = segs.length ? segs.map(s => { const sp = m.transcript.speakers[s.speaker] || { name: s.speaker, c: 0 }; return `<div class="seg-row" data-s="${s.start}"><button class="tm mono" data-t="${s.start}">${fmtTime(s.start)}</button><div><button class="sp" data-sp="${esc(s.speaker)}" style="color:var(--s${sp.c % 8})" title="화자 이름 바꾸기">${esc(sp.name)}</button><div>${esc(s.text)}</div></div></div>`; }).join("")
      : `<div class="empty small">${m.steps.transcribe.state === "run" ? "전사 중이에요…" : "아직 대본이 없어요."}</div>`;
  } else if (leftTab === "mat") {
    const used = new Set([...(m.minutes?.md || "").matchAll(/\{\{SHOT:([FTM][\d.]+)\}\}/g)].map(x => x[1]));
    const list = m.materials || [];
    el.innerHTML = `<div style="padding:12px 12px 0"><button class="btn sm primary" data-addmat>자료 올리기 (이미지 · PDF · 메모)</button><p class="small muted" style="margin:6px 0 0">회의 후 받은 슬라이드나 도식을 올리면, 다시 만들 때 화면 캡처보다 선명한 자료로 넣어요.</p></div>` +
      (list.length ? `<div class="cands">${list.map(x => x.data ? `<div class="cand ${used.has(x.id) ? "used" : ""}"><img src="${x.data}" alt="${x.id}" loading="lazy" data-zoom><div class="bar"><span class="small" title="${esc(x.name)}">${x.id}${x.page ? " · p." + x.page : ""}</span><span>${used.has(x.id) ? `<span class="small" style="color:var(--accent)">사용 중</span>` : `<button data-insm="${x.id}">넣기</button>`} <button data-delm="${x.id}" style="background:none;color:var(--bad)" aria-label="삭제">✕</button></span></div></div>` : `<div class="cand" style="padding:10px"><b class="small">${esc(x.name)}</b><div class="small faint">텍스트 메모 · ${Math.round(x.text.length / 100) / 10}k자</div><div class="bar"><span></span><button data-delm="${x.id}" style="background:none;color:var(--bad)">✕</button></div></div>`).join("")}</div>` : `<div class="empty small">아직 올린 자료가 없어요.</div>`);
  } else {
    const rec = await dbGet("frames", m.id).catch(() => null);
    const used = new Set([...(m.minutes?.md || "").matchAll(/\{\{SHOT:([FTM][\d.]+)\}\}/g)].map(x => x[1]));
    const list = rec?.list || Object.entries(m.shots || {}).map(([id, s]) => ({ id, t: s.t, data: s.data }));
    el.innerHTML = list.length ? `<div class="cands">${list.map(f => `<div class="cand ${used.has(f.id) ? "used" : ""}"><img src="${f.data}" alt="${f.id}" loading="lazy" data-zoom><div class="bar"><button class="tm mono" data-t="${f.t}" style="background:none;color:var(--accent);padding:0">${f.id} · ${fmtTime(f.t)}</button>${used.has(f.id) ? `<span class="small" style="color:var(--accent)">사용 중</span>` : `<button data-ins="${f.id}">넣기</button>`}</div></div>`).join("")}</div>`
      : `<div class="empty small">${m.steps.frames.state === "run" ? "화면을 분석하는 중이에요…" : "스크린샷 후보가 없어요. 이 기기에서 분석한 회의만 후보가 보여요."}</div>`;
  }
  el.onclick = async e => {
    const tb = e.target.closest("[data-t]"); if (tb) return seek(+tb.dataset.t);
    const z = e.target.closest("[data-zoom]"); if (z) return lightbox(z.src);
    const sp = e.target.closest("[data-sp]"); if (sp) return renameSpeaker(m, sp.dataset.sp);
    if (e.target.closest("[data-addmat]")) return pickMaterials(m);
    const im = e.target.closest("[data-insm]"); if (im) { const x = m.materials.find(y => y.id === im.dataset.insm); return insertShot(m, x.id, { t: null, caption: x.name + (x.page ? " p." + x.page : ""), data: x.data, src: x.id }); }
    const dm = e.target.closest("[data-delm]"); if (dm) { m.materials = m.materials.filter(y => y.id !== dm.dataset.delm); saveMeeting(m); return renderSide(); }
    const ins = e.target.closest("[data-ins]"); if (ins) {
      const rec = await dbGet("frames", m.id); const f = rec.list.find(x => x.id === ins.dataset.ins);
      insertShot(m, f.id, { t: f.t, caption: "", data: await shrink(f.data, 1600, 0.84), src: f.id });
    }
  };
}
async function renameSpeaker(m, id) {
  const sp = m.transcript.speakers[id];
  const r = await ask({ title: "화자 이름", html: `<label class="f">${esc(sp.name)} → <input type="text" name="n" value="${esc(sp.name)}"></label><p class="small muted" style="margin:0">이 화자의 모든 발언에 적용돼요. 회의록을 다시 생성하면 새 이름으로 써요.</p>`, ok: "바꾸기" });
  if (!r || !r.n.trim()) return;
  const old = sp.name; sp.name = r.n.trim();
  if (m.minutes?.md && old !== sp.name) m.minutes.md = m.minutes.md.split(old).join(sp.name);
  saveMeeting(m); renderPane(); renderDoc();
}
/* put a screenshot where it belongs: at the cursor while editing, otherwise after the last line whose [mm:ss] is before it */
function insertShot(m, id, shot) {
  if (!m.minutes) return toast("회의록이 생기면 넣을 수 있어요");
  if (m.shots[id] && m.minutes.md.includes(`{{SHOT:${id}}}`)) return toast("이미 들어가 있어요");
  m.shots[id] = shot;
  const tok = `\n{{SHOT:${id}}}\n`;
  const ta = $("#mdEdit");
  if (S.editing && ta) { const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + tok + ta.value.slice(p); m.minutes.md = ta.value; }
  else {
    const lines = m.minutes.md.split("\n"); let at = -1;
    if (shot.t != null) lines.forEach((l, i) => { for (const x of l.matchAll(/\[(\d{1,2}(?::\d{2}){1,2})\]/g)) if (parseTime(x[1]) <= shot.t) at = i; });
    if (at < 0) lines.push(tok.trim()); else lines.splice(at + 1, 0, tok.trim());
    m.minutes.md = lines.join("\n");
  }
  saveMeeting(m); renderPane(); if (!S.editing) renderDoc();
  toast("회의록에 넣었어요 — 편집에서 위치와 설명을 바꿀 수 있어요");
}
async function captureNow(m) {
  const v = PL.v; if (!v) return;
  if (!m.minutes) return toast("회의록이 생기면 캡처를 넣을 수 있어요");
  v.pause();
  const c = document.createElement("canvas"), w = Math.min(1920, v.videoWidth); c.width = w; c.height = Math.round(w * v.videoHeight / v.videoWidth);
  c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
  const data = c.toDataURL("image/jpeg", 0.82), t = v.currentTime;
  const r = await ask({ title: "화면 캡처 넣기", html: `<img src="${data}" alt="" style="width:100%;border-radius:8px;border:1px solid var(--line)"><label class="f">설명 (선택)<input type="text" name="cap" placeholder="예: 3분기 매출 슬라이드"></label><p class="small muted" style="margin:0">${fmtTime(t)} 지점 · 그 시간대 내용 바로 뒤에 들어가요</p>`, ok: "넣기" });
  if (!r) return;
  insertShot(m, "T" + Math.round(t), { t, caption: r.cap || "", data, src: "T" + Math.round(t) });
}

/* ---------- the minutes document: a cover + one "slide" per ## section ---------- */
const TS_RE = /\s?\[(\d{1,2}(?::\d{2}){1,2})\](?!\()/g;
const stripTs = s => String(s).replace(TS_RE, "");
function inl(s) {
  let h = esc(S.set.showTs ? s : stripTs(s))
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, "$1<i>$2</i>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  if (S.set.showTs) h = h.replace(/\[(\d{1,2}(?::\d{2}){1,2})\]/g, (_, t) => `<button class="ts" data-t="${parseTime(t)}" title="영상에서 보기">${t}</button>`);
  return h;
}
function mdToHtml(md, m, opt = {}) {
  const lines = String(md || "").replace(/\r/g, "").split("\n"), out = [];
  let i = 0, para = [], slideOpen = false, n = 0;
  const flushP = () => { if (para.length) { out.push(`<p>${para.map(inl).join("<br>")}</p>`); para = []; } };
  while (i < lines.length) {
    const l = lines[i], tr = l.trim();
    let mm;
    if (!tr) { flushP(); i++; continue; }
    if ((mm = /^\{\{SHOT:([FTM][\d.]+)\}\}$/.exec(tr))) {
      flushP(); const s = m.shots?.[mm[1]];
      out.push(s ? `<figure data-id="${mm[1]}"><img src="${s.data}" alt="${esc(s.caption)}" data-zoom><figcaption>${S.set.showTs && s.t != null ? `<button class="ts" data-t="${s.t}">${fmtTime(s.t)}</button>` : ""}<span>${esc(s.caption)}</span>${opt.ui ? `<button class="figbtn" data-crop="${mm[1]}" title="필요한 부분만 자르기">자르기</button><button class="figbtn" data-uncrop="${mm[1]}" title="원래 크기로">원본</button>` : ""}</figcaption></figure>` : `<div class="missing">이미지 ${esc(mm[1])}을 찾을 수 없어요</div>`);
      i++; continue;
    }
    if ((mm = /^(#{1,4})\s+(.*)$/.exec(tr))) {
      flushP();
      if (mm[1].length <= 2) { if (slideOpen) out.push("</section>"); n++; slideOpen = true; out.push(`<section class="slide"><div class="sn">${pad2(n)}</div><h2>${inl(mm[2])}</h2>`); }
      else out.push(`<h3>${inl(mm[2])}</h3>`);
      i++; continue;
    }
    if (/^>\s?/.test(tr)) { flushP(); const q = []; while (i < lines.length && /^>\s?/.test(lines[i].trim())) q.push(lines[i++].trim().replace(/^>\s?/, "")); out.push(`<p class="key">${q.map(inl).join("<br>")}</p>`); continue; }
    if (/^\|/.test(tr)) {
      flushP(); const rows = [];
      while (i < lines.length && /^\|/.test(lines[i].trim())) { rows.push(lines[i].trim()); i++; }
      const cells = r => r.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      const hasHead = rows[1] && /^\|?\s*:?-{2,}/.test(rows[1]);
      const head = hasHead ? cells(rows[0]) : null, body = rows.slice(hasHead ? 2 : 0).map(cells);
      out.push(`<div class="tbl"><table>${head ? `<thead><tr>${head.map(c => `<th>${inl(c)}</th>`).join("")}</tr></thead>` : ""}<tbody>${body.map(r => `<tr>${r.map(c => `<td>${inl(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      flushP();
      const stack = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
        const x = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]), ind = Math.floor(x[1].replace(/\t/g, "  ").length / 2), tag = /\d/.test(x[2]) ? "ol" : "ul";
        while (stack.length > ind + 1) out.push(`</li></${stack.pop()}>`);
        if (stack.length < ind + 1) { out.push(`<${tag}>`); stack.push(tag); } else out.push("</li>");
        out.push(`<li>${inl(x[3])}`); i++;
      }
      while (stack.length) out.push(`</li></${stack.pop()}>`);
      continue;
    }
    para.push(tr); i++;
  }
  flushP(); if (slideOpen) out.push("</section>");
  return out.join("").replace(/<(ul|ol)><\/li>/g, "<$1>");
}
function headerRows(m) {
  const tpl = effTpl(pjById(m.projectId)), h = m.minutes?.header || {};
  const keys = tpl.header.split("\n").map(s => s.trim()).filter(Boolean);
  const fallback = k => /일시|date|날짜/i.test(k) ? fmtDateK(m.date) : /참석|attend|present/i.test(k) ? (m.attendees || tpl.attendees) : /작성|prepared|recorder/i.test(k) ? m.author : /장소|location|platform/i.test(k) ? m.location : "";
  const all = [...new Set([...keys, ...Object.keys(h)])];
  return all.map(k => [k, h[k] || fallback(k) || ""]).filter(([, v]) => v);
}
function coverHtml(m) {
  const c = coById(m.companyId), p = pjById(m.projectId);
  return `<header class="cover"><div class="co">${c ? `<span class="chip"><span class="sw" style="background:${c.color}"></span>${esc(c.name)}</span>` : ""}${p ? `<span>${esc(p.name)}</span>` : ""}</div>
    <h1>${esc(m.minutes.title || m.title)}</h1>${m.minutes.summary ? `<p class="sum">${esc(m.minutes.summary)}</p>` : ""}
    <table class="meta">${headerRows(m).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
    ${m.youtube?.videoId ? `<a class="ytlink" href="https://youtu.be/${esc(m.youtube.videoId)}" target="_blank" rel="noopener">${ICON.yt} 회의 녹화 보기</a>` : ""}</header>`;
}
function renderDoc() {
  const m = S.cur, el = $("#docWrap"); if (!m || !el) return;
  if (S.gen?.[m.id]) {
    el.innerHTML = `<div class="paper"><div class="gen"><div class="spinner"></div><b>Claude가 회의록을 ${m.steps.minutes.msg?.includes("고치") ? "고치는" : "쓰는"} 중이에요</b><span class="small" id="genT">0초</span><span class="small faint">대본, 화면 캡처, 올린 자료를 같이 보고 있어요</span></div></div>`;
    const t0 = S.gen[m.id]; const tick = setInterval(() => { const e = $("#genT"); if (!e || !S.gen?.[m.id]) return clearInterval(tick); e.textContent = Math.round((Date.now() - t0) / 1000) + "초"; }, 1000);
    return;
  }
  if (!m.minutes) {
    const ready = !!m.transcript;
    el.innerHTML = `<div class="paper"><div class="gen">
      <b style="color:var(--paper-ink);font-size:17px">${ready ? "회의록을 만들 준비가 됐어요" : "대본이 준비되면 회의록을 만들어요"}</b>
      <span class="small">${ready ? `${esc(effTpl(pjById(m.projectId)).company || "")} 양식 · ${esc(LANGS[effTpl(pjById(m.projectId)).lang] || "")} · 스크린샷은 필요한 만큼` : "전사가 끝나면 자동으로 이어져요."}</span>
      ${ready ? `<div class="row" style="justify-content:center"><button class="btn primary" id="bGen">회의록 만들기…</button><button class="btn" id="bMat">자료 먼저 올리기</button></div><button class="btn ghost small" id="bPaste">Claude 결과 붙여넣기</button>` : ""}</div></div>`;
    $("#bGen")?.addEventListener("click", () => regenDialog(m));
    $("#bMat")?.addEventListener("click", () => pickMaterials(m));
    $("#bPaste")?.addEventListener("click", () => pasteResult(m));
    return;
  }
  const tools = `<div class="doc-tools">
    <button class="btn sm ${S.editing ? "primary" : ""}" id="bEdit">${S.editing ? "편집 완료" : "편집"}</button>
    <button class="btn sm" id="bRegen" title="같은 대본·자료로 다시 만들거나 고치기">다시 만들기…</button>
    <button class="btn sm" id="bMat">자료 추가</button>
    <span class="spacer"></span>
    <button class="btn sm ghost" id="bTs" aria-pressed="${S.set.showTs}" title="[12:34] 시간 표시">${S.set.showTs ? "타임태그 숨기기" : "타임태그 보이기"}</button>
    ${(m.versions || []).length ? `<button class="btn sm ghost" id="bVer">이전 버전 (${m.versions.length})</button>` : ""}
    <button class="btn sm" id="bCopy" title="Outlook·Gmail·Teams에 그대로 붙여넣기">이메일용 복사</button>
    <button class="btn sm" id="bPrint">PDF</button><button class="btn sm" id="bDocx">Word</button><button class="btn sm ghost" id="bMd">MD</button></div>`;
  if (S.editing) {
    const tpl = effTpl(pjById(m.projectId)), keys = [...new Set([...tpl.header.split("\n").map(s => s.trim()).filter(Boolean), ...Object.keys(m.minutes.header || {})])];
    el.innerHTML = tools + `<div class="paper"><label class="f">문서 제목<input type="text" id="edTitle" value="${esc(m.minutes.title || m.title)}"></label>
      <label class="f" style="margin-top:10px">한 줄 요약<input type="text" id="edSum" value="${esc(m.minutes.summary || "")}"></label>
      <div class="grid2" style="margin:12px 0">${keys.map(k => `<label class="f">${esc(k)}<input type="text" data-hk="${esc(k)}" value="${esc(m.minutes.header?.[k] || "")}"></label>`).join("")}</div>
      <textarea class="editor" id="mdEdit" spellcheck="false">${esc(m.minutes.md)}</textarea>
      <p class="small muted">## 슬라이드 제목 · > 핵심 메시지 · ### 소주제 · - 목록 · | 표 | · **굵게** · [12:34] 영상 시간 · {{SHOT:F03}} 이미지. 왼쪽 '스크린샷 후보'나 '자료'에서 넣기를 누르면 커서 위치에 들어가요.</p></div>`;
    const ta = $("#mdEdit"); ta.style.height = Math.max(innerHeight * 0.62, ta.scrollHeight + 20) + "px";
    ta.oninput = () => { m.minutes.md = ta.value; saveMeeting(m); };
    $("#edTitle").oninput = e => { m.minutes.title = e.target.value; saveMeeting(m); };
    $("#edSum").oninput = e => { m.minutes.summary = e.target.value; saveMeeting(m); };
    $$("[data-hk]").forEach(i => i.oninput = () => { m.minutes.header = { ...(m.minutes.header || {}), [i.dataset.hk]: i.value }; saveMeeting(m); });
  } else el.innerHTML = tools + `<article class="paper deck">${coverHtml(m)}<div class="md" id="mdView">${mdToHtml(m.minutes.md, m, { ui: true })}</div><p class="small faint foot">TateMinutes · ${m.minutes.model === "claude.ai" ? "Claude 구독" : modelName(m.minutes.model)} · ${new Date(m.minutes.at).toLocaleString("ko-KR")}</p></article>`;
  $("#bEdit").onclick = () => { S.editing = !S.editing; if (!S.editing) { pruneShots(m); saveMeeting(m); renderPane(); } renderDoc(); };
  $("#bRegen").onclick = () => regenDialog(m);
  $("#bMat").onclick = () => pickMaterials(m);
  $("#bTs").onclick = () => { S.set.showTs = !S.set.showTs; saveSet(); renderDoc(); };
  $("#bVer")?.addEventListener("click", e => versionsPop(e.currentTarget, m));
  $("#bCopy").onclick = () => copyRich(m);
  $("#bDocx").onclick = () => exportDocx(m).catch(e => toast("Word 만들기 실패: " + e.message));
  $("#bMd").onclick = () => exportMd(m);
  $("#bPrint").onclick = () => { S.editing = false; renderDoc(); const t = document.title; document.title = fileBase(m); setTimeout(() => { print(); document.title = t; }, 150); };
  el.onclick = e => {
    const t = e.target.closest(".ts"); if (t) return seek(+t.dataset.t);
    const c = e.target.closest("[data-crop]"); if (c) return cropDialog(m, c.dataset.crop);
    const u = e.target.closest("[data-uncrop]"); if (u) return uncrop(m, u.dataset.uncrop);
    const z = e.target.closest("[data-zoom]"); if (z) lightbox(z.src);
  };
}
function versionsPop(btn, m) {
  openPop(btn, `<b>이전 버전</b><p class="small faint" style="margin:4px 0 8px">새로 만들거나 고칠 때마다 직전 버전이 최대 5개까지 보관돼요.</p>${m.versions.map((v, i) => `<button class="mi" data-v="${i}"><span>${new Date(v.minutes.at).toLocaleString("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span><span class="small faint">${v.minutes.model === "claude.ai" ? "Claude 구독" : modelName(v.minutes.model)}${v.minutes.instruction ? " · " + esc(v.minutes.instruction.slice(0, 30)) : ""}</span></button>`).join("")}`, p => p.onclick = e => {
    const b = e.target.closest("[data-v]"); if (!b) return; closePop();
    const v = m.versions[+b.dataset.v]; m.versions.splice(+b.dataset.v, 1);
    keepVersion(m); m.minutes = v.minutes; pruneShots(m); saveMeeting(m); renderDoc(); renderPane(); toast("그 버전으로 되돌렸어요 (지금 버전은 이전 버전에 보관됨)");
  });
}

/* ---------- make again / revise, with a cost estimate first ---------- */
async function regenDialog(m) {
  if (!m.transcript) return toast("대본이 먼저 있어야 해요");
  const frames = (await dbGet("frames", m.id).catch(() => null))?.list?.length || 0, mats = (m.materials || []).length;
  const has = !!m.minutes;
  const html = `
    ${has ? `<div class="seg" id="rgMode"><button type="button" data-v="revise" aria-pressed="true">지금 회의록 고치기</button><button type="button" data-v="new" aria-pressed="false">처음부터 새로 쓰기</button></div>
    <p class="small muted" style="margin:0" id="rgHelp"></p>` : ""}
    <label class="f">원하는 점 (선택)<textarea name="ins" rows="3" placeholder="예: 결정 사항을 더 강조해 줘 / 2번 안건을 더 자세히 / 영어로 / 올린 PDF 도식 위주로 다시 정리"></textarea></label>
    <div class="grid2">
      <label class="f">AI<select name="via"><option value="api" ${S.set.mode === "api" ? "selected" : ""}>Anthropic API</option><option value="claude" ${S.set.mode === "claude" ? "selected" : ""}>Claude 구독 (claude.ai)</option></select></label>
      <label class="f">모델 (API)<select name="model">${["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"].map(x => `<option value="${x}" ${x === S.set.model ? "selected" : ""}>${modelName(x)}</option>`).join("")}</select></label>
    </div>
    <label class="check"><input type="checkbox" name="fr" ${frames ? "checked" : "disabled"}> 화면 캡처 후보 ${frames}장 보내기 ${frames ? "" : "<span class='faint'>(이 기기에 없음)</span>"}</label>
    <label class="check"><input type="checkbox" name="mt" ${mats ? "checked" : "disabled"}> 올린 자료 ${mats}개 보내기</label>
    <div class="estimate" id="rgEst">계산 중…</div>`;
  const d = $("#dlgAsk"); $("#askTitle").textContent = has ? "회의록 다시 만들기" : "회의록 만들기"; $("#askBody").innerHTML = html; $("#askOk").textContent = "만들기";
  d.style.width = "min(620px,calc(100vw - 24px))"; d.returnValue = ""; d.showModal();
  let mode = has ? "revise" : "new";
  const form = $("#formAsk");
  const upd = async () => {
    $$("#rgMode button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === mode));
    if ($("#rgHelp")) $("#rgHelp").textContent = mode === "revise" ? "지금 회의록을 바탕으로 원하는 부분만 고쳐요. 대본·자료는 다시 쓰지만 전사는 다시 하지 않아요." : "같은 대본·캡처·자료로 처음부터 다시 써요. 지금 버전은 '이전 버전'에 남아요.";
    const via = form.elements.via.value, model = form.elements.model.value;
    form.elements.model.disabled = via !== "api";
    const est = await estimateCost(m, { mode, model, frames: form.elements.fr.checked, materials: form.elements.mt.checked });
    const left = anthLeft();
    $("#rgEst").innerHTML = via === "api"
      ? `예상 비용 <b>≈ ${fmtUSD(est.cost)}</b> <span class="faint">(${modelName(model)} · 입력 ~${Math.round(est.inTok / 1000)}k · 출력 ~${Math.round(est.outTok / 1000)}k 토큰 · 이미지 ${est.images}장)</span>${left != null ? `<br><span class="small">남은 잔액 ${fmtUSD(left)} → 약 ${fmtUSD(left - est.cost)}</span>` : ""}`
      : `Claude 구독으로 처리 — API 크레딧 차감 없음 <span class="faint">(이미지 ${est.images}장)</span>`;
    $("#askOk").textContent = via === "api" ? `만들기 (≈ ${fmtUSD(est.cost)})` : "패키지 만들기";
  };
  $("#rgMode")?.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { mode = b.dataset.v; upd(); } });
  form.onchange = upd; upd();
  d.addEventListener("close", () => {
    form.onchange = null; d.style.width = "";
    if (d.returnValue !== "ok") return;
    const opts = { mode, instruction: form.elements.ins.value.trim(), model: form.elements.model.value, frames: form.elements.fr.checked, materials: form.elements.mt.checked };
    if (form.elements.via.value === "claude") claudeFlow(m, opts); else generateMinutes(m, opts);
  }, { once: true });
}

/* ---------- post-meeting materials: images, PDF pages, text notes ---------- */
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.394/build/";
function pickMaterials(m) {
  const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.accept = "image/*,application/pdf,.pdf,.txt,.md,.csv";
  i.onchange = () => i.files.length && addMaterials(m, [...i.files]);
  i.click();
}
async function addMaterials(m, files) {
  m.materials = m.materials || [];
  const next = () => "M" + pad2((m.materials.reduce((a, x) => Math.max(a, +x.id.slice(1) || 0), 0)) + 1);
  let added = 0;
  for (const f of files) {
    try {
      if (/^image\//.test(f.type)) {
        const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
        const data = await shrink(url, 1600, 0.85), img = new Image(); img.src = data; await img.decode();
        m.materials.push({ id: next(), name: f.name, data, w: img.naturalWidth, h: img.naturalHeight }); added++;
      } else if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
        toast(`${f.name} 페이지를 읽는 중…`);
        const lib = await import(PDFJS + "pdf.min.mjs"); lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
        const pdf = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
        const pages = Math.min(pdf.numPages, 40);
        for (let p = 1; p <= pages; p++) {
          const page = await pdf.getPage(p), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(3, 1600 / vp0.width) });
          const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
          await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
          const tc = await page.getTextContent().catch(() => null);
          m.materials.push({ id: next(), name: f.name, page: p, data: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height, text: tc ? tc.items.map(x => x.str).join(" ").slice(0, 4000) : "" }); added++;
        }
        if (pdf.numPages > 40) toast("PDF는 앞 40쪽까지만 넣었어요");
      } else if (/^text\//.test(f.type) || /\.(txt|md|csv)$/i.test(f.name)) {
        m.materials.push({ id: next(), name: f.name, text: (await f.text()).slice(0, 60000) }); added++;
      } else toast(`${f.name}: 이미지, PDF, 텍스트만 올릴 수 있어요 (PPT는 PDF로 저장해서 올려 주세요)`);
    } catch (e) { toast(`${f.name} 읽기 실패: ${e.message}`); }
  }
  if (!added) return;
  saveMeeting(m, true); leftTab = "mat"; renderSide();
  toast(`자료 ${added}개를 올렸어요`, m.minutes ? { label: "이 자료로 회의록 업데이트", fn: () => regenDialog(m) } : null, 9000);
}

/* ---------- crop an image to the part that matters ---------- */
async function cropDialog(m, id) {
  const s = m.shots[id]; if (!s) return;
  const orig = (await originalFor(m, s.src || id, s.t)) || s.data;
  const box = s.crop && s.data !== orig ? { ...s.crop } : { x: 0, y: 0, w: 1, h: 1 };
  const d = $("#dlgAsk"); $("#askTitle").textContent = "필요한 부분만 자르기"; $("#askOk").textContent = "적용";
  $("#askBody").innerHTML = `<div class="cropwrap" id="cw"><img src="${orig}" alt="" draggable="false"><div class="cropbox" id="cb"></div></div><p class="small muted" style="margin:0">드래그해서 남길 부분을 고르세요.</p><label class="f">설명<input type="text" name="cap" value="${esc(s.caption)}"></label>`;
  d.style.width = "min(900px,calc(100vw - 24px))"; d.returnValue = ""; d.showModal();
  const cw = $("#cw"), cb = $("#cb");
  const draw = () => Object.assign(cb.style, { left: box.x * 100 + "%", top: box.y * 100 + "%", width: box.w * 100 + "%", height: box.h * 100 + "%" });
  draw();
  let st = null;
  cw.onpointerdown = e => { const r = cw.getBoundingClientRect(); st = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; cw.setPointerCapture(e.pointerId); };
  cw.onpointermove = e => { if (!st) return; const r = cw.getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    Object.assign(box, { x: Math.min(st.x, x), y: Math.min(st.y, y), w: Math.abs(x - st.x), h: Math.abs(y - st.y) }); draw(); };
  cw.onpointerup = () => { st = null; if (box.w < 0.03 || box.h < 0.03) Object.assign(box, { x: 0, y: 0, w: 1, h: 1 }), draw(); };
  d.addEventListener("close", async () => {
    d.style.width = "";
    if (d.returnValue !== "ok") return;
    s.caption = $("#formAsk").elements.cap.value; s.crop = box; s.data = await cropImage(orig, box);
    saveMeeting(m); renderDoc();
  }, { once: true });
}
async function uncrop(m, id) {
  const s = m.shots[id]; if (!s) return;
  const orig = await originalFor(m, s.src || id, s.t);
  if (!orig) return toast("원본 이미지가 이 기기에 없어요");
  s.data = await shrink(orig, 1600, 0.84); s.crop = null; saveMeeting(m); renderDoc();
}

/* ---------- Claude subscription flow ---------- */
async function claudeFlow(m, opts = {}) {
  if (!m.transcript) return toast("대본이 먼저 있어야 해요");
  toast("회의 패키지 만드는 중…");
  const pkg = await buildPackage(m, opts);
  const name = `${safeName(m.title)}.tateminutes.json`;
  download(name, JSON.stringify(pkg), "application/json");
  if (!m.minutes) setStep(m, "minutes", "wait", 0, "Claude 결과 붙여넣기 대기");
  const comp = S.set.companion;
  const r = await ask({ title: "Claude 구독으로 회의록 만들기", wide: true, ok: "결과 붙여넣기", html: `
    <ol style="margin:0;padding-left:1.2em;display:flex;flex-direction:column;gap:6px">
      <li><b>${esc(name)}</b> 파일이 저장됐어요 (대본 + 이미지 ${pkg.frames.length}장 + 양식${opts.instruction ? " + 요청사항" : ""}).</li>
      <li>${comp ? `<a href="${esc(comp)}" target="_blank" rel="noopener"><b>TateMinutes for Claude</b> 페이지 열기 ↗</a>` : "<b>TateMinutes for Claude</b> 페이지(claude.ai)를 열어요"} → 파일을 넣고 <b>회의록 만들기</b>.</li>
      <li>거기서 <b>결과 복사</b>를 누르고, 아래에 붙여넣으세요.</li></ol>
    <label class="f">Claude 결과 (JSON)<textarea name="j" rows="6" placeholder='{"title": "...", "minutes_markdown": "..."}'></textarea></label>
    <p class="small faint" style="margin:0">Tate 님의 Claude 계정 사용량으로 처리돼요. API 크레딧은 차감되지 않아요.</p>` });
  if (r && r.j.trim()) await applyPasted(m, r.j, opts);
}
async function pasteResult(m) {
  const r = await ask({ title: "Claude 결과 붙여넣기", html: `<label class="f">TateMinutes for Claude 에서 복사한 결과<textarea name="j" rows="10"></textarea></label>`, ok: "적용" });
  if (r && r.j.trim()) await applyPasted(m, r.j);
}
async function applyPasted(m, txt, opts = {}) {
  try {
    const s = txt.replace(/^[\s\S]*?```(?:json)?\s*/i, "").replace(/```[\s\S]*$/, "").trim() || txt;
    const obj = JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));
    const r = obj.result || obj;
    if (obj.meetingId && obj.meetingId !== m.id) return toast("다른 회의의 결과예요 — 맞는 회의에서 붙여넣으세요");
    const imgs = await aiImages(m, 960, opts);
    await applyResult(m, r, imgs, { model: "claude.ai", cost: 0, mode: opts.mode || "new", instruction: opts.instruction || "" });
    toast("회의록을 적용했어요"); renderMeeting();
  } catch (e) { toast("결과를 읽지 못했어요: " + e.message); }
}
async function copyPrompt(m) {
  const p = buildPrompt(m, []);
  const txt = `${p.system}\n\n${p.text}\n\nReturn ONLY one JSON object with keys title, summary, header, minutes_markdown, screenshots (use []), speakers.`;
  try { await navigator.clipboard.writeText(txt); toast("프롬프트를 복사했어요"); } catch { toast("복사 실패"); }
}

/* ---------- export ---------- */
const safeName = s => (s || "minutes").replace(/[\\/:*?"<>|#&']+/g, "_").replace(/\s+/g, " ").trim().slice(0, 90) || "minutes";
function fileBase(m) { const t = effTpl(pjById(m.projectId)); return safeName((t.filename || "{date}_{title}").replace("{date}", m.date.replace(/-/g, "")).replace("{project}", t.project || "").replace("{company}", t.company || "").replace("{title}", m.minutes?.title || m.title)).replace(/_+/g, "_"); }
const ytLink = (m, t) => m.youtube?.videoId ? `https://youtu.be/${m.youtube.videoId}?t=${Math.floor(t)}` : "";
function emailHtml(m) {
  let body = mdToHtml(m.minutes.md, m).replace(/<section class="slide"><div class="sn">(\d+)<\/div>/g, "<div>").replace(/<\/section>/g, "</div>")
    .replace(/<p class="key">/g, '<p style="font-size:15px;font-weight:600;border-left:4px solid #0E6B58;background:#E8F4F0;padding:8px 12px;margin:6px 0 10px">')
    .replace(/<div class="tbl">/g, "<div>");
  body = body.replace(/<button class="ts" data-t="([\d.]+)"[^>]*>([^<]+)<\/button>/g, (_, t, lab) => { const u = ytLink(m, +t); return u ? `<a href="${u}" style="color:#0E6B58">${lab}</a>` : `<span style="color:#666">[${lab}]</span>`; })
    .replace(/<figure>/g, '<div style="margin:12px 0">').replace(/<\/figure>/g, "</div>").replace(/<img /g, '<img width="640" style="max-width:100%;border:1px solid #ddd;border-radius:6px" ')
    .replace(/<figcaption>/g, '<div style="font-size:12px;color:#555;margin-top:4px">').replace(/<\/figcaption>/g, "</div>")
    .replace(/<table>/g, '<table cellpadding="6" style="border-collapse:collapse;font-size:13px">').replace(/<(th|td)>/g, '<$1 style="border:1px solid #ccc;text-align:left;vertical-align:top">')
    .replace(/<h2>/g, '<h2 style="font-size:16px;margin:18px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px">').replace(/<h3>/g, '<h3 style="font-size:14px;margin:12px 0 4px">');
  const c = coById(m.companyId), p = pjById(m.projectId);
  return `<div style="font-family:'Segoe UI','Apple SD Gothic Neo','Malgun Gothic',Arial,sans-serif;font-size:14px;line-height:1.55;color:#1b1f24">
    <div style="font-size:12px;color:#666">${esc(c?.name || "")}${p ? " · " + esc(p.name) : ""}</div><h1 style="font-size:20px;margin:2px 0 8px">${esc(m.minutes.title || m.title)}</h1>${m.minutes.summary ? `<p style="font-size:14px;color:#333;margin:0 0 8px">${esc(m.minutes.summary)}</p>` : ""}
    <table cellpadding="3" style="font-size:13px;border-collapse:collapse;margin-bottom:10px">${headerRows(m).map(([k, v]) => `<tr><td style="color:#666;padding-right:14px;vertical-align:top;white-space:nowrap"><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join("")}</table>
    ${m.youtube?.videoId ? `<p style="font-size:13px">녹화: <a href="https://youtu.be/${m.youtube.videoId}">https://youtu.be/${m.youtube.videoId}</a></p>` : ""}${body}</div>`;
}
function plainText(m) {
  return [m.minutes.title || m.title, m.minutes.summary || "", ...headerRows(m).map(([k, v]) => `${k}: ${v}`), "", (S.set.showTs ? m.minutes.md : stripTs(m.minutes.md)).replace(/^>\s?/gm, "▶ ").replace(/\{\{SHOT:([FTM][\d.]+)\}\}/g, (_, id) => `[스크린샷: ${m.shots[id]?.caption || id}]`)].join("\n");
}
async function copyRich(m) {
  const html = emailHtml(m);
  try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plainText(m)], { type: "text/plain" }) })]); toast("복사했어요 — 메일이나 Teams에 붙여넣으세요"); }
  catch { try { await navigator.clipboard.writeText(plainText(m)); toast("텍스트로 복사했어요 (이 브라우저는 서식 복사를 막아요)"); } catch { toast("복사 실패"); } }
}
function exportMd(m) {
  const md = `# ${m.minutes.title || m.title}\n\n| | |\n|---|---|\n${headerRows(m).map(([k, v]) => `| ${k} | ${v} |`).join("\n")}\n${m.youtube?.videoId ? `\n녹화: https://youtu.be/${m.youtube.videoId}\n` : ""}\n` +
    (S.set.showTs ? m.minutes.md : stripTs(m.minutes.md)).replace(/\{\{SHOT:([FTM][\d.]+)\}\}/g, (_, id) => { const s = m.shots[id]; return s ? `![${s.caption || id}](${s.data})\n*${S.set.showTs && s.t != null ? fmtTime(s.t) + " " : ""}${s.caption || ""}*` : ""; })
      .replace(/\[(\d{1,2}(?::\d{2}){1,2})\](?!\()/g, (x, t) => { const u = ytLink(m, parseTime(t)); return u ? `[${t}](${u})` : x; });
  download(fileBase(m) + ".md", md, "text/markdown");
}
let docxLib;
async function exportDocx(m) {
  if (!docxLib) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/docx@9.5.1/dist/index.iife.js"; s.onload = res; s.onerror = () => rej(new Error("Word 라이브러리를 못 불러왔어요")); document.head.append(s); });
  docxLib = window.docx; const D = docxLib;
  const runs = (txt, base = {}) => {
    const out = []; const re = /(\*\*[^*]+\*\*|\[\d{1,2}(?::\d{2}){1,2}\]|`[^`]+`)/g; let last = 0, x;
    while ((x = re.exec(txt))) {
      if (x.index > last) out.push(new D.TextRun({ text: txt.slice(last, x.index), ...base }));
      const tk = x[0];
      if (tk.startsWith("**")) out.push(new D.TextRun({ text: tk.slice(2, -2), bold: true, ...base }));
      else if (tk.startsWith("`")) out.push(new D.TextRun({ text: tk.slice(1, -1), font: "Consolas", ...base }));
      else { const u = ytLink(m, parseTime(tk.slice(1, -1))); out.push(u ? new D.ExternalHyperlink({ link: u, children: [new D.TextRun({ text: tk, style: "Hyperlink", ...base })] }) : new D.TextRun({ text: tk, color: "666666", ...base })); }
      last = x.index + tk.length;
    }
    if (last < txt.length) out.push(new D.TextRun({ text: txt.slice(last), ...base }));
    return out;
  };
  const clean = s => s.replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, "$1$2");
  const kids = [];
  const c = coById(m.companyId), p = pjById(m.projectId);
  kids.push(new D.Paragraph({ children: [new D.TextRun({ text: `${c?.name || ""}${p ? " · " + p.name : ""}`, color: "666666", size: 18 })] }));
  kids.push(new D.Paragraph({ heading: D.HeadingLevel.TITLE, children: [new D.TextRun({ text: m.minutes.title || m.title })] }));
  const hr = headerRows(m);
  if (hr.length) kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: hr.map(([k, v]) => new D.TableRow({ children: [
    new D.TableCell({ width: { size: 22, type: D.WidthType.PERCENTAGE }, shading: { fill: "EEF2F1" }, children: [new D.Paragraph({ children: [new D.TextRun({ text: k, bold: true })] })] }),
    new D.TableCell({ children: [new D.Paragraph(v)] })] })) }));
  if (m.youtube?.videoId) kids.push(new D.Paragraph({ spacing: { before: 120 }, children: [new D.TextRun("녹화: "), new D.ExternalHyperlink({ link: `https://youtu.be/${m.youtube.videoId}`, children: [new D.TextRun({ text: `https://youtu.be/${m.youtube.videoId}`, style: "Hyperlink" })] })] }));
  if (m.minutes.summary) kids.splice(2, 0, new D.Paragraph({ spacing: { after: 160 }, children: [new D.TextRun({ text: m.minutes.summary, italics: true, color: "333333" })] }));
  const lines = (S.set.showTs ? m.minutes.md : stripTs(m.minutes.md)).replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], tr = l.trim(); let x;
    if (!tr) continue;
    if ((x = /^>\s?(.*)$/.exec(tr))) { kids.push(new D.Paragraph({ spacing: { before: 80, after: 140 }, shading: { fill: "E8F4F0" }, border: { left: { style: D.BorderStyle.SINGLE, size: 24, color: "0E6B58", space: 8 } }, children: runs(clean(x[1]), { bold: true, size: 23 }) })); continue; }
    if ((x = /^\{\{SHOT:([FTM][\d.]+)\}\}$/.exec(tr))) {
      const s = m.shots[x[1]]; if (!s) continue;
      const img = new Image(); img.src = s.data; await img.decode();
      let w = 600, h = Math.round(w * img.naturalHeight / img.naturalWidth); if (h > 760) { w = Math.round(w * 760 / h); h = 760; }
      kids.push(new D.Paragraph({ spacing: { before: 120 }, children: [new D.ImageRun({ type: "jpg", data: dataUrlToBytes(s.data), transformation: { width: w, height: h } })] }));
      kids.push(new D.Paragraph({ spacing: { after: 160 }, children: runs(`${S.set.showTs && s.t != null ? "[" + fmtTime(s.t) + "] " : ""}${s.caption || ""}`, { size: 18, color: "555555" }) }));
      continue;
    }
    if ((x = /^(#{1,4})\s+(.*)$/.exec(tr))) { kids.push(new D.Paragraph({ heading: x[1].length <= 2 ? D.HeadingLevel.HEADING_1 : D.HeadingLevel.HEADING_2, spacing: { before: 240 }, children: runs(clean(x[2])) })); continue; }
    if (/^\|/.test(tr)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i].trim())) rows.push(lines[i++].trim()); i--;
      const cells = r => r.replace(/^\||\|$/g, "").split("|").map(s => s.trim());
      const hasHead = rows[1] && /^\|?\s*:?-{2,}/.test(rows[1]); const data = [hasHead ? cells(rows[0]) : null, ...rows.slice(hasHead ? 2 : 0).map(cells)].filter(Boolean);
      kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: data.map((r, ri) => new D.TableRow({ tableHeader: hasHead && ri === 0, children: r.map(cl => new D.TableCell({ shading: hasHead && ri === 0 ? { fill: "EEF2F1" } : undefined, children: [new D.Paragraph({ children: runs(clean(cl), hasHead && ri === 0 ? { bold: true } : {}) })] })) })) }));
      kids.push(new D.Paragraph(""));
      continue;
    }
    if ((x = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l))) { const lvl = Math.min(3, Math.floor(x[1].length / 2)); kids.push(new D.Paragraph(/\d/.test(x[2]) ? { numbering: { reference: "num", level: lvl }, children: runs(clean(x[3])) } : { bullet: { level: lvl }, children: runs(clean(x[3])) })); continue; }
    kids.push(new D.Paragraph({ spacing: { after: 80 }, children: runs(clean(tr)) }));
  }
  const doc = new D.Document({
    styles: { default: { document: { run: { font: "Malgun Gothic", size: 21 } } } },
    numbering: { config: [{ reference: "num", levels: [0, 1, 2, 3].map(lv => ({ level: lv, format: lv % 2 ? D.LevelFormat.LOWER_LETTER : D.LevelFormat.DECIMAL, text: `%${lv + 1}.`, alignment: D.AlignmentType.START, style: { paragraph: { indent: { left: 360 * (lv + 1), hanging: 260 } } } })) }] },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } }, children: kids }] });
  download(fileBase(m) + ".docx", await D.Packer.toBlob(doc));
}

/* ---------- meeting info / move / delete ---------- */
async function editInfo(m) {
  const r = await ask({ title: "회의 정보", html: `<div class="grid2"><label class="f">날짜<input type="date" name="date" value="${esc(m.date)}"></label><label class="f">장소 / 방식<input type="text" name="location" value="${esc(m.location)}"></label></div><label class="f">참석자<input type="text" name="attendees" value="${esc(m.attendees)}"></label><label class="f">작성자<input type="text" name="author" value="${esc(m.author)}"></label><p class="small muted" style="margin:0">바꾼 내용은 회의록을 다시 생성할 때 반영돼요.</p>`, ok: "저장" });
  if (!r) return; Object.assign(m, r); saveMeeting(m); renderMeeting();
}
async function moveMeeting(m) {
  const r = await ask({ title: "다른 프로젝트로 이동", html: `<label class="f">프로젝트<select name="pj">${S.ws.companies.map(c => `<optgroup label="${esc(c.name)}">${S.ws.projects.filter(p => p.companyId === c.id).map(p => `<option value="${p.id}" ${p.id === m.projectId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>`).join("")}</select></label><p class="small muted" style="margin:0">새 프로젝트 양식으로 회의록을 다시 만들 수 있어요.</p>`, ok: "이동" });
  if (!r) return; const p = pjById(r.pj); m.projectId = p.id; m.companyId = p.companyId; saveMeeting(m); renderMeeting(); renderTree();
}
async function deleteMeeting(m) {
  const r = await ask({ title: "회의록 삭제", html: `<p style="margin:0"><b>${esc(m.title)}</b>을(를) 모든 기기에서 지울까요? 되돌릴 수 없어요.${m.youtube?.videoId ? "<br><span class='small muted'>YouTube 영상은 지워지지 않아요 — YouTube Studio에서 직접 지우세요.</span>" : ""}</p>`, ok: "삭제" });
  if (!r) return;
  for (const u of upMgr.list) if (u.meetingId === m.id && u.state !== "done") await upMgr.cancel(u);
  await dbDel("meetings", m.id); await dbDel("frames", m.id).catch(() => {}); await dbDel("blobs", "src:" + m.id).catch(() => {});
  S.meetings = S.meetings.filter(x => x.id !== m.id);
  S.ws.deleted = [...(S.ws.deleted || []), m.id].slice(-500); await saveWs();
  go("#/");
}

/* ---------- company / project template editor ---------- */
function tplFields(t) {
  return `
  <div class="grid2"><label class="f">언어<select name="lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${t.lang === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
  <label class="f">스크린샷 최대 <span class="h">0 = 필요한 만큼</span><input type="number" name="shots" min="0" max="200" value="${+t.shots || 0}"></label></div>
  <label class="f">문체<input type="text" name="tone" value="${esc(t.tone)}"></label>
  <div class="grid2"><label class="f">머리말 항목<span class="h">한 줄에 하나 — 문서 위 표</span><textarea name="header" rows="5">${esc(t.header)}</textarea></label>
  <label class="f">섹션 순서<span class="h">"제목 — 쓰는 법" 한 줄에 하나</span><textarea name="sections" rows="5">${esc(t.sections)}</textarea></label></div>
  <div class="grid2"><label class="f">액션 아이템<select name="actions"><option value="table" ${t.actions === "table" ? "selected" : ""}>표</option><option value="list" ${t.actions === "list" ? "selected" : ""}>목록</option></select></label>
  <label class="f">파일 이름 규칙<input type="text" name="filename" value="${esc(t.filename)}"><span class="h">{date} {company} {project} {title}</span></label></div>
  <label class="f">용어집<span class="h">한 줄에 하나 · "용어 = 설명" — 전사(TateScribe 키워드)와 회의록 맞춤법 둘 다에 써요</span><textarea name="glossary" rows="3" placeholder="VIATERA = LX Hausys 쿼츠 브랜드&#10;DXMD">${esc(t.glossary)}</textarea></label>
  <label class="f">기본 참석자<input type="text" name="attendees" value="${esc(t.attendees)}"></label>
  <label class="f">이 회사 회의록 예시<span class="h">예전에 쓴 회의록을 붙여넣으면 형식과 말투를 그대로 따라 해요</span><textarea name="example" rows="4">${esc(t.example)}</textarea></label>
  <label class="f">추가 지시<textarea name="instructions" rows="2">${esc(t.instructions)}</textarea></label>`;
}
function readTpl(fd, base) { return { ...base, lang: fd.lang, shots: Math.max(0, Math.min(200, +fd.shots || 0)), tone: fd.tone, header: fd.header, sections: fd.sections, actions: fd.actions, filename: fd.filename, glossary: fd.glossary, attendees: fd.attendees, example: fd.example, instructions: fd.instructions }; }
function presetPicker() { return `<label class="f">프리셋으로 채우기<select id="presetSel"><option value="">— 선택 —</option>${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join("")}</select></label>`; }
function bindPreset(fill) { $("#presetSel")?.addEventListener("change", e => { if (e.target.value) fill(tplFrom(e.target.value)); }); }
function openTpl(title, html, onMount) {
  const d = $("#dlgTpl"); $("#tplTitle").textContent = title; $("#tplBody").innerHTML = html; d.returnValue = ""; onMount?.(); d.showModal();
  return new Promise(res => d.addEventListener("close", () => res(d.returnValue === "ok" ? Object.fromEntries(new FormData($("#formTpl"))) : d.returnValue === "delete" ? "delete" : null), { once: true }));
}
async function editCompany(id) {
  const co = id ? coById(id) : { id: uid(), name: "", color: COLORS[S.ws.companies.length % COLORS.length], tpl: tplFrom("ko") };
  let tpl = co.tpl;
  const body = () => `<label class="f">회사 이름<input type="text" name="name" value="${esc(co.name)}" required placeholder="Samsung Cheil, CAF, DXMD…"></label>
    <div class="row">${COLORS.map(c => `<label style="cursor:pointer"><input type="radio" name="color" value="${c}" ${c === co.color ? "checked" : ""} hidden><span style="display:inline-block;width:26px;height:26px;border-radius:8px;background:${c};outline:${c === co.color ? "3px solid var(--ink)" : "none"};outline-offset:2px"></span></label>`).join("")}</div>
    <fieldset><legend>이 회사 기본 회의록 양식</legend>${presetPicker()}<div id="tf">${tplFields(tpl)}</div></fieldset>`;
  $("#btnTplDelete").hidden = !id;
  $("#btnTplDelete").onclick = async () => { $("#dlgTpl").close("delete"); };
  const r = await openTpl(id ? "회사 · " + co.name : "회사 추가", body(), () => {
    bindPreset(t => { tpl = t; $("#tf").innerHTML = tplFields(t); });
    $$("#tplBody input[name=color]").forEach(i => i.onchange = () => $$("#tplBody input[name=color]").forEach(j => j.nextElementSibling.style.outline = j.checked ? "3px solid var(--ink)" : "none"));
  });
  if (r === "delete") {
    const ok = await ask({ title: "회사 삭제", html: `<p style="margin:0"><b>${esc(co.name)}</b>와 그 프로젝트를 지울까요? 회의록은 지워지지 않고 '미분류'로 남아요.</p>`, ok: "삭제" });
    if (!ok) return;
    S.ws.companies = S.ws.companies.filter(c => c.id !== id); S.ws.projects = S.ws.projects.filter(p => p.companyId !== id);
    await saveWs(); return go("#/");
  }
  if (!r) return;
  co.name = r.name.trim() || "회사"; co.color = r.color || co.color; co.tpl = readTpl(r, tpl);
  if (!id) { S.ws.companies.push(co); S.ws.projects.push({ id: uid(), companyId: co.id, name: "일반", context: "", inherit: true, tpl: null, glossary: "", attendees: "" }); }
  await saveWs(); if (S.view === "home") renderHome();
}
async function editProject(id, companyId) {
  const pj = id ? pjById(id) : { id: uid(), companyId, name: "", context: "", inherit: true, tpl: null, glossary: "", attendees: "" };
  const co = coById(pj.companyId);
  let tpl = pj.tpl || { ...co.tpl };
  $("#btnTplDelete").hidden = !id;
  $("#btnTplDelete").onclick = () => $("#dlgTpl").close("delete");
  const r = await openTpl(id ? "프로젝트 · " + pj.name : `${co.name} · 새 프로젝트`, `
    <div class="grid2"><label class="f">프로젝트 이름<input type="text" name="name" value="${esc(pj.name)}" required placeholder="KBIS 2027"></label>
    <label class="f">회사<select name="co">${S.ws.companies.map(c => `<option value="${c.id}" ${c.id === pj.companyId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div>
    <label class="f">프로젝트 배경<span class="h">AI가 알아야 할 맥락 — 목표, 고객, 단계</span><textarea name="context" rows="3">${esc(pj.context)}</textarea></label>
    <div class="grid2"><label class="f">프로젝트 용어<span class="h">회사 용어집에 더해져요</span><textarea name="pglossary" rows="3">${esc(pj.glossary)}</textarea></label>
    <label class="f">프로젝트 고정 참석자<textarea name="pattendees" rows="3">${esc(pj.attendees)}</textarea></label></div>
    <label class="check"><input type="checkbox" name="inherit" id="chkInh" ${pj.inherit ? "checked" : ""}> <span><b>${esc(co.name)} 회사 양식 그대로 사용</b><br><span class="small muted">끄면 이 프로젝트만의 양식을 따로 만들어요</span></span></label>
    <fieldset id="ownTpl" ${pj.inherit ? "hidden" : ""}><legend>프로젝트 전용 양식</legend>${presetPicker()}<div id="tf">${tplFields(tpl)}</div></fieldset>`, () => {
    $("#chkInh").onchange = e => $("#ownTpl").hidden = e.target.checked;
    bindPreset(t => { tpl = t; $("#tf").innerHTML = tplFields(t); });
  });
  if (r === "delete") {
    const ok = await ask({ title: "프로젝트 삭제", html: `<p style="margin:0"><b>${esc(pj.name)}</b>를 지울까요? 회의록은 '미분류'로 남아요.</p>`, ok: "삭제" });
    if (!ok) return; S.ws.projects = S.ws.projects.filter(p => p.id !== id); await saveWs(); return go("#/");
  }
  if (!r) return null;
  Object.assign(pj, { name: r.name.trim() || "프로젝트", companyId: r.co, context: r.context, glossary: r.pglossary, attendees: r.pattendees, inherit: r.inherit === "on" });
  if (!pj.inherit) pj.tpl = readTpl(r, tpl);
  if (!id) S.ws.projects.push(pj);
  for (const m of S.meetings) if (m.projectId === pj.id && m.companyId !== pj.companyId) { m.companyId = pj.companyId; saveMeeting(m); }
  await saveWs(); if (S.view === "home") renderHome();
  return pj.id;
}

/* ---------- settings ---------- */
function openSettings(note) {
  const f = $("#formSettings"), s = S.set;
  for (const k of ["anthKey", "model", "companion", "elKey", "gClient", "gHint", "privacy"]) f.elements[k].value = s[k] ?? "";
  f.elements.balance.value = s.balance == null ? "" : (anthLeft() ?? s.balance).toFixed(2);
  for (const k of ["autoMinutes", "saveToScribe", "sync", "syncKeys", "keepLocal"]) f.elements[k].checked = !!s[k];
  const fid = localStorage.getItem("tm.folder"); $("#folderLink").innerHTML = fid ? `<a href="https://drive.google.com/drive/folders/${esc(fid)}" target="_blank" rel="noopener">Drive에서 TateMinutes 폴더 열기 ↗</a>` : "";
  let mode = s.mode, theme = s.theme || "";
  const paint = () => {
    $$("#segMode button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === mode));
    $$("#segTheme button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === theme));
    $("#modeHelp").textContent = mode === "api" ? "회의록마다 API 크레딧이 쓰이고, 쓴 만큼 상단에서 바로 차감돼요. 회의 1시간 + 스크린샷 40장 ≈ Sonnet 5.5 기준 $0.15~0.30." : "앱이 회의 패키지 파일을 만들고, claude.ai의 'TateMinutes for Claude' 페이지가 Tate 님 Claude 계정으로 회의록을 써요. 결과를 복사해서 붙여넣으면 끝.";
  };
  $("#segMode").onclick = e => { const b = e.target.closest("button"); if (b) { mode = b.dataset.v; paint(); } };
  $("#segTheme").onclick = e => { const b = e.target.closest("button"); if (b) { theme = b.dataset.v; paint(); } };
  paint();
  $("#elHint").textContent = !s.elKey && tsSettings().key ? "비워 두면 TateScribe에 저장된 키를 그대로 써요 (지금 사용 중)." : "TateScribe와 같은 키를 쓰면 돼요.";
  $("#gStatus").textContent = gValid() ? "연결됨 · " + (GA.tok.email || "") : "";
  $("#btnGoogle").textContent = gValid() ? "다시 연결" : "Google 연결";
  $("#btnGoogle").onclick = () => { S.set.gClient = f.elements.gClient.value.trim(); S.set.gHint = f.elements.gHint.value.trim(); saveSet(); gSignIn(gValid() ? "select_account" : undefined).then(() => { $("#gStatus").textContent = "연결됨 · " + GA.tok.email; }).catch(e => $("#gStatus").textContent = e.message); };
  if (note) toast(note, null, 6000);
  const d = $("#dlgSettings"); d.returnValue = ""; d.showModal();
  d.addEventListener("close", () => {
    if (d.returnValue !== "ok") return;
    const prevBal = s.balance;
    for (const k of ["anthKey", "model", "companion", "elKey", "gClient", "gHint", "privacy"]) s[k] = f.elements[k].value.trim();
    for (const k of ["autoMinutes", "saveToScribe", "sync", "syncKeys", "keepLocal"]) s[k] = f.elements[k].checked;
    const nb = f.elements.balance.value; const shown = prevBal == null ? null : +(anthLeft() ?? prevBal).toFixed(2);
    if (nb === "") s.balance = null; else if (+nb !== shown) { s.balance = +nb; s.balanceAt = Date.now(); }
    s.mode = mode; s.theme = theme; saveSet(); applyTheme(); renderMeters(); refreshEL(true);
    if (s.sync) scheduleSync(500);
    if (S.view === "meeting") renderMeeting();
  }, { once: true });
}
$("#btnExportAll").onclick = async () => download(`TateMinutes_backup_${todayStr()}.json`, JSON.stringify({ kind: "tateminutes-backup", ws: S.ws, meetings: S.meetings }), "application/json");
$("#inImportAll").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); if (j.kind !== "tateminutes-backup") throw new Error("TateMinutes 백업 파일이 아니에요");
    S.ws = { ...j.ws, id: "ws", updatedAt: Date.now() }; await dbPut("kv", S.ws);
    for (const m of j.meetings) { m.updatedAt = Date.now(); await dbPut("meetings", m); }
    await loadMeetings(); renderTree(); route(); toast(`불러왔어요 — 회의록 ${j.meetings.length}개`); scheduleSync(500);
  } catch (err) { toast(err.message); }
};

/* ---------- boot ---------- */
(async function boot() {
  applyTheme();
  // cancel buttons never submit, so Enter in a field always means OK
  $$("dialog button[value=cancel]").forEach(b => { b.type = "button"; b.onclick = () => b.closest("dialog").close("cancel"); });
  try { await loadWs(); await loadMeetings(); await upMgr.load(); }
  catch (e) { main.innerHTML = `<div class="empty card"><h2>저장소를 열지 못했어요</h2><p>${esc(e.message)}</p><p class="small">사생활 보호 모드에서는 IndexedDB가 막힐 수 있어요.</p></div>`; return; }
  renderMeters(); renderTree(); route();
  refreshEL();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  if (gValid()) scheduleSync(800);
  // anything that was mid-flight when the app closed picks up where it stopped
  for (const u of upMgr.list) if (u.state === "uploading") { u.state = "queued"; await upMgr.save(u); }
  upMgr.kick(); resumeJobs();
  setInterval(() => { if (!gValid() && upMgr.active().length) renderMeters(); }, 60000);
})();
</script>
</body>
</html>
