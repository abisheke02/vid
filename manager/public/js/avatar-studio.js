/**
 * ReelNex Avatar Studio — Client Logic
 * Vanilla JS. Connects to API: /api/avatar, /api/create-video, /api/progress/:id, /api/jobs
 */
"use strict";

// ══════════════════════════════════════════════════════════════
// STATE
// ══════════════════════════════════════════════════════════════
const S = {
  selectedAvatar: null,
  selectedVoice: null,
  bgColor: "#1a1a2e",
  avatars: [],
  voices: [],
  eventSource: null,
};

// ══════════════════════════════════════════════════════════════
// TOAST
// ══════════════════════════════════════════════════════════════
function toast(msg, type) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = "show " + (type || "");
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = ""; }, 3500);
}

// ══════════════════════════════════════════════════════════════
// LOAD AVATARS
// ══════════════════════════════════════════════════════════════
async function loadAvatars() {
  const grid = document.getElementById("avatar-grid");
  if (!grid) return;
  try {
    const r = await fetch("/api/avatars");
    if (r.ok) S.avatars = (await r.json()).avatars || [];
  } catch (e) { console.warn("loadAvatars:", e); }
  renderAvatarGrid();
}

function renderAvatarGrid() {
  const grid = document.getElementById("avatar-grid");
  if (!grid) return;
  let html = `<div class="photo-item upload-item" onclick="document.getElementById('avatar-file').click()">
    <svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
    <span>Upload</span>
  </div>`;
  (S.avatars || []).forEach(a => {
    const name = typeof a === "string" ? a : a.name || a.filename;
    const sel = S.selectedAvatar === name ? "selected" : "";
    const label = name.replace(/^\d+_/, "").replace(/\.[^.]+$/, "");
    const isVideo = /\.(mp4|mov|m4v|webm)$/i.test(name);
    const src = `/api/avatars-static/${encodeURIComponent(name)}`;
    // Video avatars (real head/body motion) get a muted, looping preview tile instead of an <img>.
    const media = isVideo
      ? `<video src="${src}#t=0.1" muted loop playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover"
              onmouseenter="this.play()" onmouseleave="this.pause()"></video>`
      : `<img src="${src}" alt="${label}" loading="lazy"
           onerror="this.style.display='none';this.parentNode.insertAdjacentHTML('beforeend','<span style=font-size:28px>🧑</span>')">`;
    html += `<div class="photo-item ${sel}" onclick="pickAvatar('${name}')" title="${name}${isVideo ? ' (video avatar)' : ''}">
      ${media}
      <span class="photo-name">${isVideo ? "🎬 " : ""}${label}</span>
    </div>`;
  });
  grid.innerHTML = html;
}

function pickAvatar(name) {
  S.selectedAvatar = S.selectedAvatar === name ? null : name;
  renderAvatarGrid();
}

async function uploadAvatar(input) {
  if (!input.files[0]) return;
  const fd = new FormData();
  fd.append("avatar", input.files[0]);
  try {
    const r = await fetch("/api/upload-avatar", { method: "POST", body: fd });
    const d = await r.json();
    if (d.success || d.filename) { toast("Avatar uploaded!", "success"); await loadAvatars(); if (d.filename) pickAvatar(d.filename); }
    else toast(d.error || "Upload failed", "error");
  } catch (e) { toast("Upload error", "error"); }
  input.value = "";
}

// ══════════════════════════════════════════════════════════════
// LOAD VOICES
// ══════════════════════════════════════════════════════════════
async function loadVoices() {
  const grid = document.getElementById("voice-grid");
  if (!grid) return;
  try {
    const r = await fetch("/api/voices");
    if (r.ok) S.voices = (await r.json()).voices || [];
  } catch (e) { console.warn("loadVoices:", e); }
  renderVoiceGrid();
  populateVoiceDropdown();
}

function renderVoiceGrid() {
  const grid = document.getElementById("voice-grid");
  if (!grid) return;
  let html = `<div class="photo-item upload-item" onclick="document.getElementById('voice-file').click()">
    <svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 1v11M12 18.5a6.5 6.5 0 006.5-6.5h-2A4.5 4.5 0 0112 16.5 4.5 4.5 0 017.5 12h-2A6.5 6.5 0 0012 18.5zM12 18.5V23"/></svg>
    <span>Upload</span>
  </div>`;
  (S.voices || []).forEach(v => {
    const name = typeof v === "string" ? v : v.name || v.filename;
    const sel = S.selectedVoice === name ? "selected" : "";
    const label = name.replace(/^\d+_/, "").replace(/\.[^.]+$/, "");
    html += `<div class="photo-item ${sel}" onclick="pickVoice('${name}')" title="${name}" style="font-size:26px">
      🎙️<span class="photo-name">${label}</span>
    </div>`;
  });
  grid.innerHTML = html;
}

