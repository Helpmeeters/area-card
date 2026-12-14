import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Options as SortableOptions, SortableEvent } from "sortablejs";
import { syncEntityEditControls } from "../src/automation-edit";
import { syncBatteryReadouts } from "../src/battery-ui";
import { DEMO_ENTITIES, demoDataset, parseAreaConfig, presentArea } from "../src/demo";
import { computeFloorHide } from "../src/floors";
import type { GroupSuggestion } from "../src/group-suggestions";
import { syncGroupSuggestions } from "../src/group-ui";
import { selectPinnedCards } from "../src/pinned-entities";
import { syncPinToggles } from "../src/pin-toggles";
import {
  buildPopupConfig,
  buildRoomPageCards,
  flattenPopupCards,
  POPUP_SECTION_ORDER,
  sectionCardColumns,
  sectionCardsFromPopup,
} from "../src/popup-cards";
import {
  packCardsIntoColumns,
  ROOM_PAGE_THREE_COL_BREAKPOINT,
  ROOM_PAGE_WIDE_BREAKPOINT,
  roomPageColumnCount,
  roomPageGridStyles,
  roomPageMaxWidth,
  syncRoomPageLayout,
} from "../src/popup-chrome";
import { isPopupDragActive, setSortableFactoryForTest, syncSectionDragOrder } from "../src/popup-edit";
import { isCameraSectionCard } from "../src/section-card";
import { withoutSections, type RollupId } from "../src/rollups";
import { emptyCreatableSections, syncSectionAddActions } from "../src/section-add";
import { emptySections, type ClassifierHass, type EntityState } from "../src/sections";
import {
  areaHash,
  BUBBLE_CARDS_GRID,
  SECTION_CARD_TYPE,
  SECTION_GRID_CLASS,
  SECTION_HEADER_CLASS,
} from "../src/tags";

function state(entityId: string, value: string, attributes: Record<string, unknown> = {}): EntityState {
  return { entity_id: entityId, state: value, attributes };
}

