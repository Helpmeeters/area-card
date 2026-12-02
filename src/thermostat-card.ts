import { scopedStateId } from "./instance-scope";
import type { EntityState } from "./sections";
import { BUBBLE_CARD_TYPE } from "./tags";

export const THERMOSTAT_CARD_KEY_PREFIX = "area-card-thermostat-card:";

export function thermostatCardKey(areaId: string, instanceId?: string): string {
  return `${THERMOSTAT_CARD_KEY_PREFIX}${scopedStateId(areaId, instanceId)}`;
}

/**
 * How a third-party card expects its thermostat entity to be passed in config:
 * - `"entity"`: `{ type, entity: "climate.foo" }`
 * - `"entities-object"`: `{ type, entities: [{ entity: "climate.foo", name? }] }` (e.g. Temperate)
 * - `"entities-string"`: `{ type, entities: ["climate.foo"] }`
 */
export type ThermostatEntityShape = "entity" | "entities-object" | "entities-string";

export type ThermostatCardChoice =
  | { mode: "default" }
  | { mode: "bubble-climate" }
  | { mode: "card"; type: string; entityShape?: ThermostatEntityShape; label?: string };

const DEFAULT_CHOICE: ThermostatCardChoice = { mode: "default" };

const VALID_SHAPES = new Set<ThermostatEntityShape>(["entity", "entities-object", "entities-string"]);

function parseShape(value: unknown): ThermostatEntityShape | undefined {
  return typeof value === "string" && VALID_SHAPES.has(value as ThermostatEntityShape)
    ? (value as ThermostatEntityShape)
    : undefined;
}

function cleanLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseThermostatCard(raw: unknown): ThermostatCardChoice {
  let value: unknown = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed === "default") return { ...DEFAULT_CHOICE };
    if (trimmed === "bubble-climate") return { mode: "bubble-climate" };
    if (trimmed.startsWith("{")) {
      try {
        value = JSON.parse(trimmed);
      } catch {
        return { ...DEFAULT_CHOICE };
      }
    } else {
      return { mode: "card", type: trimmed };
    }
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ...DEFAULT_CHOICE };
  }

  const record = value as {
    mode?: unknown;
    type?: unknown;
    entityShape?: unknown;
    label?: unknown;
  };
  if (record.mode === "default") return { mode: "default" };
  if (record.mode === "bubble-climate") return { mode: "bubble-climate" };
  if (record.mode === "card" && typeof record.type === "string" && record.type.trim().length > 0) {
    const shape = parseShape(record.entityShape);
    const label = cleanLabel(record.label);
    return {
      mode: "card",
      type: record.type.trim(),
      ...(shape && shape !== "entity" ? { entityShape: shape } : {}),
      ...(label ? { label } : {}),
    };
  }

  return { ...DEFAULT_CHOICE };
}

export function serializeThermostatCard(choice: ThermostatCardChoice): unknown {
  if (choice.mode === "bubble-climate") return { mode: "bubble-climate" };
  if (choice.mode === "card" && typeof choice.type === "string" && choice.type.trim().length > 0) {
    const shape = parseShape(choice.entityShape);
    const label = cleanLabel(choice.label);
    return {
      mode: "card",
      type: choice.type.trim(),
      ...(shape && shape !== "entity" ? { entityShape: shape } : {}),
      ...(label ? { label } : {}),
    };
  }
  return { mode: "default" };
}

export function thermostatCardEqual(a: ThermostatCardChoice, b: ThermostatCardChoice): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode === "card" && b.mode === "card") {
    return a.type === b.type && (a.entityShape ?? "entity") === (b.entityShape ?? "entity");
  }
  return true;
}

export function thermostatChoiceKey(choice: ThermostatCardChoice): string {
  if (choice.mode === "card") {
    return `card:${choice.type}`;
  }
  return choice.mode;
}