function pickVoice(name) {
  S.selectedVoice = S.selectedVoice === name ? null : name;
  renderVoiceGrid();
  const sel = document.getElementById("voice-select");
  if (sel) sel.value = S.selectedVoice || "";
}

function populateVoiceDropdown() {
  const sel = document.getElementById("voice-select");
  if (!sel) return;
  let html = '<option value="">Auto-select</option>';
  (S.voices || []).forEach(v => {
    const name = typeof v === "string" ? v : v.name || v.filename;
    const label = name.replace(/^\d+_/, "").replace(/\.[^.]+$/, "");
    html += `<option value="${name}">${label}</option>`;
  });
  sel.innerHTML = html;
}

async function uploadVoice(input) {
  if (!input.files[0]) return;
  const fd = new FormData();
  fd.append("voice", input.files[0]);
  try {
    const r = await fetch("/api/upload-voice", { method: "POST", body: fd });
    const d = await r.json();
    if (d.success || d.filename) { toast("Voice uploaded!", "success"); await loadVoices(); if (d.filename) pickVoice(d.filename); }
    else toast(d.error || "Upload failed", "error");
  } catch (e) { toast("Upload error", "error"); }
  input.value = "";
}

// ══════════════════════════════════════════════════════════════
// COLOR PICKER
// ══════════════════════════════════════════════════════════════
function pickColor(el) {
  document.querySelectorAll(".color-swatch").forEach(s => s.classList.remove("selected"));
  el.classList.add("selected");
  S.bgColor = el.dataset.color;
}
function pickCustomColor(val) {
  document.querySelectorAll(".color-swatch").forEach(s => s.classList.remove("selected"));
  S.bgColor = val;
}

// ══════════════════════════════════════════════════════════════
// GENERATE AVATAR VIDEO — POST /api/avatar
// ══════════════════════════════════════════════════════════════
async function generateAvatar() {
  const script = document.getElementById("script-input")?.value?.trim();
  const lang = document.getElementById("lang-select")?.value || "ta";
  const voice = document.getElementById("voice-select")?.value || S.selectedVoice || "";
  const aspect = document.getElementById("aspect-select")?.value || "9:16";
  const speed = document.getElementById("speed-range")?.value || "1.0";

  if (!script) { toast("Enter a script first", "warning"); return; }

  const btn = document.getElementById("btn-generate");
  if (btn) btn.disabled = true;

  try {
    const r = await fetch("/api/avatar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        script, lang,
        avatar: S.selectedAvatar || "",
        voice: voice,
        background: S.bgColor,
        aspect,
        speed: parseFloat(speed),
      }),
    });
    const d = await r.json();
    if (!r.ok || !d.success) { toast(d.error || "Failed", "error"); if (btn) btn.disabled = false; return; }
    toast("Generation started!", "success");
    showProgress("gen");
    connectSSE(d.jobId, "gen");
  } catch (e) {
    toast("Network error", "error");
    if (btn) btn.disabled = false;
  }
}

// ══════════════════════════════════════════════════════════════
// CREATE VIDEO FROM PROMPT — POST /api/create-video
// ══════════════════════════════════════════════════════════════
async function createVideo() {
  const topic = document.getElementById("topic-input")?.value?.trim();
  const type = document.getElementById("type-select")?.value || "explainer";
  const lang = document.getElementById("cv-lang")?.value || "ta";
  const duration = parseInt(document.getElementById("duration-range")?.value || "60");
  const aspect = document.getElementById("cv-aspect")?.value || "9:16";

  if (!topic) { toast("Enter a topic first", "warning"); return; }

  const btn = document.getElementById("btn-create");
  if (btn) btn.disabled = true;

  try {
    const r = await fetch("/api/create-video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic, type, lang, duration, aspect,
        avatar: S.selectedAvatar || "",
        voice: S.selectedVoice || "",
        background: S.bgColor,
      }),
    });
    const d = await r.json();
    if (!r.ok || !d.success) { toast(d.error || "Failed", "error"); if (btn) btn.disabled = false; return; }
    toast("Video creation started!", "success");
    showProgress("cv");
    connectSSE(d.jobId, "cv");
  } catch (e) {
    toast("Network error", "error");
    if (btn) btn.disabled = false;
  }
}

// ══════════════════════════════════════════════════════════════
// SSE + POLLING
// ══════════════════════════════════════════════════════════════
function connectSSE(jobId, prefix) {
  if (S.eventSource) S.eventSource.close();
  const es = new EventSource(`/api/progress/${jobId}`);
  S.eventSource = es;

  es.onmessage = (ev) => {
    try { handleProgress(prefix, JSON.parse(ev.data)); } catch {}
  };
  es.onerror = () => { es.close(); S.eventSource = null; pollJob(jobId, prefix); };
}

