/**
 * Design token barrel export for Swords of Survival.
 *
 * Re-exports all 10 token categories. Consumers import from here:
 *   import { colorTokens, motionTokens, ... } from '../renderer/tokens';
 *
 * Every visual value in the project traces back to one of these modules.
 */

export { typographyTokens, fontFamily, fontSize, fontWeight, lineHeight, letterSpacing } from "./typography.ts";
export type { TypographyTokens, FontFamily, FontSize, FontWeight, LineHeight, LetterSpacing } from "./typography.ts";

export { glyphScaleTokens, glyphCellRatio, entityScale, symbolWeight } from "./glyphScale.ts";
export type { GlyphScaleTokens, GlyphCellRatio, EntityScale, SymbolWeight } from "./glyphScale.ts";

export { contrastTokens, minContrastRatio, emphasis, readability } from "./contrast.ts";
export type { ContrastTokens, MinContrastRatio, Emphasis, Readability } from "./contrast.ts";

export { elevationTokens, zLayer, shadow, castShadow } from "./elevation.ts";
export type { ElevationTokens, ZLayer, Shadow, CastShadow } from "./elevation.ts";

export { atmosphereTokens, fog, ambientTint, depthFade, lightFlicker } from "./atmosphere.ts";
export type { AtmosphereTokens, Fog, AmbientTint, DepthFade, LightFlicker } from "./atmosphere.ts";

export {
  colorTokens,
  background,
  tileBackground,
  tileSymbol,
  entity,
  ui,
  hubPalette,
  spokePalette,
  fovDesaturation,
} from "./color.ts";
export type {
  ColorTokens,
  Background,
  TileBackground,
  TileSymbol,
  EntityColor,
  UiColor,
  HubPalette,
  SpokePalette,
  FovDesaturation,
} from "./color.ts";

export { motionTokens, duration, easingCss, easingPoints, spring } from "./motion.ts";
export type { MotionTokens, Duration, EasingCss, EasingPoints, Spring } from "./motion.ts";

export { deformationTokens, maxDisplacement, falloff, safeCenterRadius, axonometricSkew } from "./deformation.ts";
export type { DeformationTokens, MaxDisplacement, Falloff, SafeCenterRadius, AxonometricSkew } from "./deformation.ts";

export { spacingTokens, tileCell, space, shell, gutter, borderRadius } from "./spacing.ts";
export type { SpacingTokens, TileCell, Space, Shell, Gutter, BorderRadius } from "./spacing.ts";

export { focusTokens, hover, selection, cursor, targeted, threatened } from "./focus.ts";
export type { FocusTokens, Hover, Selection, Cursor, Targeted, Threatened } from "./focus.ts";
