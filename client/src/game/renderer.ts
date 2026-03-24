/**
 * HTML5 Canvas-based symbol/glyph renderer for the game viewport.
 *
 * Renders a roguelike tile grid using monospace characters on canvas.
 * Decoupled from React — operates on a raw HTMLCanvasElement and
 * typed GameState. Can be swapped for WebGL later without touching React.
 */

import type {
  GameState,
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
  /** Maximum viewport width in tiles. */
  readonly viewportWidth: number;
  /** Maximum viewport height in tiles. */
  readonly viewportHeight: number;
}

const DEFAULT_CONFIG: RendererConfig = {
  cellSize: 20,
  fontFamily: "monospace",
  backgroundColor: "#0d0d1a",
  viewportWidth: 40,
  viewportHeight: 30,
};

// ─── Color Mapping ───────────────────────────────────────────────────────────

/** Color for each tile type — dark roguelike aesthetic. */
export const TILE_COLORS: Record<TileType, string> = {
  wall: "#4a4a5e",
  floor: "#2a2a3a",
  door: "#b8860b",
  water: "#1a3a6a",
  lava: "#8b2500",
  grass: "#1a3a1a",
  dirt: "#3a2a1a",
  sand: "#4a3a1a",
  stone: "#3a3a3e",
  bridge: "#3a2a10",
  stairs_up: "#2a2a3a",
  stairs_down: "#2a2a3a",
  tree: "#0a2a0a",
  bush: "#1a2a0a",
  road: "#2a2a20",
  cobblestone: "#2a2a28",
  gravel: "#2a2820",
  swamp: "#1a2a1a",
  ice: "#1a2a4a",
  snow: "#3a3a4a",
  exit_portal: "#2a1a3a",
};

/** Symbol colors for tiles — what color the character is drawn in. */
const TILE_SYMBOL_COLORS: Record<TileType, string> = {
  wall: "#6a6a7e",
  floor: "#3a3a4a",
  door: "#daa520",
  water: "#4a8ad4",
  lava: "#ff4500",
  grass: "#3a8a3a",
  dirt: "#8a6a3a",
  sand: "#c4a44a",
  stone: "#7a7a8e",
  bridge: "#8a6a30",
  stairs_up: "#aaaacc",
  stairs_down: "#8888aa",
  tree: "#2a7a2a",
  bush: "#4a8a2a",
  road: "#6a6a50",
  cobblestone: "#6a6a68",
  gravel: "#7a7860",
  swamp: "#4a7a3a",
  ice: "#6ac4ff",
  snow: "#c0c0e0",
  exit_portal: "#c060ff",
};

const CURRENT_PLAYER_COLOR = "#00ff88";
const OTHER_PLAYER_COLOR = "#ffd700";
const ENTITY_COLOR = "#e06060";

// ─── Renderer ────────────────────────────────────────────────────────────────

export interface GameRenderer {
  /** Render a full game state frame. */
  render(state: GameState, currentPlayerId: string | null): void;
  /** Resize the canvas to fit the viewport (clamped to room dimensions). */
  resize(roomWidth: number, roomHeight: number): void;
  /** Show a room name banner that fades out over ~2 seconds. */
  showRoomBanner(roomId: string): void;
  /** Update configuration. */
  setConfig(overrides: Partial<RendererConfig>): void;
  /** Get current config. */
  getConfig(): RendererConfig;
}

// ─── Camera ──────────────────────────────────────────────────────────────────

/**
 * Calculates the camera position (top-left tile of the visible area).
 * Centers on the player, clamps to room boundaries so no void is shown.
 * For rooms smaller than the viewport, centers the room in the viewport.
 */
function calculateCamera(
  playerX: number,
  playerY: number,
  roomWidth: number,
  roomHeight: number,
  vpWidth: number,
  vpHeight: number,
): { cameraX: number; cameraY: number } {
  const effectiveVpW = Math.min(vpWidth, roomWidth);
  const effectiveVpH = Math.min(vpHeight, roomHeight);

  let cameraX = playerX - Math.floor(effectiveVpW / 2);
  let cameraY = playerY - Math.floor(effectiveVpH / 2);

  // Clamp so camera never shows tiles outside the room
  cameraX = Math.max(0, Math.min(cameraX, roomWidth - effectiveVpW));
  cameraY = Math.max(0, Math.min(cameraY, roomHeight - effectiveVpH));

  return { cameraX, cameraY };
}

// ─── Room Banner ─────────────────────────────────────────────────────────────

/** Duration in ms for the room name banner to display. */
const BANNER_DURATION_MS = 2000;
/** Duration in ms for the banner fade-out at the end. */
const BANNER_FADE_MS = 600;

