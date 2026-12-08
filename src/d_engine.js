<script>
/* =========================================================
   Engine: video → candidate screenshots, audio track, transcript, minutes
   ========================================================= */

/* ---------- video helpers ---------- */
function waitEv(el, ev, ms = 15000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { cleanup(); rej(new Error("영상이 응답하지 않아요 (" + ev + ")")); }, ms);
    const ok = () => { cleanup(); res(); }, bad = () => { cleanup(); rej(new Error("이 브라우저가 영상을 읽지 못해요")); };
    const cleanup = () => { clearTimeout(t); el.removeEventListener(ev, ok); el.removeEventListener("error", bad); };
    el.addEventListener(ev, ok); el.addEventListener("error", bad);
  });
}
async function openVideo(src) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto";
  const url = URL.createObjectURL(src); v.src = url; v._url = url;
  await waitEv(v, "loadedmetadata", 30000);
  if (!isFinite(v.duration) || !v.duration) { // MediaRecorder .webm files have no duration until you seek to the end
    v.currentTime = 1e7; await waitEv(v, "seeked", 20000).catch(() => {}); v.currentTime = 0; await waitEv(v, "seeked", 8000).catch(() => {});
  }
  try { await v.play(); v.pause(); } catch {} // iOS decodes frames only after a play()
  return v;
}
function closeVideo(v) { try { v.pause(); v.removeAttribute("src"); v.load(); URL.revokeObjectURL(v._url); } catch {} }
async function seekTo(v, t) {
  if (Math.abs(v.currentTime - t) < 0.01) return;
  const p = waitEv(v, "seeked", 8000); v.currentTime = t;
  await p.catch(() => {});
  if (v.requestVideoFrameCallback) await Promise.race([new Promise(r => v.requestVideoFrameCallback(() => r())), sleep(120)]);
}
function grab(v, maxW, q = 0.8) {
  const w = Math.min(maxW, v.videoWidth || maxW), h = Math.round(w * (v.videoHeight || 9) / (v.videoWidth || 16));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(v, 0, 0, w, h);
  return c.toDataURL("image/jpeg", q);
}
async function shrink(dataUrl, maxW, q = 0.72) {
  const img = new Image(); img.src = dataUrl; await img.decode();
  if (img.naturalWidth <= maxW) return dataUrl;
  const c = document.createElement("canvas"); c.width = maxW; c.height = Math.round(maxW * img.naturalHeight / img.naturalWidth);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", q);
}

/* ---------- 1. screen analysis: find moments where the screen changes, keep the settled frame ---------- */
async function detectFrames(m, src, onProg) {
  const v = await openVideo(src);
  try {
    const dur = v.duration; m.duration = m.duration || dur;
    const W = 96, H = 54, c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const gray = () => { ctx.drawImage(v, 0, 0, W, H); const d = ctx.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; return g; };
    const diff = (a, b) => { let s = 0, big = 0; for (let i = 0; i < a.length; i++) { const x = Math.abs(a[i] - b[i]); s += x; if (x > 40) big++; } return Math.max(s / a.length / 255, big / a.length * 0.6); };
    const step = Math.min(6, Math.max(1.5, dur / 900));
    const S_ = []; let prev = null;
    for (let t = Math.min(0.8, dur / 2); t < dur - 0.2; t += step) {
      await seekTo(v, t); const g = gray();
      S_.push({ t, g, d: prev ? diff(prev, g) : 1 }); prev = g;
      onProg(0.85 * t / dur, `${fmtTime(t)} / ${fmtTime(dur)}`);
    }
    const ds = S_.slice(1).map(s => s.d).sort((a, b) => a - b), med = ds[Math.floor(ds.length / 2)] || 0;
    const thr = Math.max(0.008, med * 6);
    // a change at i → take the first following sample that is stable again (slides finish animating, pages finish loading)
    const picks = [];
    for (let i = 0; i < S_.length; i++) {
      if (i && S_[i].d < thr) continue;
      let j = i; while (j + 1 < S_.length && j - i < 4 && S_[j + 1].d > thr * 0.5) j++;
      picks.push({ ...S_[j], score: i ? S_[i].d : 1 });
      i = j;
    }
    const kept = [];
    for (const p of picks) {
      const last = kept[kept.length - 1];
      if (last && (p.t - last.t < 5 || diff(last.g, p.g) < thr * 0.6)) { if (p.score > last.score && p.t - last.t < 5) kept[kept.length - 1] = p; continue; }
      kept.push(p);
    }
    // long stretches with no visible change still get one frame each (someone may be talking over a static slide)
    for (let i = 0; i + 1 < kept.length || (i === kept.length - 1 && dur - kept[i].t > 180); i++) {
      const a = kept[i].t, b = i + 1 < kept.length ? kept[i + 1].t : dur;
      if (b - a > 180) { const mid = S_.find(s => s.t >= (a + b) / 2); if (mid && mid.t < b - 5) { kept.splice(i + 1, 0, { ...mid, score: 0.001 }); } }
    }
    const MAX = 150;
    let list = kept;
    if (list.length > MAX) list = [list[0], ...list.slice(1).sort((a, b) => b.score - a.score).slice(0, MAX - 1)].sort((a, b) => a.t - b.t);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      await seekTo(v, list[i].t);
      out.push({ id: "F" + pad2(i + 1), t: Math.round(list[i].t * 10) / 10, data: grab(v, 1600, 0.82) });
      onProg(0.85 + 0.15 * (i + 1) / list.length, `캡처 ${i + 1}/${list.length}`);
    }
    if (out.length) m.thumb = await shrink(out[Math.min(1, out.length - 1)].data, 240, 0.6);
    return out;
  } finally { closeVideo(v); }
}
async function captureFromSource(id, t) {
  const src = await getSource(id); if (!src) return null;
  const v = await openVideo(src);
  try { await seekTo(v, Math.min(t, v.duration - 0.1)); return grab(v, 1920, 0.85); } finally { closeVideo(v); }
}

