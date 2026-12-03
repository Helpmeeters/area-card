import { dismissAreaDotTooltip, hideAreaDotTooltip, showAreaDotTooltip } from "./dot-tooltip";
import { stripRoomName } from "./names";
import type { AlarmSystemItem, ClassifierHass, EntityState } from "./sections";

export const ALARM_PANEL_CARD = "custom:area-card-alarm-panel";
export const ALARM_PANEL_ELEMENT = "area-card-alarm-panel";

export type AlarmModeId =
  | "disarmed"
  | "armed_home"
  | "armed_away"
  | "armed_night"
  | "armed_vacation"
  | "armed_custom_bypass";

export interface AlarmModeSpec {
  mode: AlarmModeId;
  label: string;
  actionLabel: string;
  service: string;
  icon: string;
  color: string;
}

export interface AlarmPanelStateVisual {
  icon: string;
  color: string;
  label: string;
  transient: boolean;
}

export interface AlarmPanelSubtitle {
  text: string;
  entityId: string;
  isRecentActivity: boolean;
  tooltip: string;
}

export interface AlarmPanelAlert {
  entityId: string;
  pairedEntityId?: string;
  title: string;
  badge: string;
  icon: string;
  severity: "red" | "amber";
  tooltip: string;
}

export interface AlarmPanelAction {
  entityId: string;
  title: string;
  icon: string;
  serviceDomain: "button" | "input_button";
  color: "red" | "amber";
  tooltip: string;
}

export interface AlarmPanelEntityLink {
  entityId: string;
  title: string;
  secondary: string;
  icon: string;
  color?: "red" | "amber" | "green" | "blue";
}

export interface AlarmPanelCardConfig {
  type?: string;
  entity: string;
  name?: string;
  room_name?: string;
  states?: string[];
  panel_troubles?: string[];
  systems?: AlarmSystemItem[];
  grid_options?: Record<string, unknown>;
}

const ALARM_FEATURE_MODES: ReadonlyArray<readonly [number, AlarmModeId]> = [
  [1, "armed_home"],
  [2, "armed_away"],
  [4, "armed_night"],
  [32, "armed_vacation"],
  [16, "armed_custom_bypass"],
];

const MODE_SPECS: Record<AlarmModeId, AlarmModeSpec> = {
  disarmed: {
    mode: "disarmed",
    label: "Disarmed",
    actionLabel: "Disarm",
    service: "alarm_disarm",
    icon: "mdi:shield-off",
    color: "var(--state-alarm_control_panel-disarmed-color, var(--success-color, #4caf50))",
  },
  armed_home: {
    mode: "armed_home",
    label: "Home",
    actionLabel: "Arm Home",
    service: "alarm_arm_home",
    icon: "mdi:shield-home",
    color: "var(--state-alarm_control_panel-armed_home-color, var(--warning-color, #ff9800))",
  },
  armed_away: {
    mode: "armed_away",
    label: "Away",
    actionLabel: "Arm Away",
    service: "alarm_arm_away",
    icon: "mdi:shield-lock",
    color: "var(--state-alarm_control_panel-armed_away-color, var(--error-color, #f44336))",
  },
  armed_night: {
    mode: "armed_night",
    label: "Night",
    actionLabel: "Arm Night",
    service: "alarm_arm_night",
    icon: "mdi:shield-moon",
    color: "var(--state-alarm_control_panel-armed_night-color, #7c4dff)",
  },
  armed_vacation: {
    mode: "armed_vacation",
    label: "Vacation",
    actionLabel: "Arm Vacation",
    service: "alarm_arm_vacation",
    icon: "mdi:shield-airplane",
    color: "var(--state-alarm_control_panel-armed_vacation-color, #2196f3)",
  },
  armed_custom_bypass: {
    mode: "armed_custom_bypass",
    label: "Bypass",
    actionLabel: "Arm Custom Bypass",
    service: "alarm_arm_custom_bypass",
    icon: "mdi:shield-key",
    color: "var(--state-alarm_control_panel-armed_custom_bypass-color, #00bcd4)",
  },
};

function isValidMode(value: string): value is AlarmModeId {
  return value in MODE_SPECS;
}

/**
 * Supported alarm modes for the segmented toggle: always starts with `disarmed`,
 * followed by the panel's supported armed modes (defaulting to Home + Away).
 */
export function alarmPanelModes(
  state: EntityState | undefined,
  configuredStates?: readonly string[],
): AlarmModeSpec[] {
  let armModes: AlarmModeId[] = [];
  if (configuredStates && configuredStates.length > 0) {
    armModes = configuredStates.filter((m): m is AlarmModeId => isValidMode(m) && m !== "disarmed");
  }
  if (armModes.length === 0) {
    const features = state?.attributes?.supported_features;
    if (typeof features === "number" && Number.isFinite(features) && features > 0) {
      armModes = ALARM_FEATURE_MODES
        .filter(([mask]) => (features & mask) !== 0)
        .map(([, mode]) => mode);
    }
  }
  if (armModes.length === 0) {
    armModes = ["armed_home", "armed_away"];
  }
  const seen = new Set<AlarmModeId>(["disarmed"]);
  const ordered: AlarmModeSpec[] = [MODE_SPECS.disarmed];
  for (const mode of armModes) {
    if (seen.has(mode)) continue;
    seen.add(mode);
    ordered.push(MODE_SPECS[mode]);
  }
  return ordered;
}