export function fallbackLabelForChoice(choice: ThermostatCardChoice): string {
  if (choice.mode === "default") return "Mushroom Climate (default)";
  if (choice.mode === "bubble-climate") return "Bubble Climate";
  if (choice.label) return choice.label;
  const stripped = choice.type.startsWith("custom:") ? choice.type.slice("custom:".length) : choice.type;
  return stripped
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Build the Lovelace card config for a `climate.*` entity given the user's
 * chosen thermostat card. Returns `null` for `mode === "default"` so the caller
 * renders the default Mushroom climate card.
 */
export function buildThermostatCardConfig(
  choice: ThermostatCardChoice | undefined,
  entity: string,
  title: string,
  state: EntityState | undefined,
  fullGrid: Record<string, unknown>,
): Record<string, unknown> | null {
  if (!choice || choice.mode === "default") return null;

  const hasLiteralTitle = Boolean(title && !title.startsWith("{{"));

  if (choice.mode === "bubble-climate") {
    const card: Record<string, unknown> = {
      type: BUBBLE_CARD_TYPE,
      card_type: "climate",
      entity,
      grid_options: fullGrid,
    };
    if (hasLiteralTitle) card.name = title;
    if (Array.isArray(state?.attributes?.hvac_modes) && state.attributes.hvac_modes.length > 0) {
      card.sub_button = {
        main: [
          {
            name: "HVAC modes",
            select_attribute: "hvac_modes",
            state_background: false,
            show_arrow: false,
          },
        ],
      };
    }
    return card;
  }

  const shape = choice.entityShape ?? "entity";
  if (shape === "entities-object") {
    const entry: Record<string, unknown> = { entity };
    if (hasLiteralTitle) entry.name = title;
    return {
      type: choice.type,
      entities: [entry],
      grid_options: fullGrid,
    };
  }

  if (shape === "entities-string") {
    return {
      type: choice.type,
      entities: [entity],
      grid_options: fullGrid,
    };
  }

  const card: Record<string, unknown> = {
    type: choice.type,
    entity,
    grid_options: fullGrid,
  };
  if (hasLiteralTitle) card.name = title;
  return card;
}

export interface CustomCardRegistration {
  type?: unknown;
  name?: unknown;
  description?: unknown;
  preview?: unknown;
  documentationURL?: unknown;
}

export interface CustomCardConstructor {
  getConfigForm?: () => unknown;
  getStubConfig?: (hass: unknown, entities?: string[], entitiesFallback?: string[]) => unknown;
}

export type ThermostatMatchKind =
  | "default"
  | "custom-climate-schema"
  | "custom-climate-stub"
  | "custom-climate-metadata"
  | "builtin-climate"
  | "bundled-climate"
  | "builtin-generic"
  | "custom-generic-schema"
  | "custom-generic-stub";

export interface ThermostatCardOption {
  label: string;
  description?: string;
  choice: ThermostatCardChoice;
  tier: "recommended" | "compatible";
  matchKind: ThermostatMatchKind;
}

export interface ThermostatDiscoveryEnv {
  customCards?: readonly CustomCardRegistration[];
  getCustomElement?: (tag: string) => CustomCardConstructor | undefined;
  probeTimeoutMs?: number;
}

const PROBE_CLIMATE_ID = "climate.__area_card_probe_thermostat__";
const PROBE_OTHER_ENTITIES: ReadonlyArray<readonly [string, EntityState]> = [
  [
    "light.__area_card_probe_light__",
    {
      entity_id: "light.__area_card_probe_light__",
      state: "on",
      attributes: { friendly_name: "Light", supported_color_modes: ["brightness"], brightness: 200 },
    },
  ],
  [
    "switch.__area_card_probe_switch__",
    {
      entity_id: "switch.__area_card_probe_switch__",
      state: "off",
      attributes: { friendly_name: "Switch" },
    },
  ],
  [
    "sensor.__area_card_probe_sensor__",
    {
      entity_id: "sensor.__area_card_probe_sensor__",
      state: "70",
      attributes: { friendly_name: "Temperature", device_class: "temperature", unit_of_measurement: "°F" },
    },
  ],
  [
    "binary_sensor.__area_card_probe_binary__",
    {
      entity_id: "binary_sensor.__area_card_probe_binary__",
      state: "off",
      attributes: { friendly_name: "Motion", device_class: "motion" },
    },
  ],
  [
    "media_player.__area_card_probe_media__",
    {
      entity_id: "media_player.__area_card_probe_media__",
      state: "idle",
      attributes: { friendly_name: "Speaker" },
    },
  ],
  [
    "cover.__area_card_probe_cover__",
    {
      entity_id: "cover.__area_card_probe_cover__",
      state: "open",
      attributes: { friendly_name: "Blind" },
    },
  ],
  [
    "lock.__area_card_probe_lock__",
    {
      entity_id: "lock.__area_card_probe_lock__",
      state: "locked",
      attributes: { friendly_name: "Lock" },
    },
  ],
  [
    "weather.__area_card_probe_weather__",
    {
      entity_id: "weather.__area_card_probe_weather__",
      state: "sunny",
      attributes: { friendly_name: "Weather", temperature: 72 },
    },
  ],
  [
    "fan.__area_card_probe_fan__",
    {
      entity_id: "fan.__area_card_probe_fan__",
      state: "off",
      attributes: { friendly_name: "Fan" },
    },
  ],
  [
    "humidifier.__area_card_probe_humidifier__",
    {
      entity_id: "humidifier.__area_card_probe_humidifier__",
      state: "off",
      attributes: { friendly_name: "Humidifier", humidity: 45 },
    },
  ],
  [
    "alarm_control_panel.__area_card_probe_alarm__",
    {
      entity_id: "alarm_control_panel.__area_card_probe_alarm__",
      state: "disarmed",
      attributes: { friendly_name: "Alarm" },
    },
  ],
  [
    "vacuum.__area_card_probe_vacuum__",
    {
      entity_id: "vacuum.__area_card_probe_vacuum__",
      state: "docked",
      attributes: { friendly_name: "Vacuum" },
    },
  ],
  [
    "camera.__area_card_probe_camera__",
    {
      entity_id: "camera.__area_card_probe_camera__",
      state: "idle",
      attributes: { friendly_name: "Camera" },
    },
  ],
];

const PROBE_CLIMATE_STATE: EntityState = {
  entity_id: PROBE_CLIMATE_ID,
  state: "heat",
  attributes: {
    friendly_name: "Thermostat",
    hvac_modes: ["off", "heat", "cool", "heat_cool", "auto"],
    hvac_action: "heating",
    current_temperature: 70,
    temperature: 72,
    target_temp_low: 68,
    target_temp_high: 75,
    min_temp: 45,
    max_temp: 90,
    // TARGET_TEMPERATURE (1) | TARGET_TEMPERATURE_RANGE (2) | TURN_OFF (128) | TURN_ON (256)
    supported_features: 387,
  },
};

function makeProbeHass(states: Record<string, EntityState>): Record<string, unknown> {
  return {
    states,
    entities: {},
    devices: {},
    areas: {},
    floors: {},
    language: "en",
    config: {
      unit_system: {
        temperature: "°F",
      },
    },
    localize: (key: string) => key,
    formatEntityState: (stateObj: EntityState) => stateObj?.state ?? "",
  };
}

function buildProbeSet(): {
  mixed: { hass: Record<string, unknown>; ids: string[] };
  noClimate: { hass: Record<string, unknown>; ids: string[] };
  climateOnly: { hass: Record<string, unknown>; ids: string[] };
} {
  // Non-climate entities come BEFORE climate so generic cards that blindly pick
  // Object.keys(hass.states)[0] pick light.* instead of climate.*.
  const noClimateStates: Record<string, EntityState> = {};
  for (const [id, state] of PROBE_OTHER_ENTITIES) {
    noClimateStates[id] = { ...state, attributes: { ...state.attributes } };
  }
  const mixedStates: Record<string, EntityState> = {
    ...noClimateStates,
    [PROBE_CLIMATE_ID]: { ...PROBE_CLIMATE_STATE, attributes: { ...PROBE_CLIMATE_STATE.attributes } },
  };
  const climateOnlyStates: Record<string, EntityState> = {
    [PROBE_CLIMATE_ID]: { ...PROBE_CLIMATE_STATE, attributes: { ...PROBE_CLIMATE_STATE.attributes } },
  };
  return {
    mixed: { hass: makeProbeHass(mixedStates), ids: Object.keys(mixedStates) },
    noClimate: { hass: makeProbeHass(noClimateStates), ids: Object.keys(noClimateStates) },
    climateOnly: { hass: makeProbeHass(climateOnlyStates), ids: Object.keys(climateOnlyStates) },
  };
}

function isEntityId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9_]+\.[a-z0-9_]+$/i.test(value.trim());
}

