<script>
"use strict";
/* =========================================================
   TateMinutes — meeting minutes from screen recordings
   · Transcription: TateScribe engine (ElevenLabs Scribe v2), shares TateScribe's key + library
   · Screenshots: scene-change detection in the browser, Claude picks which ones go in
   · Minutes: Anthropic API (live credit meter) or Claude subscription via a claude.ai companion page
   · Video archive: YouTube (resumable upload that survives the app closing) on tate.g@tatestudio.one
   · Sync: Google Drive "Backups/TateMinutes" folder of the same account (drive.file — only files this app made)
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isMobile = () => matchMedia("(max-width:860px)").matches || /android|iphone|ipad/i.test(navigator.userAgent);
const pad2 = n => String(n).padStart(2, "0");
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(+sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return (h ? h + ":" + pad2(m) : m) + ":" + pad2(s);
}
function parseTime(str) { const p = String(str).split(":").map(Number); return p.reduce((a, b) => a * 60 + b, 0); }
const fmtSize = b => b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e6 ? Math.round(b / 1e6) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB";
const fmtUSD = n => (n < 0 ? "−" : "") + "$" + Math.abs(n).toFixed(Math.abs(n) < 1 ? 3 : 2);
function todayStr(d = new Date()) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
function fmtDateK(s) { if (!s) return ""; const [y, m, d] = s.split("-").map(Number); const w = "일월화수목금토"[new Date(y, m - 1, d).getDay()]; return `${y}.${pad2(m)}.${pad2(d)} (${w})`; }
function toast(msg, action, ms = 4200) {
  $(".toast")?.remove();
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status");
  t.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) { const b = document.createElement("button"); b.textContent = action.label; b.onclick = () => { t.remove(); action.fn(); }; t.append(b); }
  document.body.append(t); setTimeout(() => t.remove(), ms);
}
function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const dataUrlToBytes = d => { const b = atob(d.split(",")[1]); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/* ---------- settings ---------- */
const DEF = { mode: "api", anthKey: "", model: "claude-sonnet-5-5", balance: null, balanceAt: 0, companion: "https://claude.ai/artifact/CvwvpdFhVvKZq5DeWcSnsz", autoMinutes: true,
  elKey: "", saveToScribe: true, gClient: "661348201590-j7v414qe2vvggm34lfa52urkjerecv74.apps.googleusercontent.com", gHint: "tate.g@tatestudio.one", privacy: "unlisted", sync: true, syncKeys: true, backupFolder: "17WLM_cIODO0CRzFFn9Ce7GpCt8tbkpkZ", keepLocal: !isMobile(), theme: "", setAt: 0, showTs: true };
const S = {
  set: (() => { try { const v = { ...DEF, ...JSON.parse(localStorage.getItem("tm.settings") || "{}") }; if (!v.gClient) v.gClient = DEF.gClient; if (!v.companion) v.companion = DEF.companion; return v; } catch { return { ...DEF }; } })(),
  ws: null, meetings: [], cur: null, view: "home", filter: { co: null, pj: null }, q: "",
  local: {},          // meetingId -> object URL of a local copy of the video (this device only)
  jobs: {},           // meetingId -> running pipeline
};
function saveSet(fromRemote) { if (!fromRemote) S.set.setAt = Date.now(); try { localStorage.setItem("tm.settings", JSON.stringify(S.set)); } catch {} if (!fromRemote && S.set.syncKeys && typeof scheduleSync === "function") scheduleSync(); }
/* TateScribe lives on the same origin (betanogo.github.io), so its settings — key, language, key terms, fixes — are right here. */
function tsSettings() { try { return JSON.parse(localStorage.getItem("ts.settings") || "{}"); } catch { return {}; } }
const elKey = () => S.set.elKey || tsSettings().key || "";

/* ---------- IndexedDB ---------- */
let _db;
function db() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open("tateminutes", 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ["kv", "meetings", "blobs", "uploads", "frames"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" });
    };
    r.onsuccess = () => { _db = r.result; res(_db); };
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => res(r && "result" in r ? r.result : undefined);
    t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("저장 공간이 부족해요"));
  });
}
const dbPut = (s, v) => tx(s, "readwrite", st => st.put(v));
const dbGet = (s, k) => tx(s, "readonly", st => st.get(k));
const dbAll = s => tx(s, "readonly", st => st.getAll());
const dbDel = (s, k) => tx(s, "readwrite", st => st.delete(k));

