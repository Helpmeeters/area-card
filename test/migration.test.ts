import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  INSTANCE_MIGRATIONS_KEY,
  planDashboardMigration,
} from "../scripts/migrate-instance-state.mjs";

describe("migrate-instance-state planner", () => {
  const floors = [
    { floor_id: "downstairs", name: "Downstairs" },
    { floor_id: "upstairs", name: "Upstairs" },
  ];
  const areas = [
    { area_id: "kitchen", floor_id: "downstairs", name: "Kitchen" },
    { area_id: "office", floor_id: "downstairs", name: "Office" },
    { area_id: "bedroom", floor_id: "upstairs", name: "Bedroom" },
    { area_id: "garage", floor_id: null, name: "Garage" },
  ];

  it("assigns deterministic instance_ids on Wonderwood floor-cards and migrates legacy keys", () => {
    const lovelaceConfig = {
      title: "Wonderwood",
      views: [
        {
          path: "home",
          sections: [
            {
              type: "grid",
              cards: [
                { type: "custom:floor-card", floor: "downstairs" },
                { type: "custom:floor-card", floor: "upstairs" },
                { type: "custom:area-card", area: "garage" },
                { type: "custom:area-card", demo: true },
              ],
            },
          ],
        },
      ],
    };

    const userData = {
      "area-card-floor-expanded:downstairs": false,
      "area-card-floor-collapsed-areas:downstairs": 2,
      "area-card-floor-sort-presence:upstairs": false,
      "area-card-pinned:kitchen": ["light.kitchen", { id: "camera.kitchen", mode: "background" }],
      "area-card-battery:office": "yellow",
      "area-card-order:office": { lights: ["light.desk", "light.ceiling"] },
      "area-card-group-ignore:bedroom": { lights: "light.a,light.b|" },
      "area-card-background:garage": { mode: "area-picture" },
      "unrelated-key": { keep: true },
    };

    const plan = planDashboardMigration({
      dashboard: "dynamic-home",
      lovelaceConfig,
      areas,
      floors,
      userData,
    });

    assert.equal(plan.dashboardChanged, true);
    // Input config was not mutated
    assert.equal(lovelaceConfig.views[0].sections[0].cards[0].instance_id, undefined);

    const outCards = plan.nextLovelaceConfig.views[0].sections[0].cards;
    assert.equal(outCards[0].instance_id, "dynamic-home-downstairs");
    assert.equal(outCards[1].instance_id, "dynamic-home-upstairs");
    assert.equal(outCards[2].instance_id, "dynamic-home-garage");
    // Demo card is untouched
    assert.equal(outCards[3].instance_id, undefined);

    const writesByKey = new Map(plan.userDataWrites.map((w) => [w.key, w.value]));
    assert.equal(writesByKey.get("area-card-floor-expanded:downstairs@dynamic-home-downstairs"), false);
    assert.equal(writesByKey.get("area-card-floor-collapsed-areas:downstairs@dynamic-home-downstairs"), 2);
    assert.equal(writesByKey.get("area-card-floor-sort-presence:upstairs@dynamic-home-upstairs"), false);
    assert.deepEqual(writesByKey.get("area-card-pinned:kitchen@dynamic-home-downstairs"), [
      "light.kitchen",
      { id: "camera.kitchen", mode: "background" },
    ]);
    assert.deepEqual(writesByKey.get("area-card-background:kitchen@dynamic-home-downstairs"), {
      mode: "camera",
      entityId: "camera.kitchen",
    });
    assert.equal(writesByKey.get("area-card-battery:office@dynamic-home-downstairs"), "yellow");
    assert.deepEqual(writesByKey.get("area-card-order:office@dynamic-home-downstairs"), {
      lights: ["light.desk", "light.ceiling"],
    });
    assert.deepEqual(writesByKey.get("area-card-group-ignore:bedroom@dynamic-home-upstairs"), {
      lights: "light.a,light.b|",
    });
    assert.deepEqual(writesByKey.get("area-card-background:garage@dynamic-home-garage"), {
      mode: "area-picture",
    });
    assert.deepEqual(writesByKey.get(INSTANCE_MIGRATIONS_KEY), {
      "area:kitchen": "dynamic-home-downstairs",
      "area:office": "dynamic-home-downstairs",
      "area:bedroom": "dynamic-home-upstairs",
      "area:garage": "dynamic-home-garage",
      "floor:downstairs": "dynamic-home-downstairs",
      "floor:upstairs": "dynamic-home-upstairs",
    });
  });

  it("is idempotent when re-run after applying", () => {
    const lovelaceConfig = {
      views: [{ path: "home", cards: [{ type: "custom:floor-card", floor: "downstairs" }] }],
    };
    const userData = {
      "area-card-pinned:kitchen": ["light.kitchen"],
      "area-card-floor-expanded:downstairs": false,
    };

    const first = planDashboardMigration({
      dashboard: "dynamic-home",
      lovelaceConfig,
      areas,
      floors,
      userData,
    });
    const nextUserData = { ...userData };
    for (const w of first.userDataWrites) nextUserData[w.key] = w.value;

    const second = planDashboardMigration({
      dashboard: "dynamic-home",
      lovelaceConfig: first.nextLovelaceConfig,
      areas,
      floors,
      userData: nextUserData,
    });
    assert.equal(second.dashboardChanged, false);
    assert.deepEqual(second.userDataWrites, []);
  });

  it("prefers runtime path-fallback keys over legacy keys when Wonderwood was already opened", () => {
    const lovelaceConfig = {
      views: [{ path: "home", cards: [{ type: "custom:floor-card", floor: "downstairs" }] }],
    };
    const userData = {
      "area-card-pinned:kitchen": ["light.old_legacy"],
      "area-card-pinned:kitchen@path:dynamic-home/home:floor": ["light.updated_after_upgrade"],
      "area-card-floor-expanded:downstairs": true,
      "area-card-floor-expanded:downstairs@path:dynamic-home/home": false,
    };

    const plan = planDashboardMigration({
      dashboard: "dynamic-home",
      lovelaceConfig,
      areas,
      floors,
      userData,
    });

    const writesByKey = new Map(plan.userDataWrites.map((w) => [w.key, w.value]));
    assert.deepEqual(writesByKey.get("area-card-pinned:kitchen@dynamic-home-downstairs"), [
      "light.updated_after_upgrade",
    ]);
    assert.equal(writesByKey.get("area-card-floor-expanded:downstairs@dynamic-home-downstairs"), false);
  });

  it("handles floors-card and nested stacks/conditionals and skips local cards unless requested", () => {
    const lovelaceConfig = {
      views: [
        {
          path: "home",
          cards: [
            {
              type: "vertical-stack",
              cards: [
                {
                  type: "conditional",
                  card: { type: "custom:floors-card" },
                },
                { type: "custom:floor-card-local", floor: "downstairs" },
              ],
            },
          ],
        },
      ],
    };
    const userData = {
      "area-card-pinned:kitchen": ["light.kitchen"],
      "area-card-pinned:bedroom": ["light.bed"],
      "area-card-floor-expanded:upstairs": false,
    };

    const prodPlan = planDashboardMigration({
      dashboard: "dynamic-home",
      lovelaceConfig,
      areas,
      floors,
      userData,
    });
    assert.equal(prodPlan.assignedCards.length, 1);
    assert.equal(prodPlan.assignedCards[0].kind, "floors");
    assert.equal(prodPlan.assignedCards[0].instanceId, "dynamic-home-floors");
    const prodWrites = new Map(prodPlan.userDataWrites.map((w) => [w.key, w.value]));
    assert.deepEqual(prodWrites.get("area-card-pinned:kitchen@dynamic-home-floors"), ["light.kitchen"]);
    assert.deepEqual(prodWrites.get("area-card-pinned:bedroom@dynamic-home-floors"), ["light.bed"]);
    assert.equal(prodWrites.get("area-card-floor-expanded:upstairs@dynamic-home-floors"), false);

    const withLocal = planDashboardMigration({
      dashboard: "dynamic-home-local",
      lovelaceConfig,
      areas,
      floors,
      userData,
      includeLocal: true,
    });
    assert.equal(withLocal.assignedCards.length, 2);
  });

  it("never overwrites existing target scoped keys and deduplicates duplicate cards", () => {
    const lovelaceConfig = {
      views: [
        {
          path: "home",
          cards: [
            { type: "custom:area-card", area: "kitchen", instance_id: "existing-kitchen" },
            { type: "custom:area-card", area: "kitchen" },
            { type: "custom:area-card", area: "kitchen" },
          ],
        },
      ],
    };
    const userData = {
      "area-card-pinned:kitchen": ["light.legacy"],
      "area-card-pinned:kitchen@existing-kitchen": ["light.already_custom"],
      "area-card-battery:kitchen": "red",
    };

    const plan = planDashboardMigration({
      dashboard: "dynamic-home",
      lovelaceConfig,
      areas,
      floors,
      userData,
    });
    assert.deepEqual(
      plan.assignedCards.map((c) => c.instanceId),
      ["existing-kitchen", "dynamic-home-kitchen", "dynamic-home-kitchen-2"],
    );
    const writesByKey = new Map(plan.userDataWrites.map((w) => [w.key, w.value]));
    // Existing scoped pin is preserved, missing scoped battery is copied from legacy
    assert.equal(writesByKey.has("area-card-pinned:kitchen@existing-kitchen"), false);
    assert.equal(writesByKey.get("area-card-battery:kitchen@existing-kitchen"), "red");
  });
});
