import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildButtonConfig } from "../src/button-config";
import {
  computeButtonDotLayout,
  dotsBankWidth,
  SINGLE_ROW_NAME_MARGINS_PX,
  WRAPPED_DOTS_END_PADDING_PX,
  WRAPPED_DOTS_START_PADDING_PX,
} from "../src/button-layout";
import { collapsedDotSlots, DOT_GAP_PX, DOT_PX, FLOOR_CHEVRON_PX } from "../src/rollups";
import type { AreaSections } from "../src/sections";

function emptySections(): AreaSections {
  return {
    climate: [],
    lights: [],
    lightLeds: {},
    mediaPlayers: [],
    cameras: [],
    switches: [],
    occupancy: [],
    openings: [],
    satellites: [],
    helpers: [],
    selects: [],
    automations: [],
    sensors: [],
    locks: [],
    alarms: [],
    vacuums: [],
    buttons: [],
    scenes: [],
    scripts: [],
  };
}

describe("dotsBankWidth", () => {
  it("computes the exact pixel width of fixed-size status dot slots", () => {
    assert.equal(dotsBankWidth(0), 0);
    assert.equal(dotsBankWidth(1), DOT_PX);
    assert.equal(dotsBankWidth(4), 4 * DOT_PX + 3 * DOT_GAP_PX);
    assert.equal(dotsBankWidth(9), 9 * DOT_PX + 8 * DOT_GAP_PX);
  });
});

describe("computeButtonDotLayout", () => {
  it("keeps single-row layout on desktop when name, badges, and icon bank fit", () => {
    const decision = computeButtonDotLayout({
      containerWidth: 540,
      iconOuterWidth: 56,
      nameRowWidth: 210,
      slotCount: 6,
      visibleDotCount: 4,
      alignDots: true,
    });
    assert.deepEqual(decision, {
      hideDots: false,
      wrapDots: false,
      alignEdge: false,
    });
  });

  it("wraps the icon bank to a second row on mobile when it would cut off name and badges", () => {
    const decision = computeButtonDotLayout({
      containerWidth: 360,
      iconOuterWidth: 56,
      nameRowWidth: 195,
      slotCount: 6,
      visibleDotCount: 3,
      alignDots: true,
    });
    assert.deepEqual(decision, {
      hideDots: false,
      wrapDots: true,
      alignEdge: false,
    });
  });

  it("stays single-row on mobile when a short room name and few dots actually fit", () => {
    const decision = computeButtonDotLayout({
      containerWidth: 360,
      iconOuterWidth: 50,
      nameRowWidth: 90,
      slotCount: 4,
      visibleDotCount: 2,
      alignDots: true,
    });
    assert.deepEqual(decision, {
      hideDots: false,
      wrapDots: false,
      alignEdge: false,
    });
  });

  it("switches to wrapped when badges push the name row past single-row space", () => {
    const base = {
      containerWidth: 360,
      iconOuterWidth: 50,
      slotCount: 5,
      visibleDotCount: 3,
      alignDots: false,
    };
    // Available on row 1: 360 - 50 - 20 - dotsBankWidth(5) (99px) = 191px
    assert.equal(computeButtonDotLayout({ ...base, nameRowWidth: 160 }).wrapDots, false);
    assert.equal(computeButtonDotLayout({ ...base, nameRowWidth: 210 }).wrapDots, true);
  });

  it("respects exact boundary and 0.5px subpixel tolerance", () => {
    const dotsWidth = dotsBankWidth(5);
    const available = 400 - 50 - SINGLE_ROW_NAME_MARGINS_PX - dotsWidth;
    assert.equal(
      computeButtonDotLayout({
        containerWidth: 400,
        iconOuterWidth: 50,
        nameRowWidth: available + 0.4,
        slotCount: 5,
        visibleDotCount: 2,
        alignDots: false,
      }).wrapDots,
      false,
    );
    assert.equal(
      computeButtonDotLayout({
        containerWidth: 400,
        iconOuterWidth: 50,
        nameRowWidth: available + 1,
        slotCount: 5,
        visibleDotCount: 2,
        alignDots: false,
      }).wrapDots,
      true,
    );
  });

  it("drops the floor chevron offset on row 2 only when keeping it would overflow a narrow card", () => {
    const nineDots = dotsBankWidth(9); // 262px
    const alignedRowNeeded =
      nineDots + WRAPPED_DOTS_START_PADDING_PX + WRAPPED_DOTS_END_PADDING_PX + FLOOR_CHEVRON_PX; // 318px

    assert.deepEqual(
      computeButtonDotLayout({
        containerWidth: alignedRowNeeded + 10,
        iconOuterWidth: 50,
        nameRowWidth: 180,
        slotCount: 9,
        visibleDotCount: 5,
        alignDots: true,
      }),
      { hideDots: false, wrapDots: true, alignEdge: false },
    );

    assert.deepEqual(
      computeButtonDotLayout({
        containerWidth: alignedRowNeeded - 10,
        iconOuterWidth: 50,
        nameRowWidth: 180,
        slotCount: 9,
        visibleDotCount: 5,
        alignDots: true,
      }),
      { hideDots: false, wrapDots: true, alignEdge: true },
    );

    // Standalone card without alignDots never sets alignEdge
    assert.deepEqual(
      computeButtonDotLayout({
        containerWidth: alignedRowNeeded - 10,
        iconOuterWidth: 50,
        nameRowWidth: 180,
        slotCount: 9,
        visibleDotCount: 5,
        alignDots: false,
      }),
      { hideDots: false, wrapDots: true, alignEdge: false },
    );
  });

  it("hides all-empty dot containers instead of creating an empty second row", () => {
    assert.deepEqual(
      computeButtonDotLayout({
        containerWidth: 340,
        iconOuterWidth: 50,
        nameRowWidth: 200,
        slotCount: 7,
        visibleDotCount: 0,
        alignDots: true,
      }),
      { hideDots: true, wrapDots: false, alignEdge: false },
    );

    assert.deepEqual(
      computeButtonDotLayout({
        containerWidth: 340,
        iconOuterWidth: 50,
        nameRowWidth: 200,
        slotCount: 0,
        visibleDotCount: 0,
        alignDots: false,
      }),
      { hideDots: false, wrapDots: false, alignEdge: false },
    );
  });

  it("waits without wrapping before the container has a measured width", () => {
    assert.deepEqual(
      computeButtonDotLayout({
        containerWidth: 0,
        iconOuterWidth: 0,
        nameRowWidth: 180,
        slotCount: 6,
        visibleDotCount: 3,
        alignDots: true,
      }),
      { hideDots: false, wrapDots: false, alignEdge: false },
    );
  });
});

