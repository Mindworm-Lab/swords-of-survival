/**
 * Root application component — routes between lobby and game screens.
 *
 * Owns the WebSocket connection. On connect, wires the centralized
 * messageHandler as the message dispatcher and syncs connection status
 * to the Zustand store. All game state flows through:
 *
 *   WebSocket → Zod validation (connection.ts) → messageHandler → Zustand store
 *
 * React components read state via useGameStore selectors.
 */

import { useEffect, useMemo } from "react";

import { createConnection } from "./network/connection.ts";
import { handleServerMessage } from "./network/messageHandler.ts";
import { gameStore, useGameStore } from "./stores/gameStore.ts";
import { LobbyScreen } from "./lobby/LobbyScreen.tsx";
import { GameView } from "./game/GameView.tsx";

// ─── Component ───────────────────────────────────────────────────────────────

export default function App() {
  // Connection is created once (via useMemo) so it's available in render
  // without reading a ref. It never changes identity.
  const connection = useMemo(() => createConnection(), []);

  // Wire connection events → Zustand store. Connect on mount, disconnect on unmount.
  useEffect(() => {
    // All validated server messages dispatch to the centralized handler,
    // which updates the Zustand store via its action methods.
    const unsubMessage = connection.onMessage(handleServerMessage);

    // Sync connection status changes to the store so all consumers
    // (LobbyScreen, GameView HUD) can read from one source of truth.
    const unsubStatus = connection.onStatusChange((state) => {
      gameStore.getState().setConnectionState(
        state.status,
        state.error ?? undefined,
      );
      // On disconnect, reset all game state to prevent stale data leaks.
      if (state.status === "disconnected") {
        gameStore.getState().reset();
      }
    });

    connection.connect();

    return () => {
      unsubMessage();
      unsubStatus();
      connection.disconnect();
    };
  }, [connection]);

  // Screen routing: if sessionInfo exists, we're in a game session.
  const sessionInfo = useGameStore((s) => s.sessionInfo);
  const connectionState = useGameStore((s) => s.connectionState);
  const gameState = useGameStore((s) => s.gameState);
  const currentPlayerId = useGameStore((s) => s.currentPlayerId);

  if (sessionInfo !== null) {
    return (
      <GameView
        connection={connection}
        connectionState={connectionState}
        gameState={gameState}
        sessionInfo={sessionInfo}
        playerId={currentPlayerId}
      />
    );
  }

  return <LobbyScreen connection={connection} />;
}
