import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Sortable, { type MoveEvent, type Options as SortableOptions, type SortableEvent } from "sortablejs";
import {
  canDropInScope,
  cardBackgroundOptions,
  isPopupDragActive,
  popupEditStyles,
  reorderIds,
  setSortableFactoryForTest,
  syncCardBackgroundSection,
  syncPinOrderSection,
  syncPopupEditGuards,
  syncSectionDragOrder,
  syncThermostatCardSection,
} from "../src/popup-edit";
import type { AreaBackgroundMode } from "../src/background-mode";
import type { AreaPins } from "../src/pinned-entities";
import type { ClassifierHass } from "../src/sections";
import { BUBBLE_CARDS_GRID } from "../src/tags";
import type { ThermostatCardChoice, ThermostatCardOption } from "../src/thermostat-card";

type ListenerEntry = { fn: (e: FakeEvent) => void; capture: boolean };

type FakeEvent = {
  type: string;
  target: unknown;
  defaultPrevented: boolean;
  propagationStopped: boolean;
  path: unknown[];
  preventDefault(): void;
  stopPropagation(): void;
  composedPath(): unknown[];
};

class FakeTextNode {
  nodeType = 3;
  textContent: string;
  parentElement: FakeElement | null = null;
  constructor(text: string) {
    this.textContent = text;
  }
}

class FakeElement {
  nodeType = 1;
  tagName: string;
  localName: string;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  id = "";
  className = "";
  textContent = "";
  dataset: Record<string, string> = {};
  attributesMap = new Map<string, string>();
  style: Record<string, string> & {
    setProperty(k: string, v: string): void;
    removeProperty(k: string): void;
  };
  children: FakeElement[] = [];
  childNodes: Array<FakeElement | FakeTextNode> = [];
  parentElement: FakeElement | null = null;
  config?: Record<string, unknown>;
  hass?: ClassifierHass;
  shadowRoot: (FakeElement & { adoptedStyleSheets?: unknown[] }) | null = null;
  host?: { releasePopupSlideToClose?: () => void };
  isConnected = true;
  private listeners = new Map<string, ListenerEntry[]>();

  constructor(tag = "div", ns = "http://www.w3.org/1999/xhtml") {
    this.tagName = tag.toUpperCase();
    this.localName = tag.toLowerCase();
    this.namespaceURI = ns;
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

  get attributes(): Array<{ name: string; value: string }> {
    const out: Array<{ name: string; value: string }> = [];
    if (this.className) out.push({ name: "class", value: this.className });
    for (const [name, value] of this.attributesMap) {
      if (name !== "class") out.push({ name, value });
    }
    return out;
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

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  get nextSibling(): FakeElement | null {
    if (!this.parentElement) return null;
    const idx = this.parentElement.children.indexOf(this);
    if (idx === -1) return null;
    return this.parentElement.children[idx + 1] ?? null;
  }

  setAttribute(name: string, value: string): void {
    if (name === "class") this.className = value;
    this.attributesMap.set(name, value);
  }

  getAttribute(name: string): string | null {
    if (name === "class") return this.className || null;
    return this.attributesMap.get(name) ?? null;
  }

  attachShadow(): FakeElement & { adoptedStyleSheets?: unknown[] } {
    const sr = new FakeElement("#shadow-root") as FakeElement & { adoptedStyleSheets?: unknown[] };
    sr.adoptedStyleSheets = [];
    this.shadowRoot = sr;
    return sr;
  }

  append(...nodes: Array<FakeElement | FakeTextNode>): void {
    for (const n of nodes) {
      if (n.parentElement) {
        n.parentElement.childNodes = n.parentElement.childNodes.filter((c) => c !== n);
        if (n instanceof FakeElement) {
          n.parentElement.children = n.parentElement.children.filter((c) => c !== n);
        }
      }
      n.parentElement = this;
      this.childNodes.push(n);
      if (n instanceof FakeElement) this.children.push(n);
    }
    this.onMutate?.();
  }

  insertBefore(node: FakeElement, ref: FakeElement | null): FakeElement {
    if (node.parentElement) {
      node.parentElement.childNodes = node.parentElement.childNodes.filter((c) => c !== node);
      node.parentElement.children = node.parentElement.children.filter((c) => c !== node);
    }
    node.parentElement = this;
    if (!ref) {
      this.children.push(node);
      this.childNodes.push(node);
    } else {
      const idx = this.children.indexOf(ref);
      if (idx === -1) this.children.push(node);
      else this.children.splice(idx, 0, node);
      const cIdx = this.childNodes.indexOf(ref);
      if (cIdx === -1) this.childNodes.push(node);
      else this.childNodes.splice(cIdx, 0, node);
    }
    this.onMutate?.();
    return node;
  }

  appendChild(node: FakeElement | FakeTextNode): FakeElement | FakeTextNode {
    this.append(node);
    return node;
  }

  prepend(...nodes: FakeElement[]): void {
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const n = nodes[i];
      if (n.parentElement) {
        n.parentElement.childNodes = n.parentElement.childNodes.filter((c) => c !== n);
        n.parentElement.children = n.parentElement.children.filter((c) => c !== n);
      }
      n.parentElement = this;
      this.children.unshift(n);
      this.childNodes.unshift(n);
    }
    this.onMutate?.();
  }

  replaceChildren(...nodes: Array<FakeElement | FakeTextNode>): void {
    for (const c of this.childNodes) c.parentElement = null;
    this.children = [];
    this.childNodes = [];
    this.append(...nodes);
  }

  remove(): void {
    if (!this.parentElement) return;
    const parent = this.parentElement;
    parent.children = parent.children.filter((c) => c !== this);
    parent.childNodes = parent.childNodes.filter((c) => c !== this);
    this.parentElement = null;
    parent.onMutate?.();
  }

  onMutate?: () => void;

  addEventListener(type: string, fn: (e: FakeEvent) => void, options?: AddEventListenerOptions | boolean): void {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, capture });
    this.listeners.set(type, list);
  }

  dispatchCapture(event: FakeEvent): void {
    for (const entry of this.listeners.get(event.type) ?? []) {
      if (entry.capture) entry.fn(event);
    }
  }

  dispatchEvent(event: FakeEvent): void {
    for (const entry of this.listeners.get(event.type) ?? []) {
      entry.fn(event);
    }
  }

  private matches(selector: string): boolean {
    if (selector.includes(",")) {
      return selector.split(",").some((part) => this.matches(part.trim()));
    }
    const clean = selector.replace(/^:scope\s*>\s*/, "");
    if (clean.startsWith("#")) return this.id === clean.slice(1);
    const classMatch = clean.match(/^\.([a-zA-Z0-9_-]+)/);
    if (classMatch && !this.classList.contains(classMatch[1])) return false;
    const attrMatches = [...clean.matchAll(/\[([^\]=]+)(?:=['"]?([^'"\]]+)['"]?)?\]/g)];
    for (const attrMatch of attrMatches) {
      if (attrMatch[1].startsWith("data-")) {
        const camel = attrMatch[1].slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        if (attrMatch[2] !== undefined) {
          if (this.dataset[camel] !== attrMatch[2]) return false;
        } else if (this.dataset[camel] === undefined) {
          return false;
        }
      }
    }
    return Boolean(classMatch || attrMatches.length > 0 || clean === this.localName);
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const directOnly = selector.trim().startsWith(":scope >");
    const out: FakeElement[] = [];
    const walk = (parent: FakeElement, depth: number) => {
      for (const child of parent.children) {
        if (child.matches(selector)) out.push(child);
        if (!directOnly || depth === 0) {
          if (!directOnly) walk(child, depth + 1);
        }
      }
    };
    walk(this, 0);
    return out;
  }
}

