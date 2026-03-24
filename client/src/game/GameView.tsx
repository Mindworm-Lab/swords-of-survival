/**
 * Game view — renders the game canvas and HUD overlay.
 *
 * Manages the canvas lifecycle, wires up the renderer and input handler,
 * and displays session info. The canvas receives keyboard focus so the
 * input handler can capture movement keys.
 */

import { useEffect, useRef, useCallback, useState } from "react";
import type { GameState, SessionInfo, Direction, TileType } from "@swords-of-survival/protocol";
import type { Connection, ConnectionState } from "../network/connection.ts";
import { createRenderer, TILE_COLORS } from "./renderer.ts";
import { createInputHandler } from "./input.ts";
import type { GameRenderer } from "./renderer.ts";
import type { InputHandler } from "./input.ts";
import { renderAtlas } from "./worldMap.ts";

// ─── Minimap Constants ───────────────────────────────────────────────────────

const MINIMAP_SIZE = 150;

/** Default viewport dimensions (must match renderer DEFAULT_CONFIG). */
const VIEWPORT_WIDTH = 40;
const VIEWPORT_HEIGHT = 30;

/**
 * Render the minimap — a scaled-down overview of the entire room.
 *
 * Draws terrain, exit portals, entities, other players, the current player,
 * and a viewport rectangle showing what the main canvas is displaying.
 */
function renderMinimap(
  canvas: HTMLCanvasElement,
  state: GameState,
  currentPlayerId: string | null,
): void {
  const ctx = canvas.getContext("2d");
  if (ctx === null) return;

  const { room } = state;
  const mapW = MINIMAP_SIZE;
  const mapH = MINIMAP_SIZE;

  // Scale to fit the room within the minimap, preserving aspect ratio
  const scaleX = mapW / room.width;
  const scaleY = mapH / room.height;
  const scale = Math.min(scaleX, scaleY);

  // Center the room if aspect ratios differ
  const offsetX = (mapW - room.width * scale) / 2;
  const offsetY = (mapH - room.height * scale) / 2;

  // Clear with dark background
  ctx.fillStyle = "rgba(13, 13, 26, 0.85)";
  ctx.fillRect(0, 0, mapW, mapH);

  // Draw tiles
  const tileSize = Math.max(scale, 1);
  for (let y = 0; y < room.height; y++) {
    const row = room.tiles[y];
    if (row === undefined) continue;
    for (let x = 0; x < room.width; x++) {
      const tile = row[x];
      if (tile === undefined) continue;
      ctx.fillStyle = TILE_COLORS[tile.tileType as TileType] ?? "#2a2a3a";
      ctx.fillRect(
        offsetX + x * scale,
        offsetY + y * scale,
        tileSize,
        tileSize,
      );
    }
  }

  // Draw exit portals (highlighted)
  if (room.exits !== undefined) {
    ctx.fillStyle = "#c060ff";
    const exitSize = Math.max(scale * 2, 2);
    for (const exit of room.exits) {
      ctx.fillRect(
        offsetX + exit.position.x * scale - 0.5,
        offsetY + exit.position.y * scale - 0.5,
        exitSize,
        exitSize,
      );
    }
  }

  // Draw entities
  ctx.fillStyle = "#e06060";
  const entitySize = Math.max(scale * 1.5, 2);
  for (const entity of Object.values(state.entities)) {
    ctx.fillRect(
      offsetX + entity.position.x * scale,
      offsetY + entity.position.y * scale,
      entitySize,
      entitySize,
    );
  }

  // Draw other players (gold)
  const playerDotSize = Math.max(scale * 2, 3);
  for (const player of Object.values(state.players)) {
    if (player.id === currentPlayerId) continue;
    ctx.fillStyle = "#ffd700";
    ctx.fillRect(
      offsetX + player.position.x * scale - 0.5,
      offsetY + player.position.y * scale - 0.5,
      playerDotSize,
      playerDotSize,
    );
  }

  // Draw current player on top (bright green)
  if (currentPlayerId !== null) {
    const current = state.players[currentPlayerId];
    if (current !== undefined) {
      ctx.fillStyle = "#00ff88";
      ctx.fillRect(
        offsetX + current.position.x * scale - 0.5,
        offsetY + current.position.y * scale - 0.5,
        playerDotSize,
        playerDotSize,
      );

      // Draw viewport rectangle
      const vpW = Math.min(VIEWPORT_WIDTH, room.width);
      const vpH = Math.min(VIEWPORT_HEIGHT, room.height);
      let camX = current.position.x - Math.floor(vpW / 2);
      let camY = current.position.y - Math.floor(vpH / 2);
      camX = Math.max(0, Math.min(camX, room.width - vpW));
      camY = Math.max(0, Math.min(camY, room.height - vpH));

      ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
      ctx.lineWidth = 1;
      ctx.strokeRect(
        offsetX + camX * scale,
        offsetY + camY * scale,
        vpW * scale,
        vpH * scale,
      );
    }
  }
}

