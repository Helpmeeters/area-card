import Sortable, { type Options as SortableOptions } from "sortablejs";
import { CAMERA_ROW_TAG } from "./camera-detections";
import { areaBackgroundEqual, type AreaBackgroundMode } from "./background-mode";
import { stripRoomName } from "./names";
import { entityPinActive } from "./pin-visibility";
import {
  layoutPinnedCards,
  pinEntityId,
  pinMode,
  pinnedEdgeRadius,
  pinnedOrder,
  pinnedRowsSideBySide,
  pinnedSideBySideGridStyles,
  pinnedSideBySideHostStyles,
  pinnedSideBySideStyles,
  selectPinnedCards,
  type AreaPins,
  type PinnedEdge,
  type PinnedLayoutWidth,
} from "./pinned-entities";
import type { ClassifierHass, EntityState } from "./sections";
import { BUBBLE_CARDS_GRID, BUBBLE_ELEMENT, popupSectionGrids, SECTION_GRID_CLASS } from "./tags";
import {
  fallbackLabelForChoice,
  thermostatCardEqual,
  thermostatChoiceKey,
  type ThermostatCardChoice,
  type ThermostatCardOption,
} from "./thermostat-card";

const EDIT_STYLE_ID = "area-card-pin-edit-style";
const BG_SECTION_CLASS = "area-card-bg-section";
const THERMOSTAT_SECTION_CLASS = "area-card-thermostat-section";
const PIN_ORDER_CLASS = "area-card-pin-order-section";
const SECTION_TITLE_TYPE = "custom:area-card-section-title";

interface PinnedCardElement extends HTMLElement {
  hass?: ClassifierHass;
  config?: Record<string, unknown>;
  load?: () => void;
}

interface PreviewBubbleElement extends HTMLElement {
  hass?: ClassifierHass;
  setConfig?: (config: Record<string, unknown>) => void;
}

interface GuardState {
  editing: boolean;
}

type SortableFactory = (el: HTMLElement, options: SortableOptions) => Sortable;

let sortableFactory: SortableFactory = (el, options) => Sortable.create(el, options);

/** Override the SortableJS factory in unit tests; pass `null` to restore `Sortable.create`. */
export function setSortableFactoryForTest(factory: SortableFactory | null): void {
  sortableFactory = factory ?? ((el, options) => Sortable.create(el, options));
}

const guardStates = new WeakMap<ParentNode, GuardState>();
const activeDragGrids = new Set<HTMLElement>();
const sectionSortables = new WeakMap<HTMLElement, Sortable>();
const pinOrderSortables = new WeakMap<HTMLElement, Sortable>();
const previewConfigKeys = new WeakMap<HTMLElement, string>();
const previewButtonKeys = new WeakMap<HTMLElement, string>();

export function isPopupDragActive(root: ParentNode): boolean {
  const grid = root.querySelector(`.${BUBBLE_CARDS_GRID}`);
  return grid instanceof HTMLElement && activeDragGrids.has(grid);
}

