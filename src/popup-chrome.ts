import type { PresenceBadge } from "./button-config";
import { UNAVAILABLE_ICON_STYLES } from "./button-layout";
import type { AreaIdentitySummary } from "./frigate-identity";
import { isCameraSectionCard } from "./section-card";
import {
  BUBBLE_CARDS_GRID,
  PAGE_COLUMN_CLASS,
  PAGE_COLUMNS_CLASS,
  SECTION_CARD_TYPE,
  SECTION_GRID_CLASS,
  SECTION_HEADER_CLASS,
} from "./tags";

export const ROOM_PAGE_WIDE_BREAKPOINT = 840;
export const ROOM_PAGE_THREE_COL_BREAKPOINT = 1240;
const ROOM_PAGE_GAP = 16;
const HYDRATION_SETTLE_MS = 1500;
const ROOM_PAGE_STYLE_ID = "area-card-room-page-style";

/** Maximum number of room-page columns for a given container width. */
export function roomPageColumnCount(containerWidth: number): 1 | 2 | 3 {
  if (!Number.isFinite(containerWidth) || containerWidth < ROOM_PAGE_WIDE_BREAKPOINT) return 1;
  if (containerWidth < ROOM_PAGE_THREE_COL_BREAKPOINT) return 2;
  return 3;
}

/** Centered page max-width matched to the active number of columns. */
export function roomPageMaxWidth(activeCols: number): number {
  if (activeCols >= 3) return 1480;
  if (activeCols === 2) return 1136;
  return 680;
}

/**
 * Distribute section cards into `columnCount` vertical columns using shortest-column-first
 * packing (ties broken left-to-right), capping columns to `items.length` so sparse rooms
 * stay centered without empty trailing tracks.
 */
export function packCardsIntoColumns<T>(
  items: readonly { item: T; height: number }[],
  columnCount: number,
  gap = ROOM_PAGE_GAP,
): T[][] {
  if (items.length === 0) return [];
  const colsCount = Math.max(1, Math.min(Math.floor(columnCount) || 1, items.length));
  if (colsCount === 1) return [items.map((entry) => entry.item)];

  const cols: T[][] = Array.from({ length: colsCount }, () => []);
  const heights = new Array<number>(colsCount).fill(0);

  for (const { item, height } of items) {
    let best = 0;
    for (let i = 1; i < colsCount; i += 1) {
      if (heights[i] < heights[best]) best = i;
    }
    cols[best].push(item);
    heights[best] += (cols[best].length > 1 ? gap : 0) + Math.max(1, height);
  }

  return cols;
}

/**
 * Full-bleed room page shell built on Bubble's popup container (Option A):
 * covers HA app chrome, removes dialog rounding/margins/grabber, and gives the
 * page its own full-height scroll container.
 */
const ROOM_PAGE_SHELL_CHROME = [
  ".bubble-pop-up:not(.editor) {",
  "  position: fixed !important;",
  "  inset: 0 !important;",
  "  top: 0 !important;",
  "  right: 0 !important;",
  "  bottom: 0 !important;",
  "  left: 0 !important;",
  "  inset-inline-start: 0 !important;",
  "  inset-inline-end: 0 !important;",
  "  width: 100vw !important;",
  "  min-width: 100vw !important;",
  "  max-width: 100vw !important;",
  "  height: 100dvh !important;",
  "  max-height: 100dvh !important;",
  "  margin: 0 !important;",
  "  margin-inline-start: 0 !important;",
  "  border-radius: 0 !important;",
  "  gap: 0 !important;",
  "  box-shadow: none !important;",
  "  z-index: 100 !important;",
  "  background-color: var(--primary-background-color, var(--lovelace-background, var(--ha-card-background))) !important;",
  "}",
  ".bubble-pop-up:not(.editor)::before,",
  ".bubble-pop-up:not(.editor)::after,",
  ".bubble-pop-up:not(.editor) > .bubble-header-container::before {",
  "  display: none !important;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-pop-up-background {",
  "  border-radius: 0 !important;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-header-container {",
  "  align-items: center !important;",
  "  gap: 8px !important;",
  "  min-height: 56px !important;",
  "  padding: calc(10px + var(--safe-area-inset-top, 0px)) 16px 10px !important;",
  "  border-bottom: 1px solid var(--divider-color, rgba(127, 127, 127, 0.16));",
  "  z-index: 3;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-header-container > .bubble-header {",
  "  align-items: center;",
  "  min-width: 0;",
  "  margin-inline-end: 8px;",
  "  padding: 0;",
  "  min-height: 40px;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-header-container > .bubble-header .bubble-name {",
  "  font-size: 20px !important;",
  "  font-weight: 600 !important;",
  "  line-height: 1.25 !important;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-header-container > .area-card-page-back {",
  "  flex: 0 0 auto;",
  "  width: 36px !important;",
  "  height: 36px !important;",
  "  background-color: transparent !important;",
  "  border: none !important;",
  "  border-radius: 50% !important;",
  "  color: var(--primary-text-color) !important;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-header-container > .area-card-page-back:hover,",
  ".bubble-pop-up:not(.editor) > .bubble-header-container > .area-card-page-back:focus-visible {",
  "  background-color: color-mix(in srgb, var(--primary-text-color) 10%, transparent) !important;",
  "}",
  ".bubble-pop-up:not(.editor) > .bubble-pop-up-container {",
  "  position: relative;",
  "  z-index: 1;",
  "  flex: 1 1 auto !important;",
  "  min-height: 0 !important;",
  "  margin-top: 0 !important;",
  "  padding: 16px 16px calc(32px + var(--safe-area-inset-bottom, 0px)) !important;",
  "  overflow-y: auto !important;",
  "  overflow-x: hidden !important;",
  "  overscroll-behavior: contain;",
  "  mask-image: none !important;",
  "  -webkit-mask-image: none !important;",
  "  clip-path: none !important;",
  "  -webkit-clip-path: none !important;",
  "  border-radius: 0 !important;",
  "  box-sizing: border-box;",
  "}",
  `@media (min-width: ${ROOM_PAGE_WIDE_BREAKPOINT}px) {`,
  "  .bubble-pop-up:not(.editor) > .bubble-header-container {",
  "    padding-inline: 24px !important;",
  "  }",
  "  .bubble-pop-up:not(.editor) > .bubble-pop-up-container {",
  "    padding: 20px 24px calc(36px + var(--safe-area-inset-bottom, 0px)) !important;",
  "  }",
  "}",
].join("\n");

