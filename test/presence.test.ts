import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  areaPresenceBadge,
  areaPresenceInfo,
  areaSortPresenceInfo,
  comparePresence,
  floorPresenceInfo,
  floorSortPresenceInfo,
  formatPresenceBadge,
} from "../src/presence";
import type { AreaSections, EntityState } from "../src/sections";

const NOW = Date.parse("2026-11-18T12:00:00Z");

function sensor(state: string, lastUpdatedIso?: string): EntityState {
  return {
    state,
    attributes: {},
    ...(lastUpdatedIso ? { last_updated: lastUpdatedIso } : {}),
  };
}

describe("areaPresenceInfo", () => {
  it("returns hasSensors false when occupancyItems is empty", () => {
    assert.deepEqual(areaPresenceInfo([], {}), {
      hasSensors: false,
      occupied: false,
      lastChangedMs: null,
    });
  });

  it("detects occupied state and latest timestamp across occupancy sensors", () => {
    const info = areaPresenceInfo(
      [{ entityId: "binary_sensor.motion_1" }, { entityId: "binary_sensor.motion_2" }],
      {
        "binary_sensor.motion_1": sensor("off", "2026-11-18T11:50:00Z"),
        "binary_sensor.motion_2": sensor("on", "2026-11-18T11:55:00Z"),
      },
    );
    assert.deepEqual(info, {
      hasSensors: true,
      occupied: true,
      lastChangedMs: Date.parse("2026-11-18T11:55:00Z"),
    });
  });

  it("returns unoccupied with latest timestamp when all sensors are off", () => {
    const info = areaPresenceInfo([{ entityId: "binary_sensor.motion_1" }], {
      "binary_sensor.motion_1": sensor("off", "2026-11-18T11:55:00Z"),
    });
    assert.deepEqual(info, {
      hasSensors: true,
      occupied: false,
      lastChangedMs: Date.parse("2026-11-18T11:55:00Z"),
    });
  });
});

describe("formatPresenceBadge", () => {
  it("returns null when no sensors", () => {
    assert.equal(formatPresenceBadge({ hasSensors: false, occupied: false, lastChangedMs: null }, NOW), null);
  });

  it("returns Clear when sensors exist without a timestamp while idle", () => {
    assert.deepEqual(
      formatPresenceBadge({ hasSensors: true, occupied: false, lastChangedMs: null }, NOW),
      { text: "Clear", occupied: false },
    );
  });

  it("returns Occupied when occupied", () => {
    assert.deepEqual(
      formatPresenceBadge({ hasSensors: true, occupied: true, lastChangedMs: null }, NOW),
      { text: "Occupied", occupied: true },
    );
  });

  it("formats relative idle durations", () => {
    assert.deepEqual(
      formatPresenceBadge({ hasSensors: true, occupied: false, lastChangedMs: NOW - 25_000 }, NOW),
      { text: "Just now", occupied: false },
    );
    assert.deepEqual(
      formatPresenceBadge({ hasSensors: true, occupied: false, lastChangedMs: NOW - 5 * 60_000 }, NOW),
      { text: "5m ago", occupied: false },
    );
    assert.deepEqual(
      formatPresenceBadge({ hasSensors: true, occupied: false, lastChangedMs: NOW - 2 * 3_600_000 }, NOW),
      { text: "2h ago", occupied: false },
    );
    assert.deepEqual(
      formatPresenceBadge({ hasSensors: true, occupied: false, lastChangedMs: NOW - 3 * 86_400_000 }, NOW),
      { text: "3d ago", occupied: false },
    );
  });
});