function pollJob(jobId, prefix) {
  const iv = setInterval(async () => {
    try {
      const r = await fetch(`/api/avatar-jobs/${jobId}`);
      if (!r.ok) { clearInterval(iv); return; }
      const j = await r.json();
      handleProgress(prefix, { status: j.status, progress: j.progress, message: j.progressMessage, outputUrl: j.outputUrl });
      if (j.status === "completed" || j.status === "failed") clearInterval(iv);
    } catch { clearInterval(iv); }
  }, 2500);
}

// ══════════════════════════════════════════════════════════════
// PROGRESS UI
// ══════════════════════════════════════════════════════════════
function showProgress(prefix) {
  const sec = document.getElementById(`${prefix}-progress`);
  if (sec) sec.classList.add("active");
  const out = document.getElementById(`${prefix}-output`);
  if (out) out.classList.remove("active");
  const fill = document.getElementById(`${prefix}-fill`);
  if (fill) { fill.style.width = "0%"; fill.classList.remove("error"); }
}

function handleProgress(prefix, data) {
  const { status, progress, message, outputUrl } = data;
  const msgEl = document.getElementById(`${prefix}-msg`);
  const pctEl = document.getElementById(`${prefix}-pct`);
  const fillEl = document.getElementById(`${prefix}-fill`);

  if (msgEl && message) msgEl.textContent = message;
  if (pctEl && progress != null) pctEl.textContent = progress + "%";
  if (fillEl && progress != null) fillEl.style.width = progress + "%";

  // Update step badges based on progress
  updateSteps(prefix, progress, status);

  if (status === "completed") {
    if (fillEl) fillEl.style.width = "100%";
    if (pctEl) pctEl.textContent = "100%";
    if (msgEl) msgEl.textContent = "✅ Complete!";
    toast("Video ready!", "success");
    enableBtns();
    if (outputUrl) showOutput(prefix, outputUrl);
    loadJobs();
  }
  if (status === "failed") {
    if (fillEl) fillEl.classList.add("error");
    if (msgEl) msgEl.textContent = "❌ " + (message || "Failed");
    toast("Generation failed", "error");
    enableBtns();
    loadJobs();
  }
}

function updateSteps(prefix, pct, status) {
  const steps = document.querySelectorAll(`#${prefix}-progress .step`);
  if (!steps.length) return;
  const total = steps.length;
  // Steps start at the progress values the pipeline actually reports ([PROGRESS:n]) -- splitting 0-100
  // evenly marked the wrong step as failed (e.g. lip-sync failing at 25% showed "Text-to-Speech failed").
  //   Avatar page (4):  TTS 0 | Lip-sync 25 | Render 50 | Done 75
  //   Prompt page (5):  Script 0 | TTS 8 | Lip-sync 25 | Compositing 50 | Done 75
  const starts = total === 5 ? [0, 8, 25, 50, 75] : total === 4 ? [0, 25, 50, 75] : steps.length ? [...steps].map((_, i) => (100 * i) / total) : [];
  let current = 0;
  starts.forEach((t, i) => { if ((pct || 0) >= t) current = i; });
  const doneCount = status === "completed" ? total : current;

  steps.forEach((step, i) => {
    step.classList.remove("active", "done", "error");
    const badge = step.querySelector(".step-badge");
    if (status === "failed" && i === doneCount) {
      step.classList.add("error");
      if (badge) { badge.className = "step-badge badge-error"; badge.textContent = "Failed"; }
    } else if (i < doneCount) {
      step.classList.add("done");
      if (badge) { badge.className = "step-badge badge-done"; badge.textContent = "Done"; }
    } else if (i === doneCount && status !== "failed") {
      step.classList.add("active");
      if (badge) { badge.className = "step-badge badge-running"; badge.textContent = "Running"; }
    } else {
      if (badge) { badge.className = "step-badge badge-pending"; badge.textContent = "Pending"; }
    }
  });
}

function showOutput(prefix, url) {
  const sec = document.getElementById(`${prefix}-output`);
  if (!sec) return;
  sec.classList.add("active");
  const video = sec.querySelector("video");
  if (video) { video.src = url; video.load(); }
  const dl = sec.querySelector(".dl-link");
  if (dl) { dl.href = url; dl.download = url.split("/").pop(); }
}

function enableBtns() {
  document.querySelectorAll(".btn-primary:disabled").forEach(b => b.disabled = false);
}

