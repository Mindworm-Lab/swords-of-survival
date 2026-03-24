/**
 * Static world map data for the overworld atlas overlay.
 *
 * Defines hub region positions, connections, and spoke entrances.
 * This is a client-side constant — the hub topology is static content
 * that doesn't change at runtime, so no server round-trip is needed.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface WorldMapNode {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Position on the atlas canvas (normalized 0–1 range, mapped to actual canvas size). */
  readonly x: number;
  readonly y: number;
  /** Spoke dungeons accessible from this hub region. */
  readonly spokes: ReadonlyArray<{ readonly name: string; readonly id: string }>;
}

export interface WorldMapConnection {
  readonly from: string;
  readonly to: string;
}

export interface WorldMapData {
  readonly nodes: ReadonlyArray<WorldMapNode>;
  readonly connections: ReadonlyArray<WorldMapConnection>;
}

// ─── Static World Map Data ───────────────────────────────────────────────────

/** Static world map topology matching the hub room content files. */
export const WORLD_MAP: WorldMapData = {
  nodes: [
    {
      id: "towne_square",
      name: "Towne Square",
      description: "The bustling heart of the settlement",
      x: 0.5,
      y: 0.45,
      spokes: [{ name: "Goblin Warren", id: "goblin_warren" }],
    },
    {
      id: "harbor_district",
      name: "Harbor District",
      description: "Salty docks and merchant warehouses",
      x: 0.82,
      y: 0.40,
      spokes: [{ name: "Smuggler's Caves", id: "smuggler_caves" }],
    },
    {
      id: "northern_forest",
      name: "Northern Forest",
      description: "Ancient trees and hidden paths",
      x: 0.45,
      y: 0.12,
      spokes: [{ name: "The Dark Hollow", id: "dark_hollow" }],
    },
    {
      id: "eastern_quarry",
      name: "Eastern Quarry",
      description: "Deep stone pits and mining camps",
      x: 0.80,
      y: 0.15,
      spokes: [{ name: "The Deep Mine", id: "deep_mine" }],
    },
    {
      id: "southern_farmlands",
      name: "Southern Farmlands",
      description: "Golden fields and quiet homesteads",
      x: 0.50,
      y: 0.78,
      spokes: [{ name: "Rat Cellar", id: "rat_cellar" }],
    },
    {
      id: "western_swamplands",
      name: "Western Swamplands",
      description: "Murky bogs and treacherous footing",
      x: 0.18,
      y: 0.50,
      spokes: [{ name: "Sunken Crypt", id: "sunken_crypt" }],
    },
    {
      id: "mountain_pass",
      name: "Mountain Pass",
      description: "Windswept heights and frozen trails",
      x: 0.20,
      y: 0.12,
      spokes: [{ name: "Frozen Caverns", id: "frozen_caverns" }],
    },
  ],
  connections: [
    // Primary connections from towne_square
    { from: "towne_square", to: "harbor_district" },
    { from: "towne_square", to: "northern_forest" },
    { from: "towne_square", to: "southern_farmlands" },
    { from: "towne_square", to: "western_swamplands" },
    // Secondary cross-connections
    { from: "harbor_district", to: "eastern_quarry" },
    { from: "northern_forest", to: "eastern_quarry" },
    { from: "northern_forest", to: "mountain_pass" },
    { from: "southern_farmlands", to: "western_swamplands" },
  ],
};

// ─── Rendering Helpers ───────────────────────────────────────────────────────

/** Lookup a node by ID for fast coordinate resolution. */
function findNode(id: string): WorldMapNode | undefined {
  return WORLD_MAP.nodes.find((n) => n.id === id);
}

/** Draw a rounded rectangle path (does not fill or stroke). */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// ─── Atlas Constants ─────────────────────────────────────────────────────────

const NODE_WIDTH = 140;
const NODE_HEIGHT = 60;
const NODE_RADIUS = 6;
const PADDING_TOP = 60;
const PADDING_BOTTOM = 50;
const PADDING_X = 80;

// ─── Public Render Function ──────────────────────────────────────────────────

