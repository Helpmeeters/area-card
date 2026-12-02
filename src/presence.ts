import type { AreaSections, EntityState, OccupancyItem } from "./sections";

export interface AreaPresenceInfo {
  hasSensors: boolean;
  occupied: boolean;
  lastChangedMs: number | null;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

function stateTimestampMs(entity: EntityState | undefined): number | null {
  if (!entity) return null;
  const raw = (entity as EntityState & { last_changed?: string }).last_changed ?? entity.last_updated;
  if (typeof raw !== "string" || raw.length === 0) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export function areaPresenceInfo(
  occupancyItems: readonly OccupancyItem[],
  states: Record<string, EntityState | undefined>,
): AreaPresenceInfo {
  if (occupancyItems.length === 0) {
    return { hasSensors: false, occupied: false, lastChangedMs: null };
  }

  let occupied = false;
  let lastChangedMs: number | null = null;

  for (const item of occupancyItems) {
    const entity = states[item.entityId];
    if (!entity) continue;
    if (entity.state === "on") occupied = true;
    const ms = stateTimestampMs(entity);
    if (ms !== null && (lastChangedMs === null || ms > lastChangedMs)) {
      lastChangedMs = ms;
    }
  }

  return { hasSensors: true, occupied, lastChangedMs };
}

export function floorPresenceInfo(
  sectionsList: readonly AreaSections[],
  states: Record<string, EntityState | undefined>,
): AreaPresenceInfo {
  return areaPresenceInfo(
    sectionsList.flatMap((sections) => sections.occupancy),
    states,
  );
}

function lightPresenceInfo(
  lightEntityIds: readonly string[],
  states: Record<string, EntityState | undefined>,
): AreaPresenceInfo {
  if (lightEntityIds.length === 0) {
    return { hasSensors: false, occupied: false, lastChangedMs: null };
  }

  let hasKnownLight = false;
  let occupied = false;
  let lastChangedMs: number | null = null;

  for (const entityId of lightEntityIds) {
    const entity = states[entityId];
    if (!entity || (entity.state !== "on" && entity.state !== "off")) continue;
    hasKnownLight = true;
    if (entity.state === "on") occupied = true;
    const ms = stateTimestampMs(entity);
    if (ms !== null && (lastChangedMs === null || ms > lastChangedMs)) {
      lastChangedMs = ms;
    }
  }

  return { hasSensors: hasKnownLight, occupied, lastChangedMs };
}

export function areaSortPresenceInfo(
  sections: Pick<AreaSections, "occupancy" | "lights">,
  states: Record<string, EntityState | undefined>,
): AreaPresenceInfo {
  if (sections.occupancy.length > 0) {
    return areaPresenceInfo(sections.occupancy, states);
  }
  return lightPresenceInfo(sections.lights, states);
}

export function floorSortPresenceInfo(
  sectionsList: readonly Pick<AreaSections, "occupancy" | "lights">[],
  states: Record<string, EntityState | undefined>,
): AreaPresenceInfo {
  let hasSensors = false;
  let occupied = false;
  let lastChangedMs: number | null = null;

  for (const sections of sectionsList) {
    const info = areaSortPresenceInfo(sections, states);
    if (!info.hasSensors) continue;
    hasSensors = true;
    if (info.occupied) occupied = true;
    if (info.lastChangedMs !== null && (lastChangedMs === null || info.lastChangedMs > lastChangedMs)) {
      lastChangedMs = info.lastChangedMs;
    }
  }

  return { hasSensors, occupied, lastChangedMs };
}

export function formatPresenceBadge(
  info: AreaPresenceInfo,
  nowMs: number = Date.now(),
): { text: string; occupied: boolean } | null {
  if (!info.hasSensors) return null;
  if (info.occupied) return { text: "Occupied", occupied: true };
  if (info.lastChangedMs === null) return { text: "Clear", occupied: false };

  const elapsed = Math.max(0, nowMs - info.lastChangedMs);
  if (elapsed < MINUTE_MS) return { text: "Just now", occupied: false };
  if (elapsed < HOUR_MS) return { text: `${Math.floor(elapsed / MINUTE_MS)}m ago`, occupied: false };
  if (elapsed < DAY_MS) return { text: `${Math.floor(elapsed / HOUR_MS)}h ago`, occupied: false };
  return { text: `${Math.floor(elapsed / DAY_MS)}d ago`, occupied: false };
}

export function areaPresenceBadge(
  sections: Pick<AreaSections, "occupancy" | "lights">,
  states: Record<string, EntityState | undefined>,
  nowMs: number = Date.now(),
): { text: string; occupied: boolean; icon?: string; source?: "occupancy" | "lights" } | null {
  if (sections.occupancy.length > 0) {
    return formatPresenceBadge(areaPresenceInfo(sections.occupancy, states), nowMs);
  }
  const lightInfo = lightPresenceInfo(sections.lights, states);
  if (!lightInfo.occupied) return null;
  return {
    text: "Occupied?",
    occupied: true,
    icon: "mdi:lightbulb",
    source: "lights",
  };
}

export function comparePresence(a: AreaPresenceInfo, b: AreaPresenceInfo): number {
  if (a.occupied !== b.occupied) return a.occupied ? -1 : 1;
  if (a.lastChangedMs === b.lastChangedMs) return 0;
  if (a.lastChangedMs === null) return 1;
  if (b.lastChangedMs === null) return -1;
  return b.lastChangedMs - a.lastChangedMs;
}