export function popupEditStyles(): string {
  return [
    `.${SECTION_GRID_CLASS} > .card[data-edit-draggable="1"],`,
    `.${BUBBLE_CARDS_GRID} > .card[data-edit-draggable="1"] {`,
    "  cursor: grab;",
    "  user-select: none;",
    "  -webkit-user-select: none;",
    "  position: relative;",
    "}",
    `.${SECTION_GRID_CLASS} > .card[data-edit-draggable="1"] > :not(.area-card-pin-switch):not(.area-card-pin-menu):not(.area-card-battery-readout),`,
    `.${BUBBLE_CARDS_GRID} > .card[data-edit-draggable="1"] > :not(.area-card-pin-switch):not(.area-card-pin-menu):not(.area-card-battery-readout) {`,
    "  pointer-events: none !important;",
    "}",
    `.${SECTION_GRID_CLASS} > .card:not([data-edit-draggable="1"]) > :not(.area-card-pin-switch):not(.area-card-pin-menu):not(.area-card-battery-readout):not(.area-card-pin-order-wrap),`,
    `.${BUBBLE_CARDS_GRID}:not([data-room-columns]) > .card:not([data-edit-draggable="1"]) > :not(.area-card-pin-switch):not(.area-card-pin-menu):not(.area-card-battery-readout):not(.area-card-pin-order-wrap):not(:has(> .area-card-section-card)):not(:has(> .area-card-local-section-card)) {`,
    "  pointer-events: none !important;",
    "}",
    ".area-card-dragging {",
    "  z-index: 100000 !important;",
    "  pointer-events: none !important;",
    "  margin: 0 !important;",
    "  opacity: 1 !important;",
    "  background: transparent !important;",
    "  border: none !important;",
    "  outline: none !important;",
    "  box-shadow: none !important;",
    "  cursor: grabbing;",
    "}",
    ".area-card-drag-placeholder {",
    "  box-sizing: border-box;",
    "  border: 1.5px dashed color-mix(in srgb, var(--primary-text-color, #ffffff) 22%, transparent);",
    "  border-radius: 12px;",
    "  background: color-mix(in srgb, var(--primary-text-color, #ffffff) 4%, transparent);",
    "  pointer-events: none;",
    "}",
    ".area-card-drag-placeholder > * {",
    "  visibility: hidden !important;",
    "}",
    `.${PIN_ORDER_CLASS} {`,
    "  grid-column: 1 / -1;",
    "  display: flex;",
    "  flex-direction: column;",
    "  margin-bottom: 4px;",
    "  padding: 12px 14px 14px;",
    "  border-radius: var(--area-card-section-border-radius, min(var(--ha-card-border-radius, 20px), 24px));",
    "  background: var(--ha-card-background, var(--card-background-color, rgba(127, 127, 127, 0.08)));",
    "  backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  border: 1px solid var(--ha-card-border-color, var(--divider-color, rgba(127, 127, 127, 0.16)));",
    "  box-sizing: border-box;",
    "}",
    ".area-card-pin-order-header {",
    "  display: flex;",
    "  align-items: center;",
    "  gap: 8px;",
    "  padding: var(--mush-title-padding, 16px 12px 8px);",
    "}",
    ".area-card-pin-order-header ha-icon {",
    "  color: var(--primary-color);",
    "  --mdc-icon-size: var(--mush-title-font-size, 24px);",
    "  flex-shrink: 0;",
    "}",
    ".area-card-pin-order-header h1 {",
    "  margin: 0;",
    "  font-size: var(--mush-title-font-size, 24px);",
    "  font-weight: var(--mush-title-font-weight, normal);",
    "  line-height: var(--mush-title-line-height, 32px);",
    "  letter-spacing: var(--mush-title-letter-spacing, -0.288px);",
    "  color: var(--mush-title-color, var(--primary-text-color));",
    "}",
    ".area-card-pin-order-body {",
    "  display: grid;",
    "  grid-template-columns: minmax(200px, 1fr) minmax(280px, 420px);",
    "  gap: 16px;",
    "  align-items: start;",
    "  padding: 0 12px 8px;",
    "}",
    "@media (max-width: 680px) {",
    "  .area-card-pin-order-body {",
    "    grid-template-columns: minmax(0, 1fr);",
    "  }",
    "}",
    ".area-card-pin-order-list {",
    "  display: flex;",
    "  flex-direction: column;",
    "  gap: 6px;",
    "  min-width: 0;",
    "}",
    ".area-card-pin-order-chip {",
    "  display: flex;",
    "  align-items: center;",
    "  gap: 8px;",
    "  min-height: 36px;",
    "  padding: 5px 10px 5px 6px;",
    "  border-radius: 999px;",
    "  border: 1px solid color-mix(in srgb, var(--primary-text-color, #ffffff) 14%, transparent);",
    "  background: color-mix(in srgb, var(--primary-text-color, #ffffff) 6%, transparent);",
    "  color: var(--primary-text-color);",
    "  font-size: 13px;",
    "  font-weight: 500;",
    "  line-height: 18px;",
    "  box-sizing: border-box;",
    "  cursor: grab;",
    "  user-select: none;",
    "  -webkit-user-select: none;",
    "  touch-action: none;",
    "}",
    '.area-card-pin-order-chip[data-pin-when-on-off="1"] {',
    "  opacity: 0.65;",
    "}",
    ".area-card-pin-order-chip.area-card-dragging {",
    "  background: var(--card-background-color, #1c1c1e) !important;",
    "  border: 1px solid var(--primary-color, #03a9f4) !important;",
    "  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.16) !important;",
    "  opacity: 0.96 !important;",
    "}",
    ".area-card-pin-order-chip.area-card-drag-placeholder {",
    "  border-radius: 999px;",
    "}",
    ".area-card-pin-order-chip-handle {",
    "  color: var(--secondary-text-color);",
    "  --mdc-icon-size: 16px;",
    "  flex-shrink: 0;",
    "  opacity: 0.7;",
    "  pointer-events: none;",
    "}",
    ".area-card-pin-order-chip-icon {",
    "  color: var(--primary-color);",
    "  --mdc-icon-size: 16px;",
    "  flex-shrink: 0;",
    "  pointer-events: none;",
    "}",
    ".area-card-pin-order-chip-label {",
    "  flex: 1 1 auto;",
    "  min-width: 0;",
    "  overflow: hidden;",
    "  text-overflow: ellipsis;",
    "  white-space: nowrap;",
    "  pointer-events: none;",
    "}",
    ".area-card-pin-order-badge {",
    "  appearance: none;",
    "  flex-shrink: 0;",
    "  padding: 1px 6px;",
    "  border-radius: 999px;",
    "  border: 1px solid color-mix(in srgb, var(--primary-text-color, #ffffff) 14%, transparent);",
    "  font: inherit;",
    "  font-size: 10px;",
    "  font-weight: 600;",
    "  line-height: 15px;",
    "  background: transparent;",
    "  color: var(--secondary-text-color);",
    "  opacity: 0.55;",
    "  cursor: pointer;",
    "}",
    ".area-card-pin-order-badge.is-active {",
    "  border-color: transparent;",
    "  background: color-mix(in srgb, var(--primary-color) 16%, transparent);",
    "  color: var(--primary-color);",
    "  opacity: 1;",
    "}",
    ".area-card-pin-order-solo {",
    "  appearance: none;",
    "  flex-shrink: 0;",
    "  display: inline-flex;",
    "  align-items: center;",
    "  justify-content: center;",
    "  width: 24px;",
    "  height: 24px;",
    "  padding: 0;",
    "  border: 1px solid color-mix(in srgb, var(--primary-text-color, #ffffff) 14%, transparent);",
    "  border-radius: 999px;",
    "  background: transparent;",
    "  color: var(--secondary-text-color);",
    "  cursor: pointer;",
    "  --mdc-icon-size: 14px;",
    "}",
    ".area-card-pin-order-solo.is-solo {",
    "  border-color: var(--primary-color, #03a9f4);",
    "  background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent);",
    "  color: var(--primary-color, #03a9f4);",
    "}",
    ".area-card-pin-order-preview {",
    "  display: flex;",
    "  flex-direction: column;",
    "  width: 100%;",
    "  min-width: 0;",
    "  pointer-events: none;",
    "  user-select: none;",
    "  -webkit-user-select: none;",
    "  box-sizing: border-box;",
    "}",
    ".area-card-pin-order-preview-button {",
    "  display: block;",
    "  width: 100%;",
    "}",
    ".area-card-pin-order-preview-rows {",
    "  display: flex;",
    "  flex-direction: column;",
    "  width: 100%;",
    "  gap: 0;",
    "}",
    ".area-card-pin-order-preview-row {",
    "  display: flex;",
    "  flex-direction: row;",
    "  align-items: stretch;",
    "  width: 100%;",
    "  gap: 0;",
    "}",
    ".area-card-pin-order-preview-card {",
    "  position: relative;",
    "  display: block;",
    "  min-width: 0;",
    "  box-sizing: border-box;",
    "  margin: 0;",
    "  padding: 0;",
    "}",
    ".area-card-pin-order-preview-card > hui-card {",
    "  display: block;",
    "  height: 100%;",
    "  margin: 0;",
    "  pointer-events: none !important;",
    "}",
    '.area-card-pin-order-preview-card[data-pin-when-on-off="1"] > hui-card {',
    "  opacity: 0.52;",
    "}",
    ".area-card-pin-order-preview-card.is-active-drag::after {",
    '  content: "";',
    "  position: absolute;",
    "  inset: 0;",
    "  border: 2px solid var(--primary-color, #03a9f4);",
    "  background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent);",
    "  pointer-events: none;",
    "  z-index: 3;",
    "}",
    ".area-card-pin-order-preview-badge {",
    "  position: absolute;",
    "  top: 4px;",
    "  right: 6px;",
    "  z-index: 2;",
    "  padding: 1px 6px;",
    "  border-radius: 999px;",
    "  font-size: 10px;",
    "  font-weight: 600;",
    "  line-height: 15px;",
    "  background: color-mix(in srgb, var(--primary-color) 18%, var(--card-background-color, #1c1c1e));",
    "  color: var(--primary-color);",
    "  pointer-events: none;",
    "}",
    `.${BG_SECTION_CLASS} {`,
    "  grid-column: 1 / -1;",
    "  display: flex;",
    "  flex-direction: column;",
    "  margin-bottom: 4px;",
    "  padding: 12px 14px 14px;",
    "  border-radius: var(--area-card-section-border-radius, min(var(--ha-card-border-radius, 20px), 24px));",
    "  background: var(--ha-card-background, var(--card-background-color, rgba(127, 127, 127, 0.08)));",
    "  backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  border: 1px solid var(--ha-card-border-color, var(--divider-color, rgba(127, 127, 127, 0.16)));",
    "  box-sizing: border-box;",
    "}",
    ".area-card-bg-header {",
    "  display: flex;",
    "  align-items: center;",
    "  gap: 8px;",
    "  padding: var(--mush-title-padding, 16px 12px 8px);",
    "}",
    ".area-card-bg-header ha-icon {",
    "  color: var(--primary-color);",
    "  --mdc-icon-size: var(--mush-title-font-size, 24px);",
    "  flex-shrink: 0;",
    "}",
    ".area-card-bg-header h1 {",
    "  margin: 0;",
    "  font-size: var(--mush-title-font-size, 24px);",
    "  font-weight: var(--mush-title-font-weight, normal);",
    "  line-height: var(--mush-title-line-height, 32px);",
    "  letter-spacing: var(--mush-title-letter-spacing, -0.288px);",
    "  color: var(--mush-title-color, var(--primary-text-color));",
    "}",
    ".area-card-bg-options {",
    "  display: flex;",
    "  flex-wrap: wrap;",
    "  gap: 8px;",
    "  padding: 0 12px 8px;",
    "}",
    ".area-card-bg-option {",
    "  appearance: none;",
    "  border: 1px solid color-mix(in srgb, var(--primary-text-color, #ffffff) 16%, transparent);",
    "  border-radius: 999px;",
    "  padding: 6px 12px;",
    "  font: inherit;",
    "  font-size: 13px;",
    "  font-weight: 500;",
    "  line-height: 18px;",
    "  background: color-mix(in srgb, var(--primary-text-color, #ffffff) 6%, transparent);",
    "  color: var(--primary-text-color);",
    "  cursor: pointer;",
    "}",
    ".area-card-bg-option.is-active {",
    "  border-color: var(--primary-color, #03a9f4);",
    "  background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent);",
    "  color: var(--primary-color, #03a9f4);",
    "  font-weight: 600;",
    "}",
    `.${THERMOSTAT_SECTION_CLASS} {`,
    "  grid-column: 1 / -1;",
    "  display: flex;",
    "  flex-direction: column;",
    "  margin-bottom: 4px;",
    "  padding: 12px 14px 14px;",
    "  border-radius: var(--area-card-section-border-radius, min(var(--ha-card-border-radius, 20px), 24px));",
    "  background: var(--ha-card-background, var(--card-background-color, rgba(127, 127, 127, 0.08)));",
    "  backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  border: 1px solid var(--ha-card-border-color, var(--divider-color, rgba(127, 127, 127, 0.16)));",
    "  box-sizing: border-box;",
    "}",
    ".area-card-thermostat-header {",
    "  display: flex;",
    "  align-items: center;",
    "  gap: 8px;",
    "  padding: var(--mush-title-padding, 16px 12px 8px);",
    "}",
    ".area-card-thermostat-header ha-icon {",
    "  color: var(--primary-color);",
    "  --mdc-icon-size: var(--mush-title-font-size, 24px);",
    "  flex-shrink: 0;",
    "}",
    ".area-card-thermostat-header h1 {",
    "  margin: 0;",
    "  font-size: var(--mush-title-font-size, 24px);",
    "  font-weight: var(--mush-title-font-weight, normal);",
    "  line-height: var(--mush-title-line-height, 32px);",
    "  letter-spacing: var(--mush-title-letter-spacing, -0.288px);",
    "  color: var(--mush-title-color, var(--primary-text-color));",
    "}",
    ".area-card-thermostat-options {",
    "  display: flex;",
    "  flex-wrap: wrap;",
    "  gap: 8px;",
    "  padding: 0 12px 8px;",
    "}",
    ".area-card-thermostat-option,",
    ".area-card-thermostat-more {",
    "  appearance: none;",
    "  border: 1px solid color-mix(in srgb, var(--primary-text-color, #ffffff) 16%, transparent);",
    "  border-radius: 999px;",
    "  padding: 6px 12px;",
    "  font: inherit;",
    "  font-size: 13px;",
    "  font-weight: 500;",
    "  line-height: 18px;",
    "  background: color-mix(in srgb, var(--primary-text-color, #ffffff) 6%, transparent);",
    "  color: var(--primary-text-color);",
    "  cursor: pointer;",
    "}",
    ".area-card-thermostat-option.is-active {",
    "  border-color: var(--primary-color, #03a9f4);",
    "  background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent);",
    "  color: var(--primary-color, #03a9f4);",
    "  font-weight: 600;",
    "}",
    ".area-card-thermostat-more {",
    "  border-style: dashed;",
    "  background: transparent;",
    "  color: var(--secondary-text-color);",
    "}",
    ".area-card-thermostat-more-wrap {",
    "  display: flex;",
    "  flex-direction: column;",
    "  gap: 6px;",
    "  padding: 0 12px 8px;",
    "}",
    ".area-card-thermostat-more-label {",
    "  font-size: 11px;",
    "  font-weight: 600;",
    "  letter-spacing: 0.03em;",
    "  text-transform: uppercase;",
    "  color: var(--secondary-text-color);",
    "}",
    ".area-card-thermostat-more-options {",
    "  display: flex;",
    "  flex-wrap: wrap;",
    "  gap: 8px;",
    "}",
  ].join("\n");
}

/** True only when both scopes are defined and identical. */
export function canDropInScope(dragScope: string | undefined, targetScope: string | undefined): boolean {
  return Boolean(dragScope && targetScope && dragScope === targetScope);
}

