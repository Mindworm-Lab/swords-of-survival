/**
 * Game view — renders the game canvas and HUD overlay.
 *
 * Manages the canvas lifecycle, wires up the renderer and input handler,
 * and displays session info. The canvas receives keyboard focus so the
 * input handler can capture movement keys.
 */

import { useEffect, useRef, useCallback } from "react";
import type { GameState, SessionInfo, Direction } from "@swords-of-survival/protocol";
import type { Connection, ConnectionState } from "../network/connection.ts";
import { createRenderer } from "./renderer.ts";
import { createInputHandler } from "./input.ts";
import type { GameRenderer } from "./renderer.ts";
import type { InputHandler } from "./input.ts";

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
  const rendererRef = useRef<GameRenderer | null>(null);
  const inputRef = useRef<InputHandler | null>(null);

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

    renderer.resize(gameState.room.width, gameState.room.height);
    renderer.render(gameState, playerId);
  }, [gameState, playerId]);

  const playerCount = gameState !== null
    ? Object.keys(gameState.players).length
    : sessionInfo.playerCount;

  return (
    <div style={styles.container}>
      {/* HUD overlay */}
      <div style={styles.hud}>
        <div style={styles.hudLeft}>
          <span style={styles.hudLabel}>Session:</span>
          <span style={styles.hudValue}>{sessionInfo.sessionId}</span>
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

      {/* Controls hint */}
      <div style={styles.controlsHint}>
        <span>Move: WASD / Arrow Keys</span>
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
  controlsHint: {
    fontSize: "12px",
    color: "#555577",
    padding: "4px 0",
  },
} as const;
