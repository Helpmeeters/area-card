import { parseInstanceId, scopedStateId } from "./instance-scope";

/**
 * Bubble's standalone popup takes the nearest `hui-card` out of the layout
 * while it is open (`position: absolute`) and hides that row when it closes
 * (`display: none`). A room popup is rendered inside the area card (and, on
 * floor dashboards, inside the floor card), so that row is the whole card.
 * Bubble already skips this for `vertical-stack-in-card`. Both `area-card`
 * and `floor-card` report the same type on `_config`.
 */
export const BUBBLE_SHARED_STACK_TYPE = "custom:vertical-stack-in-card";

export interface FloorRuntimeConfig {
  floor: string;
  type: typeof BUBBLE_SHARED_STACK_TYPE;
  sortByPresence: boolean;
  collapsedAreas: number;
  instanceId?: string;
}

export function floorRuntimeConfig(
  floor: string,
  options?: { sortByPresence?: boolean; collapsedAreas?: number; instanceId?: unknown },
): FloorRuntimeConfig {
  const sortByPresence = parseFloorSortByPresence(options?.sortByPresence, true);
  const collapsedAreas = parseFloorCollapsedAreas(options?.collapsedAreas, 0);
  const instanceId = parseInstanceId(options?.instanceId);
  return {
    floor,
    type: BUBBLE_SHARED_STACK_TYPE,
    sortByPresence,
    collapsedAreas,
    ...(instanceId ? { instanceId } : {}),
  };
}

export const FLOOR_EXPANDED_KEY_PREFIX = "area-card-floor-expanded:";
export const FLOOR_COLLAPSED_AREAS_KEY_PREFIX = "area-card-floor-collapsed-areas:";
export const FLOOR_SORT_BY_PRESENCE_KEY_PREFIX = "area-card-floor-sort-presence:";
export const FLOOR_CONTENT_KEY_PREFIX = "area-card-floor-content:";

/** Sections that have a floor-header dot and can replace pinned rows. */
export const FLOOR_CONTENT_SECTIONS = [
  "lights",
  "media",
  "security",
  "switches",
  "openings",
  "sensors",
  "locks",
  "vacuums",
] as const;

export type FloorContentSection = (typeof FLOOR_CONTENT_SECTIONS)[number];
/** `pinned` shows each area's pinned entities. A section shows every entity of that type. */
export type FloorContent = "pinned" | FloorContentSection;

export function floorExpandedKey(floorId: string, instanceId?: string): string {
  return `${FLOOR_EXPANDED_KEY_PREFIX}${scopedStateId(floorId, instanceId)}`;
}

export function floorCollapsedAreasKey(floorId: string, instanceId?: string): string {
  return `${FLOOR_COLLAPSED_AREAS_KEY_PREFIX}${scopedStateId(floorId, instanceId)}`;
}

export function floorSortByPresenceKey(floorId: string, instanceId?: string): string {
  return `${FLOOR_SORT_BY_PRESENCE_KEY_PREFIX}${scopedStateId(floorId, instanceId)}`;
}

export function floorContentKey(floorId: string, instanceId?: string): string {
  return `${FLOOR_CONTENT_KEY_PREFIX}${scopedStateId(floorId, instanceId)}`;
}

const FLOOR_CONTENT_SECTION_SET = new Set<string>(FLOOR_CONTENT_SECTIONS);

/** Missing or unrecognized values keep the default, which is pinned entities. */
export function parseFloorContent(value: unknown): FloorContent {
  if (value === "cameras" || value === "alarms") return "security";
  if (value === "satellites") return "media";
  if (typeof value === "string" && FLOOR_CONTENT_SECTION_SET.has(value)) {
    return value as FloorContentSection;
  }
  return "pinned";
}

/**
 * The pin, or the section that is already selected, returns to pinned entities.
 * Any other section becomes the selection.
 */
export function nextFloorContent(current: FloorContent, clicked: FloorContent): FloorContent {
  if (clicked === "pinned" || clicked === current) return "pinned";
  return clicked;
}

export function parseFloorCollapsedAreas(value: unknown, fallback = 0): number {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.floor(num));
}

export function parseFloorSortByPresence(value: unknown, fallback = true): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

/** Missing or unrecognized values keep the card's default, which is expanded. */
export function parseFloorExpanded(stored: string | null | undefined, fallback = true): boolean {
  if (stored === "true") return true;
  if (stored === "false") return false;
  return fallback;
}

export function readFloorExpanded(storage: Pick<Storage, "getItem"> | undefined, floorId: string): boolean {
  if (!storage) return true;
  try {
    return parseFloorExpanded(storage.getItem(floorExpandedKey(floorId)));
  } catch {
    return true;
  }
}

export function writeFloorExpanded(
  storage: Pick<Storage, "setItem"> | undefined,
  floorId: string,
  expanded: boolean,
): void {
  if (!storage) return;
  try {
    storage.setItem(floorExpandedKey(floorId), expanded ? "true" : "false");
  } catch {
    // A blocked or full localStorage should not stop the chevron from toggling.
  }
}

