# EXODUS · NVIDIA guest chat

A guest-only public demo of EXODUS: natural conversation powered by an NVIDIA
NIM model through a small EXODUS backend, with the deterministic A.C loop
underneath for memory, recall, trace, and external-ask blocking. Built so a
friend can open a link, talk to EXODUS, and test the API without any access to
the live EXODUS system.

This is a **scoped guest slice**, not a measured percentage of EXODUS. There is
no live EXODUS data, no founder surface, no tools, and no outside action.

## Public links

- Shareable public guest page (GitHub Pages): `https://sephirothbaptiste12-hub.github.io/exodus-ac-demo/`
  — the page loads from GitHub Pages and calls the guest backend on Tailscale
  Funnel cross-origin (`/guest/api/chat`, allowed by CORS). This works for
  visitors on any network, since they resolve the Funnel host to its public
  IPs. On a machine that is itself on the tailnet, the browser can block that
  cross-origin call (local-network access check) and the page falls back to
  local replies; the same-origin Funnel page below avoids that.
- Same-origin Funnel page + API: `https://laptop-u2pr2988.tail944cd4.ts.net:8443/guest/`

The Funnel path is dedicated to this backend. `/demos` and `/companion` on the
same Funnel stay untouched, and the hub on port 8765 is not used by this demo.

## What is here

- **Chat UI** — transcript, starter prompts, tick counter, per-turn trace chips
  (NVIDIA model, depth, emotion, blocked external ask, entity keys), New chat,
  and an **API & test** drawer.
- **EXODUS API** — `window.EXODUS`; the chat UI calls `remoteChat`, while
  `chat`, `recall`, `state`, `history`, `batch`, `handle`, and `help` remain
  available in the console.
- **Guest NVIDIA backend** (`guest_server.py`) — standard-library Python HTTP
  server. It serves the static page and `POST /api/chat`, reads the saved
  NVIDIA key on the server with Windows DPAPI, and never sends the key to the
  browser.
- **A.C engine** — a browser port of `echo_next/ac/engine.py`: VENTRA attention,
  NAVI GATE depth, REVERIE sentence build, LANGUAGE parse, SEMA entity memory,
  MEMORA hash chain, 20 seats, and external-ask blocking.

## How a chat turn works

1. The page runs the local EXODUS layer first. Casual messages do not tick
   A.C; business moments tick A.C for memory, hash-chained records, and trace.
2. `EXODUS.remoteChat(message)` sends the message, a short in-memory
   conversation history (last 8 messages), and sanitized A.C session context
   to `POST /api/chat`.
3. The backend adds the fixed guest persona, detects outside asks again, and
   calls NVIDIA NIM (primary `nvidia/nemotron-3.5-super-vl-120b-a12b`, fallback
   `nvidia/nemotron-3.5-lightning-30b-a3b`). The reply is returned with the
   model that answered.
4. If the backend is rate-limited, busy, or unreachable, the local chat layer
   answers and the turn is marked `engine: "local-fallback"`.
5. `recall <label>` and "what do you remember?" stay local and never call
   NVIDIA.

## Guest boundaries

- `may_act` is always `false`; `guest` is always `true`.
- No live EXODUS data, founder controls, approvals, dashboards, files, or
  accounts. No founder-only action exists in this server.
- No tools and no outbound web browsing for the model. It cannot send email,
  publish, post, buy, pay, delete, upload, contact, call, wire, or transfer.
  Outside asks are recorded by A.C, flagged by the server, and answered as
  blocked; the model is told not to claim or promise the action.
- The NVIDIA key is unlocked from `~/.echo/secrets/nvidia*.dpapi` on the
  server only. It is never printed, logged, returned by an endpoint, or
  published. Tests use fake keys and injected transports.
- The backend keeps no message log, database, cookies, or visitor memory.
  Message history lives only in the browser tab. Chat turns do leave the
  browser for this server and NVIDIA NIM; that is disclosed in the page.
- Limits: 600 characters per message, 8 history messages, 640 output tokens,
  16 KB request body, 3 concurrent NVIDIA calls, a per-visitor token bucket
  (burst 12, refill 1 per 5 seconds), and a global token bucket (burst 45,
  refill 1 per 4 seconds). CORS allows only the Funnel origin, the demo GitHub
  Pages origin, and same-origin/local requests.

## API

