import type { AreaSections, EntityState } from "./sections";

export const ROLLUP_ORDER = [
  "climate",
  "lights",
  "media",
  "security",
  "switches",
  "occupancy",
  "openings",
  "helpers",
  "automations",
  "sensors",
  "locks",
  "vacuums",
  "buttons",
  "scenes",
  "scripts",
] as const;

export type RollupId = (typeof ROLLUP_ORDER)[number];

/**
 * `hide_sections` ids. `cameras` and `alarms` still hide only that part of
 * Security. `satellites` still hides only satellites inside Media.
 * `security` hides cameras and alarms together. `media` hides players and satellites.
 */
export const HIDE_SECTION_IDS = [...ROLLUP_ORDER, "cameras", "alarms", "satellites"] as const;

export type HideSectionId = (typeof HIDE_SECTION_IDS)[number];

export function emptyRollupDotClass(id: RollupId): string {
  return `area-dot-${id}-empty`;
}

/** Collapsed button and floor-header dots. These sections stay in the popup and off the dot row. */
const NO_DOT = new Set<RollupId>(["climate", "occupancy", "helpers", "automations", "buttons", "scenes", "scripts"]);

export function collapsedDotSlots(hide: readonly HideSectionId[]): RollupId[] {
  return ROLLUP_ORDER.filter((id) => !NO_DOT.has(id) && !hide.includes(id));
}

export interface SectionRollup {
  id: RollupId;
  title: string;
  icon: string;
  iconColor: string;
  color: string;
  active: number;
  total: number;
  /** Automations that are off and can still trigger. */
  off?: number;
  /** Automations that will never trigger because their devices are unavailable. */
  disabled?: number;
  /** Present on the dot row even when there are no on/off entities for a status chip. */
  dotOnly?: boolean;
  /** Armed alarm panels inside Security, kept separate from camera activity. */
  alarmActive?: number;
  alarmTotal?: number;
  /** Recording or streaming cameras inside Security. */
  cameraActive?: number;
  cameraTotal?: number;
  word: "On" | "Open" | "Unlocked" | "Armed" | "Cleaning";
}

const MEDIA_ACTIVE = new Set(["on", "playing", "paused", "buffering"]);
const CAMERA_ACTIVE = new Set(["recording", "streaming"]);
const VACUUM_ACTIVE = new Set(["cleaning", "returning", "on"]);
const LOCK_IDLE = new Set(["locked", "unavailable", "unknown", ""]);
const ALARM_IDLE = new Set(["disarmed", "unavailable", "unknown", ""]);
const BINARY_DOMAINS = new Set(["input_boolean", "switch", "binary_sensor"]);

const META: Record<RollupId, Omit<SectionRollup, "id" | "active" | "total">> = {
  climate: {
    title: "Climate",
    icon: "mdi:thermometer",
    iconColor: "light-blue",
    color: "rgb(3, 169, 244)",
    word: "On",
  },
  lights: {
    title: "Lights",
    icon: "mdi:lightbulb",
    iconColor: "amber",
    color: "rgb(255, 193, 7)",
    word: "On",
  },
  media: {
    title: "Media",
    icon: "mdi:play-circle",
    iconColor: "purple",
    color: "rgb(146, 107, 199)",
    word: "On",
  },
  security: {
    title: "Security",
    icon: "mdi:shield-home",
    iconColor: "red",
    color: "rgb(229, 57, 53)",
    word: "On",
  },
  switches: {
    title: "Switches",
    icon: "mdi:toggle-switch",
    iconColor: "teal",
    color: "rgb(0, 150, 136)",
    word: "On",
  },
  occupancy: {
    title: "Occupancy",
    icon: "mdi:account",
    iconColor: "green",
    color: "rgb(76, 175, 80)",
    word: "On",
  },
  openings: {
    title: "Entries",
    icon: "mdi:door",
    iconColor: "blue",
    color: "rgb(33, 150, 243)",
    word: "Open",
  },
  helpers: {
    title: "Helpers",
    icon: "mdi:cog",
    iconColor: "grey",
    color: "rgb(158, 158, 158)",
    word: "On",
  },
  automations: {
    title: "Automations",
    icon: "mdi:flash",
    iconColor: "yellow",
    color: "rgb(255, 235, 59)",
    word: "On",
  },
  sensors: {
    title: "Other Sensors",
    icon: "mdi:eye",
    iconColor: "cyan",
    color: "rgb(0, 188, 212)",
    word: "On",
  },
  locks: {
    title: "Locks",
    icon: "mdi:lock",
    iconColor: "deep-orange",
    color: "rgb(255, 87, 34)",
    word: "Unlocked",
  },
  vacuums: {
    title: "Vacuums",
    icon: "mdi:robot-vacuum",
    iconColor: "light-green",
    color: "rgb(139, 195, 74)",
    word: "Cleaning",
  },
  buttons: {
    title: "Buttons",
    icon: "mdi:gesture-tap-button",
    iconColor: "pink",
    color: "rgb(233, 30, 99)",
    word: "On",
  },
  scenes: {
    title: "Scenes",
    icon: "mdi:palette",
    iconColor: "deep-purple",
    color: "rgb(103, 58, 183)",
    word: "On",
  },
  scripts: {
    title: "Scripts",
    icon: "mdi:script-text",
    iconColor: "brown",
    color: "rgb(121, 85, 72)",
    word: "On",
  },
};