/** Move `draggedId` to the position of `targetId` in `ids`. */
export function reorderIds(ids: readonly string[], draggedId: string, targetId: string): string[] {
  const from = ids.indexOf(draggedId);
  const to = ids.indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, draggedId);
  return next;
}

function eventPath(event: Event): EventTarget[] {
  return typeof event.composedPath === "function" ? event.composedPath() : [];
}

function isInteractiveEditTarget(path: readonly EventTarget[]): boolean {
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (
      node.classList.contains("bubble-header-container") ||
      node.classList.contains("area-card-pin-switch") ||
      node.classList.contains("area-card-pin-menu") ||
      node.classList.contains("area-card-bg-option") ||
      node.classList.contains("area-card-thermostat-option") ||
      node.classList.contains("area-card-thermostat-more") ||
      node.classList.contains("area-card-pin-order-solo") ||
      node.classList.contains("area-card-pin-order-badge")
    ) {
      return true;
    }
  }
  return false;
}

function isInsidePopupGrid(path: readonly EventTarget[]): boolean {
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (
      node.classList.contains(BUBBLE_CARDS_GRID) ||
      node.classList.contains(PIN_ORDER_CLASS) ||
      node.classList.contains(BG_SECTION_CLASS) ||
      node.classList.contains(THERMOSTAT_SECTION_CLASS)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Block Bubble Card's swipe-to-close (touchstart on .bubble-pop-up) and card
 * tap/hold actions inside the popup while `editing === true`.
 */
export function syncPopupEditGuards(root: ParentNode, editing: boolean): void {
  const host = root as ParentNode & {
    querySelector?: (selector: string) => Element | null;
    appendChild?: (node: Node) => Node;
    addEventListener?: (type: string, listener: EventListener, options?: AddEventListenerOptions) => void;
    host?: { releasePopupSlideToClose?: () => void };
  };
  let state = guardStates.get(root);
  if (!state) {
    state = { editing };
    guardStates.set(root, state);
    if (typeof host.addEventListener === "function") {
      host.addEventListener(
        "touchstart",
        (event: Event) => {
          if (!state?.editing) return;
          const path = eventPath(event);
          if (path.some((n) => n instanceof Element && n.classList.contains("bubble-pop-up"))) {
            event.stopPropagation();
          }
        },
        { capture: true },
      );
      const blockAction = (event: Event) => {
        if (!state?.editing) return;
        const path = eventPath(event);
        if (isInteractiveEditTarget(path)) return;
        if (isInsidePopupGrid(path)) {
          event.preventDefault();
          event.stopPropagation();
        }
      };
      for (const type of ["click", "dblclick", "contextmenu", "hass-action", "hass-more-info"]) {
        host.addEventListener(type, blockAction, { capture: true });
      }
    }
  }
  state.editing = editing;
  if (editing) {
    host.host?.releasePopupSlideToClose?.();
  }

  if (typeof host.querySelector !== "function" || typeof host.appendChild !== "function") return;
  const existing = host.querySelector(`#${EDIT_STYLE_ID}`);
  if (!editing) {
    existing?.remove();
    return;
  }
  if (!existing) {
    const style = document.createElement("style");
    style.id = EDIT_STYLE_ID;
    style.textContent = popupEditStyles();
    host.appendChild(style);
  }
}

function rowConfig(cell: Element): Record<string, unknown> | null {
  for (const child of cell.children) {
    if (child.classList.contains("area-card-pin-switch")) {
      continue;
    }
    const config = (child as Element & { config?: unknown }).config;
    if (config && typeof config === "object" && !Array.isArray(config)) {
      return config as Record<string, unknown>;
    }
  }
  return null;
}

function isTitleCell(cell: Element): boolean {
  const cfg = rowConfig(cell);
  if (cfg?.type === SECTION_TITLE_TYPE) return true;
  return Boolean(cell.querySelector("area-card-section-title, area-card-local-section-title"));
}

const MIRRORED_STYLE_PROPS = [
  "display",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "z-index",
  "box-sizing",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "padding",
  "margin",
  "flex",
  "flex-direction",
  "flex-wrap",
  "align-items",
  "justify-content",
  "gap",
  "grid-template-columns",
  "grid-template-rows",
  "grid-column",
  "grid-row",
  "overflow",
  "background",
  "backdrop-filter",
  "-webkit-backdrop-filter",
  "border",
  "border-radius",
  "box-shadow",
  "color",
  "fill",
  "font",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-overflow",
  "white-space",
  "opacity",
  "transform",
] as const;

function copySafeAttributes(source: Element, target: Element): void {
  if (!source.attributes) return;
  for (const attr of Array.from(source.attributes)) {
    if (attr.name === "id") continue;
    try {
      target.setAttribute(attr.name, attr.value);
    } catch {
      // Ignore non-transferable attributes on SVG/custom nodes.
    }
  }
}

function copyComputedVisualStyles(source: Element, target: HTMLElement | SVGElement): void {
  if (typeof getComputedStyle !== "function") return;
  const cs = getComputedStyle(source);
  for (const prop of MIRRORED_STYLE_PROPS) {
    const val = cs.getPropertyValue(prop);
    if (val) target.style.setProperty(prop, val);
  }
}

/**
 * SortableJS fallback mode clones `dragEl` with `cloneNode(true)`, which drops
 * custom element Shadow DOM trees. Mirroring open shadow roots, `slot`
 * attributes, adopted stylesheets, and computed styles into inert `<div>`
 * shadow hosts makes the floating element look identical to the live card on
 * frame 0 without re-running Lit lifecycle hooks.
 */
function mirrorDomWithShadows(node: Node, elevatedCard: { done: boolean }): Node {
  if (node.nodeType === 3) {
    return document.createTextNode(node.textContent ?? "");
  }
  if (!(node instanceof Element)) {
    return document.createTextNode("");
  }
  if (node.classList.contains("area-card-pin-menu")) {
    return document.createTextNode("");
  }
  if (node.classList.contains("area-card-pin-switch")) {
    const spacer = document.createElement("div");
    spacer.className = "area-card-pin-switch";
    copyComputedVisualStyles(node, spacer);
    spacer.style.setProperty("visibility", "hidden", "important");
    spacer.style.setProperty("pointer-events", "none", "important");
    return spacer;
  }

  if (node.shadowRoot && typeof document.createElement === "function") {
    const host = document.createElement("div");
    copySafeAttributes(node, host);
    copyComputedVisualStyles(node, host);
    host.style.setProperty("pointer-events", "none", "important");
    if (node.localName === "ha-card" && !elevatedCard.done) {
      elevatedCard.done = true;
      host.style.setProperty("border-radius", "12px", "important");
      host.style.setProperty(
        "box-shadow",
        "0 10px 24px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.16)",
        "important",
      );
    }
    if (typeof host.attachShadow === "function") {
      const sr = host.attachShadow({ mode: "open" });
      if (node.shadowRoot.adoptedStyleSheets && "adoptedStyleSheets" in sr) {
        sr.adoptedStyleSheets = [...node.shadowRoot.adoptedStyleSheets];
      }
      for (const sChild of Array.from(node.shadowRoot.childNodes)) {
        sr.appendChild(mirrorDomWithShadows(sChild, elevatedCard));
      }
      const noPointerStyle = document.createElement("style");
      noPointerStyle.textContent = ":host, * { pointer-events: none !important; }";
      sr.appendChild(noPointerStyle);
    }
    for (const lChild of Array.from(node.childNodes)) {
      host.appendChild(mirrorDomWithShadows(lChild, elevatedCard));
    }
    return host;
  }

  const isCustom = node.localName.includes("-");
  const isSvg = node.namespaceURI === "http://www.w3.org/2000/svg";
  const clone =
    isCustom || typeof document.createElementNS !== "function"
      ? document.createElement(isCustom ? "div" : node.localName)
      : document.createElementNS(node.namespaceURI || "http://www.w3.org/2000/xhtml", node.localName);
  copySafeAttributes(node, clone);
  if (clone instanceof HTMLElement || (typeof SVGElement !== "undefined" && clone instanceof SVGElement)) {
    if (isCustom || isSvg) copyComputedVisualStyles(node, clone);
    clone.style.setProperty("pointer-events", "none", "important");
  }
  for (const child of Array.from(node.childNodes)) {
    clone.appendChild(mirrorDomWithShadows(child, elevatedCard));
  }
  return clone;
}

function hydrateSortableGhost(sourceEl: unknown): void {
  const ghost = Sortable.ghost;
  if (!(ghost instanceof HTMLElement) || !(sourceEl instanceof HTMLElement)) return;
  if (!sourceEl.childNodes || typeof ghost.replaceChildren !== "function") return;
  const hadPlaceholder = sourceEl.classList.contains("area-card-drag-placeholder");
  if (hadPlaceholder) sourceEl.classList.remove("area-card-drag-placeholder");
  const elevatedCard = { done: false };
  const mirroredChildren: Node[] = [];
  try {
    for (const child of Array.from(sourceEl.childNodes)) {
      mirroredChildren.push(mirrorDomWithShadows(child, elevatedCard));
    }
  } finally {
    if (hadPlaceholder) sourceEl.classList.add("area-card-drag-placeholder");
  }
  ghost.style.setProperty("opacity", "1", "important");
  ghost.style.setProperty("max-width", "none", "important");
  ghost.style.setProperty("flex", "none", "important");
  ghost.replaceChildren(...mirroredChildren);
}

function baseSortableOptions(): SortableOptions {
  return {
    forceFallback: true,
    fallbackOnBody: false,
    fallbackTolerance: 4,
    delay: 120,
    delayOnTouchOnly: true,
    touchStartThreshold: 5,
    swapThreshold: 0.85,
    direction: (_evt, target, dragEl) => {
      if (target instanceof HTMLElement && dragEl instanceof HTMLElement) {
        const tr = target.getBoundingClientRect();
        const dr = dragEl.getBoundingClientRect();
        const verticalOverlap = Math.min(tr.bottom, dr.bottom) - Math.max(tr.top, dr.top);
        const minHeight = Math.min(tr.height, dr.height);
        if (minHeight > 0 && verticalOverlap > minHeight * 0.5) {
          return "horizontal";
        }
      }
      return "vertical";
    },
    animation: 150,
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    ghostClass: "area-card-drag-placeholder",
    fallbackClass: "area-card-dragging",
    chosenClass: "area-card-drag-chosen",
  };
}

export interface CardBackgroundOption {
  label: string;
  mode: AreaBackgroundMode;
}

export function cardBackgroundOptions(options: {
  areaPicture: string | null | undefined;
  cameras: readonly string[];
  mediaPlayers?: readonly string[];
  states?: Record<string, EntityState | undefined>;
  roomName?: string;
}): CardBackgroundOption[] {
  const choices: CardBackgroundOption[] = [
    { label: "Light tint (default)", mode: { mode: "light-tint" } },
  ];
  if (typeof options.areaPicture === "string" && options.areaPicture.length > 0) {
    choices.push({ label: "Area picture", mode: { mode: "area-picture" } });
  }
  for (const entityId of options.mediaPlayers ?? []) {
    const rawName = options.states?.[entityId]?.attributes?.friendly_name;
    const playerName =
      typeof rawName === "string" && rawName.trim() !== ""
        ? options.roomName
          ? stripRoomName(rawName, options.roomName)
          : rawName.trim()
        : entityId;
    choices.push({
      label: `Media: ${playerName}`,
      mode: { mode: "media-artwork", entityId },
    });
  }
  for (const entityId of options.cameras) {
    const rawName = options.states?.[entityId]?.attributes?.friendly_name;
    const cameraName =
      typeof rawName === "string" && rawName.trim() !== ""
        ? options.roomName
          ? stripRoomName(rawName, options.roomName)
          : rawName.trim()
        : entityId;
    choices.push({
      label: `Camera: ${cameraName}`,
      mode: { mode: "camera", entityId },
    });
  }
  return choices;
}

interface BgOptionButton extends HTMLButtonElement {
  bgChoice?: AreaBackgroundMode;
  onBgSelect?: (mode: AreaBackgroundMode) => void;
}

function backgroundOptionKey(mode: AreaBackgroundMode): string {
  if (mode.mode === "camera") return `camera:${mode.entityId}`;
  if (mode.mode === "media-artwork") return `media-artwork:${mode.entityId}`;
  return mode.mode;
}

export function syncCardBackgroundSection(
  root: ParentNode,
  options: {
    editing: boolean;
    current: AreaBackgroundMode;
    areaPicture: string | null | undefined;
    cameras: readonly string[];
    mediaPlayers?: readonly string[];
    states?: Record<string, EntityState | undefined>;
    roomName?: string;
    onSelect: (mode: AreaBackgroundMode) => void;
  },
): void {
  const grid = root.querySelector(`.${BUBBLE_CARDS_GRID}`);
  if (!(grid instanceof HTMLElement)) return;
  const existing = grid.querySelector(`:scope > .${BG_SECTION_CLASS}`);
  if (!options.editing) {
    existing?.remove();
    return;
  }

  let section = existing instanceof HTMLElement ? existing : null;
  if (!section) {
    section = document.createElement("div");
    section.className = BG_SECTION_CLASS;
    const header = document.createElement("div");
    header.className = "area-card-bg-header";
    const icon = document.createElement("ha-icon");
    icon.setAttribute("icon", "mdi:image-outline");
    icon.setAttribute("aria-hidden", "true");
    const title = document.createElement("h1");
    title.textContent = "Card Background";
    header.append(icon, title);
    const list = document.createElement("div");
    list.className = "area-card-bg-options";
    section.append(header, list);
  }
  if (grid.firstElementChild !== section) grid.prepend(section);

  const list = section.querySelector(":scope > .area-card-bg-options");
  if (!(list instanceof HTMLElement)) return;

  const choices = cardBackgroundOptions({
    areaPicture: options.areaPicture,
    cameras: options.cameras,
    mediaPlayers: options.mediaPlayers,
    states: options.states,
    roomName: options.roomName,
  });

  const existingButtons = new Map<string, BgOptionButton>();
  for (const child of list.children) {
    if (!(child instanceof HTMLElement) || !child.classList.contains("area-card-bg-option")) continue;
    const key = child.dataset.bgKey;
    if (key) existingButtons.set(key, child as BgOptionButton);
  }

  const orderedButtons: BgOptionButton[] = [];
  for (const choice of choices) {
    const key = backgroundOptionKey(choice.mode);
    let btn = existingButtons.get(key);
    if (!btn) {
      btn = document.createElement("button") as BgOptionButton;
      btn.type = "button";
      btn.className = "area-card-bg-option";
      btn.dataset.bgKey = key;
      btn.dataset.bgMode = choice.mode.mode;
      if (choice.mode.mode === "camera" || choice.mode.mode === "media-artwork") {
        btn.dataset.bgEntity = choice.mode.entityId;
      }
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (btn?.bgChoice) btn.onBgSelect?.(btn.bgChoice);
      });
    }
    btn.bgChoice = choice.mode;
    btn.onBgSelect = options.onSelect;
    if (btn.textContent !== choice.label) btn.textContent = choice.label;
    const active = areaBackgroundEqual(choice.mode, options.current);
    if (active) {
      btn.classList.add("is-active");
      btn.setAttribute("aria-pressed", "true");
      btn.dataset.active = "1";
    } else {
      btn.classList.remove("is-active");
      btn.setAttribute("aria-pressed", "false");
      delete btn.dataset.active;
    }
    orderedButtons.push(btn);
  }

  for (let i = 0; i < orderedButtons.length; i += 1) {
    const btn = orderedButtons[i];
    const at = list.children[i] ?? null;
    if (at !== btn) list.insertBefore(btn, at);
  }
  while (list.children.length > orderedButtons.length) {
    list.children[list.children.length - 1]?.remove();
  }
}