function entityDomain(entityId: string): string {
  const dot = entityId.indexOf(".");
  return dot > 0 ? entityId.slice(0, dot).toLowerCase() : "";
}

interface StubAnalysis {
  primaryIds: string[];
  hasClimate: boolean;
  hasOtherDomain: boolean;
  shape: ThermostatEntityShape | undefined;
}

/**
 * Extract primary entity references and config shape from a card's stub config.
 * Focuses on `entity` and `entities` so companion fields like `temperature_sensor`
 * do not make a thermostat card look like a sensor card.
 */
function analyzeStub(stub: unknown): StubAnalysis {
  if (!stub || typeof stub !== "object" || Array.isArray(stub)) {
    return { primaryIds: [], hasClimate: false, hasOtherDomain: false, shape: undefined };
  }
  const record = stub as Record<string, unknown>;
  const primaryIds: string[] = [];
  let shape: ThermostatEntityShape | undefined;

  if (isEntityId(record.entity)) {
    primaryIds.push(record.entity.trim());
    shape = "entity";
  } else if (Array.isArray(record.entities)) {
    for (const item of record.entities) {
      if (isEntityId(item)) {
        primaryIds.push(item.trim());
        shape ??= "entities-string";
      } else if (item && typeof item === "object" && !Array.isArray(item)) {
        const inner = (item as { entity?: unknown }).entity;
        if (isEntityId(inner)) {
          primaryIds.push(inner.trim());
          shape ??= "entities-object";
        }
      }
    }
  } else if (Array.isArray(record.entity)) {
    for (const item of record.entity) {
      if (isEntityId(item)) {
        primaryIds.push(item.trim());
      }
    }
  }

  let hasClimate = false;
  let hasOtherDomain = false;
  for (const id of primaryIds) {
    if (entityDomain(id) === "climate") hasClimate = true;
    else hasOtherDomain = true;
  }

  return { primaryIds, hasClimate, hasOtherDomain, shape };
}

