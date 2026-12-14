import { CAMERA_ROW_TAG } from "./camera-detections";
import { scopedStateId } from "./instance-scope";

/**
 * Parsing and serialization stay pure. Persistence is Home Assistant frontend
 * user data in user-data.ts.
 */
export const PINNED_KEY_PREFIX = "area-card-pinned:";

const SECTION_TITLE = "custom:area-card-section-title";
const LIGHT_ROW = "custom:area-card-light-row";
const CAMERA_ROW = `custom:${CAMERA_ROW_TAG}`;
const DEVICE_ROW = "custom:area-card-device-row";

function isWrapperType(type: unknown): boolean {
  return type === LIGHT_ROW || type === CAMERA_ROW || type === DEVICE_ROW;
}

export function pinnedKey(areaId: string, instanceId?: string): string {
  return `${PINNED_KEY_PREFIX}${scopedStateId(areaId, instanceId)}`;
}

export type PinMode = "hidden" | "always" | "when-on" | "chip";

/** Always pins, while-on pins, and chip-absorbed sensor pins. An id is in at most one list. */
export interface AreaPins {
  always: string[];
  whenOn: string[];
  /** Sensor ids pinned to their device's singular primary entity chip. */
  chip?: string[];
  /** @deprecated Legacy camera background list; kept optional for compatibility. */
  background?: string[];
  /** Unified display order across `always` and `whenOn`. */
  order?: string[];
  /** Half-width entities released from auto-pairing (rendered on their own row). */
  solo?: string[];
}

const ENTITY_CYCLE: readonly PinMode[] = ["hidden", "always", "when-on"];

type StoredMode = "always" | "when-on" | "chip";
type LegacyStoredMode = StoredMode | "background";

function emptyPins(): AreaPins {
  return { always: [], whenOn: [], background: [] };
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function list(ids: readonly string[] | undefined): string[] {
  return ids ? [...ids] : [];
}

export function isCameraEntity(entityId: string): boolean {
  return entityId.split(".")[0] === "camera";
}

function legacyPinEntry(entry: unknown): { id: string; mode: LegacyStoredMode; solo?: boolean } | null {
  if (typeof entry === "string") return entry.length > 0 ? { id: entry, mode: "always" } : null;
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
  const id = (entry as { id?: unknown }).id;
  const mode = (entry as { mode?: unknown }).mode;
  const solo = (entry as { solo?: unknown }).solo === true;
  if (typeof id !== "string" || id.length === 0) return null;
  if (mode === "when-on" || mode === "always" || mode === "chip" || mode === "background") {
    return solo ? { id, mode, solo: true } : { id, mode };
  }
  return null;
}

function pinEntry(entry: unknown): { id: string; mode: StoredMode; solo?: boolean } | null {
  const parsed = legacyPinEntry(entry);
  if (!parsed || parsed.mode === "background") return null;
  return parsed.solo ? { id: parsed.id, mode: parsed.mode, solo: true } : { id: parsed.id, mode: parsed.mode };
}

function parseRawArray(raw: unknown): unknown[] | null {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length === 0) return null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return Array.isArray(parsed) ? parsed : null;
}

/**
 * Extracts a legacy `{ id, mode: "background" }` camera entry from a stored
 * pin array, if its final mode in the array is `"background"`.
 */
export function legacyBackgroundCamera(raw: unknown): string | null {
  const parsed = parseRawArray(raw);
  if (!parsed) return null;
  const modes = new Map<string, LegacyStoredMode>();
  const order: string[] = [];
  for (const entry of parsed) {
    const pin = legacyPinEntry(entry);
    if (!pin) continue;
    if (!modes.has(pin.id)) order.push(pin.id);
    modes.set(pin.id, pin.mode);
  }
  for (const id of order) {
    if (modes.get(id) === "background") return id;
  }
  return null;
}

/**
 * A JSON string is parsed, then treated like an array. An already-parsed array
 * uses the same rules. Strings are always-pins. `{ id, mode: "when-on" | "always" }`
 * is a pin object. Legacy `{ id, mode: "background" }` entries are ignored here
 * (use `legacyBackgroundCamera` for migration). The last entry for an id wins,
 * in first-seen order, and that id stays in only one list. Null, undefined, bad
 * JSON, and non-arrays are empty.
 */
