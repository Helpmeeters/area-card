/**
 * Open Home Assistant's `more-info` panel when clicking anywhere on a
 * `hui-media-control-card` except its interactive controls (play/pause/power,
 * browse, join, seek slider, or the built-in more-info button).
 */

export const MEDIA_CONTROL_TAG = "hui-media-control-card";

const INTERACTIVE_TAGS = new Set([
  "ha-icon-button",
  "ha-button",
  "mwc-icon-button",
  "ha-slider",
  "ha-control-slider",
  "button",
  "a",
  "input",
  "select",
  "textarea",
]);

const INTERACTIVE_ROLES = new Set([
  "button",
  "slider",
  "link",
  "menuitem",
  "switch",
  "checkbox",
  "tab",
  "combobox",
]);

interface NodeLike {
  localName?: string;
  tagName?: string;
  getAttribute?: (name: string) => string | null;
  dispatchEvent?: (event: Event) => boolean;
  _config?: { entity?: unknown };
  config?: { entity?: unknown };
}

export interface MediaControlMoreInfoTarget {
  card: EventTarget;
  entityId: string;
}

function nodeTagName(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const el = node as NodeLike;
  if (typeof el.localName === "string") return el.localName.toLowerCase();
  if (typeof el.tagName === "string") return el.tagName.toLowerCase();
  return "";
}

function isInteractiveNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const tag = nodeTagName(node);
  if (INTERACTIVE_TAGS.has(tag)) return true;
  const el = node as NodeLike;
  if (typeof el.getAttribute === "function") {
    const role = el.getAttribute("role");
    if (role && INTERACTIVE_ROLES.has(role.toLowerCase())) return true;
  }
  return false;
}

function eventPath(event: Event): unknown[] {
  if (typeof event.composedPath === "function") {
    const path = event.composedPath();
    if (path.length > 0) return path;
  }
  return event.target ? [event.target] : [];
}

function readEntityId(config: { entity?: unknown } | undefined): string | null {
  const entity = config?.entity;
  return typeof entity === "string" && entity.trim().length > 0 ? entity : null;
}

function resolveMediaControlEntity(path: readonly unknown[], cardIndex: number): string | null {
  const card = path[cardIndex] as NodeLike | undefined;
  const direct = readEntityId(card?._config);
  if (direct) return direct;
  for (let i = cardIndex + 1; i < path.length; i += 1) {
    if (nodeTagName(path[i]) === "hui-card") {
      const fromWrapper = readEntityId((path[i] as NodeLike).config);
      if (fromWrapper) return fromWrapper;
    }
  }
  return null;
}

/** True when an event targets an interactive control inside a `hui-media-control-card`. */
export function eventTargetsMediaControlButton(event: Event): boolean {
  const path = eventPath(event);
  for (const node of path) {
    if (nodeTagName(node) === MEDIA_CONTROL_TAG) return false;
    if (isInteractiveNode(node)) {
      // Only counts as a media-control interactive element if a media-control card encloses it.
      return path.some((ancestor) => nodeTagName(ancestor) === MEDIA_CONTROL_TAG);
    }
  }
  return false;
}

/**
 * Returns the target `hui-media-control-card` and its entity ID when `event` is a
 * non-button click on a media-control card, or `null` otherwise.
 */
export function findMediaControlMoreInfoTarget(event: Event): MediaControlMoreInfoTarget | null {
  if (event.defaultPrevented) return null;
  if (typeof MouseEvent !== "undefined" && event instanceof MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return null;
    }
  }
  const path = eventPath(event);
  for (let i = 0; i < path.length; i += 1) {
    const node = path[i];
    const tag = nodeTagName(node);
    if (tag === MEDIA_CONTROL_TAG) {
      const entityId = resolveMediaControlEntity(path, i);
      if (!entityId) return null;
      return { card: node as EventTarget, entityId };
    }
    if (isInteractiveNode(node)) return null;
  }
  return null;
}

/** Dispatches `hass-more-info` when `event` is a non-button click on a `hui-media-control-card`. */
export function handleMediaControlCardClick(event: Event): boolean {
  const target = findMediaControlMoreInfoTarget(event);
  if (!target) return false;
  const detail = { entityId: target.entityId };
  const moreInfo =
    typeof CustomEvent === "function"
      ? new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail })
      : Object.assign(new Event("hass-more-info", { bubbles: true, composed: true }), { detail });
  target.card.dispatchEvent(moreInfo);
  return true;
}

/**
 * Bind delegated `hui-media-control-card` click handling on `root`, ignoring clicks
 * whose `pointerdown` started on an interactive control (such as dragging the seek slider).
 */
export function bindMediaControlClicks(root: EventTarget): () => void {
  let startedOnInteractive = false;

  const onPointerDown = (event: Event): void => {
    startedOnInteractive = eventTargetsMediaControlButton(event);
  };

  const onClick = (event: Event): void => {
    if (startedOnInteractive) {
      startedOnInteractive = false;
      return;
    }
    handleMediaControlCardClick(event);
  };

  root.addEventListener("pointerdown", onPointerDown, true);
  root.addEventListener("click", onClick);

  return () => {
    root.removeEventListener("pointerdown", onPointerDown, true);
    root.removeEventListener("click", onClick);
  };
}
