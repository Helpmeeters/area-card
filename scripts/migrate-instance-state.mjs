#!/usr/bin/env node
/**
 * One-off migration tool for moving legacy unscoped Area Card / Floor Card
 * frontend user data (`area-card-*:<id>`) to card-instance-scoped keys
 * (`area-card-*:<id>@<instance_id>`) and pinning explicit `instance_id`s on
 * a Lovelace dashboard (default: Wonderwood / `dynamic-home`).
 *
 * Usage:
 *   node scripts/migrate-instance-state.mjs                         # dry-run on Wonderwood (dynamic-home)
 *   node scripts/migrate-instance-state.mjs --apply                 # apply to Wonderwood
 *   node scripts/migrate-instance-state.mjs --dashboard mobile --apply
 *   node scripts/migrate-instance-state.mjs --dashboard dynamic-home --user-data-only --apply
 *   node scripts/migrate-instance-state.mjs --dashboard dynamic-home-local --include-local --apply
 *
 * Credentials:
 *   Reads HASS_URL and HASS_TOKEN from environment variables, falling back to
 *   --env-file (default: /Users/andrewreutter/.hermes/.env). Never prints tokens.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const AREA_KEY_PREFIXES = [
  "area-card-pinned:",
  "area-card-background:",
  "area-card-battery:",
  "area-card-order:",
  "area-card-group-ignore:",
  "area-card-thermostat-card:",
];

export const FLOOR_KEY_PREFIXES = [
  "area-card-floor-expanded:",
  "area-card-floor-collapsed-areas:",
  "area-card-floor-sort-presence:",
  "area-card-floor-content:",
];

export const INSTANCE_MIGRATIONS_KEY = "area-card-instance-migrations";

const DEFAULT_ENV_FILE = "/Users/andrewreutter/.hermes/.env";

function slugify(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "card";
}

function normalizePath(dashboard, viewPath) {
  const parts = [dashboard, viewPath]
    .map((p) => String(p ?? "").trim().replace(/^\/+|\/+$/g, ""))
    .filter(Boolean);
  return parts.join("/") || "default";
}

function legacyCameraFromPins(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const modes = new Map();
  const order = [];
  for (const entry of parsed) {
    if (typeof entry === "string" && entry.length > 0) {
      if (!modes.has(entry)) order.push(entry);
      modes.set(entry, "always");
    } else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const id = entry.id;
      const mode = entry.mode;
      if (typeof id === "string" && id.length > 0 && typeof mode === "string") {
        if (!modes.has(id)) order.push(id);
        modes.set(id, mode);
      }
    }
  }
  for (const id of order) {
    if (modes.get(id) === "background") return id;
  }
  return null;
}

function cardKindFor(type, includeLocal) {
  if (type === "custom:area-card" || (includeLocal && type === "custom:area-card-local")) return "area";
  if (type === "custom:floor-card" || (includeLocal && type === "custom:floor-card-local")) return "floor";
  if (type === "custom:floors-card" || (includeLocal && type === "custom:floors-card-local")) return "floors";
  return null;
}

function walkCardTree(node, viewPath, visitor) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walkCardTree(item, viewPath, visitor);
    return;
  }
  if (typeof node.type === "string") {
    visitor(node, viewPath);
  }
  if (Array.isArray(node.cards)) {
    for (const child of node.cards) walkCardTree(child, viewPath, visitor);
  }
  if (node.card && typeof node.card === "object") {
    walkCardTree(node.card, viewPath, visitor);
  }
  if (Array.isArray(node.elements)) {
    for (const child of node.elements) walkCardTree(child, viewPath, visitor);
  }
  if (node.states && typeof node.states === "object" && !Array.isArray(node.states)) {
    for (const child of Object.values(node.states)) {
      if (child && typeof child === "object") walkCardTree(child, viewPath, visitor);
    }
  }
}

function collectDashboardCards(lovelaceConfig, includeLocal) {
  const found = [];
  const views = Array.isArray(lovelaceConfig?.views) ? lovelaceConfig.views : [];
  views.forEach((view, index) => {
    if (!view || typeof view !== "object") return;
    const viewPath =
      typeof view.path === "string" && view.path.trim().length > 0
        ? view.path.trim()
        : String(index);
    const visit = (card, vp) => {
      const kind = cardKindFor(card.type, includeLocal);
      if (!kind) return;
      if (kind === "area" && card.demo === true) return;
      found.push({ card, kind, viewPath: vp });
    };
    if (Array.isArray(view.cards)) {
      walkCardTree(view.cards, viewPath, visit);
    }
    if (Array.isArray(view.sections)) {
      for (const section of view.sections) {
        if (section && typeof section === "object" && Array.isArray(section.cards)) {
          walkCardTree(section.cards, viewPath, visit);
        }
      }
    }
  });
  return found;
}

function uniqueInstanceId(base, usedIds) {
  if (!usedIds.has(base)) {
    usedIds.add(base);
    return base;
  }
  let n = 2;
  while (usedIds.has(`${base}-${n}`)) n += 1;
  const candidate = `${base}-${n}`;
  usedIds.add(candidate);
  return candidate;
}

function hasUsableValue(obj, key) {
  if (!obj || typeof obj !== "object") return false;
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return false;
  return obj[key] !== null && obj[key] !== undefined;
}

function shallowStringMapEqual(a, b) {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

/**
 * Pure migration planner (exported for unit tests).
 *
 * Returns:
 *   - nextLovelaceConfig: cloned dashboard config with `instance_id` assigned
 *   - dashboardChanged: boolean (true if any card received a new `instance_id`)
 *   - assignedCards: list of `{ kind, target, viewPath, instanceId, added }`
 *   - userDataWrites: list of `{ key, value, fromKey }` to apply via `frontend/set_user_data`
 */
