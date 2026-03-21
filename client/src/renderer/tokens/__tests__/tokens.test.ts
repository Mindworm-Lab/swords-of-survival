/**
 * Design token validation tests.
 *
 * Validates structural invariants of the token system:
 * - All 10 categories are exported from the barrel
 * - Color values are valid hex strings
 * - Duration values are positive numbers
 * - Spacing values are positive numbers
 * - All token modules export non-empty objects
 */

import { describe, it, expect } from "vitest";
import {
  // Aggregate token objects (one per category)
  typographyTokens,
  glyphScaleTokens,
  contrastTokens,
  elevationTokens,
  atmosphereTokens,
  colorTokens,
  motionTokens,
  deformationTokens,
  spacingTokens,
  focusTokens,
  // Individual exports for deeper validation
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  letterSpacing,
  glyphCellRatio,
  entityScale,
  symbolWeight,
  minContrastRatio,
  emphasis,
  readability,
  zLayer,
  shadow,
  castShadow,
  fog,
  ambientTint,
  depthFade,
  lightFlicker,
  background,
  tileBackground,
  tileSymbol,
  entity,
  ui,
  hubPalette,
  spokePalette,
  fovDesaturation,
  duration,
  easingCss,
  easingPoints,
  spring,
  maxDisplacement,
  falloff,
  safeCenterRadius,
  axonometricSkew,
  tileCell,
  space,
  shell,
  gutter,
  borderRadius,
  hover,
  selection,
  cursor,
  targeted,
  threatened,
} from "../index.ts";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Matches #RGB, #RRGGBB, or #RRGGBBAA hex color strings. */
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Recursively collect all string values from a nested object. */
function collectStrings(obj: Record<string, unknown>): string[] {
  const result: string[] = [];
  for (const value of Object.values(obj)) {
    if (typeof value === "string") {
      result.push(value);
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      result.push(...collectStrings(value as Record<string, unknown>));
    }
  }
  return result;
}

function isNonEmptyObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && Object.keys(val).length > 0;
}

// ─── All 10 categories exported from barrel ──────────────────────────────────

describe("barrel export completeness", () => {
  const allCategories = {
    typographyTokens,
    glyphScaleTokens,
    contrastTokens,
    elevationTokens,
    atmosphereTokens,
    colorTokens,
    motionTokens,
    deformationTokens,
    spacingTokens,
    focusTokens,
  };

  it("exports exactly 10 token categories", () => {
    expect(Object.keys(allCategories)).toHaveLength(10);
  });

  it.each(Object.entries(allCategories))(
    "%s is a non-empty object",
    (_name, tokens) => {
      expect(isNonEmptyObject(tokens)).toBe(true);
    },
  );
});

// ─── Token modules export non-empty objects ──────────────────────────────────

describe("individual exports are non-empty", () => {
  const allExports: Record<string, unknown> = {
    fontFamily,
    fontSize,
    fontWeight,
    lineHeight,
    letterSpacing,
    glyphCellRatio,
    entityScale,
    symbolWeight,
    minContrastRatio,
    emphasis,
    readability,
    zLayer,
    shadow,
    castShadow,
    fog,
    ambientTint,
    depthFade,
    lightFlicker,
    background,
    tileBackground,
    tileSymbol,
    entity,
    ui,
    hubPalette,
    spokePalette,
    fovDesaturation,
    duration,
    easingCss,
    easingPoints,
    spring,
    maxDisplacement,
    falloff,
    safeCenterRadius,
    axonometricSkew,
    tileCell,
    space,
    shell,
    gutter,
    borderRadius,
    hover,
    selection,
    cursor,
    targeted,
    threatened,
  };

  it.each(Object.entries(allExports))(
    "%s is a non-empty object",
    (_name, value) => {
      expect(isNonEmptyObject(value)).toBe(true);
    },
  );
});

// ─── Color values are valid hex strings ──────────────────────────────────────

