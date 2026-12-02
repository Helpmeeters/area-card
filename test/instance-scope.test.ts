import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  compareComposedDocumentOrder,
  createInstanceId,
  floorChildAreaScope,
  isInCardPreview,
  isLocalDevElement,
  normalizeLocationPath,
  parseInstanceId,
  pathFallbackScope,
  registerCardInstance,
  resetInstanceRegistryForTests,
  resolveCardInstanceScope,
  resolvePopupHashSuffix,
  scopedStateId,
  splitScopedStateId,
  unregisterCardInstance,
} from "../src/instance-scope";
import { areaHash } from "../src/tags";

interface FakeNode {
  localName?: string;
  parentNode: FakeNode | null;
  host?: FakeNode;
  childNodes: FakeNode[];
}

function makeNode(localName?: string, parent?: FakeNode): FakeNode {
  const node: FakeNode = {
    localName,
    parentNode: parent ?? null,
    childNodes: [],
  };
  if (parent) parent.childNodes.push(node);
  return node;
}

function makeShadow(host: FakeNode): FakeNode {
  return {
    parentNode: null,
    host,
    childNodes: [],
  };
}

describe("instance-scope", { concurrency: 1 }, () => {
  afterEach(() => {
    resetInstanceRegistryForTests();
  });

  it("joins and splits scoped state ids cleanly", () => {
    assert.equal(scopedStateId("kitchen"), "kitchen");
    assert.equal(scopedStateId("kitchen", ""), "kitchen");
    assert.equal(scopedStateId("kitchen", "  "), "kitchen");
    assert.equal(scopedStateId("kitchen", "abc123"), "kitchen@abc123");
    assert.equal(scopedStateId("kitchen", "path:dynamic-home/home"), "kitchen@path:dynamic-home/home");

    assert.deepEqual(splitScopedStateId("kitchen"), { entityId: "kitchen" });
    assert.deepEqual(splitScopedStateId("kitchen@abc123"), { entityId: "kitchen", instanceId: "abc123" });
    assert.deepEqual(splitScopedStateId("kitchen@a@b"), { entityId: "kitchen", instanceId: "a@b" });
  });

  it("validates and generates instance ids", () => {
    assert.equal(parseInstanceId(undefined), undefined);
    assert.equal(parseInstanceId(null), undefined);
    assert.equal(parseInstanceId("   "), undefined);
    assert.equal(parseInstanceId("  tablet-1  "), "tablet-1");
    assert.throws(() => parseInstanceId(123), /instance_id must be a string/);
    assert.throws(() => parseInstanceId(true), /instance_id must be a string/);

    const id1 = createInstanceId();
    const id2 = createInstanceId();
    assert.match(id1, /^[a-z0-9]{10}$/);
    assert.match(id2, /^[a-z0-9]{10}$/);
    assert.notEqual(id1, id2);
  });

  it("normalizes location paths and derives fallback scopes", () => {
    assert.equal(normalizeLocationPath("/dynamic-home/home/"), "dynamic-home/home");
    assert.equal(normalizeLocationPath("//tablet//kitchen"), "tablet/kitchen");
    assert.equal(normalizeLocationPath("/"), "default");
    assert.equal(normalizeLocationPath(""), "default");

    assert.equal(pathFallbackScope("area", "/dynamic-home/home"), "path:dynamic-home/home");
    assert.equal(pathFallbackScope("area", "/dynamic-home/home", 1), "path:dynamic-home/home#2");
    assert.equal(pathFallbackScope("floors", "/dynamic-home/home"), "path:dynamic-home/home:floors");
    assert.equal(pathFallbackScope("floors", "/dynamic-home/home", 1), "path:dynamic-home/home:floors#2");

    assert.equal(floorChildAreaScope("fl1", true, false), "fl1");
    assert.equal(floorChildAreaScope("path:dynamic-home/home:floors", false, true), "path:dynamic-home/home:floors");
    assert.equal(floorChildAreaScope("path:dynamic-home/home", false, false), "path:dynamic-home/home:floor");
  });

  it("detects card editor previews and local dev elements", () => {
    const doc = makeNode("div");
    const dialog = makeNode("hui-dialog-edit-card", doc);
    const dialogShadow = makeShadow(dialog);
    const preview = makeNode("hui-card-preview", dialogShadow);
    const previewShadow = makeShadow(preview);
    const cardInPreview = makeNode("area-card", previewShadow);
    const liveCard = makeNode("area-card", doc);

    assert.equal(isInCardPreview(cardInPreview as unknown as Node), true);
    assert.equal(isInCardPreview(liveCard as unknown as Node), false);

    assert.equal(isLocalDevElement({ localName: "area-card" }), false);
    assert.equal(isLocalDevElement({ localName: "floor-card" }), false);
    assert.equal(isLocalDevElement({ localName: "area-card-local" }), true);
    assert.equal(isLocalDevElement({ localName: "floor-card-local" }), true);
  });

  it("compares document order across shadow roots deterministically", () => {
    const view = makeNode("hui-view");
    const sec1 = makeNode("hui-section", view);
    const sec2 = makeNode("hui-section", view);
    const shadow1 = makeShadow(sec1);
    const shadow2 = makeShadow(sec2);
    const cardA = makeNode("area-card", shadow1);
    const cardB = makeNode("area-card", shadow2);

    assert.ok(compareComposedDocumentOrder(cardA as unknown as Node, cardB as unknown as Node) < 0);
    assert.ok(compareComposedDocumentOrder(cardB as unknown as Node, cardA as unknown as Node) > 0);
    assert.equal(compareComposedDocumentOrder(cardA as unknown as Node, cardA as unknown as Node), 0);
  });

  it("disambiguates two unscoped cards for the same room on the same view by DOM order", () => {
    const view = makeNode("hui-view");
    const first = makeNode("area-card", view) as unknown as Node;
    const second = makeNode("area-card", view) as unknown as Node;
    const previewHost = makeNode("hui-card-preview", view);
    const previewCard = makeNode("area-card", previewHost) as unknown as Node;

    let peerNotifications = 0;
    // Register out of DOM order (second before first) to verify DOM order wins
    registerCardInstance(second, {
      kind: "area",
      targetId: "kitchen",
      pathname: "/tablet/home",
      onPeerChange: () => {
        peerNotifications += 1;
      },
    });
    registerCardInstance(first, {
      kind: "area",
      targetId: "kitchen",
      pathname: "/tablet/home",
    });
    registerCardInstance(previewCard, {
      kind: "area",
      targetId: "kitchen",
      pathname: "/tablet/home",
    });

    assert.equal(peerNotifications, 1);
    assert.deepEqual(
      resolveCardInstanceScope(first, { kind: "area", targetId: "kitchen", pathname: "/tablet/home" }),
      { scope: "path:tablet/home", explicit: false },
    );
    assert.deepEqual(
      resolveCardInstanceScope(second, { kind: "area", targetId: "kitchen", pathname: "/tablet/home" }),
      { scope: "path:tablet/home#2", explicit: false },
    );
    // Preview card does not shift ordinals and reads the primary scope
    assert.deepEqual(
      resolveCardInstanceScope(previewCard, { kind: "area", targetId: "kitchen", pathname: "/tablet/home" }),
      { scope: "path:tablet/home", explicit: false },
    );

    // Popup hashes do not collide on the same view
    assert.equal(resolvePopupHashSuffix(first, "kitchen", "path:tablet/home"), undefined);
    const secondSuffix = resolvePopupHashSuffix(second, "kitchen", "path:tablet/home#2");
    assert.ok(secondSuffix);
    assert.notEqual(areaHash("kitchen"), areaHash("kitchen", secondSuffix));

    unregisterCardInstance(first);
    assert.equal(resolvePopupHashSuffix(second, "kitchen", "path:tablet/home"), undefined);
  });

  it("prefers inherited and explicit instance_id over fallback path", () => {
    const view = makeNode("hui-view");
    const card = makeNode("area-card", view) as unknown as Node;
    assert.deepEqual(
      resolveCardInstanceScope(card, {
        kind: "area",
        targetId: "kitchen",
        explicitInstanceId: "my-custom-id",
        pathname: "/tablet/home",
      }),
      { scope: "my-custom-id", explicit: true },
    );
    assert.deepEqual(
      resolveCardInstanceScope(card, {
        kind: "area",
        targetId: "kitchen",
        explicitInstanceId: "ignored",
        inheritedScope: { scope: "path:dynamic-home/home:floor", explicit: false },
        pathname: "/tablet/home",
      }),
      { scope: "path:dynamic-home/home:floor", explicit: false },
    );
  });
});
