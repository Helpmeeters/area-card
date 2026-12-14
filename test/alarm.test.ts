import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALARM_PANEL_CARD,
  alarmPanelActions,
  alarmPanelAlerts,
  alarmPanelAllEntities,
  alarmPanelModes,
  alarmPanelRequiresCode,
  alarmPanelSubtitle,
  type AlarmPanelCardConfig,
} from "../src/alarm-panel-card";
import { ALARMO_CARD_TAG, alarmoCardType } from "../src/alarmo-card";
import { buildBatteryIndex, shownBattery } from "../src/battery";
import { buildButtonConfig } from "../src/button-config";
import { sectionTooltipCards } from "../src/dot-tooltip";
import { applyEntityOrderToSections, entityScopeMap } from "../src/entity-order";
import { entityPinActive } from "../src/pin-visibility";
import { alarmSupportedStates, buildPopupCards, sectionPopupCards } from "../src/popup-cards";
import {
  collapsedDotSlots,
  dotTooltipLabel,
  floorDotRow,
  parseHideSections,
  rollupLabel,
  sectionHasEntities,
  sectionRollups,
  sectionTitle,
  withoutSections,
} from "../src/rollups";
import {
  classifyArea,
  emptySections,
  membershipKey,
  type ClassifierHass,
  type DeviceEntry,
  type EntityState,
  type RegistryEntry,
} from "../src/sections";
import { mushroomCardType } from "../src/tags";

function state(entityId: string, value: string, attributes: Record<string, unknown> = {}): EntityState {
  return { entity_id: entityId, state: value, attributes };
}

function entry(
  entityId: string,
  extra: Partial<RegistryEntry> = {},
): RegistryEntry {
  return {
    entity_id: entityId,
    area_id: null,
    device_id: null,
    platform: null,
    entity_category: null,
    disabled_by: null,
    hidden_by: null,
    ...extra,
  };
}

