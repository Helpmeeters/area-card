/**
 * Pins and floor expansion live in Home Assistant frontend user data
 * (`.storage/frontend.user_data_<user id>`). Lovelace cannot open that store
 * itself, so this module subscribes with `frontend/subscribe_user_data`.
 * The first snapshot copies matching localStorage keys once.
 */
import {
  BACKGROUND_MODE_KEY_PREFIX,
  areaBackgroundEqual,
  backgroundModeKey,
  parseAreaBackground,
  serializeAreaBackground,
  type AreaBackgroundMode,
} from "./background-mode";
import { parseBatteryMode, type BatteryMode } from "./battery";
import {
  ENTITY_ORDER_KEY_PREFIX,
  cloneEntityOrder,
  entityOrderEqual,
  entityOrderKey,
  parseEntityOrder,
  serializeEntityOrder,
  type AreaEntityOrder,
} from "./entity-order";
import {
  FLOOR_COLLAPSED_AREAS_KEY_PREFIX,
  FLOOR_CONTENT_KEY_PREFIX,
  FLOOR_EXPANDED_KEY_PREFIX,
  FLOOR_SORT_BY_PRESENCE_KEY_PREFIX,
  floorCollapsedAreasKey,
  floorContentKey,
  floorExpandedKey,
  floorSortByPresenceKey,
  parseFloorCollapsedAreas,
  parseFloorContent,
  parseFloorSortByPresence,
  type FloorContent,
} from "./floor-state";
import {
  GROUP_IGNORE_KEY_PREFIX,
  cloneGroupIgnores,
  groupIgnoreKey,
  groupIgnoresEqual,
  parseGroupIgnores,
  serializeGroupIgnores,
  type AreaGroupIgnores,
} from "./group-suggestions";
import { scopedStateId } from "./instance-scope";
import {
  PINNED_KEY_PREFIX,
  legacyBackgroundCamera,
  parseAreaPins,
  pinnedKey,
  pinnedOrder,
  serializeAreaPins,
  type AreaPins,
} from "./pinned-entities";
import type { ClassifierHass } from "./sections";
import {
  THERMOSTAT_CARD_KEY_PREFIX,
  parseThermostatCard,
  serializeThermostatCard,
  thermostatCardEqual,
  thermostatCardKey,
  type ThermostatCardChoice,
} from "./thermostat-card";

/** One battery filter per area instance, for the signed-in user. */
export const BATTERY_MODE_KEY_PREFIX = "area-card-battery:";

/** Ledger of legacy unscoped area/floor keys already claimed by a card instance. */
export const INSTANCE_MIGRATIONS_KEY = "area-card-instance-migrations";

export function batteryModeKey(areaId: string, instanceId?: string): string {
  return `${BATTERY_MODE_KEY_PREFIX}${scopedStateId(areaId, instanceId)}`;
}

interface FrontendHass {
  user?: { id?: string };
  connection?: {
    subscribeMessage(
      callback: (event: { value: unknown }) => void,
      command: { type: "frontend/subscribe_user_data" },
    ): Promise<() => void>;
  };
  callWS?(message: Record<string, unknown>): Promise<unknown>;
}

type CacheEntry =
  | { kind: "pins"; pins: AreaPins }
  | { kind: "floor"; expanded: boolean }
  | { kind: "floorCollapsedAreas"; count: number }
  | { kind: "floorSortByPresence"; enabled: boolean }
  | { kind: "floorContent"; content: FloorContent }
  | { kind: "battery"; mode: BatteryMode }
  | { kind: "order"; order: AreaEntityOrder }
  | { kind: "background"; bg: AreaBackgroundMode }
  | { kind: "groupIgnore"; ignores: AreaGroupIgnores }
  | { kind: "thermostatCard"; choice: ThermostatCardChoice };

interface WriteChain {
  count: number;
  tail: Promise<void>;
}

interface BrowserStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

const listeners = new Set<(key: string) => void>();

let generation = 0;
let cache = new Map<string, CacheEntry>();
let chains = new Map<string, WriteChain>();
let migrationsCache: Record<string, string> = {};
let claimingPromises = new Map<string, Promise<boolean>>();
let userId: string | undefined;
let userKnown = false;
let loadPromise: Promise<void> | undefined;
let unsubscribe: (() => void) | undefined;
let releaseLoad: (() => void) | undefined;
let migrated = false;

function hassApi(hass: ClassifierHass): FrontendHass {
  return hass as unknown as FrontendHass;
}

function isPinKey(key: string): boolean {
  return key.startsWith(PINNED_KEY_PREFIX);
}