/** Header title has no fill, with or without a picture. Picture rules are appended when one exists. */
const POPUP_TITLE_CHROME = [
  ".bubble-pop-up > .bubble-header-container > .bubble-header .bubble-button-card-container {",
  "  background: none !important;",
  "  box-shadow: none !important;",
  "}",
  ".bubble-pop-up > .bubble-header-container > .bubble-header .bubble-background,",
  ".bubble-pop-up > .bubble-header-container > .bubble-header .bubble-button-card-container > ha-ripple {",
  "  display: none !important;",
  "}",
].join("\n");

/** White text on the header that actually renders, only when a picture sits behind it. */
const POPUP_TITLE_ON_PICTURE = [
  ".bubble-pop-up > .bubble-header-container > .bubble-header .bubble-name,",
  ".bubble-pop-up > .bubble-header-container > .bubble-header .bubble-state {",
  "  color: #fff !important;",
  "  text-shadow: 0 1px 2px rgba(0,0,0,.65);",
  "}",
  ".bubble-pop-up > .bubble-header-container > .area-card-page-back {",
  "  color: #fff !important;",
  "}",
].join("\n");

function headerPresencePillStyles(overPicture: boolean): string {
  const occupiedBg = overPicture
    ? "rgba(76, 175, 80, 0.34)"
    : "color-mix(in srgb, var(--success-color, #4caf50) 20%, transparent)";
  const occupiedColor = overPicture ? "#d7ffd9" : "var(--success-color, #4caf50)";
  const idleBg = overPicture
    ? "rgba(255, 255, 255, 0.16)"
    : "color-mix(in srgb, var(--secondary-text-color, #888) 16%, transparent)";
  const idleColor = overPicture ? "rgba(255, 255, 255, 0.88)" : "var(--secondary-text-color)";
  return [
    ".bubble-header .area-card-name-row {",
    "  display: flex;",
    "  align-items: center;",
    "  gap: 8px;",
    "  min-width: 0;",
    "  max-width: 100%;",
    "}",
    ".bubble-header .area-card-name-row > .bubble-name {",
    "  display: block !important;",
    "  min-width: 0;",
    "  overflow: hidden;",
    "  text-overflow: ellipsis;",
    "  white-space: nowrap !important;",
    "}",
    ".bubble-header .area-card-presence-pill {",
    "  display: inline-flex;",
    "  align-items: center;",
    "  flex-shrink: 0;",
    "  white-space: nowrap;",
    "  padding: 2px 8px;",
    "  border-radius: 999px;",
    "  font-size: 11px;",
    "  font-weight: 600;",
    "  line-height: 16px;",
    "  letter-spacing: 0.01em;",
    `  background: ${idleBg};`,
    `  color: ${idleColor};`,
    "  text-shadow: none;",
    "}",
    '.bubble-header .area-card-presence-pill[data-occupied="1"] {',
    `  background: ${occupiedBg};`,
    `  color: ${occupiedColor};`,
    "}",
    ".bubble-header .area-card-presence-icon {",
    "  --mdc-icon-size: 12px;",
    "  display: inline-flex;",
    "  align-items: center;",
    "  justify-content: center;",
    "  margin-right: 3px;",
    "}",
    ".bubble-header .area-card-presence-identity {",
    "  --mdc-icon-size: 12px;",
    "  display: inline-flex;",
    "  align-items: center;",
    "  justify-content: center;",
    "  margin-left: 3px;",
    "}",
    // Keep the warning in reach when the header actions leave little title space.
    "@media (max-width: 520px) {",
    "  .bubble-header .area-card-name-row:has(.area-card-unavailable) {",
    "    display: grid;",
    "    grid-template-columns: minmax(0, auto) 24px;",
    "    gap: 2px 4px;",
    "  }",
    "  .bubble-header .area-card-name-row:has(.area-card-unavailable) .area-card-presence-pill {",
    "    grid-area: 2 / 1 / auto / -1;",
    "    justify-self: start;",
    "    max-width: 100%;",
    "    box-sizing: border-box;",
    "    overflow: hidden;",
    "  }",
    "  .bubble-header .bubble-name-container:has(.area-card-unavailable) {",
    "    margin-inline: 0;",
    "  }",
    "}",
    "@media (max-width: 440px) {",
    "  .bubble-header:has(.area-card-unavailable) .bubble-container,",
    "  .bubble-header:has(.area-card-unavailable) .bubble-wrapper {",
    "    border-radius: 0 !important;",
    "  }",
    "  .bubble-pop-up:not(.editor) > .bubble-header-container > .bubble-header:has(.area-card-unavailable) .bubble-name {",
    "    font-size: 18px !important;",
    "    mask-image: none !important;",
    "  }",
    "  .bubble-header:has(.area-card-unavailable) .bubble-icon-container {",
    "    display: none !important;",
    "  }",
    "}",
  ].join("\n");
}

