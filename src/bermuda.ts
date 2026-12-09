import type { ClassifierHass, DeviceEntry, EntityState, RegistryEntry } from "./sections";

export interface BermudaLocatedEntity {
  /** Primary entity id (the Bermuda area sensor, or device_tracker fallback). */
  entityId: string;
  /** Companion distance sensor on the same device, if enabled and available. */
  distanceEntityId?: string;
  /** Companion device_tracker on the same device, if present. */
  trackerEntityId?: string;
  /** Device registry id, if present. */
  deviceId?: string;
  /** Clean display name for the tracked device (e.g. "Drew's Apple Watch"). */
  name: string;
  /** Semantic MDI icon for the tracked device (e.g. "mdi:watch", "mdi:tablet", "mdi:cellphone"). */
  icon: string;
}

export interface BermudaBadgeSummary {
  icons: string[];
  overflow: number;
  count: number;
  ariaLabel: string;
}

export const BERMUDA_DEVICE_CLASS = "bermuda__custom_device_class";

const INVALID_STATES = new Set(["", "unknown", "unavailable", "none"]);
const AWAY_TRACKER_STATES = new Set(["not_home", "away", ...INVALID_STATES]);
const NON_AREA_SENSOR_SUFFIXES = [
  "_floor",
  "_distance",
  "_range",
  "_range_raw",
  "_nearest_scanner",
  "_nearest_rssi",
  "_scanner",
  "_rssi",
  "_area_last_seen",
  "_area_switch_diagnostic",
  "_area_switch_reason",
] as const;

const DEVICE_ICON_RULES: readonly [RegExp, string][] = [
  [/\b(?:apple\s*watch|smart\s*watch|watch|garmin|fitbit|whoop)\b/i, "mdi:watch"],
  [/\b(?:ipad|tablet|galaxy\s*tab|kindle|fire\s*hd)\b/i, "mdi:tablet"],
  [/\b(?:iphone|smartphone|phone|pixel|galaxy|android|mobile)\b/i, "mdi:cellphone"],
  [/\b(?:macbook|laptop|notebook|thinkpad|chromebook)\b/i, "mdi:laptop"],
  [/\b(?:airpods|earbuds|earphones|headphones|headset|beats|buds)\b/i, "mdi:headphones"],
  [/\b(?:keys?|keychain|key\s*fob|fob)\b/i, "mdi:key-variant"],
  [/\b(?:wallet|purse|backpack|bag|luggage|suitcase)\b/i, "mdi:bag-personal"],
  [/\b(?:airtag|smarttag|tile|beacon|tag)\b/i, "mdi:tag-outline"],
  [/\b(?:dog|cat|pet|collar)\b/i, "mdi:paw"],
  [/\b(?:car|truck|vehicle|tesla|rivian|suv)\b/i, "mdi:car"],
  [/\b(?:bike|bicycle|ebike)\b/i, "mdi:bicycle"],
  [/\b(?:oura|ring)\b/i, "mdi:ring"],
  [/\b(?:remote)\b/i, "mdi:remote"],
];

const normalizedEntriesCache = new WeakMap<object, RegistryEntry[]>();
const normalizedDevicesCache = new WeakMap<object, Record<string, DeviceEntry>>();

function normalizedEntries(hass: ClassifierHass): RegistryEntry[] {
  const entities = hass.entities;
  if (!entities) return [];
  const cached = normalizedEntriesCache.get(entities);
  if (cached) return cached;
  const result = Array.isArray(entities)
    ? entities.map((entry) => ({ ...entry, entity_id: entry.entity_id || "" }))
    : Object.entries(entities).map(([key, entry]) => ({
        ...entry,
        entity_id: entry.entity_id || key,
      }));
  normalizedEntriesCache.set(entities, result);
  return result;
}