function isFloorKey(key: string): boolean {
  return key.startsWith(FLOOR_EXPANDED_KEY_PREFIX);
}

function isFloorCollapsedAreasKey(key: string): boolean {
  return key.startsWith(FLOOR_COLLAPSED_AREAS_KEY_PREFIX);
}

function isFloorSortByPresenceKey(key: string): boolean {
  return key.startsWith(FLOOR_SORT_BY_PRESENCE_KEY_PREFIX);
}

function isFloorContentKey(key: string): boolean {
  return key.startsWith(FLOOR_CONTENT_KEY_PREFIX);
}

function isBatteryKey(key: string): boolean {
  return key.startsWith(BATTERY_MODE_KEY_PREFIX);
}

function isOrderKey(key: string): boolean {
  return key.startsWith(ENTITY_ORDER_KEY_PREFIX);
}

function isBackgroundKey(key: string): boolean {
  return key.startsWith(BACKGROUND_MODE_KEY_PREFIX);
}

function isGroupIgnoreKey(key: string): boolean {
  return key.startsWith(GROUP_IGNORE_KEY_PREFIX);
}

function isThermostatCardKey(key: string): boolean {
  return key.startsWith(THERMOSTAT_CARD_KEY_PREFIX);
}

function isAreaCardKey(key: string): boolean {
  return (
    isPinKey(key) ||
    isFloorKey(key) ||
    isFloorCollapsedAreasKey(key) ||
    isFloorSortByPresenceKey(key) ||
    isFloorContentKey(key) ||
    isBatteryKey(key) ||
    isOrderKey(key) ||
    isBackgroundKey(key) ||
    isGroupIgnoreKey(key) ||
    isThermostatCardKey(key)
  );
}

function asDict(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function pinBackground(pins: AreaPins): readonly string[] {
  return pins.background ?? [];
}

function pinChip(pins: AreaPins): readonly string[] {
  return pins.chip ?? [];
}

function pinSolo(pins: AreaPins): readonly string[] {
  return pins.solo ?? [];
}

function pinsEqual(left: AreaPins, right: AreaPins): boolean {
  return (
    sameIds(left.always, right.always) &&
    sameIds(left.whenOn, right.whenOn) &&
    sameIds(pinChip(left), pinChip(right)) &&
    sameIds(pinSolo(left), pinSolo(right)) &&
    sameIds(pinBackground(left), pinBackground(right)) &&
    sameIds(pinnedOrder(left), pinnedOrder(right))
  );
}

function clonePins(pins: AreaPins): AreaPins {
  const order = pinnedOrder(pins);
  const defaultOrder = [...pins.always, ...pins.whenOn];
  const chip = pinChip(pins);
  const solo = pinSolo(pins);
  return {
    always: [...pins.always],
    whenOn: [...pins.whenOn],
    ...(chip.length > 0 ? { chip: [...chip] } : {}),
    ...(solo.length > 0 ? { solo: [...solo] } : {}),
    background: [...pinBackground(pins)],
    ...(sameIds(order, defaultOrder) ? {} : { order }),
  };
}

function emptyObservablePins(): AreaPins {
  return { always: [], whenOn: [], background: [] };
}

/** Missing floors stay expanded, which is the card default. */
function floorBoolean(value: unknown): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return true;
}

function departsFromDefault(entry: CacheEntry): boolean {
  if (entry.kind === "floor") return entry.expanded === false;
  if (entry.kind === "floorCollapsedAreas") return entry.count > 0;
  if (entry.kind === "floorSortByPresence") return entry.enabled === false;
  if (entry.kind === "floorContent") return entry.content !== "pinned";
  if (entry.kind === "battery") return entry.mode !== "off";
  if (entry.kind === "order") return Object.keys(entry.order).length > 0;
  if (entry.kind === "background") return entry.bg.mode !== "light-tint";
  if (entry.kind === "groupIgnore") return Object.keys(entry.ignores).length > 0;
  if (entry.kind === "thermostatCard") return entry.choice.mode !== "default";
  return (
    entry.pins.always.length > 0 ||
    entry.pins.whenOn.length > 0 ||
    pinChip(entry.pins).length > 0 ||
    pinBackground(entry.pins).length > 0
  );
}

function notify(key: string): void {
  for (const listener of [...listeners]) listener(key);
}

function commitPins(key: string, pins: AreaPins): void {
  const next = clonePins(pins);
  const prev = cache.get(key);
  if (prev?.kind === "pins" && pinsEqual(prev.pins, next)) return;
  const previous = prev?.kind === "pins" ? prev.pins : emptyObservablePins();
  cache.set(key, { kind: "pins", pins: next });
  if (!pinsEqual(previous, next)) notify(key);
}