/**
 * Room-page section grid and section-card layout styles.
 * Injected directly into the popup shadow root because Bubble rewrites `config.styles`
 * with `:not(.area-card-bubbles-grid-container, .area-card-bubbles-grid-container *)`.
 */
export function roomPageGridStyles(): string {
  return [
    `.bubble-pop-up-container > .${BUBBLE_CARDS_GRID} {`,
    "  --grid-column-count: 12;",
    "  --row-gap: 16px;",
    "  --column-gap: 16px;",
    "  width: 100%;",
    "  max-width: var(--area-card-page-max-width, 1480px);",
    "  margin: 0 auto;",
    "  align-items: start;",
    "  box-sizing: border-box;",
    "}",
    `.bubble-pop-up-container > .${BUBBLE_CARDS_GRID}[data-room-columns] {`,
    "  display: flex;",
    "  flex-direction: column;",
    "  align-items: stretch;",
    `  gap: ${ROOM_PAGE_GAP}px;`,
    "}",
    `.bubble-pop-up-container > .${BUBBLE_CARDS_GRID}[data-room-columns] > .card {`,
    "  width: 100%;",
    "  min-width: 0;",
    "  box-sizing: border-box;",
    "}",
    `.${PAGE_COLUMNS_CLASS} {`,
    "  display: flex;",
    "  flex-direction: row;",
    "  align-items: flex-start;",
    "  justify-content: center;",
    `  gap: ${ROOM_PAGE_GAP}px;`,
    "  width: 100%;",
    "  box-sizing: border-box;",
    "}",
    `.${PAGE_COLUMN_CLASS} {`,
    "  display: flex;",
    "  flex-direction: column;",
    `  gap: ${ROOM_PAGE_GAP}px;`,
    "  flex: 1 1 0;",
    "  min-width: 0;",
    "  box-sizing: border-box;",
    "}",
    `.${PAGE_COLUMN_CLASS} > .card {`,
    "  position: relative;",
    "  width: 100%;",
    "  min-width: 0;",
    "  border-radius: var(--ha-card-border-radius, var(--ha-border-radius-lg));",
    "  box-sizing: border-box;",
    "}",
    `.${PAGE_COLUMN_CLASS} > .card:has(> *) {`,
    "  display: block;",
    "}",
    `.${PAGE_COLUMN_CLASS} > .card:has(> *[hidden]) {`,
    "  display: none;",
    "}",
    `@media (max-width: ${ROOM_PAGE_WIDE_BREAKPOINT - 1}px) {`,
    `  .bubble-pop-up-container > .${BUBBLE_CARDS_GRID} > .card {`,
    "    grid-column: 1 / -1 !important;",
    "  }",
    "}",
    ".area-card-section-card {",
    "  display: block;",
    "  width: 100%;",
    "  box-sizing: border-box;",
    "}",
    ".area-card-section-surface {",
    "  display: flex;",
    "  flex-direction: column;",
    "  gap: 8px;",
    "  padding: 12px 14px 14px;",
    "  border-radius: var(--area-card-section-border-radius, min(var(--ha-card-border-radius, 20px), 24px));",
    "  background: var(--ha-card-background, var(--card-background-color, rgba(127, 127, 127, 0.08)));",
    "  backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);",
    "  border: 1px solid var(--ha-card-border-color, var(--divider-color, rgba(127, 127, 127, 0.16)));",
    "  box-shadow: var(--ha-card-box-shadow, none);",
    "  box-sizing: border-box;",
    "}",
    '.area-card-section-card[data-section="status"] > .area-card-section-surface {',
    "  padding: 10px 14px 12px;",
    "}",
    `.${SECTION_HEADER_CLASS} {`,
    "  --mush-title-padding: 2px 2px 4px;",
    "  --mush-title-font-size: 18px;",
    "  --mush-title-line-height: 24px;",
    "  --mush-title-font-weight: 600;",
    "}",
    `.${SECTION_GRID_CLASS} {`,
    "  display: grid;",
    "  grid-template-columns: repeat(12, minmax(0, 1fr));",
    "  grid-auto-rows: auto;",
    "  gap: 8px;",
    "  width: 100%;",
    "  box-sizing: border-box;",
    "}",
    `.${SECTION_GRID_CLASS} > .card {`,
    "  position: relative;",
    "  min-width: 0;",
    "  grid-column: span min(var(--column-size, 12), 12);",
    "}",
    `.${SECTION_GRID_CLASS} > .card.full-width {`,
    "  grid-column: 1 / -1;",
    "}",
    `.${SECTION_GRID_CLASS} > .card > hui-card {`,
    "  display: block;",
    "  width: 100%;",
    "}",
    "hui-media-control-card {",
    "  cursor: pointer;",
    "}",
    `@media (min-width: ${ROOM_PAGE_WIDE_BREAKPOINT}px) {`,
    `  .area-card-section-card[data-section="security"][data-multi-camera="1"] .${SECTION_GRID_CLASS} > .card[data-camera="1"] {`,
    "    grid-column: span 6;",
    "  }",
    "}",
    ".bubble-pop-up-container > .area-card-section-add-row {",
    "  width: 100%;",
    "  max-width: var(--area-card-page-max-width, 1480px);",
    "  margin: 12px auto 24px;",
    "  padding: 0 2px;",
    "  justify-content: center;",
    "}",
  ].join("\n");
}

