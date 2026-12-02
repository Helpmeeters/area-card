import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { buildPopupCards } from "../src/popup-cards";
import { pinEntityId, selectPinnedCards } from "../src/pinned-entities";
import { emptySections, type EntityState } from "../src/sections";
import { BUBBLE_CARD_TYPE, mushroomCardType } from "../src/tags";
import {
  THERMOSTAT_CARD_KEY_PREFIX,
  buildThermostatCardConfig,
  discoverThermostatCardOptions,
  ensureThermostatCardOptions,
  fallbackLabelForChoice,
  parseThermostatCard,
  probeCardForThermostat,
  resetThermostatCardDiscoveryForTests,
  serializeThermostatCard,
  thermostatCardEqual,
  thermostatCardKey,
  type CustomCardConstructor,
  type CustomCardRegistration,
} from "../src/thermostat-card";

afterEach(() => {
  resetThermostatCardDiscoveryForTests();
});

/**
 * Mirrors xman2000/temperate-card's real registration, getStubConfig, and setConfig
 * validation (not hardcoded anywhere in src/).
 */
const TEMPERATE_REGISTRATION: CustomCardRegistration = {
  type: "temperate-card",
  name: "Temperate",
  description: "One comfort range per zone, heat and cool as permissions, sticky manual override.",
  preview: true,
};

const TemperateCardCtor: CustomCardConstructor & {
  validateConfig(config: Record<string, unknown>): Array<{ entity: string; name?: string }>;
} = {
  getStubConfig(hass: unknown) {
    const states = (hass as { states: Record<string, unknown> }).states;
    const climate = Object.keys(states).find((e) => e.startsWith("climate."));
    return { entities: climate ? [{ entity: climate }] : [] };
  },
  validateConfig(config: Record<string, unknown>) {
    const raw = Array.isArray(config.entities)
      ? config.entities
      : config.entity
        ? [config.entity]
        : [];
    const list = raw
      .map((z) => (typeof z === "string" ? { entity: z } : { ...(z as Record<string, unknown>) }))
      .filter((z) => typeof z.entity === "string" && z.entity.length > 0) as Array<{ entity: string; name?: string }>;
    if (!list.length) throw new Error("Pick at least one thermostat");
    for (const z of list) {
      if (!z.entity.startsWith("climate.")) throw new Error(`"${z.entity}" is not a climate entity`);
    }
    return list;
  },
};

describe("thermostatCardKey, parsing, serialization, and equality", () => {
  it("scopes keys with area and optional instance id", () => {
    assert.equal(THERMOSTAT_CARD_KEY_PREFIX, "area-card-thermostat-card:");
    assert.equal(thermostatCardKey("living_room"), "area-card-thermostat-card:living_room");
    assert.equal(thermostatCardKey("living_room", "inst1"), "area-card-thermostat-card:living_room@inst1");
  });

  it("defaults to mode=default for invalid or empty inputs", () => {
    assert.deepEqual(parseThermostatCard(undefined), { mode: "default" });
    assert.deepEqual(parseThermostatCard(null), { mode: "default" });
    assert.deepEqual(parseThermostatCard(""), { mode: "default" });
    assert.deepEqual(parseThermostatCard("default"), { mode: "default" });
    assert.deepEqual(parseThermostatCard("{not json"), { mode: "default" });
    assert.deepEqual(parseThermostatCard({ mode: "unknown" }), { mode: "default" });
    assert.deepEqual(parseThermostatCard({ mode: "card", type: "" }), { mode: "default" });
  });

  it("parses and serializes default, bubble-climate, and custom card choices", () => {
    assert.deepEqual(parseThermostatCard("bubble-climate"), { mode: "bubble-climate" });
    assert.deepEqual(parseThermostatCard({ mode: "bubble-climate" }), { mode: "bubble-climate" });
    assert.deepEqual(serializeThermostatCard({ mode: "bubble-climate" }), { mode: "bubble-climate" });

    assert.deepEqual(parseThermostatCard("thermostat"), { mode: "card", type: "thermostat" });

    const temperateChoice = {
      mode: "card" as const,
      type: "custom:temperate-card",
      entityShape: "entities-object" as const,
      label: "Temperate",
    };
    const serialized = serializeThermostatCard(temperateChoice);
    assert.deepEqual(serialized, temperateChoice);
    assert.deepEqual(parseThermostatCard(serialized), temperateChoice);
    assert.deepEqual(parseThermostatCard(JSON.stringify(serialized)), temperateChoice);

    // Omits default entityShape ("entity") on serialization.
    assert.deepEqual(
      serializeThermostatCard({ mode: "card", type: "thermostat", entityShape: "entity", label: "Thermostat" }),
      { mode: "card", type: "thermostat", label: "Thermostat" },
    );
  });

  it("compares choices ignoring display label differences", () => {
    assert.equal(
      thermostatCardEqual(
        { mode: "card", type: "custom:temperate-card", entityShape: "entities-object", label: "Temperate" },
        { mode: "card", type: "custom:temperate-card", entityShape: "entities-object" },
      ),
      true,
    );
    assert.equal(
      thermostatCardEqual(
        { mode: "card", type: "custom:temperate-card", entityShape: "entities-object" },
        { mode: "card", type: "custom:temperate-card", entityShape: "entity" },
      ),
      false,
    );
    assert.equal(thermostatCardEqual({ mode: "default" }, { mode: "bubble-climate" }), false);
  });

  it("builds readable fallback labels from card types", () => {
    assert.equal(fallbackLabelForChoice({ mode: "default" }), "Mushroom Climate (default)");
    assert.equal(fallbackLabelForChoice({ mode: "bubble-climate" }), "Bubble Climate");
    assert.equal(fallbackLabelForChoice({ mode: "card", type: "custom:temperate-card" }), "Temperate Card");
    assert.equal(
      fallbackLabelForChoice({ mode: "card", type: "custom:temperate-card", label: "Temperate" }),
      "Temperate",
    );
  });
});