function normalizedDevices(devices: ClassifierHass["devices"]): Record<string, DeviceEntry> {
  if (!devices) return {};
  if (!Array.isArray(devices)) return devices;
  const cached = normalizedDevicesCache.get(devices);
  if (cached) return cached;
  const result = Object.fromEntries(devices.map((device) => [device.id, device]));
  normalizedDevicesCache.set(devices, result);
  return result;
}

function isHiddenEntry(entry: RegistryEntry): boolean {
  return Boolean(entry.hidden || entry.hidden_by || entry.disabled_by);
}

function isDiagnosticOrConfig(entry: RegistryEntry): boolean {
  return entry.entity_category === "diagnostic" || entry.entity_category === "config";
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validAreaToken(value: unknown): string | null {
  const text = nonEmptyString(value);
  if (!text) return null;
  if (INVALID_STATES.has(text.toLowerCase())) return null;
  return text;
}

/** True when an entity belongs to the Bermuda BLE Trilateration integration. */
export function isBermudaEntity(entry: RegistryEntry | undefined, state?: EntityState): boolean {
  if (entry?.platform === "bermuda") return true;
  const attrs = state?.attributes;
  if (attrs?.device_class === BERMUDA_DEVICE_CLASS) return true;
  const id = entry?.entity_id || state?.entity_id || "";
  if (id.startsWith("device_tracker.") && id.toLowerCase().includes("bermuda")) {
    return Boolean(
      attrs &&
        (attrs.source_type === "bluetooth_le" ||
          nonEmptyString(attrs.area) ||
          nonEmptyString(attrs.area_id) ||
          nonEmptyString(attrs.area_name) ||
          nonEmptyString(attrs.scanner)),
    );
  }
  return false;
}

interface BermudaGroupBucket {
  deviceId?: string;
  areaSensor?: RegistryEntry;
  tracker?: RegistryEntry;
  distance?: RegistryEntry;
}

interface BermudaSnapshot {
  statesRef: ClassifierHass["states"];
  entitiesRef: ClassifierHass["entities"];
  devicesRef: ClassifierHass["devices"];
  hasBermuda: boolean;
  buckets: BermudaGroupBucket[];
}

const bermudaSnapshotCache = new WeakMap<ClassifierHass, BermudaSnapshot>();

function getBermudaSnapshot(hass: ClassifierHass): BermudaSnapshot {
  const cached = bermudaSnapshotCache.get(hass);
  if (
    cached &&
    cached.statesRef === hass.states &&
    cached.entitiesRef === hass.entities &&
    cached.devicesRef === hass.devices
  ) {
    return cached;
  }

  const states = hass.states ?? {};
  const entries = normalizedEntries(hass);
  let hasBermuda = false;
  const bermudaEntries = new Map<string, RegistryEntry>();

  for (const entry of entries) {
    if (!entry.entity_id) continue;
    const state = states[entry.entity_id];
    if (isBermudaEntity(entry, state)) {
      hasBermuda = true;
      bermudaEntries.set(entry.entity_id, entry);
    }
  }

  for (const [entityId, state] of Object.entries(states)) {
    if (bermudaEntries.has(entityId)) continue;
    const synthetic: RegistryEntry = { entity_id: entityId };
    if (isBermudaEntity(synthetic, state)) {
      hasBermuda = true;
      bermudaEntries.set(entityId, synthetic);
    }
  }

  const groups = new Map<string, BermudaGroupBucket>();
  if (hasBermuda) {
    const bucketFor = (entry: RegistryEntry): BermudaGroupBucket => {
      const key = deviceGroupKey(entry);
      let bucket = groups.get(key);
      if (!bucket) {
        bucket = { deviceId: entry.device_id ?? undefined };
        groups.set(key, bucket);
      }
      if (!bucket.deviceId && entry.device_id) bucket.deviceId = entry.device_id;
      return bucket;
    };

    for (const entry of bermudaEntries.values()) {
      const state = states[entry.entity_id];
      if (!state) continue;

      if (isBermudaAreaSensor(entry, state)) {
        const bucket = bucketFor(entry);
        if (!bucket.areaSensor || entry.entity_id < bucket.areaSensor.entity_id) {
          bucket.areaSensor = entry;
        }
        continue;
      }

      if (isBermudaTracker(entry, state)) {
        const bucket = bucketFor(entry);
        if (!bucket.tracker || entry.entity_id < bucket.tracker.entity_id) {
          bucket.tracker = entry;
        }
        continue;
      }

      if (isBermudaDistanceSensor(entry, state)) {
        const bucket = bucketFor(entry);
        if (!bucket.distance || entry.entity_id < bucket.distance.entity_id) {
          bucket.distance = entry;
        }
      }
    }
  }

  const snapshot: BermudaSnapshot = {
    statesRef: hass.states,
    entitiesRef: hass.entities,
    devicesRef: hass.devices,
    hasBermuda,
    buckets: [...groups.values()],
  };
  bermudaSnapshotCache.set(hass, snapshot);
  return snapshot;
}

/** True when Home Assistant appears to have Bermuda BLE Trilateration installed/present. */
export function hasBermudaIntegration(hass: ClassifierHass): boolean {
  return getBermudaSnapshot(hass).hasBermuda;
}

function isBermudaGlobalEntity(entityId: string, uniqueId?: string | null): boolean {
  if (entityId.includes("bermuda_global_")) return true;
  if (typeof uniqueId === "string" && uniqueId.startsWith("BERMUDA_GLOBAL_")) return true;
  return false;
}

function isBermudaAreaSensor(entry: RegistryEntry, state: EntityState): boolean {
  const id = entry.entity_id;
  if (!id.startsWith("sensor.")) return false;
  if (isHiddenEntry(entry) || isDiagnosticOrConfig(entry)) return false;
  if (!isBermudaEntity(entry, state)) return false;
  if (isBermudaGlobalEntity(id, entry.unique_id)) return false;

  const objectId = id.slice("sensor.".length).toLowerCase();
  const unique = typeof entry.unique_id === "string" ? entry.unique_id.toLowerCase() : "";
  if (
    objectId.includes("_distance_to_") ||
    objectId.includes("_unfiltered_distance_to_") ||
    NON_AREA_SENSOR_SUFFIXES.some((suffix) => objectId.endsWith(suffix) || unique.endsWith(suffix))
  ) {
    return false;
  }

  const attrs = state.attributes ?? {};
  // Distance, RSSI, and global count sensors have numeric measurement state_class or distance device_class.
  if (attrs.state_class === "measurement" || attrs.device_class === "distance") return false;

  // Distinguish renamed floor sensors: floor sensors report floor_name as state while area_name differs.
  const floorName = nonEmptyString(attrs.floor_name);
  const areaName = nonEmptyString(attrs.area_name);
  const stateVal = nonEmptyString(state.state);
  if (
    floorName &&
    areaName &&
    stateVal &&
    floorName.toLowerCase() !== areaName.toLowerCase() &&
    stateVal.toLowerCase() === floorName.toLowerCase()
  ) {
    return false;
  }

  const friendly = nonEmptyString(attrs.friendly_name);
  if (friendly && /\bfloor$/i.test(friendly) && !objectId.endsWith("_area")) {
    return false;
  }

  return Boolean(
    objectId.endsWith("_area") ||
      attrs.device_class === BERMUDA_DEVICE_CLASS ||
      "area_id" in attrs ||
      "area_name" in attrs,
  );
}

function isBermudaDistanceSensor(entry: RegistryEntry, state: EntityState): boolean {
  const id = entry.entity_id;
  if (!id.startsWith("sensor.")) return false;
  if (isHiddenEntry(entry) || isDiagnosticOrConfig(entry)) return false;
  if (!isBermudaEntity(entry, state)) return false;
  if (isBermudaGlobalEntity(id, entry.unique_id)) return false;

  const objectId = id.slice("sensor.".length).toLowerCase();
  if (objectId.includes("_distance_to_") || objectId.includes("_unfiltered_distance_to_")) return false;
  const unique = typeof entry.unique_id === "string" ? entry.unique_id.toLowerCase() : "";
  return objectId.endsWith("_distance") || unique.endsWith("_range") || state.attributes?.device_class === "distance";
}

function isBermudaTracker(entry: RegistryEntry, state: EntityState): boolean {
  const id = entry.entity_id;
  if (!id.startsWith("device_tracker.")) return false;
  if (isHiddenEntry(entry)) return false;
  return isBermudaEntity(entry, state);
}

function matchesAreaTarget(
  entityId: string,
  state: EntityState,
  areaId: string,
  areaName: string | null,
): boolean {
  const rawState = nonEmptyString(state.state);
  if (!rawState) return false;
  const lowerState = rawState.toLowerCase();
  const isTracker = entityId.startsWith("device_tracker.");
  if (isTracker ? AWAY_TRACKER_STATES.has(lowerState) : INVALID_STATES.has(lowerState)) {
    return false;
  }

  const targetIdLower = areaId.trim().toLowerCase();
  const targetNameLower = areaName ? areaName.trim().toLowerCase() : null;
  const attrs = state.attributes ?? {};

  // Priority 1: exact area_id attribute (disambiguates duplicate area names across floors/buildings).
  const attrAreaId = validAreaToken(attrs.area_id);
  if (attrAreaId) {
    return attrAreaId.toLowerCase() === targetIdLower;
  }

  // Priority 2: area_name or area attribute (used by Bermuda area sensors & device_trackers).
  const attrAreaName = validAreaToken(attrs.area_name) ?? validAreaToken(attrs.area);
  if (attrAreaName) {
    const candidate = attrAreaName.toLowerCase();
    return candidate === targetIdLower || (targetNameLower !== null && candidate === targetNameLower);
  }

  // Priority 3: state value itself (for Bermuda sensors or area-reporting trackers without area attributes).
  if (isTracker && lowerState === "home") return false;
  return lowerState === targetIdLower || (targetNameLower !== null && lowerState === targetNameLower);
}

/**
 * Clean display name for a Bermuda tracked device.
 * Prefers user-customized device name, strips trailing "Area", "Bermuda Tracker", and "BLE".
 */
export function bermudaDeviceName(
  entityId: string,
  state?: EntityState,
  device?: DeviceEntry,
): string {
  const raw =
    nonEmptyString(device?.name_by_user) ??
    nonEmptyString(device?.name) ??
    nonEmptyString(state?.attributes?.friendly_name) ??
    entityId;

  let cleaned = raw
    .replace(/\s+(?:Bermuda\s+)?Tracker$/i, "")
    .replace(/\s+Area$/i, "")
    .replace(/\s+BLE$/i, "")
    .trim();

  if (!cleaned) cleaned = raw;
  return cleaned;
}

/**
 * Semantic MDI icon for a Bermuda tracked device (watch, iPad, iPhone, laptop, etc.).
 * Bermuda sets the Area sensor's own `attributes.icon` to the room's icon (e.g. `mdi:bed`),
 * so we match device semantics first rather than copying the area's icon.
 */
export function bermudaDeviceIcon(
  name: string,
  entityId: string,
  state?: EntityState,
  areaIcon?: string | null,
): string {
  const searchable = `${name} ${entityId.replace(/[._-]+/g, " ")}`;
  for (const [pattern, icon] of DEVICE_ICON_RULES) {
    if (pattern.test(searchable)) return icon;
  }
  const stateIcon = nonEmptyString(state?.attributes?.icon);
  if (
    stateIcon &&
    stateIcon !== areaIcon &&
    stateIcon !== "mdi:bluetooth-connect" &&
    stateIcon !== "mdi:home-search"
  ) {
    return stateIcon;
  }
  return "mdi:bluetooth";
}

/** Format a Bermuda distance sensor state cleanly (e.g. "16.4 ft" or "3.2 m"). */
export function formatBermudaDistance(
  state: EntityState | undefined,
  formatEntityState?: (state: EntityState) => string,
): string | null {
  if (!state) return null;
  const raw = nonEmptyString(state.state);
  if (!raw || INVALID_STATES.has(raw.toLowerCase())) return null;

  if (formatEntityState) {
    try {
      const formatted = formatEntityState(state);
      if (typeof formatted === "string" && formatted.trim().length > 0) {
        return formatted.trim();
      }
    } catch {
      // Fall through to local numeric formatting.
    }
  }

  const unit = nonEmptyString(state.attributes?.unit_of_measurement);
  const num = Number(raw);
  const value = Number.isFinite(num) ? num.toFixed(1) : raw;
  return unit ? `${value} ${unit}` : value;
}

function deviceGroupKey(entry: RegistryEntry): string {
  if (entry.device_id) return `dev:${entry.device_id}`;
  const dot = entry.entity_id.indexOf(".");
  const objectId = (dot >= 0 ? entry.entity_id.slice(dot + 1) : entry.entity_id).toLowerCase();
  const base = objectId
    .replace(/_bermuda_tracker$/, "")
    .replace(/_tracker$/, "")
    .replace(/_area$/, "")
    .replace(/_distance$/, "");
  return `obj:${base}`;
}

/**
 * Collect all Bermuda-tracked devices currently located in `areaId`.
 * Returns an empty array when Bermuda is not installed/present.
 */
export function collectBermudaForArea(
  hass: ClassifierHass,
  areaId: string,
): BermudaLocatedEntity[] {
  const snapshot = getBermudaSnapshot(hass);
  if (!snapshot.hasBermuda || snapshot.buckets.length === 0) return [];

  const states = hass.states ?? {};
  const devices = normalizedDevices(hass.devices);
  const area = hass.areas?.[areaId];
  const areaName = nonEmptyString(area?.name);
  const areaIcon = nonEmptyString(area?.icon);

  const located: BermudaLocatedEntity[] = [];
  for (const bucket of snapshot.buckets) {
    // Prefer the Area sensor; fall back to device_tracker only when no Area sensor exists.
    const primary = bucket.areaSensor ?? bucket.tracker;
    if (!primary) continue;
    const primaryState = states[primary.entity_id];
    if (!primaryState) continue;
    if (!matchesAreaTarget(primary.entity_id, primaryState, areaId, areaName)) continue;

    const device = bucket.deviceId ? devices[bucket.deviceId] : undefined;
    const name = bermudaDeviceName(primary.entity_id, primaryState, device);
    const icon = bermudaDeviceIcon(name, primary.entity_id, primaryState, areaIcon);

    const item: BermudaLocatedEntity = {
      entityId: primary.entity_id,
      name,
      icon,
    };
    if (bucket.distance) item.distanceEntityId = bucket.distance.entity_id;
    if (bucket.tracker) item.trackerEntityId = bucket.tracker.entity_id;
    if (bucket.deviceId) item.deviceId = bucket.deviceId;
    located.push(item);
  }

  return located.sort((a, b) => a.name.localeCompare(b.name) || a.entityId.localeCompare(b.entityId));
}

/**
 * Compact pill representation for Bermuda-located devices on a collapsed Area Card.
 * Shows up to `maxIcons` icons directly (default 4); beyond that shows `maxIcons - 1` icons plus `+N`.
 */
export function bermudaBadgeSummary(
  items: readonly BermudaLocatedEntity[] | undefined,
  maxIcons = 4,
): BermudaBadgeSummary | null {
  if (!items || items.length === 0) return null;
  const limit = Math.max(1, maxIcons);
  const count = items.length;
  const ariaLabel = `Located here: ${items.map((item) => item.name).join(", ")}`;
  if (count <= limit) {
    return {
      icons: items.map((item) => item.icon),
      overflow: 0,
      count,
      ariaLabel,
    };
  }
  const visible = Math.max(1, limit - 1);
  return {
    icons: items.slice(0, visible).map((item) => item.icon),
    overflow: count - visible,
    count,
    ariaLabel,
  };
}
