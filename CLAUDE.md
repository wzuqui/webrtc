# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm start` — starts the Bun dev server (with hot reload) on port 5500 and opens a Cloudflare quick tunnel (TryCloudflare, no credentials needed). The tunnel URL and QR code are printed to the console.

## Architecture

WebRTC screen-sharing app with a Bun WebSocket signaling server. One peer shares their screen (emissor), the other watches (receptor). STUN server: `stun:stun.l.google.com:19302`.

- `src/server.ts` — Bun HTTP + WebSocket server. Serves static files from `src/`, manages signaling rooms (salas), and starts the Cloudflare tunnel. Each room has one emissor and one receptor slot.
- `src/app.mjs` — Browser-side logic. Handles WebRTC peer connection setup, `getDisplayMedia` for screen capture, and WebSocket signaling. Renders a QR code of the current URL on page load via the `qrcode-generator` CDN library.
- `src/index.html` — Minimal markup linking to `estilos.css` and `app.mjs`.
- `src/estilos.css` — Dark-theme styles, mobile-friendly.

Signaling flow: client sends `{type: "join", room, role}` over WebSocket. Server pairs emissor/receptor in a room and relays `offer`, `answer`, and `ice` messages between them as raw strings (no re-serialization).

## Conventions

- **Language**: all variable names, function names, types, and identifiers in Portuguese (pt-BR). Infrastructure terms (request, server, url, pathname, hostname, port, WebSocket, etc.) stay in English.
- **No abbreviations**: use full words (`websocket` not `ws`, `conexao` not `conn`, `mensagem` not `msg`, `elemento` not `el`, `evento` not `e`).
- **Braces required**: all `if`/`else` blocks must use `{}`, even single-line bodies.
- **Bun-first**: use Bun APIs (`Bun.serve`, `Bun.file`, `Bun.fileURLToPath`). Node compat modules (`node:os`) are acceptable when Bun doesn't have an equivalent.
- **Formatting**: Prettier with single quotes, no parens on single arrow params, 180 char print width (see `.prettierrc`).