interface ThermostatOptionButton extends HTMLButtonElement {
  thermostatChoice?: ThermostatCardChoice;
  onThermostatSelect?: (choice: ThermostatCardChoice) => void;
}

interface ThermostatMoreButton extends HTMLButtonElement {
  onToggleMore?: () => void;
}

const thermostatMoreExpanded = new WeakMap<ParentNode, boolean>();

function syncThermostatOptionList(
  container: HTMLElement,
  items: readonly ThermostatCardOption[],
  current: ThermostatCardChoice,
  onSelect: (choice: ThermostatCardChoice) => void,
  trailing?: HTMLElement | null,
): void {
  const existingButtons = new Map<string, ThermostatOptionButton>();
  for (const child of container.children) {
    if (!(child instanceof HTMLElement) || !child.classList.contains("area-card-thermostat-option")) continue;
    const key = child.dataset.thermostatKey;
    if (key) existingButtons.set(key, child as ThermostatOptionButton);
  }

  const orderedNodes: HTMLElement[] = [];
  for (const option of items) {
    const key = thermostatChoiceKey(option.choice);
    let btn = existingButtons.get(key);
    if (!btn) {
      btn = document.createElement("button") as ThermostatOptionButton;
      btn.type = "button";
      btn.className = "area-card-thermostat-option";
      btn.dataset.thermostatKey = key;
      btn.dataset.thermostatTier = option.tier;
      btn.dataset.thermostatMatch = option.matchKind;
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (btn?.thermostatChoice) btn.onThermostatSelect?.(btn.thermostatChoice);
      });
    }
    btn.thermostatChoice = option.choice;
    btn.onThermostatSelect = onSelect;
    btn.dataset.thermostatTier = option.tier;
    btn.dataset.thermostatMatch = option.matchKind;
    if (btn.textContent !== option.label) btn.textContent = option.label;
    if (option.description) {
      if (btn.getAttribute("title") !== option.description) btn.setAttribute("title", option.description);
    } else if (btn.getAttribute("title") !== null) {
      btn.removeAttribute("title");
    }
    const active = thermostatCardEqual(option.choice, current);
    if (active) {
      btn.classList.add("is-active");
      btn.setAttribute("aria-pressed", "true");
      btn.dataset.active = "1";
    } else {
      btn.classList.remove("is-active");
      btn.setAttribute("aria-pressed", "false");
      delete btn.dataset.active;
    }
    orderedNodes.push(btn);
  }

  if (trailing) orderedNodes.push(trailing);

  for (let i = 0; i < orderedNodes.length; i += 1) {
    const node = orderedNodes[i];
    const at = container.children[i] ?? null;
    if (at !== node) container.insertBefore(node, at);
  }
  while (container.children.length > orderedNodes.length) {
    container.children[container.children.length - 1]?.remove();
  }
}