describe("room page config and section card layout", () => {
  it("configures Bubble's popup element as a full-bleed hash-driven page", () => {
    const popup = buildPopupConfig("living_room", "Living Room", "mdi:sofa", emptySections());
    assert.equal(popup.card_type, "pop-up");
    assert.equal(popup.hash, areaHash("living_room"));
    assert.equal(popup.name, "Living Room");
    assert.equal(popup.icon, "mdi:sofa");
    assert.equal(popup.hide_backdrop, true);
    assert.equal(popup.close_by_clicking_outside, false);
    assert.equal(popup.slide_to_close, false);
    assert.equal(popup.bg_blur, 0);
    assert.equal(popup.bg_opacity, 100);
    assert.equal(popup.shadow_opacity, 0);
    assert.equal(popup.width_desktop, "100vw");
    assert.equal(popup.margin, "0px");
    assert.equal(popup.margin_top_desktop, "0px");
    assert.equal(popup.margin_top_mobile, "0px");
    assert.equal(popup.background_update, true);

    const customHash = buildPopupConfig("living_room", "Living Room", "mdi:sofa", emptySections(), {}, null, new Set(), {
      popupHash: "#area-living_room-2",
    });
    assert.equal(customHash.hash, "#area-living_room-2");
  });

  it("emits one section card per non-empty section in POPUP_SECTION_ORDER", () => {
    const demo = demoDataset();
    const pageCards = buildRoomPageCards(demo.sections, demo.states, demo.name, new Set(), {
      literalState: true,
    });
    assert.equal(pageCards.every((card) => card.type === SECTION_CARD_TYPE), true);
    assert.deepEqual(
      pageCards.map((card) => card.section),
      [...POPUP_SECTION_ORDER],
    );
    // Switches and Openings stay separate cards.
    const switchesIdx = pageCards.findIndex((card) => card.section === "switches");
    const openingsIdx = pageCards.findIndex((card) => card.section === "openings");
    assert.ok(switchesIdx > 0);
    assert.ok(openingsIdx > switchesIdx);
    assert.equal(pageCards[switchesIdx].title, "Switches");
    assert.equal(pageCards[openingsIdx].title, "Entries");

    const media = pageCards.find((card) => card.section === "media");
    const mediaEntities = (media?.cards as Array<{ entity?: string }>).map((card) => card.entity);
    assert.equal(media?.title, "Media");
    assert.ok(mediaEntities.indexOf(DEMO_ENTITIES.media) >= 0);
    assert.ok(mediaEntities.indexOf(DEMO_ENTITIES.media) < mediaEntities.indexOf(DEMO_ENTITIES.satellite));

    const security = pageCards.find((card) => card.section === "security");
    const securityEntities = (security?.cards as Array<{ entity?: string }>).map((card) => card.entity);
    assert.equal(security?.title, "Security");
    assert.ok(securityEntities.indexOf(DEMO_ENTITIES.alarm) >= 0);
    assert.ok(securityEntities.indexOf(DEMO_ENTITIES.alarm) < securityEntities.indexOf(DEMO_ENTITIES.camera));
    assert.equal(pageCards.some((card) => card.section === "cameras" || card.section === "alarms" || card.section === "satellites"), false);
  });

  it("assigns full-width (12 cols) to status and multi-camera cards, and column width (6 cols) to single-camera and other section cards", () => {
    assert.equal(sectionCardColumns("status"), 12);
    assert.equal(sectionCardColumns("security"), 6);
    assert.equal(sectionCardColumns("security", 0), 6);
    assert.equal(sectionCardColumns("security", 1), 6);
    assert.equal(sectionCardColumns("security", 2), 12);
    for (const id of POPUP_SECTION_ORDER) {
      if (id === "status" || id === "security") continue;
      assert.equal(sectionCardColumns(id), 6, `expected ${id} to be 6 columns`);
    }

    const demo = demoDataset();
    const pageCards = buildRoomPageCards(demo.sections, demo.states, demo.name, new Set(), {
      literalState: true,
    });
    for (const card of pageCards) {
      const id = card.section as (typeof POPUP_SECTION_ORDER)[number];
      const cards = Array.isArray(card.cards) ? (card.cards as Record<string, unknown>[]) : [];
      const cameraCount = cards.filter((item) => isCameraSectionCard(item)).length;
      assert.deepEqual(card.grid_options, { columns: sectionCardColumns(id, cameraCount) });
    }
  });

  it("picks 1, 2, or 3 room-page columns by container width and centers max-width per active column count", () => {
    assert.equal(roomPageColumnCount(390), 1);
    assert.equal(roomPageColumnCount(ROOM_PAGE_WIDE_BREAKPOINT - 1), 1);
    assert.equal(roomPageColumnCount(ROOM_PAGE_WIDE_BREAKPOINT), 2);
    assert.equal(roomPageColumnCount(ROOM_PAGE_THREE_COL_BREAKPOINT - 1), 2);
    assert.equal(roomPageColumnCount(ROOM_PAGE_THREE_COL_BREAKPOINT), 3);
    assert.equal(roomPageColumnCount(1920), 3);

    assert.ok(roomPageMaxWidth(1) < roomPageMaxWidth(2));
    assert.ok(roomPageMaxWidth(2) < roomPageMaxWidth(3));
  });

  it("packs short cards into columns beside a tall card using shortest-column-first ordering", () => {
    // One tall card (600px) alongside four short cards (120px each) in 2 columns:
    // all four short cards stack in column 2 instead of pairing row-by-row.
    const twoCol = packCardsIntoColumns(
      [
        { item: "lights", height: 600 },
        { item: "media", height: 120 },
        { item: "switches", height: 120 },
        { item: "openings", height: 120 },
        { item: "alarms", height: 120 },
      ],
      2,
      16,
    );
    assert.deepEqual(twoCol, [["lights"], ["media", "switches", "openings", "alarms"]]);

    // 3 columns: distributes across 3 balanced columns.
    const threeCol = packCardsIntoColumns(
      [
        { item: "lights", height: 124 },
        { item: "media", height: 166 },
        { item: "openings", height: 124 },
        { item: "satellites", height: 372 },
        { item: "sensors", height: 402 },
        { item: "alarms", height: 122 },
      ],
      3,
      16,
    );
    assert.deepEqual(threeCol, [
      ["lights", "satellites"],
      ["media", "alarms"],
      ["openings", "sensors"],
    ]);

    // Sparse room on a 3-column screen caps columns to item count so cards stay centered.
    const sparse = packCardsIntoColumns(
      [
        { item: "lights", height: 120 },
        { item: "sensors", height: 180 },
      ],
      3,
      16,
    );
    assert.deepEqual(sparse, [["lights"], ["sensors"]]);
  });

  it("omits empty sections and applies hide_sections to cards, status chips, and empty add chips", () => {
    const demo = demoDataset();
    const hide: RollupId[] = ["cameras", "switches", "openings", "scripts"];
    const visible = withoutSections(demo.sections, hide);
    const pageCards = buildRoomPageCards(visible, demo.states, demo.name, new Set(), {
      literalState: true,
    });
    const sectionIds = pageCards.map((card) => card.section);
    assert.equal(sectionIds.includes("cameras"), false);
    assert.equal(sectionIds.includes("switches"), false);
    assert.equal(sectionIds.includes("openings"), false);
    assert.equal(sectionIds.includes("scripts"), false);
    assert.equal(sectionIds.includes("lights"), true);
    assert.equal(sectionIds.includes("scenes"), true);

    const statusCard = pageCards.find((card) => card.section === "status");
    const statusInner = (statusCard?.cards as Record<string, unknown>[])[0];
    const chipContents = (statusInner.chips as Array<{ content: string }>).map((c) => c.content);
    assert.equal(chipContents.some((c) => c.startsWith("Cameras")), false);
    assert.equal(chipContents.some((c) => c.startsWith("Switches")), false);
    assert.equal(chipContents.some((c) => c.startsWith("Entries")), false);
    assert.equal(chipContents.some((c) => c.startsWith("Lights")), true);

    const emptyAdd = emptyCreatableSections(
      { ...emptySections(), lights: ["light.a"] },
      ["scripts"],
    );
    assert.deepEqual(emptyAdd, ["scenes", "helpers", "automations"]);
  });

  it("preserves floor-wide hiding while keeping creatable sections available for Add chips", () => {
    const areaA = { ...emptySections(), lights: ["light.a"] };
    const areaB = { ...emptySections(), switches: ["switch.b"] };
    const hiddenOnFloor = computeFloorHide([areaA, areaB]);
    assert.equal(hiddenOnFloor.includes("lights"), false);
    assert.equal(hiddenOnFloor.includes("switches"), false);
    assert.equal(hiddenOnFloor.includes("security"), true);
    // Creatable sections are never floor-hidden.
    assert.equal(hiddenOnFloor.includes("scenes"), false);
    assert.equal(hiddenOnFloor.includes("scripts"), false);
    assert.equal(hiddenOnFloor.includes("helpers"), false);
    assert.equal(hiddenOnFloor.includes("automations"), false);

    const areaACards = buildRoomPageCards(withoutSections(areaA, hiddenOnFloor), {
      "light.a": state("light.a", "on", { friendly_name: "Lamp" }),
    });
    assert.deepEqual(
      areaACards.map((c) => c.section),
      ["status", "lights"],
    );
    assert.deepEqual(emptyCreatableSections(withoutSections(areaA, hiddenOnFloor), hiddenOnFloor), [
      "scenes",
      "scripts",
      "helpers",
      "automations",
    ]);
  });

  it("preserves half-width row pairing inside section cards", () => {
    const sections = {
      ...emptySections(),
      occupancy: [
        { entityId: "binary_sensor.motion_a" },
        { entityId: "binary_sensor.very_long_occupancy_sensor_title_that_needs_full_width" },
        { entityId: "binary_sensor.motion_b" },
      ],
    };
    const states: Record<string, EntityState> = {
      "binary_sensor.motion_a": state("binary_sensor.motion_a", "on", { friendly_name: "Desk" }),
      "binary_sensor.very_long_occupancy_sensor_title_that_needs_full_width": state(
        "binary_sensor.very_long_occupancy_sensor_title_that_needs_full_width",
        "off",
        { friendly_name: "Very Long Occupancy Sensor Title That Needs Full Width" },
      ),
      "binary_sensor.motion_b": state("binary_sensor.motion_b", "off", { friendly_name: "Bed" }),
    };
    const pageCards = buildRoomPageCards(sections, states, "Room", new Set(), { viewportWidth: 1200 });
    const occCard = pageCards.find((c) => c.section === "occupancy");
    assert.ok(occCard);
    const rows = occCard.cards as Array<Record<string, unknown>>;
    assert.deepEqual(
      rows.map((r) => r.entity),
      [
        "binary_sensor.motion_a",
        "binary_sensor.motion_b",
        "binary_sensor.very_long_occupancy_sensor_title_that_needs_full_width",
      ],
    );
  });

  it("flattens section cards for pinned-card selection while preserving entity configs", () => {
    const view = presentArea(parseAreaConfig({ demo: true }), {});
    const flat = flattenPopupCards(view.popup.cards);
    const pinned = selectPinnedCards(flat, ["light.demo_dimmer", "switch.demo_switch"]);
    assert.equal(pinned.length, 2);
    assert.equal(pinned[0].type, "custom:area-card-light-row");
    assert.equal(pinned[1].entity, "switch.demo_switch");
  });
});

