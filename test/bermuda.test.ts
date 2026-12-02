import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BERMUDA_DEVICE_CLASS,
  bermudaBadgeSummary,
  bermudaDeviceIcon,
  bermudaDeviceName,
  collectBermudaForArea,
  formatBermudaDistance,
  hasBermudaIntegration,
  isBermudaEntity,
} from "../src/bermuda";
import { buildButtonConfig } from "../src/button-config";
import { parseAreaConfig, presentArea } from "../src/demo";
import { bermudaTooltipCards, sectionTooltipCards } from "../src/dot-tooltip";
import { applyEntityOrderToSections, entityScopeMap } from "../src/entity-order";
import { computeGroupSuggestions } from "../src/group-suggestions";
import { buildPopupCards } from "../src/popup-cards";
import { areaPresenceBadge, floorPresenceInfo } from "../src/presence";
import { sectionHasEntities, sectionRollups, withoutSections } from "../src/rollups";
import {
  areaUnavailable,
  classifyArea,
  type AreaEntry,
  type ClassifierHass,
  type DeviceEntry,
  type EntityState,
  type RegistryEntry,
} from "../src/sections";

function makeState(
  entityId: string,
  state: string,
  attributes: Record<string, unknown> = {},
  lastChanged?: string,
): EntityState {
  return {
    entity_id: entityId,
    state,
    attributes,
    ...(lastChanged ? { last_changed: lastChanged, last_updated: lastChanged } : {}),
  } as EntityState;
}

