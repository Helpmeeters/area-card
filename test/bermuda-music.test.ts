import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BERMUDA_MUSIC_CARD_TAG, bermudaMusicCardType } from "../src/bermuda-music-card";
import { pinEntityId } from "../src/pinned-entities";
import { sectionPopupCards } from "../src/popup-cards";
import { withoutSections } from "../src/rollups";
import {
  classifyArea,
  membershipKey,
  type ClassifierHass,
  type EntityState,
  type RegistryEntry,
} from "../src/sections";

function state(entity_id: string, value: string, attributes: Record<string, unknown> = {}): EntityState {
  return { entity_id, state: value, attributes };
}

function entry(entity_id: string, extra: Partial<RegistryEntry> = {}): RegistryEntry {
  return { entity_id, ...extra };
}

function withCustomElements(defined: Set<string>, fn: () => void): void {
  const prev = (globalThis as { customElements?: unknown }).customElements;
  (globalThis as { customElements?: unknown }).customElements = {
    get: (name: string) => (defined.has(name) ? class {} : undefined),
  };
  try {
    fn();
  } finally {
    if (prev === undefined) delete (globalThis as { customElements?: unknown }).customElements;
    else (globalThis as { customElements?: unknown }).customElements = prev;
  }
}

describe("Helpmeet: Bermuda Music card integration", () => {
  it("detects Bermuda Music virtual media players via platform, device model, or room_allocations and clears them on hide_sections", () => {
    const hass: ClassifierHass = {
      areas: { living_room: { area_id: "living_room", name: "Living Room" } },
      devices: {
        bm_platform_dev: {
          id: "bm_platform_dev",
          name: "Drew's Bermuda Music",
          manufacturer: "Helpmeet",
          model: "Bermuda Music",
          area_id: "living_room",
        },
        bm_model_only_dev: {
          id: "bm_model_only_dev",
          name: "Guest Bermuda Music",
          model: "Bermuda Music",
          area_id: "living_room",
        },
        sonos_dev: {
          id: "sonos_dev",
          name: "Living Room Sonos",
          manufacturer: "Sonos",
          model: "Era 100",
          area_id: "living_room",
        },
      },
      entities: [
        entry("media_player.drew_bermuda_music", { device_id: "bm_platform_dev", platform: "bermuda_music" }),
        entry("media_player.guest_bermuda_music", { device_id: "bm_model_only_dev", platform: null }),
        entry("media_player.attr_bermuda_music", { area_id: "living_room", platform: null }),
        entry("media_player.living_room_sonos", { device_id: "sonos_dev", platform: "sonos" }),
      ],
      states: {
        "media_player.drew_bermuda_music": state("media_player.drew_bermuda_music", "off", {
          friendly_name: "Drew's Bermuda Music",
        }),
        "media_player.guest_bermuda_music": state("media_player.guest_bermuda_music", "idle", {
          friendly_name: "Guest Bermuda Music",
        }),
        "media_player.attr_bermuda_music": state("media_player.attr_bermuda_music", "playing", {
          friendly_name: "Attr Bermuda Music",
          room_allocations: [],
        }),
        "media_player.living_room_sonos": state("media_player.living_room_sonos", "idle", {
          friendly_name: "Living Room Sonos",
        }),
      },
    };

    const sections = classifyArea(hass, "living_room");
    assert.deepEqual(sections.bermudaMusicPlayers, [
      "media_player.attr_bermuda_music",
      "media_player.drew_bermuda_music",
      "media_player.guest_bermuda_music",
    ]);

    const hidden = withoutSections(sections, ["media"]);
    assert.equal(hidden.bermudaMusicPlayers, undefined);

    const changed = { ...sections, bermudaMusicPlayers: ["media_player.drew_bermuda_music"] };
    assert.notEqual(
      membershipKey("living_room", "Living Room", "mdi:sofa", sections),
      membershipKey("living_room", "Living Room", "mdi:sofa", changed),
    );
  });

  it("renders custom:bermuda-music-card for Bermuda Music players when installed and falls back to media-control otherwise", () => {
    const hass: ClassifierHass = {
      areas: { living_room: { area_id: "living_room", name: "Living Room" } },
      devices: {
        bm_dev: {
          id: "bm_dev",
          name: "Drew's Bermuda Music",
          manufacturer: "Helpmeet",
          model: "Bermuda Music",
          area_id: "living_room",
        },
        tv_dev: {
          id: "tv_dev",
          name: "Living Room TV",
          area_id: "living_room",
        },
      },
      entities: [
        entry("media_player.drew_bermuda_music", { device_id: "bm_dev", platform: "bermuda_music" }),
        entry("media_player.living_room_tv", { device_id: "tv_dev", platform: "apple_tv" }),
      ],
      states: {
        "media_player.drew_bermuda_music": state("media_player.drew_bermuda_music", "playing", {
          friendly_name: "Drew's Bermuda Music",
          room_allocations: [],
        }),
        "media_player.living_room_tv": state("media_player.living_room_tv", "idle", {
          friendly_name: "Living Room TV",
        }),
      },
    };
    const sections = classifyArea(hass, "living_room");

    // Without bermuda-music-card registered -> both players use media-control
    withCustomElements(new Set(), () => {
      assert.equal(bermudaMusicCardType(), undefined);
      const cards = sectionPopupCards("media", sections, hass.states!, "Living Room", new Set(), {
        literalState: true,
        viewportWidth: 900,
      }).slice(1);
      const bmCard = cards.find((c) => c.entity === "media_player.drew_bermuda_music");
      const tvCard = cards.find((c) => c.entity === "media_player.living_room_tv");
      assert.equal(bmCard?.type, "media-control");
      assert.equal(tvCard?.type, "media-control");
    });

    // With bermuda-music-card registered -> Bermuda virtual player uses custom:bermuda-music-card
    withCustomElements(new Set([BERMUDA_MUSIC_CARD_TAG]), () => {
      assert.equal(bermudaMusicCardType(), "custom:bermuda-music-card");
      const cards = sectionPopupCards("media", sections, hass.states!, "Living Room", new Set(), {
        literalState: true,
        viewportWidth: 900,
      }).slice(1);
      const bmCard = cards.find((c) => c.entity === "media_player.drew_bermuda_music");
      const tvCard = cards.find((c) => c.entity === "media_player.living_room_tv");
      assert.deepEqual(bmCard, {
        type: "custom:bermuda-music-card",
        entity: "media_player.drew_bermuda_music",
        grid_options: { columns: 12 },
      });
      assert.equal(pinEntityId(bmCard), "media_player.drew_bermuda_music");
      assert.equal(tvCard?.type, "media-control");
    });
  });
});