describe("color token validation", () => {
  const colorObjects: Record<string, Record<string, unknown>> = {
    background,
    tileBackground,
    tileSymbol,
    entity,
    ui,
    hubPalette,
    spokePalette,
  };

  for (const [groupName, group] of Object.entries(colorObjects)) {
    describe(groupName, () => {
      const strings = collectStrings(group);

      it("contains at least one color string", () => {
        expect(strings.length).toBeGreaterThan(0);
      });

      it.each(strings)("'%s' is a valid hex color", (color) => {
        expect(color).toMatch(HEX_COLOR_RE);
      });
    });
  }

  // Specific high-value colors from the old renderer must exist
  describe("legacy color migration", () => {
    it("background.canvas matches old renderer backgroundColor", () => {
      expect(background.canvas).toBe("#0d0d1a");
    });

    it("tileBackground.wall matches old TILE_COLORS.wall", () => {
      expect(tileBackground.wall).toBe("#4a4a5e");
    });

    it("tileBackground.floor matches old TILE_COLORS.floor", () => {
      expect(tileBackground.floor).toBe("#2a2a3a");
    });

    it("tileSymbol.door matches old TILE_SYMBOL_COLORS.door", () => {
      expect(tileSymbol.door).toBe("#daa520");
    });

    it("entity.currentPlayer matches old CURRENT_PLAYER_COLOR", () => {
      expect(entity.currentPlayer).toBe("#00ff88");
    });

    it("entity.otherPlayer matches old OTHER_PLAYER_COLOR", () => {
      expect(entity.otherPlayer).toBe("#ffd700");
    });

    it("entity.hostile matches old ENTITY_COLOR", () => {
      expect(entity.hostile).toBe("#e06060");
    });
  });
});

// ─── Duration values are positive numbers ────────────────────────────────────

describe("motion token validation", () => {
  describe("durations are positive", () => {
    it.each(Object.entries(duration))(
      "duration.%s = %d is positive",
      (_name, value) => {
        expect(value).toBeGreaterThan(0);
      },
    );
  });

  describe("durations increase monotonically", () => {
    const durationValues = Object.values(duration);
    it("each duration is >= the previous", () => {
      for (let i = 1; i < durationValues.length; i++) {
        expect(durationValues[i]).toBeGreaterThanOrEqual(durationValues[i - 1]!);
      }
    });
  });

  describe("easing points are valid cubic-bezier control points", () => {
    it.each(Object.entries(easingPoints))(
      "easingPoints.%s has 4 numeric values",
      (_name, points) => {
        expect(points).toHaveLength(4);
        for (const p of points) {
          expect(typeof p).toBe("number");
        }
      },
    );
  });

  describe("spring parameters are positive", () => {
    it.each(Object.entries(spring))(
      "spring.%s has positive stiffness, damping, mass",
      (_name, params) => {
        expect(params.stiffness).toBeGreaterThan(0);
        expect(params.damping).toBeGreaterThan(0);
        expect(params.mass).toBeGreaterThan(0);
      },
    );
  });
});

// ─── Spacing values are positive numbers ─────────────────────────────────────

describe("spacing token validation", () => {
  describe("space scale values are positive", () => {
    it.each(Object.entries(space))(
      "space.%s = %d is positive",
      (_name, value) => {
        expect(value).toBeGreaterThan(0);
      },
    );
  });

  describe("tile cell dimensions are positive", () => {
    it("tileCell.width > 0", () => {
      expect(tileCell.width).toBeGreaterThan(0);
    });
    it("tileCell.height > 0", () => {
      expect(tileCell.height).toBeGreaterThan(0);
    });
    it("tileCell.aspectRatio > 0", () => {
      expect(tileCell.aspectRatio).toBeGreaterThan(0);
    });
  });

  describe("shell dimensions are positive", () => {
    it.each(Object.entries(shell))(
      "shell.%s = %d is positive",
      (_name, value) => {
        expect(value).toBeGreaterThan(0);
      },
    );
  });

  describe("gutter values are non-negative", () => {
    it.each(Object.entries(gutter))(
      "gutter.%s = %d is >= 0",
      (_name, value) => {
        expect(value).toBeGreaterThanOrEqual(0);
      },
    );
  });

  describe("border radius values are non-negative", () => {
    it.each(Object.entries(borderRadius))(
      "borderRadius.%s = %d is >= 0",
      (_name, value) => {
        expect(value).toBeGreaterThanOrEqual(0);
      },
    );
  });
});

