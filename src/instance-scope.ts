export const INSTANCE_SCOPE_SEPARATOR = "@";

export type CardInstanceKind = "area" | "floor" | "floors";

export interface ResolvedInstanceScope {
  scope: string;
  explicit: boolean;
}

const PREVIEW_HOST_TAGS = new Set([
  "hui-card-preview",
  "hui-dialog-edit-card",
  "hui-dialog-create-card",
]);

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function scopedStateId(entityId: string, instanceId?: string): string {
  const scope = instanceId?.trim();
  if (!scope) return entityId;
  return `${entityId}${INSTANCE_SCOPE_SEPARATOR}${scope}`;
}

export function splitScopedStateId(scopedId: string): { entityId: string; instanceId?: string } {
  const index = scopedId.indexOf(INSTANCE_SCOPE_SEPARATOR);
  if (index === -1) return { entityId: scopedId };
  const entityId = scopedId.slice(0, index);
  const instanceId = scopedId.slice(index + 1);
  return instanceId ? { entityId, instanceId } : { entityId };
}

export function parseInstanceId(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error("instance_id must be a string");
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function createInstanceId(length = 10): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === "function") {
    const bytes = new Uint8Array(length);
    cryptoApi.getRandomValues(bytes);
    let out = "";
    for (let i = 0; i < length; i += 1) {
      out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
    }
    return out;
  }
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)];
  }
  return out;
}

export function normalizeLocationPath(pathname?: string): string {
  const raw = pathname ?? globalThis.window?.location?.pathname ?? "";
  const cleaned = raw
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/{2,}/g, "/");
  return cleaned.length > 0 ? cleaned : "default";
}

export function pathFallbackScope(kind: CardInstanceKind, pathname?: string, ordinal = 0): string {
  const base = `path:${normalizeLocationPath(pathname)}`;
  const kindSuffix = kind === "floors" ? ":floors" : "";
  const dupSuffix = ordinal > 0 ? `#${ordinal + 1}` : "";
  return `${base}${kindSuffix}${dupSuffix}`;
}

export function floorChildAreaScope(floorScope: string, explicit: boolean, fromFloorsCard: boolean): string {
  if (explicit || fromFloorsCard) return floorScope;
  return `${floorScope}:floor`;
}

function composedParent(node: Node | null | undefined): Node | null {
  if (!node) return null;
  if (node.parentNode) return node.parentNode;
  const maybeHost = (node as { host?: unknown }).host;
  return maybeHost && typeof maybeHost === "object" ? (maybeHost as Node) : null;
}

export function isInCardPreview(node: Node | null | undefined): boolean {
  let current: Node | null = node ?? null;
  let depth = 0;
  while (current && depth < 64) {
    const localName = (current as { localName?: unknown }).localName;
    if (typeof localName === "string" && PREVIEW_HOST_TAGS.has(localName.toLowerCase())) {
      return true;
    }
    current = composedParent(current);
    depth += 1;
  }
  return false;
}

export function isLocalDevElement(el: { localName?: unknown } | null | undefined): boolean {
  const name = el?.localName;
  return typeof name === "string" && name.toLowerCase().endsWith("-local");
}

function ancestorChain(node: Node): Node[] {
  const chain: Node[] = [];
  let current: Node | null = node;
  let depth = 0;
  while (current && depth < 128) {
    chain.push(current);
    current = composedParent(current);
    depth += 1;
  }
  chain.reverse();
  return chain;
}

function childIndex(parent: Node | null, child: Node): number {
  const children = parent?.childNodes;
  if (!children) return -1;
  for (let i = 0; i < children.length; i += 1) {
    if (children[i] === child) return i;
  }
  return -1;
}

export function compareComposedDocumentOrder(a: Node, b: Node): number {
  if (a === b) return 0;
  const chainA = ancestorChain(a);
  const chainB = ancestorChain(b);
  const limit = Math.min(chainA.length, chainB.length);
  let diverge = 0;
  while (diverge < limit && chainA[diverge] === chainB[diverge]) {
    diverge += 1;
  }
  if (diverge === limit) {
    return chainA.length - chainB.length;
  }
  const nodeA = chainA[diverge];
  const nodeB = chainB[diverge];
  if (typeof nodeA.compareDocumentPosition === "function") {
    const pos = nodeA.compareDocumentPosition(nodeB);
    if (pos & 4) return -1; // DOCUMENT_POSITION_FOLLOWING
    if (pos & 2) return 1; // DOCUMENT_POSITION_PRECEDING
  }
  const parent = diverge > 0 ? chainA[diverge - 1] : null;
  const idxA = childIndex(parent, nodeA);
  const idxB = childIndex(parent, nodeB);
  if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxA - idxB;
  return 0;
}