function commitFloor(key: string, expanded: boolean): void {
  const prev = cache.get(key);
  if (prev?.kind === "floor" && prev.expanded === expanded) return;
  const previous = prev?.kind === "floor" ? prev.expanded : true;
  cache.set(key, { kind: "floor", expanded });
  if (previous !== expanded) notify(key);
}

function commitFloorCollapsedAreas(key: string, count: number): void {
  const prev = cache.get(key);
  if (prev?.kind === "floorCollapsedAreas" && prev.count === count) return;
  const previous = prev?.kind === "floorCollapsedAreas" ? prev.count : 0;
  cache.set(key, { kind: "floorCollapsedAreas", count });
  if (previous !== count) notify(key);
}

function commitFloorSortByPresence(key: string, enabled: boolean): void {
  const prev = cache.get(key);
  if (prev?.kind === "floorSortByPresence" && prev.enabled === enabled) return;
  const previous = prev?.kind === "floorSortByPresence" ? prev.enabled : true;
  cache.set(key, { kind: "floorSortByPresence", enabled });
  if (previous !== enabled) notify(key);
}

function commitFloorContent(key: string, content: FloorContent): void {
  const prev = cache.get(key);
  if (prev?.kind === "floorContent" && prev.content === content) return;
  const previous = prev?.kind === "floorContent" ? prev.content : "pinned";
  cache.set(key, { kind: "floorContent", content });
  if (previous !== content) notify(key);
}

function commitBattery(key: string, mode: BatteryMode): void {
  const prev = cache.get(key);
  if (prev?.kind === "battery" && prev.mode === mode) return;
  const previous = prev?.kind === "battery" ? prev.mode : "off";
  cache.set(key, { kind: "battery", mode });
  if (previous !== mode) notify(key);
}

function commitOrder(key: string, order: AreaEntityOrder): void {
  const next = cloneEntityOrder(order);
  const prev = cache.get(key);
  if (prev?.kind === "order" && entityOrderEqual(prev.order, next)) return;
  const previous = prev?.kind === "order" ? prev.order : {};
  cache.set(key, { kind: "order", order: next });
  if (!entityOrderEqual(previous, next)) notify(key);
}

function commitBackground(key: string, bg: AreaBackgroundMode): void {
  const next: AreaBackgroundMode = { ...bg };
  const prev = cache.get(key);
  if (prev?.kind === "background" && areaBackgroundEqual(prev.bg, next)) return;
  const previous: AreaBackgroundMode = prev?.kind === "background" ? prev.bg : { mode: "light-tint" };
  cache.set(key, { kind: "background", bg: next });
  if (!areaBackgroundEqual(previous, next)) notify(key);
}

function commitGroupIgnore(key: string, ignores: AreaGroupIgnores): void {
  const next = cloneGroupIgnores(ignores);
  const prev = cache.get(key);
  if (prev?.kind === "groupIgnore" && groupIgnoresEqual(prev.ignores, next)) return;
  const previous: AreaGroupIgnores = prev?.kind === "groupIgnore" ? prev.ignores : {};
  cache.set(key, { kind: "groupIgnore", ignores: next });
  if (!groupIgnoresEqual(previous, next)) notify(key);
}

function commitThermostatCard(key: string, choice: ThermostatCardChoice): void {
  const next: ThermostatCardChoice = { ...choice };
  const prev = cache.get(key);
  if (prev?.kind === "thermostatCard" && thermostatCardEqual(prev.choice, next)) return;
  const previous: ThermostatCardChoice = prev?.kind === "thermostatCard" ? prev.choice : { mode: "default" };
  cache.set(key, { kind: "thermostatCard", choice: next });
  if (!thermostatCardEqual(previous, next)) notify(key);
}

function commitSent(key: string, value: unknown): void {
  if (isPinKey(key)) commitPins(key, parseAreaPins(value));
  else if (isFloorKey(key)) commitFloor(key, floorBoolean(value));
  else if (isFloorCollapsedAreasKey(key)) commitFloorCollapsedAreas(key, parseFloorCollapsedAreas(value));
  else if (isFloorSortByPresenceKey(key)) commitFloorSortByPresence(key, parseFloorSortByPresence(value));
  else if (isFloorContentKey(key)) commitFloorContent(key, parseFloorContent(value));
  else if (isBatteryKey(key)) commitBattery(key, parseBatteryMode(value));
  else if (isOrderKey(key)) commitOrder(key, parseEntityOrder(value));
  else if (isBackgroundKey(key)) commitBackground(key, parseAreaBackground(value));
  else if (isGroupIgnoreKey(key)) commitGroupIgnore(key, parseGroupIgnores(value));
  else if (isThermostatCardKey(key)) commitThermostatCard(key, parseThermostatCard(value));
}