function extractDomainsFromFilter(filter: unknown): "any" | Set<string> {
  if (!filter) return "any";
  const entries = Array.isArray(filter) ? filter : [filter];
  if (entries.length === 0) return "any";
  const domains = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const domain = (entry as { domain?: unknown }).domain;
    if (domain === undefined || domain === null) return "any";
    if (typeof domain === "string" && domain.trim()) {
      domains.add(domain.trim().toLowerCase());
    } else if (Array.isArray(domain)) {
      if (domain.length === 0) return "any";
      for (const item of domain) {
        if (typeof item === "string" && item.trim()) domains.add(item.trim().toLowerCase());
      }
    }
  }
  return domains.size > 0 ? domains : "any";
}

function extractSelectorDomains(entitySelector: unknown): "any" | Set<string> {
  if (!entitySelector || typeof entitySelector !== "object" || Array.isArray(entitySelector)) return "any";
  const sel = entitySelector as { domain?: unknown; filter?: unknown };
  if (sel.filter !== undefined) return extractDomainsFromFilter(sel.filter);
  if (sel.domain === undefined || sel.domain === null) return "any";
  if (typeof sel.domain === "string") {
    const trimmed = sel.domain.trim().toLowerCase();
    return trimmed ? new Set([trimmed]) : "any";
  }
  if (Array.isArray(sel.domain)) {
    const domains = new Set(
      sel.domain
        .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
        .map((d) => d.trim().toLowerCase()),
    );
    return domains.size > 0 ? domains : "any";
  }
  return "any";
}