/** Whether switching to `targetMode` requires entering a PIN code in HA's more-info dialog. */
export function alarmPanelRequiresCode(
  state: EntityState | undefined,
  targetMode: AlarmModeId,
): boolean {
  const codeFormat = state?.attributes?.code_format;
  if (!codeFormat || codeFormat === "none") return false;
  if (targetMode === "disarmed") return true;
  return state?.attributes?.code_arm_required !== false;
}

export function alarmPanelStateVisual(state: EntityState | undefined): AlarmPanelStateVisual {
  const raw = state?.state;
  switch (raw) {
    case "disarmed":
      return { icon: "mdi:shield-off", color: MODE_SPECS.disarmed.color, label: "Disarmed", transient: false };
    case "armed_home":
      return { icon: "mdi:shield-home", color: MODE_SPECS.armed_home.color, label: "Armed home", transient: false };
    case "armed_away":
      return { icon: "mdi:shield-lock", color: MODE_SPECS.armed_away.color, label: "Armed away", transient: false };
    case "armed_night":
      return { icon: "mdi:shield-moon", color: MODE_SPECS.armed_night.color, label: "Armed night", transient: false };
    case "armed_vacation":
      return {
        icon: "mdi:shield-airplane",
        color: MODE_SPECS.armed_vacation.color,
        label: "Armed vacation",
        transient: false,
      };
    case "armed_custom_bypass":
      return {
        icon: "mdi:shield-key",
        color: MODE_SPECS.armed_custom_bypass.color,
        label: "Armed bypass",
        transient: false,
      };
    case "arming":
      return {
        icon: "mdi:shield-sync",
        color: "var(--warning-color, #ff9800)",
        label: "Arming",
        transient: true,
      };
    case "pending":
      return {
        icon: "mdi:shield-alert-outline",
        color: "var(--warning-color, #ff9800)",
        label: "Pending",
        transient: true,
      };
    case "triggered":
      return {
        icon: "mdi:shield-alert",
        color: "var(--error-color, #f44336)",
        label: "Triggered",
        transient: true,
      };
    default:
      return {
        icon: "mdi:shield-off-outline",
        color: "var(--disabled-text-color, #9e9e9e)",
        label: raw === "unknown" || !raw ? "Unavailable" : raw.replace(/_/g, " "),
        transient: raw === "unavailable",
      };
  }
}