interface RegisteredInstance {
  el: Node;
  kind: CardInstanceKind;
  targetId: string;
  explicitScope?: string;
  inherited: boolean;
  pathname: string;
  inPreview: boolean;
  onPeerChange?: () => void;
}

const registry = new Map<Node, RegisteredInstance>();

function notifyPeers(
  kind: CardInstanceKind,
  targetId: string,
  exclude?: Node,
): void {
  for (const [node, entry] of registry.entries()) {
    if (node === exclude) continue;
    if (entry.kind === kind && entry.targetId === targetId) {
      entry.onPeerChange?.();
    }
  }
}

export function registerCardInstance(
  el: Node,
  info: {
    kind: CardInstanceKind;
    targetId: string;
    explicitScope?: string;
    inherited?: boolean;
    pathname?: string;
    inPreview?: boolean;
    onPeerChange?: () => void;
  },
): void {
  const prev = registry.get(el);
  const next: RegisteredInstance = {
    el,
    kind: info.kind,
    targetId: info.targetId,
    explicitScope: info.explicitScope,
    inherited: Boolean(info.inherited),
    pathname: normalizeLocationPath(info.pathname),
    inPreview: info.inPreview ?? isInCardPreview(el),
    onPeerChange: info.onPeerChange,
  };
  const changed =
    !prev ||
    prev.kind !== next.kind ||
    prev.targetId !== next.targetId ||
    prev.explicitScope !== next.explicitScope ||
    prev.inherited !== next.inherited ||
    prev.pathname !== next.pathname ||
    prev.inPreview !== next.inPreview;
  registry.set(el, next);
  if (!changed) return;
  if (prev && !prev.inPreview && (prev.kind !== next.kind || prev.targetId !== next.targetId)) {
    notifyPeers(prev.kind, prev.targetId, el);
  }
  if (!next.inPreview || (prev && !prev.inPreview)) {
    notifyPeers(next.kind, next.targetId, el);
  }
}

export function unregisterCardInstance(el: Node): void {
  const prev = registry.get(el);
  if (!prev) return;
  registry.delete(el);
  if (!prev.inPreview) notifyPeers(prev.kind, prev.targetId, el);
}

/**
 * Resolve a standalone card's instance scope.
 * Cards with an explicit `instance_id` use it directly.
 * Cards without an explicit `instance_id` derive a deterministic location scope
 * (`path:<pathname>`, plus `#2`, `#3` in DOM order when multiple unscoped cards
 * for the same target appear on the same view).
 */
export function resolveCardInstanceScope(
  el: Node,
  options: {
    kind: CardInstanceKind;
    targetId: string;
    explicitInstanceId?: string;
    inheritedScope?: ResolvedInstanceScope;
    pathname?: string;
    inPreview?: boolean;
  },
): ResolvedInstanceScope {
  if (options.inheritedScope) {
    return { ...options.inheritedScope };
  }
  const explicit = options.explicitInstanceId?.trim();
  if (explicit) {
    return { scope: explicit, explicit: true };
  }
  const pathname = normalizeLocationPath(options.pathname);
  const inPreview = options.inPreview ?? isInCardPreview(el);
  if (inPreview) {
    return { scope: pathFallbackScope(options.kind, pathname, 0), explicit: false };
  }
  const peers: Node[] = [];
  for (const entry of registry.values()) {
    if (
      entry.kind === options.kind &&
      entry.targetId === options.targetId &&
      !entry.explicitScope &&
      !entry.inherited &&
      !entry.inPreview &&
      entry.pathname === pathname
    ) {
      peers.push(entry.el);
    }
  }
  if (!peers.includes(el)) peers.push(el);
  peers.sort(compareComposedDocumentOrder);
  const ordinal = Math.max(0, peers.indexOf(el));
  return { scope: pathFallbackScope(options.kind, pathname, ordinal), explicit: false };
}

/**
 * When multiple live Area Cards for the same `areaId` are mounted on the same view,
 * the first card in DOM order keeps `#area-<areaId>` and additional cards get a
 * unique suffix so their Bubble popups do not collide.
 */
export function resolvePopupHashSuffix(
  el: Node,
  areaId: string,
  scope: string,
  inPreview?: boolean,
): string | undefined {
  const preview = inPreview ?? isInCardPreview(el);
  if (preview) return undefined;
  const peers: Node[] = [];
  for (const entry of registry.values()) {
    if (entry.kind === "area" && entry.targetId === areaId && !entry.inPreview) {
      peers.push(entry.el);
    }
  }
  if (!peers.includes(el)) peers.push(el);
  if (peers.length <= 1) return undefined;
  peers.sort(compareComposedDocumentOrder);
  const ordinal = peers.indexOf(el);
  if (ordinal <= 0) return undefined;
  const cleanScope = scope.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleanScope ? `${cleanScope}-${ordinal + 1}` : String(ordinal + 1);
}

export function resetInstanceRegistryForTests(): void {
  registry.clear();
}