export function parseAreaPins(raw: unknown): AreaPins {
  const parsed = parseRawArray(raw);
  if (!parsed) return emptyPins();
  const modes = new Map<string, StoredMode>();
  const solos = new Set<string>();
  const order: string[] = [];
  for (const entry of parsed) {
    const pin = pinEntry(entry);
    if (!pin) continue;
    if (!modes.has(pin.id)) order.push(pin.id);
    modes.set(pin.id, pin.mode);
    if (pin.solo) solos.add(pin.id);
    else solos.delete(pin.id);
  }
  const pins = emptyPins();
  const pinOrder: string[] = [];
  const chip: string[] = [];
  const solo: string[] = [];
  for (const id of order) {
    const mode = modes.get(id);
    if (mode === "chip") {
      chip.push(id);
    } else if (mode === "when-on") {
      pins.whenOn.push(id);
      pinOrder.push(id);
      if (solos.has(id)) solo.push(id);
    } else {
      pins.always.push(id);
      pinOrder.push(id);
      if (solos.has(id)) solo.push(id);
    }
  }
  if (chip.length > 0) pins.chip = chip;
  if (solo.length > 0) pins.solo = solo;
  if (!sameIds(pinOrder, [...pins.always, ...pins.whenOn])) pins.order = pinOrder;
  return pins;
}

