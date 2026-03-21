# Swords of Survival — Iteration 0 Delivery Log

## Delivery Date
2026-03-21

## Live Site
https://nm90f16v.apps.clankie.ai

## What Was Delivered

### Infrastructure
- NGINX reverse proxy with Let's Encrypt SSL on nm90f16v.apps.clankie.ai
- HTTP→HTTPS redirect (301)
- Static client served from /client/dist
- /api/* and /ws proxied to Rust server on 127.0.0.1:8080
- Rust release binary running as background process

### Rust Game Server (/server)
- Authoritative game server using actix-web 4 + actix-ws + tokio
- Source files: main.rs, protocol.rs, session.rs, game.rs, content.rs
- Game-agnostic session management (create/join/leave sessions)
- Game simulation: room grid loaded from content, player positions, move commands
- JSON content loading from /content directory
- Health endpoint: GET /api/health
- WebSocket endpoint: /ws
- All tests pass, clippy clean

### Vite React TypeScript Client (/client)
- WebSocket connection manager with auto-reconnect and exponential backoff
- Lobby screen: create session with username, or join existing by session ID
- HTML5 Canvas game renderer with symbol/glyph-based rendering
- HiDPI display support, 20px grid cells, dark roguelike theme
- Game HUD: session ID, tick count, player list with health bars
- Keyboard input: Arrow keys + WASD, 10/sec throttle
- App state machine: lobby → game on session events
- Zero TypeScript errors, zero ESLint warnings
- Production build: ~200KB JS, ~600B CSS

### Protocol Definitions (/protocol)
- @swords-of-survival/protocol npm package
- TypeScript types for all client↔server messages
- JSON Schema files for client messages, server messages, game state
- Full protocol documentation in PROTOCOL.md

### Content Pipeline (/content)
- rooms/starter_room.json: 20x15 room with wall (#), floor (.), door (+), water (~) tiles and 4 spawn points
- entities/player.json: 100hp, @ symbol
- entities/skeleton.json: hostile, 30hp, s symbol
- items/health_potion.json: 25hp heal, ! symbol
- Schema documentation in content/README.md

### Git Repository
- Local git repo with 2 commits on master branch
- .gitignore configured for node_modules, target, dist, .env, IDE artifacts
- Lock files tracked for reproducible builds
- No GitHub remote (no credentials available) — ready for remote addition

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Game Server | Rust (actix-web 4, actix-ws 0.3, tokio 1) |
| Client | Vite + React 19 + TypeScript 5 |
| Rendering | HTML5 Canvas, symbol/glyph-based |
| Transport | JSON over WebSocket |
| Hosting | NGINX + Let's Encrypt SSL |
| Domain | nm90f16v.apps.clankie.ai |

## Verification Results

All end-to-end tests performed on 2026-03-21 UTC.

### 1. Services Running
- ✅ **NGINX**: master + worker process running (PID 2492)
- ✅ **Rust server**: `swords-of-survival-server` release binary running (PID 28136) on 127.0.0.1:8080

### 2. HTTPS Site Loading
- ✅ **GET https://nm90f16v.apps.clankie.ai** → HTTP 200, returns HTML with `<title>Swords of Survival</title>`
- ✅ **Static assets**: `index-BviaohIo.js` (200KB), `index-BfcAURE9.css` (599B) served correctly
- ✅ **Rendered page**: Lobby screen displays with "⚔ Swords of Survival" heading, username input, create/join session buttons, and "Connected" WebSocket status indicator

### 3. Health Endpoint
- ✅ **GET https://nm90f16v.apps.clankie.ai/api/health** → HTTP 200, `{"status":"ok"}`

### 4. WebSocket Session Creation
- ✅ **Connect to wss://nm90f16v.apps.clankie.ai/ws** → WebSocket handshake succeeds
- ✅ **Send `create_session`** → Received `session_created` with valid UUID session ID, playerCount=1, maxPlayers=4, roomId="starter_room"
- ✅ **Example response**: `{"type":"session_created","payload":{"sessionId":"e0bb57ff-9efa-4496-a1c6-fd9cd814c30b","playerCount":1,"maxPlayers":4,"roomId":"starter_room"}}`

### 5. Game State Updates
- ✅ **Send `move` (direction: "right")** → Received `state_update` with full GameState including:
  - 20×15 tile grid with wall (#), floor (.), door (+), water (~) tile types
  - Player object with @ symbol, position {x:11, y:7} → {x:12, y:7} after move, 100/100 health
  - Session ID, tick counter incrementing (tick 1 → tick 2)
- ✅ **Wall collision**: Send `move` (direction: "down") from spawn → Received `{"type":"error","payload":{"code":"invalid_move","message":"Can't walk through that tile"}}` (correct rejection)

### 6. Ping/Pong
- ✅ **Send `ping`** → Received `{"type":"pong","payload":{}}` (keep-alive works)

### Summary
All 6 verification categories PASSED. The full gameplay loop is functional: connect → create session → receive game state → move player → see updated state → collision detection working.

## Acknowledged Ambiguities (Not Blocking)
- **Multiplayer topology**: MMO hub-and-spoke vs small-session invite-only vs hybrid — iter-0 uses game-agnostic session layer
- **Persistence**: In-memory only, no database — deferred until requirements crystallize
- **Authentication**: Simple username + session token, no accounts — deferred
- **Content pipeline tooling**: JSON definitions loaded at startup — editor tooling deferred

## Known Limitations
- Rust server runs via nohup, not systemd — won't survive reboots
- No database persistence — game state lost on server restart
- No authentication/accounts — username only
- Single room only (starter_room) — no room transitions or procedural generation yet
- No combat system yet — movement only
- No AI entities yet — skeleton defined in content but not spawned
