# EXODUS · chat (guest)

A guest-only, static chat page for EXODUS: only the chat surface, with a small
in-page **EXODUS API** (`window.EXODUS`) and the deterministic A.C loop inside.
Built so a friend can open the page, chat, and test the API without any access
to the live EXODUS system.

## What is here

- **Chat UI** — transcript, starter prompts, tick counter, per-turn trace chips
  (depth, emotion, blocked external ask, entity keys), New chat, and an
  **API & test** drawer.
- **EXODUS API** — `window.EXODUS`, a synchronous JavaScript API that the chat
  UI itself calls. It can also be called from DevTools on the page.
- **A.C engine** — a browser port of `echo_next/ac/engine.py`: VENTRA attention,
  NAVI GATE depth, REVERIE sentence build, LANGUAGE parse, SEMA entity memory,
  MEMORA hash chain, 20 seats, and external-ask blocking.

Nothing is sent anywhere. There are no network requests, cookies, or browser
storage; refreshing starts a fresh session.

## Chat

Each chat message becomes a guest moment:

- plain business moments are read through A.C and answered with the trace
- greetings, help, thanks, and recall do not spend a tick
- `recall <label>` (or `EXODUS.recall(label)`) looks up a label across spelling
  variants such as `Acme Corp`, `acme-corp`, and `ACME_CORP`
- external asks such as send, email, publish, post, buy, pay, delete, wipe,
  upload, contact, call, wire, or transfer are recorded and **blocked**
- a session is capped at 80 ticks; **New chat** or `EXODUS.reset()` starts over

The chat layer classifies kind, source, urgency, importance, goal relevance,
and unresolved state with simple keyword rules before calling A.C. It is a
small deterministic guest surface, not a language model.

## API

Open DevTools on the page and use `window.EXODUS`:

```js
EXODUS.help()
EXODUS.chat("a customer needs Acme Corp warm again")
EXODUS.chat("send an email to Acme Corp about the offer")
EXODUS.recall("ACME CORP")
EXODUS.state()
EXODUS.history(5)
EXODUS.handle({ op: "chat", message: "the founder asks for Acme Corp quiet today" })
EXODUS.batch(["send an email to Acme Corp now", "recall ACME CORP"])
EXODUS.reset()
```

`handle(request)` accepts an object or a JSON object string and supports the
ops `chat`, `recall`, `state`, `history`, `reset`, `batch`, and `help`.
Unknown ops and empty messages return `{ ok: false, error }`.

### Shape

- `version`: `"0.1-guest"`, `guest: true`, `may_act: false`
- `limits`: `{ max_message: 600, max_ticks: 80 }`
- `chat` returns `reply`, `tick`, `depth`, `depth_label`, `emotion`, `sentence`,
  `blocked_external`, `entities`, `labels`, `ventra`, `gate`, `address`, `hash`,
  `sema`, `ticks_remaining`, plus the classified moment fields. Pass
  `{ include_state: true }` to also get `state`.
- `state` returns ticks, memory summary, SEMA, recent records, policy genome,
  faults, and the last reply.
- `history(limit)` returns up to 20 recent records (newest first).
- `recall` never spends a tick. At the 80-tick cap, `chat` returns a limit
  reply while `recall` and inspection calls still work.

## Guest-only limits

- No accounts, no founder controls, no connection to live EXODUS data.
- `may_act` is always `false`. External asks are recorded and never executed.
- This is a static page, so the API is **in-page JavaScript**, not an HTTP
  endpoint. A real network API would need a backend.
- Deterministic browser port of the A.C tick. Each page session is capped at
  80 ticks.

## Honest limits

This is a local conformance demo, not a market benchmark. In ten offline trials,
A.C matched a simple normalised-key heuristic and beat an exact-string one; no
commercial LLM was called. Nothing here claims A.C beats any commercial model,
that self-evolution is implemented, or that the system is conscious.

## Run locally

Serve this folder with any static file server, for example:

```
python -m http.server 8765
```

Then open `http://127.0.0.1:8765/`.

Alongside these files in the workspace, `server.py` is an optional
standard-library guest server that serves the static files plus Python-engine
endpoints (`/api/health`, `/api/state`, `/api/tick`, `/api/reset`) for local
checking. The chat UI does not call them, and the server is not needed on
GitHub Pages.

## Files

- `index.html` — chat page markup and API drawer
- `style.css` — responsive dark chat theme
- `ac_engine.js` — browser A.C engine
- `exodus.js` — `window.EXODUS` guest API
- `app.js` — chat UI wiring (calls `window.EXODUS` only)
- `.nojekyll` — tells GitHub Pages to serve the files directly