/* ---------- templates ---------- */
const PRESETS = {
  ko: { name: "기본 회의록 (한국어)", lang: "ko", tone: "개조식, 간결하고 공식적인 회사 회의록 문체 (~함, ~임 체)",
    header: "일시\n장소/방식\n참석자\n작성자",
    sections: "회의 개요 — 목적과 배경을 2~3문장으로\n주요 논의 내용 — 안건별 소제목 + 개조식, 누가 무엇을 말했는지 핵심만\n결정 사항 — 확정된 것만 번호 목록\n액션 아이템 — 표 (담당자 | 내용 | 기한)\n후속 일정 — 다음 회의, 마감일",
    shots: 0, actions: "table", glossary: "", attendees: "", example: "", instructions: "", filename: "{date}_{project}_회의록" },
  en: { name: "Client meeting (English)", lang: "en", tone: "Clear, professional business English. Short paragraphs and bullets.",
    header: "Date\nLocation / Platform\nAttendees\nPrepared by",
    sections: "Purpose — one or two sentences\nDiscussion — one sub-heading per topic, bullets\nDecisions\nAction Items — table (Owner | Task | Due)\nOpen Questions\nNext Steps",
    shots: 0, actions: "table", glossary: "", attendees: "", example: "", instructions: "", filename: "{date}_{project}_Meeting Minutes" },
  caf: { name: "CAF / Admin — Record of Discussion", lang: "en", tone: "Formal Canadian Armed Forces staff writing: numbered paragraphs, plain language, no contractions, ranks and appointments as stated.",
    header: "Date/Time\nLocation\nChair\nPresent\nAbsent\nRecorder",
    sections: "Opening Remarks\nReview of Previous Action Items\nItems Discussed — numbered paragraphs (1., 2., a., b.)\nDecisions\nAction Items — table (OPI | Task | Suspense)\nNext Meeting",
    shots: 0, actions: "table", glossary: "", attendees: "", example: "", instructions: "Use OPI for owners. Dates as DD Mmm YY (e.g. 07 Dec 26).", filename: "{date}_{project}_RoD" },
  design: { name: "디자인 리뷰 (화면 중심)", lang: "ko", tone: "개조식, 화면/시안 단위로 정리",
    header: "일시\n리뷰 대상\n참석자\n작성자",
    sections: "리뷰 대상 — 무엇을 봤는지\n화면별 피드백 — 화면마다 스크린샷을 먼저 넣고 그 아래 피드백 개조식\n수정 요청 목록 — 표 (화면 | 수정 내용 | 담당 | 우선순위)\n결정 사항\n다음 단계",
    shots: 0, actions: "table", glossary: "", attendees: "", example: "", instructions: "", filename: "{date}_{project}_디자인리뷰" },
  bi: { name: "한/영 병기 (Bilingual)", lang: "ko+en", tone: "각 섹션을 한국어로 쓰고 바로 아래 영어 번역을 붙임",
    header: "일시 / Date\n참석자 / Attendees\n작성자 / Prepared by",
    sections: "회의 개요 / Overview\n주요 논의 / Discussion\n결정 사항 / Decisions\n액션 아이템 / Action Items — 표\n다음 단계 / Next Steps",
    shots: 0, actions: "table", glossary: "", attendees: "", example: "", instructions: "", filename: "{date}_{project}_Minutes" },
};
const LANGS = { "ko": "한국어", "en": "English", "fr": "Français", "ko+en": "한/영 병기", "auto": "회의에서 주로 쓴 언어" };
const COLORS = ["#0E6B58", "#2442C4", "#B4234A", "#9A5B00", "#6D3FC0", "#2F6F95", "#A23E8E", "#4A6B12"];
const tplFrom = key => { const { name, ...t } = PRESETS[key]; return { preset: key, ...t }; };

/* ---------- workspace (companies → projects → template) ---------- */
function blankWs() {
  const co = { id: uid(), name: "Tate Studio", color: COLORS[0], tpl: tplFrom("ko") };
  return { id: "ws", companies: [co], projects: [{ id: uid(), companyId: co.id, name: "일반", context: "", inherit: true, tpl: null, glossary: "", attendees: "" }], ledger: [], deleted: [], updatedAt: 0 };
}
async function loadWs() { S.ws = (await dbGet("kv", "ws")) || blankWs(); if (!S.ws.updatedAt) await saveWs(true); }
async function saveWs(silent) { S.ws.updatedAt = Date.now(); await dbPut("kv", S.ws); if (!silent) { renderTree(); scheduleSync(); } }
const coById = id => S.ws.companies.find(c => c.id === id);
const pjById = id => S.ws.projects.find(p => p.id === id);
function effTpl(pj) {
  const co = pj && coById(pj.companyId);
  const base = (pj && !pj.inherit && pj.tpl) ? pj.tpl : (co?.tpl || tplFrom("ko"));
  return { ...base,
    glossary: [base.glossary, pj?.glossary].filter(Boolean).join("\n"),
    attendees: (pj?.attendees || "").trim() || base.attendees || "",
    context: pj?.context || "", company: co?.name || "", project: pj?.name || "" };
}

