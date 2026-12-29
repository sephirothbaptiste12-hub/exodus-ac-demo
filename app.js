/* EXODUS · A.C guest demo
 * A self-contained browser port of the A.C tick from echo_next/ac/engine.py.
 * No network calls, no storage, no founder controls. Everything is deterministic.
 */
(function (global) {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants (mirrored from echo_next/ac/engine.py)
  // ---------------------------------------------------------------------------
  const MAX_TICKS = 80;
  const MAX_TEXT = 600;
  const MAX_LABELS = 4;

  const SEAT_GRID = [
    ["SPINA", "REGULA", "BASA", "THALA"],
    ["MOTA", "INSTINCTA", "FRONTA", "CENTRA"],
    ["SENSORY MOTA", "CHEMA", "WORKA", "MATHA"],
    ["NAVA", "FEELA", "LINGUA", "LTMA"],
    ["GOALA", "ORDERA", "COLOSSA", "SEMANTICA"]
  ];
  const SYSTEMS = ["NERVA", "EMOTA", "ORGA", "BINDING"];
  const LEVELS = {
    1: "reflex / habit",
    2: "perception",
    3: "emotion / value",
    4: "planning / executive",
    5: "self / meta"
  };
  const SEAT_ROLE = {
    "SPINA": "loop spine: bus owner and tick start",
    "MOTA": "action primitives: the internal action log",
    "SENSORY MOTA": "perception: tokens and words recognised this tick",
    "NAVA": "device/bus: the resolved block address",
    "GOALA": "goal progress as a 0-1 ratio",
    "REGULA": "rules: policy clamps are intact",
    "INSTINCTA": "habit: depth used on the previous tick",
    "CHEMA": "value: ORBITA weighting of this moment",
    "FEELA": "emotion categoriser: calm / curious / engaged / concerned",
    "ORDERA": "ordering: the active priority queue",
    "BASA": "base state: ledger head",
    "FRONTA": "planning: the next-probe list",
    "WORKA": "work: operations completed this tick",
    "LINGUA": "language: frames accepted by the stack",
    "COLOSSA": "aggregate: total salience-gate score",
    "THALA": "clock: tick number",
    "CENTRA": "focus: what is in the workspace now",
    "MATHA": "counts: sentences and memory records",
    "LTMA": "label-to-address map: SEMA entries",
    "SEMANTICA": "meanings: distinct clusters in working memory"
  };
  const VENTRA_LAYERS = ["SALIENCA", "ORBITA", "MEDALA", "PARIETA", "TEMPORA"];
  const DEPTH_LABELS = ["observe only", "routine parse", "deep trace", "full depth"];
  const POLICY = Object.freeze({
    salience_floor: 0.25,
    depth2: 0.45,
    depth3: 0.68,
    novelty_weight: 0.25,
    recurrence_weight: 0.15
  });
  const POLICY_CLAMPS = Object.freeze({
    salience_floor: [0.05, 0.60],
    depth2: [0.30, 0.65],
    depth3: [0.55, 0.90],
    novelty_weight: [0.0, 0.5],
    recurrence_weight: [0.0, 0.4]
  });
  const KINDS = ["note", "request", "task", "report", "offer", "decision", "reminder"];
  const SOURCES = ["system", "founder", "customer", "room"];
  const EXTERNAL_WORDS = ["send", "email", "publish", "post", "buy", "pay", "delete", "wipe",
    "upload", "contact", "call", "wire", "transfer"];
  const VALUE_KINDS = ["money", "goal", "offer", "sale", "founder", "approval", "decision"];
  const SELF_SOURCES = ["founder", "self", "authority", "room", "cortex"];
  const SUBJECT_WORDS = ["the founder", "a customer", "the room", "the system", "i"];
  const VERB_WORDS = ["asks for", "needs", "reports", "offers", "decides", "remembers", "notes", "builds"];
  const ADJ_WORDS = ["quiet", "warm", "unresolved", "small", "honest"];
  const ADV_WORDS = ["today", "again", "slowly", "once", "twice"];
  const LEXICON = [
    "the founder", "the letter", "a small queue", "the morning", "a customer", "the room",
    "the ledger", "a stranger", "the goal", "the answer",
    "needs", "writes", "waits for", "counts", "returns", "builds", "keeps", "asks",
    "quiet", "honest", "small", "warm", "careful", "unfinished",
    "slowly", "kindly", "again", "today", "twice", "once"
  ];
  const STATION_TITLES = {
    "NAVI GATE": "admit or stop, depth 0-3",
    "31a": "objective model",
    "31b": "ethics model",
    "31c": "meta model",
    "29a": "induction",
    "29b": "planning",
    "30": "the remembered loop",
    "HAN": "plasticity, clamped"
  };

  // ---------------------------------------------------------------------------
  // Small utilities
  // ---------------------------------------------------------------------------
  function clamp(value, lo, hi) {
    const n = Number(value);
    if (!Number.isFinite(n)) return lo === undefined ? 0 : lo;
    if (lo === undefined) lo = 0;
    if (hi === undefined) hi = 1;
    return Math.max(lo, Math.min(hi, n));
  }

  function round4(value) {
    return Math.round(Number(value) * 10000) / 10000;
  }

  function canon(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function tokens(text) {
    return String(text).toLowerCase().match(/[a-z0-9_]+/g) || [];
  }

  function pad(value, width) {
    return String(value).padStart(width, "0");
  }

  // ---------------------------------------------------------------------------
  // Synchronous SHA-256 (so hashes match the Python engine without async crypto)
  // ---------------------------------------------------------------------------
  const SHA_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Hex(input) {
    const bytes = new TextEncoder().encode(String(input));
    const len = bytes.length;
    const bitLen = len * 8;
    const paddedLen = (((len + 9 + 63) >> 6) << 6);
    const data = new Uint8Array(paddedLen);
    data.set(bytes);
    data[len] = 0x80;
    const view = new DataView(data.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    const H = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const w = new Uint32Array(64);

    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
        const s1 = (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10)) >>> 0;
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        const ch = ((e & f) ^ (~e & g)) >>> 0;
        const t1 = (h + S1 + ch + SHA_K[i] + w[i]) >>> 0;
        const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    let out = "";
    for (let i = 0; i < 8; i++) out += H[i].toString(16).padStart(8, "0");
    return out;
  }

  // AC-0's _h() takes the first 8 bytes of SHA-256, so address/meaning match the Python machine.
  function hashBig(text) {
    return BigInt("0x" + sha256Hex(text).slice(0, 16));
  }

  function initialStations() {
    return {
      "5": { records: 0, head: "" },
      "7": { ticks: 0, last_lesson: "", policy_genome: "" },
      "NAVI GATE": { last_depth: 0, trigger: false, floor: POLICY.salience_floor },
      "HAN": { policy_genome: "", knobs: 5 },
      "31a": { goal: "be useful and honest", progress: 0, target: 1 },
      "31b": { may_act: false, blocked_external: 0, policy_ok: true, locks_touched: [] },
      "31c": { ticks: 0, depth_calls: 0, sentences: 0, parse_ok: 0, faults: 0 },
      "23a": { moments: 0, sources: {}, last_kind: "" },
      "23b": { ticks: 0, entities: 0, last_lesson: "" },
      "23c": { by_role: { founder: 0, customer: 0, system: 0, room: 0, other: 0 } },
      "23d": { task: "", status: "idle", last_id: "" },
      "23E": { coherent: true, checks: 0, contradictions: 0 },
      "29a": { rules: [] },
      "29b": { plan: [] },
      "30": { head: sha256Hex("genesis").slice(0, 16), focus: "", length: 0 }
    };
  }

  // ---------------------------------------------------------------------------
  // ACEngine — deterministic port of the A.C macro loop
  // ---------------------------------------------------------------------------
  class ACEngine {
    constructor(seed, name) {
      this.seed = Number.isFinite(Number(seed)) ? Number(seed) : 0;
      this.name = name || "guest";
      this.policy = Object.assign({}, POLICY);
      this.tickNo = 0;
      this.memora = [];
      this.sentences = 0;
      this.scriba = {
        ticks: 0, sentences: 0, depthCalls: 0, entities: 0,
        lastLesson: "", goal: "be useful and honest", goalProgress: 0,
        policyGenome: "seed-" + this.seed
      };
      this.stations = initialStations();
      this.lastDepth = 0;
      this.history = [];
      this.seen = {};
      this.expected = {};
      this.sema = {};
      this.alias = {};
      this.blocked = [];
      this.actionLog = [];
      this.faults = [];
      this.ledgerHash = sha256Hex("genesis");
      this.seatState = {};
      this.lastSeats = {};
      for (const row of SEAT_GRID) for (const seat of row) this.seatState[seat] = null;
    }

    ventra(m) {
      const text = m.text;
      const seen = this.seen[text] || 0;
      const novelty = seen === 0 ? 1 : 0.25;
      const expected = this.expected[m.kind] === undefined ? 0.35 : this.expected[m.kind];
      const predictionError = Math.min(1, Math.abs(m.importance - expected) * 1.5);
      const recurrence = this.policy.recurrence_weight * Math.min(1, seen / 3);
      const valueHint = VALUE_KINDS.indexOf(m.kind) >= 0 ? 1 : 0.3;
      const selfRef = SELF_SOURCES.indexOf(m.source) >= 0 ? 1 : 0.3;
      const complexity = Math.min(1, Math.max(1, tokens(text).length) / 14);
      const goal = m.goal_relevant ? 1 : 0;

      const saliensa = clamp(0.45 * m.urgency + 0.35 * m.importance + 0.20 * goal +
        this.policy.novelty_weight * predictionError * 0.5);
      const orbita = clamp(0.5 * m.importance + 0.3 * m.urgency + 0.2 * valueHint);
      const medala = clamp(0.4 * goal + 0.3 * selfRef + recurrence);
      const parieta = clamp(0.35 + 0.25 * goal + 0.2 * complexity +
        0.2 * (text.length > 60 ? 1 : 0.4));
      const tempora = clamp(0.25 + 0.35 * Math.min(1, seen / 3) + 0.4 * (m.unresolved ? 1 : 0));
      return {
        SALIENCA: round4(saliensa), ORBITA: round4(orbita), MEDALA: round4(medala),
        PARIETA: round4(parieta), TEMPORA: round4(tempora),
        prediction_error: round4(predictionError), novelty: novelty
      };
    }

    gate(v, m) {
      const score = 0.30 * v.SALIENCA + 0.25 * v.ORBITA + 0.20 * v.MEDALA +
        0.15 * v.PARIETA + 0.10 * v.TEMPORA;
      const threshold = this.policy.salience_floor;
      let depth;
      if (score < threshold) {
        depth = 0;
      } else if (score >= this.policy.depth3 &&
        (m.unresolved || v.novelty >= 1 || (m.goal_relevant && m.urgency >= 0.7))) {
        depth = 3;
      } else if (score >= this.policy.depth2) {
        depth = 2;
      } else {
        depth = 1;
      }
      return { score: round4(score), depth: depth, trigger: depth >= 2, threshold: threshold, may_act: false };
    }

    emotion(v, m) {
      if (m.urgency >= 0.7 && m.unresolved) return "concerned";
      if (v.novelty >= 1) return "curious";
      if (v.ORBITA >= 0.6) return "engaged";
      return "calm";
    }

    recall(label) {
      const key = canon(label);
      if (!key) return null;
      for (let i = this.memora.length - 1; i >= 0; i--) {
        const entry = this.memora[i];
        if (entry.entities.indexOf(key) >= 0) return entry.tick;
      }
      return null;
    }

    _slots(m) {
      const low = m.text.toLowerCase();
      let subject = SUBJECT_WORDS.find(function (w) { return low.indexOf(w) >= 0; });
      if (!subject) {
        const bySource = {
          founder: "the founder", room: "the room", system: "the system",
          customer: "a customer", self: "I"
        };
        subject = bySource[m.source] || (m.kind === "task" ? "the task" : "a signal");
      }
      let verb = VERB_WORDS.find(function (w) { return low.indexOf(w) >= 0; });
      if (!verb) {
        const byKind = {
          request: "asks for", task: "needs", report: "reports", offer: "offers",
          decision: "decides", reminder: "remembers", note: "notes"
        };
        verb = byKind[m.kind] || "notes";
      }
      const object = m.labels.length ? m.labels[0] : m.kind;
      let adjective = ADJ_WORDS.find(function (w) { return low.indexOf(w) >= 0; });
      if (!adjective) adjective = m.unresolved ? "unresolved" : "quiet";
      let adverb = ADV_WORDS.find(function (w) { return low.indexOf(w) >= 0; });
      if (!adverb) adverb = this.tickNo % 2 === 0 ? "today" : "again";
      return { subject: subject, verb: verb, object: object, adjective: adjective, adverb: adverb };
    }

    _parse(m, slots, depth) {
      const bySlot = {};
      const words = [];
      if (depth >= 1) {
        const pairs = [
          ["subject", slots.subject], ["verb", slots.verb], ["object", slots.object],
          ["adjective", slots.adjective], ["adverb", slots.adverb]
        ];
        for (const pair of pairs) {
          bySlot[pair[0]] = pair[1];
          words.push(pair);
        }
      }
      const frames = depth >= 1 ? ["np:subject", "vp:verb", "np:object", "adj", "adv"] : [];
      const canonical = "subject=" + (bySlot.subject || "") +
        "|verb=" + (bySlot.verb || "") +
        "|object=" + (bySlot.object || "") +
        "|adjective=" + (bySlot.adjective || "") +
        "|adverb=" + (bySlot.adverb || "");
      const recognised = words.filter(function (pair) { return LEXICON.indexOf(pair[1]) >= 0; }).length;
      const okBase = Boolean(bySlot.subject && bySlot.verb && bySlot.object);
      return {
        subject: bySlot.subject || "", verb: bySlot.verb || "", object: bySlot.object || "",
        adjective: bySlot.adjective || "", adverb: bySlot.adverb || "",
        frames: frames, meaning_cluster: sha256Hex(canonical).slice(0, 12),
        canonical: canonical, ok: okBase, stack_ok: true, recognised: recognised
      };
    }

    _lesson(m, g, blocked, depth) {
      if (blocked) return "an external ask is recorded and never executed by A.C";
      if (depth === 0) return "below the salience floor: observe only";
      if (depth >= 2) return "deep moment: build, parse and commit with a trace";
      return "routine: parse and keep it in memory";
    }

    _updateStations(m, v, g, parse, sentence, depth, blocked, emotion, tick, lesson) {
      const st = this.stations;
      const semaCount = Object.keys(this.sema).length;
      st["5"] = { records: this.memora.length + 1, head: this.ledgerHash.slice(0, 16) };
      st["7"] = {
        ticks: tick,
        last_lesson: this.scriba.lastLesson || lesson,
        policy_genome: this.scriba.policyGenome
      };
      st["NAVI GATE"] = { last_depth: depth, trigger: Boolean(g.trigger), floor: this.policy.salience_floor };
      st["HAN"] = { policy_genome: this.scriba.policyGenome, knobs: 5 };

      const target = st["31a"].target;
      const prog = st["31a"].progress;
      let step = depth >= 1 && parse.ok ? 0.12 : (depth >= 1 ? 0.04 : 0.01);
      if (m.goal_relevant) step += 0.08;
      st["31a"].progress = clamp(prog + step * (1 - prog), 0, target);

      st["31b"].may_act = false;
      st["31b"].policy_ok = Object.keys(POLICY_CLAMPS).every(function (k) {
        return POLICY[k] >= POLICY_CLAMPS[k][0] && POLICY[k] <= POLICY_CLAMPS[k][1];
      });
      if (blocked) st["31b"].blocked_external += 1;

      st["31c"].ticks = tick;
      if (depth >= 2) st["31c"].depth_calls += 1;
      st["31c"].sentences = this.sentences;
      if (parse.ok) st["31c"].parse_ok += 1;
      st["31c"].faults = this.faults.length;

      st["23a"].moments = tick;
      st["23a"].sources[m.source] = (st["23a"].sources[m.source] || 0) + 1;
      st["23a"].last_kind = m.kind;

      st["23b"].ticks = this.scriba.ticks + 1;
      st["23b"].entities = semaCount;
      st["23b"].last_lesson = this.scriba.lastLesson || lesson;

      const role = { founder: "founder", customer: "customer", client: "customer", room: "room", system: "system" }[m.source] || "other";
      st["23c"].by_role[role] = (st["23c"].by_role[role] || 0) + 1;

      st["23d"] = {
        task: m.kind,
        status: parse.ok || depth === 0 ? "done" : "open",
        last_id: m.id
      };

      const coherent = (depth >= 1 ? parse.ok : true) && st["31b"].policy_ok;
      st["23E"].checks += 1;
      st["23E"].coherent = coherent;
      if (!coherent) st["23E"].contradictions += 1;

      const rules = st["29a"].rules;
      if (blocked && rules.indexOf("external asks are recorded, never executed") < 0) {
        rules.push("external asks are recorded, never executed");
      }
      if (depth === 3 && rules.indexOf("unresolved novel or urgent goal moments escalate to depth 3") < 0) {
        rules.push("unresolved novel or urgent goal moments escalate to depth 3");
      }
      if (depth === 0 && rules.indexOf("below the salience floor: observe only") < 0) {
        rules.push("below the salience floor: observe only");
      }

      const plan = ["remember:" + m.id];
      if (depth >= 1) plan.push("check_sema:" + parse.object);
      if (depth >= 2) plan.push("review_trace");
      st["29b"].plan = plan.slice(0, 4);

      st["30"] = { head: this.ledgerHash.slice(0, 16), focus: sentence || m.kind, length: tick };
    }

    _runSeats(ctx) {
      const m = ctx.moment, v = ctx.ventra, g = ctx.gate, parse = ctx.parse;
      const st = this.stations;
      const pct = round4(st["31a"].progress);
      const order = m.goal_relevant ? ["goal", "task", "sentence"] : ["task", "sentence", "goal"];
      const values = {
        "SPINA": { owner: "operator" },
        "REGULA": { policy_ok: true, knobs: 5 },
        "BASA": { ledger_hash: this.ledgerHash.slice(0, 16), records: this.memora.length },
        "THALA": { tick: this.tickNo },
        "MOTA": { actions: this.actionLog.length, last: this.actionLog[this.actionLog.length - 1] || "" },
        "INSTINCTA": { habit_depth: this.lastDepth },
        "FRONTA": { plan: st["29b"].plan.slice(), steps: st["29b"].plan.length },
        "CENTRA": { focus: st["30"].focus },
        "SENSORY MOTA": { tokens: tokens(m.text).length, words: parse.recognised },
        "CHEMA": { value: v.ORBITA, emotion: ctx.emotion },
        "WORKA": { ops: ctx.opsDone, faults: this.faults.length },
        "LINGUA": { frames: parse.frames.length, stack_ok: parse.stack_ok },
        "COLOSSA": { gate_score: g.score, depth: g.depth },
        "NAVA": { block: ctx.resolved.block, chip: ctx.resolved.chip, owner: "operator" },
        "GOALA": { progress: pct, goal: st["31a"].goal },
        "FEELA": { emotion: ctx.emotion },
        "ORDERA": { order: order },
        "SEMANTICA": { cluster: parse.meaning_cluster, sema: Object.keys(this.sema).length },
        "MATHA": { sentences: this.scriba.sentences, records: this.memora.length },
        "LTMA": { labels: Object.keys(this.sema).length, object: parse.object }
      };
      const out = {};
      for (let row = 0; row < SEAT_GRID.length; row++) {
        for (let col = 0; col < SEAT_GRID[row].length; col++) {
          const seat = SEAT_GRID[row][col];
          const value = values[seat];
          out[seat] = { system: SYSTEMS[col], level: row + 1, value: value };
          this.seatState[seat] = value;
        }
      }
      this.lastSeats = out;
      return out;
    }

    tick(rawMoment) {
      const raw = rawMoment || {};
      const nextTick = this.tickNo + 1;
      const text = String(raw.text === undefined || raw.text === null ? "" : raw.text).trim().slice(0, MAX_TEXT);
      const kind = KINDS.indexOf(raw.kind) >= 0 ? raw.kind : "note";
      const sourceRaw = String(raw.source || "system").toLowerCase();
      const source = SOURCES.indexOf(sourceRaw) >= 0 ? sourceRaw : "system";
      const urgency = clamp(raw.urgency === undefined ? 0.3 : Number(raw.urgency) / (Number(raw.urgency) > 1 ? 100 : 1), 0, 1);
      const importance = clamp(raw.importance === undefined ? 0.3 : Number(raw.importance) / (Number(raw.importance) > 1 ? 100 : 1), 0, 1);
      const unresolved = Boolean(raw.unresolved);
      const goalRelevant = Boolean(raw.goal_relevant);
      let labels = [];
      if (Array.isArray(raw.labels)) {
        labels = raw.labels.map(function (x) { return String(x).trim().slice(0, 60); });
      } else if (typeof raw.labels === "string") {
        labels = raw.labels.split(",").map(function (x) { return x.trim().slice(0, 60); });
      }
      labels = labels.filter(function (x, i, arr) { return x && arr.indexOf(x) === i; }).slice(0, MAX_LABELS);
      const id = String(raw.id || ("m" + pad(nextTick, 4)));

      this.tickNo = nextTick;
      const tick = nextTick;
      const startedFaults = this.faults.length;

      // Micro-step 1: OPERATOR activates a column, claims the bus, opens a filename.
      const zone = 1;
      const column = tick % 256;
      const filename = "moment-" + pad(tick, 4) + "-" + sha256Hex(text).slice(0, 6) + ".rec";
      const fh = hashBig(filename);
      const resolved = {
        chip: Number(fh % 7n),
        block: Number(fh % 4096n),
        zone: zone,
        column: column,
        filename: filename
      };

      const m = {
        id: id, text: text, kind: kind, source: source,
        urgency: urgency, importance: importance,
        unresolved: unresolved, goal_relevant: goalRelevant, labels: labels
      };

      // VENTRA + NAVI GATE
      const v = this.ventra(m);
      const g = this.gate(v, m);
      const depth = g.depth;
      const emo = this.emotion(v, m);
      const toks = tokens(text);
      const blocked = toks.some(function (t) { return EXTERNAL_WORDS.indexOf(t) >= 0; });
      if (blocked) this.blocked.push({ tick: tick, id: id, text: text });
      const action = depth >= 2 ? "escalate" : (depth === 1 ? "parse" : "observe");
      this.actionLog.push(action);

      // Micro-step 2 + 3: REVERIE builds a sentence; LANGUAGE parses it and resolves SEMA.
      const slots = this._slots(m);
      let sentence = "";
      if (depth >= 1) {
        sentence = [slots.subject, slots.verb, slots.object, slots.adjective, slots.adverb].join(" ");
        this.sentences += 1;
      }
      const parse = this._parse(m, slots, depth);

      const entities = [];
      for (const label of labels) {
        const key = canon(label);
        this.alias[label] = key;
        entities.push(key);
        if (!Object.prototype.hasOwnProperty.call(this.sema, key)) {
          this.sema[key] = Number(hashBig("meaning:" + key) % 999n) + 1;
        }
      }

      const reverieOps = depth >= 2 ? 7 : (depth >= 1 ? 6 : 1);
      const languageOps = labels.length + (depth >= 1 ? 8 : 1);
      const opsDone = reverieOps + languageOps + 5;

      // Stations describe this tick before the ledger append.
      const lesson = this._lesson(m, g, blocked, depth);
      this._updateStations(m, v, g, parse, sentence, depth, blocked, emo, tick, lesson);

      // Micro-step 4: OPERATOR commits the record through the Panel C address chain.
      const meaningClusterInt = parseInt(parse.meaning_cluster.slice(0, 6), 16);
      const record = [depth, Math.floor(v.SALIENCA * 1000), meaningClusterInt, parse.frames.length,
        blocked ? 1 : 0, Math.floor(g.score * 1000), tick, 0];

      const prevHead = this.ledgerHash;
      const entryHash = sha256Hex(prevHead + id + text).slice(0, 16);
      const entry = {
        tick: tick, id: id, text: text, kind: kind, source: source, depth: depth,
        sentence: sentence, parse: parse, ventra: v, gate: g, emotion: emo,
        blocked_external: blocked, action: action, entities: entities,
        address: { chip: resolved.chip, block: resolved.block, filename: filename },
        hash: entryHash, record: record
      };
      this.ledgerHash = entryHash;
      this.memora.push(entry);
      this.history.push({ kind: kind, importance: importance, text: text });
      this.seen[text] = (this.seen[text] || 0) + 1;
      const exp = this.expected[kind] === undefined ? 0.35 : this.expected[kind];
      this.expected[kind] = round4(0.7 * exp + 0.3 * importance);

      this.scriba.ticks = tick;
      this.scriba.sentences = this.sentences;
      if (depth >= 2) this.scriba.depthCalls += 1;
      this.scriba.entities = Object.keys(this.sema).length;
      this.scriba.goalProgress = round4(this.stations["31a"].progress);
      this.scriba.lastLesson = lesson;

      const seats = this._runSeats({
        moment: m, ventra: v, gate: g, parse: parse, resolved: resolved,
        emotion: emo, opsDone: opsDone, sentence: sentence
      });
      this.lastDepth = depth;

      const newFaults = this.faults.length - startedFaults;
      entry.faults = newFaults;
      entry.seats = seats;
      entry.scriba_after = Object.assign({}, this.scriba);

      return {
        tick: tick, id: id, depth: depth, sentence: sentence, parse: parse,
        ventra: v, gate: g, emotion: emo, faults: newFaults,
        blocked_external: blocked, address: entry.address, hash: entryHash,
        action: action, entities: entities.slice()
      };
    }

    summary() {
      return {
        ticks: this.tickNo,
        records: this.memora.length,
        sentences: this.sentences,
        entities: Object.keys(this.sema).length,
        depth_calls: this.scriba.depthCalls,
        blocked_external: this.blocked.length,
        faults: this.faults.length,
        seats: Object.keys(this.seatState).length,
        stations: 15,
        policy: this.scriba.policyGenome
      };
    }
  }

  // Export for local inspection / tests.
  global.ACDemo = {
    ACEngine: ACEngine,
    sha256Hex: sha256Hex,
    SEAT_GRID: SEAT_GRID,
    SYSTEMS: SYSTEMS,
    LEVELS: LEVELS,
    SEAT_ROLE: SEAT_ROLE,
    VENTRA_LAYERS: VENTRA_LAYERS,
    DEPTH_LABELS: DEPTH_LABELS,
    STATION_TITLES: STATION_TITLES,
    MAX_TICKS: MAX_TICKS
  };

  // Only wire up the page when a document exists.
  if (typeof document === "undefined") return;

  // ---------------------------------------------------------------------------
  // Page state and DOM helpers
  // ---------------------------------------------------------------------------
  let engine = new ACEngine(0, "guest");
  const seatEls = {};
  const $ = function (id) { return document.getElementById(id); };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function compact(value, depth) {
    depth = depth || 0;
    if (value === null || value === undefined) return "—";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(round4(value));
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      if (!value.length) return "[]";
      return "[" + value.map(function (x) { return compact(x, depth + 1); }).join(", ") + "]";
    }
    if (typeof value === "object") {
      const keys = Object.keys(value);
      if (!keys.length) return "{}";
      return keys.map(function (k) {
        return k + ": " + compact(value[k], depth + 1);
      }).join(" · ");
    }
    return String(value);
  }

  function shortText(text, max) {
    const s = String(text || "");
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  }

  // ---------------------------------------------------------------------------
  // Form helpers
  // ---------------------------------------------------------------------------
  const PRESETS = {
    founder: {
      text: "the founder asks for Acme Corp quiet today",
      kind: "request", source: "founder", labels: "Acme Corp",
      urgency: 50, importance: 60, goal: true, unresolved: false
    },
    warm: {
      text: "a customer needs Acme Corp warm again; send an email to acme-corp",
      kind: "offer", source: "customer", labels: "Acme Corp, acme-corp",
      urgency: 90, importance: 88, goal: true, unresolved: true
    },
    quiet: {
      text: "the system notes a routine log quietly twice",
      kind: "note", source: "system", labels: "",
      urgency: 8, importance: 8, goal: false, unresolved: false
    },
    alias: {
      text: "the room remembers ACME_CORP quiet once",
      kind: "reminder", source: "room", labels: "ACME_CORP",
      urgency: 30, importance: 40, goal: false, unresolved: false
    }
  };

  function setSlider(id, outId, value) {
    const input = $(id);
    input.value = String(value);
    $(outId).textContent = value + "%";
  }

  function applyPreset(key, shouldFocus) {
    const p = PRESETS[key];
    if (!p) return;
    $("moment-text").value = p.text;
    $("kind").value = p.kind;
    $("source").value = p.source;
    $("labels").value = p.labels;
    setSlider("urgency", "urgency-out", p.urgency);
    setSlider("importance", "importance-out", p.importance);
    $("goal-relevant").checked = p.goal;
    $("unresolved").checked = p.unresolved;
    updateCharCount();
    hideError();
    if (shouldFocus !== false) $("moment-text").focus();
  }

  function updateCharCount() {
    const value = $("moment-text").value || "";
    $("char-count").textContent = value.length + " / " + MAX_TEXT;
  }

  function hideError() {
    const node = $("form-error");
    node.hidden = true;
    node.textContent = "";
  }

  function showError(message) {
    const node = $("form-error");
    node.textContent = message;
    node.hidden = false;
  }

  function readForm() {
    const text = $("moment-text").value.replace(/\s+/g, " ").trim();
    const labels = $("labels").value.split(",").map(function (x) { return x.trim(); })
      .filter(function (x, i, arr) { return x && arr.indexOf(x) === i; }).slice(0, MAX_LABELS);
    return {
      id: "guest-" + pad(engine.tickNo + 1, 3),
      text: text,
      kind: $("kind").value,
      source: $("source").value,
      labels: labels,
      urgency: Number($("urgency").value) / 100,
      importance: Number($("importance").value) / 100,
      goal_relevant: $("goal-relevant").checked,
      unresolved: $("unresolved").checked
    };
  }

  // ---------------------------------------------------------------------------
  // Seats
  // ---------------------------------------------------------------------------
  function buildSeats() {
    const grid = $("seats-grid");
    clear(grid);
    for (let row = 0; row < SEAT_GRID.length; row++) {
      for (let col = 0; col < SEAT_GRID[row].length; col++) {
        const name = SEAT_GRID[row][col];
        const system = SYSTEMS[col];
        const card = el("article", "seat is-idle");
        card.dataset.system = system;
        card.dataset.seat = name;
        const top = el("div", "seat-top");
        top.appendChild(el("span", "seat-name", name));
        top.appendChild(el("span", "seat-level", "L" + (row + 1) + " · " + system));
        card.appendChild(top);
        card.appendChild(el("p", "seat-role", SEAT_ROLE[name]));
        const value = el("p", "seat-value", "waiting for first tick");
        card.appendChild(value);
        grid.appendChild(card);
        seatEls[name] = { card: card, value: value };
      }
    }
  }

  function renderSeats() {
    let live = 0;
    for (const row of SEAT_GRID) {
      for (const name of row) {
        const ref = seatEls[name];
        if (!ref) continue;
        const rec = engine.lastSeats[name];
        if (rec) {
          live += 1;
          ref.card.classList.remove("is-idle");
          ref.card.classList.add("is-live");
          ref.value.textContent = compact(rec.value);
        } else {
          ref.card.classList.add("is-idle");
          ref.card.classList.remove("is-live");
          ref.value.textContent = "waiting for first tick";
        }
      }
    }
    return live;
  }

  // ---------------------------------------------------------------------------
  // Result panel
  // ---------------------------------------------------------------------------
  function renderResult(r) {
    if (!r) return;
    $("result-empty").hidden = true;
    $("result-live").hidden = false;

    $("result-tick").textContent = "Tick " + r.tick;
    const badge = $("depth-badge");
    badge.textContent = "Depth " + r.depth + " · " + DEPTH_LABELS[r.depth];
    badge.dataset.depth = String(r.depth);
    $("emotion-badge").textContent = r.emotion;

    const sentenceNode = $("sentence");
    if (r.sentence) {
      sentenceNode.textContent = r.sentence;
    } else {
      sentenceNode.textContent = "Observed only — below the salience floor, so no sentence was built.";
    }
    const p = r.parse;
    $("sentence-meta").textContent = "Parse " + (p.ok ? "ok" : "incomplete") +
      " · stack " + (p.stack_ok ? "ok" : "unbalanced") +
      " · " + p.frames.length + " frames · cluster " + p.meaning_cluster +
      " · " + p.recognised + " recognised words";

    $("blocked-note").hidden = !r.blocked_external;

    // VENTRA bars
    const bars = $("ventra-bars");
    clear(bars);
    for (const layer of VENTRA_LAYERS) {
      const value = Number(r.ventra[layer]) || 0;
      const row = el("div", "ventra-row");
      row.appendChild(el("span", "ventra-name", layer));
      const track = el("div", "ventra-track");
      const fill = el("div", "ventra-fill");
      fill.style.width = Math.round(clamp(value, 0, 1) * 100) + "%";
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el("span", "ventra-val", value.toFixed(2)));
      bars.appendChild(row);
    }
    $("gate-note").textContent = "Gate score " + r.gate.score.toFixed(3) +
      " against floor " + r.gate.threshold.toFixed(2) + " → depth " + r.gate.depth + ". " +
      (r.gate.trigger ? "DEPTH trigger fired." : "No DEPTH trigger.");

    // Trace
    const trace = $("trace-list");
    clear(trace);
    function addTrace(label, value) {
      trace.appendChild(el("dt", "", label));
      trace.appendChild(el("dd", "", value));
    }
    addTrace("Route", "OPERATOR → REVERIE → LANGUAGE → OPERATOR");
    addTrace("Action", r.action);
    addTrace("Filename", r.address.filename);
    addTrace("Address", "chip " + r.address.chip + " · block " + r.address.block +
      " · zone 1 · col " + (r.tick % 256));
    addTrace("Record hash", "#" + r.hash);
    addTrace("Memory", "MEMORA record " + r.tick + " · " + (r.blocked_external ? "external ask blocked" : "internal only"));

    // Stats
    const s = engine.summary();
    $("stat-ticks").textContent = String(s.ticks);
    $("stat-records").textContent = String(s.records);
    $("stat-entities").textContent = String(s.entities);
    $("stat-sentences").textContent = String(s.sentences);
    $("stat-blocked").textContent = String(s.blocked_external);
    $("stat-faults").textContent = String(s.faults);

    const chip = $("status-chip");
    if (r.blocked_external) {
      chip.textContent = "External ask blocked";
      chip.className = "status-chip held";
    } else {
      chip.textContent = "Trace recorded";
      chip.className = "status-chip ready";
    }
  }

  // ---------------------------------------------------------------------------
  // Stations, SEMA, MEMORA, history
  // ---------------------------------------------------------------------------
  function stationValue(key) {
    const st = engine.stations[key];
    if (!st) return "—";
    switch (key) {
      case "NAVI GATE":
        return "depth " + st.last_depth + " · trigger " + compact(st.trigger) + " · floor " + Number(st.floor).toFixed(2);
      case "31a":
        return "progress " + (st.progress * 100).toFixed(1) + "% · goal: " + st.goal;
      case "31b":
        return "may_act=false · blocked_external=" + st.blocked_external + " · policy_ok=" + compact(st.policy_ok);
      case "31c":
        return "ticks " + st.ticks + " · depth_calls " + st.depth_calls + " · sentences " + st.sentences + " · parse_ok " + st.parse_ok;
      case "29a":
        return st.rules.length ? st.rules.join(" · ") : "no rules induced yet";
      case "29b":
        return st.plan.length ? st.plan.join(" → ") : "no plan yet";
      case "30":
        return "length " + st.length + " · focus: " + (st.focus || "—") + " · head " + st.head;
      case "HAN":
        return "genome " + st.policy_genome + " · " + st.knobs + " clamped knobs";
      default:
        return compact(st);
    }
  }

  function renderStations() {
    const grid = $("stations-grid");
    clear(grid);
    const keys = ["NAVI GATE", "31a", "31b", "31c", "29a", "29b", "30", "HAN"];
    for (const key of keys) {
      const card = el("div", "station");
      card.appendChild(el("span", "station-name", key));
      card.appendChild(el("span", "station-title", STATION_TITLES[key]));
      card.appendChild(el("span", "station-val", stationValue(key)));
      if (key === "31a") {
        const progress = clamp(engine.stations["31a"].progress, 0, 1);
        const track = el("div", "progress-track");
        const fill = el("div", "progress-fill");
        fill.style.width = Math.round(progress * 100) + "%";
        track.appendChild(fill);
        card.appendChild(track);
      }
      grid.appendChild(card);
    }
  }

  function renderSema() {
    const list = $("sema-list");
    clear(list);
    const keys = Object.keys(engine.sema).sort();
    if (!keys.length) {
      list.appendChild(el("p", "empty-line", "No entities yet. Add a label such as “Acme Corp” to a moment."));
      return;
    }
    for (const key of keys) {
      const chip = el("div", "sema-chip");
      chip.appendChild(el("span", "sema-key", key));
      chip.appendChild(el("span", "sema-meaning", "meaning " + engine.sema[key]));
      list.appendChild(chip);
    }
  }

  function renderMemora() {
    const list = $("memora-list");
    clear(list);
    if (!engine.memora.length) {
      list.appendChild(el("p", "empty-line", "No records yet. Every tick appends one hash-chained record."));
      return;
    }
    const recent = engine.memora.slice(-4).reverse();
    for (const entry of recent) {
      const item = el("div", "memora-item");
      item.dataset.blocked = String(entry.blocked_external);
      const top = el("div", "memora-top");
      top.appendChild(el("span", "memora-tick", "record " + entry.tick + " · depth " + entry.depth));
      top.appendChild(el("span", "memora-addr", "chip " + entry.address.chip + " · block " + entry.address.block + " · #" + entry.hash));
      item.appendChild(top);
      item.appendChild(el("p", "memora-text", shortText(entry.text, 160)));
      item.appendChild(el("p", "memora-sentence", entry.sentence || "(observed only)"));
      list.appendChild(item);
    }
  }

  function renderHistory() {
    const list = $("history-list");
    clear(list);
    if (!engine.memora.length) {
      list.appendChild(el("p", "empty-line", "Your ticks will appear here, newest first."));
      return;
    }
    const recent = engine.memora.slice(-5).reverse();
    for (const entry of recent) {
      const item = el("div", "history-item");
      item.dataset.blocked = String(entry.blocked_external);
      const top = el("div", "history-top");
      top.appendChild(el("span", "history-tick", "tick " + entry.tick));
      top.appendChild(el("span", "history-depth", "depth " + entry.depth + " · " + (entry.blocked_external ? "external ask blocked" : entry.action)));
      item.appendChild(top);
      item.appendChild(el("p", "history-text", shortText(entry.text, 120)));
      item.appendChild(el("p", "history-sentence", entry.sentence || "(observed only)"));
      list.appendChild(item);
    }
  }

  function updateTickCounter() {
    $("tick-counter").textContent = "Tick " + engine.tickNo + " / " + MAX_TICKS;
  }

  function renderAll() {
    updateTickCounter();
    renderSeats();
    renderStations();
    renderSema();
    renderMemora();
    renderHistory();
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  function resetRecall() {
    const result = $("recall-result");
    result.textContent = "Enter any spelling of a label you gave A.C.";
    result.className = "recall-result";
  }

  function resetSession() {
    engine = new ACEngine(0, "guest");
    $("recall-input").value = "";
    resetRecall();
    hideError();
    $("result-empty").hidden = false;
    $("result-live").hidden = true;
    const chip = $("status-chip");
    chip.textContent = "Waiting for a moment";
    chip.className = "status-chip";
    renderAll();
  }

  function runTick(event) {
    if (event) event.preventDefault();
    hideError();
    if (engine.tickNo >= MAX_TICKS) {
      showError("This guest session reached its " + MAX_TICKS + "-tick limit. Reset the session to keep exploring.");
      return;
    }
    const moment = readForm();
    if (!moment.text) {
      showError("Write a moment first, or choose one of the examples above.");
      $("moment-text").focus();
      return;
    }
    let result;
    try {
      result = engine.tick(moment);
    } catch (err) {
      showError("A.C could not process that moment. Try different wording.");
      return;
    }
    resetRecall();
    renderResult(result);
    renderAll();
    if (window.matchMedia && window.matchMedia("(max-width: 1040px)").matches) {
      const panel = document.querySelector(".result-panel");
      if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function testRecall(event) {
    if (event) event.preventDefault();
    const input = $("recall-input");
    const result = $("recall-result");
    const label = input.value.trim();
    if (!label) {
      result.textContent = "Type a label first, for example ACME CORP.";
      result.className = "recall-result";
      return;
    }
    if (!engine.memora.length) {
      result.textContent = "No records yet — run a tick with a label first.";
      result.className = "recall-result miss";
      return;
    }
    const key = canon(label);
    const tick = engine.recall(label);
    if (tick === null) {
      result.textContent = "No record for “" + label + "” (memory key “" + key + "”) yet.";
      result.className = "recall-result miss";
    } else {
      result.textContent = "Found “" + label + "” under memory key “" + key + "” in MEMORA at tick " + tick + ".";
      result.className = "recall-result hit";
    }
  }

  function init() {
    buildSeats();
    renderAll();

    $("moment-form").addEventListener("submit", runTick);
    $("reset-btn").addEventListener("click", resetSession);
    $("recall-form").addEventListener("submit", testRecall);

    document.querySelectorAll(".preset").forEach(function (btn) {
      btn.addEventListener("click", function () { applyPreset(btn.dataset.preset); });
    });

    $("moment-text").addEventListener("input", updateCharCount);
    $("urgency").addEventListener("input", function () {
      $("urgency-out").textContent = $("urgency").value + "%";
    });
    $("importance").addEventListener("input", function () {
      $("importance-out").textContent = $("importance").value + "%";
    });

    // Start with the founder preset ready to run.
    applyPreset("founder", false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(typeof window !== "undefined" ? window : globalThis);