describe("comparePresence", () => {
  it("orders occupied first, then lastChangedMs descending, and 0 on tie", () => {
    const occRecent = { hasSensors: true, occupied: true, lastChangedMs: 200 };
    const occOlder = { hasSensors: true, occupied: true, lastChangedMs: 100 };
    const idleRecent = { hasSensors: true, occupied: false, lastChangedMs: 300 };
    const idleOlder = { hasSensors: true, occupied: false, lastChangedMs: 50 };
    const idleNone = { hasSensors: false, occupied: false, lastChangedMs: null };

    assert.ok(comparePresence(occOlder, idleRecent) < 0);
    assert.ok(comparePresence(idleRecent, occOlder) > 0);
    assert.ok(comparePresence(occRecent, occOlder) < 0);
    assert.ok(comparePresence(idleRecent, idleOlder) < 0);
    assert.ok(comparePresence(idleOlder, idleNone) < 0);
    assert.equal(comparePresence(idleNone, { ...idleNone }), 0);
    assert.equal(comparePresence(occRecent, { ...occRecent }), 0);
  });
});

function emptyArea(): AreaSections {
  return {
    climate: [],
    lights: [],
    lightLeds: {},
    mediaPlayers: [],
    cameras: [],
    switches: [],
    occupancy: [],
    openings: [],
    satellites: [],
    helpers: [],
    selects: [],
    automations: [],
    sensors: [],
    locks: [],
    alarms: [],
    vacuums: [],
    buttons: [],
    scenes: [],
    scripts: [],
  };
}

describe("floorPresenceInfo", () => {
  it("aggregates occupancy sensors across areas on a floor", () => {
    const areaA = { ...emptyArea(), occupancy: [{ entityId: "binary_sensor.a_motion" }] };
    const areaB = { ...emptyArea(), occupancy: [{ entityId: "binary_sensor.b_motion" }] };
    const info = floorPresenceInfo([areaA, areaB], {
      "binary_sensor.a_motion": sensor("off", "2026-11-18T11:50:00Z"),
      "binary_sensor.b_motion": sensor("on", "2026-11-18T11:55:00Z"),
    });
    assert.deepEqual(info, {
      hasSensors: true,
      occupied: true,
      lastChangedMs: Date.parse("2026-11-18T11:55:00Z"),
    });
  });

  it("returns Clear via formatPresenceBadge when floor sensors have no timestamp", () => {
    const areaA = { ...emptyArea(), occupancy: [{ entityId: "binary_sensor.a_motion" }] };
    const info = floorPresenceInfo([areaA], {
      "binary_sensor.a_motion": sensor("off"),
    });
    assert.deepEqual(formatPresenceBadge(info, NOW), { text: "Clear", occupied: false });
  });

  it("returns hasSensors false when no area on the floor has occupancy sensors", () => {
    const info = floorPresenceInfo([emptyArea(), emptyArea()], {});
    assert.deepEqual(info, {
      hasSensors: false,
      occupied: false,
      lastChangedMs: null,
    });
    assert.equal(formatPresenceBadge(info, NOW), null);
  });
});