/* ---------- meetings ---------- */
const STEP_KEYS = ["frames", "audio", "transcribe", "youtube", "minutes"];
const STEP_LABEL = { frames: "화면 분석", audio: "오디오 추출", transcribe: "TateScribe 전사", youtube: "YouTube 보관", minutes: "AI 회의록" };
function newMeeting(f) {
  const steps = {}; for (const k of STEP_KEYS) steps[k] = { state: "idle", p: 0, msg: "" };
  return { id: uid(), title: "회의", date: todayStr(), companyId: null, projectId: null, createdAt: Date.now(), updatedAt: Date.now(),
    duration: 0, fileName: "", fileSize: 0, steps, transcript: null, shots: {}, minutes: null, youtube: null, attendees: "", location: "", author: "", ...f };
}
async function loadMeetings() { S.meetings = (await dbAll("meetings")).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt); }
const saveTimers = {};
function saveMeeting(m, now) {
  m.updatedAt = Date.now();
  if (!S.meetings.includes(m)) { const i = S.meetings.findIndex(x => x.id === m.id); if (i >= 0) S.meetings[i] = m; else S.meetings.unshift(m); }
  clearTimeout(saveTimers[m.id]);
  const go = () => dbPut("meetings", m).then(() => { scheduleSync(); }).catch(e => toast("저장 실패: " + e.message));
  if (now) return go();
  saveTimers[m.id] = setTimeout(go, 350);
}
function setStep(m, k, state, p, msg) {
  const s = m.steps[k] || (m.steps[k] = {});
  if (state != null) s.state = state; if (p != null) s.p = p; if (msg != null) s.msg = msg;
  if (S.cur === m) renderSteps();
  saveMeeting(m);
}

/* ---------- credits: Anthropic (computed from usage), ElevenLabs (live), YouTube quota (local count) ---------- */
const PRICE = { // USD per 1M tokens
  "claude-opus-5-5": { in: 4, out: 20 }, "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.10, out: 0.50, longIn: 0.50, longOut: 2.50, longAt: 100000 } };
function costOf(model, u) {
  const p = PRICE[model] || PRICE["claude-sonnet-5-5"];
  const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1;
  const long = p.longAt && (u.input_tokens || 0) > p.longAt;
  return (inTok * (long ? p.longIn : p.in) + (u.output_tokens || 0) * (long ? p.longOut : p.out)) / 1e6;
}
function anthSpent() { return S.ws.ledger.filter(l => l.at > (S.set.balanceAt || 0)).reduce((a, l) => a + l.cost, 0); }
function anthLeft() { return S.set.balance == null ? null : S.set.balance - anthSpent(); }
function recordUsage(model, usage, meetingId, what) {
  const cost = costOf(model, usage);
  S.ws.ledger.push({ at: Date.now(), model, in: usage.input_tokens || 0, out: usage.output_tokens || 0, cost, meetingId, what });
  if (S.ws.ledger.length > 400) S.ws.ledger = S.ws.ledger.slice(-400);
  saveWs(true); scheduleSync(); renderMeters(cost);
  return cost;
}
const EL = { data: null, state: "idle", at: 0 };
async function refreshEL(force) {
  if (!elKey()) { EL.state = "nokey"; renderMeters(); return; }
  if (!force && Date.now() - EL.at < 30000) return;
  try {
    const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": elKey() } });
    if (!r.ok) { EL.state = r.status === 401 || r.status === 403 ? "noperm" : "err"; }
    else { EL.data = await r.json(); EL.state = "ok"; EL.at = Date.now(); }
  } catch { EL.state = "err"; }
  renderMeters();
}
/* YouTube quota resets at midnight Pacific; unaudited projects get 100 videos.insert calls a day. */
function ptDay() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); }
function ytQuota() { try { const q = JSON.parse(localStorage.getItem("tm.ytq") || "{}"); return q.day === ptDay() ? q.n : 0; } catch { return 0; } }
function ytQuotaAdd() { localStorage.setItem("tm.ytq", JSON.stringify({ day: ptDay(), n: ytQuota() + 1 })); renderMeters(); }