export function sectionRollups(
  sections: AreaSections,
  states: Record<string, EntityState | undefined>,
  disabledAutomations: ReadonlySet<string> = new Set(),
): SectionRollup[] {
  const rollups: SectionRollup[] = [];
  const add = (id: RollupId, active: number, total: number, extra?: Pick<SectionRollup, "off" | "disabled">) => {
    if (total <= 0) return;
    rollups.push({ id, ...META[id], active, total, ...extra });
  };

  const climate = sections.climate.filter(isOnOffEntity);
  add("climate", countActive(climate, states, isOn), climate.length);
  add("lights", countActive(sections.lights, states, isOn), sections.lights.length);
  let satellitesOn = 0;
  for (const item of sections.satellites) {
    const alarm = item.alarmEntityId ? states[item.alarmEntityId]?.state : undefined;
    const led = item.ledEntityId ? states[item.ledEntityId]?.state : undefined;
    if (alarm === "on" || (alarm !== "on" && led === "on")) satellitesOn += 1;
  }
  add(
    "media",
    countActive(sections.mediaPlayers, states, isMediaOn) + satellitesOn,
    sections.mediaPlayers.length + sections.satellites.length,
  );
  const alarmTotal = sections.alarms.length;
  const alarmActive = alarmTotal > 0 ? countActive(sections.alarms, states, isAlarmActive) : 0;
  const cameraTotal = sections.cameras.length;
  const cameraActive = countActive(sections.cameras, states, isCameraActive);
  const securityTotal = alarmTotal + cameraTotal;
  if (securityTotal > 0) {
    rollups.push({
      id: "security",
      ...META.security,
      active: alarmActive + cameraActive,
      total: securityTotal,
      alarmActive,
      alarmTotal,
      cameraActive,
      cameraTotal,
    });
  } else if ((sections.alarmSystems?.length ?? 0) > 0 || (sections.alarmKeypads?.length ?? 0) > 0) {
    rollups.push({ id: "security", ...META.security, active: 0, total: 0, dotOnly: true });
  }
  add("switches", countActive(sections.switches, states, isOn), sections.switches.length);
  add(
    "occupancy",
    countActive(
      sections.occupancy.map((item) => item.entityId),
      states,
      isOn,
    ),
    sections.occupancy.length,
  );
  add("openings", countActive(sections.openings, states, isOpeningActive), sections.openings.length);

  const helpers = sections.helpers.filter(isOnOffEntity);
  add("helpers", countActive(helpers, states, isOn), helpers.length);
  const automations = countAutomations(sections.automations, states, disabledAutomations);
  add("automations", automations.on, sections.automations.length, {
    off: automations.off,
    disabled: automations.disabled,
  });
  const sensors = sections.sensors.filter(isOnOffEntity);
  if (sensors.length > 0) {
    add("sensors", countActive(sensors, states, isOn), sensors.length);
  } else if (sections.sensors.length > 0) {
    rollups.push({ id: "sensors", ...META.sensors, active: 0, total: 0, dotOnly: true });
  }
  add("locks", countActive(sections.locks, states, isLockActive), sections.locks.length);
  add("vacuums", countActive(sections.vacuums, states, isVacuumActive), sections.vacuums.length);
  add("buttons", countActive(sections.buttons, states, isOn), sections.buttons.length);
  add("scenes", countActive(sections.scenes, states, isOn), sections.scenes.length);
  add("scripts", countActive(sections.scripts, states, isOn), sections.scripts.length);
  return rollups;
}