export function syncThermostatCardSection(
  root: ParentNode,
  options: {
    editing: boolean;
    hasThermostats: boolean;
    current: ThermostatCardChoice;
    cards: readonly ThermostatCardOption[];
    onSelect: (choice: ThermostatCardChoice) => void;
  },
): void {
  const grid = root.querySelector(`.${BUBBLE_CARDS_GRID}`);
  if (!(grid instanceof HTMLElement)) return;
  const existing = grid.querySelector(`:scope > .${THERMOSTAT_SECTION_CLASS}`);
  if (!options.editing || !options.hasThermostats) {
    thermostatMoreExpanded.delete(root);
    existing?.remove();
    return;
  }

  let section = existing instanceof HTMLElement ? existing : null;
  if (!section) {
    section = document.createElement("div");
    section.className = THERMOSTAT_SECTION_CLASS;
    const header = document.createElement("div");
    header.className = "area-card-thermostat-header";
    const icon = document.createElement("ha-icon");
    icon.setAttribute("icon", "mdi:thermostat");
    icon.setAttribute("aria-hidden", "true");
    const title = document.createElement("h1");
    title.textContent = "Thermostat Card";
    header.append(icon, title);
    const list = document.createElement("div");
    list.className = "area-card-thermostat-options";
    section.append(header, list);
  }

  const bgSection = grid.querySelector(`:scope > .${BG_SECTION_CLASS}`);
  const anchor = bgSection
    ? (grid.children[[...grid.children].indexOf(bgSection) + 1] ?? null)
    : grid.firstElementChild;
  if (anchor !== section) grid.insertBefore(section, anchor);

  const list = section.querySelector(":scope > .area-card-thermostat-options");
  if (!(list instanceof HTMLElement)) return;

  const recommended = options.cards.filter((item) => item.tier === "recommended");
  const compatible = options.cards.filter((item) => item.tier === "compatible");

  const inRecommended = recommended.some((item) => thermostatCardEqual(item.choice, options.current));
  const inCompatible = compatible.some((item) => thermostatCardEqual(item.choice, options.current));
  const primaryItems: ThermostatCardOption[] = [...recommended];
  if (!inRecommended && !inCompatible) {
    primaryItems.push({
      label: fallbackLabelForChoice(options.current),
      choice: options.current,
      tier: "recommended",
      matchKind: "custom-climate-metadata",
    });
  }

  const savedExpanded = thermostatMoreExpanded.get(root);
  const expanded = savedExpanded !== undefined ? savedExpanded : inCompatible;
  let moreBtn: ThermostatMoreButton | null = null;
  if (compatible.length > 0) {
    const foundMore = list.querySelector(":scope > .area-card-thermostat-more");
    if (foundMore instanceof HTMLElement) {
      moreBtn = foundMore as ThermostatMoreButton;
    } else {
      moreBtn = document.createElement("button") as ThermostatMoreButton;
      moreBtn.type = "button";
      moreBtn.className = "area-card-thermostat-more";
      moreBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        moreBtn?.onToggleMore?.();
      });
    }
    const label = expanded ? "Fewer cards" : `More cards (${compatible.length})`;
    if (moreBtn.textContent !== label) moreBtn.textContent = label;
    moreBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
    moreBtn.onToggleMore = () => {
      thermostatMoreExpanded.set(root, !expanded);
      syncThermostatCardSection(root, options);
    };
  }

  syncThermostatOptionList(list, primaryItems, options.current, options.onSelect, moreBtn);

  const existingMoreWrap = section.querySelector(":scope > .area-card-thermostat-more-wrap");
  if (compatible.length > 0 && expanded) {
    let wrap = existingMoreWrap instanceof HTMLElement ? existingMoreWrap : null;
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "area-card-thermostat-more-wrap";
      const caption = document.createElement("div");
      caption.className = "area-card-thermostat-more-label";
      caption.textContent = "Other compatible cards";
      const moreList = document.createElement("div");
      moreList.className = "area-card-thermostat-more-options";
      wrap.append(caption, moreList);
      section.append(wrap);
    }
    const moreList = wrap.querySelector(":scope > .area-card-thermostat-more-options");
    if (moreList instanceof HTMLElement) {
      syncThermostatOptionList(moreList, compatible, options.current, options.onSelect);
    }
  } else {
    existingMoreWrap?.remove();
  }
}

interface PinDisplayMeta {
  label: string;
  icon: string;
  isWhenOn: boolean;
  isOffWhenOn: boolean;
  isHalfWidth: boolean;
}

interface PinOrderState {
  orderedIds: string[];
  solo: string[];
  popupCards: readonly Record<string, unknown>[];
  metaById: Map<string, PinDisplayMeta>;
  hass: ClassifierHass;
  buttonConfig?: Record<string, unknown>;
  preview: HTMLElement;
  onReorderPins: (nextOrder: string[], nextSolo: string[]) => void;
  onTogglePinMode?: (entityId: string, nextMode: "always" | "when-on") => void;
}

interface SoloToggleButton extends HTMLButtonElement {
  pinEntityId?: string;
  onToggleSolo?: (entityId: string) => void;
}

interface PinModeBadgeButton extends HTMLButtonElement {
  pinEntityId?: string;
  onTogglePinMode?: (entityId: string) => void;
}

const pinOrderStates = new WeakMap<HTMLElement, PinOrderState>();
const sectionReorderCallbacks = new WeakMap<HTMLElement, (draggedId: string, scopeIds: string[]) => void>();

const DOMAIN_FALLBACK_ICONS: Record<string, string> = {
  light: "mdi:lightbulb",
  switch: "mdi:toggle-switch",
  climate: "mdi:thermostat",
  media_player: "mdi:cast",
  cover: "mdi:window-shutter",
  fan: "mdi:fan",
  lock: "mdi:lock",
  camera: "mdi:cctv",
  alarm_control_panel: "mdi:shield-home",
  vacuum: "mdi:robot-vacuum",
  humidifier: "mdi:air-humidifier",
  water_heater: "mdi:water-boiler",
  scene: "mdi:palette",
  script: "mdi:script-text",
  automation: "mdi:robot",
  binary_sensor: "mdi:radiobox-marked",
  sensor: "mdi:eye",
  button: "mdi:gesture-tap-button",
  input_button: "mdi:gesture-tap-button",
};

function unwrapCardConfig(config: Record<string, unknown>): Record<string, unknown> {
  let current = config;
  for (let depth = 0; depth < 4; depth += 1) {
    const inner = current.card;
    if (typeof inner !== "object" || inner === null || Array.isArray(inner)) return current;
    current = inner as Record<string, unknown>;
  }
  return current;
}

function literalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("{{") || trimmed.includes("{%")) return null;
  return trimmed;
}

function pinDisplayMeta(
  entityId: string,
  config: Record<string, unknown>,
  pins: AreaPins,
  hass: ClassifierHass,
  roomName?: string,
): PinDisplayMeta {
  const body = unwrapCardConfig(config);
  const stateObj = hass.states?.[entityId];
  const rawFriendly = typeof stateObj?.attributes?.friendly_name === "string" ? stateObj.attributes.friendly_name.trim() : "";
  const strippedFriendly = rawFriendly ? (roomName ? stripRoomName(rawFriendly, roomName) : rawFriendly) : "";
  const label = literalText(body.name) ?? literalText(body.primary) ?? (strippedFriendly || entityId);

  const stateIcon = typeof stateObj?.attributes?.icon === "string" ? stateObj.attributes.icon.trim() : "";
  const domain = entityId.split(".")[0] ?? "";
  const icon = literalText(body.icon) ?? (stateIcon || DOMAIN_FALLBACK_ICONS[domain] || "mdi:bookmark-outline");

  const isWhenOn = pinMode(pins, entityId) === "when-on";
  const isOffWhenOn = isWhenOn && !entityPinActive(entityId, stateObj?.state);
  const grid = config.grid_options;
  const isHalfWidth = Boolean(
    grid && typeof grid === "object" && !Array.isArray(grid) && (grid as { columns?: unknown }).columns === 6,
  );
  return { label, icon, isWhenOn, isOffWhenOn, isHalfWidth };
}

function containerOrderIds(container: HTMLElement): string[] {
  const ids: string[] = [];
  for (const child of container.children) {
    if (!(child instanceof HTMLElement)) continue;
    const id = child.dataset.pinOrderEntity;
    if (id && !child.classList.contains("area-card-dragging")) {
      ids.push(id);
    }
  }
  return ids;
}

function applyPreviewSlotWidth(el: HTMLElement, width: PinnedLayoutWidth): void {
  const half = width === "half";
  el.style.flex = half ? "1 1 50%" : "1 1 100%";
  el.style.width = half ? "50%" : "100%";
  el.style.maxWidth = half ? "50%" : "100%";
}

function previewInnerHosts(card: HTMLElement): HTMLElement[] {
  const hosts: HTMLElement[] = [];
  const roots: ParentNode[] = [];
  if (card.shadowRoot) roots.push(card.shadowRoot);
  roots.push(card);
  for (const root of roots) {
    for (const child of root.children) {
      if (!(child instanceof HTMLElement) || !child.localName.includes("-")) continue;
      hosts.push(child);
      if (
        child.localName === "area-card-light-row" ||
        child.localName === "area-card-local-light-row" ||
        child.localName === "area-card-device-row" ||
        child.localName === CAMERA_ROW_TAG
      ) {
        const queue: HTMLElement[] = [child];
        while (queue.length > 0) {
          const parent = queue.shift()!;
          for (const nested of parent.children) {
            if (!(nested instanceof HTMLElement)) continue;
            if (
              nested.localName === "area-card-device-row" ||
              nested.localName === CAMERA_ROW_TAG ||
              nested.localName === "hui-card"
            ) {
              if (nested.localName !== "hui-card") hosts.push(nested);
              queue.push(nested);
            } else if (nested.localName.includes("-")) {
              hosts.push(nested);
            }
          }
        }
      }
    }
  }
  return hosts;
}

function syncPreviewStyle(root: ParentNode | null | undefined, id: string, text: string | null): void {
  if (!root) return;
  const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(id) : id;
  const existing = root.querySelector(`#${escapedId}`);
  if (!text) {
    existing?.remove();
    return;
  }
  let style = existing;
  if (!style || style.localName !== "style") {
    style = document.createElement("style");
    style.id = id;
    root.append(style);
  }
  if (style.textContent !== text) style.textContent = text;
}