/* ---------- Google: two sign-ins — Google refuses YouTube and drive.file scopes in one request ---------- */
const G_SCOPES = "openid email https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";
const D_SCOPES = "openid email https://www.googleapis.com/auth/drive.file";
const readTok = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const GA = { tok: readTok("tm.gtok"), dtok: readTok("tm.dtok") };
const gValid = () => GA.tok && GA.tok.sc === G_SCOPES && GA.tok.exp > Date.now() + 60000;   // YouTube
const dValid = () => GA.dtok && GA.dtok.sc === D_SCOPES && GA.dtok.exp > Date.now() + 60000; // Drive backup folder
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = res; s.onerror = () => rej(new Error("Google 로그인 스크립트를 못 불러왔어요")); document.head.append(s); });
}
async function signIn(kind, prompt) {
  if (!S.set.gClient) { openSettings("Google OAuth Client ID를 먼저 넣어 주세요 (README 참고)."); throw Object.assign(new Error("Client ID 없음"), { needSetup: true }); }
  await loadGis();
  const scope = kind === "drive" ? D_SCOPES : G_SCOPES, key = kind === "drive" ? "dtok" : "tok";
  return new Promise((res, rej) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: S.set.gClient, scope, include_granted_scopes: false, login_hint: S.set.gHint || undefined, hint: S.set.gHint || undefined,
      callback: async r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        const t = { token: r.access_token, exp: Date.now() + (r.expires_in - 30) * 1000, email: GA[key]?.email || "", sc: scope };
        try {
          const u = await (await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: "Bearer " + r.access_token } })).json();
          t.email = u.email || "";
          if (S.set.gHint && u.email && u.email.toLowerCase() !== S.set.gHint.toLowerCase()) toast(`지금 연결된 계정은 ${u.email} 이에요. ${S.set.gHint} 로 다시 연결하세요.`, null, 9000);
        } catch {}
        GA[key] = t; localStorage.setItem("tm." + (kind === "drive" ? "dtok" : "gtok"), JSON.stringify(t));
        renderMeters();
        if (kind === "drive") scheduleSync(0);
        else { upMgr.kick(); if (S.set.sync && !dValid()) toast("YouTube 연결됨. 이제 Drive 백업도 연결하세요.", { label: "Drive 연결", fn: () => dSignIn().catch(e => toast(e.message)) }, 15000); }
        res(t.token);
      },
      error_callback: e => rej(new Error(e?.type === "popup_closed" ? "Google 로그인 창이 닫혔어요" : (e?.message || "Google 로그인 실패"))),
    });
    client.requestAccessToken({ prompt: prompt ?? "select_account" }); // Chrome would otherwise pick its default account (often not tate.g)
  });
}
const gSignIn = prompt => signIn("yt", prompt);
const dSignIn = prompt => signIn("drive", prompt);
function gSignOut() {
  for (const k of ["tok", "dtok"]) if (GA[k]?.token) try { google.accounts.oauth2.revoke(GA[k].token); } catch {}
  GA.tok = GA.dtok = null; localStorage.removeItem("tm.gtok"); localStorage.removeItem("tm.dtok"); renderMeters();
}
async function gfetch(url, opts = {}) {
  const drive = /googleapis\.com\/(upload\/)?drive\//.test(url), key = drive ? "dtok" : "tok";
  if (!(drive ? dValid() : gValid())) throw Object.assign(new Error(drive ? "Drive 연결이 필요해요" : "Google 연결이 필요해요"), { needAuth: true, drive });
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: "Bearer " + GA[key].token } });
  if (r.status === 401) { GA[key].exp = 0; localStorage.setItem("tm." + (drive ? "dtok" : "gtok"), JSON.stringify(GA[key])); renderMeters(); throw Object.assign(new Error("Google 연결이 만료됐어요"), { needAuth: true, drive }); }
  return r;
}

/* ---------- Drive appData sync: workspace.json + meeting-<id>.json, last write wins ---------- */
const SY = { timer: null, busy: false, last: 0, state: "", err: "" };
function scheduleSync(ms = 3000) { if (!S.set.sync) return; clearTimeout(SY.timer); SY.timer = setTimeout(() => syncNow().catch(() => {}), ms); }
const DRIVE = "https://www.googleapis.com/drive/v3/files", DRIVE_UP = "https://www.googleapis.com/upload/drive/v3/files";
/* The app's own folder inside the user's Backups folder. drive.file only lets the app see files it created,
   so the folder is found by its marker property and then everything lives inside it. */