export function planDashboardMigration({
  dashboard = "dynamic-home",
  lovelaceConfig,
  areas = [],
  floors = [],
  userData = {},
  includeLocal = false,
}) {
  const nextLovelaceConfig = structuredClone(lovelaceConfig ?? {});
  const cards = collectDashboardCards(nextLovelaceConfig, includeLocal);
  const usedIds = new Set();
  for (const { card } of cards) {
    if (typeof card.instance_id === "string" && card.instance_id.trim().length > 0) {
      usedIds.add(card.instance_id.trim());
    }
  }

  const dashSlug = slugify(dashboard);
  const assignedCards = [];
  let dashboardChanged = false;

  const areaTargets = new Map();
  const floorTargets = new Map();

  const areasByFloor = new Map();
  const allFlooredAreas = [];
  for (const area of areas) {
    if (!area || typeof area.area_id !== "string" || !area.area_id) continue;
    if (typeof area.floor_id === "string" && area.floor_id) {
      let list = areasByFloor.get(area.floor_id);
      if (!list) {
        list = [];
        areasByFloor.set(area.floor_id, list);
      }
      list.push(area.area_id);
      allFlooredAreas.push(area.area_id);
    }
  }

  const allFloorIds = floors
    .map((f) => (f && typeof f.floor_id === "string" ? f.floor_id : ""))
    .filter(Boolean);

  for (const { card, kind, viewPath } of cards) {
    const existing =
      typeof card.instance_id === "string" && card.instance_id.trim().length > 0
        ? card.instance_id.trim()
        : null;
    const target =
      kind === "area"
        ? typeof card.area === "string" ? card.area.trim() : ""
        : kind === "floor"
          ? typeof card.floor === "string" ? card.floor.trim() : ""
          : "all";
    if ((kind === "area" || kind === "floor") && !target) continue;

    let instanceId = existing;
    let added = false;
    if (!instanceId) {
      const base =
        kind === "floors" ? `${dashSlug}-floors` : `${dashSlug}-${slugify(target)}`;
      instanceId = uniqueInstanceId(base, usedIds);
      card.instance_id = instanceId;
      dashboardChanged = true;
      added = true;
    }

    assignedCards.push({ kind, target, viewPath, instanceId, added });

    const routePath = normalizePath(dashboard, viewPath);
    if (kind === "area") {
      if (!areaTargets.has(target)) {
        areaTargets.set(target, {
          instanceId,
          fallbackScopes: [`path:${routePath}`, `path:${dashSlug}`],
        });
      }
    } else if (kind === "floor") {
      if (!floorTargets.has(target)) {
        floorTargets.set(target, {
          instanceId,
          fallbackScopes: [`path:${routePath}`, `path:${dashSlug}`],
        });
      }
      for (const areaId of areasByFloor.get(target) ?? []) {
        if (!areaTargets.has(areaId)) {
          areaTargets.set(areaId, {
            instanceId,
            fallbackScopes: [`path:${routePath}:floor`, `path:${dashSlug}:floor`],
          });
        }
      }
    } else if (kind === "floors") {
      for (const floorId of allFloorIds) {
        if (!floorTargets.has(floorId)) {
          floorTargets.set(floorId, {
            instanceId,
            fallbackScopes: [`path:${routePath}:floors`, `path:${dashSlug}:floors`],
          });
        }
      }
      for (const areaId of allFlooredAreas) {
        if (!areaTargets.has(areaId)) {
          areaTargets.set(areaId, {
            instanceId,
            fallbackScopes: [`path:${routePath}:floors`, `path:${dashSlug}:floors`],
          });
        }
      }
    }
  }

  const userDataWrites = [];
  const existingMigrations = {};
  const rawMigrations = userData?.[INSTANCE_MIGRATIONS_KEY];
  if (rawMigrations && typeof rawMigrations === "object" && !Array.isArray(rawMigrations)) {
    for (const [k, v] of Object.entries(rawMigrations)) {
      if (typeof v === "string" && v.trim().length > 0) existingMigrations[k] = v.trim();
    }
  }
  const nextMigrations = { ...existingMigrations };

  const pickSource = (prefix, id, fallbackScopes) => {
    for (const scope of fallbackScopes) {
      const candidate = `${prefix}${id}@${scope}`;
      if (hasUsableValue(userData, candidate)) {
        return { key: candidate, value: userData[candidate] };
      }
    }
    const legacy = `${prefix}${id}`;
    if (hasUsableValue(userData, legacy)) {
      return { key: legacy, value: userData[legacy] };
    }
    return null;
  };

  for (const [areaId, target] of areaTargets.entries()) {
    let sawAreaData = false;
    let pinSourceValue;
    let hasBackground = false;
    for (const prefix of AREA_KEY_PREFIXES) {
      const targetKey = `${prefix}${areaId}@${target.instanceId}`;
      const alreadyAtTarget = hasUsableValue(userData, targetKey);
      const source = pickSource(prefix, areaId, target.fallbackScopes);
      if (prefix === "area-card-pinned:" && source) {
        pinSourceValue = source.value;
      }
      if (prefix === "area-card-background:" && (alreadyAtTarget || source)) {
        hasBackground = true;
      }
      if (source) sawAreaData = true;
      if (alreadyAtTarget || !source) continue;
      userDataWrites.push({ key: targetKey, value: source.value, fromKey: source.key });
    }
    if (!hasBackground && pinSourceValue !== undefined) {
      const legacyCamera = legacyCameraFromPins(pinSourceValue);
      if (legacyCamera) {
        const bgTargetKey = `area-card-background:${areaId}@${target.instanceId}`;
        if (!hasUsableValue(userData, bgTargetKey)) {
          userDataWrites.push({
            key: bgTargetKey,
            value: { mode: "camera", entityId: legacyCamera },
            fromKey: `area-card-pinned:${areaId}`,
          });
          sawAreaData = true;
        }
      }
    }
    const claimKey = `area:${areaId}`;
    if (sawAreaData && !nextMigrations[claimKey]) {
      nextMigrations[claimKey] = target.instanceId;
    }
  }

  for (const [floorId, target] of floorTargets.entries()) {
    let sawFloorData = false;
    for (const prefix of FLOOR_KEY_PREFIXES) {
      const targetKey = `${prefix}${floorId}@${target.instanceId}`;
      const alreadyAtTarget = hasUsableValue(userData, targetKey);
      const source = pickSource(prefix, floorId, target.fallbackScopes);
      if (source) sawFloorData = true;
      if (alreadyAtTarget || !source) continue;
      userDataWrites.push({ key: targetKey, value: source.value, fromKey: source.key });
    }
    const claimKey = `floor:${floorId}`;
    if (sawFloorData && !nextMigrations[claimKey]) {
      nextMigrations[claimKey] = target.instanceId;
    }
  }

  if (!shallowStringMapEqual(existingMigrations, nextMigrations)) {
    userDataWrites.push({
      key: INSTANCE_MIGRATIONS_KEY,
      value: nextMigrations,
      fromKey: null,
    });
  }

  return {
    nextLovelaceConfig,
    dashboardChanged,
    assignedCards,
    userDataWrites,
  };
}