function forget(key: string): void {
  const prev = cache.get(key);
  if (!prev) return;
  cache.delete(key);
  if (departsFromDefault(prev)) notify(key);
}

function isWriting(key: string): boolean {
  return (chains.get(key)?.count ?? 0) > 0;
}

function parseMigrations(value: unknown): Record<string, string> {
  const dict = asDict(value);
  if (!dict) return {};
  const result: Record<string, string> = {};
  for (const [key, target] of Object.entries(dict)) {
    if (typeof target === "string" && target.trim().length > 0) {
      result[key] = target.trim();
    }
  }
  return result;
}

function serializeCacheEntry(entry: CacheEntry): unknown {
  if (entry.kind === "pins") return serializeAreaPins(entry.pins);
  if (entry.kind === "floor") return entry.expanded;
  if (entry.kind === "floorCollapsedAreas") return entry.count;
  if (entry.kind === "floorSortByPresence") return entry.enabled;
  if (entry.kind === "floorContent") return entry.content;
  if (entry.kind === "battery") return entry.mode;
  if (entry.kind === "order") return serializeEntityOrder(entry.order);
  if (entry.kind === "background") return serializeAreaBackground(entry.bg);
  if (entry.kind === "thermostatCard") return serializeThermostatCard(entry.choice);
  return serializeGroupIgnores(entry.ignores);
}

/**
 * Each event is the whole user-data document. Area-card keys missing from it
 * are gone, except a key whose write is still in flight: its echo must not
 * put the previous pin cycle back.
 */
function applyDocument(doc: Record<string, unknown>, gen: number, migrateLegacyBackground: boolean): void {
  if (!isWriting(INSTANCE_MIGRATIONS_KEY)) {
    migrationsCache = parseMigrations(doc[INSTANCE_MIGRATIONS_KEY]);
  }
  const seen = new Set<string>();
  for (const [key, raw] of Object.entries(doc)) {
    if (gen !== generation) return;
    if (!isAreaCardKey(key)) continue;
    seen.add(key);
    if (isWriting(key)) continue;
    if (isPinKey(key)) commitPins(key, parseAreaPins(raw));
    else if (isFloorCollapsedAreasKey(key)) commitFloorCollapsedAreas(key, parseFloorCollapsedAreas(raw));
    else if (isFloorSortByPresenceKey(key)) commitFloorSortByPresence(key, parseFloorSortByPresence(raw));
    else if (isFloorContentKey(key)) commitFloorContent(key, parseFloorContent(raw));
    else if (isBatteryKey(key)) commitBattery(key, parseBatteryMode(raw));
    else if (isOrderKey(key)) commitOrder(key, parseEntityOrder(raw));
    else if (isBackgroundKey(key)) commitBackground(key, parseAreaBackground(raw));
    else if (isGroupIgnoreKey(key)) commitGroupIgnore(key, parseGroupIgnores(raw));
    else if (isThermostatCardKey(key)) commitThermostatCard(key, parseThermostatCard(raw));
    else commitFloor(key, floorBoolean(raw));
  }
  if (gen !== generation) return;
  if (migrateLegacyBackground) {
    for (const [key, raw] of Object.entries(doc)) {
      if (gen !== generation) return;
      if (!isPinKey(key)) continue;
      const areaId = key.slice(PINNED_KEY_PREFIX.length);
      if (!areaId) continue;
      const bgKey = backgroundModeKey(areaId);
      if (seen.has(bgKey) || isWriting(bgKey)) continue;
      const legacyCamera = legacyBackgroundCamera(raw);
      if (legacyCamera) {
        seen.add(bgKey);
        commitBackground(bgKey, { mode: "camera", entityId: legacyCamera });
      }
    }
  }
  for (const key of [...cache.keys()]) {
    if (seen.has(key) || isWriting(key)) continue;
    forget(key);
  }
}

function browserStorage(): BrowserStorage | undefined {
  try {
    const storage = globalThis.localStorage as BrowserStorage | undefined;
    if (!storage || typeof storage.getItem !== "function" || typeof storage.removeItem !== "function") {
      return undefined;
    }
    return storage;
  } catch {
    return undefined;
  }
}

