/**
 * HTML5 Canvas-based symbol/glyph renderer for the game viewport.
 *
 * Renders a roguelike tile grid using monospace characters on canvas.
 * Decoupled from React — operates on a raw HTMLCanvasElement and
 * typed GameState. Can be swapped for WebGL later without touching React.
 */

import type {
  GameState,
  Player,
  Entity,
  Tile,
  TileType,
} from "@swords-of-survival/protocol";

// ─── Rendering Configuration ─────────────────────────────────────────────────

export interface RendererConfig {
  /** Width of each grid cell in pixels. */
  readonly cellSize: number;
  /** Font family for glyph rendering. */
  readonly fontFamily: string;
  /** Background color for the canvas. */
  readonly backgroundColor: string;
}

const DEFAULT_CONFIG: RendererConfig = {
  cellSize: 20,
  fontFamily: "monospace",
  backgroundColor: "#0d0d1a",
};

// ─── Color Mapping ───────────────────────────────────────────────────────────

/** Color for each tile type — dark roguelike aesthetic. */
const TILE_COLORS: Record<TileType, string> = {
  wall: "#4a4a5e",
  floor: "#2a2a3a",
  door: "#b8860b",
  water: "#1a3a6a",
  lava: "#8b2500",
};

/** Symbol colors for tiles — what color the character is drawn in. */
const TILE_SYMBOL_COLORS: Record<TileType, string> = {
  wall: "#6a6a7e",
  floor: "#3a3a4a",
  door: "#daa520",
  water: "#4a8ad4",
  lava: "#ff4500",
};

const CURRENT_PLAYER_COLOR = "#00ff88";
const OTHER_PLAYER_COLOR = "#ffd700";
const ENTITY_COLOR = "#e06060";

// ─── Renderer ────────────────────────────────────────────────────────────────

export interface GameRenderer {
  /** Render a full game state frame. */
  render(state: GameState, currentPlayerId: string | null): void;
  /** Resize the canvas to fit the room dimensions. */
  resize(roomWidth: number, roomHeight: number): void;
  /** Update configuration. */
  setConfig(overrides: Partial<RendererConfig>): void;
  /** Get current config. */
  getConfig(): RendererConfig;
}

/**
 * Creates a game renderer bound to a canvas element.
 * The renderer is stateless — it draws whatever GameState is passed in.
 */
export function createRenderer(
  canvas: HTMLCanvasElement,
  configOverrides: Partial<RendererConfig> = {},
): GameRenderer {
  let config: RendererConfig = { ...DEFAULT_CONFIG, ...configOverrides };
  const maybeCtx = canvas.getContext("2d");
  if (maybeCtx === null) {
    throw new Error("Failed to get 2D rendering context from canvas");
  }
  // Non-null after the guard — assign to a separate const so TS narrows in closures.
  const ctx: CanvasRenderingContext2D = maybeCtx;

  function resize(roomWidth: number, roomHeight: number): void {
    const dpr = window.devicePixelRatio || 1;
    const logicalW = roomWidth * config.cellSize;
    const logicalH = roomHeight * config.cellSize;
    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
    canvas.style.width = `${logicalW}px`;
    canvas.style.height = `${logicalH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawBackground(): void {
    ctx.fillStyle = config.backgroundColor;
    ctx.fillRect(
      0,
      0,
      canvas.width / (window.devicePixelRatio || 1),
      canvas.height / (window.devicePixelRatio || 1),
    );
  }

  function drawTile(tile: Tile, x: number, y: number): void {
    const px = x * config.cellSize;
    const py = y * config.cellSize;

    // Draw tile background
    ctx.fillStyle = TILE_COLORS[tile.tileType];
    ctx.fillRect(px, py, config.cellSize, config.cellSize);

    // Draw tile symbol
    ctx.fillStyle = TILE_SYMBOL_COLORS[tile.tileType];
    ctx.font = `${config.cellSize - 2}px ${config.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      tile.symbol,
      px + config.cellSize / 2,
      py + config.cellSize / 2,
    );
  }

  function drawGlyph(
    symbol: string,
    x: number,
    y: number,
    color: string,
  ): void {
    const px = x * config.cellSize;
    const py = y * config.cellSize;

    ctx.fillStyle = color;
    ctx.font = `bold ${config.cellSize - 2}px ${config.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(symbol, px + config.cellSize / 2, py + config.cellSize / 2);
  }

  function drawPlayer(
    player: Player,
    isCurrent: boolean,
  ): void {
    const color = isCurrent ? CURRENT_PLAYER_COLOR : OTHER_PLAYER_COLOR;
    drawGlyph(player.symbol, player.position.x, player.position.y, color);
  }

  function drawEntity(entity: Entity): void {
    drawGlyph(
      entity.symbol,
      entity.position.x,
      entity.position.y,
      ENTITY_COLOR,
    );
  }

  return {
    render(state: GameState, currentPlayerId: string | null) {
      drawBackground();

      // Draw tiles (row-major: tiles[y][x])
      const { room } = state;
      for (let y = 0; y < room.height; y++) {
        const row = room.tiles[y];
        if (row === undefined) continue;
        for (let x = 0; x < room.width; x++) {
          const tile = row[x];
          if (tile === undefined) continue;
          drawTile(tile, x, y);
        }
      }

      // Draw entities
      for (const entity of Object.values(state.entities)) {
        drawEntity(entity);
      }

      // Draw players (current player on top)
      const players = Object.values(state.players);
      for (const player of players) {
        if (player.id !== currentPlayerId) {
          drawPlayer(player, false);
        }
      }
      // Draw current player last so it's on top
      if (currentPlayerId !== null) {
        const current = state.players[currentPlayerId];
        if (current !== undefined) {
          drawPlayer(current, true);
        }
      }
    },

    resize,

    setConfig(overrides: Partial<RendererConfig>) {
      config = { ...config, ...overrides };
    },

    getConfig(): RendererConfig {
      return config;
    },
  };
}
