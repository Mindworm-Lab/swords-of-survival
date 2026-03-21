/**
 * @module GameViewPixi
 *
 * React bridge component for the PixiJS scene runtime.
 *
 * Renders a div container that the SceneRuntime mounts its PixiJS canvas into.
 * React owns the HUD overlay (session info, connection status, player list)
 * as standard DOM elements positioned over the canvas. The scene runtime
 * subscribes to the Zustand store directly — no game state flows through
 * React props.
 *
 * StrictMode safety: handles double-mount by tracking init state in a ref
 * and cleaning up properly in the effect destructor.
 */

import { useEffect, useRef, useCallback } from "react";

import type { Direction } from "@swords-of-survival/protocol";
import type { Connection } from "../network/connection.ts";
import { useGameStore } from "../stores/gameStore.ts";
import { SceneRuntime } from "../renderer/SceneRuntime.ts";
import { createInputHandler } from "./input.ts";
import type { InputHandler } from "./input.ts";
import {
  background,
  ui,
  entity as entityColors,
} from "../renderer/tokens/color.ts";
import { space } from "../renderer/tokens/spacing.ts";

// ─── Props ───────────────────────────────────────────────────────────────────

interface GameViewPixiProps {
  readonly connection: Connection;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function GameViewPixi({ connection }: GameViewPixiProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<SceneRuntime | null>(null);
  const inputRef = useRef<InputHandler | null>(null);

  // Read reactive slices from the store for the HUD overlay
  const connectionStatus = useGameStore((s) => s.connectionState.status);
  const sessionInfo = useGameStore((s) => s.sessionInfo);
  const gameState = useGameStore((s) => s.gameState);
  const currentPlayerId = useGameStore((s) => s.currentPlayerId);

  // Stable move callback — sends move command to server via connection
  const handleMove = useCallback(
    (direction: Direction) => {
      connection.send({ type: "move", payload: { direction } });
    },
    [connection],
  );

  // Initialize SceneRuntime and input handler on mount; tear down on unmount.
  // Handles React StrictMode double-mount by checking if runtime already exists.
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    // Create fresh runtime each mount cycle, passing onMove callback
    const runtime = new SceneRuntime();
    runtimeRef.current = runtime;

    // Track whether this effect instance is still active (for StrictMode cleanup race)
    let cancelled = false;

    runtime
      .init({ container, onMove: handleMove })
      .then(() => {
        if (cancelled) {
          // StrictMode unmounted us while init was in-flight — tear down immediately
          runtime.destroy();
          return;
        }

        // Attach keyboard input handler to the canvas for focus-based input capture
        // Input routes through runtime.handleMoveInput for anticipation visuals
        const canvasEl = container.querySelector("canvas");
        if (canvasEl !== null) {
          canvasEl.tabIndex = 0;
          canvasEl.style.outline = "none";
          canvasEl.setAttribute("aria-label", "Game viewport");

          const input = createInputHandler((direction: Direction) => {
            runtime.handleMoveInput(direction);
          });
          inputRef.current = input;
          input.attach(canvasEl);
          canvasEl.focus();
        }
      })
      .catch((err: unknown) => {
        console.error("[GameViewPixi] Failed to initialize SceneRuntime:", err);
      });

    return () => {
      cancelled = true;

      // Detach input handler
      if (inputRef.current !== null) {
        inputRef.current.detach();
        inputRef.current = null;
      }

      // Destroy runtime (safe if init hasn't completed)
      runtime.destroy();
      runtimeRef.current = null;
    };
  }, [handleMove]);

  // ── Derived HUD values ──
  const playerCount =
    gameState !== null
      ? Object.keys(gameState.players).length
      : (sessionInfo?.playerCount ?? 0);

  const maxPlayers = sessionInfo?.maxPlayers ?? 0;
  const sessionId = sessionInfo?.sessionId ?? "—";
  const tick = gameState?.tick ?? null;

  return (
    <div style={styles.wrapper}>
      {/* HUD overlay — top bar */}
      <div style={styles.hud}>
        <div style={styles.hudLeft}>
          <span style={styles.hudLabel}>Session:</span>
          <span style={styles.hudValue}>{sessionId}</span>
        </div>
        <div style={styles.hudCenter}>
          <span
            style={{
              ...styles.connectionDot,
              backgroundColor:
                connectionStatus === "connected"
                  ? ui.success
                  : ui.error,
            }}
          />
          <span style={styles.hudLabel}>
            {tick !== null ? `Tick ${tick}` : "Waiting..."}
          </span>
        </div>
        <div style={styles.hudRight}>
          <span style={styles.hudLabel}>Players:</span>
          <span style={styles.hudValue}>
            {playerCount}/{maxPlayers}
          </span>
        </div>
      </div>

      {/* PixiJS canvas container — scene runtime appends its canvas here */}
      <div style={styles.canvasContainer}>
        <div ref={containerRef} style={styles.pixiMount} />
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
                color:
                  player.id === currentPlayerId
                    ? entityColors.currentPlayer
                    : entityColors.otherPlayer,
              }}
            >
              <span>
                {player.symbol} {player.username}
              </span>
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
// Mirrors iter-0 GameView styles using token values where applicable.

const styles = {
  wrapper: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    minHeight: "100vh",
    backgroundColor: background.canvas,
    fontFamily: "system-ui, -apple-system, sans-serif",
    color: ui.textPrimary,
    padding: `${space.md}px`,
    gap: `${space.md}px`,
  },
  hud: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    maxWidth: "800px",
    padding: `${space.md}px ${space.xl}px`,
    backgroundColor: background.surface,
    borderRadius: "4px",
    border: `1px solid ${ui.border}`,
    fontSize: "13px",
  },
  hudLeft: {
    display: "flex",
    gap: `${space.sm}px`,
    alignItems: "center",
  },
  hudCenter: {
    display: "flex",
    gap: `${space.sm}px`,
    alignItems: "center",
  },
  hudRight: {
    display: "flex",
    gap: `${space.sm}px`,
    alignItems: "center",
  },
  hudLabel: {
    color: ui.textSecondary,
  },
  hudValue: {
    color: ui.textPrimary,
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
  pixiMount: {
    border: `1px solid ${ui.border}`,
    borderRadius: "2px",
    lineHeight: 0, // Prevent extra space below canvas
  },
  overlay: {
    position: "absolute" as const,
    inset: 0,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(13, 13, 26, 0.8)",
    pointerEvents: "none" as const,
  },
  overlayText: {
    color: ui.textSecondary,
    fontSize: "16px",
  },
  playerList: {
    display: "flex",
    flexDirection: "column" as const,
    gap: `${space.xs}px`,
    padding: `${space.md}px ${space.xl}px`,
    backgroundColor: background.surface,
    borderRadius: "4px",
    border: `1px solid ${ui.border}`,
    width: "100%",
    maxWidth: "800px",
    fontSize: "13px",
  },
  playerListTitle: {
    color: ui.textSecondary,
    fontSize: "11px",
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
    paddingBottom: `${space.xs}px`,
    borderBottom: `1px solid ${ui.border}`,
  },
  playerEntry: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontFamily: "monospace",
    fontSize: "13px",
  },
  healthBar: {
    color: ui.error,
  },
  controlsHint: {
    fontSize: "12px",
    color: ui.textDisabled,
    padding: `${space.xs}px 0`,
  },
} as const;
