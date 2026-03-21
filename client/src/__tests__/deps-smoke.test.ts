/**
 * Smoke test: verify iteration-1 dependencies are installed and importable.
 *
 * This file is NOT a runtime test suite — it is a compile-time verification
 * that all four new dependencies resolve and export the symbols we depend on.
 * If `tsc --noEmit` passes with this file in scope, the dependency wiring is correct.
 */

import { Application } from "pixi.js";
import { create } from "zustand";
import { z } from "zod";
import { Howl } from "howler";

// ---- Compile-time assertions: each import resolves to a real value ----

const _pixiApp: typeof Application = Application;
const _zustandCreate: typeof create = create;
const _zodNamespace: typeof z = z;
const _howlClass: typeof Howl = Howl;

// Suppress unused-variable lint — these exist purely for type verification
void _pixiApp;
void _zustandCreate;
void _zodNamespace;
void _howlClass;

// ---- Runtime smoke test: vitest requires at least one test block ----
import { describe, it, expect } from "vitest";

describe("deps-smoke", () => {
  it("all iteration-1 dependencies resolve", () => {
    expect(Application).toBeDefined();
    expect(create).toBeDefined();
    expect(z).toBeDefined();
    expect(Howl).toBeDefined();
  });
});
