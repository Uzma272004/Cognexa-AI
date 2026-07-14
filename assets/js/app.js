(() => {
  "use strict";

  /* ============ CONFIG ============ */
  const OLLAMA_URL = "http://localhost:11434";
  const STORAGE_KEY = "Cognexa_sessions_v4";
  const THEME_KEY = "Cognexa_theme";
  const MAX_ATTACH_CHARS = 6000;

  /* ============ STATE ============ */
  let sessions = [];        // [{id,title,messages,updated,pinned,systemPrompt,temperature}]
  let currentId = null;
  let abortCtrl = null;
  let isGenerating = false;
  let msgSeq = 1;
  let pendingAttachment = null;
  let editingId = null;

  /* ============ DOM ============ */
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const chatInner = $("chat-inner");
  const chatArea = $("chat-area");
  const sessionList = $("session-list");
  const sessionSearch = $("session-search");
  const modelSelect = $("model-select");
  const userInput = $("user-input");
  const sendBtn = $("send-btn");
  const stopBtn = $("stop-btn");
  const micBtn = $("mic-btn");
  const attachBtn = $("attach-btn");
  const attachFile = $("attach-file");
  const attachHolder = $("attach-chip-holder");
  const ledDot = $("led-dot");
  const connText = $("conn-text");
  const connChip = $("conn-chip");
  const offlineBanner = $("offline-banner");
  const autospeakToggle = $("autospeak-toggle");
  const themeBtn = $("theme-btn");
  const hamburger = $("hamburger");
  const toastStack = $("toast-stack");
  const meterCanvas = $("meter");
  const meterCtx = meterCanvas.getContext("2d");
  const charCount = $("char-count");

  marked.setOptions({ breaks: true });

  /* ============ TOASTS ============ */
  function toast(msg, type = "info") {
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " error" : "");
    el.textContent = msg;
    toastStack.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = ".3s"; setTimeout(() => el.remove(), 300); }, 4200);
  }

  /* ============ CONFIRM MODAL ============ */
  const modalBackdrop = $("modal-backdrop");
  function confirmModal(title, body) {
    return new Promise((resolve) => {
      $("modal-title").textContent = title;
      $("modal-body").textContent = body;
      modalBackdrop.classList.add("show");
      const cleanup = (result) => {
        modalBackdrop.classList.remove("show");
        $("modal-confirm").onclick = null;
        $("modal-cancel").onclick = null;
        resolve(result);
      };
      $("modal-confirm").onclick = () => cleanup(true);
      $("modal-cancel").onclick = () => cleanup(false);
    });
  }

  /* ============ SETTINGS DRAWER ============ */
  const settingsBackdrop = $("settings-backdrop");
  const systemPromptInput = $("system-prompt-input");
  const tempInput = $("temp-input");
  const tempVal = $("temp-val");
  tempInput.addEventListener("input", () => tempVal.textContent = tempInput.value);
  $("settings-btn").onclick = () => {
    const s = getCurrent();
    systemPromptInput.value = s.systemPrompt || "";
    tempInput.value = s.temperature ?? 0.7;
    tempVal.textContent = tempInput.value;
    settingsBackdrop.classList.add("show");
  };
  $("settings-cancel").onclick = () => settingsBackdrop.classList.remove("show");
  $("settings-save").onclick = () => {
    const s = getCurrent();
    s.systemPrompt = systemPromptInput.value.trim();
    s.temperature = parseFloat(tempInput.value);
    persist();
    settingsBackdrop.classList.remove("show");
    toast("Session settings saved");
  };

  /* ============ PERSISTENCE ============ */
  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions, currentId }));
  }
  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        sessions = data.sessions || [];
        currentId = data.currentId || null;
      } else {
        // migrate from earlier version's storage key, if present
        const old = localStorage.getItem("Cognexa_sessions_v3");
        if (old) {
          const data = JSON.parse(old);
          sessions = data.sessions || [];
          currentId = data.currentId || null;
        }
      }
    } catch (e) { console.error("Failed to load sessions", e); }
    if (sessions.length === 0) createSession(false);
    if (!currentId || !sessions.find(s => s.id === currentId)) currentId = sessions[0].id;
  }

  function createSession(persistNow = true) {
    const s = { id: "s_" + Date.now() + "_" + Math.floor(Math.random()*1000), title: "New session", messages: [], updated: Date.now(), pinned: false, systemPrompt: "", temperature: 0.7 };
    sessions.unshift(s);
    currentId = s.id;
    if (persistNow) persist();
    return s;
  }
  function getCurrent() { return sessions.find(s => s.id === currentId); }

  /* ============ RENDER: SESSIONS ============ */
  function dateGroupLabel(ts) {
    const d = new Date(ts), now = new Date();
    const startOf = (dt) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (diffDays <= 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays <= 7) return "This week";
    return "Earlier";
  }

  function renderSessions() {
    const query = sessionSearch.value.trim().toLowerCase();
    sessionList.innerHTML = "";
    let filtered = sessions.filter(s => !query || s.title.toLowerCase().includes(query));
    if (!filtered.length) {
      sessionList.innerHTML = `<div style="padding:14px 8px;font-size:12px;color:var(--muted);">No sessions match “${escapeHtml(query)}”.</div>`;
      return;
    }
    const pinned = filtered.filter(s => s.pinned).sort((a, b) => b.updated - a.updated);
    const rest = filtered.filter(s => !s.pinned).sort((a, b) => b.updated - a.updated);

    const groups = [];
    if (pinned.length) groups.push(["Pinned", pinned]);
    const buckets = {};
    for (const s of rest) {
      const label = dateGroupLabel(s.updated);
      (buckets[label] = buckets[label] || []).push(s);
    }
    for (const label of ["Today", "Yesterday", "This week", "Earlier"]) {
      if (buckets[label]) groups.push([label, buckets[label]]);
    }

    for (const [label, items] of groups) {
      const gl = document.createElement("div");
      gl.className = "group-label";
      gl.textContent = label;
      sessionList.appendChild(gl);
      for (const s of items) sessionList.appendChild(buildSessionItem(s));
    }
  }

  function buildSessionItem(s) {
    const item = document.createElement("div");
    item.className = "session-item" + (s.id === currentId ? " active" : "");

    const titleSpan = document.createElement("span");
    titleSpan.className = "session-title";
    titleSpan.textContent = s.title;
    titleSpan.title = "Click to open · double-click to rename";
    titleSpan.onclick = () => switchSession(s.id);
    titleSpan.ondblclick = (e) => { e.stopPropagation(); startRename(item, s); };

    const pinBtn = document.createElement("button");
    pinBtn.className = "session-meta-btn" + (s.pinned ? " pinned" : "");
    pinBtn.title = s.pinned ? "Unpin" : "Pin to top";
    pinBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M5 9l7-7 7 7-3 1-1 5H9L8 10z"/></svg>`;
    pinBtn.onclick = (e) => { e.stopPropagation(); s.pinned = !s.pinned; persist(); renderSessions(); };

    const delBtn = document.createElement("button");
    delBtn.className = "session-meta-btn danger-hover";
    delBtn.title = "Delete";
    delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M9 6V4h6v2m1 0-1 14H8L7 6"/></svg>`;
    delBtn.onclick = async (e) => {
      e.stopPropagation();
      const ok = await confirmModal("Delete session?", `"${s.title}" will be permanently removed.`);
      if (ok) deleteSession(s.id);
    };

    item.appendChild(titleSpan);
    item.appendChild(pinBtn);
    item.appendChild(delBtn);
    return item;
  }

  function startRename(item, s) {
    const input = document.createElement("input");
    input.className = "session-title-input";
    input.value = s.title;
    const oldSpan = item.querySelector(".session-title");
    item.replaceChild(input, oldSpan);
    input.focus();
    input.select();
    const commit = () => {
      const v = input.value.trim();
      if (v) s.title = v;
      persist();
      renderSessions();
    };
    input.onblur = commit;
    input.onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); input.blur(); }
      if (e.key === "Escape") { e.preventDefault(); renderSessions(); }
    };
  }

  function switchSession(id) {
    if (id === currentId) { if (window.innerWidth <= 820) app.classList.remove("sidebar-open"); return; }
    currentId = id;
    editingId = null;
    renderSessions();
    renderMessages();
    persist();
    if (window.innerWidth <= 820) app.classList.remove("sidebar-open");
  }

  function deleteSession(id) {
    sessions = sessions.filter(s => s.id !== id);
    if (sessions.length === 0) createSession(false);
    if (currentId === id) currentId = sessions[0].id;
    renderSessions();
    renderMessages();
    persist();
  }

  sessionSearch.addEventListener("input", renderSessions);

  /* ============ RENDER: MESSAGES ============ */
  const EMPTY_STATE_HTML = `
    <div class="empty-state">
      <div class="empty-mark"></div>
      <h1>Cognexa is listening</h1>
      <p>Every message stays on this machine — routed straight to your local Ollama daemon, no cloud round-trip.</p>
      <div class="chips">
        <button class="chip" data-prompt="Explain how transformers work, plainly.">Explain a concept</button>
        <button class="chip" data-prompt="Write a Python function that reverses a linked list.">Write some code</button>
        <button class="chip" data-prompt="Summarize the plot of a story I'll paste in next.">Summarize text</button>
        <button class="chip" data-prompt="Brainstorm five names for a local-first note app.">Brainstorm ideas</button>
      </div>
    </div>`;

  function renderMessages() {
    const s = getCurrent();
    chatInner.innerHTML = "";
    if (!s.messages.length) {
      chatInner.innerHTML = EMPTY_STATE_HTML;
      chatInner.querySelectorAll(".chip").forEach(chip => {
        chip.onclick = () => { userInput.value = chip.dataset.prompt; userInput.focus(); autoGrow(); updateCharCount(); };
      });
      return;
    }
    for (const m of s.messages) chatInner.appendChild(buildMessageEl(m));
    highlightAndWireCode();
    scrollToBottom();
  }

  function buildMessageEl(m) {
    const wrap = document.createElement("div");
    wrap.className = "msg " + m.role;
    wrap.dataset.id = m.id;

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = m.role === "user" ? "you" : "ai";

    const col = document.createElement("div");
    col.className = "msg-col";

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const imgHtml = (m.images && m.images.length)
      ? `<div class="msg-images">${m.images.map(b64 => `<img src="data:image/png;base64,${b64}" alt="attached image" style="max-width:220px;max-height:220px;border-radius:8px;display:block;margin-bottom:8px;">`).join("")}</div>`
      : "";
    bubble.innerHTML = imgHtml + (m.role === "assistant" ? renderMarkdown(m.content) : escapeHtml(m.content));

    const tools = document.createElement("div");
    tools.className = "msg-tools";
    tools.innerHTML = `
      <button class="tool-btn" data-action="copy" title="Copy">
        <svg viewBox="0 0 24 24" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V4h12" fill="none"/></svg>
      </button>
      ${m.role === "user" ? `<button class="tool-btn" data-action="edit" title="Edit & resend">
        <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
      </button>` : `<button class="tool-btn" data-action="speak" title="Read aloud">
        <svg viewBox="0 0 24 24" stroke-width="2"><path d="M4 9v6h4l5 5V4L8 9H4z"/><path d="M17 8a5 5 0 0 1 0 8"/></svg>
      </button>
      <button class="tool-btn" data-action="regen" title="Regenerate">
        <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M20.49 9A9 9 0 0 0 5.6 5.6L1 10m22 4-4.6 4.4A9 9 0 0 1 3.51 15"/></svg>
      </button>`}
      <button class="tool-btn" data-action="delete" title="Delete">
        <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M9 6V4h6v2m1 0-1 14H8L7 6"/></svg>
      </button>
      <span class="msg-time">${formatTime(m.ts)}</span>
    `;
    tools.querySelectorAll(".tool-btn").forEach(btn => {
      btn.onclick = () => handleMsgAction(btn.dataset.action, m.id, wrap);
    });

    col.appendChild(bubble);
    col.appendChild(tools);
    wrap.appendChild(avatar);
    wrap.appendChild(col);
    return wrap;
  }

  function handleMsgAction(action, id, wrapEl) {
    const s = getCurrent();
    const m = s.messages.find(x => x.id === id);
    if (!m) return;
    if (action === "copy") {
      navigator.clipboard.writeText(m.content);
      toast("Copied to clipboard");
    } else if (action === "speak") {
      speakText(m.content);
    } else if (action === "delete") {
      s.messages = s.messages.filter(x => x.id !== id);
      persist();
      renderMessages();
    } else if (action === "regen") {
      const idx = s.messages.findIndex(x => x.id === id);
      const priorUser = [...s.messages.slice(0, idx)].reverse().find(x => x.role === "user");
      if (!priorUser) return;
      s.messages = s.messages.filter(x => x.id !== id);
      persist();
      renderMessages();
      streamAssistantReply();
    } else if (action === "edit") {
      startEditMessage(wrapEl, m);
    }
  }

  function startEditMessage(wrapEl, m) {
    if (isGenerating) { toast("Wait for the current response to finish first.", "error"); return; }
    editingId = m.id;
    const col = wrapEl.querySelector(".msg-col");
    const bubble = wrapEl.querySelector(".bubble");
    const tools = wrapEl.querySelector(".msg-tools");
    bubble.style.display = "none";
    tools.style.display = "none";
    const box = document.createElement("div");
    box.className = "edit-box";
    box.innerHTML = `<textarea>${escapeHtml(m.content)}</textarea>
      <div class="edit-actions">
        <button class="cancel">Cancel</button>
        <button class="save">Save &amp; resend</button>
      </div>`;
    col.insertBefore(box, tools);
    const ta = box.querySelector("textarea");
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
    ta.focus();
    box.querySelector(".cancel").onclick = () => { editingId = null; renderMessages(); };
    box.querySelector(".save").onclick = () => {
      const newText = ta.value.trim();
      if (!newText) { toast("Message can't be empty", "error"); return; }
      const s = getCurrent();
      const idx = s.messages.findIndex(x => x.id === m.id);
      m.content = newText;
      s.messages = s.messages.slice(0, idx + 1); // drop everything after — conversation branches from here
      editingId = null;
      persist();
      renderMessages();
      streamAssistantReply();
    };
  }

  function renderMarkdown(content) {
    return marked.parse(content || "");
  }

  function highlightAndWireCode() {
    chatInner.querySelectorAll(".bubble pre code").forEach(block => {
      if (block.dataset.wired) return;
      hljs.highlightElement(block);
      const pre = block.parentElement;
      const lang = (block.className.match(/language-(\w+)/) || [, "text"])[1];
      const holder = document.createElement("div");
      holder.className = "code-block";
      const head = document.createElement("div");
      head.className = "code-block-head";
      head.innerHTML = `<span>${lang}</span><button class="code-copy-btn"><svg viewBox="0 0 24 24" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V4h12" fill="none"/></svg>copy</button>`;
      pre.parentNode.insertBefore(holder, pre);
      holder.appendChild(head);
      holder.appendChild(pre);
      head.querySelector(".code-copy-btn").onclick = () => {
        navigator.clipboard.writeText(block.textContent);
        toast("Code copied");
      };
      block.dataset.wired = "1";
    });
  }

  function scrollToBottom() { chatArea.scrollTop = chatArea.scrollHeight; }
  function formatTime(ts) { const d = new Date(ts); return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
  function escapeHtml(str) {
    return (str || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ============ SENDING / STREAMING ============ */
  function addMessage(role, content, images) {
    const s = getCurrent();
    const m = { id: "m_" + (msgSeq++) + "_" + Date.now(), role, content, ts: Date.now() };
    if (images && images.length) m.images = images;
    s.messages.push(m);
    s.updated = Date.now();
    if (s.title === "New session" && role === "user") {
      s.title = content.slice(0, 32) + (content.length > 32 ? "…" : "");
    }
    persist();
    renderSessions();
    return m;
  }

  async function sendMessage() {
    let text = userInput.value.trim();
    if ((!text && !pendingAttachment) || isGenerating) return;
    let images = null;
    if (pendingAttachment) {
      if (pendingAttachment.isImage) {
        images = [pendingAttachment.base64];
        text = text || "What's in this image?";
      } else {
        text = `Attached file: ${pendingAttachment.name}\n\n\`\`\`\n${pendingAttachment.content}\n\`\`\`\n\n${text || "What can you tell me about this file?"}`;
      }
      clearAttachment();
    }
    userInput.value = "";
    autoGrow();
    updateCharCount();
    if (getCurrent().messages.length === 0) chatInner.innerHTML = "";
    addMessage("user", text, images);
    renderMessages();
    await streamAssistantReply();
  }

  async function streamAssistantReply() {
    const s = getCurrent();
    const apiMessages = s.messages.map(m => {
      const obj = { role: m.role, content: m.content };
      if (m.images && m.images.length) obj.images = m.images;
      return obj;
    });
    if (s.systemPrompt && s.systemPrompt.trim()) {
      apiMessages.unshift({ role: "system", content: s.systemPrompt.trim() });
    }
    const model = modelSelect.value;
    if (!model || model.startsWith("⚠") || model === "loading…" || model === "no models pulled") {
      toast("No model available — check that Ollama is running and a model is pulled.", "error");
      return;
    }

    const assistantMsg = { id: "m_" + (msgSeq++) + "_" + Date.now(), role: "assistant", content: "", ts: Date.now() };
    s.messages.push(assistantMsg);
    const el = buildMessageEl(assistantMsg);
    chatInner.appendChild(el);
    const bubble = el.querySelector(".bubble");
    bubble.innerHTML = '<span class="typing-cursor"></span>';
    scrollToBottom();

    isGenerating = true;
    setGeneratingUI(true);
    startMeterThinking();
    abortCtrl = new AbortController();

    let raf = null;
    const scheduleRender = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        bubble.innerHTML = renderMarkdown(assistantMsg.content) + '<span class="typing-cursor"></span>';
        scrollToBottom();
        raf = null;
      });
    };

    try {
      const res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: apiMessages, stream: true, options: { temperature: s.temperature ?? 0.7 } }),
        signal: abortCtrl.signal
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson && errJson.error) detail = errJson.error;
        } catch (e) { /* body wasn't JSON, keep the status code */ }
        const httpErr = new Error(detail);
        httpErr.isHttpError = true;
        httpErr.status = res.status;
        throw httpErr;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const json = JSON.parse(line);
            if (json.message && json.message.content) {
              assistantMsg.content += json.message.content;
              scheduleRender();
            }
          } catch (e) { /* ignore partial line */ }
        }
      }
      bubble.innerHTML = renderMarkdown(assistantMsg.content || "*No response.*");
      highlightAndWireCode();
      if (autospeakToggle.checked) speakText(assistantMsg.content);
    } catch (err) {
      if (err.name === "AbortError") {
        assistantMsg.content += "\n\n*(stopped)*";
        bubble.innerHTML = renderMarkdown(assistantMsg.content);
      } else if (err.isHttpError) {
        assistantMsg.content = `**Ollama rejected this request** (HTTP ${err.status}).\n\nOllama is running and reachable — this isn't a "can't connect" problem. The daemon's own error was:\n\n\`\`\`\n${err.message}\n\`\`\`\n\nCommon causes: the selected model (\`${model}\`) doesn't support the request (e.g. an image sent to a text-only model), or the attached image was in a format the vision backend can't decode (this app now converts attachments to PNG automatically to avoid that).`;
        bubble.innerHTML = renderMarkdown(assistantMsg.content);
        highlightAndWireCode();
        toast("Ollama rejected the request — see message for details", "error");
      } else {
        assistantMsg.content = `**Can't reach Ollama.**\n\nMake sure the daemon is running on \`:11434\`:\n\n\`\`\`\nollama serve\nollama pull ${model}\n\`\`\`\n\nDetails: \`${err.message}\``;
        bubble.innerHTML = renderMarkdown(assistantMsg.content);
        highlightAndWireCode();
        toast("Ollama connection failed", "error");
        refreshConnection();
      }
    } finally {
      isGenerating = false;
      setGeneratingUI(false);
      stopMeter();
      s.updated = Date.now();
      persist();
      renderSessions();
      const tools = el.querySelector(".msg-tools");
      if (tools) {
        const timeSpan = tools.querySelector(".msg-time");
        if (timeSpan) timeSpan.textContent = formatTime(assistantMsg.ts);
      }
      scrollToBottom();
    }
  }

  function setGeneratingUI(active) {
    sendBtn.hidden = active;
    stopBtn.hidden = !active;
  }
  stopBtn.onclick = () => { if (abortCtrl) abortCtrl.abort(); };

  /* ============ MODEL LIST + CONNECTION ============ */
  async function refreshConnection() {
    setLed("checking", "checking ollama…");
    try {
      const res = await fetch(`${OLLAMA_URL}/api/tags`);
      if (!res.ok) throw new Error("bad status");
      const data = await res.json();
      setLed("online", "ollama online");
      offlineBanner.classList.remove("show");
      const prevValue = modelSelect.value;
      if (data.models && data.models.length) {
        modelSelect.innerHTML = data.models.map(m => `<option value="${m.name}">${m.name}</option>`).join("");
        if (data.models.some(m => m.name === prevValue)) modelSelect.value = prevValue;
      } else {
        modelSelect.innerHTML = `<option>no models pulled</option>`;
      }
    } catch (e) {
      setLed("offline", "ollama offline");
      modelSelect.innerHTML = `<option>⚠ offline</option>`;
      offlineBanner.classList.add("show");
    }
  }
  function setLed(state, text) {
    ledDot.className = "led " + state;
    connText.textContent = text;
  }
  connChip.onclick = refreshConnection;
  $("retry-conn-btn").onclick = () => { refreshConnection(); toast("Re-checking connection…"); };

  /* ============ WAVEFORM METER ============ */
  let meterMode = "idle";     // idle | listening | thinking
  let analyser = null;
  let micStream = null;
  let audioCtx = null;

  function resizeCanvas() {
    const rect = meterCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    meterCanvas.width = rect.width * dpr;
    meterCanvas.height = rect.height * dpr;
    meterCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);

  function drawBars(values, color) {
    const w = meterCanvas.clientWidth, h = meterCanvas.clientHeight;
    meterCtx.clearRect(0, 0, w, h);
    const barCount = values.length;
    const gap = 3;
    const barW = (w - gap * (barCount - 1)) / barCount;
    for (let i = 0; i < barCount; i++) {
      const v = Math.max(0.04, values[i]);
      const barH = v * h;
      const x = i * (barW + gap);
      const y = (h - barH) / 2;
      meterCtx.fillStyle = color;
      meterCtx.globalAlpha = 0.35 + v * 0.65;
      roundRect(meterCtx, x, y, barW, barH, Math.min(3, barW / 2));
      meterCtx.fill();
    }
    meterCtx.globalAlpha = 1;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const BAR_COUNT = 42;
  function loopMeter(ts) {
    const amberColor = getComputedStyle(document.body).getPropertyValue("--amber").trim();
    const tealColor = getComputedStyle(document.body).getPropertyValue("--teal").trim();
    if (meterMode === "idle") {
      const t = ts / 900;
      const values = Array.from({ length: BAR_COUNT }, (_, i) => 0.06 + 0.05 * Math.sin(t + i * 0.35));
      drawBars(values, amberColor);
    } else if (meterMode === "listening") {
      let values;
      if (analyser) {
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        const step = Math.floor(data.length / BAR_COUNT) || 1;
        values = Array.from({ length: BAR_COUNT }, (_, i) => (data[i * step] || 0) / 255);
      } else {
        const t = ts / 200;
        values = Array.from({ length: BAR_COUNT }, (_, i) => 0.15 + Math.abs(Math.sin(t + i)) * 0.5);
      }
      drawBars(values, "#ff6a55");
    } else if (meterMode === "thinking") {
      const t = ts / 260;
      const values = Array.from({ length: BAR_COUNT }, (_, i) =>
        0.15 + 0.45 * Math.abs(Math.sin(t + i * 0.6)) * Math.abs(Math.sin(t / 3 + i * 0.15))
      );
      drawBars(values, tealColor);
    }
    requestAnimationFrame(loopMeter);
  }

  function startMeterThinking() { meterMode = "thinking"; }
  async function startMeterListening() {
    meterMode = "listening";
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(micStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
    } catch (e) {
      analyser = null; // falls back to simulated pattern in loopMeter
    }
  }
  function stopMeter() {
    meterMode = "idle";
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
    analyser = null;
  }

  /* ============ SPEECH RECOGNITION (Web Speech API) ============ */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;
  if (SR) {
    recognition = new SR();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onstart = () => {
      listening = true;
      micBtn.classList.add("listening");
      startMeterListening();
    };
    recognition.onresult = (e) => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript;
      userInput.value = transcript;
      autoGrow();
      updateCharCount();
    };
    recognition.onerror = (e) => { if (e.error !== "aborted") toast("Voice input error: " + e.error, "error"); };
    recognition.onend = () => {
      listening = false;
      micBtn.classList.remove("listening");
      stopMeter();
      userInput.focus();
    };
  }
  micBtn.onclick = () => {
    if (!recognition) { toast("Voice input isn't supported in this browser.", "error"); return; }
    if (listening) { recognition.stop(); return; }
    try { recognition.start(); } catch (e) { /* already started */ }
  };

  /* ============ TEXT-TO-SPEECH (Web Speech API) ============ */
  function speakText(content) {
    if (!("speechSynthesis" in window)) { toast("Speech synthesis isn't supported here.", "error"); return; }
    const clean = content.replace(/```[\s\S]*?```/g, " code block omitted ").replace(/[#*`_>~-]/g, "");
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  }

  /* ============ FILE ATTACHMENT ============ */
  attachBtn.onclick = () => attachFile.click();
  attachFile.onchange = () => {
    const file = attachFile.files[0];
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    const reader = new FileReader();
    if (isImage) {
      reader.onload = (e) => {
        const rawDataUrl = String(e.target.result);
        // Re-encode through a canvas as PNG. Ollama's vision backend (llama.cpp-based)
        // can fail with "Failed to load image or audio file" on WebP/other formats
        // even though the browser displays them fine — PNG/JPEG are the safe formats.
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          canvas.getContext("2d").drawImage(img, 0, 0);
          const pngDataUrl = canvas.toDataURL("image/png");
          const base64 = pngDataUrl.split(",")[1] || "";
          pendingAttachment = { name: file.name, isImage: true, base64, previewUrl: pngDataUrl };
          renderAttachmentChip();
          toast(`Attached image ${file.name} — use a vision model like llava to analyze it`);
        };
        img.onerror = () => toast("Couldn't decode that image in the browser.", "error");
        img.src = rawDataUrl;
      };
      reader.onerror = () => toast("Couldn't read that image.", "error");
      reader.readAsDataURL(file);
    } else {
      reader.onload = (e) => {
        let content = String(e.target.result);
        let truncated = false;
        if (content.length > MAX_ATTACH_CHARS) { content = content.slice(0, MAX_ATTACH_CHARS); truncated = true; }
        pendingAttachment = { name: file.name, isImage: false, content, truncated };
        renderAttachmentChip();
        toast(`Attached ${file.name}${truncated ? " (truncated)" : ""}`);
      };
      reader.onerror = () => toast("Couldn't read that file.", "error");
      reader.readAsText(file);
    }
    attachFile.value = "";
  };
  function renderAttachmentChip() {
    if (!pendingAttachment) { attachHolder.innerHTML = ""; return; }
    if (pendingAttachment.isImage) {
      attachHolder.innerHTML = `
        <div class="attach-chip">
          <img src="${pendingAttachment.previewUrl}" alt="" style="width:20px;height:20px;object-fit:cover;border-radius:4px;">
          <span>${escapeHtml(pendingAttachment.name)}</span>
          <button id="attach-remove"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        </div>`;
    } else {
      attachHolder.innerHTML = `
        <div class="attach-chip">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
          <span>${escapeHtml(pendingAttachment.name)}${pendingAttachment.truncated ? " (truncated)" : ""}</span>
          <button id="attach-remove"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        </div>`;
    }
    $("attach-remove").onclick = clearAttachment;
  }
  function clearAttachment() { pendingAttachment = null; renderAttachmentChip(); }

  /* ============ EXPORT / IMPORT ============ */
  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }
  $("export-md-btn").onclick = () => {
    const s = getCurrent();
    if (!s.messages.length) { toast("Nothing to export yet.", "error"); return; }
    let md = `# ${s.title}\n\n`;
    for (const m of s.messages) {
      md += `### ${m.role === "user" ? "You" : "Cognexa"} — ${formatTime(m.ts)}\n\n${m.content}\n\n`;
    }
    download(`${s.title.replace(/[^\w\-]+/g, "_").slice(0, 40) || "Cognexa-chat"}.md`, md, "text/markdown");
    toast("Exported as Markdown");
  };
  $("export-json-btn").onclick = () => {
    download("Cognexa-sessions-backup.json", JSON.stringify({ sessions, exportedAt: Date.now() }, null, 2), "application/json");
    toast("Backup downloaded");
  };
  $("import-btn").onclick = () => $("import-file").click();
  $("import-file").onchange = () => {
    const file = $("import-file").files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(String(e.target.result));
        const incoming = Array.isArray(data.sessions) ? data.sessions : Array.isArray(data) ? data : null;
        if (!incoming) throw new Error("Unrecognized backup format");
        let count = 0;
        for (const s of incoming) {
          if (!s || !Array.isArray(s.messages)) continue;
          sessions.unshift({
            id: "s_" + Date.now() + "_" + Math.floor(Math.random() * 100000),
            title: s.title || "Restored session",
            messages: s.messages,
            updated: s.updated || Date.now(),
            pinned: false,
            systemPrompt: s.systemPrompt || "",
            temperature: typeof s.temperature === "number" ? s.temperature : 0.7
          });
          count++;
        }
        persist();
        renderSessions();
        toast(`Restored ${count} session${count === 1 ? "" : "s"}`);
      } catch (err) {
        toast("Couldn't read that backup file.", "error");
      }
    };
    reader.readAsText(file);
    $("import-file").value = "";
  };

  /* ============ INPUT BEHAVIOR ============ */
  function autoGrow() {
    userInput.style.height = "auto";
    userInput.style.height = Math.min(userInput.scrollHeight, 150) + "px";
  }
  function updateCharCount() {
    const n = userInput.value.length;
    charCount.textContent = n + (n === 1 ? " char" : " chars");
  }
  userInput.addEventListener("input", () => { autoGrow(); updateCharCount(); });
  userInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  sendBtn.onclick = sendMessage;

  /* ============ KEYBOARD SHORTCUTS ============ */
  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    const typing = tag === "TEXTAREA" || tag === "INPUT";
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("new-chat-btn").click();
    } else if (e.key === "/" && !typing) {
      e.preventDefault();
      userInput.focus();
    } else if (e.key === "Escape") {
      if (isGenerating) { if (abortCtrl) abortCtrl.abort(); }
      else if (editingId) { editingId = null; renderMessages(); }
      else if (settingsBackdrop.classList.contains("show")) settingsBackdrop.classList.remove("show");
    }
  });

  /* ============ THEME ============ */
  function applyTheme(mode) {
    document.body.classList.toggle("light", mode === "light");
    $("theme-icon").innerHTML = mode === "light"
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    localStorage.setItem(THEME_KEY, mode);
  }
  themeBtn.onclick = () => applyTheme(document.body.classList.contains("light") ? "dark" : "light");

  /* ============ SESSIONS UI ============ */
  $("new-chat-btn").onclick = () => { createSession(); renderSessions(); renderMessages(); if (window.innerWidth <= 820) app.classList.remove("sidebar-open"); userInput.focus(); };
  $("clear-all-btn").onclick = async () => {
    const ok = await confirmModal("Clear all sessions?", "Every conversation stored on this device will be deleted. Consider exporting a backup first.");
    if (!ok) return;
    sessions = [];
    createSession(false);
    renderSessions();
    renderMessages();
    persist();
    toast("All sessions cleared");
  };
  hamburger.onclick = () => app.classList.toggle("sidebar-open");
  app.addEventListener("click", (e) => {
    if (app.classList.contains("sidebar-open") && !$("sidebar").contains(e.target) && e.target !== hamburger && !hamburger.contains(e.target)) {
      app.classList.remove("sidebar-open");
    }
  });

  /* ============ INIT ============ */
  applyTheme(localStorage.getItem(THEME_KEY) || "dark");
  loadPersisted();
  renderSessions();
  renderMessages();
  updateCharCount();
  resizeCanvas();
  requestAnimationFrame(loopMeter);
  refreshConnection();
  setInterval(refreshConnection, 15000);
})();