interface SchemaInspection {
  hasSchema: boolean;
  climateSpecific: boolean;
  genericEntity: boolean;
  shapeHint?: ThermostatEntityShape;
}

const CLIMATE_FAMILY_DOMAINS = new Set(["climate", "water_heater", "humidifier"]);

function inspectConfigFormSchema(form: unknown): SchemaInspection {
  if (!form || typeof form !== "object" || Array.isArray(form)) {
    return { hasSchema: false, climateSpecific: false, genericEntity: false };
  }
  const schema = (form as { schema?: unknown }).schema;
  if (!Array.isArray(schema) || schema.length === 0) {
    return { hasSchema: false, climateSpecific: false, genericEntity: false };
  }

  let climateSpecific = false;
  let genericEntity = false;
  let shapeHint: ThermostatEntityShape | undefined;

  const walk = (nodes: unknown[]): void => {
    for (const node of nodes) {
      if (!node || typeof node !== "object" || Array.isArray(node)) continue;
      const item = node as {
        name?: unknown;
        type?: unknown;
        selector?: unknown;
        schema?: unknown;
      };
      if (Array.isArray(item.schema)) {
        walk(item.schema);
      }
      const selector = item.selector;
      if (!selector || typeof selector !== "object" || Array.isArray(selector)) continue;
      const entitySel = (selector as { entity?: unknown }).entity;
      if (entitySel === undefined) continue;

      const fieldName = typeof item.name === "string" ? item.name : "";
      const isPrimaryField = fieldName === "" || fieldName === "entity" || fieldName === "entities";
      if (!isPrimaryField) continue;

      const multiple =
        typeof entitySel === "object" &&
        entitySel !== null &&
        !Array.isArray(entitySel) &&
        (entitySel as { multiple?: unknown }).multiple === true;
      if (fieldName === "entities" || multiple) {
        shapeHint ??= "entities-string";
      } else {
        shapeHint ??= "entity";
      }

      const domains = extractSelectorDomains(entitySel);
      if (domains === "any") {
        genericEntity = true;
      } else if (domains.has("climate")) {
        const onlyClimateFamily = [...domains].every((d) => CLIMATE_FAMILY_DOMAINS.has(d));
        if (onlyClimateFamily) climateSpecific = true;
        else genericEntity = true;
      }
    }
  };

  walk(schema);
  return { hasSchema: true, climateSpecific, genericEntity, shapeHint };
}

function withTimeout<T>(work: () => T | Promise<T>, timeoutMs: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    let done = false;
    const timer =
      typeof setTimeout === "function"
        ? setTimeout(() => {
            if (!done) {
              done = true;
              resolve(undefined);
            }
          }, timeoutMs)
        : undefined;
    const finish = (value: T | undefined) => {
      if (done) return;
      done = true;
      if (timer !== undefined && typeof clearTimeout === "function") clearTimeout(timer);
      resolve(value);
    };
    try {
      const result = work();
      if (result && typeof (result as PromiseLike<T>).then === "function") {
        Promise.resolve(result).then(
          (value) => finish(value),
          () => finish(undefined),
        );
      } else {
        finish(result as T);
      }
    } catch {
      finish(undefined);
    }
  });
}

const EXCLUDED_SELF_TAGS = new Set([
  "area-card",
  "area-card-local",
  "floor-card",
  "floor-card-local",
  "floors-card",
  "floors-card-local",
]);