// ---------------------------------------------------------------------------
// DOM integration with nested room-page section cards
// ---------------------------------------------------------------------------

class RoomFakeEl {
  nodeType = 1;
  tagName: string;
  localName: string;
  id = "";
  className = "";
  textContent = "";
  title = "";
  type = "";
  value = "";
  checked = false;
  disabled = false;
  dataset: Record<string, string> = {};
  attributesMap = new Map<string, string>();
  style: Record<string, string> & {
    setProperty(k: string, v: string): void;
    removeProperty(k: string): void;
  };
  children: RoomFakeEl[] = [];
  parentElement: RoomFakeEl | null = null;
  previousElementSibling: RoomFakeEl | null = null;
  nextElementSibling: RoomFakeEl | null = null;
  config?: Record<string, unknown>;
  shadowRoot: RoomFakeEl | null = null;
  isConnected = true;
  private listeners = new Map<string, Array<(e: unknown) => void>>();

  constructor(tag = "div", className = "", config?: Record<string, unknown>) {
    this.tagName = tag.toUpperCase();
    this.localName = tag.toLowerCase();
    this.className = className;
    this.config = config;
    const styleObj: Record<string, string> = {};
    this.style = Object.assign(styleObj, {
      setProperty: (k: string, v: string) => {
        styleObj[k] = v;
      },
      removeProperty: (k: string) => {
        delete styleObj[k];
      },
    });
  }

