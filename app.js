/* EXODUS · chat-only guest UI.
 * Talks to window.EXODUS.remoteChat, which calls the guest NVIDIA backend
 * when available and falls back to the local A.C chat layer.
 * No storage, no founder controls, no live EXODUS data.
 */
(function () {
  "use strict";

  const API = window.EXODUS;
  const $ = function (id) { return document.getElementById(id); };

  const transcript = $("transcript");
  const form = $("composer-form");
  const input = $("composer-input");
  const sendBtn = $("send-btn");
  const charCount = $("char-count");
  const composerHint = $("composer-hint");
  const tickCounter = $("tick-counter");
  const capBanner = $("cap-banner");
  const newChatBtn = $("new-chat");
  const apiToggle = $("api-toggle");
  const apiPanel = $("api-panel");
  const apiScrim = $("api-scrim");
  const apiClose = $("api-close");
  const apiState = $("api-state");
  const copyStatus = $("copy-status");

  const DEFAULT_HINT = "Guest NVIDIA chat · no live data · no outside actions";
  const CAP_HINT = "Tick limit reached · start a new chat to send more moments";

  const STARTERS = [
    "Hey EXODUS, how are you?",
    "A customer needs Acme Corp warm again",
    "Send an email to Acme Corp about the offer",
    "What should I do next with a quiet lead?"
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function scrollToBottom() {
    transcript.scrollTop = transcript.scrollHeight;
  }

  function canon(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function depthLabel(result) {
    const labels = ["observe only", "routine parse", "deep trace", "full depth"];
    if (typeof result.depth !== "number") return "";
    return labels[result.depth] || "depth " + result.depth;
  }

  function addTrace(body, result) {
    const trace = el("div", "trace");
    trace.setAttribute("aria-label", "Turn trace");

    if (result.engine === "nvidia") {
      const chip = el("span", "chip engine", "NVIDIA NIM");
      chip.title = result.model ? "Model: " + result.model : "Guest NVIDIA backend";
      trace.appendChild(chip);
    } else if (result.engine === "local-fallback") {
      const chip = el("span", "chip fallback", "local fallback");
      chip.title = "The guest NVIDIA backend was unavailable; the local chat layer answered.";
      trace.appendChild(chip);
    }
    if (typeof result.tick === "number") {
      trace.appendChild(el("span", "chip", "tick " + result.tick));
    }
    if (typeof result.depth === "number") {
      const chip = el("span", "chip depth");
      chip.appendChild(el("strong", "", "depth " + result.depth));
      chip.appendChild(document.createTextNode(" · " + depthLabel(result)));
      trace.appendChild(chip);
    }
    if (result.emotion) {
      const chip = el("span", "chip emotion");
      chip.appendChild(el("strong", "", "emotion "));
      chip.appendChild(document.createTextNode(result.emotion));
      trace.appendChild(chip);
    }
    if (result.blocked_external) {
      const chip = el("span", "chip blocked");
      chip.appendChild(el("strong", "", "blocked"));
      chip.appendChild(document.createTextNode(" · external ask recorded"));
      trace.appendChild(chip);
    }
    if (result.intent === "recall") {
      const chip = el("span", "chip " + (result.found ? "ok" : ""));
      chip.appendChild(document.createTextNode(result.found ? "found in memory" : "no record yet"));
      trace.appendChild(chip);
    }
    const labels = Array.isArray(result.labels) ? result.labels : [];
    const entities = Array.isArray(result.entities) ? result.entities : [];
    for (let i = 0; i < labels.length; i++) {
      const key = entities[i] || canon(labels[i]);
      const chip = el("span", "chip entity");
      chip.appendChild(document.createTextNode(labels[i]));
      chip.appendChild(document.createTextNode(" → "));
      chip.appendChild(el("strong", "", key));
      trace.appendChild(chip);
    }
    if (trace.childNodes.length) body.appendChild(trace);
  }

  function addMessage(role, text, result) {
    const row = el("div", "msg " + role);
    if (result && result.ok === false) row.classList.add("is-error");

    if (role === "assistant") {
      const avatar = el("span", "avatar", "E");
      avatar.setAttribute("aria-hidden", "true");
      row.appendChild(avatar);
    }

    const body = el("div", "msg-body");
    const bubble = el("div", "bubble");
    bubble.textContent = text;
    body.appendChild(bubble);

    if (role === "assistant" && result) addTrace(body, result);

    row.appendChild(body);
    transcript.appendChild(row);
    scrollToBottom();
    return row;
  }

  function renderWelcome() {
    transcript.textContent = "";
    const row = el("div", "msg assistant");
    const avatar = el("span", "avatar", "E");
    avatar.setAttribute("aria-hidden", "true");
    row.appendChild(avatar);

    const body = el("div", "msg-body");
    const bubble = el("div", "bubble welcome");

    bubble.appendChild(el("p", "welcome-title", "EXODUS · NVIDIA guest chat"));
    bubble.appendChild(el("p", "welcome-copy",
      "Hey — I'm EXODUS. Talk to me normally: say hi, bring a business moment, ask for a plan, or test " +
      "an outside ask. NVIDIA NIM powers this guest chat, with a local chat layer as fallback. " +
      "No live EXODUS data, no founder controls, no outside actions."));

    const starters = el("div", "starters");
    starters.appendChild(el("span", "starters-label", "Try one"));
    const grid = el("div", "starter-grid");
    STARTERS.forEach(function (prompt) {
      const btn = el("button", "starter", prompt);
      btn.type = "button";
      btn.addEventListener("click", function () { submitMessage(prompt); });
      grid.appendChild(btn);
    });
    starters.appendChild(grid);
    bubble.appendChild(starters);
    body.appendChild(bubble);
    row.appendChild(body);
    transcript.appendChild(row);
    scrollToBottom();
  }

  function syncMeta() {
    const st = API.state();
    tickCounter.textContent = "Tick " + st.ticks + " / " + st.max_ticks;
    const atCap = st.ticks_remaining <= 0;
    capBanner.hidden = !atCap;
    composerHint.textContent = atCap ? CAP_HINT : DEFAULT_HINT;
    composerHint.classList.toggle("at-cap", atCap);
  }

  function refreshState() {
    let text;
    try {
      text = JSON.stringify(API.state(), null, 2);
    } catch (err) {
      text = "State unavailable: " + (err && err.message ? err.message : String(err));
    }
    apiState.textContent = text;
  }

  function syncAfterTurn(result) {
    syncMeta();
    refreshState();
    if (result && result.ok === false && result.intent === "limit") {
      composerHint.textContent = CAP_HINT;
    }
    if (result && result.truncated) {
      composerHint.textContent = "Message trimmed to 600 characters for this guest build";
    }
    if (result && result.engine === "local-fallback" && API.state().ticks_remaining > 0) {
      composerHint.textContent = "NVIDIA is busy or unavailable · local fallback answered";
    }
  }

  function setBusy(busy) {
    sendBtn.disabled = busy;
    form.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function showTyping() {
    const row = el("div", "msg assistant typing-row");
    row.id = "typing-row";
    const avatar = el("span", "avatar", "E");
    avatar.setAttribute("aria-hidden", "true");
    row.appendChild(avatar);
    const body = el("div", "msg-body");
    const bubble = el("div", "bubble");
    const dots = el("span", "typing");
    dots.setAttribute("aria-label", "EXODUS is reading");
    dots.appendChild(el("i"));
    dots.appendChild(el("i"));
    dots.appendChild(el("i"));
    bubble.appendChild(dots);
    body.appendChild(bubble);
    row.appendChild(body);
    transcript.appendChild(row);
    scrollToBottom();
  }

  function removeTyping() {
    const row = $("typing-row");
    if (row && row.parentNode) row.parentNode.removeChild(row);
  }

  function submitMessage(rawText) {
    const text = String(rawText === undefined ? input.value : rawText).replace(/\s+/g, " ").trim();
    if (!text) {
      input.focus();
      composerHint.textContent = "Type a moment first — try one of the starter prompts.";
      return;
    }
    if (sendBtn.disabled) return;

    input.value = "";
    resizeInput();
    updateCharCount();
    addMessage("user", text);
    setBusy(true);
    showTyping();

    // A short beat makes the turn readable; remoteChat adds the NVIDIA round trip.
    window.setTimeout(function () {
      Promise.resolve()
        .then(function () {
          if (typeof API.remoteChat === "function") return API.remoteChat(text);
          return API.chat(text);
        })
        .then(function (result) {
          removeTyping();
          addMessage("assistant", result.reply || "(no reply)", result);
          syncAfterTurn(result);
          setBusy(false);
          if (result.ok !== false || result.intent !== "limit") input.focus();
        })
        .catch(function (err) {
          removeTyping();
          const result = {
            ok: false,
            intent: "error",
            engine: "local-fallback",
            reply: "Something went wrong in the guest chat: " + (err && err.message ? err.message : String(err)),
            may_act: false,
            guest: true
          };
          addMessage("assistant", result.reply, result);
          syncAfterTurn(result);
          setBusy(false);
          input.focus();
        });
    }, 140);
  }

  function resetChat() {
    if (sendBtn.disabled) return;
    API.reset();
    renderWelcome();
    syncMeta();
    refreshState();
    input.focus();
  }

  function updateCharCount() {
    const n = input.value.length;
    charCount.textContent = n + " / 600";
    charCount.classList.toggle("near", n >= 540);
  }

  function resizeInput() {
    input.style.height = "auto";
    const next = Math.min(132, Math.max(24, input.scrollHeight));
    input.style.height = next + "px";
  }

  /* ------------------------------------------------------------- API drawer */
  function openApi() {
    apiScrim.hidden = false;
    apiPanel.hidden = false;
    apiPanel.setAttribute("aria-hidden", "false");
    apiToggle.setAttribute("aria-expanded", "true");
    refreshState();
    apiClose.focus();
  }

  function closeApi() {
    if (apiPanel.hidden) return;
    apiScrim.hidden = true;
    apiPanel.hidden = true;
    apiPanel.setAttribute("aria-hidden", "true");
    apiToggle.setAttribute("aria-expanded", "false");
    apiToggle.focus();
  }

  function copyText(text, btn, id) {
    function fallback() {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    function done(ok) {
      copyStatus.textContent = ok
        ? "Copied " + (id || "snippet") + " — paste it in the console"
        : "Copy was blocked by the browser; select the text and copy it manually";
      if (ok) {
        btn.classList.add("copied");
        const old = btn.textContent;
        btn.textContent = "Copied";
        window.setTimeout(function () {
          btn.classList.remove("copied");
          btn.textContent = old;
        }, 1400);
      }
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback()); });
    } else {
      done(fallback());
    }
  }

  /* ------------------------------------------------------------- event wiring */
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    submitMessage();
  });

  input.addEventListener("input", function () {
    updateCharCount();
    resizeInput();
    if (composerHint.classList.contains("at-cap") === false && composerHint.textContent !== DEFAULT_HINT) {
      composerHint.textContent = API.state().ticks_remaining <= 0 ? CAP_HINT : DEFAULT_HINT;
    }
  });

  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitMessage();
    }
  });

  newChatBtn.addEventListener("click", resetChat);
  apiToggle.addEventListener("click", function () {
    if (apiPanel.hidden) openApi(); else closeApi();
  });
  apiClose.addEventListener("click", closeApi);
  apiScrim.addEventListener("click", closeApi);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !apiPanel.hidden) closeApi();
  });

  const copyButtons = document.querySelectorAll(".copy-btn");
  for (let i = 0; i < copyButtons.length; i++) {
    copyButtons[i].addEventListener("click", function (event) {
      const btn = event.currentTarget;
      const target = $(btn.getAttribute("data-copy-target"));
      if (target) copyText(target.textContent, btn, target.id);
    });
  }

  window.addEventListener("focus", refreshState);

  /* ------------------------------------------------------------- boot */
  renderWelcome();
  syncMeta();
  refreshState();
  updateCharCount();
})();