function isExcludedOwnTag(tag: string): boolean {
  const lower = tag.toLowerCase();
  if (EXCLUDED_SELF_TAGS.has(lower)) return true;
  if (lower.startsWith("area-card-")) return true;
  return false;
}

const METADATA_CLIMATE_RE = /\b(thermostat|climate|hvac)\b/i;

function matchesClimateMetadata(tag: string, name: string, description: string): boolean {
  const normalizedTag = tag.replace(/[-_]+/g, " ");
  return METADATA_CLIMATE_RE.test(normalizedTag) || METADATA_CLIMATE_RE.test(name) || METADATA_CLIMATE_RE.test(description);
}

export interface ProbeCardResult {
  tier: "recommended" | "compatible";
  matchKind: Exclude<ThermostatMatchKind, "default" | "builtin-climate" | "bundled-climate" | "builtin-generic">;
  entityShape: ThermostatEntityShape;
}

/**
 * Inspect a single custom card constructor + registration metadata to determine
 * whether it accepts a thermostat (`climate.*`) entity, how strongly it matches,
 * and what config shape (`entity` vs `entities: [{ entity }]` vs `entities: [id]`)
 * it expects.
 */
export async function probeCardForThermostat(
  tag: string,
  ctor: CustomCardConstructor | undefined,
  meta: { name: string; description: string },
  timeoutMs = 400,
): Promise<ProbeCardResult | null> {
  const probes = buildProbeSet();

  let formResult: SchemaInspection = { hasSchema: false, climateSpecific: false, genericEntity: false };
  if (typeof ctor?.getConfigForm === "function") {
    const form = await withTimeout(() => ctor.getConfigForm!(), timeoutMs);
    formResult = inspectConfigFormSchema(form);
  }

  let stubShape: ThermostatEntityShape | undefined;
  let mixedAnalysis: StubAnalysis | undefined;
  let noClimateAnalysis: StubAnalysis | undefined;
  let climateOnlyAnalysis: StubAnalysis | undefined;
  let stubWorked = false;

  if (typeof ctor?.getStubConfig === "function") {
    const mixedStub = await withTimeout(
      () => ctor.getStubConfig!(probes.mixed.hass, probes.mixed.ids, probes.mixed.ids),
      timeoutMs,
    );
    if (mixedStub !== undefined) {
      stubWorked = true;
      mixedAnalysis = analyzeStub(mixedStub);
      stubShape = mixedAnalysis.shape;
    }

    if (mixedAnalysis?.hasClimate && !mixedAnalysis.hasOtherDomain) {
      const noClimateStub = await withTimeout(
        () => ctor.getStubConfig!(probes.noClimate.hass, probes.noClimate.ids, probes.noClimate.ids),
        timeoutMs,
      );
      noClimateAnalysis = analyzeStub(noClimateStub);
    } else if (!formResult.hasSchema) {
      const climateOnlyStub = await withTimeout(
        () => ctor.getStubConfig!(probes.climateOnly.hass, probes.climateOnly.ids, probes.climateOnly.ids),
        timeoutMs,
      );
      if (climateOnlyStub !== undefined) {
        stubWorked = true;
        climateOnlyAnalysis = analyzeStub(climateOnlyStub);
        stubShape ??= climateOnlyAnalysis.shape;
      }
    }
  }

  // 1. Declarative schema from getConfigForm() is authoritative when present.
  if (formResult.hasSchema) {
    if (formResult.climateSpecific) {
      return {
        tier: "recommended",
        matchKind: "custom-climate-schema",
        entityShape: stubShape ?? formResult.shapeHint ?? "entity",
      };
    }
    if (formResult.genericEntity) {
      return {
        tier: "compatible",
        matchKind: "custom-generic-schema",
        entityShape: stubShape ?? formResult.shapeHint ?? "entity",
      };
    }
    return null;
  }

  // 2. Behavioral probing via getStubConfig().
  if (mixedAnalysis?.hasClimate && !mixedAnalysis.hasOtherDomain && !noClimateAnalysis?.hasOtherDomain) {
    return {
      tier: "recommended",
      matchKind: "custom-climate-stub",
      entityShape: stubShape ?? "entity",
    };
  }

  if (climateOnlyAnalysis?.hasClimate) {
    return {
      tier: "compatible",
      matchKind: "custom-generic-stub",
      entityShape: climateOnlyAnalysis.shape ?? stubShape ?? "entity",
    };
  }

  // If getStubConfig explicitly picked a non-climate entity in the mixed probe
  // and rejected climate-only, it belongs to another domain (e.g. light/cover/lock).
  if (stubWorked && mixedAnalysis?.hasOtherDomain) {
    return null;
  }

  // 3. Loose metadata fallback for legacy thermostat cards lacking getConfigForm / getStubConfig.
  if (matchesClimateMetadata(tag, meta.name, meta.description)) {
    return {
      tier: "recommended",
      matchKind: "custom-climate-metadata",
      entityShape: "entity",
    };
  }

  return null;
}

