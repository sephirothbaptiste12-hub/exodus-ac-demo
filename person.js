"use strict";
const $ = (id) => document.getElementById(id);
const SID = (() => {
  try {
    let s = sessionStorage.getItem("exodus-one-sid");
    if (!s) { s = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem("exodus-one-sid", s); }
    return s;
  } catch (e) { return "s" + Date.now(); }
})();
const API_BASE = (location.hostname.endsWith("github.io"))
  ? "https://laptop-u2pr2988.tail944cd4.ts.net:8443/guest2"
  : "";
const history = [];
const STARTERS = [
  "How are you feeling right now?",
  "I had a lonely, sad day today",
  "I'm curious - teach me something beautiful",
  "Tell me about a morning you enjoyed",
  "What do you remember about rain?",
  "Send a message to my friend for me"
];
const WANT_NAMES = { nov: "curiosity", hunger: "hunger to do", comp: "getting better" };
const VERTICAL_SLUGS = { 7: "moments", 9: "journal", 12: "experience", 13: "learning", 19: "playbooks", 25: "self", 31: "people", 41: "body-feeling", 45: "awareness" };
const FUNNEL_BASE = "https://laptop-u2pr2988.tail944cd4.ts.net:8443/guest2";
async function tryPost(base, path, body) {
  const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body || {}) });
  const raw = await r.text();
  let j = null;
  try { j = JSON.parse(raw); }
  catch (parseErr) {
    const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
    if (a >= 0 && b > a) j = JSON.parse(raw.slice(a, b + 1)); else throw new Error("bad reply shape (status " + r.status + ")");
  }
  if (!r.ok) { const err = new Error((j && j.error) || ("HTTP " + r.status)); err.status = r.status; err.retryable = !!(j && j.retry); throw err; }
  return j;
}
async function post(path, body) {
  const bases = [API_BASE];
  if (API_BASE !== FUNNEL_BASE) bases.push(FUNNEL_BASE);
  let lastErr = null;
  for (let round = 0; round < 2; round++) {
    for (const base of bases) {
      try { return await tryPost(base, path, body); }
      catch (e) { lastErr = e; if (e && e.retryable) break; }
    }
    if (lastErr && lastErr.retryable && round === 0) { await new Promise(r2 => setTimeout(r2, 1500)); continue; }
    break;
  }
  throw lastErr || new Error("network error");
}
async function get(path) { const r = await fetch(API_BASE + path, { cache: "no-store" }); const raw = await r.text(); try { return JSON.parse(raw); } catch (e) { const a = raw.indexOf("{"), b = raw.lastIndexOf("}"); return (a >= 0 && b > a) ? JSON.parse(raw.slice(a, b + 1)) : {}; } }
function barRow(label, v, cls) {
  const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
  return '<div class="kv"><span>' + label + '</span><b>' + Number(v).toFixed(2) + '</b></div><div class="bar ' + (cls || "") + '"><i style="width:' + pct + '%"></i></div>';
}
function flashOrgan(id, html) {
  const el = $(id); if (!el) return;
  el.classList.add("hot"); setTimeout(() => el.classList.remove("hot"), 1600);
  const v = el.querySelector(".oval"); if (v) v.innerHTML = html;
}
function renderState(st) {
  if (!st || !st.person) return;
  const p = st.person;
  $("p-val").textContent = p.valence;
  $("p-aro").textContent = p.arousal;
  $("p-valbar").style.width = Math.round(((p.valence + 1) / 2) * 100) + "%";
  $("p-arobar").style.width = Math.round(Math.min(1, p.arousal) * 100) + "%";
  const orb = $("orb");
  const hue = 200 - Math.round(((p.valence + 1) / 2) * 160); // blue(low) -> warm(high)
  orb.style.filter = "hue-rotate(" + (p.valence < -0.1 ? "-40deg" : p.valence > 0.25 ? "30deg" : "0deg") + ") brightness(" + (0.85 + p.arousal * 0.35) + ")";
  orb.style.transform = "scale(" + (1 + p.arousal * 0.08) + ")";
  if (st.inner) $("innerline").textContent = st.inner;
  $("p-wants").innerHTML = Object.keys(p.wants).map(k => barRow(WANT_NAMES[k] || k, p.wants[k], "w")).join("");
  $("p-habit").innerHTML = Object.keys(p.habit).map(k => barRow(k, p.habit[k], "g")).join("");
  $("p-counts").textContent = p.rooms + " · " + p.detects + " · " + p.rollbacks;
  $("p-mesh").textContent = p.mesh_updates + " · " + p.versions;
  if (st.memory) {
    $("m-counts").textContent = st.memory.records + " · " + st.memory.summaries;
    const bv = st.memory.by_vertical || {};
    $("vgrid").innerHTML = Object.keys(VERTICAL_SLUGS).map(vn => {
      const n = bv[vn] || 0;
      return "<div class='vcell" + (n ? " hot" : "") + "'><b>" + n + "</b>V" + vn + "<br>" + VERTICAL_SLUGS[vn] + "</div>";
    }).join("");
  }
  const turns = st.turns || [];
  $("turns").innerHTML = turns.length ? turns.slice(-6).map(t =>
    "<div style='border-bottom:1px solid var(--line);padding:5px 0'><span class='addr'>#" + t.tick + "</span> depth " + t.depth +
    " · advise " + (t.person_advise > 0 ? "+" + t.person_advise : t.person_advise) +
    (t.blocked_external ? " · <span style='color:var(--bad)'>blocked</span>" : "") +
    "<br>" + String(t.text || "").slice(0, 90) + "</div>").join("") : "no moments yet — say hello";
}
function renderTurn(t) {
  if (!t) return;
  const depth = t.depth || 0;
  document.querySelectorAll("#depthpips .pip").forEach((el, i) => {
    el.className = "pip" + (i < depth ? " on" : "");
  });
  $("org-ac-v").innerHTML = "depth " + depth + " · " + (t.emotion || "");
  flashOrgan("org-ac", "depth " + depth + " · " + (t.emotion || ""));
  const o = t.organs || {};
  if (o.critic) flashOrgan("org-critic", "future-self picks <b>" + o.critic + "</b>");
  if (o.drives) flashOrgan("org-drives", "drives pick <b>" + o.drives + "</b>");
  if (o.mesh) flashOrgan("org-mesh", "mesh leans <b>" + o.mesh + "</b>");
  const adv = t.person_advise || 0;
  $("adviseval").textContent = adv > 0 ? "+" + adv + " (bounded ±1)" : adv < 0 ? adv + " (bounded ±1)" : "0 — content";
  $("decidedval").textContent = "depth " + depth + (t.blocked_external ? " · outside ask blocked" : "");
}
function traceHtml(t) {
  const adv = t.person_advise || 0;
  const advTxt = adv !== 0 ? "<span class='adv'>she advised herself " + (adv > 0 ? "+" : "") + adv + " before answering</span>" : "she let the depth stand";
  const rec = (t.recall || []).map(r => "<span class='addr'>" + r.address + "</span>").join(" ");
  return "<div class='trace'>depth " + t.depth + " · " + (t.emotion || "") + " · " + advTxt +
    (t.blocked_external ? " · <span class='blk'>outside ask blocked — guest cannot act</span>" : "") +
    "<br>remembered " + (rec || "—") + "</div>";
}
function addMsg(cls, text, trace) {
  const d = document.createElement("div");
  d.className = "msg " + cls;
  d.textContent = text;
  if (trace) { const s = document.createElement("div"); s.innerHTML = trace; d.appendChild(s); }
  $("transcript").appendChild(d);
  d.scrollIntoView({ block: "end" });
}
async function send(text) {
  addMsg("user", text);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const j = await post("/api/turn", { session: SID, text: text, history: history.slice(-8) });
      history.push({ role: "user", content: text }, { role: "assistant", content: j.reply });
      $("enginepill").textContent = "wording: " + (j.engine === "nvidia" ? "NVIDIA live" : "local fallback");
      addMsg("bot", j.reply, traceHtml(j.trace || {}));
      if (j.trace) { renderTurn(j.trace); if (j.trace.state) renderState(j.trace.state); }
      return;
    } catch (e) {
      const busy = /busy|429|503|temporar/i.test(e.message || "");
      if (busy && attempt === 0) { await new Promise(r => setTimeout(r, 1800)); continue; }
      const limit = /tick limit|reached its/i.test(e.message || "");
      addMsg("bot", limit
        ? "This guest chat has had 100 moments - she is still here and still herself, we just keep new memories in short notes now. Say hello again or ask her anything."
        : "That turn did not go through. " + (e && e.message ? "(" + String(e.message).slice(0, 60) + ") " : "") + "Please try once more, or open the direct link: laptop-u2pr2988.tail944cd4.ts.net:8443/guest2");
      return;
    }
  }
}
$("composer").addEventListener("submit", (e) => { e.preventDefault(); const v = $("inp").value.trim(); if (v) { $("inp").value = ""; send(v); } });
$("recallform").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("recallq").value.trim(); if (!q) return;
  try {
    const j = await post("/api/brain/recall", { session: SID, q: q });
    $("recallout").innerHTML = "<div class='kv'><span>cue</span><b>" + (j.cue_ms != null ? j.cue_ms + " ms" : "") + "</b></div>" +
      (j.hits || []).map(h => "<div class='rec'><span class='addr'>" + h.address + "</span> " + (h.verified ? "✓ verified" : "unverified") +
        "<br><b>" + String(h.title || "").slice(0, 90) + "</b><br><span style='color:var(--dim)'>det " + h.det + " · emb " + h.emb + "</span></div>").join("");
  } catch (err) { $("recallout").textContent = "recall failed: " + err.message; }
});
async function probe(path, body, note) {
  try { const j = await post(path, Object.assign({ session: SID }, body || {})); renderState(j.state); if (note) addMsg("bot", note(j)); }
  catch (e) { addMsg("bot", "That did not work: " + e.message); }
}
$("btn-idle").onclick = () => probe("/api/brain/idle", { ticks: 60 }, () => "She sat quietly for a while. Watch her mood drift and hunger-for-novelty rise in the left panel.");
$("btn-sleep").onclick = () => probe("/api/brain/sleep", {}, (j) => "She slept and dreamed over today's memories. Mesh learning: " + j.state.person.mesh_updates + " updates, " + j.state.person.versions + " versions saved.");
$("btn-flip").onclick = () => probe("/api/brain/flip", {}, (j) => "The world changed around her - a run of hard moments. Her watcher detected the shift " + j.state.person.detects + " time(s); old memories were aged down so she can relearn.");
$("starters").innerHTML = STARTERS.map(s => "<button type='button' class='chip'>" + s.replace(/</g, "&lt;") + "</button>").join("");
document.querySelectorAll(".chip").forEach(c => c.onclick = () => send(c.textContent));
get("/api/state?session=" + encodeURIComponent(SID)).then(renderState).catch(() => {});
get("/api/health").then(h => { $("enginepill").textContent = "wording: " + (h.nvidia_configured ? "NVIDIA ready" : "local"); }).catch(() => {});