/**
 * @module SceneRuntime
 *
 * Imperative PixiJS v8 scene runtime for the game board.
 *
 * Owns the PixiJS Application lifecycle, subscribes to the Zustand vanilla
 * gameStore for state updates, and renders the tile grid / players / entities
 * using PixiJS Graphics and Text objects in 3/4 axonometric projection.
 *
 * React treats this as an external system — it never participates in
 * reconciliation. The React bridge (GameViewPixi) creates and destroys
 * this runtime on mount/unmount.
 *
 * All visual values come from the token system — no magic numbers.
 *
 * Projection: tiles are rendered as slightly trapezoidal plates using
 * `gridToScreen` from the projection module. Vertical compression creates
 * a 3/4 top-down depth effect. Camera smoothly tracks the current player.
 */

import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";

import type {
  GameState,
  Player,
  Entity,
  Tile,
  TileType,
  Direction,
} from "@swords-of-survival/protocol";

import { gameStore } from "../stores/gameStore.ts";
import type { GameStoreState } from "../stores/gameStore.ts";
import {
  background,
  tileBackground,
  tileSymbol,
  entity as entityColors,
} from "./tokens/color.ts";
import { fontFamily } from "./tokens/typography.ts";
import {
  gridToScreen,
  gridToScreenCenter,
  tilePlateVertices,
  TILE_WIDTH,
  TILE_HEIGHT,
} from "./projection.ts";
import { Camera } from "./Camera.ts";
import {
  computeTileDeformation,
  applyDeformationColor,
} from "./Deformation.ts";
import { MovementFeedback } from "./MovementFeedback.ts";
import { playSound } from "../assets/audio.ts";

// ─── Types ───────────────────────────────────────────────────────────────────

/** Callback invoked when the player requests a move (sends to server). */
export type MoveRequestCallback = (direction: Direction) => void;

export interface SceneRuntimeOptions {
  /** DOM element that PixiJS will append its canvas into. */
  readonly container: HTMLElement;
  /** Callback to send a move command to the server. */
  readonly onMove?: MoveRequestCallback;
}

// ─── Constants ───────────────────────────────────────────────────────────────

/** Fixed viewport dimensions — the visible game area in pixels. */
const VIEWPORT_WIDTH = 800;
const VIEWPORT_HEIGHT = 600;

/**
 * Pre-computed tile plate polygon vertices (relative to tile origin).
 * Cached once — same shape for every tile.
 */
const PLATE_VERTICES = tilePlateVertices(TILE_WIDTH, TILE_HEIGHT);

/**
 * Depth shade offset: darken the bottom edge of tiles slightly to
 * reinforce the 3/4 perspective depth illusion. Value 0–1.
 */
