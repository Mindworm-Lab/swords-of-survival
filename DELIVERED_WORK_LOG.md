# Swords of Survival — Delivered Work Log

## Iteration 0 (Completed)
- Project skeleton with monorepo structure
- Rust game server: WebSocket, sessions, movement, content loading
- Vite + React + TypeScript client with Canvas2D renderer
- Protocol definitions (TypeScript + JSON schemas)
- NGINX + SSL deployment on nm90f16v.apps.clankie.ai
- End-to-end verified: lobby → session creation → movement → wall collision

## Iteration 1 (Completed)

### Workstream A: Visual Token System Foundation
- 10 typed token modules in `client/src/renderer/tokens/`
- Categories: typography, glyph scale, contrast, elevation, atmosphere, color, motion, deformation, spacing, focus
- 175 tests validating token structure

### Workstream B: PixiJS Scene Runtime Integration
- PixiJS v8 replaces Canvas2D renderer
- Zustand vanilla store (external-store pattern for PixiJS + React)
- Zod v4 schemas for all server message validation
- SceneRuntime with object pooling and HiDPI support
- GameViewPixi React bridge with StrictMode safety

### Workstream C: 3/4 Axonometric Board
- Axonometric tile projection (32×24 tiles, 0.75 vertical compression)
- Smooth camera following player position
- Peripheral deformation: displacement, desaturation, darkening at edges
- Center tactical area (35% radius) remains metrically trustworthy

### Workstream D: Movement and Spatial Readability
- Protocol: move_result message (accepted/rejected with position)
- Explicit player_id in session payloads
- Movement anticipation: 30% visual shift toward target on input
- Confirmation: smooth transition + green flash
- Rejection: snap back + shake + red flash + blocked sound

### Workstream E: Asset Meaning Registry
- Semantic families (world_state, player_state, movement_legality, etc.)
- Response families with visual token overrides and audio cue IDs
- Howler.js audio manager with synthesized placeholder sounds

### Workstream F: Space Model and Topology
- Server: PlayerIdentity, Party, SpaceInstance separation
- Hub-and-spoke space model (hub persists, spokes auto-clean)
- Protocol: space_entered/space_left/space_transition messages
- Content: hub_town.json (30×20), dark_crypt.json (15×12), starter_room.json tagged

### Integration
- App.tsx → Zustand store + handleServerMessage dispatcher
- Connection.ts → Zod parseServerMessage (replaces shallow type guard)
- Full message flow: WebSocket → Zod → messageHandler → Zustand → SceneRuntime

### Production Deployment
- Server rebuilt in release mode
- Client production build deployed
- Site live at https://nm90f16v.apps.clankie.ai

### Test Coverage
- 104+ Rust tests (server)
- 175+ Vitest tests (token system)
- 22 Zustand store tests
- 21 Zod schema tests
- 19 asset registry tests
- 30 projection tests
- Deformation tests
- MovementFeedback tests
- SceneRuntime tests
- messageHandler tests
