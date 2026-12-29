# EXODUS · A.C guest demo

A guest-only, static browser demo of the A.C loop inside EXODUS.

Feed A.C a moment and watch it:

- score the moment across the five VENTRA attention layers
- choose a depth (0–3) at the NAVI GATE
- build a sentence in REVERIE and parse it in LANGUAGE
- resolve entity labels through SEMA, including aliases such as `Acme Corp`, `acme-corp`, and `ACME_CORP`
- append a hash-chained record to MEMORA
- run all 20 seats across the four systems
- record external asks such as send, publish, pay, or delete without executing them

## Guest-only sandbox

- No accounts, no founder controls, no connection to live EXODUS data.
- No network requests, no cookies, no storage. Refreshing the page starts a fresh session.
- `may_act` is always `false`. External asks are recorded and blocked.
- Deterministic browser port of the A.C tick. Each page session is capped at 80 ticks.

## Honest limits

This is a local conformance demo, not a market benchmark. In ten offline trials, A.C matched a simple normalised-key heuristic and beat an exact-string one; no commercial LLM was called. Nothing here claims A.C beats any commercial model or that the system is conscious.

## Run locally

Serve this folder with any static file server, for example:

```
python -m http.server 8765
```

Then open `http://127.0.0.1:8765/`.

## Files

- `index.html` — page structure
- `style.css` — responsive dark theme
- `app.js` — client-side A.C engine and UI logic
- `.nojekyll` — tells GitHub Pages to serve the files directly