export function builtinThermostatCardOptions(): ThermostatCardOption[] {
  return [
    {
      label: "Mushroom Climate (default)",
      description: "Bundled compact climate card",
      choice: { mode: "default" },
      tier: "recommended",
      matchKind: "default",
    },
    {
      label: "Thermostat",
      description: "Built-in Home Assistant thermostat dial card",
      choice: { mode: "card", type: "thermostat", label: "Thermostat" },
      tier: "recommended",
      matchKind: "builtin-climate",
    },
    {
      label: "Bubble Climate",
      description: "Bundled Bubble climate card",
      choice: { mode: "bubble-climate" },
      tier: "recommended",
      matchKind: "bundled-climate",
    },
    {
      label: "Tile",
      description: "Built-in Home Assistant tile card",
      choice: { mode: "card", type: "tile", label: "Tile" },
      tier: "compatible",
      matchKind: "builtin-generic",
    },
    {
      label: "Entity",
      description: "Built-in Home Assistant entity card",
      choice: { mode: "card", type: "entity", label: "Entity" },
      tier: "compatible",
      matchKind: "builtin-generic",
    },
  ];
}

const RECOMMENDED_RANK: Record<ThermostatMatchKind, number> = {
  default: 0,
  "custom-climate-schema": 1,
  "custom-climate-stub": 1,
  "custom-climate-metadata": 2,
  "builtin-climate": 3,
  "bundled-climate": 4,
  "builtin-generic": 5,
  "custom-generic-schema": 6,
  "custom-generic-stub": 6,
};

function defaultCustomCards(): readonly CustomCardRegistration[] {
  if (typeof window === "undefined") return [];
  const raw = (window as Window & { customCards?: unknown }).customCards;
  return Array.isArray(raw) ? (raw as CustomCardRegistration[]) : [];
}

function defaultGetCustomElement(tag: string): CustomCardConstructor | undefined {
  if (typeof customElements === "undefined" || typeof customElements.get !== "function") return undefined;
  return customElements.get(tag) as CustomCardConstructor | undefined;
}

function normalizeTag(rawType: unknown): string | null {
  if (typeof rawType !== "string") return null;
  const trimmed = rawType.trim();
  if (!trimmed) return null;
  const tag = trimmed.startsWith("custom:") ? trimmed.slice("custom:".length).trim() : trimmed;
  if (!tag || !tag.includes("-")) return null;
  return tag;
}

function discoverySignature(
  cards: readonly CustomCardRegistration[],
  getEl: (tag: string) => CustomCardConstructor | undefined,
): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const entry of cards) {
    const tag = normalizeTag(entry?.type);
    if (!tag || seen.has(tag) || isExcludedOwnTag(tag)) continue;
    seen.add(tag);
    parts.push(`${tag}:${getEl(tag) ? "1" : "0"}`);
  }
  return parts.sort().join("|");
}