Open DevTools on the page:

```js
EXODUS.help()
await EXODUS.remoteChat("Hey EXODUS, how are you?")
await EXODUS.remoteChat("What should I do next with a quiet lead?")
EXODUS.chat("a customer needs Acme Corp warm again")   // local only
EXODUS.recall("ACME CORP")                              // local only
EXODUS.state()
EXODUS.history(5)
EXODUS.handle({ op: "state" })
await EXODUS.handle({ op: "remote", message: "Help me write a short follow-up for Acme Corp" })
EXODUS.reset()
```

`remoteChat` returns a Promise. It keeps the local result's A.C fields
(`tick`, `depth`, `emotion`, `labels`, `entities`, `sentence`, `blocked_external`,
and so on) and adds `engine: "nvidia"`, `provider: "nvidia"`, `model`, and
`remote: true` when the backend answered. A fallback has
`engine: "local-fallback"` and `fallback: true`.

`POST /api/chat` accepts:

```json
{
  "message": "text, 600 characters max",
  "client_id": "guest_<random>",
  "history": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}],
  "context": {"ticks": 1, "depth": 2, "emotion": "curious", "kind": "request", "source": "customer", "labels": ["Acme Corp"], "memory_keys": ["acmecorp"], "blocked_external": false}
}
```

It returns `{ ok, guest: true, may_act: false, provider: "nvidia", model,
reply, intent: "nvidia-chat", blocked_external, truncated }`. Errors are
JSON with `ok: false` and a short `error`.

`GET /api/health` returns `{ ok: true, service: "exodus-guest-chat", provider:
"nvidia", configured: <bool>, models: [...], guest: true, may_act: false }`.

## Run locally

From the workspace root:

```powershell
.venv-echo\Scripts\python.exe ac_demo\guest_server.py --port 8791
```

Open `http://127.0.0.1:8791/`. It binds `127.0.0.1` only by default. The
NVIDIA slots used are `nvidia`, `nvidia_2`, `nvidia_3`, and `nvidia_4` from
the existing SecureStore; check presence (never values) with:

```powershell
.venv-echo\Scripts\python.exe scripts\save_api_key.py --check
```

If no key is saved, the static page still loads and every chat turn falls back
to the local rule-based reply.

## Expose on Tailscale Funnel

With the backend running on `127.0.0.1:8791`, add only the `/guest` path to
the existing Funnel on port 8443:

```powershell
& 'C:\Program Files\Tailscale\tailscale.exe' funnel --bg --https=8443 --set-path=/guest http://127.0.0.1:8791 --yes
& 'C:\Program Files\Tailscale\tailscale.exe' funnel status
```

Then check `https://laptop-u2pr2988.tail944cd4.ts.net:8443/guest/api/health`
and `/guest/`. To stop exposing it while keeping the page code, remove the
Funnel handler or run `funnel reset` only if you intend to remove all paths
(which would also remove `/demos` and `/companion`). When the friend is done,
delete the temporary GitHub repo/Page and remove the `/guest` Funnel handler,
then stop the backend.

## Tests

```powershell
.venv-echo\Scripts\python.exe -m unittest echo_next.tests.test_ac_guest_server
```

The suite uses fake NVIDIA keys and a fake transport; it never calls NVIDIA.
Browser checks are run separately against a local backend with a fake
transport; the real NVIDIA round trip is verified manually with the saved
SecureStore key and never prints it.

## Honest limits

- The NVIDIA model is a general chat model with the guest persona and session
  context; the A.C loop is a small deterministic layer underneath, not a
  general reasoning engine.
- Earlier offline A.C conformance trials compared only local heuristics; no
  claim is made that A.C or this demo beats any commercial model.
- Nothing here claims consciousness, guaranteed revenue, or that
  self-evolution is implemented.
- The page does not persist chat across refreshes, and the demo has no
  accounts or saved history by design.

## Files

- `index.html` — chat page markup, CSP, and API drawer
- `style.css` — responsive dark chat theme
- `ac_engine.js` — browser A.C engine
- `exodus.js` — `window.EXODUS` guest chat API, remote call, and fallback
- `app.js` — chat UI wiring
- `guest_server.py` — guest-only NVIDIA backend and static host
- `server.py` — older local-only A.C engine HTTP demo, not used by this UI
- `.nojekyll` — tells GitHub Pages to serve the files directly