/** Realistic Bermuda v0.8.7 fixture modeled after a real HA instance with Watch, iPad, and iPhone. */
function bermudaHomeHass(): ClassifierHass {
  const areas: Record<string, AreaEntry> = {
    bedroom: { area_id: "bedroom", name: "Master Bedroom", icon: "mdi:bed", floor_id: "upstairs" },
    office_of_drew: { area_id: "office_of_drew", name: "Man Cave", icon: "mdi:desk", floor_id: "downstairs" },
    kitchen: { area_id: "kitchen", name: "Kitchen", icon: "mdi:silverware-fork-knife", floor_id: "downstairs" },
    guest_room: { area_id: "guest_room", name: "Guest Room", icon: "mdi:bed-outline", floor_id: "upstairs" },
  };

  const devices: Record<string, DeviceEntry> = {
    dev_global: { id: "dev_global", name: "Bermuda Global", area_id: null },
    dev_watch: { id: "dev_watch", name: "Drew's Apple Watch BLE", area_id: null },
    dev_ipad: { id: "dev_ipad", name: "Drew's iPad BLE", area_id: null },
    dev_iphone: { id: "dev_iphone", name: "Drew's iPhone BLE", area_id: null },
    dev_bedroom_occ: { id: "dev_bedroom_occ", name: "Bedroom Presence", area_id: "bedroom" },
    dev_office_occ: { id: "dev_office_occ", name: "Office Motion", area_id: "office_of_drew" },
    dev_office_occ_2: { id: "dev_office_occ_2", name: "Office Chair", area_id: "office_of_drew" },
  };

  const entries: RegistryEntry[] = [
    // Bermuda Global diagnostic sensors
    {
      entity_id: "sensor.bermuda_global_total_proxy_count",
      platform: "bermuda",
      unique_id: "BERMUDA_GLOBAL_PROXY_COUNT",
      device_id: "dev_global",
      entity_category: "diagnostic",
    },
    {
      entity_id: "sensor.bermuda_global_visible_device_count",
      platform: "bermuda",
      unique_id: "BERMUDA_GLOBAL_VISIBLE_DEVICE_COUNT",
      device_id: "dev_global",
      entity_category: "diagnostic",
    },
    // Drew's Apple Watch BLE -> Master Bedroom
    {
      entity_id: "sensor.drew_s_apple_watch_ble_area",
      platform: "bermuda",
      unique_id: "watch_hash",
      device_id: "dev_watch",
    },
    {
      entity_id: "sensor.drew_s_apple_watch_ble_floor",
      platform: "bermuda",
      unique_id: "watch_hash_floor",
      device_id: "dev_watch",
    },
    {
      entity_id: "sensor.drew_s_apple_watch_ble_distance",
      platform: "bermuda",
      unique_id: "watch_hash_range",
      device_id: "dev_watch",
    },
    {
      entity_id: "sensor.drew_s_apple_watch_ble_area_last_seen",
      platform: "bermuda",
      unique_id: "watch_hash_area_last_seen",
      device_id: "dev_watch",
    },
    {
      entity_id: "sensor.drew_s_apple_watch_ble_distance_to_sleepydoot",
      platform: "bermuda",
      unique_id: "watch_hash_scanner_range",
      device_id: "dev_watch",
      disabled_by: "integration",
    },
    {
      entity_id: "device_tracker.drew_s_apple_watch_ble_bermuda_tracker",
      platform: "bermuda",
      unique_id: "watch_hash",
      device_id: "dev_watch",
      entity_category: "diagnostic",
    },
    {
      entity_id: "number.drew_s_apple_watch_ble_calibration_ref_power",
      platform: "bermuda",
      unique_id: "watch_hash_ref_power",
      device_id: "dev_watch",
      entity_category: "config",
    },
    // Drew's iPad BLE -> Master Bedroom
    {
      entity_id: "sensor.drew_s_ipad_ble_area",
      platform: "bermuda",
      unique_id: "ipad_hash",
      device_id: "dev_ipad",
    },
    {
      entity_id: "sensor.drew_s_ipad_ble_floor",
      platform: "bermuda",
      unique_id: "ipad_hash_floor",
      device_id: "dev_ipad",
    },
    {
      entity_id: "sensor.drew_s_ipad_ble_distance",
      platform: "bermuda",
      unique_id: "ipad_hash_range",
      device_id: "dev_ipad",
    },
    {
      entity_id: "device_tracker.drew_s_ipad_ble_bermuda_tracker",
      platform: "bermuda",
      unique_id: "ipad_hash",
      device_id: "dev_ipad",
      entity_category: "diagnostic",
    },
    // Drew's iPhone BLE -> Master Bedroom
    {
      entity_id: "sensor.drew_s_iphone_ble_area",
      platform: "bermuda",
      unique_id: "iphone_hash",
      device_id: "dev_iphone",
    },
    {
      entity_id: "sensor.drew_s_iphone_ble_floor",
      platform: "bermuda",
      unique_id: "iphone_hash_floor",
      device_id: "dev_iphone",
    },
    {
      entity_id: "sensor.drew_s_iphone_ble_distance",
      platform: "bermuda",
      unique_id: "iphone_hash_range",
      device_id: "dev_iphone",
    },
    {
      entity_id: "device_tracker.drew_s_iphone_ble_bermuda_tracker",
      platform: "bermuda",
      unique_id: "iphone_hash",
      device_id: "dev_iphone",
      entity_category: "diagnostic",
    },
    // Non-Bermuda mobile_app tracker (must never be picked up as Bermuda)
    {
      entity_id: "device_tracker.andrew_reutters_iphone",
      platform: "mobile_app",
      entity_category: "diagnostic",
    },
    // Bedroom occupancy sensor (currently ON)
    {
      entity_id: "binary_sensor.bedroom_occupancy",
      platform: "esphome",
      device_id: "dev_bedroom_occ",
      device_class: "occupancy",
    },
    // Man Cave occupancy sensors (currently OFF)
    {
      entity_id: "binary_sensor.office_motion",
      platform: "zha",
      device_id: "dev_office_occ",
      device_class: "motion",
    },
    {
      entity_id: "binary_sensor.office_chair",
      platform: "esphome",
      device_id: "dev_office_occ_2",
      device_class: "occupancy",
    },
    // Kitchen light (no occupancy sensors)
    {
      entity_id: "light.kitchen_pendant",
      platform: "hue",
      area_id: "kitchen",
    },
  ];

  const states: Record<string, EntityState> = {
    "sensor.bermuda_global_total_proxy_count": makeState("sensor.bermuda_global_total_proxy_count", "3", {
      state_class: "measurement",
      device_class: BERMUDA_DEVICE_CLASS,
      friendly_name: "Bermuda Global Total proxy count",
    }),
    "sensor.bermuda_global_visible_device_count": makeState("sensor.bermuda_global_visible_device_count", "33", {
      state_class: "measurement",
      device_class: BERMUDA_DEVICE_CLASS,
      friendly_name: "Bermuda Global Visible device count",
    }),
    "sensor.drew_s_apple_watch_ble_area": makeState("sensor.drew_s_apple_watch_ble_area", "Master Bedroom", {
      area_id: "bedroom",
      area_name: "Master Bedroom",
      floor_id: "upstairs",
      floor_name: "Upstairs",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:bed",
      friendly_name: "Drew's Apple Watch BLE Area",
    }),
    "sensor.drew_s_apple_watch_ble_floor": makeState("sensor.drew_s_apple_watch_ble_floor", "Upstairs", {
      area_id: "bedroom",
      area_name: "Master Bedroom",
      floor_id: "upstairs",
      floor_name: "Upstairs",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:stairs-up",
      friendly_name: "Drew's Apple Watch BLE Floor",
    }),
    "sensor.drew_s_apple_watch_ble_distance": makeState("sensor.drew_s_apple_watch_ble_distance", "4.249", {
      state_class: "measurement",
      unit_of_measurement: "ft",
      device_class: "distance",
      friendly_name: "Drew's Apple Watch BLE Distance",
    }),
    "sensor.drew_s_apple_watch_ble_area_last_seen": makeState(
      "sensor.drew_s_apple_watch_ble_area_last_seen",
      "Master Bedroom",
      {
        area_id: "bedroom",
        area_name: "Master Bedroom",
        device_class: BERMUDA_DEVICE_CLASS,
        friendly_name: "Drew's Apple Watch BLE Area Last Seen",
      },
    ),
    "device_tracker.drew_s_apple_watch_ble_bermuda_tracker": makeState(
      "device_tracker.drew_s_apple_watch_ble_bermuda_tracker",
      "home",
      {
        source_type: "bluetooth_le",
        scanner: "Sleepydoot",
        area: "Master Bedroom",
        icon: "mdi:bluetooth-connect",
        friendly_name: "Drew's Apple Watch BLE Bermuda Tracker",
      },
    ),
    "number.drew_s_apple_watch_ble_calibration_ref_power": makeState(
      "number.drew_s_apple_watch_ble_calibration_ref_power",
      "0",
      { unit_of_measurement: "dBm" },
    ),
    "sensor.drew_s_ipad_ble_area": makeState("sensor.drew_s_ipad_ble_area", "Master Bedroom", {
      area_id: "bedroom",
      area_name: "Master Bedroom",
      floor_id: "upstairs",
      floor_name: "Upstairs",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:bed",
      friendly_name: "Drew's iPad BLE Area",
    }),
    "sensor.drew_s_ipad_ble_floor": makeState("sensor.drew_s_ipad_ble_floor", "Upstairs", {
      area_id: "bedroom",
      area_name: "Master Bedroom",
      floor_id: "upstairs",
      floor_name: "Upstairs",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:stairs-up",
      friendly_name: "Drew's iPad BLE Floor",
    }),
    "sensor.drew_s_ipad_ble_distance": makeState("sensor.drew_s_ipad_ble_distance", "16.4041994750656", {
      state_class: "measurement",
      unit_of_measurement: "ft",
      device_class: "distance",
      friendly_name: "Drew's iPad BLE Distance",
    }),
    "device_tracker.drew_s_ipad_ble_bermuda_tracker": makeState(
      "device_tracker.drew_s_ipad_ble_bermuda_tracker",
      "home",
      {
        source_type: "bluetooth_le",
        scanner: "Sleepydoot",
        area: "Master Bedroom",
        icon: "mdi:bluetooth-connect",
        friendly_name: "Drew's iPad BLE Bermuda Tracker",
      },
    ),
    "sensor.drew_s_iphone_ble_area": makeState("sensor.drew_s_iphone_ble_area", "Master Bedroom", {
      area_id: "bedroom",
      area_name: "Master Bedroom",
      floor_id: "upstairs",
      floor_name: "Upstairs",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:bed",
      friendly_name: "Drew's iPhone BLE Area",
    }),
    "sensor.drew_s_iphone_ble_floor": makeState("sensor.drew_s_iphone_ble_floor", "Upstairs", {
      area_id: "bedroom",
      area_name: "Master Bedroom",
      floor_id: "upstairs",
      floor_name: "Upstairs",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:stairs-up",
      friendly_name: "Drew's iPhone BLE Floor",
    }),
    "sensor.drew_s_iphone_ble_distance": makeState("sensor.drew_s_iphone_ble_distance", "22.3097112860892", {
      state_class: "measurement",
      unit_of_measurement: "ft",
      device_class: "distance",
      friendly_name: "Drew's iPhone BLE Distance",
    }),
    "device_tracker.drew_s_iphone_ble_bermuda_tracker": makeState(
      "device_tracker.drew_s_iphone_ble_bermuda_tracker",
      "home",
      {
        source_type: "bluetooth_le",
        scanner: "Sleepydoot",
        area: "Master Bedroom",
        icon: "mdi:bluetooth-connect",
        friendly_name: "Drew's iPhone BLE Bermuda Tracker",
      },
    ),
    "device_tracker.andrew_reutters_iphone": makeState("device_tracker.andrew_reutters_iphone", "home", {
      source_type: "gps",
      friendly_name: "Andrew's iPhone",
    }),
    "binary_sensor.bedroom_occupancy": makeState(
      "binary_sensor.bedroom_occupancy",
      "on",
      { device_class: "occupancy", friendly_name: "Master Bedroom Presence" },
      "2026-12-02T06:00:00Z",
    ),
    "binary_sensor.office_motion": makeState(
      "binary_sensor.office_motion",
      "off",
      { device_class: "motion", friendly_name: "Man Cave Motion" },
      "2026-12-02T05:55:00Z",
    ),
    "binary_sensor.office_chair": makeState(
      "binary_sensor.office_chair",
      "off",
      { device_class: "occupancy", friendly_name: "Man Cave Chair" },
      "2026-12-02T05:50:00Z",
    ),
    "light.kitchen_pendant": makeState("light.kitchen_pendant", "on", { friendly_name: "Kitchen Pendant" }),
  };

  return {
    areas,
    devices,
    entities: Object.fromEntries(entries.map((entry) => [entry.entity_id, entry])),
    states,
    user: { id: "user_1", is_admin: true },
  };
}