/**
 * Creates a game renderer bound to a canvas element.
 * Renders only the visible viewport area and centers the camera on the player.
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

  // Banner state
  let bannerText: string | null = null;
  let bannerStartTime = 0;

  function resize(roomWidth: number, roomHeight: number): void {
    const vpW = Math.min(config.viewportWidth, roomWidth);
    const vpH = Math.min(config.viewportHeight, roomHeight);
    const dpr = window.devicePixelRatio || 1;
    const logicalW = vpW * config.cellSize;
    const logicalH = vpH * config.cellSize;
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

  function drawExitLabel(label: string, vx: number, vy: number): void {
    const px = vx * config.cellSize + config.cellSize / 2;
    const py = vy * config.cellSize - 4;
    ctx.fillStyle = "#c060ff";
    ctx.font = `bold 9px ${config.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, px, py);
  }

  function drawBanner(vpW: number, vpH: number): void {
    if (bannerText === null) return;
    const elapsed = performance.now() - bannerStartTime;
    if (elapsed > BANNER_DURATION_MS) {
      bannerText = null;
      return;
    }

    // Compute alpha: full opacity, then fade out in the last BANNER_FADE_MS
    const fadeStart = BANNER_DURATION_MS - BANNER_FADE_MS;
    const alpha = elapsed < fadeStart
      ? 1.0
      : 1.0 - (elapsed - fadeStart) / BANNER_FADE_MS;

    const canvasW = vpW * config.cellSize;
    const canvasH = vpH * config.cellSize;

    // Semi-transparent backdrop
    ctx.save();
    ctx.globalAlpha = alpha * 0.6;
    ctx.fillStyle = "#0d0d1a";
    const bannerH = 40;
    const bannerY = canvasH / 2 - bannerH / 2;
    ctx.fillRect(0, bannerY, canvasW, bannerH);

    // Banner text
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#e0e0ff";
    ctx.font = `bold 18px ${config.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bannerText, canvasW / 2, canvasH / 2);
    ctx.restore();
  }

  function isVisible(
    worldX: number,
    worldY: number,
    cameraX: number,
    cameraY: number,
    vpW: number,
    vpH: number,
  ): { visible: boolean; vx: number; vy: number } {
    const vx = worldX - cameraX;
    const vy = worldY - cameraY;
    const visible = vx >= 0 && vx < vpW && vy >= 0 && vy < vpH;
    return { visible, vx, vy };
  }

  /** Request another frame if the banner is still animating. */
  let bannerRafId: number | null = null;
  let lastRenderState: GameState | null = null;
  let lastRenderPlayerId: string | null = null;

  function scheduleBannerFrame(): void {
    if (bannerRafId !== null) return;
    bannerRafId = requestAnimationFrame(() => {
      bannerRafId = null;
      if (bannerText !== null && lastRenderState !== null) {
        // Re-render the full frame to update banner opacity
        renderFrame(lastRenderState, lastRenderPlayerId);
      }
    });
  }

  function renderFrame(state: GameState, currentPlayerId: string | null): void {
    const { room } = state;
    const vpW = Math.min(config.viewportWidth, room.width);
    const vpH = Math.min(config.viewportHeight, room.height);

    // Determine player position for camera centering
    const currentPlayer = currentPlayerId !== null
      ? state.players[currentPlayerId]
      : undefined;
    const playerX = currentPlayer?.position.x ?? Math.floor(room.width / 2);
    const playerY = currentPlayer?.position.y ?? Math.floor(room.height / 2);

    const { cameraX, cameraY } = calculateCamera(
      playerX,
      playerY,
      room.width,
      room.height,
      vpW,
      vpH,
    );

    drawBackground();

    // Draw only visible tiles (viewport-clipped)
    for (let vy = 0; vy < vpH; vy++) {
      const worldY = cameraY + vy;
      const row = room.tiles[worldY];
      if (row === undefined) continue;
      for (let vx = 0; vx < vpW; vx++) {
        const worldX = cameraX + vx;
        const tile = row[worldX];
        if (tile === undefined) continue;
        drawTile(tile, vx, vy);
      }
    }

    // Draw exit labels on visible exit tiles
    if (room.exits !== undefined) {
      for (const exit of room.exits) {
        const ev = isVisible(exit.position.x, exit.position.y, cameraX, cameraY, vpW, vpH);
        if (ev.visible) {
          drawExitLabel(exit.label, ev.vx, ev.vy);
        }
      }
    }

    // Draw entities (only visible)
    for (const entity of Object.values(state.entities)) {
      const ev = isVisible(entity.position.x, entity.position.y, cameraX, cameraY, vpW, vpH);
      if (ev.visible) {
        drawGlyph(entity.symbol, ev.vx, ev.vy, ENTITY_COLOR);
      }
    }

    // Draw players (current player on top, only visible)
    const players = Object.values(state.players);
    for (const player of players) {
      if (player.id !== currentPlayerId) {
        const pv = isVisible(player.position.x, player.position.y, cameraX, cameraY, vpW, vpH);
        if (pv.visible) {
          drawGlyph(player.symbol, pv.vx, pv.vy, OTHER_PLAYER_COLOR);
        }
      }
    }
    if (currentPlayerId !== null) {
      const current = state.players[currentPlayerId];
      if (current !== undefined) {
        const pv = isVisible(current.position.x, current.position.y, cameraX, cameraY, vpW, vpH);
        if (pv.visible) {
          drawGlyph(current.symbol, pv.vx, pv.vy, CURRENT_PLAYER_COLOR);
        }
      }
    }

    // Draw room transition banner overlay (if active)
    drawBanner(vpW, vpH);

    // If banner is still animating, schedule another frame
    if (bannerText !== null) {
      scheduleBannerFrame();
    }
  }

  return {
    render(state: GameState, currentPlayerId: string | null) {
      lastRenderState = state;
      lastRenderPlayerId = currentPlayerId;
      renderFrame(state, currentPlayerId);
    },

    resize,

    showRoomBanner(roomId: string) {
      // Convert room ID to human-readable name: "towne_square" → "Towne Square"
      bannerText = roomId
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      bannerStartTime = performance.now();
      // If we have a cached render state, re-render immediately to show banner
      if (lastRenderState !== null) {
        renderFrame(lastRenderState, lastRenderPlayerId);
      }
    },

    setConfig(overrides: Partial<RendererConfig>) {
      config = { ...config, ...overrides };
    },

    getConfig(): RendererConfig {
      return config;
    },
  };
}
