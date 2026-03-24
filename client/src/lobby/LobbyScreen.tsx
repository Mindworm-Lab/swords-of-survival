/**
 * Lobby screen — username entry, session creation and joining.
 *
 * This is the entry point before gameplay. The user enters a username
 * and either creates a new session or joins an existing one by ID.
 */

import { useState } from "react";
import type { Connection } from "../network/connection.ts";
import { useGameStore } from "../stores/gameStore.ts";

// ─── Props ───────────────────────────────────────────────────────────────────

interface LobbyScreenProps {
  readonly connection: Connection;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function LobbyScreen({ connection }: LobbyScreenProps) {
  const connectionState = useGameStore((s) => s.connectionState);
  const [username, setUsername] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isConnected = connectionState.status === "connected";
  const canAct = isConnected && username.trim().length > 0;

  function handleCreateSession() {
    const trimmed = username.trim();
    if (trimmed.length === 0) {
      setError("Please enter a username");
      return;
    }
    setError(null);
    connection.send({
      type: "create_session",
      payload: { username: trimmed, roomId: "towne_square" },
    });
  }

  function handleJoinSession() {
    const trimmedUser = username.trim();
    const trimmedSession = sessionId.trim();
    if (trimmedUser.length === 0) {
      setError("Please enter a username");
      return;
    }
    if (trimmedSession.length === 0) {
      setError("Please enter a session ID to join");
      return;
    }
    setError(null);
    connection.send({
      type: "join",
      payload: { username: trimmedUser, sessionId: trimmedSession },
    });
  }

  return (
    <div style={styles.container}>
      <div style={styles.panel}>
        <h1 style={styles.title}>⚔ Swords of Survival</h1>
        <p style={styles.subtitle}>A cooperative roguelike adventure</p>

        {/* Connection status */}
        <div style={styles.statusRow}>
          <span
            style={{
              ...styles.statusDot,
              backgroundColor: isConnected ? "#00ff88" : connectionState.status === "connecting" ? "#ffd700" : "#ff4444",
            }}
          />
          <span style={styles.statusText}>
            {connectionState.status === "connected"
              ? "Connected"
              : connectionState.status === "connecting"
                ? "Connecting..."
                : "Disconnected"}
          </span>
        </div>

        {connectionState.error !== null && (
          <p style={styles.error}>{connectionState.error}</p>
        )}
        {error !== null && <p style={styles.error}>{error}</p>}

        {/* Username input */}
        <div style={styles.fieldGroup}>
          <label style={styles.label} htmlFor="username-input">
            Username
          </label>
          <input
            id="username-input"
            style={styles.input}
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter your name..."
            maxLength={20}
            autoComplete="off"
          />
        </div>

        {/* Create session */}
        <button
          style={{
            ...styles.button,
            ...styles.buttonPrimary,
            ...(canAct ? {} : styles.buttonDisabled),
          }}
          onClick={handleCreateSession}
          disabled={!canAct}
        >
          Enter World
        </button>

        {/* Join session */}
        <div style={styles.divider}>
          <span style={styles.dividerText}>or join existing</span>
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label} htmlFor="session-input">
            Session ID
          </label>
          <input
            id="session-input"
            style={styles.input}
            type="text"
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            placeholder="Enter session ID..."
            autoComplete="off"
          />
        </div>

        <button
          style={{
            ...styles.button,
            ...styles.buttonSecondary,
            ...(canAct && sessionId.trim().length > 0
              ? {}
              : styles.buttonDisabled),
          }}
          onClick={handleJoinSession}
          disabled={!canAct || sessionId.trim().length === 0}
        >
          Join Session
        </button>
      </div>
    </div>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = {
  container: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    minHeight: "100vh",
    backgroundColor: "#0d0d1a",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  panel: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "12px",
    padding: "32px",
    backgroundColor: "#1a1a2e",
    borderRadius: "8px",
    border: "1px solid #2a2a4e",
    minWidth: "320px",
    maxWidth: "400px",
  },
  title: {
    margin: 0,
    fontSize: "24px",
    color: "#e0e0ff",
    textAlign: "center" as const,
    letterSpacing: "1px",
  },
  subtitle: {
    margin: 0,
    fontSize: "14px",
    color: "#8888aa",
    textAlign: "center" as const,
  },
  statusRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
    padding: "8px 0",
  },
  statusDot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    display: "inline-block",
  },
  statusText: {
    fontSize: "13px",
    color: "#aaaacc",
  },
  error: {
    margin: 0,
    padding: "8px 12px",
    backgroundColor: "rgba(255, 68, 68, 0.15)",
    border: "1px solid rgba(255, 68, 68, 0.3)",
    borderRadius: "4px",
    color: "#ff6666",
    fontSize: "13px",
  },
  fieldGroup: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "4px",
  },
  label: {
    fontSize: "12px",
    color: "#8888aa",
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
  },
  input: {
    padding: "10px 12px",
    backgroundColor: "#12121f",
    border: "1px solid #2a2a4e",
    borderRadius: "4px",
    color: "#e0e0ff",
    fontSize: "14px",
    fontFamily: "monospace",
    outline: "none",
  },
  button: {
    padding: "12px 16px",
    border: "none",
    borderRadius: "4px",
    fontSize: "14px",
    fontWeight: "600" as const,
    cursor: "pointer",
    transition: "opacity 0.15s",
  },
  buttonPrimary: {
    backgroundColor: "#00aa66",
    color: "#ffffff",
  },
  buttonSecondary: {
    backgroundColor: "#335588",
    color: "#e0e0ff",
  },
  buttonDisabled: {
    opacity: 0.4,
    cursor: "not-allowed" as const,
  },
  divider: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "4px 0",
  },
  dividerText: {
    fontSize: "12px",
    color: "#6666888",
    textTransform: "uppercase" as const,
    letterSpacing: "1px",
  },
} as const;
