/**
 * @module network/messageHandler
 *
 * Central message dispatcher for server→client messages.
 *
 * Takes a validated ServerMessage (already parsed through Zod) and dispatches
 * the appropriate Zustand store action. This replaces the ad-hoc handleMessage
 * in App.tsx with a clean, testable, centralized dispatcher.
 *
 * Design:
 * - Exhaustive switch on message.type with assertNever default
 * - Pure side-effect dispatch — no return value, no async
 * - All store mutations go through the vanilla gameStore (not the React hook)
 * - Adding a new ServerMessage variant requires handling it here (compile error otherwise)
 */

import type { ServerMessage } from "@swords-of-survival/protocol";
import { assertNever } from "@swords-of-survival/protocol";
import { gameStore } from "../stores/gameStore.ts";

/**
 * Dispatch a validated server message to the appropriate Zustand store action.
 *
 * This is the single entry point for all server→client message handling.
 * The connection module calls this after Zod validation succeeds.
 *
 * @param message - A fully validated ServerMessage (from parseServerMessage)
 */
export function handleServerMessage(message: ServerMessage): void {
  switch (message.type) {
    case "state_update":
      gameStore.getState().setGameState(message.payload);
      break;

    case "session_created":
      gameStore.getState().setSessionInfo(message.payload);
      gameStore.getState().setCurrentPlayerId(message.payload.playerId);
      break;

    case "session_joined":
      gameStore.getState().setSessionInfo(message.payload);
      gameStore.getState().setCurrentPlayerId(message.payload.playerId);
      break;

    case "move_result":
      gameStore.getState().setMoveResult({
        accepted: message.payload.accepted,
        position: message.payload.position,
        direction: message.payload.direction,
        reason: message.payload.reason,
      });
      break;

    case "space_entered":
      gameStore.getState().setSpaceContext(
        message.payload.spaceType,
        message.payload.spaceId,
      );
      break;

    case "space_left":
      gameStore.getState().clearSpaceContext();
      break;

    case "player_joined":
      // Log for now — will show toast notifications in future iterations
      console.log(
        `[Game] Player joined: ${message.payload.username} (${message.payload.playerId})`,
      );
      break;

    case "player_left":
      // Log for now — will show toast notifications in future iterations
      console.log(
        `[Game] Player left: ${message.payload.username} (${message.payload.playerId})`,
      );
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