const PLATE_BOTTOM_SHADE = 0.15;

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert a CSS hex color string (#rrggbb) to a numeric hex value. */
function hexToNumber(hex: string): number {
  return parseInt(hex.replace("#", ""), 16);
}



// ─── Scene Runtime ───────────────────────────────────────────────────────────

/**
 * Imperative PixiJS scene runtime.
 *
 * Lifecycle:
 * 1. `const runtime = new SceneRuntime();`
 * 2. `await runtime.init({ container });`   — creates PixiJS app, subscribes to store
 * 3. `runtime.destroy();`                   — tears down everything cleanly
 *
 * Safe to call `destroy()` without `init()`. Double `init()` is a no-op
 * (logs a warning).
 */
export class SceneRuntime {
  // ── PixiJS application ──
  private app: Application | null = null;
  private initialized = false;
  private destroyed = false;

  // ── Board container (holds all layers, moved by camera) ──
  private boardContainer: Container | null = null;

  // ── Layers (z-ordering: tiles → overlays → entities → players) ──
  private tileLayer: Container | null = null;
  private overlayLayer: Container | null = null;
  private entityLayer: Container | null = null;
  private playerLayer: Container | null = null;

  // ── Object pools ──
  // Tile plate graphics keyed by "x,y"
  private tileGfxPool: Map<string, Graphics> = new Map();
  // Tile symbol texts keyed by "x,y"
  private tileTextPool: Map<string, Text> = new Map();
  // Entity texts keyed by entity id
  private entityTextPool: Map<string, Text> = new Map();
  // Player texts keyed by player id
  private playerTextPool: Map<string, Text> = new Map();

  // ── Movement preview overlay pool (keyed by "x,y") ──
  private previewGfxPool: Map<string, Graphics> = new Map();

  // ── Store subscription ──
  private storeUnsub: (() => void) | null = null;

  // ── Cached dimensions ──
  private lastRoomWidth = 0;
  private lastRoomHeight = 0;

  // ── Camera ──
  private readonly camera = new Camera();

  // ── Movement feedback ──
  private readonly movementFeedback = new MovementFeedback();

  // ── Move request callback ──
  private onMove: MoveRequestCallback | null = null;

  // ── Last move result ref (to detect changes in subscription) ──
  private lastMoveResultRef: unknown = null;

  // ── Text styles (reused) ──
  private readonly tileTextStyles: Record<TileType, TextStyle>;
  private readonly playerTextStyle: TextStyle;
  private readonly otherPlayerTextStyle: TextStyle;
  private readonly entityTextStyle: TextStyle;

  // ── Tile font size scaled to axonometric tile height ──
  private readonly tileFontSize: number;
  private readonly glyphFontSize: number;

  constructor() {
    // Font sizes scaled to the axonometric tile dimensions
    this.tileFontSize = TILE_HEIGHT - 4;
    this.glyphFontSize = TILE_HEIGHT - 2;

    // Pre-create text styles from tokens
    const baseTileStyle = {
      fontFamily: fontFamily.glyph,
      fontSize: this.tileFontSize,
      align: "center" as const,
    };

    this.tileTextStyles = {
      wall: new TextStyle({ ...baseTileStyle, fill: tileSymbol.wall }),
      floor: new TextStyle({ ...baseTileStyle, fill: tileSymbol.floor }),
      door: new TextStyle({ ...baseTileStyle, fill: tileSymbol.door }),
      water: new TextStyle({ ...baseTileStyle, fill: tileSymbol.water }),
      lava: new TextStyle({ ...baseTileStyle, fill: tileSymbol.lava }),
    };

    const boldGlyphStyle = {
      fontFamily: fontFamily.glyph,
      fontSize: this.glyphFontSize,
      fontWeight: "bold" as const,
      align: "center" as const,
    };

    this.playerTextStyle = new TextStyle({
      ...boldGlyphStyle,
      fill: entityColors.currentPlayer,
    });

    this.otherPlayerTextStyle = new TextStyle({
      ...boldGlyphStyle,
      fill: entityColors.otherPlayer,
    });

    this.entityTextStyle = new TextStyle({
      ...boldGlyphStyle,
      fill: entityColors.hostile,
    });

    // Initialize camera viewport
    this.camera.setViewport(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
  }

  /**
   * Initialize the PixiJS application and begin rendering.
   * Appends a canvas element to the provided container.
   *
   * @throws if the container is not a valid DOM element.
   */
  async init(options: SceneRuntimeOptions): Promise<void> {
    if (this.initialized) {
      console.warn("[SceneRuntime] Already initialized — ignoring duplicate init()");
      return;
    }
    if (this.destroyed) {
      console.warn("[SceneRuntime] Already destroyed — cannot re-init");
      return;
    }

    const { container } = options;

    // Create PixiJS v8 Application
    this.app = new Application();
    await this.app.init({
      backgroundColor: hexToNumber(background.canvas),
      resolution: (typeof window !== "undefined" ? window.devicePixelRatio : 1) || 1,
      autoDensity: true,
      // Fixed viewport size — camera pans to show the relevant area
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
    });

    // Append canvas to DOM container
    container.appendChild(this.app.canvas);

    // Create the board container (moved by camera offset)
    this.boardContainer = new Container();
    this.app.stage.addChild(this.boardContainer);

    // Create layer containers for z-ordering within the board
    this.tileLayer = new Container();
    this.overlayLayer = new Container();
    this.entityLayer = new Container();
    this.playerLayer = new Container();

    this.boardContainer.addChild(this.tileLayer);
    this.boardContainer.addChild(this.overlayLayer);
    this.boardContainer.addChild(this.entityLayer);
    this.boardContainer.addChild(this.playerLayer);

    // Store the onMove callback for handleMoveInput
    this.onMove = options.onMove ?? null;

    this.initialized = true;

    // Subscribe to store and render initial state
    this.storeUnsub = gameStore.subscribe(
      (state: GameStoreState, prevState: GameStoreState) => {
        if (
          state.gameState !== prevState.gameState ||
          state.currentPlayerId !== prevState.currentPlayerId
        ) {
          this.renderState(state.gameState, state.currentPlayerId);
        }

        // React to lastMoveResult changes
        if (
          state.lastMoveResult !== null &&
          state.lastMoveResult !== this.lastMoveResultRef
        ) {
          this.lastMoveResultRef = state.lastMoveResult;
          const mr = state.lastMoveResult;
          this.movementFeedback.resolveMoveResult(
            mr.accepted,
            mr.position,
            mr.direction,
            mr.reason,
          );
          // Play audio feedback for rejected moves
          if (!mr.accepted) {
            playSound("move_blocked");
          }
          // Re-render to show the resolved feedback
          if (state.gameState !== null) {
            this.renderState(state.gameState, state.currentPlayerId);
          }
        }
      },
    );

    // Render current state immediately (if any)
    const currentState = gameStore.getState();
    if (currentState.gameState !== null) {
      this.renderState(currentState.gameState, currentState.currentPlayerId);
    }
  }

  /**
   * Tear down the runtime: unsubscribe from store, destroy PixiJS app,
   * remove canvas from DOM.
   *
   * Safe to call without prior init() — does nothing.
   * Safe to call multiple times — only first call has effect.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    // Destroy movement feedback (clears timers)
    this.movementFeedback.destroy();

    // Unsubscribe from store
    if (this.storeUnsub !== null) {
      this.storeUnsub();
      this.storeUnsub = null;
    }

    // Clear object pools
    this.tileGfxPool.clear();
    this.tileTextPool.clear();
    this.entityTextPool.clear();
    this.playerTextPool.clear();
    this.previewGfxPool.clear();

    // Destroy PixiJS application (removes canvas from DOM)
    if (this.app !== null) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }

    this.boardContainer = null;
    this.tileLayer = null;
    this.overlayLayer = null;
    this.entityLayer = null;
    this.playerLayer = null;
    this.onMove = null;
    this.initialized = false;
  }

  /** Whether the runtime has been successfully initialized. */
  get isInitialized(): boolean {
    return this.initialized;
  }

  /** Whether the runtime has been destroyed. */
  get isDestroyed(): boolean {
    return this.destroyed;
  }

  // ─── Movement Input ───────────────────────────────────────────────────────

  /**
   * Handle a move input from the keyboard input handler.
   * Starts anticipation visual immediately, then forwards the move to the
   * server via the onMove callback.
   *
   * @param direction - The direction the player wants to move.
   */
  handleMoveInput(direction: Direction): void {
    // Get current player position from store
    const state = gameStore.getState();
    if (state.gameState === null || state.currentPlayerId === null) return;

    const player = state.gameState.players[state.currentPlayerId];
    if (player === undefined) return;

    // Start anticipation visual
    this.movementFeedback.anticipateMove(direction, player.position);

    // Trigger an immediate re-render to show the anticipation offset
    this.renderState(state.gameState, state.currentPlayerId);

    // Forward the move command to the server
    if (this.onMove !== null) {
      this.onMove(direction);
    }
  }

  // ─── Rendering ─────────────────────────────────────────────────────────────

  /**
   * Full render pass: tiles, entities, players, camera.
   * Called on every gameState change from the store subscription.
   */
  private renderState(
    gameState: GameState | null,
    currentPlayerId: string | null,
  ): void {
    if (gameState === null || this.app === null || this.boardContainer === null) return;

    const { room } = gameState;

    // Track room dimension changes for pool pruning
    if (room.width !== this.lastRoomWidth || room.height !== this.lastRoomHeight) {
      this.lastRoomWidth = room.width;
      this.lastRoomHeight = room.height;
    }

    // Resolve current player position for deformation calculations
    let playerGridX = Math.floor(room.width / 2);
    let playerGridY = Math.floor(room.height / 2);
    if (currentPlayerId !== null) {
      const currentPlayer = gameState.players[currentPlayerId];
      if (currentPlayer !== undefined) {
        playerGridX = currentPlayer.position.x;
        playerGridY = currentPlayer.position.y;
      }
    }

    // Update movement feedback animation (use ~16ms frame delta for state-driven updates)
    this.movementFeedback.update(16);

    // Compute movement preview (adjacent walkable tiles)
    if (currentPlayerId !== null) {
      const currentPlayer = gameState.players[currentPlayerId];
      if (currentPlayer !== undefined) {
        this.movementFeedback.getAdjacentWalkable(
          currentPlayer.position,
          room.tiles,
        );
      }
    }

    // Render layers (back-to-front: tiles are iterated top-to-bottom naturally)
    this.renderTiles(room.tiles, room.width, room.height, playerGridX, playerGridY);
    this.renderMovementPreview(playerGridX, playerGridY, room.width, room.height);
    this.renderEntities(gameState.entities, room.width, room.height, playerGridX, playerGridY);
    this.renderPlayers(gameState.players, currentPlayerId, room.width, room.height, playerGridX, playerGridY);

    // Update camera to follow current player
    this.updateCamera(gameState.players, currentPlayerId);
  }

  /**
   * Update camera target to the current player's screen-space center,
   * then apply the camera offset to the board container.
   */
  private updateCamera(
    players: Record<string, Player>,
    currentPlayerId: string | null,
  ): void {
    if (this.boardContainer === null) return;

    if (currentPlayerId !== null) {
      const player = players[currentPlayerId];
      if (player !== undefined) {
        const screenPos = gridToScreenCenter(
          player.position.x,
          player.position.y,
        );
        this.camera.setTarget(screenPos.x, screenPos.y);
      }
    }

    // For state-driven updates we use a fixed delta to smooth.
    // Camera auto-snaps on first setTarget, so the initial frame is instant.
    // Subsequent updates use a generous delta to converge quickly.
    this.camera.update(16); // ~1 frame at 60fps

    const offset = this.camera.getOffset();
    this.boardContainer.x = offset.x;
    this.boardContainer.y = offset.y;
  }

  /**
   * Render the tile grid using axonometric projection with peripheral deformation.
   * Each tile is drawn as a trapezoidal plate (top face) with a subtle
   * depth edge, plus a symbol glyph at center.
   *
   * Tiles near the viewport edge receive deformation (displacement, desaturation,
   * brightness reduction, alpha fade) driven by tokens. The center tactical area
   * remains completely stable — the player can trust the center of the play area.
   *
   * Tiles are iterated row-by-row (top to bottom) which naturally gives
   * correct back-to-front draw order for the 3/4 view.
   */
  private renderTiles(
    tiles: ReadonlyArray<ReadonlyArray<Tile>>,
    roomWidth: number,
    roomHeight: number,
    playerGridX: number,
    playerGridY: number,
  ): void {
    if (this.tileLayer === null) return;

    const usedKeys = new Set<string>();

    for (let y = 0; y < roomHeight; y++) {
      const row = tiles[y];
      if (row === undefined) continue;
      for (let x = 0; x < roomWidth; x++) {
        const tile = row[x];
        if (tile === undefined) continue;

        const key = `${x},${y}`;
        usedKeys.add(key);

        // ── Compute peripheral deformation for this tile ──
        const deformation = computeTileDeformation(
          x, y,
          playerGridX, playerGridY,
          roomWidth, roomHeight,
          VIEWPORT_WIDTH, VIEWPORT_HEIGHT,
        );

        // Project grid position to screen coordinates (top-left of tile)
        const screen = gridToScreen(x, y);
        const px = screen.x + deformation.dx;
        const py = screen.y + deformation.dy;

        // ── Tile plate (trapezoidal polygon with depth edge) ──
        let gfx = this.tileGfxPool.get(key);
        if (gfx === undefined) {
          gfx = new Graphics();
          this.tileLayer.addChild(gfx);
          this.tileGfxPool.set(key, gfx);
        }
        gfx.clear();

        // Apply deformation: color with desaturation + brightness
        const tileColor = applyDeformationColor(
          tileBackground[tile.tileType],
          deformation.saturation,
          deformation.brightness,
        );
        const darkColor = applyDeformationColor(
          tileBackground[tile.tileType],
          deformation.saturation,
          deformation.brightness * (1 - PLATE_BOTTOM_SHADE),
        );

        // Apply alpha from deformation
        gfx.alpha = deformation.alpha;

        // Draw depth edge (darker bottom strip — 3px tall below the plate)
        const edgeHeight = 3;

        // Bottom edge strip: full-width rectangle below the tile plate
        gfx.rect(px, py + TILE_HEIGHT, TILE_WIDTH, edgeHeight)
          .fill(darkColor);

        // Draw the tile top face as a trapezoidal plate
        // Translate plate vertices to tile's screen position
        gfx.poly([
          px + PLATE_VERTICES[0], py + PLATE_VERTICES[1],
          px + PLATE_VERTICES[2], py + PLATE_VERTICES[3],
          px + PLATE_VERTICES[4], py + PLATE_VERTICES[5],
          px + PLATE_VERTICES[6], py + PLATE_VERTICES[7],
        ]).fill(tileColor);

        // ── Symbol text ──
        const center = gridToScreenCenter(x, y);
        let text = this.tileTextPool.get(key);
        if (text === undefined) {
          text = new Text({ text: tile.symbol, style: this.tileTextStyles[tile.tileType] });
          text.anchor.set(0.5, 0.5);
          this.tileLayer.addChild(text);
          this.tileTextPool.set(key, text);
        } else {
          // Update if tile changed
          text.text = tile.symbol;
          text.style = this.tileTextStyles[tile.tileType];
        }
        // Apply deformation displacement to text position
        text.x = center.x + deformation.dx;
        text.y = center.y + deformation.dy;
        // Apply alpha to text (matches the tile plate)
        text.alpha = deformation.alpha;
      }
    }

    // Remove pooled objects for tiles that no longer exist (room changed)
    this.prunePool(this.tileGfxPool, usedKeys, this.tileLayer);
    this.prunePool(this.tileTextPool, usedKeys, this.tileLayer);
  }

  /**
   * Render entities as colored glyphs at projected positions.
   * Entities inherit peripheral deformation from their grid position.
   */
  private renderEntities(
    entities: Record<string, Entity>,
    roomWidth: number,
    roomHeight: number,
    playerGridX: number,
    playerGridY: number,
  ): void {
    if (this.entityLayer === null) return;

    const usedIds = new Set<string>();

    for (const ent of Object.values(entities)) {
      usedIds.add(ent.id);

      const deformation = computeTileDeformation(
        ent.position.x, ent.position.y,
        playerGridX, playerGridY,
        roomWidth, roomHeight,
        VIEWPORT_WIDTH, VIEWPORT_HEIGHT,
      );

      const center = gridToScreenCenter(ent.position.x, ent.position.y);

      let text = this.entityTextPool.get(ent.id);
      if (text === undefined) {
        text = new Text({ text: ent.symbol, style: this.entityTextStyle });
        text.anchor.set(0.5, 0.5);
        this.entityLayer.addChild(text);
        this.entityTextPool.set(ent.id, text);
      } else {
        text.text = ent.symbol;
      }
      text.x = center.x + deformation.dx;
      text.y = center.y + deformation.dy;
      text.alpha = deformation.alpha;
    }

    this.prunePool(this.entityTextPool, usedIds, this.entityLayer);
  }

  /**
   * Render players as colored glyphs at projected positions.
   * Current player is rendered last (on top) and uses a different color.
   * Players inherit peripheral deformation from their grid position.
   */
  private renderPlayers(
    players: Record<string, Player>,
    currentPlayerId: string | null,
    roomWidth: number,
    roomHeight: number,
    playerGridX: number,
    playerGridY: number,
  ): void {
    if (this.playerLayer === null) return;

    const usedIds = new Set<string>();

    // Render other players first, then current player on top
    const playerList = Object.values(players);
    const sortedPlayers = playerList.sort((a, b) => {
      if (a.id === currentPlayerId) return 1;
      if (b.id === currentPlayerId) return -1;
      return 0;
    });

    for (const player of sortedPlayers) {
      usedIds.add(player.id);

      const isCurrent = player.id === currentPlayerId;

      const deformation = computeTileDeformation(
        player.position.x, player.position.y,
        playerGridX, playerGridY,
        roomWidth, roomHeight,
        VIEWPORT_WIDTH, VIEWPORT_HEIGHT,
      );

      const center = gridToScreenCenter(player.position.x, player.position.y);

      let text = this.playerTextPool.get(player.id);
      if (text === undefined) {
        text = new Text({
          text: player.symbol,
          style: isCurrent ? this.playerTextStyle : this.otherPlayerTextStyle,
        });
        text.anchor.set(0.5, 0.5);
        this.playerLayer.addChild(text);
        this.playerTextPool.set(player.id, text);
      } else {
        text.text = player.symbol;
        text.style = isCurrent ? this.playerTextStyle : this.otherPlayerTextStyle;
      }
      // Apply movement feedback offset to current player
      if (isCurrent) {
        const moveOffset = this.movementFeedback.getPlayerVisualOffset();
        text.x = center.x + deformation.dx + moveOffset.dx;
        text.y = center.y + deformation.dy + moveOffset.dy;

        // Apply glyph tint (confirmation/rejection flash)
        const tint = this.movementFeedback.getGlyphTint();
        if (tint.alpha > 0) {
          text.tint = hexToNumber(tint.color);
          text.alpha = deformation.alpha * (1 - tint.alpha) + tint.alpha;
        } else {
          text.tint = 0xffffff; // Reset tint
          text.alpha = deformation.alpha;
        }
      } else {
        text.x = center.x + deformation.dx;
        text.y = center.y + deformation.dy;
        text.alpha = deformation.alpha;
      }

      // Ensure current player is visually on top by moving to end of children
      if (isCurrent) {
        this.playerLayer.setChildIndex(text, this.playerLayer.children.length - 1);
      }
    }

    this.prunePool(this.playerTextPool, usedIds, this.playerLayer);
  }

  // ─── Movement Preview Rendering ────────────────────────────────────────────

  /**
   * Render subtle highlight overlays on adjacent walkable tiles.
   * Shows the player where they can move.
   */
  private renderMovementPreview(
    _playerGridX: number,
    _playerGridY: number,
    _roomWidth: number,
    _roomHeight: number,
  ): void {
    if (this.overlayLayer === null) return;

    const walkable = this.movementFeedback.getCachedAdjacentWalkable();
    const highlightColor = hexToNumber(this.movementFeedback.getPreviewHighlightColor());
    const highlightAlpha = this.movementFeedback.getPreviewHighlightAlpha();

    const usedKeys = new Set<string>();

    for (const pos of walkable) {
      const key = `${pos.x},${pos.y}`;
      usedKeys.add(key);

      const screen = gridToScreen(pos.x, pos.y);

      let gfx = this.previewGfxPool.get(key);
      if (gfx === undefined) {
        gfx = new Graphics();
        this.overlayLayer.addChild(gfx);
        this.previewGfxPool.set(key, gfx);
      }
      gfx.clear();

      // Draw a filled highlight rectangle over the walkable tile
      gfx.rect(screen.x, screen.y, TILE_WIDTH, TILE_HEIGHT)
        .fill({ color: highlightColor, alpha: highlightAlpha });

      // Draw a subtle border
      gfx.rect(screen.x, screen.y, TILE_WIDTH, TILE_HEIGHT)
        .stroke({ color: highlightColor, width: 1, alpha: highlightAlpha * 2 });
    }

    // Remove preview graphics for tiles that are no longer adjacent/walkable
    this.prunePool(this.previewGfxPool, usedKeys, this.overlayLayer);
  }

  // ─── Pool Management ───────────────────────────────────────────────────────

  /**
   * Remove pooled PixiJS display objects whose keys are no longer in use.
   */
  private prunePool<T extends { destroy(): void }>(
    pool: Map<string, T>,
    usedKeys: Set<string>,
    parentContainer: Container,
  ): void {
    for (const [key, obj] of pool) {
      if (!usedKeys.has(key)) {
        parentContainer.removeChild(obj as never);
        obj.destroy();
        pool.delete(key);
      }
    }
  }
}