export function sectionTitle(id: RollupId): string {
  return META[id].title;
}

export function sectionIcon(id: RollupId): string {
  return META[id].icon;
}

export function sectionColor(id: RollupId): string {
  return META[id].color;
}

/** Icon ink on a filled dot. Light fills need dark ink so the glyph stays readable. */
export function iconInk(color: string): string {
  const match = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(color);
  if (!match) return "#fff";
  const red = Number(match[1]);
  const green = Number(match[2]);
  const blue = Number(match[3]);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.6 ? "#1a1a1a" : "#fff";
}

export function rollupLabel(rollup: SectionRollup): string {
  if (rollup.dotOnly) return rollup.title;
  if (rollup.id === "security") {
    const parts: string[] = [];
    if ((rollup.alarmTotal ?? 0) > 0) parts.push(`${rollup.alarmActive ?? 0}/${rollup.alarmTotal} Armed`);
    if ((rollup.cameraTotal ?? 0) > 0) parts.push(`${rollup.cameraActive ?? 0}/${rollup.cameraTotal} On`);
    if (parts.length > 0) return `${rollup.title} ${parts.join(", ")}`;
  }
  if (rollup.id === "automations") {
    const disabled = rollup.disabled ?? 0;
    const off = rollup.off ?? Math.max(0, rollup.total - rollup.active - disabled);
    const ready = rollup.active + off;
    // Disabled automations stay out of the fraction. With none on or off, skip 0/0.
    if (ready === 0) return `${rollup.title} ${disabled} disabled`;
    return `${rollup.title} ${rollup.active}/${ready} on, ${disabled} disabled`;
  }
  return `${rollup.title} ${rollup.active}/${rollup.total} ${rollup.word}`;
}

const DOT_CLASS = /(?:^|\s)area-dot-([a-z]+)-(on|off|empty)(?:\s|$)/;

/** Rollup id for a visible dot. Empty slots have no tooltip. */
export function visibleDotRollupId(className: string): RollupId | null {
  const match = DOT_CLASS.exec(className);
  if (!match || match[2] === "empty") return null;
  return isRollupId(match[1]) ? match[1] : null;
}

/** Status-chip text for a visible dot. Empty slots have no tooltip. */
export function dotTooltipLabel(className: string, rollups: readonly SectionRollup[]): string | null {
  const id = visibleDotRollupId(className);
  if (!id) return null;
  const rollup = rollups.find((item) => item.id === id);
  return rollup ? rollupLabel(rollup) : null;
}

function isRollupId(value: string): value is RollupId {
  return (ROLLUP_ORDER as readonly string[]).includes(value);
}

function isHideSectionId(value: string): value is HideSectionId {
  return (HIDE_SECTION_IDS as readonly string[]).includes(value);
}