const FOLDER_MIME = "application/vnd.google-apps.folder";
async function ensureFolder() {
  const cached = localStorage.getItem("tm.folder");
  if (cached) {
    const r = await gfetch(`${DRIVE}/${cached}?fields=id,trashed`);
    if (r.ok && !(await r.json()).trashed) return cached;
  }
  const q = encodeURIComponent(`mimeType='${FOLDER_MIME}' and appProperties has { key='tm' and value='root' } and trashed=false`);
  const r = await gfetch(`${DRIVE}?q=${q}&fields=files(id,parents,createdTime)&orderBy=createdTime`);
  if (!r.ok) throw new Error("Drive 폴더 확인 실패 (" + r.status + ")");
  const found = (await r.json()).files || [];
  let id = (found.find(f => (f.parents || []).includes(S.set.backupFolder)) || found[0])?.id;
  if (!id) {
    const mk = parents => gfetch(`${DRIVE}?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "TateMinutes", mimeType: FOLDER_MIME, appProperties: { tm: "root" }, ...(parents ? { parents } : {}) }) });
    let c = S.set.backupFolder ? await mk([S.set.backupFolder]) : null;
    if (!c || !c.ok) { c = await mk(null); SY.moveHint = true; }
    if (!c.ok) throw new Error("Drive 폴더를 만들지 못했어요 (" + c.status + ")");
    id = (await c.json()).id;
  }
  localStorage.setItem("tm.folder", id); SY.folder = id;
  return id;
}
async function driveList() {
  const folder = await ensureFolder();
  const out = []; let pageToken = "";
  do {
    const q = encodeURIComponent(`'${folder}' in parents and trashed=false`);
    const r = await gfetch(`${DRIVE}?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,appProperties)${pageToken ? "&pageToken=" + pageToken : ""}`);
    if (!r.ok) throw new Error("Drive 목록 실패 (" + r.status + ")");
    const j = await r.json(); out.push(...j.files); pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out;
}
async function drivePut(name, obj, fileId) {
  const meta = fileId ? { appProperties: { u: String(obj.updatedAt) } } : { name, parents: [SY.folder || localStorage.getItem("tm.folder")], appProperties: { u: String(obj.updatedAt) } };
  const b = "tm" + uid();
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(obj)}\r\n--${b}--`;
  const r = await gfetch(`${fileId ? DRIVE_UP + "/" + fileId : DRIVE_UP}?uploadType=multipart&fields=id`, { method: fileId ? "PATCH" : "POST", headers: { "Content-Type": "multipart/related; boundary=" + b }, body });
  if (!r.ok) throw new Error("Drive 저장 실패 (" + r.status + ")");
  return (await r.json()).id;
}
const syncable = m => { const { _cand, ...rest } = m; return rest; };
async function syncNow(manual) {
  if (!S.set.sync || SY.busy) return;
  if (!dValid()) { SY.state = "auth"; renderMeters(); if (manual) await dSignIn(); else return; }
  SY.busy = true; SY.state = "run"; renderMeters();
  try {
    const files = await driveList(), byName = new Map(files.map(f => [f.name, f]));
    const meta = (await dbGet("kv", "syncmeta")) || { id: "syncmeta", pushed: {} };
    // settings incl. API keys — only when the user allows it
    if (S.set.syncKeys) {
      const sf = byName.get("settings.json"), su = +(sf?.appProperties?.u || 0);
      if (sf && su > (S.set.setAt || 0)) {
        const remote = await (await gfetch(`${DRIVE}/${sf.id}?alt=media`)).json();
        // a device that has keys must not lose them to a newer settings file that has none — merge, then send the merge back
        const fill = ["anthKey", "elKey"].some(k => S.set[k] && !remote[k]) || (S.set.balance != null && remote.balance == null);
        for (const k of SYNC_SET_KEYS) if (remote[k] !== undefined && remote[k] !== "" && remote[k] !== null) S.set[k] = remote[k];
        S.set.setAt = su; saveSet(true); renderMeters(); refreshEL(true);
        if (fill) { S.set.setAt = Date.now(); saveSet(true); const o = { updatedAt: S.set.setAt }; for (const k of SYNC_SET_KEYS) o[k] = S.set[k]; await drivePut("settings.json", o, sf.id); }
      } else if (!sf || (S.set.setAt || 0) > su) {
        // never let a fresh device blank out keys that another device already stored
        const remote = sf ? await (await gfetch(`${DRIVE}/${sf.id}?alt=media`)).json().catch(() => ({})) : {};
        let adopted = false;
        for (const k of ["anthKey", "elKey"]) if (!S.set[k] && remote[k]) { S.set[k] = remote[k]; adopted = true; }
        if (S.set.balance == null && remote.balance != null) { S.set.balance = remote.balance; S.set.balanceAt = remote.balanceAt; adopted = true; }
        if (adopted) { saveSet(true); renderMeters(); refreshEL(true); }
        const o = { updatedAt: S.set.setAt || Date.now() }; for (const k of SYNC_SET_KEYS) o[k] = S.set[k];
        await drivePut("settings.json", o, sf?.id);
      }
    }
    // workspace
    const wf = byName.get("workspace.json"), wu = +(wf?.appProperties?.u || 0);
    if (wf && wu > S.ws.updatedAt) {
      const remote = await (await gfetch(`${DRIVE}/${wf.id}?alt=media`)).json();
      const ledger = mergeLedger(S.ws.ledger, remote.ledger || []);
      S.ws = { ...remote, ledger, id: "ws" }; await dbPut("kv", S.ws); renderTree();
    } else if (!wf || S.ws.updatedAt > wu) await drivePut("workspace.json", S.ws, wf?.id);
    // deletions travel through the workspace tombstone list
    for (const id of S.ws.deleted || []) {
      const f = byName.get(`meeting-${id}.json`); if (f) { await gfetch(`${DRIVE}/${f.id}`, { method: "DELETE" }).catch(() => {}); byName.delete(f.name); }
      if (S.meetings.some(m => m.id === id)) { await dbDel("meetings", id); S.meetings = S.meetings.filter(m => m.id !== id); }
    }
    // meetings
    let pulled = 0;
    for (const f of files) {
      const mm = /^meeting-(.+)\.json$/.exec(f.name); if (!mm || (S.ws.deleted || []).includes(mm[1])) continue;
      const loc = S.meetings.find(m => m.id === mm[1]), ru = +(f.appProperties?.u || 0);
      if (!loc || ru > loc.updatedAt) {
        const remote = await (await gfetch(`${DRIVE}/${f.id}?alt=media`)).json();
        await dbPut("meetings", remote); pulled++;
        const i = S.meetings.findIndex(m => m.id === remote.id); if (i >= 0) S.meetings[i] = remote; else S.meetings.push(remote);
        meta.pushed[remote.id] = remote.updatedAt;
        if (S.cur?.id === remote.id && !S.editing) { S.cur = remote; renderMeeting(); }
      }
    }
    for (const m of S.meetings) {
      if ((meta.pushed[m.id] || 0) >= m.updatedAt) continue;
      const f = byName.get(`meeting-${m.id}.json`);
      if (f && +(f.appProperties?.u || 0) >= m.updatedAt) { meta.pushed[m.id] = m.updatedAt; continue; }
      await drivePut(`meeting-${m.id}.json`, syncable(m), f?.id); meta.pushed[m.id] = m.updatedAt;
    }
    await dbPut("kv", meta);
    if (pulled) { S.meetings.sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt); if (S.view === "home") renderHome(); renderTree(); }
    SY.state = "ok"; SY.last = Date.now(); SY.err = "";
  } catch (e) { SY.state = e.needAuth ? "auth" : "err"; SY.err = e.message; if (manual) toast("동기화 실패: " + e.message); }
  finally { SY.busy = false; renderMeters(); }
}
const SYNC_SET_KEYS = ["anthKey", "elKey", "balance", "balanceAt", "mode", "model", "autoMinutes", "companion", "privacy", "saveToScribe"];
function mergeLedger(a, b) { const seen = new Set(), out = []; for (const l of [...a, ...b]) { const k = l.at + l.model + l.out; if (!seen.has(k)) { seen.add(k); out.push(l); } } return out.sort((x, y) => x.at - y.at).slice(-400); }