interface RecordedSortable {
  el: FakeElement;
  options: SortableOptions;
  destroyed: boolean;
}

describe("popup-edit pure helpers", () => {
  it("scopes drags strictly to the same section or device group", () => {
    assert.equal(canDropInScope("1", "1"), true);
    assert.equal(canDropInScope("1", "2"), false);
    assert.equal(canDropInScope(undefined, "1"), false);
    assert.equal(canDropInScope("1", undefined), false);
  });

  it("reorders ids by moving draggedId to targetId slot", () => {
    assert.deepEqual(reorderIds(["a", "b", "c", "d"], "a", "c"), ["b", "c", "a", "d"]);
    assert.deepEqual(reorderIds(["a", "b", "c", "d"], "d", "b"), ["a", "d", "b", "c"]);
    assert.deepEqual(reorderIds(["a", "b"], "x", "b"), ["a", "b"]);
  });

  it("keeps the floating wrapper transparent without artificial outlines and lays out Pin Order as chips beside a mini preview", () => {
    const css = popupEditStyles();
    const draggingBlock = css.slice(css.indexOf(".area-card-dragging {"), css.indexOf(".area-card-drag-placeholder {"));
    assert.ok(draggingBlock.includes("outline: none !important;"));
    assert.equal(draggingBlock.includes("var(--primary-color"), false);
    assert.ok(css.includes(".area-card-pin-order-body {"));
    assert.ok(css.includes(".area-card-pin-order-chip {"));
    assert.ok(css.includes(".area-card-pin-order-preview {"));
  });

  it("does not disable pointer events on full-width section card wrappers so pin toggles inside remain clickable", () => {
    const css = popupEditStyles();
    assert.ok(
      css.includes(
        `.${BUBBLE_CARDS_GRID}:not([data-room-columns]) > .card:not([data-edit-draggable="1"]) > :not(.area-card-pin-switch):not(.area-card-pin-menu):not(.area-card-battery-readout):not(.area-card-pin-order-wrap):not(:has(> .area-card-section-card)):not(:has(> .area-card-local-section-card)) {`,
      ),
    );
  });
});