function liveFrontEntryFixture(): ClassifierHass {
  const devices: Record<string, DeviceEntry> = {
    sys: {
      id: "sys",
      name: "Reutter's Home",
      area_id: "front_door",
      manufacturer: "Alarm.com",
      model: "Security System",
      via_device_id: null,
    },
    panel: {
      id: "panel",
      name: "Panel",
      area_id: "front_door",
      manufacturer: "",
      model: null,
      via_device_id: "sys",
    },
    kp1: {
      id: "kp1",
      name: "Reutter's Home (andrew.reutter@gmail.com)",
      area_id: "front_door",
      via_device_id: null,
    },
    kp2: {
      id: "kp2",
      name: "Reutter's Home (andrew.reutter@gmail.com)",
      area_id: "front_door",
      via_device_id: null,
    },
    door: {
      id: "door",
      name: "Front Door",
      area_id: "front_door",
      via_device_id: "panel",
    },
  };

  const entities: RegistryEntry[] = [
    // Alarm control panel + diagnostics
    entry("alarm_control_panel.front_entry_panel", { device_id: "panel", platform: "alarmdotcom" }),
    entry("sensor.front_entry_panel_panel_battery_status", {
      device_id: "panel",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Panel Battery Status",
    }),
    entry("button.front_entry_panel_debug", {
      device_id: "panel",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Debug",
    }),
    entry("binary_sensor.front_entry_panel_malfunction", {
      device_id: "panel",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Malfunction",
    }),
    entry("binary_sensor.front_entry_panel_trouble", {
      device_id: "panel",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Trouble",
    }),

    // Alarm.com System device (all diagnostic)
    entry("sensor.front_entry_reutter_s_home_recent_activity", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Recent Activity",
    }),
    entry("sensor.front_entry_reutter_s_home_low_battery_count", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Low Battery Count",
    }),
    entry("sensor.front_entry_reutter_s_home_critical_battery_count", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Critical Battery Count",
    }),
    entry("sensor.front_entry_reutter_s_home_active_auto_off_timers", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Active Auto-Off Timers",
    }),
    entry("button.front_entry_reutter_s_home_stop_alarms", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Stop Alarms",
    }),
    entry("button.front_entry_reutter_s_home_clear_alarms_in_memory", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Clear Alarms In Memory",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_ac_failure", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "AC Failure",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_sensor_low_battery", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Sensor Low Battery",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_panel_low_battery", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Panel Low Battery",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_panel_not_responding", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Panel Not Responding",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_camera_not_reachable", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Camera Not Reachable",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_water_alert", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Water Alert",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_alarm_in_memory", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Alarm In Memory",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_smoke_sensor_reset", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Smoke Sensor Reset",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_battery_charging", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Battery Charging",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_sensor_not_responding", {
      device_id: "sys",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Sensor Not Responding",
    }),

    // Keypad One
    entry("sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_battery_status", {
      device_id: "kp1",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Keypad One Battery Status",
    }),
    entry("button.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_debug", {
      device_id: "kp1",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Keypad One Debug",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble", {
      device_id: "kp1",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Trouble",
    }),

    // Keypad Two
    entry("sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_two_battery_status", {
      device_id: "kp2",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Keypad Two Battery Status",
    }),
    entry("button.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_two_debug", {
      device_id: "kp2",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Keypad Two Debug",
    }),
    entry("binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble_2", {
      device_id: "kp2",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
      original_name: "Trouble",
    }),

    // Unrelated Alarm.com contact sensor in the same area (must stay in openings!)
    entry("binary_sensor.front_entry_front_door", { device_id: "door", platform: "alarmdotcom" }),
    entry("sensor.front_entry_front_door_battery_status", {
      device_id: "door",
      platform: "alarmdotcom",
      entity_category: "diagnostic",
    }),
  ];

  const states: Record<string, EntityState> = {
    "alarm_control_panel.front_entry_panel": state("alarm_control_panel.front_entry_panel", "disarmed", {
      friendly_name: "Panel",
      supported_features: 3,
      code_format: null,
      code_arm_required: false,
    }),
    "sensor.front_entry_panel_panel_battery_status": state("sensor.front_entry_panel_panel_battery_status", "None", {
      options: ["Critical", "Low", "Medium", "High", "None"],
      device_class: "enum",
      friendly_name: "Panel Panel Battery Status",
    }),
    "button.front_entry_panel_debug": state("button.front_entry_panel_debug", "unknown", {
      icon: "mdi:bug",
      friendly_name: "Panel Debug",
    }),
    "binary_sensor.front_entry_panel_malfunction": state("binary_sensor.front_entry_panel_malfunction", "off", {
      device_class: "problem",
      friendly_name: "Panel Malfunction",
    }),
    "binary_sensor.front_entry_panel_trouble": state("binary_sensor.front_entry_panel_trouble", "off", {
      device_class: "problem",
      friendly_name: "Panel Trouble",
      active_count: 0,
    }),
    "sensor.front_entry_reutter_s_home_recent_activity": state(
      "sensor.front_entry_reutter_s_home_recent_activity",
      "Disarmed by Andrew Ruetter",
      {
        icon: "mdi:history",
        friendly_name: "Reutter's Home Recent Activity",
        recent_events: [{ description: "Disarmed by Andrew Ruetter", event_type_name: "Disarmed" }],
      },
    ),
    "sensor.front_entry_reutter_s_home_low_battery_count": state(
      "sensor.front_entry_reutter_s_home_low_battery_count",
      "4",
      {
        unit_of_measurement: "devices",
        devices: ["Downstairs Patio Door", "Downstairs Window", "Garage Door", "Motion Detector"],
        friendly_name: "Reutter's Home Low Battery Count",
      },
    ),
    "sensor.front_entry_reutter_s_home_critical_battery_count": state(
      "sensor.front_entry_reutter_s_home_critical_battery_count",
      "0",
      {
        unit_of_measurement: "devices",
        devices: [],
        friendly_name: "Reutter's Home Critical Battery Count",
      },
    ),
    "sensor.front_entry_reutter_s_home_active_auto_off_timers": state(
      "sensor.front_entry_reutter_s_home_active_auto_off_timers",
      "0",
      {
        unit_of_measurement: "timers",
        icon: "mdi:timer-outline",
        friendly_name: "Reutter's Home Active Auto-Off Timers",
      },
    ),
    "button.front_entry_reutter_s_home_stop_alarms": state(
      "button.front_entry_reutter_s_home_stop_alarms",
      "unknown",
      { icon: "mdi:alarm-off", friendly_name: "Reutter's Home Stop Alarms" },
    ),
    "button.front_entry_reutter_s_home_clear_alarms_in_memory": state(
      "button.front_entry_reutter_s_home_clear_alarms_in_memory",
      "unknown",
      { icon: "mdi:alarm-light-off", friendly_name: "Reutter's Home Clear Alarms In Memory" },
    ),
    "binary_sensor.front_entry_reutter_s_home_ac_failure": state(
      "binary_sensor.front_entry_reutter_s_home_ac_failure",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home AC Failure", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_sensor_low_battery": state(
      "binary_sensor.front_entry_reutter_s_home_sensor_low_battery",
      "on",
      { device_class: "problem", friendly_name: "Reutter's Home Sensor Low Battery", active_count: 4 },
    ),
    "binary_sensor.front_entry_reutter_s_home_panel_low_battery": state(
      "binary_sensor.front_entry_reutter_s_home_panel_low_battery",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Panel Low Battery", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_panel_not_responding": state(
      "binary_sensor.front_entry_reutter_s_home_panel_not_responding",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Panel Not Responding", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_camera_not_reachable": state(
      "binary_sensor.front_entry_reutter_s_home_camera_not_reachable",
      "on",
      { device_class: "problem", friendly_name: "Reutter's Home Camera Not Reachable", active_count: 1 },
    ),
    "binary_sensor.front_entry_reutter_s_home_water_alert": state(
      "binary_sensor.front_entry_reutter_s_home_water_alert",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Water Alert", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_alarm_in_memory": state(
      "binary_sensor.front_entry_reutter_s_home_alarm_in_memory",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Alarm In Memory", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_smoke_sensor_reset": state(
      "binary_sensor.front_entry_reutter_s_home_smoke_sensor_reset",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Smoke Sensor Reset", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_battery_charging": state(
      "binary_sensor.front_entry_reutter_s_home_battery_charging",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Battery Charging", active_count: 0 },
    ),
    "binary_sensor.front_entry_reutter_s_home_sensor_not_responding": state(
      "binary_sensor.front_entry_reutter_s_home_sensor_not_responding",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home Sensor Not Responding", active_count: 0 },
    ),
    "sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_battery_status": state(
      "sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_battery_status",
      "None",
      {
        options: ["Critical", "Low", "Medium", "High", "None"],
        device_class: "enum",
        friendly_name: "Reutter's Home (andrew.reutter@gmail.com) Keypad One Battery Status",
      },
    ),
    "button.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_debug": state(
      "button.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_debug",
      "unknown",
      { icon: "mdi:bug", friendly_name: "Reutter's Home (andrew.reutter@gmail.com) Keypad One Debug" },
    ),
    "binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble": state(
      "binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home (andrew.reutter@gmail.com) Trouble" },
    ),
    "sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_two_battery_status": state(
      "sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_two_battery_status",
      "Low",
      {
        options: ["Critical", "Low", "Medium", "High", "None"],
        device_class: "enum",
        friendly_name: "Reutter's Home (andrew.reutter@gmail.com) Keypad Two Battery Status",
      },
    ),
    "button.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_two_debug": state(
      "button.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_two_debug",
      "unknown",
      { icon: "mdi:bug", friendly_name: "Reutter's Home (andrew.reutter@gmail.com) Keypad Two Debug" },
    ),
    "binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble_2": state(
      "binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble_2",
      "off",
      { device_class: "problem", friendly_name: "Reutter's Home (andrew.reutter@gmail.com) Trouble" },
    ),
    "binary_sensor.front_entry_front_door": state("binary_sensor.front_entry_front_door", "off", {
      device_class: "door",
      friendly_name: "Front Door",
    }),
    "sensor.front_entry_front_door_battery_status": state("sensor.front_entry_front_door_battery_status", "None", {
      options: ["Critical", "Low", "Medium", "High", "None"],
      device_class: "enum",
      friendly_name: "Front Door Battery Status",
    }),
  };

  return {
    areas: { front_door: { area_id: "front_door", name: "Front Entry" } },
    devices,
    entities,
    states,
  };
}

describe("alarm_control_panel & Alarm.com system/keypad classification", () => {
  it("classifies the alarm panel, system hub, and keypads without cluttering other sections", () => {
    const hass = liveFrontEntryFixture();
    const sections = classifyArea(hass, "front_door");

    assert.deepEqual(sections.alarms, ["alarm_control_panel.front_entry_panel"]);
    assert.deepEqual(sections.alarmPanelTroubles, {
      "alarm_control_panel.front_entry_panel": [
        "binary_sensor.front_entry_panel_malfunction",
        "binary_sensor.front_entry_panel_trouble",
      ],
    });
    assert.equal(sections.alarmSystems?.length, 1);
    const sys = sections.alarmSystems![0];
    assert.equal(sys.deviceId, "sys");
    assert.equal(sys.name, "Reutter's Home");
    assert.equal(sys.panelEntityId, "alarm_control_panel.front_entry_panel");
    assert.equal(sys.recentActivityEntityId, "sensor.front_entry_reutter_s_home_recent_activity");
    assert.equal(sys.lowBatteryCountEntityId, "sensor.front_entry_reutter_s_home_low_battery_count");
    assert.equal(sys.criticalBatteryCountEntityId, "sensor.front_entry_reutter_s_home_critical_battery_count");
    assert.equal(sys.autoOffTimersEntityId, "sensor.front_entry_reutter_s_home_active_auto_off_timers");
    assert.equal(sys.troubleEntityIds.length, 10);
    assert.deepEqual(sys.actionButtonEntityIds, [
      "button.front_entry_reutter_s_home_stop_alarms",
      "button.front_entry_reutter_s_home_clear_alarms_in_memory",
    ]);

    assert.equal(sections.alarmKeypads?.length, 2);
    assert.deepEqual(
      sections.alarmKeypads!.map((k) => ({ name: k.name, deviceId: k.deviceId })),
      [
        { name: "Keypad One", deviceId: "kp1" },
        { name: "Keypad Two", deviceId: "kp2" },
      ],
    );
    assert.equal(
      sections.alarmKeypads![0].batteryEntityId,
      "sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_keypad_one_battery_status",
    );
    assert.equal(
      sections.alarmKeypads![0].troubleEntityId,
      "binary_sensor.front_entry_reutter_s_home_andrew_reutter_gmail_com_trouble",
    );

    // Zero leakage into Other Sensors or Buttons; door stays in Openings
    assert.deepEqual(sections.sensors, []);
    assert.deepEqual(sections.buttons, []);
    assert.deepEqual(sections.openings, ["binary_sensor.front_entry_front_door"]);
  });

  it("updates membershipKey when alarm companions change", () => {
    const hass = liveFrontEntryFixture();
    const s1 = classifyArea(hass, "front_door");
    const s2 = { ...s1, alarmKeypads: s1.alarmKeypads?.slice(0, 1) };
    assert.notEqual(
      membershipKey("front_door", "Front Entry", "mdi:door", s1),
      membershipKey("front_door", "Front Entry", "mdi:door", s2),
    );
  });
});

describe("alarm popup rendering", () => {
  it("derives supported arm modes from supported_features and falls back cleanly", () => {
    assert.deepEqual(alarmSupportedStates(state("alarm_control_panel.a", "disarmed", { supported_features: 3 })), [
      "armed_home",
      "armed_away",
    ]);
    assert.deepEqual(alarmSupportedStates(state("alarm_control_panel.a", "disarmed", { supported_features: 63 })), [
      "armed_home",
      "armed_away",
      "armed_night",
      "armed_vacation",
      "armed_custom_bypass",
    ]);
    assert.deepEqual(alarmSupportedStates(state("alarm_control_panel.a", "disarmed")), [
      "armed_home",
      "armed_away",
    ]);
  });

  it("consolidates recent activity, active trouble alerts, and action buttons into the panel card while keeping keypads", () => {
    const hass = liveFrontEntryFixture();
    const sections = classifyArea(hass, "front_door");
    const cards = buildPopupCards(sections, hass.states!, "Front Entry", new Set(), {
      literalState: true,
      viewportWidth: 900,
    });

    // Status section includes Alarms 0/1 Armed + 2 Alarm Alerts
    const chipsCard = cards.find((c) => c.type === mushroomCardType("chips-card")) as
      | { chips: Array<{ content: string; icon: string }> }
      | undefined;
    assert.ok(chipsCard);
    assert.equal(chipsCard.chips.some((c) => c.content === "Security 0/1 Armed"), true);
    assert.equal(chipsCard.chips.some((c) => c.content === "2 Alarm Alerts"), true);

    const alarmSection = sectionPopupCards("security", sections, hass.states!, "Front Entry", new Set(), {
      literalState: true,
      viewportWidth: 900,
    });
    assert.equal(alarmSection[0].title, "Security");

    const body = alarmSection.slice(1);

    // 1. Consolidated alarm panel card absorbs system hub & panel troubles
    const panelCard = body.find((c) => c.type === ALARM_PANEL_CARD) as AlarmPanelCardConfig | undefined;
    assert.ok(panelCard);
    assert.equal(panelCard.entity, "alarm_control_panel.front_entry_panel");
    assert.deepEqual(panelCard.states, ["armed_home", "armed_away"]);
    assert.deepEqual(panelCard.grid_options, { columns: 12 });
    assert.equal(panelCard.systems?.length, 1);
    assert.equal(panelCard.systems![0].deviceId, "sys");
    assert.deepEqual(panelCard.panel_troubles, [
      "binary_sensor.front_entry_panel_malfunction",
      "binary_sensor.front_entry_panel_trouble",
    ]);

    // Absorbed entities no longer render as separate cards in the popup
    assert.equal(body.some((c) => c.entity === "sensor.front_entry_reutter_s_home_recent_activity"), false);
    assert.equal(body.some((c) => c.entity === "binary_sensor.front_entry_reutter_s_home_sensor_low_battery"), false);
    assert.equal(body.some((c) => c.entity === "binary_sensor.front_entry_reutter_s_home_camera_not_reachable"), false);
    assert.equal(body.some((c) => c.entity === "button.front_entry_reutter_s_home_stop_alarms"), false);
    assert.equal(body.some((c) => c.entity === "button.front_entry_reutter_s_home_clear_alarms_in_memory"), false);

    // 2. Three-way modes (Disarmed / Home / Away)
    const modes = alarmPanelModes(hass.states!["alarm_control_panel.front_entry_panel"], panelCard.states);
    assert.deepEqual(
      modes.map((m) => m.mode),
      ["disarmed", "armed_home", "armed_away"],
    );

    // 3. Recent Activity is the subtitle and links to its own entity popup
    const subtitle = alarmPanelSubtitle(panelCard.entity, panelCard.systems!, hass.states!);
    assert.equal(subtitle.text, "Disarmed by Andrew Ruetter");
    assert.equal(subtitle.entityId, "sensor.front_entry_reutter_s_home_recent_activity");
    assert.equal(subtitle.isRecentActivity, true);

    // 4. Active trouble/battery alerts absorbed into header pills (2 active; off/0-count omitted; no low_battery duplication)
    const alerts = alarmPanelAlerts(panelCard.panel_troubles!, panelCard.systems!, hass.states!, "Front Entry");
    assert.equal(alerts.length, 2);
    const lowBat = alerts.find((a) => a.entityId === "binary_sensor.front_entry_reutter_s_home_sensor_low_battery");
    assert.ok(lowBat);
    assert.equal(lowBat.title, "Sensor Low Battery");
    assert.equal(lowBat.badge, "4");
    assert.match(lowBat.tooltip, /4 devices:.*Downstairs Patio Door/);
    assert.equal(lowBat.pairedEntityId, "sensor.front_entry_reutter_s_home_low_battery_count");

    const camAlert = alerts.find((a) => a.entityId === "binary_sensor.front_entry_reutter_s_home_camera_not_reachable");
    assert.ok(camAlert);
    assert.equal(camAlert.title, "Camera Not Reachable");
    assert.equal(camAlert.badge, "1");

    // 5. Action buttons absorbed into controls row
    const actions = alarmPanelActions(panelCard.systems!, hass.states!, "Front Entry");
    assert.deepEqual(
      actions.map((a) => ({ entityId: a.entityId, title: a.title, serviceDomain: a.serviceDomain })),
      [
        {
          entityId: "button.front_entry_reutter_s_home_stop_alarms",
          title: "Stop Alarms",
          serviceDomain: "button",
        },
        {
          entityId: "button.front_entry_reutter_s_home_clear_alarms_in_memory",
          title: "Clear Alarms In Memory",
          serviceDomain: "button",
        },
      ],
    );

    // 6. All consolidated entities remain reachable for individual more-info popups
    const allEntities = alarmPanelAllEntities(panelCard, hass.states!);
    const entityIds = allEntities.map((e) => e.entityId);
    assert.equal(entityIds.includes("alarm_control_panel.front_entry_panel"), true);
    assert.equal(entityIds.includes("sensor.front_entry_reutter_s_home_recent_activity"), true);
    assert.equal(entityIds.includes("binary_sensor.front_entry_reutter_s_home_sensor_low_battery"), true);
    assert.equal(entityIds.includes("sensor.front_entry_reutter_s_home_low_battery_count"), true);
    assert.equal(entityIds.includes("binary_sensor.front_entry_reutter_s_home_camera_not_reachable"), true);
    assert.equal(entityIds.includes("button.front_entry_reutter_s_home_stop_alarms"), true);
    assert.equal(entityIds.includes("button.front_entry_reutter_s_home_clear_alarms_in_memory"), true);

    // 7. Keypads remain below the panel card: Keypad One ("OK"), Keypad Two ("OK · Battery: Low", red)
    const kp1Card = body.find((c) => c.primary === "Keypad One");
    assert.ok(kp1Card);
    assert.equal(kp1Card.secondary, "OK");
    assert.equal(kp1Card.icon_color, "green");

    const kp2Card = body.find((c) => c.primary === "Keypad Two");
    assert.ok(kp2Card);
    assert.equal(kp2Card.secondary, "OK · Battery: Low");
    assert.equal(kp2Card.icon_color, "red");
  });

  it("shows panel malfunction/trouble alerts inside the panel card only when on", () => {
    const hass = liveFrontEntryFixture();
    hass.states!["binary_sensor.front_entry_panel_malfunction"] = state(
      "binary_sensor.front_entry_panel_malfunction",
      "on",
      { device_class: "problem", friendly_name: "Panel Malfunction" },
    );
    const sections = classifyArea(hass, "front_door");
    const cards = sectionPopupCards("security", sections, hass.states!, "Front Entry", new Set(), {
      literalState: true,
      viewportWidth: 900,
    });
    const panelCard = cards.find((c) => c.type === ALARM_PANEL_CARD) as AlarmPanelCardConfig | undefined;
    assert.ok(panelCard);
    const alerts = alarmPanelAlerts(panelCard.panel_troubles!, panelCard.systems!, hass.states!, "Front Entry");
    assert.equal(alerts.some((a) => a.entityId === "binary_sensor.front_entry_panel_malfunction"), true);
    assert.equal(alerts.some((a) => a.entityId === "binary_sensor.front_entry_panel_trouble"), false);
  });

  it("handles PIN code requirements and orphan alarm systems without a panel", () => {
    const noCode = state("alarm_control_panel.p", "disarmed", { code_format: null, code_arm_required: false });
    assert.equal(alarmPanelRequiresCode(noCode, "armed_away"), false);
    assert.equal(alarmPanelRequiresCode(noCode, "disarmed"), false);

    const pinOnlyDisarm = state("alarm_control_panel.p", "armed_away", {
      code_format: "number",
      code_arm_required: false,
    });
    assert.equal(alarmPanelRequiresCode(pinOnlyDisarm, "armed_home"), false);
    assert.equal(alarmPanelRequiresCode(pinOnlyDisarm, "disarmed"), true);

    const pinAlways = state("alarm_control_panel.p", "disarmed", {
      code_format: "number",
      code_arm_required: true,
    });
    assert.equal(alarmPanelRequiresCode(pinAlways, "armed_away"), true);
    assert.equal(alarmPanelRequiresCode(pinAlways, "disarmed"), true);

    // Fallback when an area has an alarmSystem but no alarm_control_panel
    const hass = liveFrontEntryFixture();
    const sections = classifyArea(hass, "front_door");
    const noPanelSections = { ...sections, alarms: [], alarmPanelTroubles: undefined };
    const cards = sectionPopupCards("security", noPanelSections, hass.states!, "Front Entry", new Set(), {
      literalState: true,
      viewportWidth: 900,
    });
    assert.equal(cards.some((c) => c.entity === "sensor.front_entry_reutter_s_home_recent_activity"), true);
    assert.equal(cards.some((c) => c.entity === "button.front_entry_reutter_s_home_stop_alarms"), true);
  });
});

describe("alarm rollups, dots, tooltips, hide_sections, floor rollup, and pin visibility", () => {
  it("marks armed/pending/triggered active and disarmed/unavailable hollow", () => {
    const sections = {
      ...emptySections(),
      alarms: ["alarm_control_panel.home", "alarm_control_panel.garage"],
    };
    const armedStates = {
      "alarm_control_panel.home": state("alarm_control_panel.home", "armed_away"),
      "alarm_control_panel.garage": state("alarm_control_panel.garage", "disarmed"),
    };
    const rollups = sectionRollups(sections, armedStates);
    const alarmRollup = rollups.find((r) => r.id === "security");
    assert.ok(alarmRollup);
    assert.equal(rollupLabel(alarmRollup), "Security 1/2 Armed");
    assert.equal(dotTooltipLabel("bubble-sub-button area-dot-security-on", rollups), "Security 1/2 Armed");

    const slots = collapsedDotSlots([]);
    const btn = buildButtonConfig({
      areaId: "entry",
      name: "Entry",
      icon: "mdi:door",
      sections,
      states: armedStates,
      dotSlots: slots,
    });
    const dots = btn.sub_button as Array<{ css_class: string }>;
    assert.equal(dots[slots.indexOf("security")]?.css_class, "area-dot-security-on");

    // All disarmed -> hollow dot
    const disarmedStates = {
      "alarm_control_panel.home": state("alarm_control_panel.home", "disarmed"),
      "alarm_control_panel.garage": state("alarm_control_panel.garage", "unavailable"),
    };
    const offBtn = buildButtonConfig({
      areaId: "entry",
      name: "Entry",
      icon: "mdi:door",
      sections,
      states: disarmedStates,
      dotSlots: slots,
    });
    const offDots = offBtn.sub_button as Array<{ css_class: string }>;
    assert.equal(offDots[slots.indexOf("security")]?.css_class, "area-dot-security-off");

    // Floor rollup aggregates across areas
    const floorDots = floorDotRow(slots, [
      sectionRollups(sections, armedStates),
      sectionRollups({ ...emptySections(), alarms: ["alarm_control_panel.barn"] }, {
        "alarm_control_panel.barn": state("alarm_control_panel.barn", "triggered"),
      }),
    ]);
    const floorAlarm = floorDots.find((d) => d.id === "security");
    assert.equal(floorAlarm?.state, "on");
    assert.equal(floorAlarm?.label, "Security 2/3 Armed");
  });

  it("supports hide_sections, dot tooltips, entity order, and while-on pinning for alarms", () => {
    assert.equal(sectionTitle("security"), "Security");
    assert.deepEqual(parseHideSections(["alarms"]), ["alarms"]);
    assert.equal(collapsedDotSlots(["security"]).includes("security"), false);

    const hass = liveFrontEntryFixture();
    const sections = classifyArea(hass, "front_door");
    assert.equal(sectionHasEntities("security", sections), true);

    const hidden = withoutSections(sections, ["alarms"]);
    assert.equal(sectionHasEntities("security", hidden), false);
    assert.deepEqual(hidden.alarms, []);
    assert.equal(hidden.alarmSystems, undefined);
    assert.equal(hidden.alarmKeypads, undefined);
    assert.equal(hidden.alarmPanelTroubles, undefined);

    // Dot tooltip cards
    const tip = sectionTooltipCards("security", {
      sections,
      states: hass.states!,
      roomName: "Front Entry",
      literalState: true,
    });
    assert.ok(tip && tip.length > 1);
    assert.equal(tip[0].title, "Security");

    // Entity ordering
    const scopeMap = entityScopeMap(sections);
    assert.equal(scopeMap.get("alarm_control_panel.front_entry_panel"), "alarms");
    const reordered = applyEntityOrderToSections(
      { ...emptySections(), alarms: ["alarm_control_panel.a", "alarm_control_panel.b"] },
      { alarms: ["alarm_control_panel.b", "alarm_control_panel.a"] },
    );
    assert.deepEqual(reordered.alarms, ["alarm_control_panel.b", "alarm_control_panel.a"]);

    // While-on pin visibility
    assert.equal(entityPinActive("alarm_control_panel.front_entry_panel", "disarmed"), false);
    assert.equal(entityPinActive("alarm_control_panel.front_entry_panel", "unavailable"), false);
    assert.equal(entityPinActive("alarm_control_panel.front_entry_panel", "armed_home"), true);
    assert.equal(entityPinActive("alarm_control_panel.front_entry_panel", "armed_away"), true);
    assert.equal(entityPinActive("alarm_control_panel.front_entry_panel", "triggered"), true);
  });

  it("supports areas that have only an Alarm.com system or keypad device without a panel", () => {
    const hass: ClassifierHass = {
      devices: {
        kp: { id: "kp", name: "Hallway Keypad", area_id: "hall" },
      },
      entities: [
        entry("sensor.hall_keypad_battery_status", { device_id: "kp", entity_category: "diagnostic" }),
        entry("binary_sensor.hall_keypad_trouble", { device_id: "kp", entity_category: "diagnostic" }),
      ],
      states: {
        "sensor.hall_keypad_battery_status": state("sensor.hall_keypad_battery_status", "High", {
          device_class: "enum",
          options: ["Critical", "Low", "Medium", "High", "None"],
        }),
        "binary_sensor.hall_keypad_trouble": state("binary_sensor.hall_keypad_trouble", "off", {
          device_class: "problem",
        }),
      },
    };
    const sections = classifyArea(hass, "hall");
    assert.equal(sectionHasEntities("security", sections), true);
    const rollups = sectionRollups(sections, hass.states!);
    const alarmRollup = rollups.find((r) => r.id === "security");
    assert.equal(alarmRollup?.dotOnly, true);
  });
});

describe("enum battery_status support", () => {
  it("maps Critical/Low/Medium/High to battery levels, hides None, and prefers numeric battery sensors", () => {
    const hass: ClassifierHass = {
      entities: [
        entry("binary_sensor.patio_door", { device_id: "dev-low" }),
        entry("sensor.patio_door_battery_status", { device_id: "dev-low", entity_category: "diagnostic" }),
        entry("binary_sensor.front_door", { device_id: "dev-none" }),
        entry("sensor.front_door_battery_status", { device_id: "dev-none", entity_category: "diagnostic" }),
        entry("binary_sensor.window", { device_id: "dev-med" }),
        entry("sensor.window_battery_status", { device_id: "dev-med", entity_category: "diagnostic" }),
        entry("binary_sensor.back_door", { device_id: "dev-high" }),
        entry("sensor.back_door_battery_status", { device_id: "dev-high", entity_category: "diagnostic" }),
        entry("climate.thermostat", { device_id: "dev-both" }),
        entry("sensor.thermostat_battery", { device_id: "dev-both", device_class: "battery", entity_category: "diagnostic" }),
        entry("sensor.thermostat_battery_status", { device_id: "dev-both", entity_category: "diagnostic" }),
      ],
      states: {
        "binary_sensor.patio_door": state("binary_sensor.patio_door", "off"),
        "sensor.patio_door_battery_status": state("sensor.patio_door_battery_status", "Low", {
          device_class: "enum",
          options: ["Critical", "Low", "Medium", "High", "None"],
        }),
        "binary_sensor.front_door": state("binary_sensor.front_door", "off"),
        "sensor.front_door_battery_status": state("sensor.front_door_battery_status", "None", {
          device_class: "enum",
          options: ["Critical", "Low", "Medium", "High", "None"],
        }),
        "binary_sensor.window": state("binary_sensor.window", "off"),
        "sensor.window_battery_status": state("sensor.window_battery_status", "Medium", {
          device_class: "enum",
          options: ["Critical", "Low", "Medium", "High", "None"],
        }),
        "binary_sensor.back_door": state("binary_sensor.back_door", "off"),
        "sensor.back_door_battery_status": state("sensor.back_door_battery_status", "High", {
          device_class: "enum",
          options: ["Critical", "Low", "Medium", "High", "None"],
        }),
        "climate.thermostat": state("climate.thermostat", "cool"),
        "sensor.thermostat_battery": state("sensor.thermostat_battery", "65", {
          device_class: "battery",
          unit_of_measurement: "%",
        }),
        "sensor.thermostat_battery_status": state("sensor.thermostat_battery_status", "None", {
          device_class: "enum",
          options: ["Critical", "Low", "Medium", "High", "None"],
        }),
      },
    };

    const index = buildBatteryIndex(hass);

    assert.deepEqual(shownBattery(index, hass, "binary_sensor.patio_door", "red"), {
      percent: null,
      level: "red",
      label: "Low",
    });
    assert.equal(shownBattery(index, hass, "binary_sensor.front_door", "green"), null);
    assert.deepEqual(shownBattery(index, hass, "binary_sensor.window", "yellow"), {
      percent: null,
      level: "yellow",
      label: "Medium",
    });
    assert.equal(shownBattery(index, hass, "binary_sensor.window", "red"), null);
    assert.deepEqual(shownBattery(index, hass, "binary_sensor.back_door", "green"), {
      percent: null,
      level: "green",
      label: "High",
    });
    assert.equal(shownBattery(index, hass, "binary_sensor.back_door", "yellow"), null);

    // Numeric battery sensor wins over enum battery_status
    assert.deepEqual(shownBattery(index, hass, "climate.thermostat", "yellow"), {
      percent: 65,
      level: "yellow",
      label: "65%",
    });
  });
});

function withCustomElements<T>(defined: ReadonlySet<string>, fn: () => T): T {
  const prev = Object.getOwnPropertyDescriptor(globalThis, "customElements");
  Object.defineProperty(globalThis, "customElements", {
    configurable: true,
    writable: true,
    value: {
      get: (name: string) => (defined.has(name) ? class {} : undefined),
    },
  });
  try {
    return fn();
  } finally {
    if (prev) Object.defineProperty(globalThis, "customElements", prev);
    else delete (globalThis as { customElements?: unknown }).customElements;
  }
}

describe("Alarmo card integration", () => {
  it("detects Alarmo panels via platform or device model and clears them on hide_sections", () => {
    const hass: ClassifierHass = {
      areas: { front_door: { area_id: "front_door", name: "Front Entry" } },
      devices: {
        alarmo_dev: {
          id: "alarmo_dev",
          name: "Alarmo",
          manufacturer: "@nielsfaber",
          model: "Alarmo",
          area_id: "front_door",
        },
        alarmo_model_only: {
          id: "alarmo_model_only",
          name: "Garage Alarmo",
          model: "Alarmo",
          area_id: "front_door",
        },
        other_dev: {
          id: "other_dev",
          name: "Other Panel",
          model: "Generic",
          area_id: "front_door",
        },
      },
      entities: [
        entry("alarm_control_panel.alarmo", { device_id: "alarmo_dev", platform: "alarmo" }),
        entry("alarm_control_panel.garage_alarmo", { device_id: "alarmo_model_only", platform: null }),
        entry("alarm_control_panel.other", { device_id: "other_dev", platform: "manual" }),
      ],
      states: {
        "alarm_control_panel.alarmo": state("alarm_control_panel.alarmo", "disarmed", {
          friendly_name: "Alarmo",
          supported_features: 11,
        }),
        "alarm_control_panel.garage_alarmo": state("alarm_control_panel.garage_alarmo", "disarmed", {
          friendly_name: "Garage Alarmo",
          supported_features: 3,
        }),
        "alarm_control_panel.other": state("alarm_control_panel.other", "disarmed", {
          friendly_name: "Other Panel",
          supported_features: 3,
        }),
      },
    };

    const sections = classifyArea(hass, "front_door");
    assert.deepEqual(sections.alarmoPanels, [
      "alarm_control_panel.alarmo",
      "alarm_control_panel.garage_alarmo",
    ]);

    const hidden = withoutSections(sections, ["alarms"]);
    assert.equal(hidden.alarmoPanels, undefined);

    const changed = { ...sections, alarmoPanels: ["alarm_control_panel.alarmo"] };
    assert.notEqual(
      membershipKey("front_door", "Front Entry", "mdi:door", sections),
      membershipKey("front_door", "Front Entry", "mdi:door", changed),
    );
  });

  it("renders custom:alarmo-card for Alarmo panels when alarmo-card is installed and falls back otherwise", () => {
    const hass: ClassifierHass = {
      areas: { front_door: { area_id: "front_door", name: "Front Entry" } },
      devices: {
        alarmo_dev: {
          id: "alarmo_dev",
          name: "Alarmo",
          manufacturer: "@nielsfaber",
          model: "Alarmo",
          area_id: "front_door",
        },
        other_dev: {
          id: "other_dev",
          name: "Panel",
          area_id: "front_door",
        },
      },
      entities: [
        entry("alarm_control_panel.alarmo", { device_id: "alarmo_dev", platform: "alarmo" }),
        entry("alarm_control_panel.other", { device_id: "other_dev", platform: "alarmdotcom" }),
      ],
      states: {
        "alarm_control_panel.alarmo": state("alarm_control_panel.alarmo", "disarmed", {
          friendly_name: "Alarmo",
          supported_features: 11,
        }),
        "alarm_control_panel.other": state("alarm_control_panel.other", "disarmed", {
          friendly_name: "Front Entry Panel",
          supported_features: 3,
        }),
      },
    };
    const sections = classifyArea(hass, "front_door");

    // Without alarmo-card registered -> both panels use our area-card-alarm-panel
    withCustomElements(new Set(), () => {
      assert.equal(alarmoCardType(), undefined);
      const cards = sectionPopupCards("security", sections, hass.states!, "Front Entry", new Set(), {
        literalState: true,
        viewportWidth: 900,
      }).slice(1);
      const alarmoCard = cards.find((c) => c.entity === "alarm_control_panel.alarmo");
      const otherCard = cards.find((c) => c.entity === "alarm_control_panel.other");
      assert.equal(alarmoCard?.type, ALARM_PANEL_CARD);
      assert.equal(otherCard?.type, ALARM_PANEL_CARD);
    });

    // With alarmo-card registered -> Alarmo uses custom:alarmo-card, non-Alarmo keeps area-card-alarm-panel
    withCustomElements(new Set([ALARMO_CARD_TAG]), () => {
      assert.equal(alarmoCardType(), "custom:alarmo-card");
      const cards = sectionPopupCards("security", sections, hass.states!, "Front Entry", new Set(), {
        literalState: true,
        viewportWidth: 900,
      }).slice(1);
      const alarmoCard = cards.find((c) => c.entity === "alarm_control_panel.alarmo");
      const otherCard = cards.find((c) => c.entity === "alarm_control_panel.other");
      assert.deepEqual(alarmoCard, {
        type: "custom:alarmo-card",
        entity: "alarm_control_panel.alarmo",
        name: "Alarmo",
        grid_options: { columns: 12 },
      });
      assert.equal(otherCard?.type, ALARM_PANEL_CARD);
    });
  });

  it("keeps orphan Alarm.com system cards visible when the only panel in the area is rendered with Alarmo Card", () => {
    const hass = liveFrontEntryFixture();
    const sections = classifyArea(hass, "front_door");
    const mixed = {
      ...sections,
      alarms: ["alarm_control_panel.alarmo"],
      alarmoPanels: ["alarm_control_panel.alarmo"],
      alarmPanelTroubles: undefined,
    };
    const states: Record<string, EntityState> = {
      ...hass.states!,
      "alarm_control_panel.alarmo": state("alarm_control_panel.alarmo", "disarmed", {
        friendly_name: "Alarmo",
        supported_features: 11,
      }),
    };

    withCustomElements(new Set([ALARMO_CARD_TAG]), () => {
      const cards = sectionPopupCards("security", mixed, states, "Front Entry", new Set(), {
        literalState: true,
        viewportWidth: 900,
      }).slice(1);
      assert.equal(cards.some((c) => c.type === "custom:alarmo-card" && c.entity === "alarm_control_panel.alarmo"), true);
      // Alarm.com system cards are not swallowed by the Alarmo card
      assert.equal(cards.some((c) => c.entity === "sensor.front_entry_reutter_s_home_recent_activity"), true);
      assert.equal(cards.some((c) => c.entity === "button.front_entry_reutter_s_home_stop_alarms"), true);
    });
  });
});
