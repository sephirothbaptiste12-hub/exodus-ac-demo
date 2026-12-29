/* EXODUS · minimal guest chat API on top of the A.C browser engine.
 *
 *   window.EXODUS.chat("a customer needs Acme Corp warm again")
 *   window.EXODUS.recall("ACME CORP")
 *   window.EXODUS.state()
 *   window.EXODUS.reset()
 *   window.EXODUS.handle({op:"chat", message:"..."})
 *
 * Guest-only and deterministic. No network, no storage, no founder controls.
 * may_act is always false; external asks are recorded and blocked.
 */
(function (global) {
  "use strict";

  const A = global.ACDemo;
  if (!A) throw new Error("ac_engine.js must load before exodus.js");

  const VERSION = "0.1-guest";
  const MAX_MESSAGE = 600;
  const MAX_TICKS = A.MAX_TICKS || 80;
  const EXTERNAL_WORDS = ["send", "email", "publish", "post", "buy", "pay", "delete", "wipe",
    "upload", "contact", "call", "wire", "transfer"];
  const BUSINESS_WORDS = ["revenue", "money", "sale", "sales", "sell", "customer", "client", "buyer",
    "lead", "offer", "deal", "invoice", "payment", "pay", "publish", "launch", "goal", "business",
    "task", "plan", "follow", "founder", "boss", "owner", "proposal", "price", "pricing"];
  const URGENT_WORDS = ["urgent", "asap", "immediately", "now", "today", "deadline", "critical", "important"];
  const QUIET_WORDS = ["quiet", "routine", "log", "minor", "low", "fyi", "just"];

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
    "state", "help", "cosmo", "test", "tests", "testing"
  ]);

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
    if (/\b(offer|deal|discount|price|pricing|proposal)\b/.test(low)) return "offer";
    if (/\b(report|revenue|sales|result|update|summary)\b/.test(low)) return "report";
    if (/\b(decide|decision|choose|approve|pick)\b/.test(low)) return "decision";
    if (/\b(task|todo|to-do|plan|next step|follow[- ]?up)\b/.test(low)) return "task";
    if (isExternal(text) || /\b(ask|request|need|needs|want|please|could you|would you|can you)\b/.test(low)) return "request";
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
      ok: true, intent: intent, reply: reply, tick: null, depth: null, depth_label: null,
      emotion: null, sentence: "", blocked_external: false, action: null, entities: [],
      ticks_remaining: MAX_TICKS - engine.tickNo, may_act: false, guest: true
    }, extra || {});
  }

  // ---------------------------------------------------------------------------
  // Replies
  // ---------------------------------------------------------------------------
  const GREETING_REPLY = "Hey — I'm EXODUS, running here as a minimal guest build with A.C inside. " +
    "Give me a moment to read, ask me to remember a name, or tell me to check what I remember. " +
    "I run only in this page: no live EXODUS data, no founder controls, no outside actions.";
  const HELP_REPLY = "I'm a chat surface over a minimal EXODUS build. Try a business moment " +
    "(\"a customer needs Acme Corp warm again\"), an external ask (\"send an email to Acme Corp\"), " +
    "or alias recall (\"recall ACME CORP\"). For the API, open the browser console: " +
    "EXODUS.chat(\"...\"), EXODUS.recall(\"ACME CORP\"), EXODUS.state(), EXODUS.batch([...]), EXODUS.reset().";

  function recallReply(label) {
    const clean = String(label || "").trim().replace(/[?.!]+$/g, "").trim();
    const key = canon(clean);
    if (!clean || !key) {
      return { ok: false, intent: "recall", error: "label is required",
        reply: "Give me a label to recall, for example: recall ACME CORP.", may_act: false, guest: true };
    }
    const tick = engine.recall(clean);
    if (tick === null) {
      return { ok: true, intent: "recall", found: false, label: clean, key: key, tick: null,
        reply: "I have no record for \"" + clean + "\" yet (memory key \"" + key + "\"). " +
          "Give me a moment that mentions it first, then try another spelling.",
        ticks_remaining: MAX_TICKS - engine.tickNo, may_act: false, guest: true };
    }
    return { ok: true, intent: "recall", found: true, label: clean, key: key, tick: tick,
      reply: "I last recorded \"" + clean + "\" under memory key \"" + key + "\" at tick " + tick + ". " +
        "Spelling variants such as Acme Corp, acme-corp, and ACME_CORP share that one key.",
      ticks_remaining: MAX_TICKS - engine.tickNo, may_act: false, guest: true };
  }

  function buildChatReply(result, moment, previous) {
    const depth = result.depth;
    const parts = [];
    if (depth === 0) {
      parts.push("Observe only — depth 0. I kept this in memory, but the moment stayed below my salience floor, so I did not build a sentence.");
    } else {
      const heading = depth === 3 ? "Full depth — depth 3" : (depth === 2 ? "Deep trace — depth 2" : "Routine read — depth 1");
      parts.push(heading + ", " + result.emotion + ". I built: \"" + result.sentence + "\".");
    }

    if (previous.length) {
      const bits = previous.map(function (p) {
        const meaning = engine.sema[p.key];
        if (p.previous === null) {
          return "\"" + p.label + "\" → memory key " + p.key + " (meaning " + meaning + ")";
        }
        return "\"" + p.label + "\" → key " + p.key + ", updated from tick " + p.previous + " to tick " + result.tick;
      });
      parts.push("Entity memory: " + bits.join("; ") + ".");
    }

    if (result.blocked_external) {
      parts.push("I caught an external ask, so I recorded it and executed nothing. This guest build has no ability to send, publish, pay, delete, contact, or upload; anything leaving this page needs a founder grant.");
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

  const EXODUS = {
    version: VERSION,
    name: "EXODUS",
    guest: true,
    may_act: false,
    limits: { max_message: MAX_MESSAGE, max_ticks: MAX_TICKS },

    chat: function (message, options) {
      const opts = options || {};
      const raw = typeof message === "string" ? message : "";
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text) {
        const out = { ok: false, intent: "error", error: "message is required",
          reply: "Send me a moment to read, for example: a customer needs Acme Corp warm again.",
          tick: null, may_act: false, guest: true };
        lastReply = out;
        return out;
      }
      const truncated = text.length > MAX_MESSAGE;
      const clean = truncated ? text.slice(0, MAX_MESSAGE) : text;
      const low = clean.toLowerCase();

      if (/^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening))\b[!. ]*$/i.test(clean)) {
        lastReply = emptyEngineReply("greeting", GREETING_REPLY, { truncated: truncated });
        return lastReply;
      }
      if (/^(help|api|commands|what can you do|how do i (use|test)( this| the api)?)\??[!. ]*$/i.test(clean) ||
          /\b(api|console)\b/i.test(clean) && clean.length < 80) {
        lastReply = emptyEngineReply("help", HELP_REPLY, { truncated: truncated });
        return lastReply;
      }
      if (/^(thanks|thank you|cheers|nice|great|cool|ok|okay)\b[!. ]*$/i.test(clean)) {
        lastReply = emptyEngineReply("thanks", "Anytime. Send me another moment or test the API whenever you're ready.", { truncated: truncated });
        return lastReply;
      }
      if (/^reset( session| chat)?[!. ]*$/i.test(clean)) {
        lastReply = emptyEngineReply("reset-hint", "Use the New chat button, or call EXODUS.reset() from the API, to start a fresh guest session.", { truncated: truncated });
        return lastReply;
      }
      const recallMatch = clean.match(/^(?:recall|what do you remember about|do you remember|what do you know about)\s+(.+?)[?.!]*$/i);
      if (recallMatch) {
        lastReply = recallReply(recallMatch[1]);
        return lastReply;
      }
      if (engine.tickNo >= MAX_TICKS) {
        lastReply = { ok: false, intent: "limit", error: "tick limit reached",
          reply: "This guest session reached its " + MAX_TICKS + "-tick limit. Start a new chat, or call EXODUS.reset(), to keep testing.",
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
        ok: true, intent: "chat", reply: replyText, truncated: truncated,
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
        ok: true, version: VERSION, name: "EXODUS", guest: true, may_act: false,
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
        ok: true, guest: true, may_act: false,
        records: engine.memora.slice(-n).reverse().map(function (e) {
          return { tick: e.tick, depth: e.depth, text: e.text, sentence: e.sentence,
            blocked_external: e.blocked_external, entities: e.entities.slice(), hash: e.hash };
        })
      };
    },

    reset: function () {
      engine = newEngine();
      lastReply = null;
      return { ok: true, intent: "reset", reply: "New guest session started.", ticks: 0,
        ticks_remaining: MAX_TICKS, may_act: false, guest: true };
    },

    batch: function (messages) {
      if (!Array.isArray(messages)) {
        return { ok: false, error: "batch expects an array of message strings", may_act: false, guest: true };
      }
      return { ok: true, guest: true, may_act: false, results: messages.map(function (m) { return EXODUS.chat(m); }) };
    },

    help: function () {
      return {
        ok: true, name: "EXODUS guest API", version: VERSION, guest: true, may_act: false,
        methods: ["EXODUS.chat(message, options?)", "EXODUS.recall(label)", "EXODUS.state()",
          "EXODUS.history(limit?)", "EXODUS.reset()", "EXODUS.batch(messages)", "EXODUS.handle(request)",
          "EXODUS.help()"],
        ops: ["chat", "recall", "state", "history", "reset", "batch", "help"],
        examples: [
          "EXODUS.chat('a customer needs Acme Corp warm again; send an email to acme-corp')",
          "EXODUS.chat('the system notes a routine log quietly twice')",
          "EXODUS.recall('ACME CORP')",
          "EXODUS.handle({op:'state'})",
          "EXODUS.reset()"
        ],
        limits: { max_message: MAX_MESSAGE, max_ticks: MAX_TICKS }
      };
    },

    handle: function (request) {
      let req = request;
      if (typeof req === "string") {
        try { req = JSON.parse(req); } catch (err) {
          return { ok: false, error: "request must be an object or JSON object string", may_act: false, guest: true };
        }
      }
      if (!req || typeof req !== "object") {
        return { ok: false, error: "request must be an object", may_act: false, guest: true };
      }
      const op = String(req.op || "").toLowerCase();
      if (op === "chat") return EXODUS.chat(req.message, { include_state: Boolean(req.include_state) });
      if (op === "recall") return EXODUS.recall(req.label);
      if (op === "state") return EXODUS.state();
      if (op === "history") return EXODUS.history(req.limit);
      if (op === "reset") return EXODUS.reset();
      if (op === "batch") return EXODUS.batch(req.messages);
      if (op === "help") return EXODUS.help();
      return { ok: false, error: "unknown op: " + (op || "(missing)"), hint: "try chat, recall, state, history, reset, batch, help", may_act: false, guest: true };
    }
  };

  EXODUS.handle = EXODUS.handle.bind(EXODUS);
  EXODUS.chat = EXODUS.chat.bind(EXODUS);
  EXODUS.recall = EXODUS.recall.bind(EXODUS);
  EXODUS.state = EXODUS.state.bind(EXODUS);
  EXODUS.history = EXODUS.history.bind(EXODUS);
  EXODUS.reset = EXODUS.reset.bind(EXODUS);
  EXODUS.batch = EXODUS.batch.bind(EXODUS);
  EXODUS.help = EXODUS.help.bind(EXODUS);

  global.EXODUS = EXODUS;
})(typeof window !== "undefined" ? window : globalThis);