function removeStored(storage: BrowserStorage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // A blocked localStorage should not fail the snapshot.
  }
}

function listAreaCardKeys(storage: BrowserStorage): string[] {
  const keys: string[] = [];
  const length = storage.length;
  if (typeof length !== "number" || !Number.isFinite(length) || length < 0) return keys;
  if (typeof storage.key !== "function") return keys;
  for (let index = 0; index < length; index += 1) {
    const key = storage.key(index);
    if (typeof key === "string" && isAreaCardKey(key)) keys.push(key);
  }
  return keys;
}

async function migrateKey(
  storage: BrowserStorage,
  key: string,
  serverDoc: Record<string, unknown>,
  api: FrontendHass,
  gen: number,
): Promise<void> {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return;
  }
  if (Object.prototype.hasOwnProperty.call(serverDoc, key)) {
    removeStored(storage, key);
    return;
  }
  try {
    if (isPinKey(key)) {
      await setValue(api, key, serializeAreaPins(parseAreaPins(raw)));
    } else if (isBatteryKey(key)) {
      const mode = parseBatteryMode(raw);
      if (raw !== mode) {
        removeStored(storage, key);
        return;
      }
      await setValue(api, key, mode);
    } else if (raw === "true" || raw === "false") {
      await setValue(api, key, raw === "true");
    } else {
      removeStored(storage, key);
      return;
    }
  } catch {
    // The next visit can retry. Leave the localStorage item in place.
    return;
  }
  if (gen !== generation) return;
  removeStored(storage, key);
}

async function migrateFromLocalStorage(
  serverDoc: Record<string, unknown>,
  api: FrontendHass,
  gen: number,
): Promise<void> {
  const storage = browserStorage();
  if (!storage) return;
  let keys: string[];
  try {
    keys = listAreaCardKeys(storage);
  } catch {
    return;
  }
  for (const key of keys) {
    if (gen !== generation) return;
    await migrateKey(storage, key, serverDoc, api, gen);
  }
}

async function applySnapshot(value: unknown, api: FrontendHass, gen: number): Promise<void> {
  if (gen !== generation) return;
  const doc = asDict(value);
  if (!doc) return;
  const migrate = !migrated;
  if (migrate) migrated = true;
  applyDocument(doc, gen, migrate);
  if (!migrate || gen !== generation) return;
  await migrateFromLocalStorage(doc, api, gen);
}

function eventValue(event: { value?: unknown } | null | undefined): unknown {
  if (!event || typeof event !== "object" || !("value" in event)) return undefined;
  return event.value;
}

function finishLoad(
  settled: { current: boolean },
  cancel: () => void,
  resolve: () => void,
  reject: (error: unknown) => void,
  error?: unknown,
): void {
  if (settled.current) return;
  settled.current = true;
  if (releaseLoad === cancel) releaseLoad = undefined;
  if (error === undefined) resolve();
  else reject(error);
}

function subscribeAndWait(api: FrontendHass, gen: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const settled = { current: false };
    const cancel = () => finishLoad(settled, cancel, resolve, reject);
    releaseLoad = cancel;
    const connection = api.connection;
    const subscribe = connection?.subscribeMessage;
    if (!connection || typeof subscribe !== "function") {
      finishLoad(settled, cancel, resolve, reject, new Error("Home Assistant user data is unavailable"));
      return;
    }
    let opened = false;
    const onEvent = (event: { value: unknown }) => {
      if (gen !== generation) {
        cancel();
        return;
      }
      const job = applySnapshot(eventValue(event), api, gen);
      if (opened) {
        void job.catch(() => undefined);
        return;
      }
      opened = true;
      job.then(
        () => cancel(),
        (error: unknown) => {
          if (gen !== generation) cancel();
          else finishLoad(settled, cancel, resolve, reject, error);
        },
      );
    };
    try {
      Promise.resolve(connection.subscribeMessage(onEvent, { type: "frontend/subscribe_user_data" })).then(
        (stop) => {
          if (gen !== generation) {
            try {
              stop();
            } catch {
              // The socket may already be closed.
            }
            cancel();
            return;
          }
          unsubscribe = stop;
        },
        (error: unknown) => {
          if (gen !== generation) cancel();
          else finishLoad(settled, cancel, resolve, reject, error);
        },
      );
    } catch (error) {
      finishLoad(settled, cancel, resolve, reject, error);
    }
  });
}

function valueOfGet(result: unknown): unknown {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(result, "value")) return undefined;
  return (result as { value: unknown }).value;
}

