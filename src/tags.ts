/** Private element and script names. Never the stock Bubble or Mushroom tags. */
export const BUBBLE_ELEMENT = "area-card-bubble";
export const BUBBLE_CARD_TYPE = "custom:area-card-bubble";
export const BUBBLE_SCRIPT = "area-card-bubble.js";
export const MUSHROOM_SCRIPT = "area-card-mushroom.js";

/**
 * Popup row grid inside the bubble shadow root.
 * The vendor prefix replaces the substring `bubble-card`, so Bubble's
 * `bubble-cards-grid-container` is emitted as `area-card-bubbles-grid-container`.
 */
export const BUBBLE_CARDS_GRID = "area-card-bubbles-grid-container";

export const SECTION_CARD_TAG = "area-card-section-card";
export const SECTION_CARD_TYPE = `custom:${SECTION_CARD_TAG}`;
export const SECTION_GRID_CLASS = "area-card-section-grid";
export const SECTION_HEADER_CLASS = "area-card-section-header";
export const PAGE_COLUMNS_CLASS = "area-card-page-columns";
export const PAGE_COLUMN_CLASS = "area-card-page-column";

/**
 * Top-level `.card` wrappers inside the popup grid, whether direct children of
 * `.${BUBBLE_CARDS_GRID}` (full-width bands / legacy flat grid) or packed inside
 * `.${PAGE_COLUMN_CLASS}` masonry columns.
 */
export function popupTopCells(root: ParentNode): Element[] {
  if (typeof root.querySelectorAll !== "function") return [];
  const direct = [...root.querySelectorAll(`.${BUBBLE_CARDS_GRID} > .card`)];
  const hasColumns =
    typeof root.querySelector === "function" && Boolean(root.querySelector(`.${PAGE_COLUMN_CLASS}`));
  if (!hasColumns) return direct;
  return [...direct, ...root.querySelectorAll(`.${PAGE_COLUMN_CLASS} > .card`)];
}

/**
 * Entity row cells inside the room page (nested inside `.area-card-section-grid`)
 * or a legacy flat Bubble cards grid. Queries top-level card wrappers first so
 * both DOM shapes work through one path.
 */
export function popupRowCells(root: ParentNode): Element[] {
  const topCells = popupTopCells(root);
  const cells: Element[] = [];
  for (const cell of topCells) {
    const nested = nestedSectionCells(cell);
    if (nested.length > 0) {
      cells.push(...nested);
      continue;
    }
    cells.push(cell);
  }
  return cells;
}

/** Nested entity row `.card` cells inside a section-card wrapper, if any. */
export function nestedSectionCells(cell: Element): Element[] {
  const found: Element[] = [];
  if (typeof cell.querySelectorAll === "function") {
    found.push(...cell.querySelectorAll(`.${SECTION_GRID_CLASS} > .card`));
  }
  if (found.length > 0) return found;
  if (cell.children) {
    for (const child of cell.children) {
      const sr = (child as Element & { shadowRoot?: ParentNode | null }).shadowRoot;
      if (sr && typeof sr.querySelectorAll === "function") {
        found.push(...sr.querySelectorAll(`.${SECTION_GRID_CLASS} > .card`));
      }
    }
  }
  return found;
}

/** Nested `.area-card-section-grid` containers inside the outer Bubble grid. */
export function popupSectionGrids(grid: Element): HTMLElement[] {
  const found: HTMLElement[] = [];
  if (typeof grid.querySelectorAll === "function") {
    for (const el of grid.querySelectorAll(`.${SECTION_GRID_CLASS}`)) {
      if (el instanceof HTMLElement) found.push(el);
    }
  }
  if (found.length > 0) return found;
  if (grid.children) {
    for (const cell of grid.children) {
      for (const child of cell.children ?? []) {
        const sr = (child as Element & { shadowRoot?: ParentNode | null }).shadowRoot;
        if (!sr || typeof sr.querySelectorAll !== "function") continue;
        for (const el of sr.querySelectorAll(`.${SECTION_GRID_CLASS}`)) {
          if (el instanceof HTMLElement) found.push(el);
        }
      }
    }
  }
  return found;
}

export function mushroomCardType(name: string): string {
  return `custom:area-card-mushroom-${name}`;
}

export function areaHash(areaId: string, suffix?: string): string {
  const clean = suffix?.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return clean ? `#area-${areaId}-${clean}` : `#area-${areaId}`;
}
