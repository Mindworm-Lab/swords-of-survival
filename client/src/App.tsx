/**
 * Root application component — simple state machine: lobby → game.
 *
 * Owns the WebSocket connection and routes server messages to update
 * application state. The connection is created once and shared via props.
 */

import { useState, useEffect, useMemo } from "react";
import type {
  GameState,
  SessionInfo,
  ServerMessage,
} from "@swords-of-survival/protocol";
import { assertNever } from "@swords-of-survival/protocol";
import {
  createConnection,
  type Connection,
  type ConnectionState,
} from "./network/connection.ts";
import { LobbyScreen } from "./lobby/LobbyScreen.tsx";
import { GameView } from "./game/GameView.tsx";

// ─── Application State ───────────────────────────────────────────────────────

type AppScreen =
  | { readonly kind: "lobby" }
  | {
      readonly kind: "game";
      readonly sessionInfo: SessionInfo;
      readonly playerId: string | null;
    };

// ─── Component ───────────────────────────────────────────────────────────────

export default function App() {
  // Connection is created once (via useMemo) so it's available in render
  // without reading a ref. It never changes identity.
  const connection: Connection = useMemo(() => createConnection(), []);

  const [connectionState, setConnectionState] = useState<ConnectionState>({
    status: "disconnected",
    error: null,
  });
  const [screen, setScreen] = useState<AppScreen>({ kind: "lobby" });
  const [gameState, setGameState] = useState<GameState | null>(null);

  // Wire up connection events and connect
  useEffect(() => {
    function handleMessage(message: ServerMessage): void {
      switch (message.type) {
        case "session_created":
          setScreen({
            kind: "game",
            sessionInfo: message.payload,
            playerId: null,
          });
          setGameState(null);
          break;

        case "session_joined":
          setScreen({
            kind: "game",
            sessionInfo: message.payload,
            playerId: null,
          });
          setGameState(null);
          break;

        case "state_update":
          setGameState(message.payload);
          break;

        case "player_joined":
          // Handled via state_update; could show a toast in future
          break;

        case "player_left":
          // Handled via state_update; could show a toast in future
          break;

        case "error":
          console.error(
            `[Server Error] ${message.payload.code}: ${message.payload.message}`,
          );
          break;

        case "pong":
          // Heartbeat response — no action needed
          break;

        default:
          assertNever(message);
      }
    }

    const unsubStatus = connection.onStatusChange(setConnectionState);
    const unsubMessage = connection.onMessage(handleMessage);

    connection.connect();

    return () => {
      unsubStatus();
      unsubMessage();
      connection.disconnect();
    };
  }, [connection]);

  // Derive playerId from gameState if we're in-game
  const playerId =
    screen.kind === "game"
      ? (screen.playerId ?? derivePlayerId(gameState))
      : null;

  switch (screen.kind) {
    case "lobby":
      return (
        <LobbyScreen
          connection={connection}
          connectionState={connectionState}
        />
      );
    case "game":
      return (
        <GameView
          connection={connection}
          connectionState={connectionState}
          gameState={gameState}
          sessionInfo={screen.sessionInfo}
          playerId={playerId}
        />
      );
    default:
      assertNever(screen);
  }
}

/**
 * Attempt to derive the current player's ID from the game state.
 * For iter-0, we take the first player in the list as a heuristic.
 * The server should eventually send an explicit "your player ID" message.
 */
function derivePlayerId(state: GameState | null): string | null {
  if (state === null) return null;
  const playerIds = Object.keys(state.players);
  // Heuristic: if there's only one player, it's us
  if (playerIds.length === 1) return playerIds[0] ?? null;
  // With multiple players, we can't reliably determine which is ours
  // without a server-assigned ID. Return null for now.
  return playerIds[0] ?? null;
}