  get classList() {
    const tokens = () => this.className.split(/\s+/).filter(Boolean);
    return {
      contains: (name: string) => tokens().includes(name),
      add: (name: string) => {
        if (!tokens().includes(name)) this.className = [...tokens(), name].join(" ");
      },
      remove: (name: string) => {
        this.className = tokens()
          .filter((t) => t !== name)
          .join(" ");
      },
    };
  }

  get firstChild(): RoomFakeEl | null {
    return this.children[0] ?? null;
  }

  get firstElementChild(): RoomFakeEl | null {
    return this.children[0] ?? null;
  }

  private syncSiblings(): void {
    for (let i = 0; i < this.children.length; i += 1) {
      this.children[i].previousElementSibling = this.children[i - 1] ?? null;
      this.children[i].nextElementSibling = this.children[i + 1] ?? null;
    }
  }

  setAttribute(name: string, value: string): void {
    if (name === "id") this.id = value;
    if (name === "class") this.className = value;
    this.attributesMap.set(name, value);
  }

  getAttribute(name: string): string | null {
    if (name === "id") return this.id || null;
    if (name === "class") return this.className || null;
    return this.attributesMap.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributesMap.delete(name);
  }

  append(...nodes: RoomFakeEl[]): void {
    for (const n of nodes) {
      if (n.parentElement) n.remove();
      n.parentElement = this;
      this.children.push(n);
    }
    this.syncSiblings();
  }

  appendChild(node: RoomFakeEl): RoomFakeEl {
    this.append(node);
    return node;
  }