describe("discoverThermostatCardOptions (with Temperate card)", () => {
  it("discovers Temperate card naturally as a top recommended hit without any Temperate hardcoding", async () => {
    const elements = new Map<string, CustomCardConstructor>([
      ["temperate-card", TemperateCardCtor],
      [
        "mushroom-light-card",
        {
          async getStubConfig(hass: unknown) {
            const states = (hass as { states: Record<string, unknown> }).states;
            const light = Object.keys(states).find((id) => id.startsWith("light."));
            return { type: "custom:mushroom-light-card", entity: light };
          },
        },
      ],
      [
        "mushroom-entity-card",
        {
          async getStubConfig(hass: unknown) {
            const states = (hass as { states: Record<string, unknown> }).states;
            return { type: "custom:mushroom-entity-card", entity: Object.keys(states)[0] };
          },
        },
      ],
      [
        "mushroom-title-card",
        {
          async getStubConfig() {
            return { type: "custom:mushroom-title-card", title: "Hello" };
          },
        },
      ],
      [
        "area-card",
        {
          getConfigForm() {
            return { schema: [{ name: "area", required: true, selector: { area: {} } }] };
          },
          getStubConfig() {
            return { area: "area" };
          },
        },
      ],
      [
        "area-card-local",
        {
          getStubConfig() {
            return { area: "area" };
          },
        },
      ],
    ]);

    const options = await discoverThermostatCardOptions({
      customCards: [
        TEMPERATE_REGISTRATION,
        { type: "mushroom-light-card", name: "Mushroom Light Card", description: "Card for light entity" },
        { type: "mushroom-entity-card", name: "Mushroom Entity Card", description: "Card for any entity" },
        { type: "mushroom-title-card", name: "Mushroom Title Card", description: "Section title" },
        { type: "area-card", name: "Area Card", description: "Area summary button and popup" },
        { type: "area-card-local", name: "Area Card (local)", description: "Local dev area card" },
      ],
      getCustomElement: (tag) => elements.get(tag),
    });

    const recommended = options.filter((o) => o.tier === "recommended");
    const compatible = options.filter((o) => o.tier === "compatible");

    // Temperate pops naturally right after the default Mushroom Climate card!
    assert.deepEqual(
      recommended.map((o) => o.label),
      ["Mushroom Climate (default)", "Temperate", "Thermostat", "Bubble Climate"],
    );

    const temperate = recommended[1];
    assert.equal(temperate.matchKind, "custom-climate-stub");
    assert.deepEqual(temperate.choice, {
      mode: "card",
      type: "custom:temperate-card",
      entityShape: "entities-object",
      label: "Temperate",
    });

    // Generic entity cards land in the looser compatible tier; light-only / title / area-card are excluded!
    assert.deepEqual(
      compatible.map((o) => o.label),
      ["Entity", "Tile", "Mushroom Entity Card"],
    );
    assert.equal(options.some((o) => o.label === "Mushroom Light Card"), false);
    assert.equal(options.some((o) => o.label === "Mushroom Title Card"), false);
    assert.equal(options.some((o) => o.label.startsWith("Area Card")), false);
  });

  it("classifies getConfigForm schemas accurately (climate-scoped vs generic vs non-climate)", async () => {
    const climateFormCard: CustomCardConstructor = {
      getConfigForm() {
        return {
          schema: [
            {
              type: "grid",
              schema: [{ name: "entity", required: true, selector: { entity: { domain: "climate" } } }],
            },
          ],
        };
      },
    };
    const filterClimateCard: CustomCardConstructor = {
      getConfigForm() {
        return {
          schema: [{ name: "entity", selector: { entity: { filter: [{ domain: ["climate"] }] } } }],
        };
      },
    };
    const genericFormCard: CustomCardConstructor = {
      getConfigForm() {
        return {
          schema: [{ name: "entity", selector: { entity: {} } }],
        };
      },
    };
    const weatherFormCard: CustomCardConstructor = {
      getConfigForm() {
        return {
          schema: [{ name: "entity", selector: { entity: { domain: "weather" } } }],
        };
      },
    };

    assert.deepEqual(
      await probeCardForThermostat("modern-climate-card", climateFormCard, { name: "Modern", description: "" }),
      { tier: "recommended", matchKind: "custom-climate-schema", entityShape: "entity" },
    );
    assert.deepEqual(
      await probeCardForThermostat("filter-climate-card", filterClimateCard, { name: "Filter", description: "" }),
      { tier: "recommended", matchKind: "custom-climate-schema", entityShape: "entity" },
    );
    assert.deepEqual(
      await probeCardForThermostat("generic-card", genericFormCard, { name: "Generic", description: "" }),
      { tier: "compatible", matchKind: "custom-generic-schema", entityShape: "entity" },
    );
    assert.equal(
      await probeCardForThermostat("weather-card", weatherFormCard, { name: "Weather", description: "Climate forecast" }),
      null,
    );
  });

  it("handles legacy thermostat cards without getStubConfig/getConfigForm via metadata fallback, and ignores broken cards", async () => {
    const brokenCard: CustomCardConstructor = {
      getStubConfig() {
        throw new Error("boom");
      },
    };
    const legacyNoMethods: CustomCardConstructor = {};
    const unrelatedNoMethods: CustomCardConstructor = {};

    const options = await discoverThermostatCardOptions({
      customCards: [
        { type: "custom:simple-thermostat", name: "Simple Thermostat", description: "A thermostat card" },
        { type: "broken-card", name: "Broken Card", description: "Throws on stub" },
        { type: "clock-card", name: "Clock", description: "Shows time" },
      ],
      getCustomElement: (tag) => {
        if (tag === "simple-thermostat") return legacyNoMethods;
        if (tag === "broken-card") return brokenCard;
        if (tag === "clock-card") return unrelatedNoMethods;
        return undefined;
      },
    });

    const simple = options.find((o) => o.choice.mode === "card" && o.choice.type === "custom:simple-thermostat");
    assert.ok(simple);
    assert.equal(simple.tier, "recommended");
    assert.equal(simple.matchKind, "custom-climate-metadata");
    assert.equal(options.some((o) => o.label === "Broken Card"), false);
    assert.equal(options.some((o) => o.label === "Clock"), false);
  });

  it("refreshes cached discovery when a custom element finishes defining later", async () => {
    const elements = new Map<string, CustomCardConstructor>();
    const customCards: CustomCardRegistration[] = [TEMPERATE_REGISTRATION];

    // Before temperate-card.js finishes executing customElements.define:
    const first = await ensureThermostatCardOptions({
      customCards,
      getCustomElement: (tag) => elements.get(tag),
    });
    assert.equal(first.some((o) => o.label === "Temperate"), false);

    // Once temperate-card.js defines its custom element, discovery re-runs automatically:
    elements.set("temperate-card", TemperateCardCtor);
    const second = await ensureThermostatCardOptions({
      customCards,
      getCustomElement: (tag) => elements.get(tag),
    });
    assert.equal(second.some((o) => o.label === "Temperate" && o.tier === "recommended"), true);
  });
});