function stylePreviewCard(card: HTMLElement, edge: PinnedEdge, sideBySide: boolean, tries = 0): void {
  card.style.setProperty("margin", "0", "important");
  const radius = pinnedEdgeRadius(edge);
  const hosts = previewInnerHosts(card);
  for (const host of hosts) {
    host.style.setProperty("margin", "0", "important");
    host.style.setProperty("display", "block", "important");
    host.style.setProperty("width", "100%", "important");
    host.style.setProperty("height", "100%", "important");
    if (
      host.localName === "area-card-light-row" ||
      host.localName === "area-card-local-light-row" ||
      host.localName === "area-card-device-row" ||
      host.localName === CAMERA_ROW_TAG
    ) {
      continue;
    }
    const root = host.shadowRoot;
    if (!root) continue;
    syncPreviewStyle(
      root,
      "area-card-pin-flat",
      `:host{margin:0 !important;display:block !important;width:100% !important;height:100% !important}ha-card{margin:0 !important;height:100% !important;box-sizing:border-box !important;${radius}}`,
    );
    const layout = root.querySelector("area-card-mushroom-card");
    const ha = root.querySelector("ha-card");
    const blocks =
      ha instanceof HTMLElement
        ? [...ha.children].filter((n): n is HTMLElement => n instanceof HTMLElement)
        : [];
    const grid = sideBySide && !(layout instanceof HTMLElement) && blocks.length >= 2;
    const hostText = sideBySide
      ? grid
        ? `${pinnedSideBySideHostStyles()}\n${pinnedSideBySideGridStyles()}`
        : pinnedSideBySideHostStyles()
      : null;
    syncPreviewStyle(root, "area-card-pin-split", hostText);
    if (layout instanceof HTMLElement) {
      syncPreviewStyle(layout.shadowRoot, "area-card-pin-split-rows", sideBySide ? pinnedSideBySideStyles() : null);
    }
  }
  const ready = hosts.some(
    (h) =>
      h.localName !== "area-card-light-row" &&
      h.localName !== "area-card-local-light-row" &&
      h.localName !== "area-card-device-row" &&
      h.localName !== CAMERA_ROW_TAG &&
      h.shadowRoot?.querySelector("ha-card"),
  );
  if (!ready && tries < 30 && card.isConnected && typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => stylePreviewCard(card, edge, sideBySide, tries + 1));
  }
}

function previewButtonConfig(buttonConfig: Record<string, unknown>): Record<string, unknown> {
  const existingStyles = typeof buttonConfig.styles === "string" ? buttonConfig.styles : "";
  const flatBottomCss =
    "\n.bubble-button-card-container { border-bottom-left-radius: 0 !important; border-bottom-right-radius: 0 !important; }\n";
  return {
    ...buttonConfig,
    tap_action: { action: "none" },
    hold_action: { action: "none" },
    double_tap_action: { action: "none" },
    button_action: {
      tap_action: { action: "none" },
      hold_action: { action: "none" },
      double_tap_action: { action: "none" },
    },
    styles: `${existingStyles}${flatBottomCss}`,
  };
}

function renderLivePinPreview(
  preview: HTMLElement,
  orderedIds: readonly string[],
  solo: readonly string[],
  popupCards: readonly Record<string, unknown>[],
  metaById: ReadonlyMap<string, PinDisplayMeta>,
  hass: ClassifierHass,
  buttonConfig?: Record<string, unknown>,
  activeDragId?: string | null,
): void {
  const buttonWrap = preview.querySelector(":scope > .area-card-pin-order-preview-button");
  if (buttonWrap instanceof HTMLElement) {
    if (buttonConfig) {
      let bubbleEl = buttonWrap.firstElementChild as PreviewBubbleElement | null;
      if (!bubbleEl || bubbleEl.localName !== BUBBLE_ELEMENT) {
        bubbleEl = document.createElement(BUBBLE_ELEMENT) as PreviewBubbleElement;
        bubbleEl.style.display = "block";
        buttonWrap.replaceChildren(bubbleEl);
      }
      const nextCfg = previewButtonConfig(buttonConfig);
      const key = JSON.stringify(nextCfg);
      if (previewButtonKeys.get(bubbleEl) !== key) {
        bubbleEl.setConfig?.(nextCfg);
        previewButtonKeys.set(bubbleEl, key);
      }
      bubbleEl.hass = hass;
    } else if (buttonWrap.children.length > 0) {
      buttonWrap.replaceChildren();
    }
  }

  const rowsEl = preview.querySelector(":scope > .area-card-pin-order-preview-rows");
  if (!(rowsEl instanceof HTMLElement)) return;

  const existingSlots = new Map<string, HTMLElement>();
  for (const el of rowsEl.querySelectorAll<HTMLElement>("[data-preview-entity]")) {
    const id = el.dataset.previewEntity;
    if (id) existingSlots.set(id, el);
  }

  const selected = selectPinnedCards(popupCards, orderedIds);
  const layout = layoutPinnedCards(selected, solo);

  const rowEls: HTMLElement[] = [];
  for (let rowIndex = 0; rowIndex < layout.length; rowIndex += 1) {
    let rowEl = rowsEl.children[rowIndex] as HTMLElement | undefined;
    if (!rowEl || !rowEl.classList.contains("area-card-pin-order-preview-row")) {
      rowEl = document.createElement("div");
      rowEl.className = "area-card-pin-order-preview-row";
      rowsEl.insertBefore(rowEl, rowsEl.children[rowIndex] ?? null);
    }
    rowEls.push(rowEl);
  }

  const usedIds = new Set<string>();
  layout.forEach((row, rowIndex) => {
    const rowEl = rowEls[rowIndex];
    const desiredChildren: HTMLElement[] = [];
    row.cards.forEach((item, cardIndex) => {
      const id = pinEntityId(item.config);
      if (!id) return;
      usedIds.add(id);
      const meta = metaById.get(id);
      let slotEl = existingSlots.get(id);
      if (!slotEl) {
        slotEl = document.createElement("div");
        slotEl.className = "area-card-pin-order-preview-card";
        slotEl.dataset.previewEntity = id;
        const card = document.createElement("hui-card") as PinnedCardElement;
        card.hass = hass;
        card.config = item.config;
        previewConfigKeys.set(card, JSON.stringify(item.config));
        void card.load?.();
        slotEl.append(card);
        existingSlots.set(id, slotEl);
      } else {
        const card = slotEl.querySelector("hui-card") as PinnedCardElement | null;
        if (card) {
          card.hass = hass;
          const key = JSON.stringify(item.config);
          if (previewConfigKeys.get(card) !== key) {
            card.config = item.config;
            previewConfigKeys.set(card, key);
          }
        }
      }

      if (slotEl.dataset.previewWidth !== item.width) slotEl.dataset.previewWidth = item.width;
      applyPreviewSlotWidth(slotEl, item.width);

      if (meta?.isOffWhenOn) {
        if (slotEl.dataset.pinWhenOnOff !== "1") slotEl.dataset.pinWhenOnOff = "1";
        let badge = slotEl.querySelector(":scope > .area-card-pin-order-preview-badge");
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "area-card-pin-order-preview-badge";
          badge.textContent = "While on";
          slotEl.append(badge);
        }
      } else {
        if (slotEl.dataset.pinWhenOnOff !== undefined) delete slotEl.dataset.pinWhenOnOff;
        slotEl.querySelector(":scope > .area-card-pin-order-preview-badge")?.remove();
      }

      if (activeDragId && activeDragId === id) {
        slotEl.classList.add("is-active-drag");
      } else {
        slotEl.classList.remove("is-active-drag");
      }

      const card = slotEl.querySelector("hui-card") as HTMLElement | null;
      if (card) {
        const edge: PinnedEdge = {
          first: rowIndex === 0,
          last: rowIndex === layout.length - 1,
          left: cardIndex === 0,
          right: cardIndex === row.cards.length - 1,
        };
        stylePreviewCard(card, edge, pinnedRowsSideBySide(item.config, item.width));
      }

      desiredChildren.push(slotEl);
    });

    for (let i = 0; i < desiredChildren.length; i += 1) {
      const child = desiredChildren[i];
      const at = rowEl.children[i] ?? null;
      if (at !== child) rowEl.insertBefore(child, at);
    }
    while (rowEl.children.length > desiredChildren.length) {
      rowEl.children[rowEl.children.length - 1]?.remove();
    }
  });

  while (rowsEl.children.length > rowEls.length) {
    rowsEl.children[rowsEl.children.length - 1]?.remove();
  }
  for (const [id, slot] of existingSlots) {
    if (!usedIds.has(id)) slot.remove();
  }
}

function updateSoloButtonState(btn: SoloToggleButton, isSolo: boolean): void {
  const icon = btn.querySelector("ha-icon");
  const nextIcon = isSolo ? "mdi:view-column-outline" : "mdi:arrow-expand-horizontal";
  const nextTitle = isSolo ? "Allow side-by-side pairing" : "Use full row";
  if (icon && icon.getAttribute("icon") !== nextIcon) icon.setAttribute("icon", nextIcon);
  if (btn.getAttribute("title") !== nextTitle) btn.setAttribute("title", nextTitle);
  if (btn.getAttribute("aria-label") !== nextTitle) btn.setAttribute("aria-label", nextTitle);
  const pressed = isSolo ? "true" : "false";
  if (btn.getAttribute("aria-pressed") !== pressed) btn.setAttribute("aria-pressed", pressed);
  if (isSolo) {
    btn.classList.add("is-solo");
    if (btn.dataset.solo !== "1") btn.dataset.solo = "1";
  } else {
    btn.classList.remove("is-solo");
    if (btn.dataset.solo !== undefined) delete btn.dataset.solo;
  }
}