  insertBefore(node: RoomFakeEl, ref: RoomFakeEl | null): RoomFakeEl {
    if (node.parentElement) node.remove();
    node.parentElement = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx === -1) this.children.push(node);
    else this.children.splice(idx, 0, node);
    this.syncSiblings();
    return node;
  }

  insertAdjacentElement(position: string, inserted: RoomFakeEl): RoomFakeEl | null {
    const parent = this.parentElement;
    if (!parent || position !== "afterend") return null;
    const idx = parent.children.indexOf(this);
    if (idx === -1) return null;
    if (inserted.parentElement) inserted.remove();
    inserted.parentElement = parent;
    parent.children.splice(idx + 1, 0, inserted);
    parent.syncSiblings();
    return inserted;
  }

  remove(): void {
    if (!this.parentElement) return;
    const p = this.parentElement;
    p.children = p.children.filter((c) => c !== this);
    this.parentElement = null;
    p.syncSiblings();
  }

  addEventListener(type: string, fn: (e: unknown) => void): void {
    (this.listeners.get(type) ?? (this.listeners.set(type, []), this.listeners.get(type)!)).push(fn);
  }

  private matchesSimple(sel: string): boolean {
    const clean = sel.trim();
    if (!clean) return false;
    if (clean.startsWith("#")) return this.id === clean.slice(1);
    const notMatch = clean.match(/^(.+):not\(([^)]+)\)$/);
    if (notMatch) {
      return this.matchesSimple(notMatch[1]) && !this.matchesSimple(notMatch[2]);
    }
    if (clean.startsWith("[")) {
      const m = clean.match(/^\[([^\]=]+)(?:=["']?([^'"\]]+)["']?)?\]$/);
      if (!m) return false;
      if (m[1].startsWith("data-")) {
        const camel = m[1].slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        return m[2] !== undefined ? this.dataset[camel] === m[2] : this.dataset[camel] !== undefined;
      }
      return this.attributesMap.has(m[1]);
    }
    const clsMatch = clean.match(/^\.([a-zA-Z0-9_-]+)/);
    if (clsMatch) return this.classList.contains(clsMatch[1]);
    return this.localName === clean;
  }

  querySelector(selector: string): RoomFakeEl | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): RoomFakeEl[] {
    if (selector.includes(",")) {
      const seen = new Set<RoomFakeEl>();
      const out: RoomFakeEl[] = [];
      for (const part of selector.split(",")) {
        for (const el of this.querySelectorAll(part.trim())) {
          if (!seen.has(el)) {
            seen.add(el);
            out.push(el);
          }
        }
      }
      return out;
    }
    const trimmed = selector.trim();
    if (trimmed.startsWith(":scope > ")) {
      const rest = trimmed.slice(":scope > ".length).trim();
      return this.children.filter((c) => c.matchesSimple(rest));
    }
    if (trimmed.includes(" > ")) {
      const [parentSel, childSel] = trimmed.split(" > ").map((s) => s.trim());
      const out: RoomFakeEl[] = [];
      const walk = (node: RoomFakeEl) => {
        for (const child of node.children) {
          if (node.matchesSimple(parentSel) && child.matchesSimple(childSel)) {
            out.push(child);
          }
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    const out: RoomFakeEl[] = [];
    const walk = (node: RoomFakeEl) => {
      for (const child of node.children) {
        if (child.matchesSimple(trimmed)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

function buildSectionCardDom(
  section: string,
  rowConfigs: Record<string, unknown>[],
): { outerCell: RoomFakeEl; headerEl: RoomFakeEl; titleRow: RoomFakeEl; sectionGrid: RoomFakeEl; rowCells: RoomFakeEl[] } {
  const outerCell = new RoomFakeEl("div", "card");
  const outerHui = new RoomFakeEl("hui-card", "", { type: SECTION_CARD_TYPE, section });
  const sectionEl = new RoomFakeEl("area-card-section-card", "area-card-section-card");
  sectionEl.dataset.section = section;
  const surface = new RoomFakeEl("section", "area-card-section-surface");
  const headerEl = new RoomFakeEl("div", SECTION_HEADER_CLASS);
  headerEl.dataset.section = section;
  const titleEl = new RoomFakeEl("area-card-section-title", "", { section, title: section });
  titleEl.dataset.section = section;
  const titleRow = new RoomFakeEl("div", "area-card-section-title-row");
  titleEl.append(titleRow);
  headerEl.append(titleEl);

  const sectionGrid = new RoomFakeEl("div", SECTION_GRID_CLASS);
  sectionGrid.dataset.section = section;
  const rowCells: RoomFakeEl[] = [];
  for (const cfg of rowConfigs) {
    const cell = new RoomFakeEl("div", "card");
    const hui = new RoomFakeEl("hui-card", "", cfg);
    cell.append(hui);
    sectionGrid.append(cell);
    rowCells.push(cell);
  }
  surface.append(headerEl, sectionGrid);
  sectionEl.append(surface);
  outerHui.append(sectionEl);
  outerCell.append(outerHui);
  return { outerCell, headerEl, titleRow, sectionGrid, rowCells };
}

describe("room page DOM integrations inside section cards", () => {
  const prevDocument = globalThis.document;
  const prevHTMLElement = globalThis.HTMLElement;
  const prevHTMLAnchorElement = globalThis.HTMLAnchorElement;

  before(() => {
    globalThis.HTMLElement = RoomFakeEl as unknown as typeof HTMLElement;
    globalThis.HTMLAnchorElement = RoomFakeEl as unknown as typeof HTMLAnchorElement;
    globalThis.document = {
      createElement(tag: string) {
        return new RoomFakeEl(tag) as unknown as HTMLElement;
      },
      addEventListener() {},
      removeEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    } as unknown as Document;
  });

  after(() => {
    setSortableFactoryForTest(null);
    globalThis.document = prevDocument;
    globalThis.HTMLElement = prevHTMLElement;
    globalThis.HTMLAnchorElement = prevHTMLAnchorElement;
  });

  it("injects room page grid styles once and supports pins, batteries, edit pencils, add actions, and group UI inside section cards", () => {
    const root = new RoomFakeEl("div", "shadow-root");
    const popUpContainer = new RoomFakeEl("div", "bubble-pop-up-container");
    const outerGrid = new RoomFakeEl("div", BUBBLE_CARDS_GRID);

    const lights = buildSectionCardDom("lights", [
      { type: "custom:area-card-mushroom-light-card", entity: "light.lamp_1", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-light-card", entity: "light.lamp_2", grid_options: { columns: 6 } },
    ]);
    const sensors = buildSectionCardDom("sensors", [
      { type: "custom:area-card-mushroom-entity-card", entity: "binary_sensor.door", grid_options: { columns: 6 } },
    ]);
    const automations = buildSectionCardDom("automations", [
      { type: "custom:area-card-mushroom-template-card", entity: "automation.arrive", grid_options: { columns: 6 } },
    ]);

    outerGrid.append(lights.outerCell, sensors.outerCell, automations.outerCell);
    popUpContainer.append(outerGrid);
    root.append(popUpContainer);

    syncRoomPageLayout(root as unknown as ParentNode);
    syncRoomPageLayout(root as unknown as ParentNode);
    const styleEls = root.querySelectorAll("#area-card-room-page-style");
    assert.equal(styleEls.length, 1);
    assert.equal(styleEls[0].textContent, roomPageGridStyles());

    // Pin toggles attach inside nested section-card entity cells.
    syncPinToggles(root as unknown as ParentNode, {
      editing: true,
      modeOf: (id) => (id === "light.lamp_1" ? "always" : "hidden"),
      onSelect: () => {},
    });
    assert.equal(lights.rowCells[0].querySelectorAll(":scope > .area-card-pin-switch").length, 1);
    assert.equal(lights.rowCells[1].querySelectorAll(":scope > .area-card-pin-switch").length, 1);
    assert.equal(lights.outerCell.querySelectorAll(":scope > .area-card-pin-switch").length, 0);

    // Battery readouts attach to nested entity cells.
    const hass: ClassifierHass = {
      user: { is_admin: true },
      states: {
        "binary_sensor.door": state("binary_sensor.door", "off", { battery_level: 45 }),
        "automation.arrive": state("automation.arrive", "on", { id: "auto-1", friendly_name: "Arrive" }),
      },
    };
    syncBatteryReadouts(root as unknown as ParentNode, hass, "green");
    const readout = sensors.rowCells[0].querySelector(":scope > .area-card-battery-readout");
    assert.ok(readout);
    assert.equal(readout.textContent, "45%");

    // Edit pencils attach to nested manually created entity cells (when not editing).
    syncEntityEditControls(root as unknown as ParentNode, hass, { editing: false, disabled: false });
    const editLink = automations.rowCells[0].querySelector(":scope > .area-card-entity-edit");
    assert.ok(editLink);
    assert.equal(editLink.getAttribute("href"), "/config/automation/edit/auto-1");

    // Section Add actions attach + link to creatable section header and bottom chip row after outer grid.
    syncSectionAddActions(root as unknown as ParentNode, {
      disabled: false,
      areaId: "kitchen",
      emptySections: ["scenes", "scripts"],
    });
    assert.equal(automations.titleRow.querySelectorAll(":scope > .area-card-section-add").length, 1);
    assert.equal(lights.titleRow.querySelectorAll(":scope > .area-card-section-add").length, 0);
    const chipRow = popUpContainer.querySelector(".area-card-section-add-row");
    assert.ok(chipRow);
    assert.equal(chipRow.querySelectorAll(":scope > .area-card-section-add-chip").length, 2);

    // Group suggestions attach header actions, place inline bar inside section header, and check nested row cells.
    const suggestion: GroupSuggestion = {
      key: "lights:light",
      sectionId: "lights",
      groupType: "light",
      actionLabel: "Create group",
      defaultName: "Kitchen Lights",
      candidateIds: ["light.lamp_1", "light.lamp_2"],
      suggestedIds: ["light.lamp_1", "light.lamp_2"],
      fingerprint: "fp1",
    };
    syncGroupSuggestions(root as unknown as ParentNode, {
      disabled: false,
      suggestions: [suggestion],
      session: null,
      onStart: () => {},
      onIgnore: () => {},
      onToggleEntity: () => {},
      onNameChange: () => {},
      onHideMembersChange: () => {},
      onCancel: () => {},
      onSave: () => {},
    });
    assert.equal(lights.titleRow.querySelectorAll(":scope > .area-card-group-actions").length, 1);

    syncGroupSuggestions(root as unknown as ParentNode, {
      disabled: false,
      suggestions: [suggestion],
      session: {
        suggestion,
        selected: new Set(["light.lamp_1"]),
        name: "Kitchen Lights",
        hideMembers: false,
        saving: false,
        error: null,
      },
      onStart: () => {},
      onIgnore: () => {},
      onToggleEntity: () => {},
      onNameChange: () => {},
      onHideMembersChange: () => {},
      onCancel: () => {},
      onSave: () => {},
    });
    assert.equal(lights.headerEl.querySelectorAll(":scope > .area-card-group-bar").length, 1);
    assert.equal(lights.rowCells[0].dataset.groupSelectable, "1");
    assert.equal(lights.rowCells[0].dataset.groupChecked, "1");
    assert.equal(lights.rowCells[1].dataset.groupSelectable, "1");
    assert.equal(lights.rowCells[1].dataset.groupChecked, "0");
  });

  it("packs section cards into 1, 2, or 3 centered columns while keeping status and edit sections full-width", () => {
    const root = new RoomFakeEl("div", "shadow-root");
    const popUpContainer = new RoomFakeEl("div", "bubble-pop-up-container");
    const outerGrid = new RoomFakeEl("div", BUBBLE_CARDS_GRID);

    const status = buildSectionCardDom("status", [{ type: "custom:area-card-mushroom-chips-card", chips: [] }]);
    (status.outerCell.querySelector("area-card-section-card") as RoomFakeEl).dataset.fullWidth = "1";
    const lights = buildSectionCardDom("lights", [
      { type: "custom:area-card-mushroom-light-card", entity: "light.a" },
      { type: "custom:area-card-mushroom-light-card", entity: "light.b" },
      { type: "custom:area-card-mushroom-light-card", entity: "light.c" },
      { type: "custom:area-card-mushroom-light-card", entity: "light.d" },
    ]);
    const media = buildSectionCardDom("media", [{ type: "custom:area-card-mushroom-media-player-card", entity: "media_player.tv" }]);
    const openings = buildSectionCardDom("openings", [{ type: "custom:area-card-mushroom-entity-card", entity: "binary_sensor.door" }]);
    const alarms = buildSectionCardDom("alarms", [{ type: "custom:area-card-mushroom-entity-card", entity: "alarm_control_panel.home" }]);

    const editPanel = new RoomFakeEl("div", "area-card-bg-section");
    outerGrid.append(editPanel, status.outerCell, lights.outerCell, media.outerCell, openings.outerCell, alarms.outerCell);
    popUpContainer.append(outerGrid);
    root.append(popUpContainer);

    // 3-column wide viewport: edit panel & status stay direct full-width children; 4 cards pack into 3 columns.
    syncRoomPageLayout(root as unknown as ParentNode, { containerWidth: 1440 });
    assert.equal(outerGrid.children[0], editPanel);
    assert.equal(outerGrid.children[1], status.outerCell);
    const group3 = outerGrid.children[2];
    assert.ok(group3.classList.contains("area-card-page-columns"));
    assert.equal(group3.dataset.columns, "3");
    assert.equal(group3.children.length, 3);
    assert.equal(outerGrid.dataset.roomColumns, "3");
    assert.equal(popUpContainer.style["--area-card-page-max-width"], "1480px");

    // 2-column medium viewport: taller lights card pairs with multiple shorter cards in column 2.
    syncRoomPageLayout(root as unknown as ParentNode, { containerWidth: 1000 });
    assert.equal(group3.dataset.columns, "2");
    assert.equal(group3.children.length, 2);
    assert.equal(outerGrid.dataset.roomColumns, "2");
    assert.equal(popUpContainer.style["--area-card-page-max-width"], "1136px");
    assert.equal(group3.children[0].children.includes(lights.outerCell), true);
    assert.ok(group3.children[1].children.length >= 2);

    // 1-column narrow viewport: all 4 column cards stack in a single column in canonical order.
    syncRoomPageLayout(root as unknown as ParentNode, { containerWidth: 500 });
    assert.equal(group3.dataset.columns, "1");
    assert.equal(group3.children.length, 1);
    assert.deepEqual(group3.children[0].children, [
      lights.outerCell,
      media.outerCell,
      openings.outerCell,
      alarms.outerCell,
    ]);
  });

  it("attaches per-section Sortable drag ordering inside section cards and tracks active drag state", () => {
    const root = new RoomFakeEl("div", "shadow-root");
    const outerGrid = new RoomFakeEl("div", BUBBLE_CARDS_GRID);
    const lights = buildSectionCardDom("lights", [
      { type: "custom:area-card-mushroom-light-card", entity: "light.a" },
      { type: "custom:area-card-mushroom-light-card", entity: "light.b" },
    ]);
    const switches = buildSectionCardDom("switches", [
      { type: "custom:area-card-mushroom-entity-card", entity: "switch.fan" },
    ]);
    outerGrid.append(lights.outerCell, switches.outerCell);
    root.append(outerGrid);

    const created: Array<{ el: HTMLElement; options: SortableOptions; destroyed: boolean }> = [];
    setSortableFactoryForTest((el, options) => {
      const entry = { el, options, destroyed: false };
      created.push(entry);
      return {
        destroy() {
          entry.destroyed = true;
        },
      } as unknown as import("sortablejs").default;
    });

    const reordered: Array<{ draggedId: string; scopeIds: string[] }> = [];
    syncSectionDragOrder(root as unknown as ParentNode, {
      editing: true,
      onReorderScope: (draggedId, scopeIds) => reordered.push({ draggedId, scopeIds }),
    });

    assert.equal(created.length, 2);
    assert.equal(created[0].el, lights.sectionGrid as unknown as HTMLElement);
    assert.equal(created[1].el, switches.sectionGrid as unknown as HTMLElement);
    assert.equal(lights.rowCells[0].dataset.editDraggable, "1");
    assert.equal(lights.rowCells[0].dataset.editScope, "lights:0");
    assert.equal(switches.rowCells[0].dataset.editScope, "switches:0");

    // Simulate dragging light.b before light.a inside the lights section card.
    const lightsOpts = created[0].options;
    lightsOpts.onStart?.({ item: lights.rowCells[1] as unknown as HTMLElement } as SortableEvent);
    assert.equal(isPopupDragActive(root as unknown as ParentNode), true);
    lights.sectionGrid.insertBefore(lights.rowCells[1], lights.rowCells[0]);
    lightsOpts.onEnd?.({ item: lights.rowCells[1] as unknown as HTMLElement } as SortableEvent);
    assert.equal(isPopupDragActive(root as unknown as ParentNode), false);
    assert.deepEqual(reordered, [{ draggedId: "light.b", scopeIds: ["light.b", "light.a"] }]);

    syncSectionDragOrder(root as unknown as ParentNode, {
      editing: false,
      onReorderScope: () => {},
    });
    assert.equal(created.every((c) => c.destroyed), true);
    assert.equal(lights.rowCells[0].dataset.editDraggable, undefined);
  });
});

describe("sectionCardsFromPopup", () => {
  it("returns every entity in a room-page section card, including ones that are not pinned", () => {
    const cards = [
      {
        type: "custom:area-card-section-card",
        section: "lights",
        title: "Lights",
        cards: [
          { type: "tile", entity: "light.pinned" },
          { type: "tile", entity: "light.loose" },
        ],
      },
      {
        type: "custom:area-card-section-card",
        section: "sensors",
        title: "Other Sensors",
        cards: [
          { type: "custom:area-card-section-title", title: "Desk", variant: "group" },
          { type: "tile", entity: "sensor.desk" },
        ],
      },
    ];
    assert.deepEqual(
      sectionCardsFromPopup(cards, "lights").map((card) => card.entity),
      ["light.pinned", "light.loose"],
    );
    const sensors = sectionCardsFromPopup(cards, "sensors");
    assert.equal(sensors[0]?.title, "Desk");
    assert.equal(sensors[1]?.entity, "sensor.desk");
    assert.deepEqual(
      selectPinnedCards(flattenPopupCards(cards), ["light.pinned"]).map((card) => card.entity),
      ["light.pinned"],
    );
  });

  it("returns every entity in a flat section, including ones that are not pinned", () => {
    const cards = [
      { type: "custom:area-card-section-title", section: "lights", title: "Lights", icon: "mdi:lightbulb" },
      { type: "tile", entity: "light.pinned" },
      { type: "tile", entity: "light.loose" },
      { type: "custom:area-card-section-title", section: "sensors", title: "Other Sensors" },
      { type: "custom:area-card-section-title", title: "Desk", variant: "group" },
      { type: "tile", entity: "sensor.desk" },
      { type: "custom:area-card-section-title", section: "locks", title: "Locks" },
      { type: "tile", entity: "lock.front" },
    ];
    const lights = sectionCardsFromPopup(cards, "lights");
    assert.deepEqual(
      lights.map((card) => card.entity),
      ["light.pinned", "light.loose"],
    );
    const sensors = sectionCardsFromPopup(cards, "sensors");
    assert.equal(sensors[0]?.title, "Desk");
    assert.equal(sensors[1]?.entity, "sensor.desk");
    assert.equal(sensors.some((card) => card.entity === "lock.front"), false);
    assert.deepEqual(
      selectPinnedCards(cards, ["light.pinned"]).map((card) => card.entity),
      ["light.pinned"],
    );
  });
});
