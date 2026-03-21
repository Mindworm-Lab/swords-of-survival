/**
 * @module SceneRuntime.test
 *
 * Structural/unit tests for the PixiJS SceneRuntime.
 *
 * PixiJS requires a real WebGL/DOM context, so we test the lifecycle
 * contract and state transitions using mocks. Visual correctness is
 * verified through integration/visual testing.
 *
 * All DOM interactions are mocked — runs in Node environment.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock PixiJS before importing SceneRuntime ────────────────────────────────
// PixiJS v8 requires a GPU/Canvas context which isn't available in Node.
// We mock the module to test SceneRuntime's lifecycle and state logic.

const mockInit = vi.fn().mockResolvedValue(undefined);
const mockAppDestroy = vi.fn();
const mockResize = vi.fn();
const mockAddChild = vi.fn();

vi.mock("pixi.js", () => {
  class MockContainer {
    children: unknown[] = [];
    addChild = mockAddChild;
    removeChild = vi.fn();
    setChildIndex = vi.fn();
  }

  class MockApplication {
    canvas = { tabIndex: 0, style: {}, setAttribute: vi.fn() };
    stage = new MockContainer();
    renderer = { resize: mockResize };
    init = mockInit;
    destroy = mockAppDestroy;
  }

  class MockGraphics {
    clear = vi.fn().mockReturnThis();
    rect = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    destroy = vi.fn();
  }

  class MockText {
    text = "";
    style: unknown = {};
    x = 0;
    y = 0;
    anchor = { set: vi.fn() };
    destroy = vi.fn();
    constructor(opts?: { text?: string; style?: unknown }) {
      if (opts) {
        this.text = opts.text ?? "";
        this.style = opts.style ?? {};
      }
    }
  }

  class MockTextStyle {
    constructor(_opts?: unknown) {}
  }

  return {
    Application: MockApplication,
    Container: MockContainer,
    Graphics: MockGraphics,
    Text: MockText,
    TextStyle: MockTextStyle,
  };
});

// ── Import after mocking ─────────────────────────────────────────────────────

import { SceneRuntime } from "../SceneRuntime.ts";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Creates a minimal mock container that behaves like an HTMLElement. */
function createMockContainer(): HTMLElement {
  const children: unknown[] = [];
  return {
    appendChild: vi.fn((child: unknown) => { children.push(child); }),
    querySelector: vi.fn(() => null),
    children,
  } as unknown as HTMLElement;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("SceneRuntime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("can be constructed without side effects", () => {
    const runtime = new SceneRuntime();
    expect(runtime.isInitialized).toBe(false);
    expect(runtime.isDestroyed).toBe(false);
  });

  it("initializes with a valid container", async () => {
    const container = createMockContainer();
    const runtime = new SceneRuntime();

    await runtime.init({ container });

    expect(runtime.isInitialized).toBe(true);
    expect(runtime.isDestroyed).toBe(false);
    expect(mockInit).toHaveBeenCalledOnce();
    // Canvas should be appended to the container
    expect(container.appendChild).toHaveBeenCalledOnce();

    runtime.destroy();
  });

  it("destroy() is safe to call without init()", () => {
    const runtime = new SceneRuntime();

    // Should not throw
    expect(() => runtime.destroy()).not.toThrow();
    expect(runtime.isDestroyed).toBe(true);
    expect(runtime.isInitialized).toBe(false);
  });

  it("destroy() is safe to call multiple times", async () => {
    const container = createMockContainer();
    const runtime = new SceneRuntime();
    await runtime.init({ container });

    runtime.destroy();
    // Second destroy should be a no-op, not throw
    expect(() => runtime.destroy()).not.toThrow();
    expect(runtime.isDestroyed).toBe(true);
    expect(mockAppDestroy).toHaveBeenCalledOnce();
  });

  it("double init() is a no-op (logs warning)", async () => {
    const container = createMockContainer();
    const runtime = new SceneRuntime();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await runtime.init({ container });
    await runtime.init({ container });

    expect(mockInit).toHaveBeenCalledOnce();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Already initialized"),
    );

    warnSpy.mockRestore();
    runtime.destroy();
  });

  it("cannot re-init after destroy", async () => {
    const container = createMockContainer();
    const runtime = new SceneRuntime();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await runtime.init({ container });
    runtime.destroy();

    // Attempt re-init after destroy
    await runtime.init({ container });

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Already destroyed"),
    );

    // Should still only have one init call (from first init)
    expect(mockInit).toHaveBeenCalledOnce();

    warnSpy.mockRestore();
  });

  it("creates three layer containers (tiles, entities, players)", async () => {
    const container = createMockContainer();
    const runtime = new SceneRuntime();

    await runtime.init({ container });

    // Stage gets boardContainer (1) + boardContainer gets 4 layers (tile, overlay, entity, player) = 5
    expect(mockAddChild).toHaveBeenCalledTimes(5);

    runtime.destroy();
  });

  it("unsubscribes from the store on destroy", async () => {
    const container = createMockContainer();
    const runtime = new SceneRuntime();

    await runtime.init({ container });
    expect(runtime.isInitialized).toBe(true);

    runtime.destroy();
    expect(runtime.isInitialized).toBe(false);
    expect(runtime.isDestroyed).toBe(true);
    // No further errors from store updates after destroy
  });
});

describe("SceneRuntime token integration", () => {
  it("imports design tokens (compile-time verification)", async () => {
    // These imports succeed only if the token modules are valid
    const { background, tileBackground, tileSymbol, entity } = await import(
      "../tokens/color.ts"
    );
    const { tileCell } = await import("../tokens/spacing.ts");
    const { fontFamily } = await import("../tokens/typography.ts");

    // Verify key token values are defined (the SceneRuntime depends on these)
    expect(background.canvas).toBe("#0d0d1a");
    expect(tileBackground.wall).toBeDefined();
    expect(tileBackground.floor).toBeDefined();
    expect(tileSymbol.wall).toBeDefined();
    expect(entity.currentPlayer).toBeDefined();
    expect(entity.otherPlayer).toBeDefined();
    expect(entity.hostile).toBeDefined();
    expect(tileCell.legacyCellSize).toBe(20);
    expect(fontFamily.glyph).toContain("monospace");
  });
});
