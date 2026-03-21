/**
 * WebSocket connection manager for Swords of Survival.
 *
 * Handles: auto-reconnect with exponential backoff, typed message
 * send/receive, and connection state events. The connection is the
 * sole transport boundary — all server communication flows through it.
 */

import type { ClientMessage, ServerMessage } from "@swords-of-survival/protocol";
import { parseServerMessage } from "../validation/schemas.ts";

// ─── Connection State ────────────────────────────────────────────────────────

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

export interface ConnectionState {
  readonly status: ConnectionStatus;
  readonly error: string | null;
}

// ─── Event Callbacks ─────────────────────────────────────────────────────────

export type MessageHandler = (message: ServerMessage) => void;
export type StatusHandler = (state: ConnectionState) => void;

// ─── Configuration ───────────────────────────────────────────────────────────

interface ConnectionConfig {
  /** Base delay in ms for reconnect backoff (default: 1000). */
  readonly baseDelay: number;
  /** Maximum delay in ms for reconnect backoff (default: 30000). */
  readonly maxDelay: number;
  /** Backoff multiplier (default: 2). */
  readonly backoffFactor: number;
  /** Maximum reconnect attempts before giving up (default: Infinity). */
  readonly maxAttempts: number;
}

const DEFAULT_CONFIG: ConnectionConfig = {
  baseDelay: 1000,
  maxDelay: 30000,
  backoffFactor: 2,
  maxAttempts: Infinity,
};

// ─── Connection Manager ──────────────────────────────────────────────────────

/**
 * Creates and manages a WebSocket connection to the game server.
 *
 * Usage:
 *   const conn = createConnection();
 *   conn.onMessage(msg => handleServerMessage(msg));
 *   conn.onStatusChange(state => updateUI(state));
 *   conn.connect();
 *   conn.send({ type: "ping", payload: {} });
 */
export interface Connection {
  /** Open the WebSocket connection. Safe to call multiple times. */
  connect(): void;
  /** Close the connection and stop reconnection attempts. */
  disconnect(): void;
  /** Send a typed client message. No-op if not connected. */
  send(message: ClientMessage): void;
  /** Register a handler for incoming server messages. Returns unsubscribe fn. */
  onMessage(handler: MessageHandler): () => void;
  /** Register a handler for connection state changes. Returns unsubscribe fn. */
  onStatusChange(handler: StatusHandler): () => void;
  /** Get current connection state. */
  getState(): ConnectionState;
}

/**
 * Derives the WebSocket URL from the current page location.
 * Uses wss:// for https:// pages, ws:// otherwise.
 */
function deriveWsUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function createConnection(
  configOverrides: Partial<ConnectionConfig> = {},
): Connection {
  const config: ConnectionConfig = { ...DEFAULT_CONFIG, ...configOverrides };

  let ws: WebSocket | null = null;
  let state: ConnectionState = { status: "disconnected", error: null };
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let intentionalClose = false;

  const messageHandlers = new Set<MessageHandler>();
  const statusHandlers = new Set<StatusHandler>();

  function setState(newState: ConnectionState): void {
    state = newState;
    for (const handler of statusHandlers) {
      handler(state);
    }
  }

  function scheduleReconnect(): void {
    if (intentionalClose) return;
    if (reconnectAttempt >= config.maxAttempts) {
      setState({ status: "disconnected", error: "Max reconnect attempts reached" });
      return;
    }

    const delay = Math.min(
      config.baseDelay * Math.pow(config.backoffFactor, reconnectAttempt),
      config.maxDelay,
    );
    // Add jitter: ±25% to prevent thundering herd
    const jitter = delay * (0.75 + Math.random() * 0.5);

    reconnectTimer = setTimeout(() => {
      reconnectAttempt++;
      connectInternal();
    }, jitter);
  }

  function connectInternal(): void {
    if (ws !== null) {
      ws.onopen = null;
      ws.onclose = null;
      ws.onmessage = null;
      ws.onerror = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
      ws = null;
    }

    setState({ status: "connecting", error: null });

    const url = deriveWsUrl();
    const socket = new WebSocket(url);

    socket.onopen = () => {
      reconnectAttempt = 0;
      setState({ status: "connected", error: null });
    };

    socket.onclose = (event) => {
      ws = null;
      if (!intentionalClose) {
        setState({
          status: "disconnected",
          error: event.reason || "Connection closed",
        });
        scheduleReconnect();
      } else {
        setState({ status: "disconnected", error: null });
      }
    };

    socket.onerror = () => {
      // The close event always fires after error, so reconnect is handled there.
      // We just update the error message.
      setState({ status: "disconnected", error: "WebSocket error" });
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        const raw: unknown = JSON.parse(event.data);
        const validated: ServerMessage | null = parseServerMessage(raw);
        if (validated !== null) {
          for (const handler of messageHandlers) {
            handler(validated);
          }
        }
        // parseServerMessage already logs a warning on invalid messages
      } catch (err) {
        console.error("[Connection] Failed to parse message:", err);
      }
    };

    ws = socket;
  }

  return {
    connect() {
      intentionalClose = false;
      reconnectAttempt = 0;
      connectInternal();
    },

    disconnect() {
      intentionalClose = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws !== null) {
        ws.close();
        ws = null;
      }
      setState({ status: "disconnected", error: null });
    },

    send(message: ClientMessage) {
      if (ws === null || ws.readyState !== WebSocket.OPEN) {
        console.warn("[Connection] Cannot send — not connected");
        return;
      }
      ws.send(JSON.stringify(message));
    },

    onMessage(handler: MessageHandler): () => void {
      messageHandlers.add(handler);
      return () => {
        messageHandlers.delete(handler);
      };
    },

    onStatusChange(handler: StatusHandler): () => void {
      statusHandlers.add(handler);
      return () => {
        statusHandlers.delete(handler);
      };
    },

    getState(): ConnectionState {
      return state;
    },
  };
}