describe("popup-edit DOM behavior", () => {
  const previousDocument = globalThis.document;
  const previousElement = globalThis.Element;
  const previousHTMLElement = globalThis.HTMLElement;
  const sortables: RecordedSortable[] = [];

  before(() => {
    Object.defineProperty(globalThis, "Element", { configurable: true, writable: true, value: FakeElement });
    Object.defineProperty(globalThis, "HTMLElement", { configurable: true, writable: true, value: FakeElement });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: {
        createElement: (tag: string) => new FakeElement(tag),
        createElementNS: (ns: string, tag: string) => new FakeElement(tag, ns),
        createTextNode: (text: string) => new FakeTextNode(text),
      },
    });
    setSortableFactoryForTest((el, options) => {
      const rec: RecordedSortable = {
        el: el as unknown as FakeElement,
        options,
        destroyed: false,
      };
      sortables.push(rec);
      return {
        destroy() {
          rec.destroyed = true;
        },
      } as unknown as Sortable;
    });
  });

  after(() => {
    setSortableFactoryForTest(null);
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: previousDocument });
    Object.defineProperty(globalThis, "Element", { configurable: true, writable: true, value: previousElement });
    Object.defineProperty(globalThis, "HTMLElement", { configurable: true, writable: true, value: previousHTMLElement });
  });

  function makePopupRoot(): { root: FakeElement; popup: FakeElement; grid: FakeElement; header: FakeElement } {
    const root = new FakeElement("div");
    let released = false;
    root.host = {
      releasePopupSlideToClose: () => {
        released = true;
      },
    };
    (root as FakeElement & { released?: () => boolean }).released = () => released;
    const popup = new FakeElement("div");
    popup.className = "bubble-pop-up is-popup-opened";
    const header = new FakeElement("div");
    header.className = "bubble-header-container";
    const grid = new FakeElement("div");
    grid.className = BUBBLE_CARDS_GRID;
    popup.append(header, grid);
    root.append(popup);
    return { root, popup, grid, header };
  }

  function makeEvent(type: string, path: unknown[]): FakeEvent {
    const ev: FakeEvent = {
      type,
      target: path[0],
      defaultPrevented: false,
      propagationStopped: false,
      path,
      preventDefault() {
        ev.defaultPrevented = true;
      },
      stopPropagation() {
        ev.propagationStopped = true;
      },
      composedPath() {
        return path;
      },
    };
    return ev;
  }

  it("renders Pin Order only when editing and always+whenOn >= 2 (excluding background), as draggable chips beside a mini preview", () => {
    const { root, grid } = makePopupRoot();
    const firstCard = new FakeElement("div");
    firstCard.className = "card";
    grid.append(firstCard);

    const popupCards = [
      { type: "custom:area-card-mushroom-light-card", entity: "light.a", show_brightness_control: true, grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "media_player.tv", grid_options: { columns: 6 } },
      { type: "picture-entity", entity: "camera.front", grid_options: { columns: 12 } },
    ];
    const hass: ClassifierHass = {
      states: {
        "light.a": { state: "on", attributes: { friendly_name: "Living Room Corner Lamp" } },
        "media_player.tv": { state: "off", attributes: { friendly_name: "Living Room TV" } },
        "camera.front": { state: "idle", attributes: {} },
      },
    };

    const twoPins: AreaPins = { always: ["light.a"], whenOn: ["media_player.tv"], background: ["camera.front"] };
    syncPinOrderSection(root, { editing: false, pins: twoPins, popupCards, hass, roomName: "Living Room", onReorderPins: () => {} });
    assert.equal(grid.querySelector(".area-card-pin-order-section"), null);

    const onePinAndBg: AreaPins = { always: ["light.a"], whenOn: [], background: ["camera.front"] };
    syncPinOrderSection(root, { editing: true, pins: onePinAndBg, popupCards, hass, roomName: "Living Room", onReorderPins: () => {} });
    assert.equal(grid.querySelector(".area-card-pin-order-section"), null);

    syncPinOrderSection(root, {
      editing: true,
      pins: twoPins,
      popupCards,
      hass,
      roomName: "Living Room",
      buttonConfig: { type: "custom:area-card-bubble", card_type: "button", name: "Living Room" },
      onReorderPins: () => {},
    });
    const section = grid.firstElementChild;
    assert.ok(section?.classList.contains("area-card-pin-order-section"));

    // Left drag-list uses simple chips (no hui-card inside the drag-list)
    const list = section.querySelector(".area-card-pin-order-list")!;
    assert.equal(list.querySelector("hui-card"), null);
    const chips = list.querySelectorAll(".area-card-pin-order-chip");
    assert.equal(chips.length, 2);
    assert.equal(chips[0].querySelector(".area-card-pin-order-chip-label")?.textContent, "Corner Lamp");
    assert.equal(chips[1].querySelector(".area-card-pin-order-chip-label")?.textContent, "TV");
    assert.equal(chips[1].dataset.pinWhenOnOff, "1");
    assert.equal(chips[1].querySelector(".area-card-pin-order-badge")?.textContent, "While on");

    // Right preview renders the actual Bubble button + live hui-card pinned rows
    const preview = section.querySelector(".area-card-pin-order-preview")!;
    assert.ok(preview);
    assert.ok(preview.querySelector(".area-card-pin-order-preview-button")?.firstElementChild);
    const rows = preview.querySelectorAll(".area-card-pin-order-preview-row");
    assert.equal(rows.length, 1);
    const previewCards = rows[0].querySelectorAll(".area-card-pin-order-preview-card");
    assert.equal(previewCards.length, 2);
    assert.ok(previewCards[0].querySelector("hui-card"));
    assert.equal(previewCards[0].dataset.previewWidth, "half");
    assert.equal(previewCards[0].style.width, "50%");
    assert.ok(previewCards[1].querySelector("hui-card"));
    assert.equal(previewCards[1].dataset.previewWidth, "half");
    assert.equal(previewCards[1].dataset.pinWhenOnOff, "1");
    assert.equal(previewCards[1].querySelector(".area-card-pin-order-preview-badge")?.textContent, "While on");
  });

  it("marks draggable entity rows per section/group scope, configures SortableJS without drag handles, and enforces scope onMove", () => {
    const { root, grid } = makePopupRoot();
    const makeCell = (cfg: Record<string, unknown>) => {
      const cell = new FakeElement("div");
      cell.className = "card";
      const inner = new FakeElement("hui-card");
      inner.config = cfg;
      cell.append(inner);
      return cell;
    };

    const statusTitle = makeCell({ type: "custom:area-card-section-title", title: "Status" });
    const chips = makeCell({ type: "custom:area-card-mushroom-chips-card", chips: [] });
    const lightsTitle = makeCell({ type: "custom:area-card-section-title", title: "Lights" });
    const light1 = makeCell({ type: "custom:area-card-mushroom-entity-card", entity: "light.a" });
    const light2 = makeCell({ type: "custom:area-card-mushroom-entity-card", entity: "light.b" });
    const switchesTitle = makeCell({ type: "custom:area-card-section-title", title: "Switches" });
    const switch1 = makeCell({ type: "custom:area-card-mushroom-entity-card", entity: "switch.1" });
    grid.append(statusTitle, chips, lightsTitle, light1, light2, switchesTitle, switch1);

    let committed: { draggedId: string; scopeIds: string[] } | null = null;
    syncSectionDragOrder(root, {
      editing: true,
      onReorderScope: (draggedId, scopeIds) => {
        committed = { draggedId, scopeIds };
      },
    });
    assert.equal(statusTitle.dataset.editDraggable, undefined);
    assert.equal(chips.dataset.editDraggable, undefined);
    assert.equal(lightsTitle.dataset.editDraggable, undefined);
    assert.equal(light1.dataset.editDraggable, "1");
    assert.equal(light2.dataset.editDraggable, "1");
    assert.equal(light1.dataset.editScope, light2.dataset.editScope);
    assert.equal(switch1.dataset.editDraggable, "1");
    assert.notEqual(light1.dataset.editScope, switch1.dataset.editScope);
    assert.equal(light1.querySelector(".area-card-drag-handle"), null);

    const gridSortable = sortables.find((s) => s.el === grid && !s.destroyed);
    assert.ok(gridSortable);
    assert.equal(gridSortable.options.handle, undefined);
    assert.equal(gridSortable.options.swapThreshold, 0.85);

    // Same scope allowed; cross-scope rejected
    assert.equal(
      gridSortable.options.onMove?.(
        { dragged: light1 as unknown as HTMLElement, related: light2 as unknown as HTMLElement } as MoveEvent,
        new Event("move"),
      ),
      true,
    );
    assert.equal(
      gridSortable.options.onMove?.(
        { dragged: light1 as unknown as HTMLElement, related: switch1 as unknown as HTMLElement } as MoveEvent,
        new Event("move"),
      ),
      false,
    );

    // Reorder within scope commits
    gridSortable.options.onStart?.({ item: light1 as unknown as HTMLElement } as SortableEvent);
    assert.equal(isPopupDragActive(root), true);
    grid.insertBefore(light2, light1);
    gridSortable.options.onEnd?.({ item: light1 as unknown as HTMLElement } as SortableEvent);
    assert.equal(isPopupDragActive(root), false);
    assert.deepEqual(committed, { draggedId: "light.a", scopeIds: ["light.b", "light.a"] });

    syncSectionDragOrder(root, { editing: false, onReorderScope: () => {} });
    assert.equal(light1.dataset.editDraggable, undefined);
    assert.equal(gridSortable.destroyed, true);
  });

  it("blocks card tap/hold actions and Bubble swipe-to-close only while editing, while keeping pin switches and header working", () => {
    const { root, popup, grid, header } = makePopupRoot();
    const card = new FakeElement("div");
    card.className = "card";
    const pinSwitch = new FakeElement("div");
    pinSwitch.className = "area-card-pin-switch";
    card.append(pinSwitch);
    grid.append(card);

    syncPopupEditGuards(root, true);

    const touchEv = makeEvent("touchstart", [card, grid, popup, root]);
    root.dispatchCapture(touchEv);
    assert.equal(touchEv.propagationStopped, true);

    const clickEv = makeEvent("click", [card, grid, popup, root]);
    root.dispatchCapture(clickEv);
    assert.equal(clickEv.defaultPrevented, true);
    assert.equal(clickEv.propagationStopped, true);

    const hassActionEv = makeEvent("hass-action", [card, grid, popup, root]);
    root.dispatchCapture(hassActionEv);
    assert.equal(hassActionEv.defaultPrevented, true);

    const pinClick = makeEvent("click", [pinSwitch, card, grid, popup, root]);
    root.dispatchCapture(pinClick);
    assert.equal(pinClick.defaultPrevented, false);
    assert.equal(pinClick.propagationStopped, false);

    const headerClick = makeEvent("click", [header, popup, root]);
    root.dispatchCapture(headerClick);
    assert.equal(headerClick.defaultPrevented, false);

    syncPopupEditGuards(root, false);
    const normalTouch = makeEvent("touchstart", [card, grid, popup, root]);
    root.dispatchCapture(normalTouch);
    assert.equal(normalTouch.propagationStopped, false);

    const normalClick = makeEvent("click", [card, grid, popup, root]);
    root.dispatchCapture(normalClick);
    assert.equal(normalClick.defaultPrevented, false);
  });

  it("produces zero DOM childList mutations on repeat sync calls (prevents MutationObserver feedback loop)", () => {
    const { root, grid } = makePopupRoot();
    const makeCell = (cfg: Record<string, unknown>) => {
      const cell = new FakeElement("div");
      cell.className = "card";
      const inner = new FakeElement("hui-card");
      inner.config = cfg;
      cell.append(inner);
      return cell;
    };

    const title = makeCell({ type: "custom:area-card-section-title", title: "Lights" });
    const light1 = makeCell({ type: "custom:area-card-mushroom-entity-card", entity: "light.a", grid_options: { columns: 6 } });
    const light2 = makeCell({ type: "custom:area-card-mushroom-entity-card", entity: "light.b", grid_options: { columns: 6 } });
    grid.append(title, light1, light2);

    const popupCards = [
      { type: "custom:area-card-mushroom-entity-card", entity: "light.a", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "light.b", grid_options: { columns: 6 } },
    ];
    const pins: AreaPins = { always: ["light.a"], whenOn: ["light.b"], background: [] };
    const hass: ClassifierHass = {
      states: {
        "light.a": { state: "on", attributes: {} },
        "light.b": { state: "off", attributes: {} },
      },
    };

    const runAll = () => {
      syncPopupEditGuards(root, true);
      syncPinOrderSection(root, { editing: true, pins, popupCards, hass, onReorderPins: () => {} });
      syncSectionDragOrder(root, { editing: true, onReorderScope: () => {} });
    };

    runAll();

    let mutations = 0;
    const attachObserver = (el: FakeElement) => {
      el.onMutate = () => {
        mutations += 1;
      };
      for (const child of el.children) attachObserver(child);
    };
    attachObserver(root);

    runAll();
    runAll();
    assert.equal(mutations, 0);
  });

  it("renders Card Background selector above Pin Order, highlights active choice, and allows clicks in edit mode", () => {
    const { root, popup, grid } = makePopupRoot();
    const popupCards = [
      { type: "custom:area-card-mushroom-entity-card", entity: "light.a", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "light.b", grid_options: { columns: 6 } },
    ];
    const hass: ClassifierHass = {
      states: {
        "light.a": { state: "on", attributes: {} },
        "light.b": { state: "on", attributes: {} },
        "media_player.kitchen": { state: "playing", attributes: { friendly_name: "Kitchen Speaker" } },
        "camera.front": { state: "idle", attributes: { friendly_name: "Kitchen Front" } },
      },
    };
    const pins: AreaPins = { always: ["light.a", "light.b"], whenOn: [], background: [] };

    const choices = cardBackgroundOptions({
      areaPicture: "/local/kitchen.jpg",
      cameras: ["camera.front"],
      mediaPlayers: ["media_player.kitchen"],
      states: hass.states,
      roomName: "Kitchen",
    });
    assert.deepEqual(choices, [
      { label: "Light tint (default)", mode: { mode: "light-tint" } },
      { label: "Area picture", mode: { mode: "area-picture" } },
      { label: "Media: Speaker", mode: { mode: "media-artwork", entityId: "media_player.kitchen" } },
      { label: "Camera: Front", mode: { mode: "camera", entityId: "camera.front" } },
    ]);

    const withoutMedia = cardBackgroundOptions({
      areaPicture: "/local/kitchen.jpg",
      cameras: ["camera.front"],
      mediaPlayers: [],
      states: hass.states,
      roomName: "Kitchen",
    });
    assert.deepEqual(withoutMedia, [
      { label: "Light tint (default)", mode: { mode: "light-tint" } },
      { label: "Area picture", mode: { mode: "area-picture" } },
      { label: "Camera: Front", mode: { mode: "camera", entityId: "camera.front" } },
    ]);

    let selected: AreaBackgroundMode | null = null;
    syncPopupEditGuards(root, true);
    syncCardBackgroundSection(root, {
      editing: true,
      current: { mode: "area-picture" },
      areaPicture: "/local/kitchen.jpg",
      cameras: ["camera.front"],
      states: hass.states,
      roomName: "Kitchen",
      onSelect: (mode) => {
        selected = mode;
      },
    });
    syncPinOrderSection(root, { editing: true, pins, popupCards, hass, onReorderPins: () => {} });

    const bgSection = grid.firstElementChild;
    assert.ok(bgSection?.classList.contains("area-card-bg-section"));
    assert.ok(grid.children[1]?.classList.contains("area-card-pin-order-section"));

    const buttons = bgSection.querySelectorAll(".area-card-bg-option");
    assert.equal(buttons.length, 3);
    assert.equal(buttons[0].classList.contains("is-active"), false);
    assert.equal(buttons[1].classList.contains("is-active"), true);
    assert.equal(buttons[1].getAttribute("aria-pressed"), "true");

    const clickEv = makeEvent("click", [buttons[2], bgSection, grid, popup, root]);
    root.dispatchCapture(clickEv);
    assert.equal(clickEv.defaultPrevented, false);
    buttons[2].dispatchEvent(clickEv);
    assert.deepEqual(selected, { mode: "camera", entityId: "camera.front" });

    syncCardBackgroundSection(root, {
      editing: false,
      current: { mode: "light-tint" },
      areaPicture: null,
      cameras: [],
      onSelect: () => {},
    });
    assert.equal(grid.querySelector(".area-card-bg-section"), null);
  });

  it("mirrors shadow DOM and slot attributes into Sortable.ghost so dragged cards look natural", () => {
    const { root, grid } = makePopupRoot();
    const cellA = new FakeElement("div");
    cellA.className = "card";
    const huiCard = new FakeElement("hui-card");
    huiCard.config = { type: "custom:area-card-mushroom-entity-card", entity: "light.a" };
    cellA.append(huiCard);
    const cellB = new FakeElement("div");
    cellB.className = "card";
    const huiCardB = new FakeElement("hui-card");
    huiCardB.config = { type: "custom:area-card-mushroom-entity-card", entity: "light.b" };
    cellB.append(huiCardB);
    grid.append(cellA, cellB);

    syncSectionDragOrder(root, { editing: true, onReorderScope: () => {} });

    const cardSr = huiCard.attachShadow();
    const mush = new FakeElement("area-card-mushroom-template-card");
    const mushSr = mush.attachShadow();
    const haCard = new FakeElement("ha-card");
    haCard.attachShadow().append(new FakeElement("slot"));
    const stateItem = new FakeElement("area-card-mushroom-state-item");
    const iconSlot = new FakeElement("area-card-mushroom-shape-icon");
    iconSlot.setAttribute("slot", "icon");
    iconSlot.attachShadow();
    const infoSlot = new FakeElement("area-card-mushroom-state-info");
    infoSlot.setAttribute("slot", "info");
    const infoSr = infoSlot.attachShadow();
    const label = new FakeElement("span");
    label.append(new FakeTextNode("Corner Lamp"));
    infoSr.append(label);
    stateItem.append(iconSlot, infoSlot);
    haCard.append(stateItem);
    mushSr.append(haCard);
    cardSr.append(mush);

    const fakeGhost = new FakeElement("div");
    const prevGhost = Sortable.ghost;
    (Sortable as unknown as { ghost: unknown }).ghost = fakeGhost;
    try {
      const gridSortable = sortables.find((s) => s.el === grid && !s.destroyed)!;
      gridSortable.options.onStart?.({ item: cellA as unknown as HTMLElement } as SortableEvent);
      gridSortable.options.onEnd?.({ item: cellA as unknown as HTMLElement, to: grid as unknown as HTMLElement } as SortableEvent);
    } finally {
      (Sortable as unknown as { ghost: unknown }).ghost = prevGhost;
    }

    assert.equal(fakeGhost.style.opacity, "1");
    assert.equal(fakeGhost.style["max-width"], "none");
    const mirroredHui = fakeGhost.children[0];
    assert.ok(mirroredHui?.shadowRoot);
    const mirroredMush = mirroredHui.shadowRoot.children[0];
    assert.ok(mirroredMush?.shadowRoot);
    const mirroredHaCard = mirroredMush.shadowRoot.children[0];
    assert.equal(mirroredHaCard.style["border-radius"], "12px");
    const mirroredStateItem = mirroredHaCard.children[0];
    assert.equal(mirroredStateItem.children[0]?.getAttribute("slot"), "icon");
    assert.equal(mirroredStateItem.children[1]?.getAttribute("slot"), "info");
    assert.equal(
      (mirroredStateItem.children[1]?.shadowRoot?.children[0]?.childNodes[0] as FakeTextNode | undefined)?.textContent,
      "Corner Lamp",
    );
  });

  it("reorders chips vertically, live-updates the miniature layout preview during drag, and toggles full-row solo mode", () => {
    const { root, grid } = makePopupRoot();
    const popupCards = [
      { type: "custom:area-card-mushroom-entity-card", entity: "light.corner", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "light.work", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "media_player.tv", grid_options: { columns: 12 } },
    ];
    const hass: ClassifierHass = {
      states: {
        "light.corner": { state: "on", attributes: { friendly_name: "Corner Lamp" } },
        "light.work": { state: "on", attributes: { friendly_name: "Work Lamp" } },
        "media_player.tv": { state: "on", attributes: { friendly_name: "TV" } },
      },
    };
    const pins: AreaPins = {
      always: ["light.corner", "light.work", "media_player.tv"],
      whenOn: [],
      background: [],
    };

    const commits: Array<{ order: string[]; solo: string[] }> = [];
    syncPinOrderSection(root, {
      editing: true,
      pins,
      popupCards,
      hass,
      roomName: "Office",
      onReorderPins: (order, solo) => {
        commits.push({ order, solo });
      },
    });

    const section = grid.querySelector(".area-card-pin-order-section")!;
    const list = section.querySelector(".area-card-pin-order-list")!;
    const preview = section.querySelector(".area-card-pin-order-preview")!;
    const listSortable = sortables.find((s) => s.el === list && !s.destroyed)!;
    assert.ok(listSortable);
    assert.equal(listSortable.options.direction, "vertical");
    assert.equal(listSortable.options.draggable, ".area-card-pin-order-chip");

    const [chipCorner, chipWork, chipTv] = list.children;
    // Initial mini preview: row 0 = [corner (half), work (half)], row 1 = [tv (full)]
    let previewRows = preview.querySelectorAll(".area-card-pin-order-preview-row");
    assert.equal(previewRows.length, 2);
    assert.deepEqual(
      previewRows[0].querySelectorAll(".area-card-pin-order-preview-card").map((el) => el.dataset.previewEntity),
      ["light.corner", "light.work"],
    );
    assert.deepEqual(
      previewRows[1].querySelectorAll(".area-card-pin-order-preview-card").map((el) => el.dataset.previewEntity),
      ["media_player.tv"],
    );

    // 1. Drag TV to the top: onStart highlights it, onChange live-updates preview, onEnd commits
    listSortable.options.onStart?.({ item: chipTv as unknown as HTMLElement } as SortableEvent);
    assert.equal(section.classList.contains("is-dragging"), true);
    assert.equal(
      preview.querySelector('[data-preview-entity="media_player.tv"]')?.classList.contains("is-active-drag"),
      true,
    );

    list.insertBefore(chipTv, chipCorner);
    listSortable.options.onChange?.({ item: chipTv as unknown as HTMLElement } as SortableEvent);
    previewRows = preview.querySelectorAll(".area-card-pin-order-preview-row");
    assert.deepEqual(
      previewRows[0].querySelectorAll(".area-card-pin-order-preview-card").map((el) => el.dataset.previewEntity),
      ["media_player.tv"],
    );
    assert.deepEqual(
      previewRows[1].querySelectorAll(".area-card-pin-order-preview-card").map((el) => el.dataset.previewEntity),
      ["light.corner", "light.work"],
    );

    listSortable.options.onEnd?.({ item: chipTv as unknown as HTMLElement, to: list as unknown as HTMLElement } as SortableEvent);
    assert.equal(section.classList.contains("is-dragging"), false);
    assert.equal(
      preview.querySelector('[data-preview-entity="media_player.tv"]')?.classList.contains("is-active-drag"),
      false,
    );
    assert.deepEqual(commits.at(-1), {
      order: ["media_player.tv", "light.corner", "light.work"],
      solo: [],
    });

    // 2. Toggle solo on Corner Lamp via chip's row-width button -> splits into 3 rows
    assert.equal(chipTv.querySelector(".area-card-pin-order-solo"), null);
    const cornerSoloBtn = chipCorner.querySelector(".area-card-pin-order-solo")!;
    assert.ok(cornerSoloBtn);
    cornerSoloBtn.dispatchEvent(makeEvent("click", [cornerSoloBtn, chipCorner, list, section, grid, root]));
    assert.equal(cornerSoloBtn.classList.contains("is-solo"), true);
    assert.deepEqual(commits.at(-1), {
      order: ["media_player.tv", "light.corner", "light.work"],
      solo: ["light.corner"],
    });
    previewRows = preview.querySelectorAll(".area-card-pin-order-preview-row");
    assert.equal(previewRows.length, 3);
    assert.equal(
      previewRows[1].querySelector(".area-card-pin-order-preview-card")?.dataset.previewWidth,
      "expanded-full",
    );
    assert.equal(
      previewRows[2].querySelector(".area-card-pin-order-preview-card")?.dataset.previewWidth,
      "expanded-full",
    );

    // 3. Toggle solo off again -> re-pairs Corner + Work on one row
    cornerSoloBtn.dispatchEvent(makeEvent("click", [cornerSoloBtn, chipCorner, list, section, grid, root]));
    assert.equal(cornerSoloBtn.classList.contains("is-solo"), false);
    assert.deepEqual(commits.at(-1), {
      order: ["media_player.tv", "light.corner", "light.work"],
      solo: [],
    });
    previewRows = preview.querySelectorAll(".area-card-pin-order-preview-row");
    assert.equal(previewRows.length, 2);
  });

  it("still commits Pin Order drag changes when stored pins include stale entities absent from popupCards", () => {
    const { root, grid } = makePopupRoot();
    const popupCards = [
      { type: "custom:area-card-mushroom-entity-card", entity: "light.a", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "light.b", grid_options: { columns: 6 } },
    ];
    const hass: ClassifierHass = {
      states: {
        "light.a": { state: "on", attributes: { friendly_name: "Lamp A" } },
        "light.b": { state: "on", attributes: { friendly_name: "Lamp B" } },
      },
    };
    const pins: AreaPins = {
      always: ["light.a", "light.b", "assist_satellite.removed"],
      whenOn: ["media_player.removed"],
      background: [],
    };
    const commits: Array<{ order: string[]; solo: string[] }> = [];
    syncPinOrderSection(root, {
      editing: true,
      pins,
      popupCards,
      hass,
      onReorderPins: (order, solo) => commits.push({ order, solo }),
    });

    const list = grid.querySelector(".area-card-pin-order-list")!;
    const listSortable = sortables.find((s) => s.el === list && !s.destroyed)!;
    const [chipA, chipB] = list.children;
    listSortable.options.onStart?.({ item: chipB as unknown as HTMLElement } as SortableEvent);
    list.insertBefore(chipB, chipA);
    listSortable.options.onEnd?.({ item: chipB as unknown as HTMLElement, to: list as unknown as HTMLElement } as SortableEvent);

    assert.deepEqual(commits, [{ order: ["light.b", "light.a"], solo: [] }]);
  });

  const sampleThermostatCards: ThermostatCardOption[] = [
    {
      label: "Mushroom Climate (default)",
      choice: { mode: "default" },
      tier: "recommended",
      matchKind: "default",
    },
    {
      label: "Temperate",
      description: "One comfort range per zone",
      choice: { mode: "card", type: "custom:temperate-card", entityShape: "entities-object", label: "Temperate" },
      tier: "recommended",
      matchKind: "custom-climate-stub",
    },
    {
      label: "Thermostat",
      choice: { mode: "card", type: "thermostat", label: "Thermostat" },
      tier: "recommended",
      matchKind: "builtin-climate",
    },
    {
      label: "Tile",
      choice: { mode: "card", type: "tile", label: "Tile" },
      tier: "compatible",
      matchKind: "builtin-generic",
    },
    {
      label: "Entity",
      choice: { mode: "card", type: "entity", label: "Entity" },
      tier: "compatible",
      matchKind: "builtin-generic",
    },
  ];

  it("syncThermostatCardSection hides without thermostats and shows strongest hits first with More cards toggle", () => {
    const root = new FakeElement("div");
    const grid = new FakeElement("div");
    grid.className = BUBBLE_CARDS_GRID;
    root.append(grid);

    const picked: ThermostatCardChoice[] = [];
    syncCardBackgroundSection(root as unknown as ParentNode, {
      editing: true,
      current: { mode: "light-tint" },
      areaPicture: null,
      cameras: [],
      onSelect: () => undefined,
    });

    // No thermostats in area -> section is omitted
    syncThermostatCardSection(root as unknown as ParentNode, {
      editing: true,
      hasThermostats: false,
      current: { mode: "default" },
      cards: sampleThermostatCards,
      onSelect: (choice) => picked.push(choice),
    });
    assert.equal(grid.querySelector(".area-card-thermostat-section"), null);

    // With thermostats -> renders right after Card Background
    syncThermostatCardSection(root as unknown as ParentNode, {
      editing: true,
      hasThermostats: true,
      current: { mode: "default" },
      cards: sampleThermostatCards,
      onSelect: (choice) => picked.push(choice),
    });
    const section = grid.querySelector(".area-card-thermostat-section")!;
    assert.ok(section);
    assert.equal(grid.children[0].classList.contains("area-card-bg-section"), true);
    assert.equal(grid.children[1], section);

    const primaryList = section.querySelector(".area-card-thermostat-options")!;
    const primaryButtons = primaryList.children.filter((el) => el.classList.contains("area-card-thermostat-option"));
    assert.deepEqual(
      primaryButtons.map((b) => b.textContent),
      ["Mushroom Climate (default)", "Temperate", "Thermostat"],
    );
    assert.equal(primaryButtons[0].dataset.active, "1");
    assert.equal(section.querySelector(".area-card-thermostat-more-wrap"), null);

    // Clicking Temperate selects it
    primaryButtons[1].dispatchEvent(makeEvent("click", [primaryButtons[1], section, grid, root]));
    assert.deepEqual(picked, [
      { mode: "card", type: "custom:temperate-card", entityShape: "entities-object", label: "Temperate" },
    ]);

    // Clicking More cards expands the loose compatible tier
    const moreBtn = primaryList.querySelector(".area-card-thermostat-more")!;
    assert.ok(moreBtn);
    assert.equal(moreBtn.getAttribute("aria-expanded"), "false");
    moreBtn.dispatchEvent(makeEvent("click", [moreBtn, section, grid, root]));
    assert.equal(moreBtn.getAttribute("aria-expanded"), "true");
    const moreWrap = section.querySelector(".area-card-thermostat-more-wrap")!;
    assert.ok(moreWrap);
    const moreButtons = moreWrap.querySelector(".area-card-thermostat-more-options")!.children;
    assert.deepEqual(
      moreButtons.map((b) => b.textContent),
      ["Tile", "Entity"],
    );

    // Clicking a compatible option selects it
    moreButtons[0].dispatchEvent(makeEvent("click", [moreButtons[0], moreWrap, section, grid, root]));
    assert.deepEqual(picked.at(-1), { mode: "card", type: "tile", label: "Tile" });

    // Edit guards allow clicking thermostat options and More toggle inside edit mode
    syncPopupEditGuards(root as unknown as ParentNode, true);
    const guardEvent = makeEvent("click", [primaryButtons[1], section, grid, root]);
    root.dispatchEvent(guardEvent);
    assert.equal(guardEvent.defaultPrevented, false);

    // Closing edit mode removes the section
    syncThermostatCardSection(root as unknown as ParentNode, {
      editing: false,
      hasThermostats: true,
      current: { mode: "default" },
      cards: sampleThermostatCards,
      onSelect: (choice) => picked.push(choice),
    });
    assert.equal(grid.querySelector(".area-card-thermostat-section"), null);
  });

  it("syncThermostatCardSection auto-expands More cards when a compatible card is active and preserves unknown saved choices", () => {
    const root = new FakeElement("div");
    const grid = new FakeElement("div");
    grid.className = BUBBLE_CARDS_GRID;
    root.append(grid);

    syncThermostatCardSection(root as unknown as ParentNode, {
      editing: true,
      hasThermostats: true,
      current: { mode: "card", type: "tile", label: "Tile" },
      cards: sampleThermostatCards,
      onSelect: () => undefined,
    });
    const section = grid.querySelector(".area-card-thermostat-section")!;
    const moreWrap = section.querySelector(".area-card-thermostat-more-wrap");
    assert.ok(moreWrap);
    const tileBtn = moreWrap.querySelector(".area-card-thermostat-more-options")!.children[0];
    assert.equal(tileBtn.dataset.active, "1");

    // Clicking Fewer cards collapses it even while Tile is selected
    const moreBtn = section.querySelector(".area-card-thermostat-more")!;
    moreBtn.dispatchEvent(makeEvent("click", [moreBtn, section, grid, root]));
    assert.equal(section.querySelector(".area-card-thermostat-more-wrap"), null);

    // Unknown saved choice stays visible as active pill so the user can switch back
    syncThermostatCardSection(root as unknown as ParentNode, {
      editing: true,
      hasThermostats: true,
      current: { mode: "card", type: "custom:uninstalled-thermostat", label: "My Old Thermostat" },
      cards: sampleThermostatCards,
      onSelect: () => undefined,
    });
    const primaryButtons = section
      .querySelector(".area-card-thermostat-options")!
      .children.filter((el) => el.classList.contains("area-card-thermostat-option"));
    const fallback = primaryButtons.find((b) => b.textContent === "My Old Thermostat");
    assert.ok(fallback);
    assert.equal(fallback.dataset.active, "1");
  });

  it("shows a disabled While on badge on Always-pinned chips, an active badge on While-on chips, and toggles between them on click", () => {
    const { root, popup, grid } = makePopupRoot();
    const popupCards = [
      { type: "custom:area-card-mushroom-entity-card", entity: "light.a", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "media_player.tv", grid_options: { columns: 6 } },
      { type: "custom:area-card-mushroom-entity-card", entity: "switch.fan", grid_options: { columns: 6 } },
    ];
    const hass: ClassifierHass = {
      states: {
        "light.a": { state: "off", attributes: { friendly_name: "Corner Lamp" } },
        "media_player.tv": { state: "off", attributes: { friendly_name: "TV" } },
        "switch.fan": { state: "on", attributes: { friendly_name: "Fan" } },
      },
    };
    const pins: AreaPins = {
      always: ["light.a"],
      whenOn: ["media_player.tv", "switch.fan"],
      background: [],
    };
    const toggled: Array<{ entityId: string; nextMode: "always" | "when-on" }> = [];

    syncPopupEditGuards(root, true);
    syncPinOrderSection(root, {
      editing: true,
      pins,
      popupCards,
      hass,
      onReorderPins: () => {},
      onTogglePinMode: (entityId, nextMode) => {
        toggled.push({ entityId, nextMode });
      },
    });

    const section = grid.querySelector(".area-card-pin-order-section")!;
    const list = section.querySelector(".area-card-pin-order-list")!;
    const preview = section.querySelector(".area-card-pin-order-preview")!;
    const listSortable = sortables.find((s) => s.el === list && !s.destroyed)!;
    assert.ok(String(listSortable.options.filter).includes(".area-card-pin-order-badge"));

    const [chipLight, chipTv, chipFan] = list.querySelectorAll(".area-card-pin-order-chip");
    const badgeLight = chipLight.querySelector(".area-card-pin-order-badge")!;
    const badgeTv = chipTv.querySelector(".area-card-pin-order-badge")!;
    const badgeFan = chipFan.querySelector(".area-card-pin-order-badge")!;

    // Always chip shows disabled badge
    assert.equal(badgeLight.localName, "button");
    assert.equal(badgeLight.textContent, "While on");
    assert.equal(badgeLight.classList.contains("is-disabled"), true);
    assert.equal(badgeLight.classList.contains("is-active"), false);
    assert.equal(badgeLight.getAttribute("aria-pressed"), "false");
    assert.equal(badgeLight.dataset.pinMode, "always");
    assert.equal(chipLight.dataset.pinWhenOnOff, undefined);

    // While-on chip (currently off) shows active badge + dimmed chip
    assert.equal(badgeTv.textContent, "While on");
    assert.equal(badgeTv.classList.contains("is-active"), true);
    assert.equal(badgeTv.classList.contains("is-disabled"), false);
    assert.equal(badgeTv.getAttribute("aria-pressed"), "true");
    assert.equal(badgeTv.dataset.pinMode, "when-on");
    assert.equal(chipTv.dataset.pinWhenOnOff, "1");

    // While-on chip (currently on) still shows active badge, without dimmed chip
    assert.equal(badgeFan.textContent, "While on");
    assert.equal(badgeFan.classList.contains("is-active"), true);
    assert.equal(badgeFan.classList.contains("is-disabled"), false);
    assert.equal(badgeFan.getAttribute("aria-pressed"), "true");
    assert.equal(chipFan.dataset.pinWhenOnOff, undefined);

    // Edit guards allow clicking the badge
    const lightClick = makeEvent("click", [badgeLight, chipLight, list, section, grid, popup, root]);
    root.dispatchCapture(lightClick);
    assert.equal(lightClick.defaultPrevented, false);
    badgeLight.dispatchEvent(lightClick);

    // Clicking disabled badge toggles Always -> While on
    assert.deepEqual(toggled.at(-1), { entityId: "light.a", nextMode: "when-on" });
    assert.equal(badgeLight.classList.contains("is-active"), true);
    assert.equal(badgeLight.classList.contains("is-disabled"), false);
    assert.equal(badgeLight.getAttribute("aria-pressed"), "true");
    assert.equal(chipLight.dataset.pinWhenOnOff, "1");
    const previewLight = preview.querySelector('[data-preview-entity="light.a"]')!;
    assert.equal(previewLight.dataset.pinWhenOnOff, "1");
    assert.equal(previewLight.querySelector(".area-card-pin-order-preview-badge")?.textContent, "While on");

    // Clicking active badge toggles While on -> Always
    const tvClick = makeEvent("click", [badgeTv, chipTv, list, section, grid, popup, root]);
    root.dispatchCapture(tvClick);
    assert.equal(tvClick.defaultPrevented, false);
    badgeTv.dispatchEvent(tvClick);

    assert.deepEqual(toggled.at(-1), { entityId: "media_player.tv", nextMode: "always" });
    assert.equal(badgeTv.classList.contains("is-disabled"), true);
    assert.equal(badgeTv.classList.contains("is-active"), false);
    assert.equal(badgeTv.getAttribute("aria-pressed"), "false");
    assert.equal(chipTv.dataset.pinWhenOnOff, undefined);
    const previewTv = preview.querySelector('[data-preview-entity="media_player.tv"]')!;
    assert.equal(previewTv.dataset.pinWhenOnOff, undefined);
    assert.equal(previewTv.querySelector(".area-card-pin-order-preview-badge"), null);
  });
});
