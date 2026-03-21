# Swords of Survival — Application Specification

## Project Charter

Browser-first multiplayer roguelike with a symbol-based interface. The UI draws from Dwarf Fortress, Rogue, and adjacent symbol-first systems as precedent, implemented with modern rendering: high-end typography, advanced glyph handling, layered visual states, precise readability, and dense information design.

## Architectural Principles

### Strict Separation of Concerns

1. **Simulation Layer** (`/server`): Owns all game rules, state, and authority. Zero dependency on any presentation model (no ASCII, tiles, sprites, or DOM concepts).
2. **Interface Contract** (`/protocol`): Owns schema definitions, message types, and synchronization contracts. The bridge between simulation and presentation.
3. **Client Presentation** (`/client`): Owns rendering, input, local feedback, camera logic, symbol composition, and UI. The symbolic interface is the first client, not a permanent constraint.

### Authoritative Server Model

The server owns: movement, combat, AI, loot, room state, progression state, and run state. Clients send inputs and receive synchronized state. No client-side prediction in v1.

### Data-Driven Content Pipeline

Maps, encounters, metadata, procedural rules, and interactable state are authored in structured formats (`/content`) and consumed by shared tooling. Content definitions are presentation-agnostic.

## Technology Decisions (Locked)

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Game server language | Rust | Low-latency, memory-safe, strong concurrency model for real-time authoritative server |
| Server framework | actix-web + actix-ws + tokio | Mature async Rust web framework with WebSocket support |
| Client framework | Vite + React + TypeScript | User preference. Fast dev iteration, type safety |
| Rendering approach | HTML5 Canvas, symbol/glyph-based | Charter requirement: no sprite dependency |
| Transport protocol | JSON over WebSocket | Simple, debuggable for iter-0. Can migrate to binary later |
| Hosting | NGINX reverse proxy + Let's Encrypt SSL | User requirement |
| Deployment | Docker Compose | Single-command reliable deployment |
| Domain | nm90f16v.apps.clankie.ai | Clankie-managed, DNS later |

## Explicit Ambiguities (Acknowledged, Not Blocking)

### Multiplayer Topology
- **Options**: MMO hub-and-spoke, small-session invite-only, hybrid
- **Iter-0 approach**: Game-agnostic session/lobby layer. Each session runs an independent game instance. Small cooperative groups for now.
- **Design constraint**: The session/transport layer MUST be decoupled from game-specific logic for potential reuse across different games.

### Persistence
- **Iter-0**: In-memory state only. No database.
- **Deferred**: Database selection (PostgreSQL likely) when persistence requirements crystallize.

### Authentication
- **Iter-0**: Simple username + session token. No accounts.
- **Deferred**: OAuth/account system.

### Content Pipeline Tooling
- **Iter-0**: JSON-based content definitions loaded at server startup.
- **Deferred**: Editor tooling, validation pipelines, procedural generation systems.

## Server Architecture

### Port Configuration
- Rust server: `127.0.0.1:8080` (internal only)
- NGINX: ports 80/443 (external)
- NGINX routes: `/api/*` and `/ws` → Rust server, all else → static client build

### Module Structure
```
server/src/
├── main.rs           # Entry point, HTTP/WS server setup
├── session/          # Game-agnostic session management (create/join/leave)
├── game/             # Game-specific simulation logic
│   ├── mod.rs
│   ├── state.rs      # Game state types
│   ├── room.rs       # Room/map logic
│   └── systems.rs    # ECS-style game systems
├── protocol/         # Server-side protocol types (mirrors /protocol schemas)
└── content/          # Content loading and validation
```

### Client Architecture
```
client/src/
├── main.tsx          # React entry point
├── App.tsx           # Root component with routing
├── network/          # WebSocket connection management
├── lobby/            # Session create/join UI
├── game/             # Game screen
│   ├── GameView.tsx  # Canvas container
│   ├── renderer.ts   # Symbol-based Canvas renderer
│   └── input.ts      # Keyboard input handler
├── protocol/         # Client-side protocol types
└── ui/               # Shared UI components
```

## Iteration-0 Scope

1. Player connects via browser, enters username
2. Can create or join a game session
3. Session places player in a single room (loaded from /content)
4. Room rendered with symbols: `@` player, `#` wall, `.` floor
5. Multiple players see each other in the same room
6. Arrow keys / WASD move the player
7. Server authoritative: validates moves, broadcasts state
8. Site reachable at https://nm90f16v.apps.clankie.ai