describe("buildThermostatCardConfig and popup/pin integration", () => {
  const states: Record<string, EntityState> = {
    "climate.downstairs_thermostat": {
      entity_id: "climate.downstairs_thermostat",
      state: "heat",
      attributes: {
        friendly_name: "Downstairs Thermostat",
        hvac_modes: ["off", "heat", "cool"],
        current_temperature: 68,
        temperature: 70,
      },
    },
    "sensor.downstairs_temperature": {
      entity_id: "sensor.downstairs_temperature",
      state: "68",
      attributes: {
        friendly_name: "Downstairs Temperature",
        device_class: "temperature",
        unit_of_measurement: "°F",
      },
    },
    "humidifier.downstairs_humidifier": {
      entity_id: "humidifier.downstairs_humidifier",
      state: "off",
      attributes: {
        friendly_name: "Downstairs Humidifier",
      },
    },
  };

  it("keeps Mushroom climate card for default, and renders Temperate, Thermostat, and Bubble Climate cleanly", () => {
    const sections = emptySections();
    sections.climate = [
      "sensor.downstairs_temperature",
      "climate.downstairs_thermostat",
      "humidifier.downstairs_humidifier",
    ];

    // Default: Mushroom Climate card
    const defaultCards = buildPopupCards(sections, states, "Downstairs");
    const defaultClimate = defaultCards.find((c) => c.entity === "climate.downstairs_thermostat");
    assert.equal(defaultClimate?.type, mushroomCardType("climate-card"));

    // Temperate: entities-object config passes Temperate's real setConfig validator and works with pinning!
    const temperateChoice = {
      mode: "card" as const,
      type: "custom:temperate-card",
      entityShape: "entities-object" as const,
      label: "Temperate",
    };
    const temperateCards = buildPopupCards(sections, states, "Downstairs", new Set(), {
      thermostatCard: temperateChoice,
    });
    const temperateCard = temperateCards.find((c) => c.type === "custom:temperate-card");
    assert.ok(temperateCard);
    assert.deepEqual(temperateCard, {
      type: "custom:temperate-card",
      entities: [{ entity: "climate.downstairs_thermostat", name: "Thermostat" }],
      grid_options: { columns: 12 },
    });
    // Real TemperateCard validator accepts our generated config cleanly:
    assert.deepEqual(TemperateCardCtor.validateConfig(temperateCard), [
      { entity: "climate.downstairs_thermostat", name: "Thermostat" },
    ]);
    // Pinning, pin toggles, battery overlay, and drag ordering resolve the entity id cleanly:
    assert.equal(pinEntityId(temperateCard), "climate.downstairs_thermostat");
    assert.deepEqual(selectPinnedCards(temperateCards, ["climate.downstairs_thermostat"]), [temperateCard]);

    // Non-climate entities in the Climate section (sensors, humidifiers) are untouched:
    assert.equal(
      temperateCards.find((c) => c.entity === "humidifier.downstairs_humidifier")?.type,
      mushroomCardType("humidifier-card"),
    );
    assert.equal(
      temperateCards.find((c) => c.entity === "sensor.downstairs_temperature")?.type,
      mushroomCardType("entity-card"),
    );

    // Built-in Thermostat card: no Mushroom-only icon_tap_action keys leaked
    const builtinConfig = buildThermostatCardConfig(
      { mode: "card", type: "thermostat", label: "Thermostat" },
      "climate.downstairs_thermostat",
      "Thermostat",
      states["climate.downstairs_thermostat"],
      { columns: 12 },
    );
    assert.deepEqual(builtinConfig, {
      type: "thermostat",
      entity: "climate.downstairs_thermostat",
      name: "Thermostat",
      grid_options: { columns: 12 },
    });

    // Bundled Bubble Climate card: includes card_type + hvac_modes sub_button
    const bubbleConfig = buildThermostatCardConfig(
      { mode: "bubble-climate" },
      "climate.downstairs_thermostat",
      "Thermostat",
      states["climate.downstairs_thermostat"],
      { columns: 12 },
    );
    assert.equal(bubbleConfig?.type, BUBBLE_CARD_TYPE);
    assert.equal(bubbleConfig?.card_type, "climate");
    assert.equal(bubbleConfig?.entity, "climate.downstairs_thermostat");
    assert.equal(bubbleConfig?.name, "Thermostat");
    assert.ok(bubbleConfig?.sub_button);
  });
});