export function parseHideSections(value: unknown): HideSectionId[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error("hide_sections must be a list");
  const result: HideSectionId[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !isHideSectionId(item)) {
      throw new Error(`Unknown section: ${String(item)}`);
    }
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

export function sectionHasEntities(id: RollupId, sections: AreaSections): boolean {
  switch (id) {
    case "climate": return sections.climate.length > 0;
    case "lights":
      return sections.lights.length > 0 || (sections.adaptiveLighting?.length ?? 0) > 0;
    case "media":
      return sections.mediaPlayers.length > 0 || sections.satellites.length > 0;
    case "security":
      return (
        sections.cameras.length > 0 ||
        sections.alarms.length > 0 ||
        (sections.alarmSystems?.length ?? 0) > 0 ||
        (sections.alarmKeypads?.length ?? 0) > 0
      );
    case "switches": return sections.switches.length > 0;
    case "occupancy":
      return sections.occupancy.length > 0 || (sections.bermuda?.length ?? 0) > 0;
    case "openings": return sections.openings.length > 0;
    case "helpers": return sections.helpers.length > 0 || sections.selects.length > 0;
    case "automations": return sections.automations.length > 0;
    case "sensors": return sections.sensors.length > 0;
    case "locks": return sections.locks.length > 0;
    case "vacuums": return sections.vacuums.length > 0;
    case "buttons": return sections.buttons.length > 0;
    case "scenes": return sections.scenes.length > 0;
    case "scripts": return sections.scripts.length > 0;
  }
}

export function withoutSections(sections: AreaSections, hide: readonly HideSectionId[]): AreaSections {
  if (hide.length === 0) return sections;
  const result: AreaSections = { ...sections };
  const dropDeviceSensors = (ids: readonly string[]) => {
    if (ids.length === 0) return;
    const dropSet = new Set(ids);
    if (result.deviceSensors) {
      const next = { ...result.deviceSensors };
      let changed = false;
      for (const id of ids) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      if (changed) result.deviceSensors = Object.keys(next).length > 0 ? next : undefined;
    }
    if (result.sensorChipTargets) {
      const nextTargets: Record<string, string> = {};
      let changed = false;
      for (const [sensorId, targetId] of Object.entries(result.sensorChipTargets)) {
        if (dropSet.has(targetId)) changed = true;
        else nextTargets[sensorId] = targetId;
      }
      if (changed) result.sensorChipTargets = Object.keys(nextTargets).length > 0 ? nextTargets : undefined;
    }
  };
  for (const id of hide) {
    switch (id) {
      case "climate":
        dropDeviceSensors(result.climate);
        result.climate = [];
        result.thermostatTemperatures = undefined;
        break;
      case "lights":
        dropDeviceSensors(result.lights);
        result.lights = [];
        result.lightLeds = {};
        result.adaptiveLighting = undefined;
        break;
      case "media":
        dropDeviceSensors(result.mediaPlayers);
        result.mediaPlayers = [];
        result.bermudaMusicPlayers = undefined;
        result.satellites = [];
        result.satelliteMediaPlayers = undefined;
        break;
      case "security":
        dropDeviceSensors(result.cameras);
        dropDeviceSensors(result.alarms);
        result.cameras = [];
        result.cameraDetections = undefined;
        result.alarms = [];
        result.alarmoPanels = undefined;
        result.alarmPanelTroubles = undefined;
        result.alarmSystems = undefined;
        result.alarmKeypads = undefined;
        break;
      case "cameras": dropDeviceSensors(result.cameras); result.cameras = []; result.cameraDetections = undefined; break;
      case "switches": dropDeviceSensors(result.switches); result.switches = []; break;
      case "occupancy":
        dropDeviceSensors(result.occupancy.map((o) => o.entityId));
        result.occupancy = [];
        result.bermuda = undefined;
        break;
      case "openings": dropDeviceSensors(result.openings); result.openings = []; break;
      case "satellites": result.satellites = []; result.satelliteMediaPlayers = undefined; break;
      case "helpers": result.helpers = []; result.selects = []; break;
      case "automations": result.automations = []; break;
      case "sensors":
        result.sensors = [];
        result.sensorDevices = undefined;
        result.sensorChipTargets = undefined;
        break;
      case "locks": dropDeviceSensors(result.locks); result.locks = []; break;
      case "alarms":
        dropDeviceSensors(result.alarms);
        result.alarms = [];
        result.alarmoPanels = undefined;
        result.alarmPanelTroubles = undefined;
        result.alarmSystems = undefined;
        result.alarmKeypads = undefined;
        break;
      case "vacuums": dropDeviceSensors(result.vacuums); result.vacuums = []; break;
      case "buttons": result.buttons = []; break;
      case "scenes": result.scenes = []; break;
      case "scripts": result.scripts = []; break;
      default: {
        const exhaustive: never = id;
        throw new Error(`Unknown section: ${String(exhaustive)}`);
      }
    }
  }
  return result;
}

export function rollupDotClass(rollup: SectionRollup): string {
  return `area-dot-${rollup.id}-${rollup.active > 0 ? "on" : "off"}`;
}

export interface FloorDot {
  id: RollupId;
  state: "on" | "off" | "empty";
  icon: string;
  label: string | null;
  background: string;
  color: string;
  ring: string | null;
}

/**
 * One dot per slot. A slot is filled when any area has it active, hollow when
 * the section is present but idle, and empty when no area draws that dot.
 * Counts add across the areas that have the section.
 */
export function floorDotRow(
  slots: readonly RollupId[],
  groups: readonly (readonly SectionRollup[])[],
): FloorDot[] {
  const merged = new Map<RollupId, SectionRollup>();
  for (const group of groups) {
    for (const rollup of group) {
      const prev = merged.get(rollup.id);
      if (!prev) {
        merged.set(rollup.id, { ...rollup });
        continue;
      }
      prev.active += rollup.active;
      prev.total += rollup.total;
      if (!rollup.dotOnly) prev.dotOnly = false;
      if (rollup.off != null || prev.off != null) prev.off = (prev.off ?? 0) + (rollup.off ?? 0);
      if (rollup.disabled != null || prev.disabled != null) {
        prev.disabled = (prev.disabled ?? 0) + (rollup.disabled ?? 0);
      }
      if (rollup.alarmTotal != null || prev.alarmTotal != null) {
        prev.alarmActive = (prev.alarmActive ?? 0) + (rollup.alarmActive ?? 0);
        prev.alarmTotal = (prev.alarmTotal ?? 0) + (rollup.alarmTotal ?? 0);
      }
      if (rollup.cameraTotal != null || prev.cameraTotal != null) {
        prev.cameraActive = (prev.cameraActive ?? 0) + (rollup.cameraActive ?? 0);
        prev.cameraTotal = (prev.cameraTotal ?? 0) + (rollup.cameraTotal ?? 0);
      }
    }
  }

  return slots.map((id) => {
    const rollup = merged.get(id);
    if (!rollup) {
      return {
        id,
        state: "empty",
        icon: sectionIcon(id),
        label: null,
        background: "transparent",
        color: "transparent",
        ring: sectionColor(id),
      };
    }
    const on = rollup.active > 0;
    return {
      id,
      state: on ? "on" : "off",
      icon: sectionIcon(id),
      label: rollupLabel(rollup),
      background: on ? rollup.color : "transparent",
      color: on ? iconInk(rollup.color) : rollup.color,
      ring: on ? null : rollup.color,
    };
  });
}

/**
 * Collapsed button chrome. Bubble clears ha-card's shadow inline and paints
 * the pill from these variables. An unset --ha-card-border-radius leaves
 * --bubble-border-radius invalid, so Bubble keeps its own pill radius.
 * The icon variable stays at 50% so the room glyph does not follow that radius.
 */
const COLLAPSED_BUTTON_THEME_STYLES = [
  ":host {",
  "  --bubble-box-shadow: var(--ha-card-box-shadow);",
  "  --bubble-main-background-color: var(--ha-card-background, var(--card-background-color));",
  "  --bubble-border-radius: var(--ha-card-border-radius);",
  "  --bubble-icon-border-radius: 50%;",
  "}",
].join("\n");

export const DOT_PX = 15;
export const DOT_ICON_PX = 10;
export const DOT_GAP_PX = 6;
/** Floor header collapse control. Area dots inside a floor shift left by this width. */
export const FLOOR_CHEVRON_PX = 36;

export function rollupDotStyles(
  rollups: SectionRollup[],
  slots: readonly RollupId[] = ROLLUP_ORDER,
): string {
  const shape = [
    ".bubble-sub-button-container {",
    `  gap: ${DOT_GAP_PX}px !important;`,
    "}",
    '.bubble-sub-button[class*="area-dot-"].hidden,',
    '.bubble-sub-button[class*="area-dot-"] {',
    "  display: flex !important;",
    "  align-items: center !important;",
    "  justify-content: center !important;",
    `  width: ${DOT_PX}px !important;`,
    `  min-width: ${DOT_PX}px !important;`,
    `  max-width: ${DOT_PX}px !important;`,
    `  height: ${DOT_PX}px !important;`,
    `  min-height: ${DOT_PX}px !important;`,
    "  padding: 0 !important;",
    "  margin: 0 !important;",
    "  border: none !important;",
    "  border-radius: 50% !important;",
    `  flex: 0 0 ${DOT_PX}px !important;`,
    "  overflow: hidden !important;",
    `  --bubble-sub-button-height: ${DOT_PX}px;`,
    "}",
    '.bubble-sub-button[class*="area-dot-"] .bubble-sub-button-name-container {',
    "  display: none !important;",
    "}",
    '.bubble-sub-button[class*="area-dot-"] .bubble-sub-button-icon,',
    '.bubble-sub-button[class*="area-dot-"] ha-icon {',
    "  display: flex !important;",
    `  --mdc-icon-size: ${DOT_ICON_PX}px;`,
    "  color: inherit !important;",
    "}",
  ];
  const empty = [
    '.bubble-sub-button[class*="area-dot-"][class*="-empty"] {',
    "  pointer-events: none !important;",
    "  background: transparent !important;",
    "}",
    '.bubble-sub-button[class*="area-dot-"][class*="-empty"] .bubble-sub-button-icon,',
    '.bubble-sub-button[class*="area-dot-"][class*="-empty"] ha-icon {',
    "  display: none !important;",
    "}",
  ];
  const presentIds = new Set(rollups.map((rollup) => rollup.id));
  const emptyColors = slots
    .filter((id) => !presentIds.has(id))
    .map((id) => {
      const cls = `.bubble-sub-button.${emptyRollupDotClass(id)}`;
      return `${cls} { background: transparent !important; box-shadow: inset 0 0 0 1.5px ${META[id].color} !important; }`;
    });
  const colors = rollups.map((rollup) => {
    const cls = `.bubble-sub-button.${rollupDotClass(rollup)}`;
    if (rollup.active > 0) {
      return `${cls} { background: ${rollup.color} !important; box-shadow: none !important; color: ${iconInk(rollup.color)} !important; }`;
    }
    return `${cls} { background: transparent !important; box-shadow: inset 0 0 0 1.5px ${rollup.color} !important; color: ${rollup.color} !important; }`;
  });
  return [COLLAPSED_BUTTON_THEME_STYLES, ...shape, ...empty, ...emptyColors, ...colors].join("\n");
}

function isOnOffEntity(entityId: string): boolean {
  return BINARY_DOMAINS.has(entityId.split(".")[0] ?? "");
}

function isOn(_entityId: string, value: string): boolean {
  return value === "on";
}

function isMediaOn(_entityId: string, value: string): boolean {
  return MEDIA_ACTIVE.has(value);
}

function isCameraActive(_entityId: string, value: string): boolean {
  return CAMERA_ACTIVE.has(value);
}

function isOpeningActive(entityId: string, value: string): boolean {
  if (entityId.startsWith("cover.")) return value === "open" || value === "opening";
  return value === "on";
}

function isLockActive(_entityId: string, value: string): boolean {
  return !LOCK_IDLE.has(value);
}

function isAlarmActive(_entityId: string, value: string): boolean {
  return !ALARM_IDLE.has(value);
}

function isVacuumActive(_entityId: string, value: string): boolean {
  return VACUUM_ACTIVE.has(value);
}

function countAutomations(
  ids: string[],
  states: Record<string, EntityState | undefined>,
  disabledAutomations: ReadonlySet<string>,
): { on: number; off: number; disabled: number } {
  let on = 0;
  let off = 0;
  let disabled = 0;
  for (const id of ids) {
    if (disabledAutomations.has(id)) {
      disabled += 1;
      continue;
    }
    if ((states[id]?.state ?? "") === "on") on += 1;
    else off += 1;
  }
  return { on, off, disabled };
}

function countActive(
  ids: string[],
  states: Record<string, EntityState | undefined>,
  active: (entityId: string, value: string) => boolean,
): number {
  let count = 0;
  for (const id of ids) {
    if (active(id, states[id]?.state ?? "")) count += 1;
  }
  return count;
}