function fetchOnce(api: FrontendHass, gen: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const settled = { current: false };
    const cancel = () => finishLoad(settled, cancel, resolve, reject);
    releaseLoad = cancel;
    if (typeof api.callWS !== "function") {
      finishLoad(settled, cancel, resolve, reject, new Error("Home Assistant user data is unavailable"));
      return;
    }
    Promise.resolve(api.callWS({ type: "frontend/get_user_data" })).then(
      (result) => {
        if (gen !== generation) {
          cancel();
          return;
        }
        applySnapshot(valueOfGet(result), api, gen).then(
          () => cancel(),
          (error: unknown) => {
            if (gen !== generation) cancel();
            else finishLoad(settled, cancel, resolve, reject, error);
          },
        );
      },
      (error: unknown) => {
        if (gen !== generation) cancel();
        else finishLoad(settled, cancel, resolve, reject, error);
      },
    );
  });
}

function dropCacheAndSubscription(): void {
  generation += 1;
  const cancel = releaseLoad;
  releaseLoad = undefined;
  cancel?.();
  const stop = unsubscribe;
  unsubscribe = undefined;
  if (stop) {
    try {
      stop();
    } catch {
      // The socket may already be closed.
    }
  }
  const stale = [...cache.entries()];
  cache = new Map();
  chains = new Map();
  migrationsCache = {};
  claimingPromises = new Map();
  loadPromise = undefined;
  migrated = false;
  for (const [key, entry] of stale) {
    if (departsFromDefault(entry)) notify(key);
  }
}

function finishChain(key: string, current: WriteChain): void {
  current.count -= 1;
  if (current.count <= 0 && chains.get(key) === current) chains.delete(key);
}

/** Older writes for this key finish before newer ones start, so a late response cannot restore a previous pin cycle. */
function enqueue(key: string, work: () => Promise<void>): Promise<void> {
  let chain = chains.get(key);
  if (!chain) {
    chain = { count: 0, tail: Promise.resolve() };
    chains.set(key, chain);
  }
  chain.count += 1;
  const current = chain;
  const run = current.tail.then(work, work);
  current.tail = run.then(
    () => finishChain(key, current),
    () => finishChain(key, current),
  );
  return run;
}

function setValue(api: FrontendHass, key: string, value: unknown): Promise<void> {
  if (typeof api.callWS !== "function") {
    return Promise.reject(new Error("Home Assistant user data is unavailable"));
  }
  if (userKnown && api.user?.id !== userId) {
    return Promise.reject(new Error("Home Assistant user changed"));
  }
  const gen = generation;
  return enqueue(key, async () => {
    if (gen !== generation) throw new Error("Home Assistant user changed");
    await api.callWS!({ type: "frontend/set_user_data", key, value });
    if (gen !== generation) throw new Error("Home Assistant user changed");
    commitSent(key, value);
  });
}

export function ensureUserData(hass: ClassifierHass): Promise<void> {
  const api = hassApi(hass);
  const nextUser = api.user?.id;
  if (userKnown && nextUser !== userId) {
    userId = nextUser;
    dropCacheAndSubscription();
  }
  userId = nextUser;
  userKnown = true;
  if (loadPromise) return loadPromise;
  const subscribed = typeof api.connection?.subscribeMessage === "function";
  if (!subscribed && typeof api.callWS !== "function") return Promise.resolve();
  const gen = generation;
  const pending = (subscribed ? subscribeAndWait(api, gen) : fetchOnce(api, gen)).then(
    () => undefined,
    (error: unknown) => {
      if (generation === gen && loadPromise === pending) loadPromise = undefined;
      throw error;
    },
  );
  loadPromise = pending;
  return pending;
}

function recordInstanceMigration(api: FrontendHass, claimKey: string, instanceId: string): Promise<void> {
  if (typeof api.callWS !== "function") {
    return Promise.reject(new Error("Home Assistant user data is unavailable"));
  }
  if (userKnown && api.user?.id !== userId) {
    return Promise.reject(new Error("Home Assistant user changed"));
  }
  const gen = generation;
  return enqueue(INSTANCE_MIGRATIONS_KEY, async () => {
    if (gen !== generation) throw new Error("Home Assistant user changed");
    if (migrationsCache[claimKey]) return;
    const next = { ...migrationsCache, [claimKey]: instanceId };
    await api.callWS!({ type: "frontend/set_user_data", key: INSTANCE_MIGRATIONS_KEY, value: next });
    if (gen !== generation) throw new Error("Home Assistant user changed");
    migrationsCache = next;
  });
}

