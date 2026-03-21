# Content Directory — Swords of Survival

Data-driven game content definitions. These files are loaded by the server at startup and define the game world. Content is presentation-agnostic — no rendering logic, no client dependencies.

## Directory Structure

```
content/
├── rooms/          Room/map definitions
├── entities/       Entity templates (players, enemies, NPCs)
├── items/          Item definitions
└── README.md       This file
```

## Schema Conventions

### Rooms (`rooms/*.json`)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | ✅ | Unique room identifier. Referenced by sessions and entity spawns. |
| `name` | `string` | ✅ | Human-readable display name. |
| `width` | `integer` | ✅ | Room width in tiles. Must match tile row lengths. |
| `height` | `integer` | ✅ | Room height in tiles. Must match number of tile rows. |
| `description` | `string` | ✅ | Flavor text for the room. |
| `spaceType` | `string` | ❌ | Space type: `"hub"` or `"spoke"`. Defaults to `"spoke"` if omitted. |
| `tiles` | `string[][]` | ✅ | 2D grid of single-character tile codes (row-major, `tiles[y][x]`). |
| `spawnPoints` | `Position[]` | ✅ | Valid player spawn positions `{ x, y }`. At least one required. |
| `entities` | `EntitySpawn[]` | ✅ | Pre-placed entities (can be empty `[]`). |

**Tile codes:**

| Code | Tile Type | Walkable | Symbol |
|------|-----------|----------|--------|
| `#` | wall | no | `#` |
| `.` | floor | yes | `.` |
| `+` | door | yes | `+` |
| `~` | water | no | `~` |
| `=` | lava | no | `=` |

### Entities (`entities/*.json`)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | ✅ | Unique entity type identifier. |
| `name` | `string` | ✅ | Human-readable name. |
| `symbol` | `string` (1 char) | ✅ | Display symbol on the tile grid. |
| `baseHealth` | `integer` | ✅ | Starting health points. |
| `baseSpeed` | `integer` | ✅ | Movement speed (tiles per turn). |
| `properties` | `object` | ✅ | Type-specific properties (e.g., `hostile`, `damage`). |

### Items (`items/*.json`)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | ✅ | Unique item identifier. |
| `name` | `string` | ✅ | Human-readable name. |
| `symbol` | `string` (1 char) | ✅ | Display symbol on the tile grid. |
| `description` | `string` | ✅ | Flavor text / effect description. |
| `properties` | `object` | ✅ | Item-specific properties (e.g., `healAmount`, `consumable`). |

## Design Principles

1. **Presentation-agnostic**: Content defines semantics, not rendering. The `symbol` field is a hint; clients may render differently.
2. **Additive evolution**: New fields are always optional. Existing content must remain valid as the schema grows.
3. **Single-character symbols**: All symbols are exactly one character for tile-grid rendering.
4. **Integer coordinates**: All positions use integer `{ x, y }` on the tile grid. Origin `(0, 0)` is top-left.

## Space Types

Rooms declare a `spaceType` field to classify them within the hub-and-spoke model:

| Value | Description |
|-------|-------------|
| `"hub"` | Shared social space. Persistent (never destroyed). No hostile entities. Open layout for gathering. |
| `"spoke"` | Party-oriented gameplay space. Ephemeral (created on demand, destroyed when empty). May contain enemies and hazards. |

If `spaceType` is omitted, the server defaults to `"spoke"` for backward compatibility.

## Available Rooms

| File | ID | Space Type | Size | Description |
|------|----|------------|------|-------------|
| `rooms/starter_room.json` | `starter_room` | spoke | 20×15 | A dimly lit stone hall. The default spoke room. |
| `rooms/hub_town.json` | `hub_town` | hub | 30×20 | A bustling crossroads with water features and multiple exits. |
| `rooms/dungeon_entrance.json` | `dungeon_entrance` | spoke | 15×12 | A narrow dungeon passage with tight corridors and entity spawns. |