interface RoomColumnsState {
  cardOrder: WeakMap<Element, number>;
  nextOrder: number;
  cardSetKey: string;
  maxCols: number;
  openedAt: number;
  packedHeights: WeakMap<Element, { height: number; measured: boolean }>;
  assignments: WeakMap<Element, number>;
  observedContainer?: Element;
  containerObserver?: ResizeObserver;
  cardObserver?: ResizeObserver;
  observedCards: Set<Element>;
  rafId: number | null;
}

const roomColumnsStates = new WeakMap<HTMLElement, RoomColumnsState>();

function sectionCardMeta(cell: Element): {
  isSection: boolean;
  section: string;
  fullWidth: boolean;
  multiCamera: boolean;
  estimatedRows: number;
} {
  const sectionEl = cell.querySelector("area-card-section-card, area-card-local-section-card") as
    | (HTMLElement & { getCardSize?: () => number })
    | null;
  const huiCard = cell.querySelector(":scope > hui-card") as
    | (Element & { config?: Record<string, unknown> })
    | null;
  const cfg = huiCard?.config;
  const cfgType = typeof cfg?.type === "string" ? cfg.type : "";
  const isSection =
    Boolean(sectionEl) ||
    cfgType === SECTION_CARD_TYPE ||
    cfgType === "custom:area-card-local-section-card";
  const section =
    sectionEl?.dataset?.section ||
    (typeof cfg?.section === "string" ? cfg.section : "");
  const cfgCols =
    cfg?.grid_options && typeof cfg.grid_options === "object"
      ? (cfg.grid_options as { columns?: unknown }).columns
      : undefined;
  const fullWidth =
    sectionEl?.dataset?.fullWidth === "1" ||
    (typeof cfgCols === "number" && cfgCols >= 12) ||
    cell.classList.contains("full-width");
  const cardCount = Array.isArray(cfg?.cards)
    ? cfg.cards.length
    : sectionEl?.querySelectorAll(`.${SECTION_GRID_CLASS} > .card`).length ?? 0;
  const cameraCount = Array.isArray(cfg?.cards)
    ? cfg.cards.filter(
        (card): card is Record<string, unknown> =>
          Boolean(card) && typeof card === "object" && !Array.isArray(card) && isCameraSectionCard(card),
      ).length
    : sectionEl?.querySelectorAll(`.${SECTION_GRID_CLASS} > .card[data-camera="1"]`).length ?? 0;
  const multiCamera =
    sectionEl?.dataset?.multiCamera === "1" || (section === "security" && cameraCount > 1);
  const estimatedRows =
    typeof sectionEl?.getCardSize === "function"
      ? sectionEl.getCardSize()
      : Math.max(1, cardCount + 1);
  return { isSection, section, fullWidth, multiCamera, estimatedRows };
}

function measureCardHeight(cell: Element, estimatedRows: number): { height: number; measured: boolean } {
  if (typeof cell.getBoundingClientRect === "function") {
    const h = Math.round(cell.getBoundingClientRect().height);
    if (h >= 40) return { height: h, measured: true };
  }
  return { height: Math.max(1, estimatedRows) * 64 + 56, measured: false };
}

function resolvePageWidth(root: ParentNode, grid: HTMLElement, explicit?: number): number {
  if (typeof explicit === "number" && Number.isFinite(explicit) && explicit > 0) return explicit;
  const container = root.querySelector(".bubble-pop-up-container") as HTMLElement | null;
  if (container) {
    if (typeof container.getBoundingClientRect === "function") {
      const w = Math.round(container.getBoundingClientRect().width);
      if (w > 0) return w;
    }
    if (container.clientWidth > 0) return container.clientWidth;
  }
  if (grid.parentElement && grid.parentElement.clientWidth > 0) return grid.parentElement.clientWidth;
  if (typeof window !== "undefined" && Number.isFinite(window.innerWidth) && window.innerWidth > 0) {
    return window.innerWidth;
  }
  return 1200;
}

function setChildOrder(parent: Element, desired: readonly Element[]): void {
  for (let i = 0; i < desired.length; i += 1) {
    const node = desired[i];
    const current = parent.children[i] ?? null;
    if (current !== node) parent.insertBefore(node, current);
  }
  while (parent.children.length > desired.length) {
    const last = parent.children[parent.children.length - 1];
    if (last) last.remove();
    else break;
  }
}

function scheduleRelayout(root: ParentNode, state: RoomColumnsState): void {
  if (state.rafId !== null) return;
  const run = () => {
    state.rafId = null;
    syncRoomPageLayout(root);
  };
  if (typeof requestAnimationFrame === "function") {
    state.rafId = requestAnimationFrame(run);
  } else {
    run();
  }
}