describe("Bermuda integration detection", () => {
  it("detects Bermuda via entity platform, custom device_class, or bermuda tracker attributes", () => {
    assert.equal(hasBermudaIntegration(bermudaHomeHass()), true);
    assert.equal(
      hasBermudaIntegration({
        states: {
          "sensor.watch_area": makeState("sensor.watch_area", "Kitchen", {
            device_class: BERMUDA_DEVICE_CLASS,
            area_id: "kitchen",
          }),
        },
      }),
      true,
    );
    assert.equal(
      hasBermudaIntegration({
        states: {
          "device_tracker.watch_bermuda_tracker": makeState("device_tracker.watch_bermuda_tracker", "home", {
            source_type: "bluetooth_le",
            area: "Kitchen",
          }),
        },
      }),
      true,
    );
  });

  it("returns false and produces zero Bermuda entries when Bermuda is not installed", () => {
    const plainHass: ClassifierHass = {
      areas: { bedroom: { area_id: "bedroom", name: "Master Bedroom", icon: "mdi:bed" } },
      entities: {
        "light.bedroom_lamp": { entity_id: "light.bedroom_lamp", area_id: "bedroom", platform: "hue" },
        "device_tracker.andrew_iphone": { entity_id: "device_tracker.andrew_iphone", platform: "mobile_app" },
        "sensor.room_area_template": { entity_id: "sensor.room_area_template", platform: "template" },
      },
      states: {
        "light.bedroom_lamp": makeState("light.bedroom_lamp", "on", { friendly_name: "Lamp" }),
        "device_tracker.andrew_iphone": makeState("device_tracker.andrew_iphone", "home", {
          friendly_name: "Andrew's iPhone",
        }),
        "sensor.room_area_template": makeState("sensor.room_area_template", "Master Bedroom", {
          friendly_name: "Room Area",
        }),
      },
    };
    assert.equal(hasBermudaIntegration(plainHass), false);
    assert.deepEqual(collectBermudaForArea(plainHass, "bedroom"), []);
    const sections = classifyArea(plainHass, "bedroom");
    assert.equal(sections.bermuda, undefined);
    const btn = buildButtonConfig({
      areaId: "bedroom",
      name: "Master Bedroom",
      icon: "mdi:bed",
      sections,
      states: plainHass.states,
    });
    assert.equal(String(btn.styles).includes("area-card-bermuda-pill"), false);
    assert.equal(isBermudaEntity({ entity_id: "device_tracker.andrew_iphone", platform: "mobile_app" }), false);
  });
});