// ─── Props ───────────────────────────────────────────────────────────────────

interface GameViewProps {
  readonly connection: Connection;
  readonly connectionState: ConnectionState;
  readonly gameState: GameState | null;
  readonly sessionInfo: SessionInfo;
  readonly playerId: string | null;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function GameView({
  connection,
  connectionState,
  gameState,
  sessionInfo,
  playerId,
}: GameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const atlasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const inputRef = useRef<InputHandler | null>(null);
  const prevRoomIdRef = useRef<string>("");
  const [showAtlas, setShowAtlas] = useState(false);

  // Stable move callback that always reads the latest connection
  const handleMove = useCallback(
    (direction: Direction) => {
      connection.send({ type: "move", payload: { direction } });
    },
    [connection],
  );

  // Initialize renderer and input handler
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;

    const renderer = createRenderer(canvas);
    rendererRef.current = renderer;

    const input = createInputHandler(handleMove);
    inputRef.current = input;
    input.attach(canvas);

    // Focus the canvas so keyboard events are captured
    canvas.focus();

    return () => {
      input.detach();
      rendererRef.current = null;
      inputRef.current = null;
    };
  }, [handleMove]);

  // Render game state whenever it changes
  useEffect(() => {
    const renderer = rendererRef.current;
    if (renderer === null || gameState === null) return;

    // Detect room transitions and show banner
    if (gameState.room.id !== prevRoomIdRef.current) {
      renderer.showRoomBanner(gameState.room.id);
      prevRoomIdRef.current = gameState.room.id;
    }

    renderer.resize(gameState.room.width, gameState.room.height);
    renderer.render(gameState, playerId);

    // Render the minimap
    const minimapCanvas = minimapRef.current;
    if (minimapCanvas !== null) {
      renderMinimap(minimapCanvas, gameState, playerId);
    }
  }, [gameState, playerId]);

  // Toggle atlas overlay on M / Escape keys
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        setShowAtlas((prev) => !prev);
      }
      if (e.key === "Escape" && showAtlas) {
        e.preventDefault();
        setShowAtlas(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [showAtlas]);

  // Render atlas canvas when overlay is visible or game state changes
  useEffect(() => {
    if (!showAtlas) return;
    const atlas = atlasRef.current;
    if (atlas === null) return;
    const ctx = atlas.getContext("2d");
    if (ctx === null) return;
    const currentRoomId = gameState?.room.id ?? "";
    renderAtlas(ctx, atlas.width, atlas.height, currentRoomId);
  }, [showAtlas, gameState]);

  const playerCount = gameState !== null
    ? Object.keys(gameState.players).length
    : sessionInfo.playerCount;

  return (
    <div style={styles.container}>
      {/* HUD overlay */}
      <div style={styles.hud}>
        <div style={styles.hudLeft}>
          <span style={styles.hudLabel}>Room:</span>
          <span style={styles.hudValue}>
            {gameState !== null
              ? gameState.room.id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
              : sessionInfo.roomId.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
          </span>
        </div>
        <div style={styles.hudCenter}>
          <span
            style={{
              ...styles.connectionDot,
              backgroundColor:
                connectionState.status === "connected"
                  ? "#00ff88"
                  : "#ff4444",
            }}
          />
          <span style={styles.hudLabel}>
            {gameState !== null ? `Tick ${gameState.tick}` : "Waiting..."}
          </span>
        </div>
        <div style={styles.hudRight}>
          <span style={styles.hudLabel}>Players:</span>
          <span style={styles.hudValue}>
            {playerCount}/{sessionInfo.maxPlayers}
          </span>
        </div>
      </div>

      {/* Game canvas */}
      <div style={styles.canvasContainer}>
        <canvas
          ref={canvasRef}
          style={styles.canvas}
          tabIndex={0}
          aria-label="Game viewport"
        />
        <canvas
          ref={minimapRef}
          style={styles.minimap}
          width={MINIMAP_SIZE}
          height={MINIMAP_SIZE}
          aria-label="Minimap"
        />
        {gameState === null && (
          <div style={styles.overlay}>
            <p style={styles.overlayText}>Waiting for game state...</p>
          </div>
        )}
      </div>

      {/* Player list */}
      {gameState !== null && (
        <div style={styles.playerList}>
          <span style={styles.playerListTitle}>Players</span>
          {Object.values(gameState.players).map((player) => (
            <div
              key={player.id}
              style={{
                ...styles.playerEntry,
                color: player.id === playerId ? "#00ff88" : "#ffd700",
              }}
            >
              <span>{player.symbol} {player.username}</span>
              <span style={styles.healthBar}>
                ♥ {player.health}/{player.maxHealth}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Atlas overlay */}
      {showAtlas && (
        <div style={styles.atlasOverlay}>
          <canvas
            ref={atlasRef}
            style={styles.atlasCanvas}
            width={800}
            height={600}
            aria-label="Overworld Atlas"
          />
        </div>
      )}

      {/* Controls hint */}
      <div style={styles.controlsHint}>
        <span>Move: WASD / Arrow Keys | Atlas: M</span>
      </div>
    </div>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = {
  container: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    minHeight: "100vh",
    backgroundColor: "#0d0d1a",
    fontFamily: "system-ui, -apple-system, sans-serif",
    color: "#e0e0ff",
    padding: "8px",
    gap: "8px",
  },
  hud: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    maxWidth: "800px",
    padding: "8px 16px",
    backgroundColor: "#1a1a2e",
    borderRadius: "4px",
    border: "1px solid #2a2a4e",
    fontSize: "13px",
  },
  hudLeft: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
  },
  hudCenter: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
  },
  hudRight: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
  },
  hudLabel: {
    color: "#8888aa",
  },
  hudValue: {
    color: "#e0e0ff",
    fontFamily: "monospace",
  },
  connectionDot: {
    width: "6px",
    height: "6px",
    borderRadius: "50%",
    display: "inline-block",
  },
  canvasContainer: {
    position: "relative" as const,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
  },
  canvas: {
    border: "1px solid #2a2a4e",
    borderRadius: "2px",
    outline: "none",
    imageRendering: "pixelated" as const,
  },
  overlay: {
    position: "absolute" as const,
    inset: 0,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(13, 13, 26, 0.8)",
  },
  overlayText: {
    color: "#8888aa",
    fontSize: "16px",
  },
  playerList: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "4px",
    padding: "8px 16px",
    backgroundColor: "#1a1a2e",
    borderRadius: "4px",
    border: "1px solid #2a2a4e",
    width: "100%",
    maxWidth: "800px",
    fontSize: "13px",
  },
  playerListTitle: {
    color: "#8888aa",
    fontSize: "11px",
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
    paddingBottom: "4px",
    borderBottom: "1px solid #2a2a4e",
  },
  playerEntry: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontFamily: "monospace",
    fontSize: "13px",
  },
  healthBar: {
    color: "#ff6666",
  },
  minimap: {
    position: "absolute" as const,
    top: "8px",
    right: "8px",
    border: "1px solid #4a4a5e",
    borderRadius: "4px",
    pointerEvents: "none" as const,
    zIndex: 10,
  },
  controlsHint: {
    fontSize: "12px",
    color: "#555577",
    padding: "4px 0",
  },
  atlasOverlay: {
    position: "fixed" as const,
    inset: 0,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    zIndex: 100,
  },
  atlasCanvas: {
    border: "1px solid #4a4a6e",
    borderRadius: "8px",
  },
} as const;