describe("areaSortPresenceInfo", () => {
  it("uses occupancy sensors and ignores lights when occupancy sensors exist", () => {
    const sections = {
      occupancy: [{ entityId: "binary_sensor.office_occ" }],
      lights: ["light.office_lamp"],
    };
    const info = areaSortPresenceInfo(sections, {
      "binary_sensor.office_occ": sensor("off", "2026-11-18T11:00:00Z"),
      "light.office_lamp": sensor("on", "2026-11-18T11:55:00Z"),
    });
    assert.deepEqual(info, {
      hasSensors: true,
      occupied: false,
      lastChangedMs: Date.parse("2026-11-18T11:00:00Z"),
    });
  });

  it("falls back to lights when the room has no occupancy sensors", () => {
    const sections = {
      occupancy: [],
      lights: ["light.pantry_1", "light.pantry_2"],
    };
    const onInfo = areaSortPresenceInfo(sections, {
      "light.pantry_1": sensor("off", "2026-11-18T11:40:00Z"),
      "light.pantry_2": sensor("on", "2026-11-18T11:50:00Z"),
    });
    assert.deepEqual(onInfo, {
      hasSensors: true,
      occupied: true,
      lastChangedMs: Date.parse("2026-11-18T11:50:00Z"),
    });

    const offInfo = areaSortPresenceInfo(sections, {
      "light.pantry_1": sensor("off", "2026-11-18T11:40:00Z"),
      "light.pantry_2": sensor("off", "2026-11-18T11:52:00Z"),
    });
    assert.deepEqual(offInfo, {
      hasSensors: true,
      occupied: false,
      lastChangedMs: Date.parse("2026-11-18T11:52:00Z"),
    });
  });

  it("prefers last_changed over last_updated for lights and ignores unavailable/unknown lights", () => {
    const sections = {
      occupancy: [],
      lights: ["light.closet", "light.broken"],
    };
    const info = areaSortPresenceInfo(sections, {
      "light.closet": {
        state: "off",
        attributes: {},
        last_changed: "2026-11-18T11:10:00Z",
        last_updated: "2026-11-18T11:59:00Z",
      } as EntityState,
      "light.broken": sensor("unavailable", "2026-11-18T12:00:00Z"),
    });
    assert.deepEqual(info, {
      hasSensors: true,
      occupied: false,
      lastChangedMs: Date.parse("2026-11-18T11:10:00Z"),
    });

    const onlyUnknown = areaSortPresenceInfo(
      { occupancy: [], lights: ["light.broken"] },
      { "light.broken": sensor("unknown", "2026-11-18T12:00:00Z") },
    );
    assert.deepEqual(onlyUnknown, {
      hasSensors: false,
      occupied: false,
      lastChangedMs: null,
    });
  });
});

describe("floorSortPresenceInfo", () => {
  it("uses occupancy for rooms with sensors and lights for rooms without sensors", () => {
    const sensorRoom = {
      occupancy: [{ entityId: "binary_sensor.den_occ" }],
      lights: ["light.den"],
    };
    const lightOnlyRoom = {
      occupancy: [],
      lights: ["light.pantry"],
    };
    const info = floorSortPresenceInfo([sensorRoom, lightOnlyRoom], {
      "binary_sensor.den_occ": sensor("off", "2026-11-18T11:00:00Z"),
      "light.den": sensor("on", "2026-11-18T11:59:00Z"),
      "light.pantry": sensor("off", "2026-11-18T11:30:00Z"),
    });
    assert.deepEqual(info, {
      hasSensors: true,
      occupied: false,
      lastChangedMs: Date.parse("2026-11-18T11:30:00Z"),
    });
  });
});

describe("areaPresenceBadge", () => {
  it("shows Occupied? with a lightbulb when a room without occupancy sensors has a light on", () => {
    const badge = areaPresenceBadge(
      { occupancy: [], lights: ["light.dining"] },
      { "light.dining": sensor("on", "2026-11-18T11:50:00Z") },
      NOW,
    );
    assert.deepEqual(badge, {
      text: "Occupied?",
      occupied: true,
      icon: "mdi:lightbulb",
      source: "lights",
    });
  });

  it("returns null when a room without occupancy sensors has only off or unavailable lights", () => {
    assert.equal(
      areaPresenceBadge(
        { occupancy: [], lights: ["light.dining", "light.broken"] },
        {
          "light.dining": sensor("off", "2026-11-18T11:50:00Z"),
          "light.broken": sensor("unavailable", "2026-11-18T11:55:00Z"),
        },
        NOW,
      ),
      null,
    );
  });

  it("uses occupancy sensors and does not show lightbulb badge when occupancy sensors exist", () => {
    const badge = areaPresenceBadge(
      { occupancy: [{ entityId: "binary_sensor.den_occ" }], lights: ["light.den"] },
      {
        "binary_sensor.den_occ": sensor("off", "2026-11-18T11:55:00Z"),
        "light.den": sensor("on", "2026-11-18T11:59:00Z"),
      },
      NOW,
    );
    assert.deepEqual(badge, { text: "5m ago", occupied: false });
  });
});
