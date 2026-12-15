import { DOT_GAP_PX, DOT_PX, FLOOR_CHEVRON_PX } from "./rollups";

/** Bubble's default horizontal margins around `.bubble-name-container` (`margin-inline: 4px 16px`). */
export const SINGLE_ROW_NAME_MARGINS_PX = 20;
export const WRAPPED_DOTS_START_PADDING_PX = 12;
export const WRAPPED_DOTS_END_PADDING_PX = 8;

const FIT_EPSILON_PX = 0.5;

/** The same warning button sits beside the room name on both Bubble surfaces. */
export const UNAVAILABLE_ICON_STYLES = `
  .area-card-unavailable {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 24px;
    order: 1;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--error-color, #db4437);
    --mdc-icon-size: 18px;
    pointer-events: auto;
    cursor: help;
  }
  .area-card-unavailable:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }
`;

export interface ButtonDotLayoutInput {
  /** Measured width of `.bubble-container` (0 before first layout). */
  containerWidth: number;
  /** Outer width of `.bubble-icon-container` including its inline margins. */
  iconOuterWidth: number;
  /** Untruncated width needed by the room name plus any badges. */
  nameRowWidth: number;
  /** Total dot slots in `.bubble-sub-button-container` (including invisible placeholders). */
  slotCount: number;
  /** Number of visible (non-empty) dots in `.bubble-sub-button-container`. */
  visibleDotCount: number;
  /** Whether the card aligns dots left by `FLOOR_CHEVRON_PX` for a parent floor-card. */
  alignDots: boolean;
  /** Horizontal margins of `.bubble-name-container` in single-row mode. Defaults to 20px. */
  nameMargins?: number;
}

export interface ButtonDotLayoutDecision {
  /** Hide `.bubble-sub-button-container` when there are no visible dots to display. */
  hideDots: boolean;
  /** Move the icon bank onto a second row below the room name and badges. */
  wrapDots: boolean;
  /**
   * When `wrapDots` and `alignDots` are both true, drop the extra floor-chevron
   * right offset if keeping it would push the dot row past the card width.
   */
  alignEdge: boolean;
}

/** Intrinsic width of `slotCount` fixed-size status dots and their gaps. */
export function dotsBankWidth(slotCount: number): number {
  if (slotCount <= 0) return 0;
  return slotCount * DOT_PX + (slotCount - 1) * DOT_GAP_PX;
}

/**
 * Decide whether the collapsed Area Card button needs a second row for its icon bank
 * so the room name and occupancy/Bermuda badges are not cut off on narrow widths.
 *
 * Every input is invariant between single-row and wrapped layouts, preventing
 * layout oscillation when toggling.
 */
export function computeButtonDotLayout(input: ButtonDotLayoutInput): ButtonDotLayoutDecision {
  if (input.visibleDotCount <= 0) {
    return {
      hideDots: input.slotCount > 0,
      wrapDots: false,
      alignEdge: false,
    };
  }
  if (!(input.containerWidth > 0)) {
    return {
      hideDots: false,
      wrapDots: false,
      alignEdge: false,
    };
  }

  const dotsWidth = dotsBankWidth(input.slotCount);
  const alignReserve = input.alignDots ? FLOOR_CHEVRON_PX : 0;
  const nameMargins = input.nameMargins ?? SINGLE_ROW_NAME_MARGINS_PX;
  const availableSingleRow =
    input.containerWidth - input.iconOuterWidth - nameMargins - dotsWidth - alignReserve;

  if (input.nameRowWidth <= availableSingleRow + FIT_EPSILON_PX) {
    return {
      hideDots: false,
      wrapDots: false,
      alignEdge: false,
    };
  }

  const wrappedAlignedWidth =
    dotsWidth + WRAPPED_DOTS_START_PADDING_PX + WRAPPED_DOTS_END_PADDING_PX + FLOOR_CHEVRON_PX;
  const alignEdge = input.alignDots && wrappedAlignedWidth > input.containerWidth + FIT_EPSILON_PX;
  return {
    hideDots: false,
    wrapDots: true,
    alignEdge,
  };
}

/** CSS enabling the two-row wrapped dot layout and collapsing all-empty dot containers. */
export function buttonWrapStyles(): string {
  return [
    '.bubble-container[data-dots-empty="1"] .bubble-sub-button-container {',
    "  display: none !important;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] {',
    "  height: auto !important;",
    "  min-height: 50px;",
    "}",
    '.large .bubble-container[data-dots-layout="wrapped"] {',
    "  min-height: calc(var(--row-height, 56px) * var(--row-size, 1) + var(--row-gap, 8px) * (var(--row-size, 1) - 1));",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] > .bubble-wrapper {',
    "  position: relative !important;",
    "  height: auto !important;",
    "  min-height: inherit;",
    "  flex-wrap: wrap !important;",
    "  align-content: center;",
    "  padding-bottom: 8px;",
    "  box-sizing: border-box;",
    "  transition: background-color 1.5s;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] > .bubble-wrapper > .bubble-background {',
    "  inset: 0;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] .bubble-content-container {',
    "  display: flex !important;",
    "  align-items: center;",
    "  position: relative;",
    "  flex: 1 1 100%;",
    "  width: 100%;",
    "  min-width: 0;",
    "  min-height: 50px;",
    "  pointer-events: none;",
    "}",
    '.large .bubble-container[data-dots-layout="wrapped"] .bubble-content-container {',
    "  min-height: 54px;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] .bubble-icon-container {',
    "  flex-shrink: 0;",
    "  pointer-events: auto;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] .bubble-name-container {',
    "  min-width: 0;",
    "  margin-inline-end: 12px;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] .bubble-sub-button-container {',
    "  position: relative;",
    "  flex: 1 1 100%;",
    "  width: 100%;",
    "  box-sizing: border-box;",
    "  inset-inline-end: 0 !important;",
    "  margin-inline-end: 0 !important;",
    `  padding-inline: ${WRAPPED_DOTS_START_PADDING_PX}px ${WRAPPED_DOTS_END_PADDING_PX}px;`,
    "  justify-content: flex-end;",
    "  flex-wrap: wrap;",
    "  pointer-events: none;",
    "}",
    '.bubble-container[data-dots-layout="wrapped"] .bubble-sub-button[class*="area-dot-"] {',
    "  pointer-events: auto;",
    "}",
  ].join("\n");
}

