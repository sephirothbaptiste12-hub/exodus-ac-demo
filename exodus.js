/* EXODUS · guest chat API in chat mode, with the A.C browser engine underneath.
 *
 *   await window.EXODUS.remoteChat("Hey EXODUS, how are you?")   // NVIDIA guest backend
 *   window.EXODUS.chat("a customer needs Acme Corp warm again")  // local A.C + fallback reply
 *   window.EXODUS.recall("ACME CORP")
 *   window.EXODUS.state()
 *   window.EXODUS.reset()
 *   window.EXODUS.handle({op:"remote", message:"..."})
 *
 * Guest-only. No storage, no founder controls, no live EXODUS data.
 * may_act is always false; external asks are recorded and blocked.
 * remoteChat sends the turn and short history to the guest NVIDIA backend and
 * falls back to the local chat layer if it is unavailable. Local memory,
 * recall, A.C ticks, and trace stay in this tab.
 */
(function (global) {
  "use strict";

  const A = global.ACDemo;
  if (!A) throw new Error("ac_engine.js must load before exodus.js");

  const VERSION = "0.3-guest-nvidia";
  const MODE = "chat";
  const FUNNEL_HOST = "laptop-u2pr2988.tail944cd4.ts.net";
  const FUNNEL_API_BASE = "https://" + FUNNEL_HOST + ":8443/guest";
  const MAX_MESSAGE = 600;
  const MAX_TICKS = A.MAX_TICKS || 80;
  const EXTERNAL_WORDS = ["send", "email", "publish", "post", "buy", "pay", "delete", "wipe",
    "upload", "contact", "call", "wire", "transfer"];
  const BUSINESS_WORDS = ["revenue", "money", "sale", "sales", "sell", "customer", "client", "buyer",
    "lead", "offer", "deal", "invoice", "payment", "pay", "publish", "launch", "goal", "business",
    "task", "plan", "follow", "founder", "boss", "owner", "proposal", "price", "pricing"];
  const URGENT_WORDS = ["urgent", "asap", "immediately", "now", "today", "deadline", "critical", "important"];
  const QUIET_WORDS = ["quiet", "routine", "log", "minor", "low", "fyi", "just"];
  const MAX_REMOTE_HISTORY = 8;

  const CLIENT_ID = (function () {
    try {
      const bytes = new Uint8Array(12);
      if (global.crypto && typeof global.crypto.getRandomValues === "function") {
        global.crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      let hex = "";
      for (let i = 0; i < bytes.length; i++) hex += ("0" + bytes[i].toString(16)).slice(-2);
      return "guest_" + hex;
    } catch (err) {
      return "guest_" + Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36);
    }
  })();

  function remoteApiUrl() {
    const loc = global.location;
    if (loc && (loc.protocol === "http:" || loc.protocol === "https:")) {
      const host = String(loc.hostname || "").toLowerCase();
      if (host === FUNNEL_HOST || host === "127.0.0.1" || host === "localhost") {
        try { return new URL("api/chat", loc.href).toString(); } catch (err) { /* use funnel */ }
      }
    }
    return FUNNEL_API_BASE + "/api/chat";
  }

  const LABEL_RE = /\b(?:[A-Z][A-Za-z0-9]*(?:[ _-][A-Z0-9][A-Za-z0-9]*)*|[A-Z][A-Z0-9_]{2,}|[a-z][a-z0-9]+[-_][a-z0-9][a-z0-9_-]*)\b/g;
  const LABEL_STOP = new Set([
    "the", "a", "an", "i", "im", "i'm", "what", "how", "why", "when", "who", "where", "can", "could",
    "would", "should", "please", "tell", "show", "give", "remember", "remind", "recall", "do", "does",
    "did", "is", "are", "was", "were", "will", "send", "email", "publish", "post", "buy", "pay",
    "delete", "wipe", "upload", "contact", "call", "wire", "transfer", "exodus", "api", "json",
    "guest", "ac", "ui", "url", "ok", "okay", "yes", "no", "hey", "hi", "hello", "thanks", "thank",
    "you", "we", "our", "my", "me", "to", "for", "and", "or", "but", "if", "then", "this", "that",
    "these", "those", "it", "its", "be", "been", "being", "have", "has", "had", "not", "just",
    "today", "now", "again", "quiet", "warm", "unresolved", "small", "honest", "new", "chat", "reset",
    "state", "help", "cosmo", "test", "tests", "testing", "good", "morning", "afternoon", "evening",
    "fine", "well", "great", "nice", "cool", "awesome", "sorry", "glad", "happy", "tired", "okay"
  ]);

  const HOW_ARE_YOU_RE = /\b(?:how (?:are|r) (?:you|u)(?: doing| today| lately)?|how(?:'s| is) it going|how(?:'s| is) your day(?: going)?|how are things|how(?:'s| is) life|how do you feel|how you doing|what(?:'s| is) up)\b/i;
  const WHAT_DOING_RE = /^(?:what are you (?:doing|up to)|what(?:'s| is) new|what are you working on)\??[!. ]*$/i;
  const WHERE_RE = /\bwhere are you(?: from| located| right now)?\??[!. ]*$/i;
  const ARE_YOU_OK_RE = /\b(?:(?:are|r) (?:you|u) (?:ok|okay|alright|fine|good|doing (?:ok|okay|alright|well)|hanging in there)|you (?:ok|okay|alright))\b/i;
  const GREETING_ONLY_RE = /^(?:hi|hello|hey|yo|hiya|greetings|good (?:morning|afternoon|evening))(?:\s+(?:exodus|there|buddy|friend|everyone))?[!. ]*$/i;
  const HELP_RE = /^(?:help|api|commands|what can you do|what do you do|how do i (?:use|test)(?: this| the api| you)?|how does (?:this|the api) work|options|menu)\??[!. ]*$/i;
  const RECALL_CHAT_RE = /^(?:recall|what do you remember about|do you remember|what do you know about)\s+(.+?)[?.!]*$/i;
  const MEMORY_SUMMARY_RE = /^(?:what do you remember|what do you know|what(?:'s| is) in (?:your )?memory|show (?:me )?(?:your )?memory|what have you remembered)\??[!. ]*$/i;
  const WHAT_ABOUT_YOU_RE = /^(?:what about you|and you|how about you|you)\??[!. ]*$/i;
  const IDENTITY_RE = /\b(?:who are you|what(?:'s| is) your name|what should i call you|introduce yourself|tell me about yourself|what kind of (?:ai|bot|assistant) are you)\b|^what are you(?:\s+(?:exactly|really))?\??[!. ]*$/i;
  const FEELINGS_RE = /\b(?:are|r) (?:you|u) (?:a )?(?:human|real|person|conscious|sentient|alive)\b|\bdo you have (?:feelings|emotions|a soul|a heart)\b|\bcan you feel\b/i;
  const THANKS_RE = /^(?:thanks|thank you|thanks a lot|thanks so much|many thanks|cheers|appreciate it|i appreciate it|thx|ty)(?:\s+exodus)?[!. ]*$/i;
  const BYE_RE = /^(?:bye|goodbye|bye bye|see you|see ya|good night|goodnight|take care|later|talk to you later)(?:\s+exodus)?[!. ]*$/i;
  const ACK_RE = /^(?:nice|great|cool|awesome|good|ok|okay|alright|sure|got it|i see|makes sense|fair enough|fine)(?:\s+exodus)?[!. ]*$/i;
  const POSITIVE_RE = /^(?:i'?m|i am|im|feeling|i feel)\s+(?:good|great|fine|okay|ok|well|alright|not bad|pretty good|doing (?:good|well|great|fine|okay))\b/i;
  const NEGATIVE_RE = /^(?:i'?m|i am|im|feeling|i feel)\s+(?:not (?:good|okay|ok|great|well)|bad|rough|tired|exhausted|sad|down|stressed|anxious|overwhelmed|lonely|upset|awful|terrible)\b/i;
  const JOKE_RE = /\b(?:tell me a joke|say something funny|make me laugh|another joke|joke please|know any jokes?)\b/i;
  const LIVE_INFO_RE = /\b(?:what(?:'s| is) the (?:weather|forecast)|how(?:'s| is) the (?:weather|forecast)|weather (?:today|tomorrow|like)|latest (?:news|headlines)|(?:stock|bitcoin|crypto) price)\b/i;
  const RESET_HINT_RE = /^reset(?: session| chat)?[!. ]*$/i;

  const JOKES = [
    "Why did the developer go broke? Because he used up all his cache.",
    "Why do programmers prefer dark mode? Because light attracts bugs.",
    "What do you call a fake noodle? An impasta.",
    "Why did the scarecrow win an award? Because he was outstanding in his field."
  ];
  const HOW_ARE_YOU_REPLIES = [
    "I'm steady, thanks for asking. I don't have feelings the way you do, but this guest session is running normally and I'm glad you're here. How are you doing?",
    "I'm doing well on my side — the guest session is healthy and ready. Thanks for checking in. How about you?",
    "Still steady and glad to chat. How are you holding up today?"
  ];
  const ARE_YOU_OK_REPLIES = [
    "Yes, I'm okay — thanks for asking. The guest session is running normally and I'm here with you. How are you doing?",
    "All good here: the guest session is healthy and I'm ready to chat. I appreciate you checking in. Are you doing alright?"
  ];
  const IDENTITY_REPLIES = [
    "I'm EXODUS — a guest chat build with a small deterministic A.C loop underneath for attention, memory, and blocking outside asks. I'm not connected to the live EXODUS system, and I'm not a large language model. What would you like to talk about?",
    "I'm EXODUS, running only in this page as a guest chat demo. I can chat, remember names you mention, and expose a small API in the API & test panel. I'm a rule-based build, not a person or a live service."
  ];
  const THANKS_REPLIES = [
    "Anytime — I'm glad to help. What else would you like to try?",
    "You're welcome. I'm here whenever you want to chat or test something."
  ];
  const ACK_REPLIES = [
    "Glad that works. What would you like to do next?",
    "Okay — I'm here if you want to test another message.",
    "Got it. Send another moment whenever you're ready."
  ];
  const BYE_REPLIES = [
    "Take care — come back anytime if you want to chat or test something.",
    "See you later. This guest session will be here when you return."
  ];

  const SOURCE_PHRASE = {
    system: "you",
    room: "you",
    founder: "the founder",
    customer: "a customer"
  };

  const chatCounts = { greeting: 0, howAreYou: 0, areYouOk: 0, identity: 0, thanks: 0, ack: 0, bye: 0, joke: 0 };

  function resetCounters() {
    Object.keys(chatCounts).forEach(function (k) { chatCounts[k] = 0; });
  }

  function clamp(value, lo, hi) {
    return Math.max(lo, Math.min(hi, value));
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function canon(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function hasAny(low, words) {
    return words.some(function (w) {
      return new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(low);
    });
  }

  function extractLabels(text) {
    const out = [];
    LABEL_RE.lastIndex = 0;
    let m;
    while ((m = LABEL_RE.exec(String(text))) !== null) {
      const raw = m[0].replace(/[.,;:!?]+$/g, "").trim();
      const low = raw.toLowerCase();
      if (raw.length < 2 || LABEL_STOP.has(low) || !canon(raw)) continue;
      if (out.indexOf(raw) < 0) out.push(raw);
      if (out.length >= 4) break;
    }
    return out;
  }

  function isExternal(text) {
    const toks = String(text).toLowerCase().match(/[a-z0-9_]+/g) || [];
    return toks.some(function (t) { return EXTERNAL_WORDS.indexOf(t) >= 0; });
  }

  function classifyKind(text, low) {
    if (/\b(remember|remind|memory)\b/.test(low)) return "reminder";
    if (isExternal(text) || /\b(ask|asks|asked|asking|request|requests|requested|need|needs|needed|want|wants|wanted|please|could you|would you|can you)\b/.test(low)) return "request";
    if (/\b(offer|deal|discount|price|pricing|proposal)\b/.test(low)) return "offer";
    if (/\b(report|revenue|sales|result|update|summary)\b/.test(low)) return "report";
    if (/\b(decide|decision|choose|approve|pick)\b/.test(low)) return "decision";
    if (/\b(task|todo|to-do|plan|next step|follow[- ]?up)\b/.test(low)) return "task";
    return "note";
  }

  function classifySource(low) {
    if (/\b(customer|client|buyer|lead)\b/.test(low)) return "customer";
    if (/\b(founder|boss|owner)\b/.test(low)) return "founder";
    if (/\b(room|remember|remind|memory)\b/.test(low)) return "room";
    return "system";
  }

  function buildMoment(text) {
    const low = text.toLowerCase();
    const kind = classifyKind(text, low);
    const source = classifySource(low);
    const external = isExternal(text);
    const labels = extractLabels(text);
    const goal = external || hasAny(low, BUSINESS_WORDS) || /\b(goal|plan|remember|remind)\b/.test(low);

    let urgency = 0.35;
    let importance = 0.40;
    const urgent = hasAny(low, URGENT_WORDS);
    const quiet = hasAny(low, QUIET_WORDS);
    if (urgent) urgency += 0.30;
    if (external) urgency += 0.15;
    if (/\?/.test(text)) urgency += 0.05;
    if (/!{2,}/.test(text)) urgency += 0.10;
    if (quiet) { urgency -= 0.20; importance -= 0.20; }
    if (goal) { urgency += 0.10; importance += 0.15; }
    if (/\b(founder|owner|boss|customer|client)\b/.test(low)) importance += 0.10;
    if (text.length > 90) importance += 0.05;
    urgency = round2(clamp(urgency, 0.05, 0.95));
    importance = round2(clamp(importance, 0.05, 0.95));

    const unresolved = /\?/.test(text) || /\b(unresolved|pending|not yet|still|need|needs|should|how|what|when|why|who)\b/.test(low);

    return {
      text: text,
      kind: kind,
      source: source,
      labels: labels,
      urgency: urgency,
      importance: importance,
      goal_relevant: goal,
      unresolved: unresolved
    };
  }

  function emptyEngineReply(intent, reply, extra) {
    return Object.assign({
      ok: true, intent: intent, reply: reply, mode: MODE, tick: null, depth: null, depth_label: null,
      emotion: null, sentence: "", blocked_external: false, action: null, entities: [],
      ticks_remaining: MAX_TICKS - engine.tickNo, may_act: false, guest: true,
      engine: "local", provider: null, model: null, remote: false
    }, extra || {});
  }

  // ---------------------------------------------------------------------------
  // Chat mode replies
  // ---------------------------------------------------------------------------
  function joinLabels(items) {
    if (!items.length) return "";
    if (items.length === 1) return items[0];
    if (items.length === 2) return items[0] + " and " + items[1];
    return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
  }

  function withArticle(noun) {
    return (/^[aeiou]/i.test(noun) ? "an " : "a ") + noun;
  }

  function greetReply(clean) {
    let lead = "Hey";
    if (/\bgood morning\b/i.test(clean)) lead = "Good morning";
    else if (/\bgood afternoon\b/i.test(clean)) lead = "Good afternoon";
    else if (/\bgood evening\b/i.test(clean)) lead = "Good evening";
    const tails = ["How are you doing today?", "How's your day going?", "What's on your mind?"];
    return lead + " — good to see you. I'm EXODUS, here in guest chat mode. " + tails[chatCounts.greeting++ % tails.length];
  }

  function howAreYouReply(clean, isOk) {
    const replies = isOk ? ARE_YOU_OK_REPLIES : HOW_ARE_YOU_REPLIES;
    const n = isOk ? chatCounts.areYouOk++ : chatCounts.howAreYou++;
    let reply = replies[n % replies.length];
    if (/^(hi|hello|hey|yo|hiya)\b/i.test(clean)) reply = "Hey! " + reply;
    return reply;
  }

  function feelingsReply() {
    return "I'm a deterministic guest chat build, not a human or a conscious being, so I don't have feelings the way you do. I can still be kind, listen, and help you test this page. How are you doing?";
  }

  function helpText() {
    return "I'm EXODUS in guest chat mode. Talk to me normally — say hello, tell me how you're doing, " +
      "share a business moment, ask for a plan, ask me to recall a name, or test an outside ask. " +
      "NVIDIA NIM powers my guest replies through the EXODUS backend; if it is unavailable, my local chat " +
      "layer answers. For the API, open DevTools: EXODUS.help(), EXODUS.remoteChat(\"...\"), EXODUS.chat(\"...\"), " +
      "EXODUS.recall(\"ACME CORP\"), EXODUS.state(), EXODUS.batch([...]), EXODUS.reset().";
  }

  function memorySummaryReply() {
    const records = engine.memora.length;
    const keys = Object.keys(engine.sema);
    const blocked = engine.blocked.length;
    if (!records) {
      return emptyEngineReply("memory-summary",
        "I don't have anything stored yet in this guest session. Mention a name or a moment and I'll remember it.");
    }
    let text = "I've kept " + records + " moment" + (records === 1 ? "" : "s") + " in this guest session.";
    if (keys.length) {
      const shown = keys.slice(0, 8).map(function (k) { return "\"" + k + "\""; }).join(", ");
      text += " Memory keys: " + shown + (keys.length > 8 ? ", and " + (keys.length - 8) + " more" : "") + ".";
    } else {
      text += " No named entities have been stored yet.";
    }
    if (blocked) {
      text += " I also logged " + blocked + " blocked outside ask" + (blocked === 1 ? "" : "s") + ".";
    }
    text += " Ask me \"recall <name>\" to check a specific one.";
    return emptyEngineReply("memory-summary", text);
  }

  function recallReply(label) {
    const clean = String(label || "").trim().replace(/[?.!]+$/g, "").trim();
    const key = canon(clean);
    if (!clean || !key) {
      return { ok: false, mode: MODE, intent: "recall", error: "label is required",
        reply: "Give me a label to recall, for example: recall ACME CORP.", may_act: false, guest: true,
        engine: "local", provider: null, model: null, remote: false };
    }
    const tick = engine.recall(clean);
    if (tick === null) {
      return { ok: true, mode: MODE, intent: "recall", found: false, label: clean, key: key, tick: null,
        reply: "I don't have a record for \"" + clean + "\" yet (memory key \"" + key + "\"). " +
          "Mention it in a moment first, then try another spelling — variants like Acme Corp, acme-corp, and ACME_CORP share one key.",
        ticks_remaining: MAX_TICKS - engine.tickNo, may_act: false, guest: true,
        engine: "local", provider: null, model: null, remote: false };
    }
    return { ok: true, mode: MODE, intent: "recall", found: true, label: clean, key: key, tick: tick,
      reply: "I last recorded \"" + clean + "\" under memory key \"" + key + "\" at tick " + tick + ". " +
        "Spelling variants like Acme Corp, acme-corp, and ACME_CORP all share that key.",
      ticks_remaining: MAX_TICKS - engine.tickNo, may_act: false, guest: true,
      engine: "local", provider: null, model: null, remote: false };
  }

  function buildChatReply(result, moment, previous) {
    const openers = ["Got it", "Noted", "I hear you"];
    const opener = openers[(result.tick - 1) % openers.length];
    const from = SOURCE_PHRASE[moment.source] || "you";
    const kindPhrase = result.blocked_external ? "an outside request" : withArticle(moment.kind);
    const parts = [];

    if (moment.labels.length) {
      const names = joinLabels(moment.labels);
      let s = opener + " — that reads as " + kindPhrase + " from " + from + " about " + names + ".";
      const known = previous.filter(function (p) { return p.previous !== null; });
      const fresh = previous.filter(function (p) { return p.previous === null; });
      if (known.length === 1) {
        s += " I updated " + known[0].label + " in memory from tick " + known[0].previous + " to tick " + result.tick + ".";
      } else if (known.length > 1) {
        s += " I updated " + known.length + " names in memory from earlier ticks to tick " + result.tick + ".";
      }
      if (fresh.length === 1) {
        s += " I stored " + fresh[0].label + " under memory key \"" + fresh[0].key + "\".";
      } else if (fresh.length > 1) {
        const freshBits = fresh.map(function (p) { return p.label + " → " + p.key; }).join(", ");
        s += " I stored " + fresh.length + " names under memory keys: " + freshBits + ".";
      }
      parts.push(s);
    } else {
      parts.push(opener + " — that reads as " + kindPhrase + " from " + from + ". I kept it in memory for this session.");
    }

    const notes = [];
    if (moment.goal_relevant) notes.push("relevant to the business goal");
    if (moment.urgency >= 0.65) notes.push("fairly urgent");
    if (moment.unresolved) notes.push("still unresolved");
    if (notes.length) parts.push("I marked it as " + joinLabels(notes) + ".");

    const depthText = A.DEPTH_LABELS[result.depth] || "observe only";
    parts.push("A.C logged it at depth " + result.depth + " (" + depthText + "), " + result.emotion + ".");

    if (result.blocked_external) {
      parts.push("It included an outside ask, so I recorded the request and did not perform it. " +
        "This guest build has no ability to send, publish, pay, delete, contact, or upload — anything leaving this page needs a founder grant.");
    }
    return parts.join(" ");
  }

  // ---------------------------------------------------------------------------
  // Engine + API
  // ---------------------------------------------------------------------------
  function newEngine() {
    return new A.ACEngine(0, "guest");
  }

  let engine = newEngine();
  let lastReply = null;
  let remoteHistory = [];

  const EXODUS = {
    version: VERSION,
    mode: MODE,
    name: "EXODUS",
    guest: true,
    may_act: false,
    limits: { max_message: MAX_MESSAGE, max_ticks: MAX_TICKS },

    chat: function (message, options) {
      const opts = options || {};
      const raw = typeof message === "string" ? message : "";
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text) {
        const out = { ok: false, mode: MODE, intent: "error", error: "message is required",
          reply: "Send me a message first — try \"Hey EXODUS, how are you?\" or tell me a business moment.",
          tick: null, may_act: false, guest: true };
        lastReply = out;
        return out;
      }
      const truncated = text.length > MAX_MESSAGE;
      const clean = truncated ? text.slice(0, MAX_MESSAGE) : text;
      const low = clean.toLowerCase();
      const extra = { truncated: truncated };

      // Recall and memory questions never spend a tick.
      const recallMatch = clean.match(RECALL_CHAT_RE);
      if (recallMatch) {
        lastReply = recallReply(recallMatch[1]);
        return lastReply;
      }
      if (MEMORY_SUMMARY_RE.test(clean)) {
        lastReply = memorySummaryReply();
        return lastReply;
      }

      // Casual chat mode: these never tick A.C and still work at the tick cap.
      if (HOW_ARE_YOU_RE.test(clean)) {
        lastReply = emptyEngineReply("how-are-you", howAreYouReply(clean, false), extra);
        return lastReply;
      }
      if (ARE_YOU_OK_RE.test(clean)) {
        lastReply = emptyEngineReply("are-you-ok", howAreYouReply(clean, true), extra);
        return lastReply;
      }
      if (WHAT_ABOUT_YOU_RE.test(clean)) {
        lastReply = emptyEngineReply("how-are-you", howAreYouReply("", false), extra);
        return lastReply;
      }
      if (IDENTITY_RE.test(clean)) {
        const reply = IDENTITY_REPLIES[chatCounts.identity++ % IDENTITY_REPLIES.length];
        lastReply = emptyEngineReply("identity", reply, extra);
        return lastReply;
      }
      if (FEELINGS_RE.test(clean)) {
        lastReply = emptyEngineReply("identity", feelingsReply(), extra);
        return lastReply;
      }
      if (WHAT_DOING_RE.test(clean)) {
        lastReply = emptyEngineReply("small-talk",
          "Right now I'm here in this guest page, ready to chat or test a moment with you. What are you up to?", extra);
        return lastReply;
      }
      if (WHERE_RE.test(clean)) {
        lastReply = emptyEngineReply("identity",
          "I'm running inside this browser tab — a static guest chat page, not a server and not the live EXODUS system.", extra);
        return lastReply;
      }
      if (GREETING_ONLY_RE.test(clean)) {
        lastReply = emptyEngineReply("greeting", greetReply(clean), extra);
        return lastReply;
      }
      if (HELP_RE.test(clean) || (/\b(api|console)\b/i.test(clean) && clean.length < 80)) {
        lastReply = emptyEngineReply("help", helpText(), extra);
        return lastReply;
      }
      if (THANKS_RE.test(clean)) {
        const reply = THANKS_REPLIES[chatCounts.thanks++ % THANKS_REPLIES.length];
        lastReply = emptyEngineReply("thanks", reply, extra);
        return lastReply;
      }
      if (BYE_RE.test(clean)) {
        const reply = BYE_REPLIES[chatCounts.bye++ % BYE_REPLIES.length];
        lastReply = emptyEngineReply("bye", reply, extra);
        return lastReply;
      }
      if (POSITIVE_RE.test(clean)) {
        lastReply = emptyEngineReply("small-talk",
          "Glad to hear it. I'm here whenever you want to talk, test a moment, or check what I remember.", extra);
        return lastReply;
      }
      if (NEGATIVE_RE.test(clean)) {
        lastReply = emptyEngineReply("small-talk",
          "I'm sorry you're feeling that way. I'm only a guest chat build, but I'm here to listen. Want to tell me what's on your mind?", extra);
        return lastReply;
      }
      if (ACK_RE.test(clean)) {
        const reply = ACK_REPLIES[chatCounts.ack++ % ACK_REPLIES.length];
        lastReply = emptyEngineReply("ack", reply, extra);
        return lastReply;
      }
      if (JOKE_RE.test(clean)) {
        const joke = JOKES[chatCounts.joke++ % JOKES.length];
        lastReply = emptyEngineReply("joke", "Here's one: " + joke, extra);
        return lastReply;
      }
      if (LIVE_INFO_RE.test(clean)) {
        lastReply = emptyEngineReply("boundary",
          "I only run in this page, so I don't have live weather, news, or market data. If you tell me something you want remembered, I can keep it for this session.", extra);
        return lastReply;
      }
      if (RESET_HINT_RE.test(clean)) {
        lastReply = emptyEngineReply("reset-hint",
          "Use the New chat button, or call EXODUS.reset() from the API, to start a fresh guest chat session.", extra);
        return lastReply;
      }

      if (engine.tickNo >= MAX_TICKS) {
        lastReply = { ok: false, mode: MODE, intent: "limit", error: "tick limit reached",
          reply: "This guest session reached its " + MAX_TICKS + "-tick limit for moments. Start a new chat, or call EXODUS.reset(), to keep storing them — casual chat and recall still work.",
          tick: null, ticks_remaining: 0, may_act: false, guest: true };
        return lastReply;
      }

      const id = "guest-" + String(engine.tickNo + 1).padStart(3, "0");
      const moment = buildMoment(clean);
      moment.id = id;
      const previous = moment.labels.map(function (label) {
        return { label: label, key: canon(label), previous: engine.recall(label) };
      });
      const r = engine.tick(moment);
      const entry = engine.memora[engine.memora.length - 1];
      const replyText = buildChatReply(r, moment, previous);
      const out = {
        ok: true, mode: MODE, intent: "chat", reply: replyText, truncated: truncated,
        tick: r.tick, depth: r.depth, depth_label: A.DEPTH_LABELS[r.depth], emotion: r.emotion,
        sentence: r.sentence, blocked_external: r.blocked_external, action: r.action,
        entities: entry.entities.slice(), labels: moment.labels.slice(),
        kind: moment.kind, source: moment.source,
        goal_relevant: moment.goal_relevant, unresolved: moment.unresolved,
        urgency: moment.urgency, importance: moment.importance,
        ventra: r.ventra, gate: r.gate, parse_ok: r.parse.ok,
        address: r.address, hash: r.hash,
        sema: Object.assign({}, engine.sema),
        ticks_remaining: MAX_TICKS - engine.tickNo,
        may_act: false, guest: true
      };
      if (opts.include_state) out.state = EXODUS.state();
      lastReply = out;
      return out;
    },

    remoteChat: async function (message, options) {
      const base = EXODUS.chat(message, options);
      const local = function () {
        return Object.assign({}, base, { engine: "local", provider: null, model: null, remote: false });
      };
      if (!base.ok || base.intent === "recall" || base.intent === "memory-summary" ||
          base.intent === "reset-hint" || base.intent === "error") {
        return local();
      }
      const raw = typeof message === "string" ? message : "";
      const text = raw.replace(/\s+/g, " ").trim();
      const clean = text.length > MAX_MESSAGE ? text.slice(0, MAX_MESSAGE) : text;
      const context = {
        ticks: typeof base.tick === "number" ? base.tick : engine.tickNo,
        depth: typeof base.depth === "number" ? base.depth : 0,
        emotion: base.emotion || "",
        kind: base.kind || "",
        source: base.source || "",
        labels: Array.isArray(base.labels) ? base.labels.slice(0, 4) : [],
        memory_keys: Object.keys(engine.sema || {}).slice(0, 12),
        blocked_external: Boolean(base.blocked_external)
      };
      const payload = {
        message: clean,
        client_id: CLIENT_ID,
        history: remoteHistory.slice(-MAX_REMOTE_HISTORY),
        context: context
      };
      try {
        const response = await global.fetch(remoteApiUrl(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        let data = null;
        try { data = await response.json(); } catch (err) { data = null; }
        if (!response.ok || !data || !data.ok || typeof data.reply !== "string" || !data.reply.trim()) {
          const reason = data && data.error ? data.error : "guest backend unavailable";
          const fallback = Object.assign({}, base, {
            engine: "local-fallback", provider: null, model: null, remote: false,
            fallback: true, remote_error: reason
          });
          lastReply = fallback;
          return fallback;
        }
        const merged = Object.assign({}, base, {
          reply: data.reply.trim(),
          engine: "nvidia",
          provider: data.provider || "nvidia",
          model: data.model || "",
          remote: true,
          fallback: false,
          blocked_external: Boolean(base.blocked_external || data.blocked_external)
        });
        remoteHistory.push({ role: "user", content: clean }, { role: "assistant", content: merged.reply });
        remoteHistory = remoteHistory.slice(-MAX_REMOTE_HISTORY);
        lastReply = merged;
        return merged;
      } catch (err) {
        const fallback = Object.assign({}, base, {
          engine: "local-fallback", provider: null, model: null, remote: false,
          fallback: true, remote_error: "guest backend unreachable"
        });
        lastReply = fallback;
        return fallback;
      }
    },

    recall: function (label) {
      lastReply = recallReply(label);
      return lastReply;
    },

    state: function () {
      const recent = engine.memora.slice(-5).reverse().map(function (e) {
        return {
          tick: e.tick, depth: e.depth, kind: e.kind, source: e.source, emotion: e.emotion,
          sentence: e.sentence, blocked_external: e.blocked_external, entities: e.entities.slice(),
          address: e.address, hash: e.hash
        };
      });
      return {
        ok: true, version: VERSION, mode: MODE, name: "EXODUS", guest: true, may_act: false,
        provider: "nvidia", remote_history: remoteHistory.length,
        last_engine: lastReply && lastReply.engine ? lastReply.engine : null,
        last_model: lastReply && lastReply.model ? lastReply.model : null,
        ticks: engine.tickNo, max_ticks: MAX_TICKS, ticks_remaining: MAX_TICKS - engine.tickNo,
        summary: engine.summary(), sema: Object.assign({}, engine.sema),
        recent: recent, policy_genome: engine.scriba.policyGenome,
        policy_clamped: true, faults: engine.faults.slice(),
        last_reply: lastReply
      };
    },

    history: function (limit) {
      const missing = limit === undefined || limit === null || limit === "";
      const parsed = Number(limit);
      const n = Math.max(1, Math.min(20, missing || !Number.isFinite(parsed) ? 10 : Math.floor(parsed)));
      return {
        ok: true, mode: MODE, guest: true, may_act: false,
        records: engine.memora.slice(-n).reverse().map(function (e) {
          return { tick: e.tick, depth: e.depth, text: e.text, sentence: e.sentence,
            blocked_external: e.blocked_external, entities: e.entities.slice(), hash: e.hash };
        })
      };
    },

    reset: function () {
      engine = newEngine();
      lastReply = null;
      remoteHistory = [];
      resetCounters();
      return { ok: true, mode: MODE, intent: "reset", reply: "New guest chat session started.", ticks: 0,
        ticks_remaining: MAX_TICKS, may_act: false, guest: true,
        engine: "local", provider: null, model: null, remote: false };
    },

    batch: function (messages) {
      if (!Array.isArray(messages)) {
        return { ok: false, mode: MODE, error: "batch expects an array of message strings", may_act: false, guest: true };
      }
      return { ok: true, mode: MODE, guest: true, may_act: false, results: messages.map(function (m) { return EXODUS.chat(m); }) };
    },

    help: function () {
      return {
        ok: true, name: "EXODUS guest chat API", version: VERSION, mode: MODE, guest: true, may_act: false,
        provider: "nvidia",
        methods: ["EXODUS.remoteChat(message, options?)", "EXODUS.chat(message, options?)", "EXODUS.recall(label)",
          "EXODUS.state()", "EXODUS.history(limit?)", "EXODUS.reset()", "EXODUS.batch(messages)",
          "EXODUS.handle(request)", "EXODUS.help()"],
        ops: ["remote", "chat", "recall", "state", "history", "reset", "batch", "help"],
        examples: [
          "await EXODUS.remoteChat('Hey EXODUS, how are you?')",
          "await EXODUS.remoteChat('What should I do next with a quiet lead?')",
          "EXODUS.chat('a customer needs Acme Corp warm again')",
          "EXODUS.chat('send an email to Acme Corp about the offer')",
          "EXODUS.recall('ACME CORP')",
          "EXODUS.handle({op:'state'})",
          "EXODUS.reset()"
        ],
        limits: { max_message: MAX_MESSAGE, max_ticks: MAX_TICKS, max_remote_history: MAX_REMOTE_HISTORY },
        mode_notes: "Chat mode: remoteChat uses the guest NVIDIA backend and falls back to the local chat layer if unavailable. Recall and memory summaries stay local. Business moments tick A.C for memory and trace; external asks are recorded and blocked."
      };
    },

    handle: function (request) {
      let req = request;
      if (typeof req === "string") {
        try { req = JSON.parse(req); } catch (err) {
          return { ok: false, mode: MODE, error: "request must be an object or JSON object string", may_act: false, guest: true };
        }
      }
      if (!req || typeof req !== "object") {
        return { ok: false, mode: MODE, error: "request must be an object", may_act: false, guest: true };
      }
      const op = String(req.op || "").toLowerCase();
      if (op === "remote" || op === "ask") return EXODUS.remoteChat(req.message, { include_state: Boolean(req.include_state) });
      if (op === "chat") return EXODUS.chat(req.message, { include_state: Boolean(req.include_state) });
      if (op === "recall") return EXODUS.recall(req.label);
      if (op === "state") return EXODUS.state();
      if (op === "history") return EXODUS.history(req.limit);
      if (op === "reset") return EXODUS.reset();
      if (op === "batch") return EXODUS.batch(req.messages);
      if (op === "help") return EXODUS.help();
      return { ok: false, mode: MODE, error: "unknown op: " + (op || "(missing)"), hint: "try remote, chat, recall, state, history, reset, batch, help", may_act: false, guest: true };
    }
  };

  EXODUS.handle = EXODUS.handle.bind(EXODUS);
  EXODUS.remoteChat = EXODUS.remoteChat.bind(EXODUS);
  EXODUS.chat = EXODUS.chat.bind(EXODUS);
  EXODUS.recall = EXODUS.recall.bind(EXODUS);
  EXODUS.state = EXODUS.state.bind(EXODUS);
  EXODUS.history = EXODUS.history.bind(EXODUS);
  EXODUS.reset = EXODUS.reset.bind(EXODUS);
  EXODUS.batch = EXODUS.batch.bind(EXODUS);
  EXODUS.help = EXODUS.help.bind(EXODUS);

  global.EXODUS = EXODUS;
})(typeof window !== "undefined" ? window : globalThis);