function claimLegacyKeys(
  hass: ClassifierHass,
  claimKey: string,
  instanceId: string,
  keyPairs: readonly { legacyKey: string; scopedKey: string }[],
): Promise<boolean> {
  const scope = instanceId.trim();
  if (!scope) return Promise.resolve(false);
  if (migrationsCache[claimKey]) return Promise.resolve(false);
  const existing = claimingPromises.get(claimKey);
  if (existing) return existing;

  const api = hassApi(hass);
  if (typeof api.callWS !== "function") return Promise.resolve(false);
  if (userKnown && api.user?.id !== userId) return Promise.resolve(false);

  const copies: Array<{ targetKey: string; value: unknown }> = [];
  let hasLegacy = false;
  for (const { legacyKey, scopedKey } of keyPairs) {
    if (legacyKey === scopedKey) continue;
    const legacyEntry = cache.get(legacyKey);
    if (!legacyEntry || !departsFromDefault(legacyEntry)) continue;
    hasLegacy = true;
    if (cache.has(scopedKey) || isWriting(scopedKey)) continue;
    copies.push({ targetKey: scopedKey, value: serializeCacheEntry(legacyEntry) });
  }
  if (!hasLegacy) return Promise.resolve(false);

  const gen = generation;
  const run = (async (): Promise<boolean> => {
    try {
      for (const item of copies) {
        if (gen !== generation) return false;
        await setValue(api, item.targetKey, item.value);
      }
      if (gen !== generation) return false;
      await recordInstanceMigration(api, claimKey, scope);
      return true;
    } catch {
      return false;
    }
  })();

  claimingPromises.set(claimKey, run);
  void run.finally(() => {
    if (gen === generation && claimingPromises.get(claimKey) === run) {
      claimingPromises.delete(claimKey);
    }
  });
  return run;
}

export function cachedInstanceMigrations(): Record<string, string> {
  return { ...migrationsCache };
}

/**
 * One-time copy of legacy unscoped area keys (`area-card-*:<areaId>`) into this
 * card instance's scoped keys (`area-card-*:<areaId>@<instanceId>`). Once
 * claimed in `area-card-instance-migrations`, subsequent instances start clean.
 */
export function claimLegacyAreaState(
  hass: ClassifierHass,
  areaId: string,
  instanceId: string,
): Promise<boolean> {
  if (!areaId) return Promise.resolve(false);
  return claimLegacyKeys(hass, `area:${areaId}`, instanceId, [
    { legacyKey: pinnedKey(areaId), scopedKey: pinnedKey(areaId, instanceId) },
    { legacyKey: backgroundModeKey(areaId), scopedKey: backgroundModeKey(areaId, instanceId) },
    { legacyKey: batteryModeKey(areaId), scopedKey: batteryModeKey(areaId, instanceId) },
    { legacyKey: entityOrderKey(areaId), scopedKey: entityOrderKey(areaId, instanceId) },
    { legacyKey: groupIgnoreKey(areaId), scopedKey: groupIgnoreKey(areaId, instanceId) },
    { legacyKey: thermostatCardKey(areaId), scopedKey: thermostatCardKey(areaId, instanceId) },
  ]);
}

/**
 * One-time copy of legacy unscoped floor keys (`area-card-floor-*:<floorId>`)
 * into this floor card instance's scoped keys.
 */
export function claimLegacyFloorState(
  hass: ClassifierHass,
  floorId: string,
  instanceId: string,
): Promise<boolean> {
  if (!floorId) return Promise.resolve(false);
  return claimLegacyKeys(hass, `floor:${floorId}`, instanceId, [
    { legacyKey: floorExpandedKey(floorId), scopedKey: floorExpandedKey(floorId, instanceId) },
    { legacyKey: floorCollapsedAreasKey(floorId), scopedKey: floorCollapsedAreasKey(floorId, instanceId) },
    { legacyKey: floorSortByPresenceKey(floorId), scopedKey: floorSortByPresenceKey(floorId, instanceId) },
    { legacyKey: floorContentKey(floorId), scopedKey: floorContentKey(floorId, instanceId) },
  ]);
}

export function cachedPins(areaId: string, instanceId?: string): AreaPins {
  const entry = cache.get(pinnedKey(areaId, instanceId));
  if (!entry || entry.kind !== "pins") return emptyObservablePins();
  return clonePins(entry.pins);
}

export function cachedFloorExpanded(floorId: string, instanceId?: string): boolean {
  const entry = cache.get(floorExpandedKey(floorId, instanceId));
  if (!entry || entry.kind !== "floor") return true;
  return entry.expanded;
}