/* ---------- YouTube: resumable upload that survives reloads, sleep and lost signal ---------- */
const CHUNK = 8 * 1024 * 1024; // multiple of 256 KiB
const upMgr = {
  list: [], running: null, xhr: null, wake: null,
  async load() { this.list = (await dbAll("uploads")).sort((a, b) => a.createdAt - b.createdAt); },
  async add(meeting, file) {
    const u = { id: uid(), meetingId: meeting.id, size: file.size, type: file.type || "video/mp4", title: meeting.title, sessionUri: "", offset: 0, state: "queued", err: "", createdAt: Date.now(), videoId: "" };
    this.list.push(u); await dbPut("uploads", u); renderMeters(); this.kick(); return u;
  },
  save(u) { return dbPut("uploads", u).catch(() => {}); },
  active() { return this.list.filter(u => u.state !== "done" && u.state !== "canceled"); },
  kick() { if (this.running) return; const next = this.active().find(u => !["error", "needfile"].includes(u.state) && (u.state !== "needauth" || gValid())); if (next) this.run(next); },
  async cancel(u) {
    u.state = "canceled"; await this.save(u); if (this.running === u) this.xhr?.abort();
    const m = S.meetings.find(x => x.id === u.meetingId); if (m) setStep(m, "youtube", "idle", 0, "취소됨");
    await maybeDropSource(u.meetingId); renderMeters();
  },
  async run(u) {
    const m = S.meetings.find(x => x.id === u.meetingId);
    if (!m) { u.state = "canceled"; await this.save(u); return this.kick(); }
    const src = await getSource(m.id);
    if (!src) { u.state = "needfile"; u.err = "원본 파일이 이 기기에 없어요 — 파일을 다시 선택하세요"; await this.save(u); setStep(m, "youtube", "err", null, "원본 파일 다시 선택 필요"); renderMeters(); return this.kick(); }
    this.running = u; u.state = "uploading"; u.err = ""; renderMeters();
    try { this.wake = await navigator.wakeLock?.request("screen"); } catch {}
    let tries = 0, needProbe = !!u.sessionUri; // after a reload YouTube may hold more than we last saved
    try {
      while (u.offset < u.size) {
        if (u.state === "canceled") return;
        if (!navigator.onLine) { u.state = "paused"; u.err = "오프라인 — 연결되면 이어서 올려요"; renderMeters(); await waitOnline(); u.state = "uploading"; }
        try {
          if (!u.sessionUri) await this.init(u, m);
          else if (needProbe) { await this.probe(u); needProbe = false; }
          if (u.offset >= u.size) break;
          await this.putChunk(u, src, m);
          tries = 0;
        } catch (e) {
          if (u.state === "canceled") return;
          if (e.needAuth) { u.state = "needauth"; u.err = "Google 연결이 만료됐어요 — 다시 연결하면 이어서 올려요"; await this.save(u); setStep(m, "youtube", "wait", null, "Google 다시 연결 필요"); renderMeters(); return; }
          if (e.expired) { u.sessionUri = ""; u.offset = 0; }
          needProbe = !!u.sessionUri;
          if (e.fatal) throw e;
          tries++; u.state = "paused"; u.err = e.message + ` — ${Math.min(60, 2 ** tries)}초 뒤 다시 시도`; await this.save(u); renderMeters();
          await sleep(Math.min(60, 2 ** tries) * 1000); u.state = "uploading";
        }
      }
      if (u.state !== "done") await this.finish(u, m);
    } catch (e) {
      u.state = "error"; u.err = e.message; await this.save(u); setStep(m, "youtube", "err", null, e.message);
    } finally {
      try { await this.wake?.release(); } catch {} this.wake = null;
      this.running = null; this.xhr = null; renderMeters(); setTimeout(() => this.kick(), 300);
    }
  },
  async init(u, m) {
    if ((m.duration || 0) > 15 * 60) {
      const c = await (await gfetch("https://www.googleapis.com/youtube/v3/channels?part=status&mine=true")).json().catch(() => ({}));
      const long = c.items?.[0]?.status?.longUploadsStatus;
      if (long && long !== "allowed") throw Object.assign(new Error("이 채널은 15분 넘는 영상을 아직 못 올려요 — youtube.com/verify 에서 전화번호 인증 후 '다시 올리기'"), { fatal: true, verify: true });
    }
    const pj = pjById(m.projectId), co = coById(m.companyId);
    const meta = { snippet: { title: `[${co?.name || "회의"}${pj ? " · " + pj.name : ""}] ${m.title} (${m.date})`.slice(0, 100), description: "TateMinutes meeting recording", categoryId: "22" },
      status: { privacyStatus: S.set.privacy || "unlisted", selfDeclaredMadeForKids: false } };
    const r = await gfetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(u.size), "X-Upload-Content-Type": u.type }, body: JSON.stringify(meta) });
    if (!r.ok) {
      const t = await r.text(); const quota = /quota/i.test(t);
      throw Object.assign(new Error(quota ? "오늘 YouTube 업로드 한도를 다 썼어요 (태평양시간 자정에 초기화)" : r.status === 403 && /youtubeSignupRequired|channel/i.test(t) ? "이 Google 계정에 YouTube 채널이 없어요 — youtube.com에서 채널을 먼저 만드세요" : "YouTube 업로드 시작 실패 (" + r.status + ")"), { fatal: quota || r.status === 403 });
    }
    u.sessionUri = r.headers.get("Location"); if (!u.sessionUri) throw Object.assign(new Error("업로드 주소를 받지 못했어요"), { fatal: true });
    u.offset = 0; ytQuotaAdd(); await this.save(u);
  },
  async probe(u) { // ask YouTube how much it already has
    const r = await this.send(u, null, `bytes */${u.size}`);
    this.readRange(u, r);
  },
  readRange(u, x) {
    if (x.status === 308) { const rg = x.getResponseHeader("Range"); u.offset = rg ? +rg.split("-")[1] + 1 : 0; return false; }
    if (x.status === 200 || x.status === 201) { u.offset = u.size; u.result = JSON.parse(x.responseText || "{}"); return true; }
    if (x.status === 404 || x.status === 410) throw Object.assign(new Error("업로드 세션이 만료돼서 처음부터 다시 올려요"), { expired: true });
    if (x.status === 401) throw Object.assign(new Error("auth"), { needAuth: true });
    throw new Error("YouTube 응답 " + x.status);
  },
  send(u, body, range, onProg) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest(); this.xhr = x;
      x.open("PUT", u.sessionUri);
      if (gValid()) x.setRequestHeader("Authorization", "Bearer " + GA.tok.token);
      x.setRequestHeader("Content-Range", range);
      if (onProg) x.upload.onprogress = e => onProg(e.loaded);
      x.onload = () => res(x); x.onerror = () => rej(new Error("네트워크 끊김")); x.onabort = () => rej(new Error("중단됨"));
      x.timeout = 180000; x.ontimeout = () => rej(new Error("시간 초과"));
      x.send(body);
    });
  },
  async putChunk(u, src, m) {
    const end = Math.min(u.size, u.offset + CHUNK);
    const x = await this.send(u, src.slice(u.offset, end), `bytes ${u.offset}-${end - 1}/${u.size}`, loaded => {
      const p = (u.offset + loaded) / u.size; u.live = p; setStepLive(m, "youtube", p, `${Math.round(p * 100)}% · ${fmtSize(u.offset + loaded)} / ${fmtSize(u.size)}`); renderMeters();
    });
    const done = this.readRange(u, x);
    await this.save(u);
    if (done) await this.finish(u, m);
  },
  async finish(u, m) {
    if (u.state === "done") return;
    if (!u.result) { await this.probe(u); }
    const v = u.result || {}; u.videoId = v.id; u.state = "done"; await this.save(u);
    let privacy = v.status?.privacyStatus || "";
    try { const r = await gfetch(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${v.id}`); const j = await r.json(); privacy = j.items?.[0]?.status?.privacyStatus || privacy; } catch {}
    m.youtube = { videoId: v.id, privacy, requested: S.set.privacy, at: Date.now(), processed: false };
    setTimeout(() => checkYouTube(m), 90000);
    const locked = S.set.privacy !== "private" && privacy === "private";
    setStep(m, "youtube", "done", 1, locked ? "올라감 · YouTube가 비공개로 잠금 (API 감사 전)" : "올라감 · " + (privacy === "unlisted" ? "일부 공개" : privacy));
    saveMeeting(m, true);
    notify("YouTube 업로드 완료", m.title);
    await maybeDropSource(m.id);
    if (S.cur?.id === m.id) renderPlayer();
  },
};
/* YouTube can still reject a video after the upload finished (e.g. "Processing abandoned — video is too long"). */
async function checkYouTube(m) {
  if (!m.youtube?.videoId || m.youtube.processed || !gValid()) return;
  try {
    const j = await (await gfetch(`https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=${m.youtube.videoId}`)).json();
    const it = j.items?.[0];
    if (!it) { if (m.steps.youtube.state === "done") { m.youtube = null; setStep(m, "youtube", "err", 0, "YouTube에서 영상이 사라졌어요 — 다시 올리기"); } return; }
    const us = it.status?.uploadStatus, pr = it.processingDetails?.processingStatus;
    if (us === "rejected" || us === "failed" || pr === "failed" || pr === "terminated") {
      const why = it.status?.rejectionReason || it.status?.failureReason || it.processingDetails?.processingFailureReason || "";
      const msg = /length|long/i.test(why) || pr === "terminated" ? "YouTube가 처리 중단 — 15분 넘는 영상은 채널 인증 필요 (youtube.com/verify)" : "YouTube 처리 실패" + (why ? " (" + why + ")" : "");
      m.youtube = { ...m.youtube, failed: true, reason: why }; setStep(m, "youtube", "err", 0, msg); saveMeeting(m, true);
      if (S.cur?.id === m.id) renderPlayer();
    } else if (us === "processed" || pr === "succeeded") { m.youtube.processed = true; saveMeeting(m); }
    else setTimeout(() => checkYouTube(m), 120000);
  } catch {}
}
function waitOnline() { return new Promise(r => { if (navigator.onLine) return r(); addEventListener("online", r, { once: true }); }); }
function setStepLive(m, k, p, msg) { const s = m.steps[k]; s.state = "run"; s.p = p; s.msg = msg; if (S.cur === m) renderSteps(); }
async function notify(title, body) {
  try {
    if (document.visibilityState === "visible" || !("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.getRegistration(); if (reg) reg.showNotification(title, { body, icon: "icons/icon-192.png" }); else new Notification(title, { body });
  } catch {}
}
addEventListener("online", () => { upMgr.kick(); scheduleSync(500); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { upMgr.kick(); resumeJobs(); if (Date.now() - SY.last > 30000) scheduleSync(500); } });

/* ---------- the original video: kept in IndexedDB until every step that needs it is done ---------- */
async function putSource(id, file) {
  try { await dbPut("blobs", { id: "src:" + id, file, name: file.name, type: file.type }); return true; }
  catch (e) { toast("원본을 기기에 저장하지 못했어요 (저장 공간). 업로드가 끝날 때까지 앱을 닫지 마세요."); return false; }
}
const memSources = {};
async function getSource(id) { if (memSources[id]) return memSources[id]; try { const r = await dbGet("blobs", "src:" + id); return r?.file || null; } catch { return null; } }
async function maybeDropSource(id) {
  if (S.set.keepLocal) return;
  const m = S.meetings.find(x => x.id === id); if (!m) return;
  const needs = ["frames", "audio", "youtube"].some(k => !["done", "idle"].includes(m.steps[k]?.state)) || upMgr.active().some(u => u.meetingId === id);
  if (needs) return;
  await dbDel("blobs", "src:" + id).catch(() => {});
}
</script>
