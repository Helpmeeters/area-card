import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bindMediaControlClicks,
  eventTargetsMediaControlButton,
  findMediaControlMoreInfoTarget,
  handleMediaControlCardClick,
  MEDIA_CONTROL_TAG,
} from "../src/media-control-click";

interface FakeNode {
  localName: string;
  _config?: { entity?: unknown };
  config?: { entity?: unknown };
  dispatched: Event[];
  getAttribute(name: string): string | null;
  dispatchEvent(event: Event): boolean;
}

function fakeNode(
  localName: string,
  opts?: {
    attrs?: Record<string, string>;
    _config?: { entity?: unknown };
    config?: { entity?: unknown };
  },
): FakeNode {
  const dispatched: Event[] = [];
  return {
    localName,
    _config: opts?._config,
    config: opts?.config,
    dispatched,
    getAttribute(name: string) {
      return opts?.attrs?.[name] ?? null;
    },
    dispatchEvent(event: Event) {
      dispatched.push(event);
      return true;
    },
  };
}

function fakeEvent(type: string, path: unknown[], opts?: { defaultPrevented?: boolean }): Event {
  return {
    type,
    defaultPrevented: Boolean(opts?.defaultPrevented),
    target: path[0] ?? null,
    currentTarget: null,
    composedPath: () => path,
  } as unknown as Event;
}

describe("media-control card click-to-more-info", () => {
  it("opens more-info when clicking card title, media info, or background", () => {
    const title = fakeNode("div");
    const haCard = fakeNode("ha-card");
    const mediaCard = fakeNode(MEDIA_CONTROL_TAG, { _config: { entity: "media_player.living_room" } });
    const huiCard = fakeNode("hui-card", { config: { type: "media-control", entity: "media_player.living_room" } });

    const handled = handleMediaControlCardClick(fakeEvent("click", [title, haCard, mediaCard, huiCard]));
    assert.equal(handled, true);
    assert.equal(mediaCard.dispatched.length, 1);
    const ev = mediaCard.dispatched[0] as CustomEvent<{ entityId: string }>;
    assert.equal(ev.type, "hass-more-info");
    assert.equal(ev.bubbles, true);
    assert.equal(ev.composed, true);
    assert.deepEqual(ev.detail, { entityId: "media_player.living_room" });
  });

  it("falls back to enclosing hui-card config.entity when _config is missing", () => {
    const bg = fakeNode("div");
    const mediaCard = fakeNode(MEDIA_CONTROL_TAG);
    const huiCard = fakeNode("hui-card", { config: { type: "media-control", entity: "media_player.kitchen" } });

    const target = findMediaControlMoreInfoTarget(fakeEvent("click", [bg, mediaCard, huiCard]));
    assert.ok(target);
    assert.equal(target.card, mediaCard);
    assert.equal(target.entityId, "media_player.kitchen");
  });

  it("ignores clicks on play/pause, browse, join, and built-in more-info ha-icon-buttons", () => {
    const svg = fakeNode("ha-svg-icon");
    const nativeBtn = fakeNode("button");
    const playBtn = fakeNode("ha-icon-button", { attrs: { action: "media_play" } });
    const moreBtn = fakeNode("ha-icon-button", { attrs: { class: "more-info" } });
    const browseBtn = fakeNode("ha-icon-button", { attrs: { class: "browse-media" } });
    const joinBtn = fakeNode("ha-icon-button", { attrs: { class: "join-media" } });
    const haCard = fakeNode("ha-card");
    const mediaCard = fakeNode(MEDIA_CONTROL_TAG, { _config: { entity: "media_player.office" } });

    for (const btn of [playBtn, moreBtn, browseBtn, joinBtn]) {
      const ev = fakeEvent("click", [svg, nativeBtn, btn, haCard, mediaCard]);
      assert.equal(eventTargetsMediaControlButton(ev), true);
      assert.equal(handleMediaControlCardClick(ev), false);
    }
    assert.equal(mediaCard.dispatched.length, 0);
  });

  it("ignores clicks on the progress/seek ha-slider and interactive ARIA roles", () => {
    const thumb = fakeNode("div");
    const slider = fakeNode("ha-slider");
    const roleBtn = fakeNode("div", { attrs: { role: "button" } });
    const haCard = fakeNode("ha-card");
    const mediaCard = fakeNode(MEDIA_CONTROL_TAG, { _config: { entity: "media_player.office" } });

    assert.equal(handleMediaControlCardClick(fakeEvent("click", [thumb, slider, haCard, mediaCard])), false);
    assert.equal(handleMediaControlCardClick(fakeEvent("click", [roleBtn, haCard, mediaCard])), false);
    assert.equal(mediaCard.dispatched.length, 0);
  });

  it("ignores defaultPrevented clicks and clicks outside hui-media-control-card", () => {
    const title = fakeNode("div");
    const mediaCard = fakeNode(MEDIA_CONTROL_TAG, { _config: { entity: "media_player.office" } });
    const otherCard = fakeNode("area-card-mushroom-light-card");

    assert.equal(
      handleMediaControlCardClick(fakeEvent("click", [title, mediaCard], { defaultPrevented: true })),
      false,
    );
    assert.equal(handleMediaControlCardClick(fakeEvent("click", [title, otherCard])), false);
    assert.equal(mediaCard.dispatched.length, 0);
  });

  it("bindMediaControlClicks suppresses click after pointerdown on seek slider and allows subsequent clicks", () => {
    const listeners = new Map<string, Set<(event: Event) => void>>();
    const root: EventTarget = {
      addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
        const fn = typeof listener === "function" ? listener : listener.handleEvent.bind(listener);
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
        listeners.get(type)?.delete(listener as (event: Event) => void);
      },
      dispatchEvent(event: Event) {
        for (const fn of listeners.get(event.type) ?? []) fn(event);
        return true;
      },
    };

    const unbind = bindMediaControlClicks(root);
    const slider = fakeNode("ha-slider");
    const haCard = fakeNode("ha-card");
    const title = fakeNode("div");
    const mediaCard = fakeNode(MEDIA_CONTROL_TAG, { _config: { entity: "media_player.office" } });

    // Drag starts on slider, ends on ha-card so browser fires click on ha-card.
    root.dispatchEvent(fakeEvent("pointerdown", [slider, haCard, mediaCard]));
    root.dispatchEvent(fakeEvent("click", [haCard, mediaCard]));
    assert.equal(mediaCard.dispatched.length, 0);

    // Next normal click on the card opens more-info.
    root.dispatchEvent(fakeEvent("pointerdown", [title, haCard, mediaCard]));
    root.dispatchEvent(fakeEvent("click", [title, haCard, mediaCard]));
    assert.equal(mediaCard.dispatched.length, 1);

    // After unbind, clicks are no longer handled.
    unbind();
    root.dispatchEvent(fakeEvent("pointerdown", [title, haCard, mediaCard]));
    root.dispatchEvent(fakeEvent("click", [title, haCard, mediaCard]));
    assert.equal(mediaCard.dispatched.length, 1);
  });
});