describe("Bermuda room matching, naming, icons, and deduplication", () => {
  it("collects Watch, iPad, and iPhone in Master Bedroom without duplicating floor/tracker/global entities", () => {
    const hass = bermudaHomeHass();
    const located = collectBermudaForArea(hass, "bedroom");
    assert.deepEqual(located, [
      {
        entityId: "sensor.drew_s_apple_watch_ble_area",
        distanceEntityId: "sensor.drew_s_apple_watch_ble_distance",
        trackerEntityId: "device_tracker.drew_s_apple_watch_ble_bermuda_tracker",
        deviceId: "dev_watch",
        name: "Drew's Apple Watch",
        icon: "mdi:watch",
      },
      {
        entityId: "sensor.drew_s_ipad_ble_area",
        distanceEntityId: "sensor.drew_s_ipad_ble_distance",
        trackerEntityId: "device_tracker.drew_s_ipad_ble_bermuda_tracker",
        deviceId: "dev_ipad",
        name: "Drew's iPad",
        icon: "mdi:tablet",
      },
      {
        entityId: "sensor.drew_s_iphone_ble_area",
        distanceEntityId: "sensor.drew_s_iphone_ble_distance",
        trackerEntityId: "device_tracker.drew_s_iphone_ble_bermuda_tracker",
        deviceId: "dev_iphone",
        name: "Drew's iPhone",
        icon: "mdi:cellphone",
      },
    ]);
    assert.deepEqual(collectBermudaForArea(hass, "kitchen"), []);
    assert.deepEqual(collectBermudaForArea(hass, "office_of_drew"), []);
  });

  it("disambiguates duplicate area names using area_id and falls back to area_name, tracker area, or sensor state", () => {
    const hass: ClassifierHass = {
      areas: {
        living_room: { area_id: "living_room", name: "Living Room", icon: "mdi:sofa" },
        cabin_living_room: { area_id: "cabin_living_room", name: "Living Room", icon: "mdi:sofa" },
        study: { area_id: "study", name: "Study", icon: "mdi:book" },
      },
      devices: {
        dev_cabin_watch: { id: "dev_cabin_watch", name: "Cabin Watch BLE" },
        dev_name_only: { id: "dev_name_only", name: "Work MacBook BLE" },
        dev_tracker_only: { id: "dev_tracker_only", name: "House Keys" },
        dev_state_only: { id: "dev_state_only", name: "AirPods Pro" },
      },
      entities: {
        "sensor.cabin_watch_area": { entity_id: "sensor.cabin_watch_area", platform: "bermuda", device_id: "dev_cabin_watch" },
        "sensor.work_macbook_area": { entity_id: "sensor.work_macbook_area", platform: "bermuda", device_id: "dev_name_only" },
        "device_tracker.house_keys_bermuda_tracker": {
          entity_id: "device_tracker.house_keys_bermuda_tracker",
          platform: "bermuda",
          device_id: "dev_tracker_only",
          entity_category: "diagnostic",
        },
        "sensor.airpods_pro_area": { entity_id: "sensor.airpods_pro_area", platform: "bermuda", device_id: "dev_state_only" },
      },
      states: {
        "sensor.cabin_watch_area": makeState("sensor.cabin_watch_area", "Living Room", {
          area_id: "cabin_living_room",
          area_name: "Living Room",
          device_class: BERMUDA_DEVICE_CLASS,
        }),
        "sensor.work_macbook_area": makeState("sensor.work_macbook_area", "Study", {
          area_name: "study",
          device_class: BERMUDA_DEVICE_CLASS,
        }),
        "device_tracker.house_keys_bermuda_tracker": makeState("device_tracker.house_keys_bermuda_tracker", "home", {
          source_type: "bluetooth_le",
          area: "Study",
        }),
        "sensor.airpods_pro_area": makeState("sensor.airpods_pro_area", "Study", {
          device_class: BERMUDA_DEVICE_CLASS,
        }),
      },
    };

    // area_id prevents Cabin Watch from appearing in main house Living Room
    assert.deepEqual(collectBermudaForArea(hass, "living_room"), []);
    assert.deepEqual(
      collectBermudaForArea(hass, "cabin_living_room").map((item) => item.name),
      ["Cabin Watch"],
    );

    const studyItems = collectBermudaForArea(hass, "study");
    assert.deepEqual(
      studyItems.map((item) => ({ name: item.name, icon: item.icon, entityId: item.entityId })),
      [
        { name: "AirPods Pro", icon: "mdi:headphones", entityId: "sensor.airpods_pro_area" },
        { name: "House Keys", icon: "mdi:key-variant", entityId: "device_tracker.house_keys_bermuda_tracker" },
        { name: "Work MacBook", icon: "mdi:laptop", entityId: "sensor.work_macbook_area" },
      ],
    );
  });

  it("ignores unknown, unavailable, away/not_home, hidden, disabled, and renamed floor sensors", () => {
    const hass: ClassifierHass = {
      areas: { kitchen: { area_id: "kitchen", name: "Kitchen" } },
      entities: {
        "sensor.unknown_watch_area": { entity_id: "sensor.unknown_watch_area", platform: "bermuda" },
        "sensor.unavailable_ipad_area": { entity_id: "sensor.unavailable_ipad_area", platform: "bermuda" },
        "device_tracker.away_phone_bermuda_tracker": {
          entity_id: "device_tracker.away_phone_bermuda_tracker",
          platform: "bermuda",
        },
        "sensor.hidden_watch_area": { entity_id: "sensor.hidden_watch_area", platform: "bermuda", hidden: true },
        "sensor.disabled_ipad_area": {
          entity_id: "sensor.disabled_ipad_area",
          platform: "bermuda",
          disabled_by: "user",
        },
        "sensor.renamed_level": { entity_id: "sensor.renamed_level", platform: "bermuda" },
      },
      states: {
        "sensor.unknown_watch_area": makeState("sensor.unknown_watch_area", "unknown", {
          area_id: "kitchen",
          device_class: BERMUDA_DEVICE_CLASS,
        }),
        "sensor.unavailable_ipad_area": makeState("sensor.unavailable_ipad_area", "unavailable", {
          area_id: "kitchen",
          device_class: BERMUDA_DEVICE_CLASS,
        }),
        "device_tracker.away_phone_bermuda_tracker": makeState("device_tracker.away_phone_bermuda_tracker", "not_home", {
          area: "Kitchen",
          source_type: "bluetooth_le",
        }),
        "sensor.hidden_watch_area": makeState("sensor.hidden_watch_area", "Kitchen", {
          area_id: "kitchen",
          device_class: BERMUDA_DEVICE_CLASS,
        }),
        "sensor.disabled_ipad_area": makeState("sensor.disabled_ipad_area", "Kitchen", {
          area_id: "kitchen",
          device_class: BERMUDA_DEVICE_CLASS,
        }),
        "sensor.renamed_level": makeState("sensor.renamed_level", "Downstairs", {
          area_id: "kitchen",
          area_name: "Kitchen",
          floor_name: "Downstairs",
          device_class: BERMUDA_DEVICE_CLASS,
          friendly_name: "Watch Floor",
        }),
      },
    };
    assert.deepEqual(collectBermudaForArea(hass, "kitchen"), []);
  });

  it("cleans names, picks semantic icons over room icons, and formats distances", () => {
    assert.equal(
      bermudaDeviceName("sensor.drew_s_apple_watch_ble_area", undefined, {
        id: "d1",
        name: "Drew's Apple Watch BLE",
        name_by_user: "Drew's Watch",
      }),
      "Drew's Watch",
    );
    assert.equal(
      bermudaDeviceName(
        "sensor.drew_s_ipad_ble_area",
        makeState("sensor.drew_s_ipad_ble_area", "Master Bedroom", { friendly_name: "Drew's iPad BLE Area" }),
      ),
      "Drew's iPad",
    );
    assert.equal(
      bermudaDeviceName(
        "device_tracker.drew_s_iphone_ble_bermuda_tracker",
        makeState("device_tracker.drew_s_iphone_ble_bermuda_tracker", "home", {
          friendly_name: "Drew's iPhone BLE Bermuda Tracker",
        }),
      ),
      "Drew's iPhone",
    );

    assert.equal(
      bermudaDeviceIcon("Pixel Watch", "sensor.pixel_watch_area", makeState("sensor.pixel_watch_area", "Den", { icon: "mdi:sofa" }), "mdi:sofa"),
      "mdi:watch",
    );
    assert.equal(bermudaDeviceIcon("Galaxy Tab S9", "sensor.galaxy_tab_area"), "mdi:tablet");
    assert.equal(bermudaDeviceIcon("Work iPhone", "sensor.work_iphone_area"), "mdi:cellphone");
    assert.equal(bermudaDeviceIcon("Backpack AirTag", "sensor.backpack_airtag_area"), "mdi:bag-personal");
    assert.equal(bermudaDeviceIcon("Dog Collar", "sensor.dog_collar_area"), "mdi:paw");
    assert.equal(
      bermudaDeviceIcon(
        "Mystery Beacon",
        "sensor.mystery_area",
        makeState("sensor.mystery_area", "Master Bedroom", { icon: "mdi:bed" }),
        "mdi:bed",
      ),
      "mdi:tag-outline",
    );
    assert.equal(
      bermudaDeviceIcon(
        "Unknown Thing",
        "sensor.unknown_thing_area",
        makeState("sensor.unknown_thing_area", "Master Bedroom", { icon: "mdi:bed" }),
        "mdi:bed",
      ),
      "mdi:bluetooth",
    );

    assert.equal(
      formatBermudaDistance(makeState("sensor.d", "16.4041994750656", { unit_of_measurement: "ft" })),
      "16.4 ft",
    );
    assert.equal(formatBermudaDistance(makeState("sensor.d", "unavailable", { unit_of_measurement: "ft" })), null);
    assert.equal(
      formatBermudaDistance(makeState("sensor.d", "3.2", { unit_of_measurement: "m" }), () => "3.2 m"),
      "3.2 m",
    );
  });

  it("does not leak manually area-assigned Bermuda devices into Other Sensors or areaUnavailable", () => {
    const hass = bermudaHomeHass();
    (hass.devices as Record<string, DeviceEntry>).dev_watch.area_id = "kitchen";
    hass.states!["sensor.drew_s_apple_watch_ble_area"] = makeState("sensor.drew_s_apple_watch_ble_area", "unavailable", {
      device_class: BERMUDA_DEVICE_CLASS,
    });
    hass.states!["sensor.drew_s_apple_watch_ble_distance"] = makeState(
      "sensor.drew_s_apple_watch_ble_distance",
      "unavailable",
      { device_class: "distance" },
    );
    const kitchen = classifyArea(hass, "kitchen");
    assert.deepEqual(kitchen.sensors, []);
    assert.equal(kitchen.bermuda, undefined);
    assert.equal(areaUnavailable(hass, "kitchen"), false);
  });
});