/* ---------- 2. audio: copy the audio track out of the video (no re-encoding) so phones upload MBs, not GBs ---------- */
const MB_URL = "https://cdn.jsdelivr.net/npm/mediabunny@1.66.0/dist/bundles/mediabunny.min.mjs";
async function extractAudio(src, onProg) {
  try {
    const MB = await import(MB_URL);
    const input = new MB.Input({ source: new MB.BlobSource(src), formats: MB.ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw Object.assign(new Error("이 영상에는 소리가 없어요 — 녹화할 때 마이크/시스템 오디오가 켜져 있었는지 확인하세요"), { fatal: true });
    const codec = track.codec;
    const fmt = codec === "aac" ? { f: new MB.Mp4OutputFormat(), ext: "m4a", type: "audio/mp4" }
      : codec === "opus" || codec === "vorbis" ? { f: new MB.OggOutputFormat(), ext: "ogg", type: "audio/ogg" }
      : codec === "mp3" ? { f: new MB.Mp3OutputFormat(), ext: "mp3", type: "audio/mpeg" } : null;
    if (!fmt) return { blob: src, name: src.name || "video", note: "원본 그대로 전송" };
    const output = new MB.Output({ format: fmt.f, target: new MB.BufferTarget() });
    const conv = await MB.Conversion.init({ input, output, video: { discard: true }, showWarnings: false });
    if (!conv.isValid) return { blob: src, name: src.name || "video", note: "원본 그대로 전송" };
    conv.onProgress = p => onProg(p);
    await conv.execute();
    const blob = new Blob([output.target.buffer], { type: fmt.type });
    return { blob, name: "audio." + fmt.ext, note: `${fmtSize(src.size)} → ${fmtSize(blob.size)}` };
  } catch (e) {
    if (e.fatal) throw e;
    console.warn("audio extract failed", e);
    return { blob: src, name: src.name || "video", note: "원본 그대로 전송" };
  }
}

/* ---------- 3. TateScribe transcription (same engine + settings as TateScribe) ---------- */
function parseTerms(str) { return [...new Set(String(str || "").split(/[\n,]+/).map(s => s.split("=")[0].trim()).filter(Boolean).map(s => s.replace(/[<>{}\[\]\\]/g, "").slice(0, 49)).filter(Boolean))]; }
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function applyFixesStr(s) {
  for (const f of tsSettings().fixes || []) {
    if (!f.from || !f.to) continue;
    const re = /^[A-Za-zÀ-ÿ0-9' .\-]+$/.test(f.from) ? new RegExp(`(?<![A-Za-zÀ-ÿ0-9])${escRe(f.from)}(?![A-Za-zÀ-ÿ0-9])`, "gi") : new RegExp(escRe(f.from), "g");
    s = s.replace(re, () => f.to);
  }
  return s;
}
function buildSegments(words, fallbackText) {
  const segs = []; let cur = null;
  const flush = () => { if (cur) { cur.text = applyFixesStr(cur.text.replace(/\s+/g, " ").trim()); if (cur.text) segs.push(cur); } cur = null; };
  for (const w of words || []) {
    if (w.type === "spacing") { if (cur) cur.text += w.text; continue; }
    const spk = w.speaker_id || "speaker_0", st = w.start ?? (cur ? cur.end : 0), en = w.end ?? st;
    if (cur) {
      const gap = st - cur.end, dur = cur.end - cur.start, sentenceEnd = /[.!?。？！…]["')\]]?$/.test(cur.text.trim());
      if (spk !== cur.speaker || gap > 1.6 || (dur > 18 && sentenceEnd) || dur > 45) flush();
    }
    if (!cur) cur = { id: uid(), speaker: spk, start: st, end: en, text: "", words: [], event: true };
    const piece = w.type === "audio_event" && !/^[(\[]/.test(w.text) ? `(${w.text})` : w.text;
    cur.text += piece; cur.end = Math.max(cur.end, en);
    cur.words.push({ t: piece, s: st, e: en, p: w.type === "audio_event" ? null : (w.logprob ?? null) });
    if (w.type !== "audio_event") cur.event = false;
  }
  flush();
  if (!segs.length && fallbackText) segs.push({ id: uid(), speaker: "speaker_0", start: 0, end: 0, text: fallbackText.trim(), words: [] });
  return segs;
}
function speakersFor(segs, old = {}) {
  const sp = { ...old }; let n = Object.keys(sp).length;
  for (const s of segs) if (!sp[s.speaker]) { sp[s.speaker] = { name: "Speaker " + (n + 1), c: n % 8 }; n++; }
  return sp;
}
function transcribe(audio, tpl, onProg) {
  const ts = tsSettings();
  const fd = new FormData();
  fd.append("model_id", "scribe_v2");
  fd.append("file", audio.blob, audio.name);
  fd.append("diarize", "true");
  fd.append("timestamps_granularity", "word");
  fd.append("tag_audio_events", ts.events === false ? "false" : "true");
  if (ts.clean) fd.append("no_verbatim", "true");
  if (ts.lang) fd.append("language_code", ts.lang);
  if (ts.speakers) fd.append("num_speakers", ts.speakers);
  const terms = parseTerms([ts.terms, (ts.fixes || []).map(f => f.to).join("\n"), tpl.glossary, tpl.attendees].join("\n")).slice(0, 1000);
  for (const k of terms) fd.append("keyterms", k);
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", "https://api.elevenlabs.io/v1/speech-to-text");
    x.setRequestHeader("xi-api-key", elKey());
    x.upload.onprogress = e => e.lengthComputable && onProg(0.6 * e.loaded / e.total, `업로드 ${Math.round(e.loaded / e.total * 100)}%`);
    x.upload.onload = () => onProg(0.6, "전사 중…");
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { try { resolve(JSON.parse(x.responseText)); } catch { reject(new Error("응답을 읽지 못했어요")); } return; }
      let msg = ""; try { const j = JSON.parse(x.responseText); msg = typeof j.detail === "string" ? j.detail : j.detail?.message || ""; } catch {}
      reject(new Error(x.status === 401 ? "ElevenLabs 키가 맞지 않아요 (설정 확인)" : x.status === 402 || /credit|quota/i.test(msg) ? "ElevenLabs 크레딧이 부족해요" : (msg || "전사 실패") + ` (${x.status})`));
    };
    x.onerror = () => reject(new Error("네트워크 오류 — 연결되면 다시 시도해요"));
    x.send(fd);
  });
}
/* Put the transcript into TateScribe's own library too (same origin → same IndexedDB). */
function saveToTateScribe(m, segsWithWords) {
  return new Promise(res => {
    try {
      const r = indexedDB.open("tatescribe", 1);
      r.onupgradeneeded = () => { const d = r.result; for (const s of ["docs", "media"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" }); };
      r.onsuccess = () => {
        const d = r.result, t = d.transaction("docs", "readwrite");
        t.objectStore("docs").put({ id: "tm-" + m.id, title: m.title + " (TateMinutes)", createdAt: m.createdAt, updatedAt: Date.now(), source: "file", duration: m.duration,
          language: m.transcript.language, segments: segsWithWords, speakers: m.transcript.speakers, hasMedia: false, diarized: true, list: null });
        t.oncomplete = () => { d.close(); res(true); }; t.onerror = () => { d.close(); res(false); };
      };
      r.onerror = () => res(false);
    } catch { res(false); }
  });
}
function listTateScribeDocs() {
  return new Promise(res => {
    try {
      const r = indexedDB.open("tatescribe", 1);
      r.onupgradeneeded = () => { const d = r.result; for (const s of ["docs", "media"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" }); };
      r.onsuccess = () => { const d = r.result, q = d.transaction("docs").objectStore("docs").getAll(); q.onsuccess = () => { d.close(); res((q.result || []).sort((a, b) => b.createdAt - a.createdAt)); }; q.onerror = () => { d.close(); res([]); }; };
      r.onerror = () => res([]);
    } catch { res([]); }
  });
}
const stripWords = segs => segs.map(({ words, ...s }) => s);

/* ---------- 4. minutes with Claude ---------- */
const spLabel = (m, id) => m.transcript?.speakers?.[id]?.name || id;
function transcriptText(m) {
  return (m.transcript?.segments || []).filter(s => !s.event).map(s => `[${fmtTime(s.start)}] ${spLabel(m, s.speaker)}: ${s.text}`).join("\n");
}
function buildPrompt(m, imgs, opts = {}) {
  const pj = pjById(m.projectId), tpl = effTpl(pj);
  const langRule = tpl.lang === "ko+en" ? "Write every section in Korean first, then the same content in English directly below it."
    : tpl.lang === "auto" ? "Write in the language most used in the meeting."
    : `Write the minutes in ${LANGS[tpl.lang] || tpl.lang}. Keep product names, proper nouns and technical terms as spoken.`;
  const shotRule = +tpl.shots > 0 ? `Use at most ${tpl.shots} images.` : "Use as many images as the explanation genuinely needs — no fixed number. Every image must earn its place; skip anything a reader would not miss.";
  const system = [
    `You write meeting minutes for ${tpl.company || "a company"}${tpl.project ? ", project \"" + tpl.project + "\"" : ""}. Every company and project has its own format; follow the template below exactly and do not add sections that are not in it (except a key-takeaways section first, as described under STRUCTURE).`,
    `LANGUAGE: ${langRule}`,
    `STYLE: ${tpl.tone}`,
    `STRUCTURE — the minutes read like a clean presentation, top-down (pyramid principle):
- If the template has no summary section, start minutes_markdown with "## 핵심 요약" (or "## Key Takeaways" in English): 3–5 bullets, the main conclusions and decisions of the whole meeting.
- Every "## " section is one slide. Its FIRST line is "> " followed by ONE sentence: the governing message of that section (the major premise, 대전제).
- Under it, "### " sub-headings are the supporting points (minor premises, 소전제). Under each, short bullets with the evidence: facts, numbers, who said what; at most one more nested level ("  - ").
- Bullets are one line each, parallel in wording. No paragraphs longer than two sentences. Prefer tables when comparing options, owners or dates.`,
    `HEADER FIELDS (fill each one in "header", key exactly as written; value "" when unknown):\n${tpl.header}`,
    `SECTIONS (each one is a "## " heading, in this order; the text after — is how to write it):\n${tpl.sections}`,
    `ACTION ITEMS: ${tpl.actions === "table" ? "a markdown table" : "a bullet list"}. Owners only if said in the meeting; otherwise "(미정)" / "TBD".`,
    `IMAGES (diagrams and screenshots): The recording is a screen share. Candidate frames F01… are attached with their times${imgs.some(i => i.id[0] === "M") ? ", plus materials M01… the user uploaded after the meeting (slides, documents, diagrams). Prefer an M image over a frame when it shows the same thing more clearly" : ""}. ${shotRule} Put {{SHOT:F07}} (or {{SHOT:M02}}) on its own line directly under the point it explains. Skip duplicates, blank screens, desktops, and anything showing private notifications. If the speakers point at something on screen at a moment no candidate shows, you may use {{SHOT:T754}} (seconds into the recording).
For every image you use, give in "screenshots": a short caption, and a crop box as fractions of the image (x, y, w, h from the top-left, 0–1) that keeps only the part that matters — the slide, chart, diagram or window region being discussed, without the meeting app's toolbars, participant tiles or desktop. Use 0,0,1,1 only when the whole image matters. Never crop away text the caption refers to.`,
    `TIMESTAMPS: After important points put the time from the transcript like [12:34] or [1:02:03] so readers can jump to the video.`,
    `ACCURACY: Use only what was said or shown. Transcription has errors — fix them using the glossary, the images and context. Mark anything unclear as (확인 필요) / (to confirm). Infer speaker names only when the conversation makes them clear, and return them in "speakers".`,
    tpl.glossary ? `GLOSSARY (correct spellings and meanings):\n${tpl.glossary}` : "",
    tpl.context ? `PROJECT CONTEXT:\n${tpl.context}` : "",
    tpl.instructions ? `EXTRA INSTRUCTIONS:\n${tpl.instructions}` : "",
    tpl.example ? `EXAMPLE OF THIS COMPANY'S MINUTES (copy its structure, tone and level of detail — not its content):\n<example>\n${tpl.example}\n</example>` : "",
  ].filter(Boolean).join("\n\n");
  const spk = Object.values(m.transcript?.speakers || {}).map(s => s.name).join(", ");
  const notes = (m.materials || []).filter(x => x.text).map(x => `--- ${x.name} ---\n${x.text}`).join("\n\n");
  const text = [
    `Meeting: ${m.title}`, `Date: ${m.date}`, m.location ? `Location / platform: ${m.location}` : "",
    `Known attendees: ${[m.attendees, tpl.attendees].filter(Boolean).join(", ") || "(not given)"}`, m.author ? `Prepared by: ${m.author}` : "",
    `Recording length: ${fmtTime(m.duration)}`, `Speaker labels in the transcript: ${spk}`,
    `\n<transcript>\n${transcriptText(m)}\n</transcript>`,
    notes ? `\n<materials_text>\n${notes}\n</materials_text>` : "",
    opts.mode === "revise" && m.minutes ? `\n<current_minutes>\n${m.minutes.md}\n</current_minutes>\nRevise the current minutes instead of starting over: keep what is already good, change what the instruction asks, and keep using the same image ids where they still fit.` : "",
    opts.instruction ? `\nINSTRUCTION FROM THE USER FOR THIS VERSION: ${opts.instruction}` : "",
    imgs.length ? `\n${imgs.length} images follow, each labelled with its id.` : "\nNo images are available for this meeting; do not use {{SHOT}} tokens.",
  ].filter(Boolean).join("\n");
  return { system, text, maxShots: +tpl.shots || 0 };
}
/* Structured output schema. Sonnet 5.5 refuses forced tool use, so the schema goes in output_config.format
   (every object needs additionalProperties:false, so the header is a list of key/value pairs). */
const KV = (a, b) => ({ type: "object", additionalProperties: false, required: [a, b], properties: { [a]: { type: "string" }, [b]: { type: "string" } } });
const MINUTES_SCHEMA = { type: "object", additionalProperties: false,
  required: ["title", "summary", "header", "minutes_markdown", "screenshots", "speakers"],
  properties: {
    title: { type: "string", description: "Document title" },
    summary: { type: "string", description: "One-line summary of the meeting" },
    header: { type: "array", description: "One entry per header field, key exactly as given", items: KV("key", "value") },
    minutes_markdown: { type: "string", description: "The minutes body in markdown, with {{SHOT:..}} lines and [mm:ss] timestamps" },
    screenshots: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "caption", "x", "y", "w", "h"],
      properties: { id: { type: "string" }, caption: { type: "string" }, x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" } } } },
    speakers: { type: "array", items: KV("label", "name") },
  } };
const MINUTES_TOOL = { input_schema: MINUTES_SCHEMA }; // used by the Claude-subscription package
/* Images Claude sees: candidate frames (this device) + uploaded materials (synced). */
async function aiImages(m, maxW, opts = {}) {
  const out = [];
  if (opts.frames !== false) {
    const rec = await dbGet("frames", m.id).catch(() => null);
    for (const f of rec?.list || []) out.push({ id: f.id, t: f.t, label: `${f.id} @ ${fmtTime(f.t)}`, data: await shrink(f.data, maxW, 0.74) });
  }
  if (opts.materials !== false) for (const x of (m.materials || []).filter(x => x.data)) out.push({ id: x.id, label: `${x.id} — ${x.name}${x.page ? " p." + x.page : ""}`, data: await shrink(x.data, maxW, 0.78), w: x.w, h: x.h });
  return out;
}
/* Rough cost before sending: ~0.6 tokens per transcript character (Korean/English mix, measured),
   images ≈ width×height/750 tokens, output grows with meeting length (incl. Claude's thinking). */
async function estimateCost(m, opts = {}) {
  const frames = opts.frames === false ? 0 : ((await dbGet("frames", m.id).catch(() => null))?.list?.length || 0);
  const mats = opts.materials === false ? [] : (m.materials || []).filter(x => x.data);
  const imgTok = frames * Math.ceil(1024 * 576 / 750) + mats.reduce((a, x) => a + Math.ceil(1024 * Math.min(1448, 1024 * (x.h || 768) / (x.w || 1024)) / 750), 0);
  const textChars = transcriptText(m).length + (m.materials || []).reduce((a, x) => a + (x.text || "").length, 0) + (opts.mode === "revise" ? (m.minutes?.md || "").length : 0);
  const inTok = Math.round(textChars * 0.6 + 2800 + imgTok);
  const outTok = Math.round(Math.min(28000, 3500 + (m.duration || 1800) / 60 * 120));
  const model = opts.model || S.set.model;
  return { inTok, outTok, images: frames + mats.length, cost: costOf(model, { input_tokens: inTok, output_tokens: outTok }), model };
}
async function callClaude(m, opts = {}) {
  if (!S.set.anthKey) { openSettings("Anthropic API 키를 넣거나 Claude 구독 모드로 바꾸세요."); throw new Error("API 키 없음"); }
  const imgs = await aiImages(m, 1024, opts);
  const p = buildPrompt(m, imgs, opts);
  const content = [{ type: "text", text: p.text }];
  for (const f of imgs) { content.push({ type: "text", text: f.label }); content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: f.data.split(",")[1] } }); }
  content.push({ type: "text", text: "Now write the minutes as JSON matching the schema." });
  const model = opts.model || S.set.model;
  const body = { model, max_tokens: 32000, system: p.system, messages: [{ role: "user", content }], output_config: { format: { type: "json_schema", schema: MINUTES_SCHEMA } } };
  let r, tries = 0;
  for (;;) {
    r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": S.set.anthKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify(body) });
    if ((r.status === 529 || r.status === 429 || r.status >= 500) && tries < 3) { tries++; await sleep(4000 * tries); continue; }
    break;
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.error?.message || "";
    throw new Error(r.status === 401 ? "Anthropic API 키가 맞지 않아요" : /credit balance/i.test(msg) ? "Anthropic 크레딧이 부족해요 — console.anthropic.com 에서 충전하세요" : `Claude API 오류 (${r.status}) ${msg}`);
  }
  const cost = recordUsage(model, j.usage || {}, m.id, opts.mode === "revise" ? "회의록 수정" : "회의록");
  if (j.stop_reason === "refusal") throw new Error("Claude가 이 내용으로는 회의록을 쓰지 않겠다고 했어요");
  if (j.stop_reason === "max_tokens") throw new Error("회의록이 너무 길어서 끝까지 못 썼어요 — 다시 생성하거나 Opus로 바꿔 보세요");
  const txt = (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  let result; try { result = JSON.parse(txt); } catch { throw new Error("Claude 응답을 읽지 못했어요 — 다시 시도하세요"); }
  return { result, model, cost, frames: imgs };
}
/* Crop a data URL to a box given in 0–1 fractions. */
async function cropImage(dataUrl, c, maxW = 1600) {
  if (!c || (c.x <= 0.01 && c.y <= 0.01 && c.w >= 0.98 && c.h >= 0.98)) return shrink(dataUrl, maxW, 0.84);
  const img = new Image(); img.src = dataUrl; await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight, cl = v => Math.max(0, Math.min(1, +v || 0));
  const x = cl(c.x) * W, y = cl(c.y) * H, w = Math.max(16, Math.min(W - x, cl(c.w) * W)), h = Math.max(16, Math.min(H - y, cl(c.h) * H));
  const s = Math.min(1, maxW / w), cv = document.createElement("canvas"); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
  cv.getContext("2d").drawImage(img, x, y, w, h, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.86);
}
/* The best original for an image id: full-res frame, uploaded material, or a fresh capture from the video. */
async function originalFor(m, id, t) {
  if (id[0] === "F") return (await dbGet("frames", m.id).catch(() => null))?.list?.find(x => x.id === id)?.data || null;
  if (id[0] === "M") return (m.materials || []).find(x => x.id === id)?.data || null;
  if (id[0] === "T") return captureFromSource(m.id, t).catch(() => null);
  return null;
}
const SHOT_RE = /\{\{\s*SHOT\s*:\s*([FTM][\d.]+)\s*\}\}/gi;
function keepVersion(m) {
  if (!m.minutes) return;
  m.versions = [{ minutes: m.minutes, shotIds: [...m.minutes.md.matchAll(SHOT_RE)].map(x => x[1].toUpperCase()) }, ...(m.versions || [])].slice(0, 5);
}
function pruneShots(m) {
  const used = new Set([m.minutes, ...(m.versions || []).map(v => v.minutes)].filter(Boolean).flatMap(x => [...x.md.matchAll(SHOT_RE)].map(y => y[1].toUpperCase())));
  for (const k of Object.keys(m.shots || {})) if (!used.has(k)) delete m.shots[k];
}
async function applyResult(m, r, frames, meta) {
  if (!r || typeof r.minutes_markdown !== "string") throw new Error("회의록 데이터 형식이 아니에요");
  const info = Object.fromEntries((r.screenshots || []).map(s => [String(s.id).trim().toUpperCase(), s]));
  const shots = { ...(m.shots || {}) };
  let md = r.minutes_markdown;
  for (const id of [...new Set([...md.matchAll(SHOT_RE)].map(x => x[1].toUpperCase()))]) {
    const s = info[id] || {}, crop = s.w ? { x: s.x, y: s.y, w: s.w, h: s.h } : null;
    let key = id, t = null;
    if (id[0] === "F") t = frames.find(x => x.id === id)?.t ?? null;
    if (id[0] === "T") { t = parseFloat(id.slice(1)); key = "T" + Math.round(t); }
    let orig = await originalFor(m, id, t);
    if (!orig && id[0] === "T" && frames.length) { const fr = frames.filter(f => f.t != null); if (fr.length) orig = fr.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a).data; }
    if (!orig) { const f = frames.find(x => x.id === id); orig = f?.data; }
    if (!orig) continue;
    shots[key] = { t, caption: s.caption || shots[key]?.caption || "", data: await cropImage(orig, crop), src: id[0] === "T" ? key : id, crop };
    if (key !== id) md = md.split(new RegExp(`\\{\\{\\s*SHOT\\s*:\\s*${escRe(id)}\\s*\\}\\}`, "gi")).join(`{{SHOT:${key}}}`);
  }
  md = md.replace(SHOT_RE, (_, id) => `{{SHOT:${id.toUpperCase()}}}`);
  for (const s of r.speakers || []) {
    const e = Object.entries(m.transcript?.speakers || {}).find(([id, v]) => v.name === s.label || id === s.label);
    if (e && /^Speaker \d+$/.test(e[1].name) && s.name && !/^Speaker/i.test(s.name)) e[1].name = s.name;
  }
  keepVersion(m);
  m.shots = shots;
  const header = Array.isArray(r.header) ? Object.fromEntries(r.header.filter(h => h && h.key).map(h => [h.key, h.value || ""])) : (r.header || {});
  m.minutes = { md, header, title: r.title || m.title, summary: r.summary || "", at: Date.now(), ...meta };
  pruneShots(m);
  if (!m.titleSet && r.title) m.title = r.title;
  setStep(m, "minutes", "done", 1, meta.model === "claude.ai" ? "Claude 구독으로 생성" : `${modelName(meta.model)} · ${fmtUSD(meta.cost || 0)}`);
  saveMeeting(m, true);
}
const modelName = id => ({ "claude-opus-5-5": "Opus 5.5", "claude-sonnet-5-5": "Sonnet 5.5", "claude-haiku-5-5": "Haiku 5.5" }[id] || id || "");

/* Claude subscription mode: package → claude.ai companion page → JSON back */
async function buildPackage(m, opts = {}) {
  const imgs = await aiImages(m, 960, opts);
  const p = buildPrompt(m, imgs, opts);
  return { kind: "tateminutes-package", v: 2, meetingId: m.id, title: m.title, date: m.date, system: p.system, text: p.text, maxShots: p.maxShots,
    frames: imgs.map(f => ({ id: f.id, t: f.t, label: f.label, data: f.data })), schema: MINUTES_TOOL.input_schema };
}

/* ---------- pipeline ---------- */
async function runPipeline(m, opts = {}) {
  if (S.jobs[m.id]) return; S.jobs[m.id] = true;
  const st = k => m.steps[k].state;
  try {
    for (const k of STEP_KEYS) if (st(k) === "run" && k !== "youtube") setStep(m, k, "idle", 0, "");
    const src = await getSource(m.id);
    const pj = pjById(m.projectId), tpl = effTpl(pj);
    if (st("frames") !== "done" && st("frames") !== "skip") {
      if (!src) setStep(m, "frames", "err", null, "원본 파일 다시 선택 필요");
      else {
        setStep(m, "frames", "run", 0, "영상 여는 중…");
        try {
          const list = await detectFrames(m, src, (p, msg) => setStepLive(m, "frames", p, msg));
          await dbPut("frames", { id: m.id, list });
          setStep(m, "frames", "done", 1, `후보 ${list.length}장`);
          if (S.cur?.id === m.id) renderPane();
        } catch (e) { setStep(m, "frames", "err", null, e.message); }
      }
    }
    if (st("transcribe") !== "done") {
      if (!elKey()) { setStep(m, "transcribe", "err", null, "ElevenLabs 키 필요 (설정)"); }
      else if (!src) { setStep(m, "audio", "err", null, "원본 파일 다시 선택 필요"); }
      else {
        let audio;
        try {
          setStep(m, "audio", "run", 0, "");
          audio = await extractAudio(src, p => setStepLive(m, "audio", p, Math.round(p * 100) + "%"));
          setStep(m, "audio", "done", 1, audio.note);
        } catch (e) { setStep(m, "audio", "err", null, e.message); throw e; }
        setStep(m, "transcribe", "run", 0, "");
        const t0 = Date.now(); const tick = setInterval(() => { if (m.steps.transcribe.p >= 0.6) setStepLive(m, "transcribe", 0.6 + 0.35 * (1 - Math.exp(-(Date.now() - t0) / 90000)), `전사 중… ${Math.round((Date.now() - t0) / 1000)}초`); }, 1000);
        try {
          const r = await transcribe(audio, tpl, (p, msg) => setStepLive(m, "transcribe", p, msg));
          const segs = buildSegments(r.words, r.text);
          const speakers = speakersFor(segs, m.transcript?.speakers);
          m.transcript = { segments: stripWords(segs), speakers, language: r.language_code || "" };
          m.duration = m.duration || r.audio_duration_secs || 0;
          setStep(m, "transcribe", "done", 1, `${segs.length}개 구간 · ${(r.language_code || "").toUpperCase()}`);
          if (S.set.saveToScribe) saveToTateScribe(m, segs);
          refreshEL(true);
          if (S.cur?.id === m.id) renderPane();
        } catch (e) { setStep(m, "transcribe", "err", null, e.message); }
        finally { clearInterval(tick); }
      }
    }
    if (st("transcribe") === "done" && st("minutes") !== "done") {
      if (S.set.mode === "api" && S.set.autoMinutes && S.set.anthKey && !opts.noAI) await generateMinutes(m);
      else setStep(m, "minutes", "wait", 0, S.set.mode === "claude" ? "Claude 구독으로 만들기 대기" : "생성 버튼을 누르세요");
    }
  } catch (e) { console.error(e); }
  finally { delete S.jobs[m.id]; await maybeDropSource(m.id); if (S.cur?.id === m.id) { renderSteps(); renderPane(); renderDoc(); } }
}
async function generateMinutes(m, opts = {}) {
  if (S.gen?.[m.id]) return;
  S.gen = { ...(S.gen || {}), [m.id]: Date.now() };
  setStep(m, "minutes", "run", 0.1, opts.mode === "revise" ? "Claude가 고치는 중…" : "Claude가 쓰는 중…");
  if (S.cur?.id === m.id) { S.editing = false; renderDoc(); }
  try {
    const { result, model, cost, frames } = await callClaude(m, opts);
    await applyResult(m, result, frames, { model, cost, mode: opts.mode || "new", instruction: opts.instruction || "" });
    notify("회의록 완성", m.title);
  } catch (e) { setStep(m, "minutes", m.minutes ? "done" : "err", null, e.message); toast(e.message); }
  finally { delete S.gen[m.id]; if (S.cur?.id === m.id) { const tt = $("#mTitle"); if (tt) tt.textContent = m.title; renderSteps(); renderPane(); renderDoc(); } if (S.view === "home") renderHome(); }
}
async function resumeJobs() {
  for (const m of S.meetings) {
    if (S.jobs[m.id] || !m.auto) continue;
    const pending = ["frames", "transcribe"].some(k => !["done", "skip"].includes(m.steps[k]?.state) && m.steps[k]?.state !== "err");
    if (pending && await getSource(m.id)) runPipeline(m);
  }
}
</script>