// ─── Additional structural checks ───────────────────────────────────────────

describe("typography structural checks", () => {
  it("font sizes are positive", () => {
    for (const value of Object.values(fontSize)) {
      expect(value).toBeGreaterThan(0);
    }
  });

  it("font weights are positive", () => {
    for (const value of Object.values(fontWeight)) {
      expect(value).toBeGreaterThan(0);
    }
  });

  it("line heights are positive", () => {
    for (const value of Object.values(lineHeight)) {
      expect(value).toBeGreaterThan(0);
    }
  });
});

describe("contrast structural checks", () => {
  it("minimum contrast ratios are >= 1.0", () => {
    for (const value of Object.values(minContrastRatio)) {
      expect(value).toBeGreaterThanOrEqual(1.0);
    }
  });

  it("emphasis values are in [0, 1]", () => {
    for (const value of Object.values(emphasis)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});

describe("elevation structural checks", () => {
  it("z-layers are non-negative integers", () => {
    for (const value of Object.values(zLayer)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });

  it("shadow opacities are in [0, 1]", () => {
    for (const s of Object.values(shadow)) {
      expect(s.opacity).toBeGreaterThanOrEqual(0);
      expect(s.opacity).toBeLessThanOrEqual(1);
    }
  });
});

describe("atmosphere structural checks", () => {
  it("fog distances are positive and startDistance < endDistance", () => {
    expect(fog.startDistance).toBeGreaterThan(0);
    expect(fog.endDistance).toBeGreaterThan(fog.startDistance);
  });

  it("fog maxOpacity is in (0, 1]", () => {
    expect(fog.maxOpacity).toBeGreaterThan(0);
    expect(fog.maxOpacity).toBeLessThanOrEqual(1);
  });
});

describe("deformation structural checks", () => {
  it("max displacement values are positive", () => {
    expect(maxDisplacement.x).toBeGreaterThan(0);
    expect(maxDisplacement.y).toBeGreaterThan(0);
  });

  it("safe center radius fraction is in (0, 1)", () => {
    expect(safeCenterRadius.fraction).toBeGreaterThan(0);
    expect(safeCenterRadius.fraction).toBeLessThan(1);
  });

  it("falloff exponent is > 1 (non-linear)", () => {
    expect(falloff.exponent).toBeGreaterThan(1);
  });
});

describe("glyph scale structural checks", () => {
  it("glyph cell ratios are in (0, 1]", () => {
    for (const value of Object.values(glyphCellRatio)) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it("entity scales are positive", () => {
    for (const value of Object.values(entityScale)) {
      expect(value).toBeGreaterThan(0);
    }
  });
});

describe("focus structural checks", () => {
  it("hover scale is >= 1", () => {
    expect(hover.scale).toBeGreaterThanOrEqual(1);
  });

  it("selection outlineWidth is positive", () => {
    expect(selection.outlineWidth).toBeGreaterThan(0);
  });

  it("cursor opacity is in (0, 1]", () => {
    expect(cursor.opacity).toBeGreaterThan(0);
    expect(cursor.opacity).toBeLessThanOrEqual(1);
  });

  it("targeted reticleColor is valid hex", () => {
    expect(targeted.reticleColor).toMatch(HEX_COLOR_RE);
  });

  it("threatened pulse opacity range is [low, high] with low < high", () => {
    expect(threatened.pulseOpacityRange[0]).toBeLessThan(threatened.pulseOpacityRange[1]);
  });
});