function syncRoomPageColumns(
  root: ParentNode,
  options?: { resetHydration?: boolean; containerWidth?: number },
): void {
  const grid = root.querySelector(`.${BUBBLE_CARDS_GRID}`);
  if (!(grid instanceof HTMLElement)) return;

  let state = roomColumnsStates.get(grid);
  if (!state) {
    state = {
      cardOrder: new WeakMap(),
      nextOrder: 0,
      cardSetKey: "",
      maxCols: 0,
      openedAt: Date.now(),
      packedHeights: new WeakMap(),
      assignments: new WeakMap(),
      observedCards: new Set(),
      rafId: null,
    };
    roomColumnsStates.set(grid, state);
  }
  if (options?.resetHydration) {
    state.openedAt = Date.now();
  }

  // Collect edit-mode sections (top full-width panels) and all `.card` wrappers.
  const editSections: Element[] = [];
  const existingGroups: HTMLElement[] = [];
  const rawCards: Element[] = [];

  for (const child of [...grid.children]) {
    if (child.classList.contains(PAGE_COLUMNS_CLASS)) {
      if (child instanceof HTMLElement) existingGroups.push(child);
      for (const col of [...child.children]) {
        if (!col.classList.contains(PAGE_COLUMN_CLASS)) continue;
        for (const card of [...col.children]) {
          if (card.classList.contains("card")) rawCards.push(card);
        }
      }
      continue;
    }
    if (child.classList.contains("card")) {
      rawCards.push(child);
      continue;
    }
    editSections.push(child);
  }

  if (rawCards.length === 0) return;

  const entries = rawCards.map((card) => {
    let order = state.cardOrder.get(card);
    if (order === undefined) {
      order = state.nextOrder++;
      state.cardOrder.set(card, order);
    }
    const meta = sectionCardMeta(card);
    return { card, order, meta };
  });

  // Leave legacy flat Bubble grids (no section cards) untouched.
  if (entries.every((e) => !e.meta.isSection)) return;

  entries.sort((a, b) => a.order - b.order);

  // Split into full-width bands and consecutive column-card groups.
  type Segment =
    | { kind: "full"; card: Element; multiCamera: boolean }
    | { kind: "columns"; items: typeof entries };
  const segments: Segment[] = [];
  for (const entry of entries) {
    if (entry.meta.fullWidth) {
      segments.push({ kind: "full", card: entry.card, multiCamera: entry.meta.multiCamera });
    } else {
      const prev = segments[segments.length - 1];
      if (prev && prev.kind === "columns") prev.items.push(entry);
      else segments.push({ kind: "columns", items: [entry] });
    }
  }

  const width = resolvePageWidth(root, grid, options?.containerWidth);
  const maxCols = roomPageColumnCount(width);
  const cardSetKey = entries
    .map((e) => `${e.order}:${e.meta.section}:${e.meta.fullWidth ? 1 : 0}`)
    .join("|");

  const now = Date.now();
  const inHydrationWindow = now - state.openedAt <= HYDRATION_SETTLE_MS;
  let needsRepack = state.cardSetKey !== cardSetKey || state.maxCols !== maxCols;

  const currentMeasurements = new Map<Element, { height: number; measured: boolean }>();
  for (const seg of segments) {
    if (seg.kind !== "columns") continue;
    for (const entry of seg.items) {
      const m = measureCardHeight(entry.card, entry.meta.estimatedRows);
      currentMeasurements.set(entry.card, m);
      if (!needsRepack) {
        const prev = state.packedHeights.get(entry.card);
        if (!prev) {
          needsRepack = true;
        } else if (!prev.measured && m.measured) {
          needsRepack = true;
        } else if (inHydrationWindow && m.measured && Math.abs(m.height - prev.height) >= 24) {
          needsRepack = true;
        }
      }
    }
  }

  if (state.cardSetKey !== cardSetKey) {
    state.openedAt = now;
  }

  const desiredTopChildren: Element[] = [...editSections];
  let groupCursor = 0;
  let effectiveMaxCols = 1;
  let hasMultiCamera = false;

  for (const seg of segments) {
    if (seg.kind === "full") {
      if (seg.multiCamera) hasMultiCamera = true;
      desiredTopChildren.push(seg.card);
      continue;
    }

    const activeCols = Math.min(maxCols, seg.items.length);
    if (activeCols > effectiveMaxCols) effectiveMaxCols = activeCols;

    let columns: Element[][];
    if (needsRepack || activeCols <= 1) {
      columns = packCardsIntoColumns(
        seg.items.map((e) => ({
          item: e.card,
          height: currentMeasurements.get(e.card)?.height ?? 120,
        })),
        activeCols,
        ROOM_PAGE_GAP,
      );
      for (let colIdx = 0; colIdx < columns.length; colIdx += 1) {
        for (const card of columns[colIdx]) {
          state.assignments.set(card, colIdx);
          const m = currentMeasurements.get(card);
          if (m) state.packedHeights.set(card, m);
        }
      }
    } else {
      columns = Array.from({ length: activeCols }, () => []);
      for (const entry of seg.items) {
        const assigned = state.assignments.get(entry.card) ?? 0;
        const idx = Math.max(0, Math.min(activeCols - 1, assigned));
        columns[idx].push(entry.card);
      }
    }

    const groupEl = existingGroups[groupCursor++] ?? document.createElement("div");
    if (!groupEl.classList.contains(PAGE_COLUMNS_CLASS)) groupEl.className = PAGE_COLUMNS_CLASS;
    if (groupEl.dataset.columns !== String(columns.length)) {
      groupEl.dataset.columns = String(columns.length);
    }

    const existingCols = [...groupEl.children].filter(
      (c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains(PAGE_COLUMN_CLASS),
    );
    const desiredCols: HTMLElement[] = [];
    for (let colIdx = 0; colIdx < columns.length; colIdx += 1) {
      const colEl = existingCols[colIdx] ?? document.createElement("div");
      if (!colEl.classList.contains(PAGE_COLUMN_CLASS)) colEl.className = PAGE_COLUMN_CLASS;
      setChildOrder(colEl, columns[colIdx]);
      desiredCols.push(colEl);
    }
    setChildOrder(groupEl, desiredCols);
    desiredTopChildren.push(groupEl);
  }

  setChildOrder(grid, desiredTopChildren);

  state.cardSetKey = cardSetKey;
  state.maxCols = maxCols;

  const pageCols = hasMultiCamera ? Math.max(effectiveMaxCols, Math.min(maxCols, 2)) : effectiveMaxCols;
  if (grid.dataset.roomColumns !== String(pageCols)) {
    grid.dataset.roomColumns = String(pageCols);
  }
  const maxWidthPx = `${roomPageMaxWidth(pageCols)}px`;
  const popUpContainer = root.querySelector(".bubble-pop-up-container");
  const varTarget = popUpContainer instanceof HTMLElement ? popUpContainer : grid;
  const prevVar =
    typeof varTarget.style.getPropertyValue === "function"
      ? varTarget.style.getPropertyValue("--area-card-page-max-width")
      : (varTarget.style as unknown as Record<string, string>)["--area-card-page-max-width"];
  if (prevVar !== maxWidthPx) {
    varTarget.style.setProperty("--area-card-page-max-width", maxWidthPx);
  }

  // Watch container width for breakpoint transitions and cards for initial hydration settling.
  if (typeof ResizeObserver === "function") {
    const targetContainer =
      popUpContainer instanceof HTMLElement ? popUpContainer : grid.parentElement;
    if (targetContainer && state.observedContainer !== targetContainer) {
      state.containerObserver?.disconnect();
      const capturedState = state;
      state.containerObserver = new ResizeObserver(() => {
        const nextWidth = resolvePageWidth(root, grid);
        if (roomPageColumnCount(nextWidth) !== capturedState.maxCols) {
          scheduleRelayout(root, capturedState);
        }
      });
      state.containerObserver.observe(targetContainer);
      state.observedContainer = targetContainer;
    }

    if (!state.cardObserver) {
      const capturedState = state;
      state.cardObserver = new ResizeObserver(() => {
        const elapsed = Date.now() - capturedState.openedAt;
        if (elapsed <= HYDRATION_SETTLE_MS) {
          scheduleRelayout(root, capturedState);
          return;
        }
        for (const card of capturedState.observedCards) {
          const prev = capturedState.packedHeights.get(card);
          if (prev && !prev.measured) {
            scheduleRelayout(root, capturedState);
            return;
          }
        }
      });
    }

    const currentColumnCards = new Set<Element>();
    for (const seg of segments) {
      if (seg.kind !== "columns") continue;
      for (const entry of seg.items) {
        currentColumnCards.add(entry.card);
        if (!state.observedCards.has(entry.card)) {
          state.cardObserver.observe(entry.card);
          state.observedCards.add(entry.card);
        }
      }
    }
    for (const prevCard of [...state.observedCards]) {
      if (!currentColumnCards.has(prevCard)) {
        state.cardObserver.unobserve(prevCard);
        state.observedCards.delete(prevCard);
      }
    }
  }
}

/** Inject the room-page responsive column styles and pack section cards into centered columns. */
export function syncRoomPageLayout(
  root: ParentNode,
  options?: { resetHydration?: boolean; containerWidth?: number },
): void {
  const host = root as ParentNode & {
    querySelector?: (selector: string) => Element | null;
    append?: (node: Node) => void;
    appendChild?: (node: Node) => Node;
  };
  if (typeof host.querySelector !== "function") return;
  const existing = host.querySelector(`#${ROOM_PAGE_STYLE_ID}`);
  const css = roomPageGridStyles();
  if (existing) {
    if (existing.textContent !== css) existing.textContent = css;
  } else {
    const style = document.createElement("style");
    style.id = ROOM_PAGE_STYLE_ID;
    style.textContent = css;
    if (typeof host.append === "function") host.append(style);
    else host.appendChild?.(style);
  }
  syncRoomPageColumns(root, options);
}

/**
 * Pin-switch layout. Bubble rewrites popup `styles` and appends a `:not()` that
 * excludes `.area-card-bubbles-grid-container` and everything inside it, so these
 * rules never match when they ride along in that stylesheet. `syncPinToggles`
 * injects this text in its own style element.
 */
export function pinSwitchStyles(): string {
  return [
    `.${SECTION_GRID_CLASS} > .card:has(> .area-card-pin-switch),`,
    `.${BUBBLE_CARDS_GRID} > .card:has(> .area-card-pin-switch) {`,
    "  display: flex !important;",
    "  align-items: center;",
    "  gap: 8px;",
    "}",
    `.${SECTION_GRID_CLASS} > .card:has(> .area-card-pin-switch) > :not(.area-card-pin-switch):not(.area-card-battery-readout),`,
    `.${BUBBLE_CARDS_GRID} > .card:has(> .area-card-pin-switch) > :not(.area-card-pin-switch):not(.area-card-battery-readout) {`,
    "  flex: 1 1 auto;",
    "  min-width: 0;",
    "}",
    ".area-card-pin-switch {",
    "  flex: 0 0 auto;",
    "  position: relative;",
    "}",
    ".area-card-pin-switch-trigger {",
    "  display: inline-flex;",
    "  align-items: center;",
    "  justify-content: center;",
    "  box-sizing: border-box;",
    "  width: 36px;",
    "  height: 36px;",
    "  padding: 0;",
    "  border: none;",
    "  border-radius: 8px;",
    "  background: transparent;",
    "  color: var(--primary-text-color);",
    "  cursor: pointer;",
    "  --mdc-icon-size: 24px;",
    "}",
    ".area-card-pin-switch-trigger:hover,",
    ".area-card-pin-switch-trigger[aria-expanded=\"true\"] {",
    "  background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);",
    "}",
    '.area-card-pin-switch-trigger[data-pin-mode="always"],',
    '.area-card-pin-switch-trigger[data-pin-mode="when-on"],',
    '.area-card-pin-switch-trigger[data-pin-mode="chip"],',
    '.area-card-pin-switch-trigger[data-pin-mode="background"] {',
    "  color: var(--primary-color);",
    "  opacity: 1;",
    "}",
    '.area-card-pin-switch-trigger[data-pin-mode="hidden"] {',
    "  opacity: 0.45;",
    "}",
    ".area-card-pin-menu {",
    "  position: fixed;",
    "  inset: auto;",
    "  width: max-content;",
    "  height: max-content;",
    "  max-width: min(320px, calc(100vw - 16px));",
    "  max-height: 70vh;",
    "  margin: 0;",
    "  padding: 6px;",
    "  overflow: auto;",
    "  border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));",
    "  border-radius: 12px;",
    "  background: var(--card-background-color, var(--primary-background-color, var(--ha-card-background)));",
    "  color: var(--primary-text-color);",
    "  box-shadow: var(--ha-card-box-shadow, 0 4px 16px rgba(0, 0, 0, 0.28));",
    "}",
    ".area-card-pin-option {",
    "  display: flex;",
    "  align-items: center;",
    "  gap: 12px;",
    "  width: 100%;",
    "  min-height: 40px;",
    "  margin: 0;",
    "  padding: 8px 12px;",
    "  border: none;",
    "  border-radius: 8px;",
    "  background: transparent;",
    "  color: inherit;",
    "  font: inherit;",
    "  font-size: 14px;",
    "  line-height: 20px;",
    "  text-align: left;",
    "  white-space: nowrap;",
    "  cursor: pointer;",
    "  box-sizing: border-box;",
    "}",
    ".area-card-pin-option ha-icon {",
    "  flex: 0 0 auto;",
    "  --mdc-icon-size: 24px;",
    "}",
    ".area-card-pin-option:hover,",
    ".area-card-pin-option:focus-visible {",
    "  background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);",
    "}",
    '.area-card-pin-option[aria-checked="true"] {',
    "  background: color-mix(in srgb, var(--primary-color) 18%, transparent);",
    "  color: var(--primary-color);",
    "}",
    '.area-card-pin-option[aria-checked="true"]:hover,',
    '.area-card-pin-option[aria-checked="true"]:focus-visible {',
    "  background: color-mix(in srgb, var(--primary-color) 28%, transparent);",
    "}",
  ].join("\n");
}

/** Header action buttons sit tight against close. */
const POPUP_HEADER_ACTIONS = [
  ".bubble-header-container > .bubble-header-actions {",
  "  gap: 4px !important;",
  "}",
  ".bubble-header-container > .bubble-header-actions > .bubble-header-action-button {",
  "  width: 36px !important;",
  "  height: 36px !important;",
  "}",
  ".area-card-pin-edit[aria-pressed=\"true\"] {",
  "  background: var(--primary-color) !important;",
  "  color: var(--text-primary-color, #fff) !important;",
  "}",
].join("\n");

export function popupChromeStyles(pictureStyles?: string, tintStyles?: string): string {
  const title = pictureStyles
    ? [ROOM_PAGE_SHELL_CHROME, POPUP_TITLE_CHROME, pictureStyles, POPUP_TITLE_ON_PICTURE].join("\n")
    : tintStyles
      ? [ROOM_PAGE_SHELL_CHROME, POPUP_TITLE_CHROME, tintStyles].join("\n")
      : [ROOM_PAGE_SHELL_CHROME, POPUP_TITLE_CHROME].join("\n");
  return [title, headerPresencePillStyles(Boolean(pictureStyles)), UNAVAILABLE_ICON_STYLES, POPUP_HEADER_ACTIONS].join("\n");
}

export function areaSettingsPath(areaId: string): string {
  return `/config/areas/area/${areaId}`;
}

/** Place the back button at the leading edge of the page header, left of the room title. */
export function ensurePageBackButton(headerContainer: Element, button: HTMLElement): void {
  if (headerContainer.firstElementChild === button) return;
  headerContainer.insertBefore(button, headerContainer.firstElementChild);
}

/** Override Bubble's modal dialog semantics so assistive tech announces the room view as a page region. */
export function syncRoomPageSemantics(
  popup: Element,
  options: { roomName: string; opened: boolean },
): void {
  const label = options.roomName.trim() || "Room";
  if (popup.getAttribute("role") !== "region") popup.setAttribute("role", "region");
  if (popup.getAttribute("aria-label") !== label) popup.setAttribute("aria-label", label);
  if (popup.getAttribute("aria-modal") !== null) popup.removeAttribute("aria-modal");
  const hidden = options.opened ? "false" : "true";
  if (popup.getAttribute("aria-hidden") !== hidden) popup.setAttribute("aria-hidden", hidden);
  const dataset = (popup as { dataset?: Record<string, string> }).dataset;
  if (dataset && dataset.roomPage !== "1") {
    dataset.roomPage = "1";
  }
}

/** Mirror the same presence indicator on the collapsed button and room page. */
export function syncPresencePill(
  row: HTMLElement,
  nameEl: HTMLElement,
  badge: PresenceBadge | null,
  identity?: AreaIdentitySummary | null,
): void {
  if (!badge) {
    row.querySelector(".area-card-presence-pill")?.remove();
    return;
  }

  const existingPill = row.querySelector(":scope > .area-card-presence-pill");
  let pill: HTMLElement;
  if (existingPill instanceof HTMLElement) {
    pill = existingPill;
  } else {
    pill = document.createElement("span");
    pill.className = "area-card-presence-pill";
    nameEl.after(pill);
  }

  let textEl = pill.querySelector(":scope > .area-card-presence-text");
  if (!(textEl instanceof HTMLElement)) {
    textEl = document.createElement("span");
    textEl.className = "area-card-presence-text";
    pill.prepend(textEl);
  }

  const existingIconEl = pill.querySelector(":scope > .area-card-presence-icon");
  if (badge.icon) {
    let iconEl = existingIconEl;
    if (!iconEl) {
      iconEl = document.createElement("ha-icon");
      iconEl.className = "area-card-presence-icon";
      iconEl.setAttribute("aria-hidden", "true");
      textEl.before(iconEl);
    }
    if (iconEl.getAttribute("icon") !== badge.icon) {
      iconEl.setAttribute("icon", badge.icon);
    }
  } else {
    existingIconEl?.remove();
  }

  const singleOccupiedName =
    identity && identity.occupied && identity.names.length === 1 ? identity.names[0] : null;
  const pillText = singleOccupiedName ?? badge.text;
  if (textEl.textContent !== pillText) textEl.textContent = pillText;

  const hasIdentity = Boolean(identity && identity.names.length > 0);
  const existingIdentityEl = pill.querySelector(":scope > .area-card-presence-identity");
  if (hasIdentity) {
    if (pill.dataset.hasIdentity !== "1") pill.dataset.hasIdentity = "1";
    if (!existingIdentityEl) {
      const iconEl = document.createElement("ha-icon");
      iconEl.className = "area-card-presence-identity";
      iconEl.setAttribute("icon", "mdi:face-recognition");
      iconEl.setAttribute("aria-hidden", "true");
      pill.append(iconEl);
    }
  } else {
    if (pill.dataset.hasIdentity !== undefined) delete pill.dataset.hasIdentity;
    existingIdentityEl?.remove();
  }

  if (badge.source === "lights") {
    if (pill.dataset.presenceSource !== "lights") pill.dataset.presenceSource = "lights";
  } else if (pill.dataset.presenceSource !== undefined) {
    delete pill.dataset.presenceSource;
  }

  const occupiedFlag = badge.occupied ? "1" : "0";
  if (pill.dataset.occupied !== occupiedFlag) pill.dataset.occupied = occupiedFlag;
}

/** Close the room page via Bubble's close button, falling back to hash removal. */
export function closeRoomPage(root?: ParentNode | null): void {
  const close = root && typeof root.querySelector === "function"
    ? root.querySelector(".bubble-close-button")
    : null;
  if (close && typeof (close as HTMLElement).click === "function") {
    (close as HTMLElement).click();
    return;
  }
  if (typeof window !== "undefined" && window.location?.hash) {
    const cleanUrl = window.location.href.split("#")[0];
    window.history?.replaceState?.(window.history.state, "", cleanUrl);
    window.dispatchEvent?.(new Event("location-changed"));
  }
}

/** Place the gear immediately left of close. A gear already in that spot is left alone. */
export function insertAreaEditButton(actions: Element, button: HTMLElement): void {
  const close = actions.querySelector(".bubble-close-button");
  if (!close) return;
  if (close.previousElementSibling?.classList.contains("area-card-edit-area")) return;
  actions.insertBefore(button, close);
}

/**
 * Place the battery first, then the pencil and gear immediately left of close.
 * One placement per button. Snapping the battery both to the front and to the
 * pencil fights Bubble's previous button and retriggers the header observer forever.
 */
export function ensureHeaderButtons(
  actions: Element,
  battery: HTMLElement,
  pencil: HTMLElement,
  gear: HTMLElement,
): void {
  const close = actions.querySelector(".bubble-close-button");
  if (!close) return;
  if (actions.firstElementChild !== battery) actions.insertBefore(battery, actions.firstElementChild);
  if (close.previousElementSibling !== gear) actions.insertBefore(gear, close);
  if (gear.previousElementSibling !== pencil) actions.insertBefore(pencil, gear);
}

const syncedPopupCardChild = new WeakMap<Element, Element>();

function syncSingleHuiCard(card: Element): void {
  const child = card.firstElementChild;
  if (!child) return;
  if (syncedPopupCardChild.get(card) === child) return;
  syncedPopupCardChild.set(card, child);
  card.dispatchEvent(new Event("card-updated", { bubbles: false, composed: false }));
}

/**
 * Re-run Bubble Card's grid layout whenever a popup `hui-card` replaces its
 * inner card element (for example, switching thermostat cards from Mushroom
 * Climate with fixed `rows: 1` to Temperate with `rows: "auto"`). Home
 * Assistant's `hui-card._loadElement()` swaps `firstElementChild` on a type
 * change without firing `card-updated`, leaving stale `.fit-rows` and
 * `--row-size` on the `.card` wrapper.
 */
export function syncPopupCardGridLayout(root: ParentNode): void {
  if (typeof root.querySelectorAll !== "function") return;
  const cards = [...root.querySelectorAll(`.${BUBBLE_CARDS_GRID} > .card > hui-card`)];
  if (typeof root.querySelector === "function" && root.querySelector(`.${PAGE_COLUMN_CLASS}`)) {
    cards.push(...root.querySelectorAll(`.${PAGE_COLUMN_CLASS} > .card > hui-card`));
  }
  for (const card of cards) {
    syncSingleHuiCard(card);
    const child = card.firstElementChild;
    if (child && typeof child.querySelectorAll === "function") {
      for (const nested of child.querySelectorAll(`.${SECTION_GRID_CLASS} > .card > hui-card`)) {
        syncSingleHuiCard(nested);
      }
    }
  }
}