function positiveCount(state: EntityState | undefined): number {
  const n = Number(state?.state);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function stripSystemPrefix(title: string, systemName: string): string {
  const trimmed = systemName.trim();
  if (!trimmed) return title;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = title.replace(new RegExp(`^${escaped}[\\s:–—-]+`, "i"), "").trim();
  return stripped || title;
}

function cleanEntityTitle(
  entityId: string,
  states: Record<string, EntityState | undefined>,
  roomName: string,
  systemName = "",
): string {
  const fn = states[entityId]?.attributes?.friendly_name;
  const raw = typeof fn === "string" && fn.trim() ? fn.trim() : entityId.split(".")[1]?.replace(/_/g, " ") || entityId;
  const withoutRoom = stripRoomName(raw, roomName) || raw;
  return systemName ? stripSystemPrefix(withoutRoom, systemName) : withoutRoom;
}

function alertMeta(entityId: string): { icon: string; severity: "red" | "amber" } {
  if (entityId.includes("low_battery") || entityId.includes("battery_count")) {
    return { icon: "mdi:battery-alert", severity: entityId.includes("critical") ? "red" : "amber" };
  }
  if (entityId.includes("battery_charging")) return { icon: "mdi:battery-charging", severity: "amber" };
  if (entityId.includes("camera_not_reachable")) return { icon: "mdi:camera-off", severity: "amber" };
  if (entityId.includes("ac_failure")) return { icon: "mdi:power-plug-off", severity: "red" };
  if (entityId.includes("water_alert")) return { icon: "mdi:water-alert", severity: "red" };
  if (entityId.includes("smoke_sensor")) return { icon: "mdi:smoke-detector-alert", severity: "red" };
  if (entityId.includes("alarm_in_memory")) return { icon: "mdi:alarm-light", severity: "red" };
  if (entityId.includes("not_responding")) return { icon: "mdi:lan-disconnect", severity: "red" };
  if (entityId.includes("auto_off_timers")) return { icon: "mdi:timer-outline", severity: "amber" };
  return { icon: "mdi:alert-circle", severity: "red" };
}

function isUsableState(raw: string | undefined): raw is string {
  return Boolean(
    raw &&
      raw.trim() !== "" &&
      raw !== "unknown" &&
      raw !== "unavailable" &&
      raw !== "none" &&
      raw !== "None",
  );
}

/**
 * Subtitle for the consolidated panel card: uses the system's Recent Activity
 * sensor when available (tapping opens Recent Activity's more-info popup),
 * falling back to the panel's own formatted state.
 */
export function alarmPanelSubtitle(
  panelEntityId: string,
  systems: readonly AlarmSystemItem[],
  states: Record<string, EntityState | undefined>,
): AlarmPanelSubtitle {
  const recentId = systems.find((s) => s.recentActivityEntityId)?.recentActivityEntityId;
  const recentState = recentId ? states[recentId] : undefined;
  const recentText = recentState?.state;
  if (recentId && isUsableState(recentText)) {
    return {
      text: recentText,
      entityId: recentId,
      isRecentActivity: true,
      tooltip: `Recent Activity\n${recentText}\nClick for details`,
    };
  }
  const visual = alarmPanelStateVisual(states[panelEntityId]);
  if (recentId) {
    return {
      text: visual.label,
      entityId: recentId,
      isRecentActivity: true,
      tooltip: "Recent Activity\nUnavailable\nClick for details",
    };
  }
  return {
    text: visual.label,
    entityId: panelEntityId,
    isRecentActivity: false,
    tooltip: `${visual.label}\nClick for panel details`,
  };
}

/** Active warnings, battery alerts, and panel troubles to surface as compact header pills. */
export function alarmPanelAlerts(
  panelTroubles: readonly string[],
  systems: readonly AlarmSystemItem[],
  states: Record<string, EntityState | undefined>,
  roomName: string,
): AlarmPanelAlert[] {
  const alerts: AlarmPanelAlert[] = [];

  for (const troubleId of panelTroubles) {
    if (states[troubleId]?.state !== "on") continue;
    const title = cleanEntityTitle(troubleId, states, roomName);
    const meta = alertMeta(troubleId);
    const activeCount =
      typeof states[troubleId]?.attributes?.active_count === "number"
        ? (states[troubleId]!.attributes!.active_count as number)
        : 0;
    const detail = activeCount > 0 ? `Problem · ${activeCount} active` : "Problem";
    alerts.push({
      entityId: troubleId,
      title,
      badge: activeCount > 0 ? String(activeCount) : "",
      icon: meta.icon,
      severity: meta.severity,
      tooltip: `${title}\n${detail}\nClick for details`,
    });
  }

  for (const system of systems) {
    let sawSensorLowBattery = false;
    for (const id of system.troubleEntityIds) {
      if (states[id]?.state !== "on") continue;
      const isSensorLowBattery = /_sensor_low_battery(?:_\d+)?$/.test(id);
      if (isSensorLowBattery) sawSensorLowBattery = true;
      const title = cleanEntityTitle(id, states, roomName, system.name);
      const meta = alertMeta(id);
      const pairedId = isSensorLowBattery ? system.lowBatteryCountEntityId : undefined;
      const pairedState = pairedId ? states[pairedId] : undefined;

      if (pairedId && pairedState) {
        const count = positiveCount(pairedState);
        const devicesAttr = Array.isArray(pairedState.attributes?.devices)
          ? pairedState.attributes.devices.filter((d): d is string => typeof d === "string" && d.trim() !== "")
          : [];
        const shownCount = count || devicesAttr.length;
        const detail =
          devicesAttr.length > 0
            ? `${shownCount} devices: ${devicesAttr.join(", ")}`
            : shownCount > 0
              ? `${shownCount} devices`
              : "Problem";
        alerts.push({
          entityId: id,
          pairedEntityId: pairedId,
          title,
          badge: shownCount > 0 ? String(shownCount) : "",
          icon: meta.icon,
          severity: meta.severity,
          tooltip: `${title}\n${detail}\nClick for details`,
        });
      } else {
        const activeCount =
          typeof states[id]?.attributes?.active_count === "number"
            ? (states[id]!.attributes!.active_count as number)
            : 0;
        const detail = activeCount > 0 ? `Problem · ${activeCount} active` : "Problem";
        alerts.push({
          entityId: id,
          title,
          badge: activeCount > 0 ? String(activeCount) : "",
          icon: meta.icon,
          severity: meta.severity,
          tooltip: `${title}\n${detail}\nClick for details`,
        });
      }
    }

    if (!sawSensorLowBattery && system.lowBatteryCountEntityId) {
      const countState = states[system.lowBatteryCountEntityId];
      const count = positiveCount(countState);
      if (count > 0) {
        const title = cleanEntityTitle(system.lowBatteryCountEntityId, states, roomName, system.name);
        const devicesAttr = Array.isArray(countState?.attributes?.devices)
          ? countState.attributes.devices.filter((d): d is string => typeof d === "string" && d.trim() !== "")
          : [];
        const detail =
          devicesAttr.length > 0 ? `${count} devices: ${devicesAttr.join(", ")}` : `${count} devices`;
        alerts.push({
          entityId: system.lowBatteryCountEntityId,
          title,
          badge: String(count),
          icon: "mdi:battery-alert",
          severity: "amber",
          tooltip: `${title}\n${detail}\nClick for details`,
        });
      }
    }

    if (system.criticalBatteryCountEntityId) {
      const countState = states[system.criticalBatteryCountEntityId];
      const count = positiveCount(countState);
      if (count > 0) {
        const title = cleanEntityTitle(system.criticalBatteryCountEntityId, states, roomName, system.name);
        const devicesAttr = Array.isArray(countState?.attributes?.devices)
          ? countState.attributes.devices.filter((d): d is string => typeof d === "string" && d.trim() !== "")
          : [];
        const detail =
          devicesAttr.length > 0 ? `${count} devices: ${devicesAttr.join(", ")}` : `${count} devices`;
        alerts.push({
          entityId: system.criticalBatteryCountEntityId,
          title,
          badge: String(count),
          icon: "mdi:battery-alert",
          severity: "red",
          tooltip: `${title}\n${detail}\nClick for details`,
        });
      }
    }

    if (system.autoOffTimersEntityId) {
      const count = positiveCount(states[system.autoOffTimersEntityId]);
      if (count > 0) {
        const title = cleanEntityTitle(system.autoOffTimersEntityId, states, roomName, system.name);
        alerts.push({
          entityId: system.autoOffTimersEntityId,
          title,
          badge: String(count),
          icon: "mdi:timer-outline",
          severity: "amber",
          tooltip: `${title}\n${count} active\nClick for details`,
        });
      }
    }
  }

  return alerts;
}

/** Action buttons (e.g. Stop Alarms, Clear Alarms In Memory) absorbed into the controls row. */
export function alarmPanelActions(
  systems: readonly AlarmSystemItem[],
  states: Record<string, EntityState | undefined>,
  roomName: string,
): AlarmPanelAction[] {
  const actions: AlarmPanelAction[] = [];
  const seen = new Set<string>();
  for (const system of systems) {
    for (const id of system.actionButtonEntityIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const title = cleanEntityTitle(id, states, roomName, system.name);
      const stateIcon = states[id]?.attributes?.icon;
      const fallbackIcon = id.includes("stop_alarms")
        ? "mdi:alarm-off"
        : id.includes("clear_alarms_in_memory")
          ? "mdi:alarm-light-off"
          : "mdi:gesture-tap-button";
      const icon = typeof stateIcon === "string" && stateIcon.trim() ? stateIcon.trim() : fallbackIcon;
      const serviceDomain = id.startsWith("input_button.") ? "input_button" : "button";
      const color = id.includes("clear_alarms_in_memory") ? "amber" : "red";
      actions.push({
        entityId: id,
        title,
        icon,
        serviceDomain,
        color,
        tooltip: `${title}\nClick to press · Hold or right-click for details`,
      });
    }
  }
  return actions;
}

/**
 * Full list of consolidated entities reachable via the card's entity menu,
 * guaranteeing 1-click `more-info` access to every absorbed entity (including
 * action buttons and paired count sensors).
 */
export function alarmPanelAllEntities(
  config: AlarmPanelCardConfig,
  states: Record<string, EntityState | undefined>,
): AlarmPanelEntityLink[] {
  const roomName = config.room_name ?? "";
  const systems = config.systems ?? [];
  const panelTroubles = config.panel_troubles ?? [];
  const links: AlarmPanelEntityLink[] = [];
  const seen = new Set<string>();

  const push = (link: AlarmPanelEntityLink) => {
    if (seen.has(link.entityId)) return;
    seen.add(link.entityId);
    links.push(link);
  };

  // 1. Alarm control panel itself
  const panelVisual = alarmPanelStateVisual(states[config.entity]);
  push({
    entityId: config.entity,
    title: config.name?.trim() || cleanEntityTitle(config.entity, states, roomName),
    secondary: panelVisual.label,
    icon: panelVisual.icon,
    color:
      states[config.entity]?.state === "disarmed"
        ? "green"
        : states[config.entity]?.state === "armed_away" || states[config.entity]?.state === "triggered"
          ? "red"
          : "amber",
  });

  // 2. Recent Activity sensor(s)
  for (const system of systems) {
    if (!system.recentActivityEntityId) continue;
    const id = system.recentActivityEntityId;
    const raw = states[id]?.state;
    const iconAttr = states[id]?.attributes?.icon;
    push({
      entityId: id,
      title: cleanEntityTitle(id, states, roomName, system.name),
      secondary: isUsableState(raw) ? raw : "Unavailable",
      icon: typeof iconAttr === "string" && iconAttr.trim() ? iconAttr.trim() : "mdi:history",
      color: isUsableState(raw) ? "blue" : undefined,
    });
  }

  // 3. Active alerts (and any paired count entity like low_battery_count)
  const alerts = alarmPanelAlerts(panelTroubles, systems, states, roomName);
  for (const alert of alerts) {
    push({
      entityId: alert.entityId,
      title: alert.title,
      secondary: alert.badge ? `${alert.badge} active` : "Problem",
      icon: alert.icon,
      color: alert.severity,
    });
    if (alert.pairedEntityId && states[alert.pairedEntityId]) {
      const system = systems.find((s) => s.lowBatteryCountEntityId === alert.pairedEntityId);
      const count = positiveCount(states[alert.pairedEntityId]);
      const unit = states[alert.pairedEntityId]?.attributes?.unit_of_measurement;
      push({
        entityId: alert.pairedEntityId,
        title: cleanEntityTitle(alert.pairedEntityId, states, roomName, system?.name ?? ""),
        secondary: typeof unit === "string" && unit ? `${count} ${unit}` : String(count),
        icon: "mdi:battery-alert",
        color: alert.severity,
      });
    }
  }

  // 4. Action buttons (Stop Alarms, Clear Alarms In Memory, etc.)
  const actions = alarmPanelActions(systems, states, roomName);
  for (const action of actions) {
    push({
      entityId: action.entityId,
      title: action.title,
      secondary: "Button",
      icon: action.icon,
      color: action.color,
    });
  }

  return links;
}

export function alarmPanelCardConfig(options: {
  entity: string;
  name?: string;
  roomName?: string;
  states?: string[];
  panelTroubles?: string[];
  systems?: AlarmSystemItem[];
}): Record<string, unknown> {
  const config: Record<string, unknown> = {
    type: ALARM_PANEL_CARD,
    entity: options.entity,
    grid_options: { columns: 12 },
  };
  if (options.name) config.name = options.name;
  if (options.roomName) config.room_name = options.roomName;
  if (options.states && options.states.length > 0) config.states = options.states;
  if (options.panelTroubles && options.panelTroubles.length > 0) config.panel_troubles = options.panelTroubles;
  if (options.systems && options.systems.length > 0) config.systems = options.systems;
  return config;
}

interface ServiceHass extends ClassifierHass {
  callService?: (domain: string, service: string, data?: Record<string, unknown>) => Promise<unknown>;
}

function bindTooltip(el: HTMLElement, text: string | null): void {
  if (text) el.dataset.apTip = text;
  else delete el.dataset.apTip;
  if (el.dataset.apTipBound === "1") return;
  el.dataset.apTipBound = "1";
  const show = () => {
    const current = el.dataset.apTip;
    if (current) showAreaDotTooltip(el, current);
  };
  el.addEventListener("pointerenter", show);
  el.addEventListener("focus", show);
  el.addEventListener("pointerleave", dismissAreaDotTooltip);
  el.addEventListener("blur", hideAreaDotTooltip);
  el.addEventListener("pointerdown", hideAreaDotTooltip);
}

const SEVERITY_COLOR: Record<"red" | "amber" | "green" | "blue", string> = {
  red: "var(--error-color, #f44336)",
  amber: "var(--warning-color, #ff9800)",
  green: "var(--success-color, #4caf50)",
  blue: "var(--info-color, #2196f3)",
};

const HOLD_MS = 500;

if (typeof HTMLElement !== "undefined" && typeof customElements !== "undefined") {
  class AreaCardAlarmPanel extends HTMLElement {
    private config?: AlarmPanelCardConfig;
    private _hass?: ServiceHass;
    private root?: HTMLElement;
    private menuOpen = false;
    private menuCloseHandler?: (event: Event) => void;
    private keyCloseHandler?: (event: KeyboardEvent) => void;
    private pressedActionId?: string;
    private pressedTimer?: ReturnType<typeof setTimeout>;

    getCardSize(): number {
      return 2;
    }

    getGridOptions(): { columns: number } {
      return { columns: 12 };
    }

    setConfig(config: AlarmPanelCardConfig): void {
      this.config = config;
      this.render();
    }

    set hass(value: ServiceHass) {
      this._hass = value;
      this.render();
    }

    get hass(): ServiceHass | undefined {
      return this._hass;
    }

    connectedCallback(): void {
      this.style.display = "block";
      this.render();
    }

    disconnectedCallback(): void {
      this.closeMenu();
      hideAreaDotTooltip();
      if (this.pressedTimer !== undefined) {
        clearTimeout(this.pressedTimer);
        this.pressedTimer = undefined;
      }
    }

    private openMoreInfo(entityId: string): void {
      this.closeMenu();
      hideAreaDotTooltip();
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId },
        }),
      );
    }

    private closeMenu(): void {
      if (!this.menuOpen) return;
      this.menuOpen = false;
      if (this.menuCloseHandler) {
        window.removeEventListener("pointerdown", this.menuCloseHandler, true);
        this.menuCloseHandler = undefined;
      }
      if (this.keyCloseHandler) {
        window.removeEventListener("keydown", this.keyCloseHandler, true);
        this.keyCloseHandler = undefined;
      }
      this.render();
    }

    private toggleMenu(): void {
      if (this.menuOpen) {
        this.closeMenu();
        return;
      }
      hideAreaDotTooltip();
      this.menuOpen = true;
      this.menuCloseHandler = (event: Event) => {
        const path = typeof event.composedPath === "function" ? event.composedPath() : [];
        const menuEl = this.root?.querySelector('[data-ap="entity-menu"]');
        const toggleEl = this.root?.querySelector('[data-ap="menu-toggle"]');
        if (
          (menuEl && path.includes(menuEl)) ||
          (toggleEl && path.includes(toggleEl))
        ) {
          return;
        }
        this.closeMenu();
      };
      this.keyCloseHandler = (event: KeyboardEvent) => {
        if (event.key === "Escape") this.closeMenu();
      };
      window.addEventListener("pointerdown", this.menuCloseHandler, true);
      window.addEventListener("keydown", this.keyCloseHandler, true);
      this.render();
    }

    private render(): void {
      const config = this.config;
      if (!config?.entity) return;

      const states = this._hass?.states ?? {};
      const panelId = config.entity;
      const panelState = states[panelId];
      const roomName = config.room_name ?? "";
      const systems = config.systems ?? [];
      const panelTroubles = config.panel_troubles ?? [];

      const visual = alarmPanelStateVisual(panelState);
      const title = config.name?.trim() || cleanEntityTitle(panelId, states, roomName);
      const subtitle = alarmPanelSubtitle(panelId, systems, states);
      const modes = alarmPanelModes(panelState, config.states);
      const alerts = alarmPanelAlerts(panelTroubles, systems, states, roomName);
      const actions = alarmPanelActions(systems, states, roomName);
      const allEntities = alarmPanelAllEntities(config, states);
      const hasAbsorbed = allEntities.length > 1;

      if (!this.root) {
        const shadow = this.shadowRoot ?? this.attachShadow({ mode: "open" });
        this.root = document.createElement("ha-card");
        this.root.className = "area-card-alarm-panel";
        shadow.append(this.root);
      }
      const card = this.root;
      card.style.cssText = [
        "position:relative",
        "padding:12px",
        "box-sizing:border-box",
      ].join(";");

      // ── Row 1: Header (Icon + Title/Subtitle + Warning Pills + Entity Menu) ──
      const header = this.ensureChild(card, "header", "div");
      header.style.cssText = "display:flex;align-items:center;gap:10px;min-width:0";

      const iconBtn = this.ensureChild(header, "icon", "button") as HTMLButtonElement;
      iconBtn.type = "button";
      iconBtn.setAttribute("aria-label", `${title}: ${visual.label}`);
      bindTooltip(iconBtn, `${title}: ${visual.label}\nClick for panel details`);
      iconBtn.style.cssText = [
        "display:inline-flex",
        "align-items:center",
        "justify-content:center",
        "width:38px",
        "height:38px",
        "border:none",
        "border-radius:50%",
        "padding:0",
        "cursor:pointer",
        "flex:0 0 auto",
        `background:color-mix(in srgb, ${visual.color} 20%, transparent)`,
        `color:${visual.color}`,
      ].join(";");
      const iconEl = this.ensureChild(iconBtn, "icon-el", "ha-icon");
      iconEl.setAttribute("icon", visual.icon);
      iconEl.style.setProperty("--mdc-icon-size", "22px");
      iconBtn.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.openMoreInfo(panelId);
      };

      const info = this.ensureChild(header, "info", "div");
      info.style.cssText = "display:flex;flex-direction:column;gap:1px;flex:1 1 auto;min-width:0";

      const titleRow = this.ensureChild(info, "title-row", "div");
      titleRow.style.cssText = "display:flex;align-items:center;gap:6px;min-width:0";

      const titleBtn = this.ensureChild(titleRow, "title", "button") as HTMLButtonElement;
      titleBtn.type = "button";
      titleBtn.textContent = title;
      titleBtn.style.cssText = [
        "flex:0 1 auto",
        "min-width:0",
        "margin:0",
        "padding:0",
        "border:none",
        "background:none",
        "text-align:left",
        "cursor:pointer",
        "font:600 14px/1.3 var(--ha-font-family-body, var(--primary-font-family, system-ui, sans-serif))",
        "color:var(--primary-text-color)",
        "overflow:hidden",
        "text-overflow:ellipsis",
        "white-space:nowrap",
      ].join(";");
      titleBtn.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.openMoreInfo(panelId);
      };

      const statusPill = this.ensureChild(titleRow, "status-pill", "span");
      if (visual.transient) {
        statusPill.textContent = visual.label;
        statusPill.style.cssText = [
          "display:inline-flex",
          "align-items:center",
          "padding:1px 6px",
          "border-radius:999px",
          "font-size:10px",
          "font-weight:700",
          "letter-spacing:0.02em",
          "flex:0 0 auto",
          `color:${visual.color}`,
          `background:color-mix(in srgb, ${visual.color} 16%, transparent)`,
        ].join(";");
      } else {
        statusPill.textContent = "";
        statusPill.style.display = "none";
      }

      const subtitleBtn = this.ensureChild(info, "subtitle", "button") as HTMLButtonElement;
      subtitleBtn.type = "button";
      subtitleBtn.textContent = subtitle.text;
      subtitleBtn.setAttribute("aria-label", subtitle.isRecentActivity ? `Recent Activity: ${subtitle.text}` : subtitle.text);
      bindTooltip(subtitleBtn, subtitle.tooltip);
      subtitleBtn.style.cssText = [
        "display:block",
        "max-width:100%",
        "margin:0",
        "padding:0",
        "border:none",
        "background:none",
        "text-align:left",
        "cursor:pointer",
        "font:400 12px/1.3 var(--ha-font-family-body, var(--primary-font-family, system-ui, sans-serif))",
        "color:var(--secondary-text-color)",
        "overflow:hidden",
        "text-overflow:ellipsis",
        "white-space:nowrap",
      ].join(";");
      subtitleBtn.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.openMoreInfo(subtitle.entityId);
      };

      // Right side of header: active alert pills + entity menu trigger
      const headerRight = this.ensureChild(header, "header-right", "div");
      headerRight.style.cssText = "display:flex;align-items:center;gap:4px;flex:0 0 auto";

      const alertWrap = this.ensureChild(headerRight, "alerts", "div");
      alertWrap.style.cssText = alerts.length > 0 ? "display:flex;align-items:center;gap:4px" : "display:none";
      const wantedAlerts = new Set(alerts.map((a) => a.entityId));
      for (const child of [...alertWrap.children]) {
        if (!(child instanceof HTMLElement) || !wantedAlerts.has(child.dataset.alertEntity ?? "")) {
          child.remove();
        }
      }
      for (const alert of alerts) {
        const existing = alertWrap.querySelector(`[data-alert-entity="${CSS.escape(alert.entityId)}"]`);
        const pill =
          existing instanceof HTMLButtonElement
            ? existing
            : (() => {
                const created = document.createElement("button");
                created.type = "button";
                created.dataset.alertEntity = alert.entityId;
                alertWrap.append(created);
                return created;
              })();
        const color = SEVERITY_COLOR[alert.severity];
        pill.setAttribute("aria-label", alert.title);
        bindTooltip(pill, alert.tooltip);
        pill.style.cssText = [
          "display:inline-flex",
          "align-items:center",
          "justify-content:center",
          "gap:3px",
          "height:26px",
          alert.badge ? "padding:0 7px" : "width:26px;padding:0",
          "border-radius:999px",
          `border:1px solid color-mix(in srgb, ${color} 40%, transparent)`,
          `background:color-mix(in srgb, ${color} 14%, transparent)`,
          `color:${color}`,
          "font:600 11px/1 var(--ha-font-family-body, var(--primary-font-family, system-ui, sans-serif))",
          "font-variant-numeric:tabular-nums",
          "cursor:pointer",
          "box-sizing:border-box",
        ].join(";");
        const pillIcon = this.ensureChild(pill, "icon", "ha-icon");
        pillIcon.setAttribute("icon", alert.icon);
        pillIcon.style.setProperty("--mdc-icon-size", "14px");
        const pillText = this.ensureChild(pill, "badge", "span");
        if (alert.badge) {
          pillText.textContent = alert.badge;
          pillText.style.display = "inline";
        } else {
          pillText.textContent = "";
          pillText.style.display = "none";
        }
        pill.onclick = (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.openMoreInfo(alert.entityId);
        };
      }

      const menuBtn = this.ensureChild(headerRight, "menu-toggle", "button") as HTMLButtonElement;
      if (hasAbsorbed) {
        menuBtn.type = "button";
        menuBtn.setAttribute("aria-label", "Alarm entities");
        menuBtn.setAttribute("aria-expanded", this.menuOpen ? "true" : "false");
        bindTooltip(menuBtn, "View all alarm entities");
        menuBtn.style.cssText = [
          "display:inline-flex",
          "align-items:center",
          "justify-content:center",
          "width:26px",
          "height:26px",
          "padding:0",
          "border:none",
          "border-radius:50%",
          this.menuOpen
            ? "background:var(--secondary-background-color, rgba(127,127,127,0.18));color:var(--primary-text-color)"
            : "background:transparent;color:var(--secondary-text-color)",
          "cursor:pointer",
        ].join(";");
        const dotsIcon = this.ensureChild(menuBtn, "dots", "ha-icon");
        dotsIcon.setAttribute("icon", "mdi:dots-vertical");
        dotsIcon.style.setProperty("--mdc-icon-size", "18px");
        menuBtn.onclick = (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.toggleMenu();
        };
      } else {
        menuBtn.style.display = "none";
      }

      // ── Row 2: Controls (3-way Segmented Toggle + Compact Action Buttons) ──
      const controls = this.ensureChild(card, "controls", "div");
      controls.style.cssText = "display:flex;align-items:center;gap:8px;margin-top:10px;min-width:0";

      const segmented = this.ensureChild(controls, "modes", "div");
      segmented.setAttribute("role", "group");
      segmented.setAttribute("aria-label", "Alarm mode");
      segmented.style.cssText = [
        "display:flex",
        "align-items:center",
        "flex:1 1 auto",
        "min-width:0",
        "height:38px",
        "padding:3px",
        "gap:3px",
        "border-radius:12px",
        "background:var(--secondary-background-color, rgba(127,127,127,0.12))",
        "box-sizing:border-box",
      ].join(";");

      const showLabels = modes.length <= 3;
      const wantedModes = new Set<string>(modes.map((m) => m.mode));
      for (const child of [...segmented.children]) {
        if (!(child instanceof HTMLElement) || !wantedModes.has(child.dataset.mode ?? "")) {
          child.remove();
        }
      }
      for (const spec of modes) {
        const existing = segmented.querySelector(`[data-mode="${CSS.escape(spec.mode)}"]`);
        const btn =
          existing instanceof HTMLButtonElement
            ? existing
            : (() => {
                const created = document.createElement("button");
                created.type = "button";
                created.dataset.mode = spec.mode;
                segmented.append(created);
                return created;
              })();
        const active = panelState?.state === spec.mode;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        btn.setAttribute("aria-label", spec.actionLabel);
        bindTooltip(btn, active ? `${spec.label} (current)` : spec.actionLabel);
        btn.style.cssText = [
          "display:inline-flex",
          "align-items:center",
          "justify-content:center",
          "gap:4px",
          showLabels ? "flex:1 1 auto" : "flex:1 1 0",
          "min-width:0",
          "height:32px",
          "padding:0 8px",
          "border:none",
          "border-radius:9px",
          "font:600 12px/1 var(--ha-font-family-body, var(--primary-font-family, system-ui, sans-serif))",
          "cursor:pointer",
          "box-sizing:border-box",
          "transition:background 150ms ease, color 150ms ease",
          active
            ? `background:${spec.color};color:#fff;box-shadow:0 1px 2px rgba(0,0,0,0.18)`
            : "background:transparent;color:var(--secondary-text-color)",
        ].join(";");
        const mIcon = this.ensureChild(btn, "m-icon", "ha-icon");
        mIcon.setAttribute("icon", spec.icon);
        mIcon.style.setProperty("--mdc-icon-size", "16px");
        mIcon.style.flex = "0 0 auto";
        const mLabel = this.ensureChild(btn, "m-label", "span");
        if (showLabels) {
          mLabel.textContent = spec.label;
          mLabel.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        } else {
          mLabel.textContent = "";
          mLabel.style.display = "none";
        }
        btn.onclick = (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (active) return;
          if (alarmPanelRequiresCode(panelState, spec.mode)) {
            this.openMoreInfo(panelId);
            return;
          }
          if (!this._hass?.callService) return;
          void this._hass.callService("alarm_control_panel", spec.service, { entity_id: panelId });
        };
      }

      // Action buttons (Stop Alarms, Clear Alarms In Memory, etc.)
      const actionWrap = this.ensureChild(controls, "actions", "div");
      actionWrap.style.cssText =
        actions.length > 0 ? "display:flex;align-items:center;gap:6px;flex:0 0 auto" : "display:none";
      const wantedActions = new Set(actions.map((a) => a.entityId));
      for (const child of [...actionWrap.children]) {
        if (!(child instanceof HTMLElement) || !wantedActions.has(child.dataset.actionEntity ?? "")) {
          child.remove();
        }
      }
      for (const action of actions) {
        const existing = actionWrap.querySelector(`[data-action-entity="${CSS.escape(action.entityId)}"]`);
        const btn =
          existing instanceof HTMLButtonElement
            ? existing
            : (() => {
                const created = document.createElement("button");
                created.type = "button";
                created.dataset.actionEntity = action.entityId;
                actionWrap.append(created);
                return created;
              })();
        const color = SEVERITY_COLOR[action.color];
        const justPressed = this.pressedActionId === action.entityId;
        btn.setAttribute("aria-label", action.title);
        bindTooltip(btn, action.tooltip);
        btn.style.cssText = [
          "display:inline-flex",
          "align-items:center",
          "justify-content:center",
          "width:38px",
          "height:38px",
          "padding:0",
          "border-radius:12px",
          `border:1px solid color-mix(in srgb, ${color} ${justPressed ? "60%" : "28%"}, transparent)`,
          `background:color-mix(in srgb, ${color} ${justPressed ? "24%" : "12%"}, transparent)`,
          `color:${color}`,
          "cursor:pointer",
          "box-sizing:border-box",
          "flex:0 0 auto",
        ].join(";");
        const aIcon = this.ensureChild(btn, "a-icon", "ha-icon");
        aIcon.setAttribute("icon", justPressed ? "mdi:check" : action.icon);
        aIcon.style.setProperty("--mdc-icon-size", "18px");

        // Bind click (press) + long-press / right-click (more-info) once per button
        if (btn.dataset.apActionBound !== "1") {
          btn.dataset.apActionBound = "1";
          let holdTimer: ReturnType<typeof setTimeout> | undefined;
          let held = false;

          const clearHold = () => {
            if (holdTimer !== undefined) {
              clearTimeout(holdTimer);
              holdTimer = undefined;
            }
          };

          btn.addEventListener("pointerdown", (event: PointerEvent) => {
            if (event.button !== 0) return;
            held = false;
            clearHold();
            holdTimer = setTimeout(() => {
              held = true;
              const targetId = btn.dataset.actionEntity;
              if (targetId) this.openMoreInfo(targetId);
            }, HOLD_MS);
          });
          btn.addEventListener("pointerup", clearHold);
          btn.addEventListener("pointerleave", clearHold);
          btn.addEventListener("pointercancel", clearHold);

          btn.addEventListener("contextmenu", (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
            clearHold();
            const targetId = btn.dataset.actionEntity;
            if (targetId) this.openMoreInfo(targetId);
          });

          btn.addEventListener("click", (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
            if (held) {
              held = false;
              return;
            }
            const targetId = btn.dataset.actionEntity;
            if (!targetId || !this._hass?.callService) return;
            const domain = targetId.startsWith("input_button.") ? "input_button" : "button";
            void this._hass.callService(domain, "press", { entity_id: targetId });
            this.pressedActionId = targetId;
            if (this.pressedTimer !== undefined) clearTimeout(this.pressedTimer);
            this.render();
            this.pressedTimer = setTimeout(() => {
              this.pressedActionId = undefined;
              this.pressedTimer = undefined;
              this.render();
            }, 900);
          });
        }
      }

      // ── Floating Entity Popover Menu (all consolidated entities -> more-info) ──
      this.renderEntityMenu(card, allEntities);
    }

    private renderEntityMenu(card: HTMLElement, entities: readonly AlarmPanelEntityLink[]): void {
      const menu = this.ensureChild(card, "entity-menu", "div");
      if (!this.menuOpen || entities.length <= 1) {
        menu.style.display = "none";
        return;
      }
      menu.setAttribute("role", "menu");
      menu.style.cssText = [
        "position:absolute",
        "top:44px",
        "right:12px",
        "z-index:20",
        "min-width:220px",
        "max-width:min(320px, calc(100% - 24px))",
        "max-height:280px",
        "overflow-y:auto",
        "padding:6px",
        "border-radius:12px",
        "background:var(--card-background-color, #1e1e1e)",
        "border:1px solid var(--divider-color, rgba(127,127,127,0.28))",
        "box-shadow:0 8px 24px rgba(0,0,0,0.28)",
        "display:flex",
        "flex-direction:column",
        "gap:2px",
        "box-sizing:border-box",
      ].join(";");

      menu.textContent = "";
      for (const item of entities) {
        const row = document.createElement("button");
        row.type = "button";
        row.setAttribute("role", "menuitem");
        row.style.cssText = [
          "display:flex",
          "align-items:center",
          "gap:10px",
          "width:100%",
          "padding:7px 8px",
          "border:none",
          "border-radius:8px",
          "background:transparent",
          "text-align:left",
          "cursor:pointer",
          "color:var(--primary-text-color)",
          "box-sizing:border-box",
        ].join(";");
        row.addEventListener("pointerenter", () => {
          row.style.background = "var(--secondary-background-color, rgba(127,127,127,0.14))";
        });
        row.addEventListener("pointerleave", () => {
          row.style.background = "transparent";
        });
        row.onclick = (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.openMoreInfo(item.entityId);
        };

        const icon = document.createElement("ha-icon");
        icon.setAttribute("icon", item.icon);
        icon.style.setProperty("--mdc-icon-size", "18px");
        icon.style.flex = "0 0 auto";
        icon.style.color = item.color ? SEVERITY_COLOR[item.color] : "var(--secondary-text-color)";

        const textWrap = document.createElement("div");
        textWrap.style.cssText = "display:flex;flex-direction:column;min-width:0;flex:1 1 auto";

        const primary = document.createElement("span");
        primary.textContent = item.title;
        primary.style.cssText =
          "font-size:12px;font-weight:600;color:var(--primary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap";

        const secondary = document.createElement("span");
        secondary.textContent = item.secondary;
        secondary.style.cssText =
          "font-size:11px;color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap";

        textWrap.append(primary, secondary);
        row.append(icon, textWrap);
        menu.append(row);
      }
    }

    private ensureChild(parent: HTMLElement, key: string, tag: string): HTMLElement {
      const existing = parent.querySelector(`[data-ap="${CSS.escape(key)}"]`);
      if (existing instanceof HTMLElement) return existing;
      const el = document.createElement(tag) as HTMLElement;
      el.dataset.ap = key;
      parent.append(el);
      return el;
    }
  }

  if (!customElements.get(ALARM_PANEL_ELEMENT)) {
    customElements.define(ALARM_PANEL_ELEMENT, AreaCardAlarmPanel);
  }
}