export function saveAreaPins(
  hass: ClassifierHass,
  areaId: string,
  pins: AreaPins,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), pinnedKey(areaId, instanceId), serializeAreaPins(pins));
}

export function saveFloorExpanded(
  hass: ClassifierHass,
  floorId: string,
  expanded: boolean,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), floorExpandedKey(floorId, instanceId), expanded);
}

export function cachedFloorCollapsedAreas(floorId: string, instanceId?: string): number | undefined {
  const entry = cache.get(floorCollapsedAreasKey(floorId, instanceId));
  if (!entry || entry.kind !== "floorCollapsedAreas") return undefined;
  return entry.count;
}

export function saveFloorCollapsedAreas(
  hass: ClassifierHass,
  floorId: string,
  count: number,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), floorCollapsedAreasKey(floorId, instanceId), parseFloorCollapsedAreas(count));
}

export function cachedFloorSortByPresence(floorId: string, instanceId?: string): boolean | undefined {
  const entry = cache.get(floorSortByPresenceKey(floorId, instanceId));
  if (!entry || entry.kind !== "floorSortByPresence") return undefined;
  return entry.enabled;
}

export function saveFloorSortByPresence(
  hass: ClassifierHass,
  floorId: string,
  enabled: boolean,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), floorSortByPresenceKey(floorId, instanceId), enabled);
}

export function cachedFloorContent(floorId: string, instanceId?: string): FloorContent {
  const entry = cache.get(floorContentKey(floorId, instanceId));
  if (!entry || entry.kind !== "floorContent") return "pinned";
  return entry.content;
}

export function saveFloorContent(
  hass: ClassifierHass,
  floorId: string,
  content: FloorContent,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), floorContentKey(floorId, instanceId), parseFloorContent(content));
}

export function cachedBatteryMode(areaId: string, instanceId?: string): BatteryMode {
  const entry = cache.get(batteryModeKey(areaId, instanceId));
  if (!entry || entry.kind !== "battery") return "off";
  return entry.mode;
}

export function saveBatteryMode(
  hass: ClassifierHass,
  areaId: string,
  mode: BatteryMode,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), batteryModeKey(areaId, instanceId), mode);
}

export function cachedEntityOrder(areaId: string, instanceId?: string): AreaEntityOrder {
  const entry = cache.get(entityOrderKey(areaId, instanceId));
  if (!entry || entry.kind !== "order") return {};
  return cloneEntityOrder(entry.order);
}

export function saveAreaEntityOrder(
  hass: ClassifierHass,
  areaId: string,
  order: AreaEntityOrder,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), entityOrderKey(areaId, instanceId), serializeEntityOrder(order));
}

export function cachedAreaBackground(areaId: string, instanceId?: string): AreaBackgroundMode {
  const entry = cache.get(backgroundModeKey(areaId, instanceId));
  if (!entry || entry.kind !== "background") return { mode: "light-tint" };
  return { ...entry.bg };
}

export function saveAreaBackground(
  hass: ClassifierHass,
  areaId: string,
  bg: AreaBackgroundMode,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), backgroundModeKey(areaId, instanceId), serializeAreaBackground(bg));
}

export function cachedGroupIgnores(areaId: string, instanceId?: string): AreaGroupIgnores {
  const entry = cache.get(groupIgnoreKey(areaId, instanceId));
  if (!entry || entry.kind !== "groupIgnore") return {};
  return cloneGroupIgnores(entry.ignores);
}

export function saveAreaGroupIgnores(
  hass: ClassifierHass,
  areaId: string,
  ignores: AreaGroupIgnores,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), groupIgnoreKey(areaId, instanceId), serializeGroupIgnores(ignores));
}

export function cachedThermostatCard(areaId: string, instanceId?: string): ThermostatCardChoice {
  const entry = cache.get(thermostatCardKey(areaId, instanceId));
  if (!entry || entry.kind !== "thermostatCard") return { mode: "default" };
  return { ...entry.choice };
}

export function saveThermostatCard(
  hass: ClassifierHass,
  areaId: string,
  choice: ThermostatCardChoice,
  instanceId?: string,
): Promise<void> {
  return setValue(hassApi(hass), thermostatCardKey(areaId, instanceId), serializeThermostatCard(choice));
}

export { backgroundModeKey, entityOrderKey, groupIgnoreKey, thermostatCardKey };

export function subscribeUserData(listener: (key: string) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetUserDataForTests(): void {
  listeners.clear();
  dropCacheAndSubscription();
  userId = undefined;
  userKnown = false;
}