function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split("\n")
      .flatMap((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) return [];
        const i = trimmed.indexOf("=");
        if (i < 1) return [];
        let value = trimmed.slice(i + 1);
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        return [[trimmed.slice(0, i), value]];
      }),
  );
}

function parseArgs(argv) {
  const opts = {
    dashboard: "dynamic-home",
    apply: false,
    userDataOnly: false,
    includeLocal: false,
    envFile: DEFAULT_ENV_FILE,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--dry-run") opts.apply = false;
    else if (arg === "--user-data-only") opts.userDataOnly = true;
    else if (arg === "--include-local") opts.includeLocal = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--dashboard" && argv[i + 1]) opts.dashboard = argv[++i];
    else if (arg === "--env-file" && argv[i + 1]) opts.envFile = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

async function connectHass(hassUrl, hassToken) {
  const base = hassUrl.replace(/\/$/, "");
  const ws = new WebSocket(base.replace(/^http/, "ws") + "/api/websocket");
  const pending = new Map();
  let nextId = 1;

  function call(type, fields = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`WebSocket timeout for ${type}`)), 90_000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.success === false) {
          reject(new Error(`${type} failed: ${msg.error?.message ?? JSON.stringify(msg.error)}`));
          return;
        }
        resolve(msg.result);
      });
      ws.send(JSON.stringify({ id, type, ...fields }));
    });
  }

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WebSocket auth timeout")), 15_000);
    ws.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("WebSocket connection error"));
    });
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.type === "auth_required") {
        ws.send(JSON.stringify({ type: "auth", access_token: hassToken }));
        return;
      }
      if (msg.type === "auth_ok") {
        clearTimeout(timer);
        resolve();
        return;
      }
      if (msg.type === "auth_invalid") {
        clearTimeout(timer);
        reject(new Error("Home Assistant auth_invalid"));
        return;
      }
      pending.get(msg.id)?.(msg);
    });
  });

  return { call, close: () => ws.close() };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      [
        "Usage: node scripts/migrate-instance-state.mjs [options]",
        "",
        "Options:",
        "  --dashboard <url_path>  Lovelace dashboard url_path (default: dynamic-home)",
        "  --dry-run               Preview changes without writing (default)",
        "  --apply                 Write instance_ids and migrated user-data keys to HA",
        "  --user-data-only        Migrate user data without modifying the dashboard config",
        "  --include-local         Also match *-local dev cards (for dynamic-home-local)",
        `  --env-file <path>       Fallback .env file (default: ${DEFAULT_ENV_FILE})`,
      ].join("\n"),
    );
    return;
  }

  const fileEnv = parseEnvFile(opts.envFile);
  const hassUrl = process.env.HASS_URL || fileEnv.HASS_URL;
  const hassToken = process.env.HASS_TOKEN || fileEnv.HASS_TOKEN;
  if (!hassUrl || !hassToken) {
    throw new Error(
      `HASS_URL and HASS_TOKEN must be set in the environment or in ${opts.envFile}`,
    );
  }

  const client = await connectHass(hassUrl, hassToken);
  try {
    const [lovelaceConfig, areas, floors, userDataResp] = await Promise.all([
      client.call("lovelace/config", { url_path: opts.dashboard }),
      client.call("config/area_registry/list"),
      client.call("config/floor_registry/list"),
      client.call("frontend/get_user_data"),
    ]);
    const userData = userDataResp?.value ?? {};

    const plan = planDashboardMigration({
      dashboard: opts.dashboard,
      lovelaceConfig,
      areas,
      floors,
      userData,
      includeLocal: opts.includeLocal,
    });

    console.log(`Dashboard: ${opts.dashboard} (${opts.apply ? "APPLY" : "DRY-RUN"})`);
    console.log(`Cards matched: ${plan.assignedCards.length}`);
    for (const c of plan.assignedCards) {
      const status = c.added ? "ADD instance_id" : "KEEP instance_id";
      console.log(`  [${status}] ${c.kind}(${c.target}) on view "${c.viewPath}" -> ${c.instanceId}`);
    }
    console.log(`User-data writes planned: ${plan.userDataWrites.length}`);
    for (const w of plan.userDataWrites) {
      const src = w.fromKey ? ` <- ${w.fromKey}` : "";
      console.log(`  ${w.key}${src}`);
    }

    if (!opts.apply) {
      console.log("\nDry run complete. Re-run with --apply to persist these changes.");
      return;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const lovelaceBackup = `/tmp/area-card-migrate-${slugify(opts.dashboard)}-lovelace-${stamp}.json`;
    const userDataBackup = `/tmp/area-card-migrate-${slugify(opts.dashboard)}-userdata-${stamp}.json`;
    writeFileSync(lovelaceBackup, JSON.stringify(lovelaceConfig, null, 2));
    writeFileSync(userDataBackup, JSON.stringify(userData, null, 2));
    console.log(`Snapshots written to:\n  ${lovelaceBackup}\n  ${userDataBackup}`);

    let effectivePlan = plan;
    if (!opts.userDataOnly && plan.dashboardChanged) {
      const freshConfig = await client.call("lovelace/config", { url_path: opts.dashboard });
      writeFileSync(lovelaceBackup, JSON.stringify(freshConfig, null, 2));
      effectivePlan = planDashboardMigration({
        dashboard: opts.dashboard,
        lovelaceConfig: freshConfig,
        areas,
        floors,
        userData,
        includeLocal: opts.includeLocal,
      });
      await client.call("lovelace/config/save", {
        url_path: opts.dashboard,
        config: effectivePlan.nextLovelaceConfig,
      });
      const verified = await client.call("lovelace/config", { url_path: opts.dashboard });
      const verifiedCards = collectDashboardCards(verified, opts.includeLocal);
      const missingIds = verifiedCards.filter(
        ({ card }) => typeof card.instance_id !== "string" || card.instance_id.trim().length === 0,
      );
      if (missingIds.length > 0) {
        throw new Error(`Dashboard verification failed: ${missingIds.length} cards still lack instance_id`);
      }
      console.log(`Dashboard "${opts.dashboard}" saved and verified.`);
    } else if (opts.userDataOnly) {
      console.log("Skipped dashboard save (--user-data-only).");
    } else {
      console.log("Dashboard already has instance_ids on all matched cards.");
    }

    for (const write of effectivePlan.userDataWrites) {
      await client.call("frontend/set_user_data", { key: write.key, value: write.value });
    }

    if (effectivePlan.userDataWrites.length > 0) {
      const verifiedUserData = (await client.call("frontend/get_user_data"))?.value ?? {};
      const missingKeys = effectivePlan.userDataWrites
        .map((w) => w.key)
        .filter((key) => !Object.prototype.hasOwnProperty.call(verifiedUserData, key));
      if (missingKeys.length > 0) {
        throw new Error(`User-data verification failed; missing keys: ${missingKeys.join(", ")}`);
      }
      console.log(`User data migrated and verified (${effectivePlan.userDataWrites.length} keys written).`);
    } else {
      console.log("No user-data keys needed migration.");
    }
  } finally {
    client.close();
  }
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
