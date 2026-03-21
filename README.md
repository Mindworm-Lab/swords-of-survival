# Swords of Survival

A browser-first multiplayer roguelike with a high-end symbolic interface.

## Architecture

- **server/** — Rust authoritative game server (actix-web + actix-ws + tokio)
- **client/** — Vite + React + TypeScript symbolic client
- **protocol/** — Shared protocol definitions (JSON Schema + TypeScript types)
- **content/** — Data-driven game content (maps, encounters, items)
- **deploy/** — Deployment configurations (Docker, NGINX)

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Game Server | Rust (actix-web, actix-ws, tokio) | Authoritative simulation, WebSocket transport |
| Client | Vite + React + TypeScript | Symbol-based browser UI with Canvas rendering |
| Protocol | JSON Schema | Shared interface contract between server and client |
| Hosting | NGINX + Let's Encrypt | Reverse proxy, static serving, SSL |
| Deployment | Docker Compose | Reliable single-command deployment |

## Development

```bash
# Server
cd server && cargo run

# Client
cd client && npm install && npm run dev

# Production build
cd client && npm run build
```

## License

Proprietary — All rights reserved.