/** Floor-chevron alignment for the wrapped dot row when it fits inside the card width. */
export function alignDotWrappedStyles(): string {
  return [
    '.bubble-container[data-dots-layout="wrapped"]:not([data-dots-align="edge"]) .bubble-sub-button-container {',
    "  margin-inline-end: 0 !important;",
    `  padding-inline-end: ${WRAPPED_DOTS_END_PADDING_PX + FLOOR_CHEVRON_PX}px;`,
    "}",
  ].join("\n");
}

function measureNameWidth(nameEl: HTMLElement): number {
  const doc = nameEl.ownerDocument;
  const scrollingSpan = nameEl.querySelector(".scrolling-container span");
  if (scrollingSpan && doc && typeof doc.createRange === "function") {
    const firstSep = scrollingSpan.querySelector(".bubble-scroll-separator");
    if (firstSep) {
      const range = doc.createRange();
      range.setStart(scrollingSpan, 0);
      range.setEndBefore(firstSep);
      const width = range.getBoundingClientRect().width;
      if (width > 0) return Math.ceil(width);
    }
  }
  if (doc && typeof doc.createRange === "function" && nameEl.childNodes.length > 0) {
    const range = doc.createRange();
    range.selectNodeContents(nameEl);
    const width = range.getBoundingClientRect().width;
    if (width > 0) return Math.ceil(width);
  }
  return Math.ceil(nameEl.scrollWidth);
}

function measureOuterWidth(el: HTMLElement): number {
  const style = getComputedStyle(el);
  if (style.display === "none") return 0;
  const rectWidth = el.getBoundingClientRect().width;
  const boxWidth = rectWidth > 0 ? rectWidth : el.offsetWidth;
  return Math.ceil(boxWidth + (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0));
}

function setDataFlag(el: HTMLElement, key: "dotsEmpty" | "dotsLayout" | "dotsAlign", value: string | null): void {
  if (value === null) {
    if (key in el.dataset) delete el.dataset[key];
    return;
  }
  if (el.dataset[key] !== value) el.dataset[key] = value;
}

/**
 * Measure the collapsed Bubble button DOM and toggle wrapped two-row layout when
 * the icon bank would otherwise cut off the room name or occupancy/Bermuda badges.
 * Returns the measured container width (0 if not yet laid out).
 */
export function syncButtonDotLayout(root: ShadowRoot, alignDots: boolean): number {
  const container = root.querySelector(".bubble-container");
  if (!(container instanceof HTMLElement)) return 0;

  const subContainer = root.querySelector(".bubble-sub-button-container");
  let slotCount = 0;
  let visibleDotCount = 0;
  if (subContainer) {
    for (const node of subContainer.querySelectorAll(".bubble-sub-button")) {
      if (!(node instanceof HTMLElement)) continue;
      if (!node.className.includes("area-dot-")) continue;
      slotCount += 1;
      visibleDotCount += 1;
    }
  }

  const containerWidth = container.clientWidth;
  const iconEl = root.querySelector(".bubble-icon-container");
  const iconOuterWidth = iconEl instanceof HTMLElement ? measureOuterWidth(iconEl) : 0;

  let nameRowWidth = 0;
  const nameEl = root.querySelector(".bubble-name");
  if (nameEl instanceof HTMLElement) {
    nameRowWidth += measureNameWidth(nameEl);
  }
  const nameRow = root.querySelector(".area-card-name-row");
  if (nameRow instanceof HTMLElement) {
    for (const badge of nameRow.children) {
      if (badge !== nameEl && badge instanceof HTMLElement) nameRowWidth += measureOuterWidth(badge);
    }
  }

  const decision = computeButtonDotLayout({
    containerWidth,
    iconOuterWidth,
    nameRowWidth,
    slotCount,
    visibleDotCount,
    alignDots,
  });

  setDataFlag(container, "dotsEmpty", decision.hideDots ? "1" : null);
  setDataFlag(container, "dotsLayout", decision.wrapDots ? "wrapped" : null);
  setDataFlag(container, "dotsAlign", decision.alignEdge ? "edge" : null);

  return containerWidth;
}