describe("buildButtonConfig responsive dot styles", () => {
  it("emits wrapped two-row layout styles and nowrap badges without floor offset on standalone cards", () => {
    const config = buildButtonConfig({
      areaId: "bedroom",
      name: "Master Bedroom",
      icon: "mdi:bed",
      sections: { ...emptySections(), lights: ["light.bedroom"] },
      states: { "light.bedroom": { state: "on", attributes: {} } },
      dotSlots: collapsedDotSlots([]),
      presenceBadge: { text: "Occupied", occupied: true },
    });
    const styles = String(config.styles);
    assert.equal(config.scrolling_effect, false);
    assert.match(styles, /\.bubble-container\[data-dots-layout="wrapped"\]/);
    assert.match(styles, /\.bubble-container\[data-dots-empty="1"\] \.bubble-sub-button-container/);
    assert.match(styles, /\.bubble-name-container > \.bubble-name/);
    assert.match(styles, /\.area-card-presence-pill \{[^}]*white-space: nowrap;/);
    assert.match(styles, /\.area-card-bermuda-pill \{[^}]*white-space: nowrap;/);
    assert.equal(styles.includes("padding-inline-end: 44px"), false);
  });

  it("emits floor-aligned wrapped padding when alignDots is enabled", () => {
    const config = buildButtonConfig({
      areaId: "bedroom",
      name: "Master Bedroom",
      icon: "mdi:bed",
      sections: { ...emptySections(), lights: ["light.bedroom"] },
      states: { "light.bedroom": { state: "on", attributes: {} } },
      dotSlots: collapsedDotSlots([]),
      alignDots: true,
    });
    const styles = String(config.styles);
    assert.match(styles, /margin-inline-end: 36px !important/);
    assert.match(styles, /padding-inline-end: 44px/);
  });
});