/** Unified display order across `always` and `whenOn` (excluding `background`). */
export function pinnedOrder(pins: Pick<AreaPins, "always" | "whenOn" | "order">): string[] {
  const valid = new Set([...pins.always, ...pins.whenOn]);
  const seen = new Set<string>();
  const result: string[] = [];
  if (pins.order) {
    for (const id of pins.order) {
      if (valid.has(id) && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }
  for (const id of pins.always) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  for (const id of pins.whenOn) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

/** Stored pin value. Strings only when every pin is always and none are solo. */
export function serializeAreaPins(
  pins: AreaPins,
): Array<string | { id: string; mode: "always" | "when-on" | "chip"; solo?: true }> {
  const ordered = pinnedOrder(pins);
  const whenOnSet = new Set(list(pins.whenOn));
  const soloSet = new Set(list(pins.solo));
  const chipPins = list(pins.chip).map((id) => ({ id, mode: "chip" as const }));
  if (whenOnSet.size === 0 && chipPins.length === 0 && soloSet.size === 0) return ordered;
  const serialized: Array<string | { id: string; mode: "always" | "when-on" | "chip"; solo?: true }> = ordered.map(
    (id) => {
      const isWhenOn = whenOnSet.has(id);
      const isSolo = soloSet.has(id);
      if (!isSolo && !isWhenOn) return id;
      if (!isSolo && isWhenOn) return { id, mode: "when-on" as const };
      return { id, mode: isWhenOn ? ("when-on" as const) : ("always" as const), solo: true as const };
    },
  );
  return [...serialized, ...chipPins];
}

/** Always, while on, or pinned to primary chip. Anything else is hidden. */
export function pinMode(pins: AreaPins, entityId: string): PinMode {
  if (pins.always.includes(entityId)) return "always";
  if (pins.whenOn.includes(entityId)) return "when-on";
  if (pins.chip?.includes(entityId)) return "chip";
  return "hidden";
}

/** Entities share hidden/always/when-on, plus chip when eligible. */
export function pinModeChoices(_entityId: string, hasChipTarget = false): readonly PinMode[] {
  return hasChipTarget ? [...ENTITY_CYCLE, "chip"] : ENTITY_CYCLE;
}

/**
 * Move one entity to `mode`, leaving every other id where it is.
 * The input is not changed.
 */
export function setPinMode(pins: AreaPins, entityId: string, mode: PinMode): AreaPins {
  const prevOrder = pinnedOrder(pins);
  const always = pins.always.filter((id) => id !== entityId);
  const whenOn = pins.whenOn.filter((id) => id !== entityId);
  const chip = list(pins.chip).filter((id) => id !== entityId);
  const next: PinMode =
    mode === "always" || mode === "when-on" || mode === "chip" ? mode : "hidden";
  let order: string[];
  let solo = list(pins.solo);
  if (next === "always" || next === "when-on") {
    if (next === "always") always.push(entityId);
    else whenOn.push(entityId);
    order = prevOrder.includes(entityId) ? prevOrder : [...prevOrder, entityId];
  } else {
    if (next === "chip") chip.push(entityId);
    order = prevOrder.filter((id) => id !== entityId);
    solo = solo.filter((id) => id !== entityId);
  }
  const valid = new Set([...always, ...whenOn]);
  solo = solo.filter((id) => valid.has(id));
  const result: AreaPins = { always, whenOn, background: [] };
  if (chip.length > 0) result.chip = chip;
  if (solo.length > 0) result.solo = solo;
  if (!sameIds(order, [...always, ...whenOn])) result.order = order;
  return result;
}

/** Reorder `always` and `whenOn` pins according to `nextOrder`. Any missing pinned ids are appended. */
export function reorderPins(
  pins: AreaPins,
  nextOrder: readonly string[],
  nextSolo?: readonly string[],
): AreaPins {
  const alwaysSet = new Set(pins.always);
  const whenOnSet = new Set(pins.whenOn);
  const order = pinnedOrder({ always: pins.always, whenOn: pins.whenOn, order: [...nextOrder] });
  const always = order.filter((id) => alwaysSet.has(id));
  const whenOn = order.filter((id) => whenOnSet.has(id));
  const valid = new Set(order);
  const solo = (nextSolo !== undefined ? [...nextSolo] : list(pins.solo)).filter((id) => valid.has(id));
  const result: AreaPins = { always, whenOn, background: [] };
  if (pins.chip && pins.chip.length > 0) result.chip = [...pins.chip];
  if (solo.length > 0) result.solo = [...new Set(solo)];
  if (!sameIds(order, [...always, ...whenOn])) result.order = order;
  return result;
}

/**
 * Entities walk hidden, always, while on, then hidden.
 */
export function cyclePin(pins: AreaPins, entityId: string): AreaPins {
  const order = pinModeChoices(entityId);
  const index = order.indexOf(pinMode(pins, entityId));
  const next = order[((index === -1 ? 0 : index) + 1) % order.length];
  return setPinMode(pins, entityId, next);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function extractCardEntityId(card: Record<string, unknown>): string | null {
  const direct = nonEmptyString(card.entity);
  if (direct) return direct;
  const entities = card.entities;
  if (Array.isArray(entities) && entities.length === 1) {
    const first = entities[0];
    if (typeof first === "string") return nonEmptyString(first);
    if (first && typeof first === "object" && !Array.isArray(first)) {
      return nonEmptyString((first as { entity?: unknown }).entity);
    }
  }
  return null;
}

/**
 * Entity id a popup row can be pinned by.
 * Section titles and the Status chips card are not rows. A light row pins its inner card.
 */
export function pinEntityId(config: Record<string, unknown> | null | undefined): string | null {
  if (!config) return null;
  let current: Record<string, unknown> = config;
  for (let depth = 0; depth < 4; depth += 1) {
    const type = current.type;
    if (type === SECTION_TITLE) return null;
    if (typeof type === "string" && type.endsWith("chips-card")) return null;
    if (!isWrapperType(type)) return extractCardEntityId(current);
    const card = current.card;
    if (typeof card !== "object" || card === null || Array.isArray(card)) return null;
    current = card as Record<string, unknown>;
  }
  return extractCardEntityId(current);
}

/**
 * Stable identity for a card drawn in the collapsed stack.
 * Section titles that head a device group use their title. Top-level section
 * headings are not rows.
 */
export function contentCardKey(config: Record<string, unknown> | null | undefined): string | null {
  const id = pinEntityId(config);
  if (id) return id;
  if (!config || config.type !== SECTION_TITLE || config.variant !== "group") return null;
  const title = config.title;
  return typeof title === "string" && title.length > 0 ? `heading:${title}` : null;
}

/** Stored pin order, original card objects, first entity id only. */
export function selectPinnedCards(
  cards: readonly Record<string, unknown>[],
  pinned: readonly string[],
): Record<string, unknown>[] {
  const byId = new Map<string, Record<string, unknown>>();
  for (const card of cards) {
    const id = pinEntityId(card);
    if (!id || byId.has(id)) continue;
    byId.set(id, card);
  }
  const seen = new Set<string>();
  const selected: Record<string, unknown>[] = [];
  for (const id of pinned) {
    if (seen.has(id)) continue;
    const card = byId.get(id);
    if (!card) continue;
    seen.add(id);
    selected.push(card);
  }
  return selected;
}

/**
 * How a pinned card is drawn under the area button.
 * `half` shares a row. `expanded-full` is a half-width card stretched because
 * it has no partner. `full` was already full width and stays on its own row.
 */
export type PinnedLayoutWidth = "half" | "expanded-full" | "full";

export interface PinnedLayoutCard {
  config: Record<string, unknown>;
  width: PinnedLayoutWidth;
}

export interface PinnedLayoutRow {
  cards: PinnedLayoutCard[];
}

/** Where a pinned card sits against the area button and the other pinned cards. */
export interface PinnedEdge {
  first: boolean;
  last: boolean;
  left: boolean;
  right: boolean;
}

/**
 * Square every corner that meets the area button or another pinned card.
 * Outer bottom corners are omitted so each bottom card keeps its own radius.
 * A pill radius on the stack clips a tall card.
 */
export function pinnedEdgeRadius(edge: PinnedEdge): string {
  const parts = [
    "border-top-left-radius:0 !important",
    "border-top-right-radius:0 !important",
  ];
  if (!(edge.last && edge.left)) parts.push("border-bottom-left-radius:0 !important");
  if (!(edge.last && edge.right)) parts.push("border-bottom-right-radius:0 !important");
  return parts.join(";");
}

function pinnedBody(config: Record<string, unknown>): Record<string, unknown> {
  let current = config;
  for (let depth = 0; depth < 4; depth += 1) {
    if (!isWrapperType(current.type)) return current;
    const card = current.card;
    if (typeof card !== "object" || card === null || Array.isArray(card)) return current;
    current = card as Record<string, unknown>;
  }
  return current;
}

function gridRows(config: Record<string, unknown>): unknown {
  const grid = config.grid_options;
  if (typeof grid !== "object" || grid === null || Array.isArray(grid)) return undefined;
  return (grid as { rows?: unknown }).rows;
}

function controlFlag(config: Record<string, unknown>, key: string): boolean {
  return config[key] === true;
}

/**
 * Two visual rows under the name.
 * A dimmable light or a cover with its control, or a card that declares
 * `grid_options.rows === 2`. A light row is judged by the card inside it.
 */
export function isDoubleTallPinnedCard(config: Record<string, unknown>): boolean {
  const body = pinnedBody(config);
  if (gridRows(config) === 2 || (body !== config && gridRows(body) === 2)) return true;
  const type = body.type;
  if (typeof type !== "string") return false;
  if (type.endsWith("light-card")) {
    return (
      controlFlag(body, "show_brightness_control") ||
      controlFlag(body, "show_color_temp_control") ||
      controlFlag(body, "show_color_control")
    );
  }
  if (type.endsWith("cover-card")) {
    return (
      controlFlag(body, "show_position_control") ||
      controlFlag(body, "show_buttons_control") ||
      controlFlag(body, "show_tilt_position_control")
    );
  }
  return false;
}

/**
 * Half-width, double-tall, and stretched because it has no partner.
 * A paired half and a card that was already full width stay stacked.
 */
export function pinnedRowsSideBySide(config: Record<string, unknown>, width: PinnedLayoutWidth): boolean {
  return width === "expanded-full" && isDoubleTallPinnedCard(config);
}

/**
 * Name row and control row as two equal columns, one row tall.
 * A single slotted row still fills the card. Controls stay visible.
 */
export function pinnedSideBySideStyles(): string {
  return [
    ".container {",
    "  flex-direction: row !important;",
    "  flex-wrap: nowrap !important;",
    "  align-items: center !important;",
    "  overflow: visible !important;",
    "}",
    ".container > ::slotted(area-card-mushroom-state-item),",
    ".container > ::slotted(.actions) {",
    "  flex: 1 1 0% !important;",
    "  min-width: 0 !important;",
    "  max-width: none !important;",
    "  overflow: visible !important;",
    "}",
    ".container > ::slotted(.actions) {",
    "  padding-top: 0 !important;",
    "  padding-bottom: 0 !important;",
    "  padding-left: 0 !important;",
    "  --control-spacing: var(--spacing);",
    "  --control-height: var(--icon-size);",
    "}",
  ].join("\n");
}

/** Keeps the slider and buttons from being clipped by the card that owns them. */
export function pinnedSideBySideHostStyles(): string {
  return [
    "ha-card {",
    "  overflow: visible !important;",
    "  height: auto !important;",
    "}",
    "area-card-mushroom-state-item {",
    "  flex: 1 1 0% !important;",
    "  min-width: 0 !important;",
    "  max-width: none !important;",
    "}",
    ".actions {",
    "  overflow: visible !important;",
    "  flex: 1 1 0% !important;",
    "  min-width: 0 !important;",
    "  max-width: none !important;",
    "  align-items: center !important;",
    "  padding-top: 0 !important;",
    "  padding-bottom: 0 !important;",
    "  padding-left: 0 !important;",
    "  --control-spacing: var(--spacing);",
    "  --control-height: var(--icon-size);",
    "}",
  ].join("\n");
}

/**
 * Two columns for a card whose rows are direct children of ha-card.
 * A third block wraps instead of becoming another column.
 */
export function pinnedSideBySideGridStyles(): string {
  return [
    "ha-card {",
    "  display: grid !important;",
    "  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;",
    "  grid-auto-flow: row !important;",
    "  align-items: center !important;",
    "  overflow: visible !important;",
    "  height: auto !important;",
    "}",
    "ha-card > * {",
    "  min-width: 0 !important;",
    "  overflow: visible !important;",
    "}",
  ].join("\n");
}

/** Half of a Bubble popup row. Anything else, including a missing grid, is full width. */
function isHalfWidthPinnedCard(config: Record<string, unknown>): boolean {
  const grid = config.grid_options;
  if (typeof grid !== "object" || grid === null || Array.isArray(grid)) return false;
  return (grid as { columns?: unknown }).columns === 6;
}

/**
 * Pack pinned cards for the collapsed stack, strictly preserving pin order.
 * Two adjacent half-width cards (neither marked solo) share one row.
 * A full-width card, a solo card, or a half-width card whose next neighbor is
 * not pairable takes its own row (expanding half-width cards to full width).
 * Card objects are returned as-is so the popup keeps `grid_options.columns === 6`.
 */
export function layoutPinnedCards(
  cards: readonly Record<string, unknown>[],
  soloIds?: ReadonlySet<string> | readonly string[],
): PinnedLayoutRow[] {
  const soloSet = soloIds instanceof Set ? soloIds : new Set(soloIds ?? []);
  const isAutoPairable = (config: Record<string, unknown>): boolean => {
    if (!isHalfWidthPinnedCard(config)) return false;
    const id = pinEntityId(config);
    return !id || !soloSet.has(id);
  };
  const rows: PinnedLayoutRow[] = [];
  for (let index = 0; index < cards.length; index += 1) {
    const config = cards[index];
    if (!isHalfWidthPinnedCard(config)) {
      rows.push({ cards: [{ config, width: "full" }] });
      continue;
    }
    if (!isAutoPairable(config)) {
      rows.push({ cards: [{ config, width: "expanded-full" }] });
      continue;
    }
    const next = cards[index + 1];
    if (next && isAutoPairable(next)) {
      rows.push({
        cards: [
          { config, width: "half" },
          { config: next, width: "half" },
        ],
      });
      index += 1;
    } else {
      rows.push({ cards: [{ config, width: "expanded-full" }] });
    }
  }
  return rows;
}