/**
 * Render the overworld atlas on a canvas.
 *
 * Shows hub regions as labeled boxes with connection lines between them.
 * The current region (matching `currentRoomId`) is highlighted.
 * Spoke entrances are listed below each region box.
 */
export function renderAtlas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentRoomId: string,
): void {
  // ── Background ──
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "rgba(13, 13, 26, 0.95)";
  ctx.fillRect(0, 0, width, height);

  // ── Title ──
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = "bold 20px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#e0e0ff";
  ctx.fillText("OVERWORLD ATLAS", width / 2, 14);

  ctx.font = "11px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#555577";
  ctx.fillText("Press M or Escape to close", width / 2, 38);

  // Usable drawing area (with padding for title / legend)
  const drawX = PADDING_X;
  const drawY = PADDING_TOP;
  const drawW = width - PADDING_X * 2;
  const drawH = height - PADDING_TOP - PADDING_BOTTOM;

  /** Convert normalized node coords → canvas pixel coords (center of box). */
  function toPixel(nx: number, ny: number): { px: number; py: number } {
    return {
      px: drawX + nx * drawW,
      py: drawY + ny * drawH,
    };
  }

  // ── Connection Lines ──
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#3a3a5e";
  for (const conn of WORLD_MAP.connections) {
    const a = findNode(conn.from);
    const b = findNode(conn.to);
    if (a === undefined || b === undefined) continue;
    const pa = toPixel(a.x, a.y);
    const pb = toPixel(b.x, b.y);
    ctx.beginPath();
    ctx.moveTo(pa.px, pa.py);
    ctx.lineTo(pb.px, pb.py);
    ctx.stroke();
  }

  // ── Region Boxes ──
  for (const node of WORLD_MAP.nodes) {
    const { px, py } = toPixel(node.x, node.y);
    const bx = px - NODE_WIDTH / 2;
    const by = py - NODE_HEIGHT / 2;
    const isCurrent = node.id === currentRoomId;

    // Box fill
    roundRect(ctx, bx, by, NODE_WIDTH, NODE_HEIGHT, NODE_RADIUS);
    ctx.fillStyle = isCurrent ? "#1a2a2e" : "#1a1a2e";
    ctx.fill();

    // Box border
    roundRect(ctx, bx, by, NODE_WIDTH, NODE_HEIGHT, NODE_RADIUS);
    ctx.strokeStyle = isCurrent ? "#00ff88" : "#4a4a6e";
    ctx.lineWidth = isCurrent ? 2 : 1;
    ctx.stroke();

    // Current-location glow
    if (isCurrent) {
      ctx.shadowColor = "#00ff88";
      ctx.shadowBlur = 10;
      roundRect(ctx, bx, by, NODE_WIDTH, NODE_HEIGHT, NODE_RADIUS);
      ctx.strokeStyle = "#00ff88";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    }

    // Node name
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = "bold 12px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = isCurrent ? "#00ff88" : "#e0e0ff";
    ctx.fillText(node.name, px, by + 10, NODE_WIDTH - 12);

    // Description
    ctx.font = "10px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#8888aa";
    ctx.fillText(node.description, px, by + 28, NODE_WIDTH - 12);

    // Spoke entrances (listed below the box)
    if (node.spokes.length > 0) {
      ctx.font = "9px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#c060ff";
      let spokeY = by + NODE_HEIGHT + 6;
      for (const spoke of node.spokes) {
        ctx.fillText(`⚔ ${spoke.name}`, px, spokeY, NODE_WIDTH + 20);
        spokeY += 12;
      }
    }
  }

  // ── Legend (bottom-left) ──
  const legendX = 16;
  const legendY = height - 40;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "10px system-ui, -apple-system, sans-serif";

  ctx.fillStyle = "#00ff88";
  ctx.fillText("● Current Location", legendX, legendY);

  ctx.fillStyle = "#e0e0ff";
  ctx.fillText("◆ Hub Region", legendX, legendY + 14);

  ctx.fillStyle = "#c060ff";
  ctx.fillText("⚔ Wilderness Entrance", legendX + 140, legendY);
}