/**
 * Discover available thermostat cards (bundled, built-in, and installed custom cards),
 * sorted with strongest thermostat hits first and looser generic cards in the
 * `"compatible"` tier.
 */
export async function discoverThermostatCardOptions(
  env?: ThermostatDiscoveryEnv,
): Promise<ThermostatCardOption[]> {
  const customCards = env?.customCards ?? defaultCustomCards();
  const getEl = env?.getCustomElement ?? defaultGetCustomElement;
  const timeoutMs = env?.probeTimeoutMs ?? 400;

  const deduped = new Map<string, { tag: string; name: string; description: string }>();
  for (const entry of customCards) {
    if (!entry || typeof entry !== "object") continue;
    const tag = normalizeTag(entry.type);
    if (!tag || isExcludedOwnTag(tag)) continue;
    const name = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : "";
    const description =
      typeof entry.description === "string" && entry.description.trim() ? entry.description.trim() : "";
    const existing = deduped.get(tag);
    if (!existing) {
      deduped.set(tag, { tag, name, description });
    } else if (!existing.name && name) {
      deduped.set(tag, { tag, name, description: existing.description || description });
    }
  }

  const customResults = await Promise.all(
    [...deduped.values()].map(async (item): Promise<ThermostatCardOption | null> => {
      const ctor = getEl(item.tag);
      const probed = await probeCardForThermostat(
        item.tag,
        ctor,
        { name: item.name, description: item.description },
        timeoutMs,
      );
      if (!probed) return null;
      const cardType = `custom:${item.tag}`;
      const label = item.name || fallbackLabelForChoice({ mode: "card", type: cardType });
      return {
        label,
        ...(item.description ? { description: item.description } : {}),
        choice: {
          mode: "card",
          type: cardType,
          ...(probed.entityShape !== "entity" ? { entityShape: probed.entityShape } : {}),
          label,
        },
        tier: probed.tier,
        matchKind: probed.matchKind,
      };
    }),
  );

  const options: ThermostatCardOption[] = [
    ...builtinThermostatCardOptions(),
    ...customResults.filter((item): item is ThermostatCardOption => item !== null),
  ];

  options.sort((a, b) => {
    const rankDiff = RECOMMENDED_RANK[a.matchKind] - RECOMMENDED_RANK[b.matchKind];
    if (rankDiff !== 0) return rankDiff;
    return a.label.localeCompare(b.label);
  });

  return options;
}

let cachedSignature: string | undefined;
let cachedOptions: ThermostatCardOption[] = builtinThermostatCardOptions();
let inflightSignature: string | undefined;
let inflightPromise: Promise<ThermostatCardOption[]> | undefined;

export function cachedThermostatCardOptions(): ThermostatCardOption[] {
  return cachedOptions;
}

/**
 * Refresh the browser-wide thermostat card discovery cache if `window.customCards`
 * or `customElements` definitions have changed since the last probe.
 */
export function ensureThermostatCardOptions(
  env?: ThermostatDiscoveryEnv,
): Promise<ThermostatCardOption[]> {
  const customCards = env?.customCards ?? defaultCustomCards();
  const getEl = env?.getCustomElement ?? defaultGetCustomElement;
  const sig = discoverySignature(customCards, getEl);
  if (cachedSignature === sig) return Promise.resolve(cachedOptions);
  if (inflightPromise && inflightSignature === sig) return inflightPromise;

  inflightSignature = sig;
  const run = discoverThermostatCardOptions(env).then((options) => {
    if (inflightSignature === sig) {
      cachedSignature = sig;
      cachedOptions = options;
      inflightPromise = undefined;
    }
    return options;
  });
  inflightPromise = run;
  return run;
}

export function resetThermostatCardDiscoveryForTests(): void {
  cachedSignature = undefined;
  cachedOptions = builtinThermostatCardOptions();
  inflightSignature = undefined;
  inflightPromise = undefined;
}