// ══════════════════════════════════════════════════════════════
// JOB HISTORY
// ══════════════════════════════════════════════════════════════
async function loadJobs() {
  const list = document.getElementById("job-list");
  if (!list) return;
  try {
    // /api/avatar-jobs, not /api/jobs: server.js owns /api/jobs (reel-pipeline history).
    const r = await fetch("/api/avatar-jobs?limit=25");
    if (!r.ok) throw new Error();
    const data = await r.json();
    const jobs = Array.isArray(data) ? data : data.jobs || [];
    if (!jobs.length) { list.innerHTML = '<p style="color:var(--text-sec);font-size:13px">No jobs yet</p>'; return; }

    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    list.innerHTML = jobs.map(j => {
      const icon = j.type === "avatar" ? "🎭" : j.type === "create-video" ? "🎬" : "📹";
      const badge = j.status === "completed" ? "badge-completed" : j.status === "running" ? "badge-running2" : j.status === "failed" ? "badge-failed" : "badge-queued";
      const label = esc(j.label || j.type || "");
      const time = j.startedAt ? new Date(j.startedAt).toLocaleString() : "";
      const running = j.status === "running" ? ` · ${j.progress ?? 0}%` : "";
      const actions = j.status === "completed" && j.outputUrl
        ? `<button class="btn btn-sm" onclick="event.stopPropagation();playVideo('${j.outputUrl}')">▶ Play</button>
           <a class="btn btn-sm btn-ghost" href="${j.outputUrl}" download onclick="event.stopPropagation()">⬇</a>`
        : "";
      return `<div class="job-item" onclick="openJob('${j.id}')">
        <span class="job-icon">${icon}</span>
        <div class="job-info"><h4>${label}</h4><p>${time}${running}</p></div>
        ${actions}
        <span class="job-badge ${badge}">${j.status}</span>
      </div>`;
    }).join("");
  } catch {
    list.innerHTML = '<p style="color:var(--text-sec);font-size:13px">Could not load history</p>';
  }
}

async function openJob(id) {
  try {
    const r = await fetch(`/api/avatar-jobs/${id}`);
    if (!r.ok) return;
    const j = await r.json();
    if (j.status === "completed" && j.outputUrl) playVideo(j.outputUrl);
    else if (j.status === "failed") toast("Failed: " + String(j.error || j.progressMessage || "unknown error").split("\n").filter(Boolean).slice(-1)[0].slice(0, 200), "error");
    else toast(`${j.status} — ${j.progress ?? 0}% ${j.progressMessage ? "· " + String(j.progressMessage).slice(0, 80) : ""}`);
  } catch {}
}

// Video player overlay (Esc / click outside / ✕ to close)
function playVideo(url) {
  let ov = document.getElementById("player-overlay");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "player-overlay";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:9999;display:none;align-items:center;justify-content:center;padding:24px";
    ov.innerHTML = '<div style="max-width:min(92vw,520px);width:100%"><button id="player-close" style="display:block;margin:0 0 8px auto;border:0;border-radius:50%;width:32px;height:32px;font-size:16px;font-weight:700;cursor:pointer">✕</button><video id="player-video" controls autoplay style="width:100%;max-height:80vh;border-radius:10px;background:#000"></video></div>';
    document.body.appendChild(ov);
    const close = () => { const v = document.getElementById("player-video"); v.pause(); v.removeAttribute("src"); v.load(); ov.style.display = "none"; };
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.getElementById("player-close").addEventListener("click", close);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }
  document.getElementById("player-video").src = url;
  ov.style.display = "flex";
}

// ══════════════════════════════════════════════════════════════
// VIDEO TYPES LOADER
// ══════════════════════════════════════════════════════════════
async function loadVideoTypes() {
  const sel = document.getElementById("type-select");
  if (!sel) return;
  try {
    const r = await fetch("/api/video-types");
    if (!r.ok) return;
    const types = await r.json();
    sel.innerHTML = types.map(t => `<option value="${t.id}">${t.name} — ${t.description || ""}</option>`).join("");
  } catch {}
}

// ══════════════════════════════════════════════════════════════
// RANGE DISPLAY
// ══════════════════════════════════════════════════════════════
function initRanges() {
  document.querySelectorAll("[data-display]").forEach(input => {
    const target = document.getElementById(input.dataset.display);
    if (!target) return;
    const unit = input.dataset.unit || "";
    const update = () => { target.textContent = input.value + unit; };
    input.addEventListener("input", update);
    update();
  });
}

// ══════════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════════
document.addEventListener("DOMContentLoaded", () => {
  loadAvatars();
  loadVoices();
  loadVideoTypes();
  loadJobs();
  initRanges();
  // Refresh jobs every 30s
  setInterval(loadJobs, 30000);
});