function updatePinModeBadgeState(btn: PinModeBadgeButton, isWhenOn: boolean): void {
  if (btn.textContent !== "While on") btn.textContent = "While on";
  const nextTitle = isWhenOn ? "Showing while on (click for always)" : "Always shown (click for while on)";
  if (btn.getAttribute("title") !== nextTitle) btn.setAttribute("title", nextTitle);
  if (btn.getAttribute("aria-label") !== nextTitle) btn.setAttribute("aria-label", nextTitle);
  const pressed = isWhenOn ? "true" : "false";
  if (btn.getAttribute("aria-pressed") !== pressed) btn.setAttribute("aria-pressed", pressed);
  if (isWhenOn) {
    btn.classList.add("is-active");
    btn.classList.remove("is-disabled");
    if (btn.dataset.pinMode !== "when-on") btn.dataset.pinMode = "when-on";
  } else {
    btn.classList.remove("is-active");
    btn.classList.add("is-disabled");
    if (btn.dataset.pinMode !== "always") btn.dataset.pinMode = "always";
  }
}

export function syncPinOrderSection(
  root: ParentNode,
  options: {
    editing: boolean;
    pins: AreaPins;
    popupCards: readonly Record<string, unknown>[];
    hass: ClassifierHass;
    roomName?: string;
    buttonConfig?: Record<string, unknown>;
    onReorderPins: (nextOrder: string[], nextSolo: string[]) => void;
    onTogglePinMode?: (entityId: string, nextMode: "always" | "when-on") => void;
  },
): void {
  const grid = root.querySelector(`.${BUBBLE_CARDS_GRID}`);
  if (!(grid instanceof HTMLElement)) return;
  if (activeDragGrids.has(grid)) {
    if (options.editing) return;
    activeDragGrids.delete(grid);
  }
  const existing = grid.querySelector(`:scope > .${PIN_ORDER_CLASS}`);
  const orderedIds = pinnedOrder(options.pins);
  const selected = selectPinnedCards(options.popupCards, orderedIds);
  const visibleOrder = selected
    .map((config) => pinEntityId(config))
    .filter((id): id is string => Boolean(id));
  if (!options.editing || visibleOrder.length < 2) {
    const oldList = existing?.querySelector(".area-card-pin-order-list");
    if (oldList instanceof HTMLElement) {
      pinOrderSortables.get(oldList)?.destroy();
      pinOrderSortables.delete(oldList);
    }
    existing?.remove();
    return;
  }

  let section = existing instanceof HTMLElement ? existing : null;
  if (!section) {
    section = document.createElement("div");
    section.className = PIN_ORDER_CLASS;
    const header = document.createElement("div");
    header.className = "area-card-pin-order-header";
    const icon = document.createElement("ha-icon");
    icon.setAttribute("icon", "mdi:sort");
    icon.setAttribute("aria-hidden", "true");
    const title = document.createElement("h1");
    title.textContent = "Pin Order";
    header.append(icon, title);

    const body = document.createElement("div");
    body.className = "area-card-pin-order-body";

    const list = document.createElement("div");
    list.className = "area-card-pin-order-list";

    const preview = document.createElement("div");
    preview.className = "area-card-pin-order-preview";
    const previewButton = document.createElement("div");
    previewButton.className = "area-card-pin-order-preview-button";
    const previewRows = document.createElement("div");
    previewRows.className = "area-card-pin-order-preview-rows";
    preview.append(previewButton, previewRows);

    body.append(list, preview);
    section.append(header, body);
  }
  const thermostatSection = grid.querySelector(`:scope > .${THERMOSTAT_SECTION_CLASS}`);
  const bgSection = grid.querySelector(`:scope > .${BG_SECTION_CLASS}`);
  const prevSection = thermostatSection ?? bgSection;
  const anchor = prevSection
    ? (grid.children[[...grid.children].indexOf(prevSection) + 1] ?? null)
    : grid.firstElementChild;
  if (anchor !== section) grid.insertBefore(section, anchor);

  const body = section.querySelector(":scope > .area-card-pin-order-body");
  if (!(body instanceof HTMLElement)) return;
  const list = body.querySelector(":scope > .area-card-pin-order-list");
  const preview = body.querySelector(":scope > .area-card-pin-order-preview");
  if (!(list instanceof HTMLElement) || !(preview instanceof HTMLElement)) return;
  const sectionEl = section;

  const metaById = new Map<string, PinDisplayMeta>();
  let halfWidthCount = 0;
  for (const config of selected) {
    const id = pinEntityId(config);
    if (!id) continue;
    const meta = pinDisplayMeta(id, config, options.pins, options.hass, options.roomName);
    metaById.set(id, meta);
    if (meta.isHalfWidth) halfWidthCount += 1;
  }

  const initialSoloList = [...(options.pins.solo ?? [])];
  const soloSet = new Set(initialSoloList);

  const existingChips = new Map<string, HTMLElement>();
  for (const child of list.children) {
    if (!(child instanceof HTMLElement)) continue;
    const id = child.dataset.pinOrderEntity;
    if (id) existingChips.set(id, child);
  }

  const toggleSolo = (entityId: string) => {
    const state = pinOrderStates.get(list);
    if (!state) return;
    const nextSoloSet = new Set(state.solo);
    if (nextSoloSet.has(entityId)) nextSoloSet.delete(entityId);
    else nextSoloSet.add(entityId);
    const nextSolo = [...nextSoloSet];
    state.solo = nextSolo;
    const chip = [...list.children].find(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.pinOrderEntity === entityId,
    );
    const soloBtn = chip?.querySelector(":scope > .area-card-pin-order-solo");
    if (soloBtn instanceof HTMLElement) {
      updateSoloButtonState(soloBtn as SoloToggleButton, nextSoloSet.has(entityId));
    }
    renderLivePinPreview(
      state.preview,
      state.orderedIds,
      nextSolo,
      state.popupCards,
      state.metaById,
      state.hass,
      state.buttonConfig,
    );
    state.onReorderPins(state.orderedIds, nextSolo);
  };

  const togglePinMode = (entityId: string) => {
    const state = pinOrderStates.get(list);
    if (!state) return;
    const meta = state.metaById.get(entityId);
    if (!meta) return;
    const nextWhenOn = !meta.isWhenOn;
    const nextMode: "always" | "when-on" = nextWhenOn ? "when-on" : "always";
    const stateObj = state.hass.states?.[entityId];
    meta.isWhenOn = nextWhenOn;
    meta.isOffWhenOn = nextWhenOn && !entityPinActive(entityId, stateObj?.state);
    const chip = [...list.children].find(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.pinOrderEntity === entityId,
    );
    if (chip) {
      if (meta.isOffWhenOn) {
        if (chip.dataset.pinWhenOnOff !== "1") chip.dataset.pinWhenOnOff = "1";
      } else if (chip.dataset.pinWhenOnOff !== undefined) {
        delete chip.dataset.pinWhenOnOff;
      }
      const badgeBtn = chip.querySelector(":scope > .area-card-pin-order-badge");
      if (badgeBtn instanceof HTMLElement) {
        updatePinModeBadgeState(badgeBtn as PinModeBadgeButton, nextWhenOn);
      }
    }
    renderLivePinPreview(
      state.preview,
      state.orderedIds,
      state.solo,
      state.popupCards,
      state.metaById,
      state.hass,
      state.buttonConfig,
    );
    state.onTogglePinMode?.(entityId, nextMode);
  };

  const orderedChips: HTMLElement[] = [];
  for (const config of selected) {
    const id = pinEntityId(config);
    if (!id) continue;
    const meta = metaById.get(id)!;
    let chipEl = existingChips.get(id);
    if (!chipEl) {
      chipEl = document.createElement("div");
      chipEl.className = "area-card-pin-order-chip";
      chipEl.dataset.pinOrderEntity = id;

      const handleEl = document.createElement("ha-icon");
      handleEl.className = "area-card-pin-order-chip-handle";
      handleEl.setAttribute("icon", "mdi:drag-vertical");
      handleEl.setAttribute("aria-hidden", "true");

      const iconEl = document.createElement("ha-icon");
      iconEl.className = "area-card-pin-order-chip-icon";
      iconEl.setAttribute("icon", meta.icon);
      iconEl.setAttribute("aria-hidden", "true");

      const labelEl = document.createElement("span");
      labelEl.className = "area-card-pin-order-chip-label";
      labelEl.textContent = meta.label;

      chipEl.append(handleEl, iconEl, labelEl);
    } else {
      const iconEl = chipEl.querySelector(":scope > .area-card-pin-order-chip-icon");
      if (iconEl && iconEl.getAttribute("icon") !== meta.icon) iconEl.setAttribute("icon", meta.icon);
      const labelEl = chipEl.querySelector(":scope > .area-card-pin-order-chip-label");
      if (labelEl && labelEl.textContent !== meta.label) labelEl.textContent = meta.label;
    }

    if (meta.isOffWhenOn) {
      if (chipEl.dataset.pinWhenOnOff !== "1") chipEl.dataset.pinWhenOnOff = "1";
    } else if (chipEl.dataset.pinWhenOnOff !== undefined) {
      delete chipEl.dataset.pinWhenOnOff;
    }

    let badge = chipEl.querySelector(":scope > .area-card-pin-order-badge") as PinModeBadgeButton | null;
    if (!badge || badge.localName !== "button") {
      badge?.remove();
      badge = document.createElement("button") as PinModeBadgeButton;
      badge.type = "button";
      badge.className = "area-card-pin-order-badge";
      badge.addEventListener("click", (event) => {
        event.stopPropagation();
        if (badge?.pinEntityId) badge.onTogglePinMode?.(badge.pinEntityId);
      });
      const soloBtn = chipEl.querySelector(":scope > .area-card-pin-order-solo");
      chipEl.insertBefore(badge, soloBtn);
    }
    badge.pinEntityId = id;
    badge.onTogglePinMode = togglePinMode;
    updatePinModeBadgeState(badge, meta.isWhenOn);

    const showSoloBtn = meta.isHalfWidth && (halfWidthCount >= 2 || soloSet.has(id));
    let soloBtn = chipEl.querySelector(":scope > .area-card-pin-order-solo") as SoloToggleButton | null;
    if (showSoloBtn) {
      if (!soloBtn) {
        soloBtn = document.createElement("button") as SoloToggleButton;
        soloBtn.type = "button";
        soloBtn.className = "area-card-pin-order-solo";
        const btnIcon = document.createElement("ha-icon");
        btnIcon.setAttribute("aria-hidden", "true");
        soloBtn.append(btnIcon);
        soloBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          if (soloBtn?.pinEntityId) soloBtn.onToggleSolo?.(soloBtn.pinEntityId);
        });
        chipEl.append(soloBtn);
      }
      soloBtn.pinEntityId = id;
      soloBtn.onToggleSolo = toggleSolo;
      updateSoloButtonState(soloBtn, soloSet.has(id));
    } else {
      soloBtn?.remove();
    }

    orderedChips.push(chipEl);
  }

  for (let i = 0; i < orderedChips.length; i += 1) {
    const chip = orderedChips[i];
    const at = list.children[i] ?? null;
    if (at !== chip) list.insertBefore(chip, at);
  }
  while (list.children.length > orderedChips.length) {
    list.children[list.children.length - 1]?.remove();
  }

  renderLivePinPreview(
    preview,
    visibleOrder,
    initialSoloList,
    options.popupCards,
    metaById,
    options.hass,
    options.buttonConfig,
  );

  pinOrderStates.set(list, {
    orderedIds: [...visibleOrder],
    solo: initialSoloList,
    popupCards: options.popupCards,
    metaById,
    hass: options.hass,
    buttonConfig: options.buttonConfig,
    preview,
    onReorderPins: options.onReorderPins,
    onTogglePinMode: options.onTogglePinMode,
  });

  if (!pinOrderSortables.has(list)) {
    let initialOrder: string[] = [];
    let draggedId = "";

    const sortable = sortableFactory(list, {
      ...baseSortableOptions(),
      direction: "vertical",
      draggable: ".area-card-pin-order-chip",
      filter: ".area-card-pin-order-solo, .area-card-pin-order-badge",
      preventOnFilter: false,
      onStart: (evt) => {
        hydrateSortableGhost(evt.item);
        activeDragGrids.add(grid);
        sectionEl.classList.add("is-dragging");
        const state = pinOrderStates.get(list);
        initialOrder = containerOrderIds(list);
        draggedId = evt.item instanceof HTMLElement ? (evt.item.dataset.pinOrderEntity ?? "") : "";
        if (state && draggedId) {
          renderLivePinPreview(
            state.preview,
            initialOrder,
            state.solo,
            state.popupCards,
            state.metaById,
            state.hass,
            state.buttonConfig,
            draggedId,
          );
        }
      },
      onChange: () => {
        const state = pinOrderStates.get(list);
        if (!state) return;
        const liveOrder = containerOrderIds(list);
        renderLivePinPreview(
          state.preview,
          liveOrder,
          state.solo,
          state.popupCards,
          state.metaById,
          state.hass,
          state.buttonConfig,
          draggedId || null,
        );
      },
      onEnd: () => {
        activeDragGrids.delete(grid);
        sectionEl.classList.remove("is-dragging");
        const state = pinOrderStates.get(list);
        draggedId = "";
        if (!state) return;

        const nextOrder = containerOrderIds(list);
        renderLivePinPreview(
          state.preview,
          nextOrder,
          state.solo,
          state.popupCards,
          state.metaById,
          state.hass,
          state.buttonConfig,
          null,
        );
        state.orderedIds = [...nextOrder];

        const orderChanged =
          nextOrder.length === initialOrder.length &&
          nextOrder.some((v, idx) => v !== initialOrder[idx]);
        if (orderChanged) {
          state.onReorderPins(nextOrder, state.solo);
        }
      },
    });

    pinOrderSortables.set(list, sortable);
  }
}