describe("Bermuda interaction with occupied badges, popups, tooltips, and config", () => {
  it("coexists cleanly with an active Occupied badge without duplicating occupancy status or tooltips", () => {
    const hass = bermudaHomeHass();
    const view = presentArea(parseAreaConfig({ area: "bedroom" }), hass);

    assert.deepEqual(view.buttonInput.presenceBadge, { text: "Occupied", occupied: true });
    assert.equal(view.sections.bermuda?.length, 3);

    const summary = bermudaBadgeSummary(view.sections.bermuda);
    assert.deepEqual(summary, {
      icons: ["mdi:watch", "mdi:tablet", "mdi:cellphone"],
      overflow: 0,
      count: 3,
      ariaLabel: "Located here: Drew's Apple Watch, Drew's iPad, Drew's iPhone",
    });

    // Occupancy rollup stays strictly binary occupancy (1/1 On, not 4/4 On)
    const occRollup = view.rollups.find((r) => r.id === "occupancy");
    assert.equal(occRollup?.active, 1);
    assert.equal(occRollup?.total, 1);

    // Status section includes both Occupancy 1/1 On and 3 Located chip
    const popupCards = view.popup.cards as Record<string, unknown>[];
    const chipsCard = popupCards.find((card) => Array.isArray(card.chips)) as { chips: Record<string, unknown>[] };
    assert.ok(chipsCard);
    assert.ok(chipsCard.chips.some((chip) => chip.content === "Occupancy 1/1 On"));
    assert.ok(chipsCard.chips.some((chip) => chip.content === "3 Located" && chip.icon === "mdi:bluetooth"));

    // Occupancy popup section has occupancy sensor followed by "Located here" group + 3 Bermuda cards
    const locatedHeadingIdx = popupCards.findIndex(
      (card) => card.type === "custom:area-card-section-title" && card.title === "Located here",
    );
    assert.ok(locatedHeadingIdx > 0);
    const bermudaCards = popupCards.slice(locatedHeadingIdx + 1, locatedHeadingIdx + 4);
    assert.deepEqual(
      bermudaCards.map((card) => ({ entity: card.entity, primary: card.primary, icon: card.icon })),
      [
        { entity: "sensor.drew_s_apple_watch_ble_area", primary: "Drew's Apple Watch", icon: "mdi:watch" },
        { entity: "sensor.drew_s_ipad_ble_area", primary: "Drew's iPad", icon: "mdi:tablet" },
        { entity: "sensor.drew_s_iphone_ble_area", primary: "Drew's iPhone", icon: "mdi:cellphone" },
      ],
    );
    assert.match(String(bermudaCards[1].secondary), /sensor\.drew_s_ipad_ble_distance/);

    // Occupancy pill tooltip does NOT duplicate Bermuda devices (each pill owns its tooltip)
    const occTooltip = sectionTooltipCards("occupancy", {
      sections: view.sections,
      states: view.content.states,
      roomName: view.content.name,
      literalState: true,
      presenceIdentity: { names: ["Drew"], occupied: true },
    });
    assert.ok(occTooltip);
    assert.equal(
      occTooltip.some((card) => card.entity === "sensor.drew_s_apple_watch_ble_area"),
      false,
    );
    assert.equal(
      occTooltip.some((card) => card.icon === "mdi:face-recognition"),
      true,
    );

    // Bermuda pill tooltip shows "Located here" heading + all 3 devices with formatted distances
    const bermudaTooltip = bermudaTooltipCards({
      sections: view.sections,
      states: view.content.states,
      roomName: view.content.name,
      literalState: true,
    });
    assert.ok(bermudaTooltip);
    assert.equal(bermudaTooltip[0].title, "Located here");
    assert.equal(bermudaTooltip[0].icon, "mdi:bluetooth");
    assert.deepEqual(
      bermudaTooltip.slice(1).map((card) => ({ primary: card.primary, secondary: card.secondary })),
      [
        { primary: "Drew's Apple Watch", secondary: "4.2 ft" },
        { primary: "Drew's iPad", secondary: "16.4 ft" },
        { primary: "Drew's iPhone", secondary: "22.3 ft" },
      ],
    );
  });

  it("preserves idle occupancy badge (5m ago) when a device like an iPad sits in an unoccupied room", () => {
    const hass = bermudaHomeHass();
    hass.states!["sensor.drew_s_ipad_ble_area"] = makeState("sensor.drew_s_ipad_ble_area", "Man Cave", {
      area_id: "office_of_drew",
      area_name: "Man Cave",
      device_class: BERMUDA_DEVICE_CLASS,
      icon: "mdi:desk",
    });

    const office = classifyArea(hass, "office_of_drew");
    const now = Date.parse("2026-12-02T06:00:00Z");
    const badge = areaPresenceBadge(office, hass.states!, now);
    assert.deepEqual(badge, { text: "5m ago", occupied: false });
    assert.deepEqual(
      office.bermuda?.map((item) => item.name),
      ["Drew's iPad"],
    );

    // Group suggestions for occupancy must NOT include Bermuda sensors
    const suggestions = computeGroupSuggestions(hass, "office_of_drew", "Man Cave", office);
    const occSuggestion = suggestions.find((s) => s.sectionId === "occupancy");
    assert.ok(occSuggestion);
    assert.deepEqual(occSuggestion.candidateIds, ["binary_sensor.office_chair", "binary_sensor.office_motion"]);
  });

  it("coexists cleanly with light-inferred Occupied? badge in rooms without occupancy sensors", () => {
    const hass = bermudaHomeHass();
    hass.states!["sensor.drew_s_apple_watch_ble_area"] = makeState("sensor.drew_s_apple_watch_ble_area", "Kitchen", {
      area_id: "kitchen",
      area_name: "Kitchen",
      device_class: BERMUDA_DEVICE_CLASS,
    });

    const view = presentArea(parseAreaConfig({ area: "kitchen" }), hass);
    assert.deepEqual(view.buttonInput.presenceBadge, {
      text: "Occupied?",
      occupied: true,
      icon: "mdi:lightbulb",
      source: "lights",
    });
    assert.deepEqual(
      view.sections.bermuda?.map((item) => ({ name: item.name, icon: item.icon })),
      [{ name: "Drew's Apple Watch", icon: "mdi:watch" }],
    );
  });

  it("shows Bermuda pill and popup section without fabricating an Occupied badge when a room has no sensors or lights", () => {
    const hass = bermudaHomeHass();
    hass.states!["sensor.drew_s_ipad_ble_area"] = makeState("sensor.drew_s_ipad_ble_area", "Guest Room", {
      area_id: "guest_room",
      area_name: "Guest Room",
      device_class: BERMUDA_DEVICE_CLASS,
    });

    const view = presentArea(parseAreaConfig({ area: "guest_room" }), hass);
    assert.equal(view.buttonInput.presenceBadge, null);
    assert.equal(view.sections.bermuda?.length, 1);
    assert.match(String(view.button.styles), /\.area-card-name-row/);
    assert.match(String(view.button.styles), /\.area-card-bermuda-pill/);

    // Floor hiding keeps occupancy unhidden while floor presence stays accurate
    assert.equal(sectionHasEntities("occupancy", view.sections), true);
    assert.deepEqual(floorPresenceInfo([view.sections], hass.states!), {
      hasSensors: false,
      occupied: false,
      lastChangedMs: null,
    });

    const popupCards = buildPopupCards(view.sections, view.content.states, view.content.name, new Set(), {
      literalState: true,
    });
    assert.ok(popupCards.some((card) => card.title === "Occupancy"));
    assert.ok(popupCards.some((card) => card.title === "Located here"));
    assert.ok(popupCards.some((card) => card.entity === "sensor.drew_s_ipad_ble_area"));
  });

  it("caps collapsed badge icons with overflow count when more than 4 devices are in a room", () => {
    const items = [
      { entityId: "sensor.a", name: "Watch", icon: "mdi:watch" },
      { entityId: "sensor.b", name: "iPad", icon: "mdi:tablet" },
      { entityId: "sensor.c", name: "iPhone", icon: "mdi:cellphone" },
      { entityId: "sensor.d", name: "MacBook", icon: "mdi:laptop" },
      { entityId: "sensor.e", name: "AirPods", icon: "mdi:headphones" },
    ];
    assert.deepEqual(bermudaBadgeSummary(items), {
      icons: ["mdi:watch", "mdi:tablet", "mdi:cellphone"],
      overflow: 2,
      count: 5,
      ariaLabel: "Located here: Watch, iPad, iPhone, MacBook, AirPods",
    });
    assert.equal(bermudaBadgeSummary([]), null);
  });

  it("respects hide_sections: ['occupancy'] and show_bermuda: false config", () => {
    const hass = bermudaHomeHass();

    const hiddenOcc = presentArea(parseAreaConfig({ area: "bedroom", hide_sections: ["occupancy"] }), hass);
    assert.equal(hiddenOcc.buttonInput.presenceBadge, null);
    assert.equal(hiddenOcc.sections.bermuda, undefined);
    assert.equal(sectionHasEntities("occupancy", hiddenOcc.sections), false);

    const optOut = presentArea(parseAreaConfig({ area: "bedroom", show_bermuda: false }), hass);
    assert.deepEqual(optOut.buttonInput.presenceBadge, { text: "Occupied", occupied: true });
    assert.equal(optOut.sections.bermuda, undefined);
    const optOutPopup = optOut.popup.cards as Record<string, unknown>[];
    assert.equal(
      optOutPopup.some((card) => card.title === "Located here"),
      false,
    );

    assert.throws(() => parseAreaConfig({ area: "bedroom", show_bermuda: "false" }), /show_bermuda must be a boolean/);

    const stripped = withoutSections(classifyArea(hass, "bedroom"), ["occupancy"]);
    assert.equal(stripped.bermuda, undefined);
    assert.deepEqual(stripped.occupancy, []);
    assert.equal(sectionRollups(stripped, hass.states!).some((r) => r.id === "occupancy"), false);
  });

  it("supports independent entity ordering for bermuda devices without disturbing occupancy order", () => {
    const hass = bermudaHomeHass();
    const sections = classifyArea(hass, "bedroom");
    const scopes = entityScopeMap(sections);
    assert.equal(scopes.get("binary_sensor.bedroom_occupancy"), "occupancy");
    assert.equal(scopes.get("sensor.drew_s_apple_watch_ble_area"), "bermuda");
    assert.equal(scopes.get("sensor.drew_s_iphone_ble_area"), "bermuda");

    const reordered = applyEntityOrderToSections(sections, {
      bermuda: ["sensor.drew_s_iphone_ble_area", "sensor.drew_s_ipad_ble_area", "sensor.drew_s_apple_watch_ble_area"],
    });
    assert.deepEqual(
      reordered.bermuda?.map((item) => item.entityId),
      ["sensor.drew_s_iphone_ble_area", "sensor.drew_s_ipad_ble_area", "sensor.drew_s_apple_watch_ble_area"],
    );
  });
});