function scopeSlotElements(grid: HTMLElement, scope: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const child of grid.children) {
    if (!(child instanceof HTMLElement)) continue;
    if (!child.classList.contains("card")) continue;
    if (child.dataset.editScope !== scope) continue;
    if (child.classList.contains("area-card-dragging")) continue;
    out.push(child);
  }
  return out;
}

function syncSortableContainer(
  container: HTMLElement,
  outerGrid: HTMLElement,
  editing: boolean,
  onReorderScope: (draggedId: string, scopeIds: string[]) => void,
  scopePrefix = "",
): void {
  let scopeIndex = 0;
  let draggableCount = 0;
  for (const cell of [...container.children]) {
    if (!(cell instanceof HTMLElement)) continue;
    cell.querySelector(":scope > .area-card-drag-handle")?.remove();
    if (
      cell.classList.contains(PIN_ORDER_CLASS) ||
      cell.classList.contains(BG_SECTION_CLASS) ||
      cell.classList.contains(THERMOSTAT_SECTION_CLASS)
    ) continue;
    if (isTitleCell(cell)) {
      scopeIndex += 1;
      delete cell.dataset.editDraggable;
      delete cell.dataset.editScope;
      delete cell.dataset.editEntity;
      continue;
    }
    const entityId = editing ? pinEntityId(rowConfig(cell)) : null;
    if (!editing || !entityId) {
      delete cell.dataset.editDraggable;
      delete cell.dataset.editScope;
      delete cell.dataset.editEntity;
      continue;
    }
    cell.dataset.editDraggable = "1";
    cell.dataset.editScope = scopePrefix ? `${scopePrefix}:${scopeIndex}` : String(scopeIndex);
    cell.dataset.editEntity = entityId;
    draggableCount += 1;
  }

  if (!editing || (scopePrefix && draggableCount === 0)) {
    sectionSortables.get(container)?.destroy();
    sectionSortables.delete(container);
    sectionReorderCallbacks.delete(container);
    return;
  }

  sectionReorderCallbacks.set(container, onReorderScope);

  if (!sectionSortables.has(container)) {
    let initialScopeIds: string[] = [];
    const sortable = sortableFactory(container, {
      ...baseSortableOptions(),
      draggable: ".card[data-edit-draggable='1']",
      filter:
        ".area-card-pin-switch, .area-card-pin-menu, .area-card-bg-option, .area-card-thermostat-option, .area-card-thermostat-more",
      preventOnFilter: false,
      onStart: (evt) => {
        hydrateSortableGhost(evt.item);
        activeDragGrids.add(outerGrid);
        activeDragGrids.add(container);
        const scope = evt.item instanceof HTMLElement ? evt.item.dataset.editScope : undefined;
        initialScopeIds = scope
          ? scopeSlotElements(container, scope)
              .map((el) => el.dataset.editEntity)
              .filter((id): id is string => Boolean(id))
          : [];
      },
      onMove: (evt) => {
        const dragScope = evt.dragged instanceof HTMLElement ? evt.dragged.dataset.editScope : undefined;
        const targetScope = evt.related instanceof HTMLElement ? evt.related.dataset.editScope : undefined;
        return canDropInScope(dragScope, targetScope);
      },
      onEnd: (evt) => {
        activeDragGrids.delete(outerGrid);
        activeDragGrids.delete(container);
        if (!(evt.item instanceof HTMLElement)) return;
        const scope = evt.item.dataset.editScope;
        const fromId = evt.item.dataset.editEntity;
        if (!scope || !fromId) return;
        const scopeIds = scopeSlotElements(container, scope)
          .map((el) => el.dataset.editEntity)
          .filter((id): id is string => Boolean(id));
        const changed =
          scopeIds.length === initialScopeIds.length &&
          scopeIds.some((id, idx) => id !== initialScopeIds[idx]);
        if (changed) {
          sectionReorderCallbacks.get(container)?.(fromId, scopeIds);
        }
      },
    });
    sectionSortables.set(container, sortable);
  }
}

export function syncSectionDragOrder(
  root: ParentNode,
  options: {
    editing: boolean;
    onReorderScope: (draggedId: string, scopeIds: string[]) => void;
  },
): void {
  const grid = root.querySelector(`.${BUBBLE_CARDS_GRID}`);
  if (!(grid instanceof HTMLElement)) return;
  if (activeDragGrids.has(grid)) {
    if (options.editing) return;
    activeDragGrids.delete(grid);
  }

  const sectionGrids = popupSectionGrids(grid);
  if (sectionGrids.length > 0) {
    sectionSortables.get(grid)?.destroy();
    sectionSortables.delete(grid);
    sectionReorderCallbacks.delete(grid);
    sectionGrids.forEach((sectionGrid, idx) => {
      const prefix = sectionGrid.dataset.section || `section-${idx}`;
      syncSortableContainer(sectionGrid, grid, options.editing, options.onReorderScope, prefix);
    });
    return;
  }

  syncSortableContainer(grid, grid, options.editing, options.onReorderScope);
}
