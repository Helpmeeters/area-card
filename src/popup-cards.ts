import { adaptiveLightingCardConfig, manualHoldsForLight } from "./adaptive-lighting";
import { alarmPanelCardConfig } from "./alarm-panel-card";
import { alarmoCardType } from "./alarmo-card";
import { bermudaMusicCardType } from "./bermuda-music-card";
import { formatBermudaDistance, type BermudaLocatedEntity } from "./bermuda";
import { CAMERA_ROW_TAG } from "./camera-detections";
import { formatDeviceSensors, sensorLabel } from "./device-row";
import { mergeEntityOrder, type AreaEntityOrder } from "./entity-order";
import { kioskSatelliteCardType } from "./kiosk-card";
import { lightTintBackgroundStyles, type RgbColor } from "./light-tint";
import { stripRoomName } from "./names";
import { pictureBackgroundStyles } from "./picture";
import { popupChromeStyles } from "./popup-chrome";
import { readViewportWidth, rowColumns, type HalfRowOptions, type LineMeasure } from "./row-width";
import { rollupLabel, sectionColor, sectionIcon, sectionRollups, sectionTitle, type RollupId } from "./rollups";
import type { AlarmKeypadItem, AlarmSystemItem, AreaSections, EntityState, SatelliteItem } from "./sections";
import { buildThermostatCardConfig, type ThermostatCardChoice } from "./thermostat-card";
import { areaHash, BUBBLE_CARD_TYPE, mushroomCardType, SECTION_CARD_TYPE } from "./tags";

const FULL = { columns: 12 };
const UNAVAILABLE = "Unavailable";
/** Icon tap toggles the entity; tapping the title or rest of the row opens more-info. */
const TOGGLE_ON_ICON_ACTIONS = {
  tap_action: { action: "more-info" },
  hold_action: { action: "more-info" },
  double_tap_action: { action: "none" },
  icon_tap_action: { action: "toggle" },
  icon_hold_action: { action: "more-info" },
  icon_double_tap_action: { action: "none" },
} as const;

export interface PopupLayout {
  viewportWidth?: number;
  measure?: LineMeasure;
  formatEntityState?: (state: EntityState, sample?: string) => string;
  /**
   * Write the known title, icon, and state instead of a Jinja template.
   * Demo entities are not in Home Assistant, so a template round-trip cannot see them.
   */
  literalState?: boolean;
  entityOrder?: AreaEntityOrder;
  lightTint?: RgbColor | null;
  /** Optional popup hash override (defaults to `areaHash(areaId)`). */
  popupHash?: string;
  /** Optional thermostat card override for `climate.*` rows. */
  thermostatCard?: ThermostatCardChoice;
}

interface RowLayout {
  viewportWidth: number;
  measure?: LineMeasure;
  formatEntityState?: PopupLayout["formatEntityState"];
  literalState: boolean;
  entityOrder?: AreaEntityOrder;
  thermostatCard?: ThermostatCardChoice;
}
const LIGHT_ROW = "custom:area-card-light-row";
const CAMERA_ROW = `custom:${CAMERA_ROW_TAG}`;
const DEVICE_ROW = "custom:area-card-device-row";
const SECTION_TITLE = "custom:area-card-section-title";
const STATUS_HEADING = {
  title: "Status",
  icon: "mdi:list-status",
  color: "var(--primary-text-color)",
};

export function buildPopupConfig(
  areaId: string,
  name: string,
  icon: string,
  sections: AreaSections,
  states: Record<string, EntityState> = {},
  picture?: string | null,
  disabledAutomations: ReadonlySet<string> = new Set(),
  layout?: PopupLayout,
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    type: BUBBLE_CARD_TYPE,
    card_type: "pop-up",
    hash: layout?.popupHash ?? areaHash(areaId),
    name,
    icon,
    hide_backdrop: true,
    close_by_clicking_outside: false,
    slide_to_close: false,
    bg_blur: 0,
    bg_opacity: 100,
    shadow_opacity: 0,
    width_desktop: "100vw",
    margin: "0px",
    margin_top_desktop: "0px",
    margin_top_mobile: "0px",
    background_update: true,
    cards: buildRoomPageCards(sections, states, name, disabledAutomations, layout),
  };
  const pictureStyles = picture ? pictureBackgroundStyles(picture, "popup") : undefined;
  const tintStyles =
    !picture && layout?.lightTint ? lightTintBackgroundStyles(layout.lightTint, "popup") : undefined;
  config.styles = popupChromeStyles(pictureStyles, tintStyles);
  return config;
}

export const POPUP_SECTION_ORDER = [
  "status",
  "climate",
  "lights",
  "media",
  "security",
  "switches",
  "occupancy",
  "openings",
  "sensors",
  "locks",
  "vacuums",
  "buttons",
  "scenes",
  "scripts",
  "helpers",
  "automations",
] as const;

export type PopupSectionId = (typeof POPUP_SECTION_ORDER)[number];

/**
 * Full-width (12-col) room-page bands: `status` is always a full-width top strip,
 * and `security` spans full width when showing multiple cameras side-by-side.
 * A single camera, alarms alone, and every other section flow into the column layout.
 */
export function sectionCardColumns(id: PopupSectionId, cameraCount = 0): 6 | 12 {
  if (id === "status") return 12;
  if (id === "security" && cameraCount > 1) return 12;
  return 6;
}

/** Room page cards: each non-empty section becomes its own card on the page in `POPUP_SECTION_ORDER`. */
export function buildRoomPageCards(
  sections: AreaSections,
  states: Record<string, EntityState> = {},
  roomName = "",
  disabledAutomations: ReadonlySet<string> = new Set(),
  layout?: PopupLayout,
): Record<string, unknown>[] {
  const rows = resolveLayout(layout);
  const cards: Record<string, unknown>[] = [];
  for (const id of POPUP_SECTION_ORDER) {
    const body = sectionBody(id, sections, states, roomName, disabledAutomations, rows);
    if (body.length === 0) continue;
    const heading = sectionHeading(id);
    cards.push({
      type: SECTION_CARD_TYPE,
      section: id,
      title: heading.title,
      icon: heading.icon,
      color: heading.color,
      cards: body,
      grid_options: { columns: sectionCardColumns(id, id === "security" ? sections.cameras.length : 0) },
    });
  }
  return cards;
}

/** Unwrap room-page section cards into the flat list of inner entity/row cards (for pinning and lookup). */
export function flattenPopupCards(cards: unknown): Record<string, unknown>[] {
  if (!Array.isArray(cards)) return [];
  const flat: Record<string, unknown>[] = [];
  for (const card of cards) {
    if (!card || typeof card !== "object" || Array.isArray(card)) continue;
    const record = card as Record<string, unknown>;
    if (record.type === SECTION_CARD_TYPE && Array.isArray(record.cards)) {
      for (const inner of record.cards) {
        if (inner && typeof inner === "object" && !Array.isArray(inner)) {
          flat.push(inner as Record<string, unknown>);
        }
      }
      continue;
    }
    flat.push(record);
  }
  return flat;
}

export function buildPopupCards(
  sections: AreaSections,
  states: Record<string, EntityState> = {},
  roomName = "",
  disabledAutomations: ReadonlySet<string> = new Set(),
  layout?: PopupLayout,
): Record<string, unknown>[] {
  const rows = resolveLayout(layout);
  const cards: Record<string, unknown>[] = [];
  for (const id of POPUP_SECTION_ORDER) {
    const body = sectionBody(id, sections, states, roomName, disabledAutomations, rows);
    if (body.length === 0) continue;
    cards.push(titleCard(id), ...body);
  }
  return cards;
}

/**
 * Entity rows for one section inside an already-built popup card list.
 * Skips that section's own heading and stops at the next section heading.
 * Group subheadings and every entity row stay, whether or not the entity is pinned.
 */
export function sectionCardsFromPopup(
  cards: readonly Record<string, unknown>[],
  section: RollupId,
): Record<string, unknown>[] {
  for (const card of cards) {
    if (card.type === SECTION_CARD_TYPE && card.section === section && Array.isArray(card.cards)) {
      return card.cards.filter(
        (inner): inner is Record<string, unknown> =>
          Boolean(inner) && typeof inner === "object" && !Array.isArray(inner),
      );
    }
  }
  const result: Record<string, unknown>[] = [];
  let active = false;
  for (const card of cards) {
    if (isTopSectionTitle(card)) {
      if (active) break;
      if (card.section === section) active = true;
      continue;
    }
    if (active) result.push(card);
  }
  return result;
}

function isTopSectionTitle(card: Record<string, unknown>): boolean {
  return card.type === SECTION_TITLE && card.variant !== "group" && typeof card.section === "string";
}

/** Heading and rows for one popup section. Empty when that section has nothing to show. */
export function sectionPopupCards(
  id: RollupId,
  sections: AreaSections,
  states: Record<string, EntityState> = {},
  roomName = "",
  disabledAutomations: ReadonlySet<string> = new Set(),
  layout?: PopupLayout,
): Record<string, unknown>[] {
  const body = sectionBody(id, sections, states, roomName, disabledAutomations, resolveLayout(layout));
  if (body.length === 0) return [];
  return [titleCard(id), ...body];
}

/** Heading and rows for Bermuda-located devices in a room (used for the Bermuda pill tooltip). */
export function bermudaPopupCards(
  sections: AreaSections,
  states: Record<string, EntityState> = {},
  layout?: PopupLayout,
): Record<string, unknown>[] {
  const bermuda = sections.bermuda ?? [];
  if (bermuda.length === 0) return [];
  const rows = resolveLayout(layout);
  return [
    {
      type: SECTION_TITLE,
      title: "Located here",
      icon: "mdi:bluetooth",
      color: "rgb(33, 150, 243)",
      grid_options: FULL,
    },
    ...pairHalfWidthCards(bermuda.map((item) => bermudaCard(item, states, rows))),
  ];
}

function sectionBody(
  id: PopupSectionId,
  sections: AreaSections,
  states: Record<string, EntityState>,
  roomName: string,
  disabledAutomations: ReadonlySet<string>,
  rows: RowLayout,
): Record<string, unknown>[] {
  switch (id) {
    case "status": {
      const rollups = sectionRollups(sections, states, disabledAutomations).filter((rollup) => !rollup.dotOnly);
      const bermudaCount = sections.bermuda?.length ?? 0;
      const alarmAlertCount = countActiveAlarmAlerts(sections, states);
      if (rollups.length === 0 && bermudaCount === 0 && alarmAlertCount === 0) return [];
      const chips: Record<string, unknown>[] = rollups.map((rollup) => ({
        type: "template",
        icon: rollup.icon,
        icon_color: rollup.iconColor,
        content: rollupLabel(rollup),
        tap_action: { action: "none" },
        hold_action: { action: "none" },
        double_tap_action: { action: "none" },
      }));
      if (alarmAlertCount > 0) {
        chips.push({
          type: "template",
          icon: "mdi:shield-alert",
          icon_color: "amber",
          content: alarmAlertCount === 1 ? "1 Alarm Alert" : `${alarmAlertCount} Alarm Alerts`,
          tap_action: { action: "none" },
          hold_action: { action: "none" },
          double_tap_action: { action: "none" },
        });
      }
      if (bermudaCount > 0) {
        chips.push({
          type: "template",
          icon: "mdi:bluetooth",
          icon_color: "blue",
          content: `${bermudaCount} Located`,
          tap_action: { action: "none" },
          hold_action: { action: "none" },
          double_tap_action: { action: "none" },
        });
      }
      return [
        {
          type: mushroomCardType("chips-card"),
          alignment: "start",
          grid_options: FULL,
          chips,
        },
      ];
    }
    case "climate":
      return sections.climate.map((entity) =>
        withDeviceSensors(
          climateCard(entity, states, roomName, rows, sections.deviceSensors?.[entity]),
          sections.deviceSensors?.[entity],
          states,
          roomName,
          entity,
        ),
      );
    case "lights": {
      const cards = sections.lights.map((entity) => {
        const absorbed = sections.deviceSensors?.[entity];
        const card = lightCard(entity, states[entity], states, roomName, rows, Boolean(sections.lightLeds[entity]), absorbed);
        const wrapped = lightExposesControls(states[entity])
          ? withDeviceSensors(card, absorbed, states, roomName, entity)
          : card;
        return withLightChrome(wrapped, sections.lightLeds[entity], manualHoldsForLight(entity, states).length > 0);
      });
      for (const group of sections.adaptiveLighting ?? []) {
        cards.push(adaptiveLightingCardConfig(group, roomName));
      }
      return cards;
    }
    case "media": {
      const bermudaMusicType = bermudaMusicCardType();
      const bermudaMusicSet = bermudaMusicType ? new Set(sections.bermudaMusicPlayers ?? []) : new Set<string>();
      const players = sections.mediaPlayers.map((entity) => {
        const card =
          bermudaMusicType && bermudaMusicSet.has(entity)
            ? {
                type: bermudaMusicType,
                entity,
                grid_options: FULL,
              }
            : named(
                {
                  type: "media-control",
                  entity,
                  grid_options: FULL,
                },
                entity,
                states,
                roomName,
              );
        return withDeviceSensors(card, sections.deviceSensors?.[entity], states, roomName, entity);
      });
      const satellites = sections.satellites.map((item) => satelliteCard(item, states, roomName, rows));
      return [...players, ...satellites];
    }
    case "security":
      return [
        ...alarmCards(sections, states, roomName, rows),
        ...sections.cameras.map((entity) =>
          withDeviceSensors(
            withCameraDetections(
              cameraCard(entity, states, roomName),
              sections.cameraDetections?.[entity],
            ),
            sections.deviceSensors?.[entity],
            states,
            roomName,
            entity,
          ),
        ),
      ];
    case "switches":
      return sections.switches.map((entity) =>
        withDeviceSensors(
          entityCard(entity, states, roomName, rows, { ...TOGGLE_ON_ICON_ACTIONS }, sections.deviceSensors?.[entity]),
          sections.deviceSensors?.[entity],
          states,
          roomName,
          entity,
        ),
      );
    case "occupancy": {
      const occCards = pairHalfWidthCards(
        sections.occupancy.map((item) =>
          occupancyCard(item.entityId, states, roomName, rows, item.pressureEntityId, sections.deviceSensors?.[item.entityId]),
        ),
      );
      const bermuda = sections.bermuda ?? [];
      if (bermuda.length === 0) return occCards;
      return [
        ...occCards,
        {
          type: SECTION_TITLE,
          title: "Located here",
          icon: "mdi:bluetooth",
          color: "rgb(33, 150, 243)",
          variant: "group",
          grid_options: FULL,
        },
        ...pairHalfWidthCards(bermuda.map((item) => bermudaCard(item, states, rows))),
      ];
    }
    case "openings":
      return sections.openings.map((entity) => {
        const absorbed = sections.deviceSensors?.[entity];
        const card = entity.startsWith("cover.")
          ? named(
              {
                type: mushroomCardType("cover-card"),
                entity,
                show_position_control: true,
                show_buttons_control: true,
                ...TOGGLE_ON_ICON_ACTIONS,
                grid_options: gridFor(
                  rows,
                  entityTitle(entity, states, roomName),
                  withAbsorbedSecondaries(entitySecondaries(states[entity], rows), absorbed, states, roomName, entity, rows),
                ),
              },
              entity,
              states,
              roomName,
            )
          : entityCard(entity, states, roomName, rows, {}, absorbed);
        return withDeviceSensors(card, absorbed, states, roomName, entity);
      });
    case "sensors":
      return sensorCards(sections, states, roomName, rows);
    case "locks":
      return sections.locks.map((entity) =>
        withDeviceSensors(lockCard(entity, states, roomName), sections.deviceSensors?.[entity], states, roomName, entity),
      );
    case "vacuums":
      return sections.vacuums.map((entity) =>
        withDeviceSensors(vacuumCard(entity, states, roomName), sections.deviceSensors?.[entity], states, roomName, entity),
      );
    case "buttons":
      return sections.buttons.map((entity) =>
        commandCard(entity, states, roomName, rows, buttonPressService(entity), "mdi:gesture-tap-button", "pink"),
      );
    case "scenes":
      return sections.scenes.map((entity) =>
        commandCard(entity, states, roomName, rows, "scene.turn_on", "mdi:palette", "deep-purple"),
      );
    case "scripts":
      return sections.scripts.map((entity) =>
        commandCard(entity, states, roomName, rows, "script.turn_on", "mdi:script-text", "brown"),
      );
    case "helpers": {
      const selectsSet = new Set(sections.selects);
      const combined = mergeEntityOrder(
        [...sections.selects, ...sections.helpers],
        rows.entityOrder?.helpers,
      );
      return combined.map((entity) => {
        if (selectsSet.has(entity)) {
          return named(
            {
              type: mushroomCardType("select-card"),
              entity,
              grid_options: gridFor(rows, entityTitle(entity, states, roomName), selectSecondaries(states[entity], rows)),
            },
            entity,
            states,
            roomName,
          );
        }
        if (entity.startsWith("input_boolean.")) return booleanHelperCard(entity, states, roomName, rows);
        return entityCard(entity, states, roomName, rows);
      });
    }
    case "automations":
      return sections.automations.map((entity) =>
        automationCard(entity, states, roomName, rows, disabledAutomations.has(entity)),
      );
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

const LIGHT_CONTROL_MODES = new Set([
  "brightness",
  "color_temp",
  "hs",
  "xy",
  "rgb",
  "rgbw",
  "rgbww",
  "white",
]);

/** True when Mushroom's light card would show a brightness, color, or color-temp control. */
export function lightExposesControls(state: EntityState | undefined): boolean {
  const modes = state?.attributes?.supported_color_modes;
  if (!Array.isArray(modes)) return false;
  return modes.some((mode) => typeof mode === "string" && LIGHT_CONTROL_MODES.has(mode));
}

function lightCard(
  entity: string,
  state: EntityState | undefined,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  led = false,
  absorbedSensors?: readonly string[],
): Record<string, unknown> {
  const title = entityTitle(entity, states, roomName);
  if (lightExposesControls(state)) {
    return named(
      {
        type: mushroomCardType("light-card"),
        entity,
        use_light_color: true,
        show_brightness_control: true,
        show_color_temp_control: true,
        show_color_control: true,
        collapsible_controls: true,
        ...TOGGLE_ON_ICON_ACTIONS,
        grid_options: gridFor(
          layout,
          title,
          withAbsorbedSecondaries(entitySecondaries(state, layout), absorbedSensors, states, roomName, entity, layout),
          led,
        ),
      },
      entity,
      states,
      roomName,
    );
  }
  // The light card binds one action to the whole row. The template card splits
  // icon tap from the rest of the row and still renders a Mushroom row.
  // Its secondary is the raw state title, so "Unavailable" is the longest line.
  const literal = layout.literalState;
  const deviceName = title.startsWith("{{") ? "" : title;
  const absorbedLiteral =
    literal && absorbedSensors?.length
      ? formatDeviceSensors(absorbedSensors, states, {
          roomName,
          deviceName,
          formatEntityState: layout.formatEntityState,
        })
      : [];
  const absorbedTemplate =
    !literal && absorbedSensors?.length
      ? absorbedSensorsTemplate(absorbedSensors, states, roomName, deviceName)
      : "";
  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary: literal
      ? [shownState(state), ...absorbedLiteral].join(" · ")
      : `{{ states('${entity}') | title }}${absorbedTemplate}`,
    icon: literal ? shownIcon(state, "mdi:lightbulb") : `{{ state_attr('${entity}', 'icon') or 'mdi:lightbulb' }}`,
    icon_color: literal
      ? state?.state === "on"
        ? "amber"
        : "grey"
      : `{{ 'amber' if is_state('${entity}', 'on') else 'grey' }}`,
    tap_action: { action: "more-info" },
    hold_action: { action: "more-info" },
    double_tap_action: { action: "none" },
    icon_tap_action: {
      action: "perform-action",
      perform_action: "light.toggle",
      target: { entity_id: entity },
    },
    icon_hold_action: { action: "more-info" },
    icon_double_tap_action: { action: "none" },
    grid_options: gridFor(
      layout,
      title,
      withAbsorbedSecondaries(
        [absorbedSensors?.length && state && state.state !== "unavailable" && state.state !== "unknown" ? shownState(state) : UNAVAILABLE],
        absorbedSensors,
        states,
        roomName,
        entity,
        layout,
      ),
      led,
    ),
  };
}

function withLightChrome(
  card: Record<string, unknown>,
  ledEntityId?: string,
  manual = false,
): Record<string, unknown> {
  if (!ledEntityId && !manual) return card;
  return {
    type: LIGHT_ROW,
    ...(ledEntityId ? { led_entity: ledEntityId } : {}),
    ...(manual ? { manual_control: true } : {}),
    card,
    grid_options: card.grid_options ?? FULL,
  };
}

function withDeviceSensors(
  card: Record<string, unknown>,
  sensorIds: readonly string[] | undefined,
  states: Record<string, EntityState>,
  roomName: string,
  entity: string,
): Record<string, unknown> {
  if (!sensorIds || sensorIds.length === 0) return card;
  const title = entityTitle(entity, states, roomName);
  const deviceName = title.startsWith("{{") ? "" : title;
  return {
    type: DEVICE_ROW,
    sensors: [...sensorIds],
    ...(roomName ? { room_name: roomName } : {}),
    ...(deviceName ? { device_name: deviceName } : {}),
    card,
    grid_options: card.grid_options ?? FULL,
  };
}

function withCameraDetections(
  card: Record<string, unknown>,
  detections?: AreaSections["cameraDetections"] extends Record<string, infer D> | undefined ? D : never,
): Record<string, unknown> {
  if (!detections) return card;
  return {
    type: CAMERA_ROW,
    detections,
    card,
    grid_options: card.grid_options ?? FULL,
  };
}

function sensorCards(
  sections: AreaSections,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
): Record<string, unknown>[] {
  const deviceMap = sections.sensorDevices;
  if (!deviceMap) {
    return sections.sensors.map((entity) => entityCard(entity, states, roomName, layout));
  }
  const ungrouped: string[] = [];
  const byDevice = new Map<string, { name: string; entities: string[] }>();
  for (const entity of sections.sensors) {
    const dev = deviceMap[entity];
    if (!dev) {
      ungrouped.push(entity);
      continue;
    }
    const label = stripRoomName(dev.name, roomName) || dev.name;
    const group = byDevice.get(dev.id);
    if (group) {
      group.entities.push(entity);
    } else {
      byDevice.set(dev.id, { name: label, entities: [entity] });
    }
  }
  const cards: Record<string, unknown>[] = ungrouped.map((entity) => entityCard(entity, states, roomName, layout));
  const groups = [...byDevice.entries()].sort(
    ([idA, a], [idB, b]) => a.name.localeCompare(b.name) || idA.localeCompare(idB),
  );
  for (const [, group] of groups) {
    cards.push({
      type: SECTION_TITLE,
      title: group.name,
      variant: "group",
      grid_options: FULL,
    });
    for (const entity of group.entities) {
      cards.push(entityCard(entity, states, roomName, layout));
    }
  }
  return cards;
}

function sectionHeading(id: RollupId | "status"): { title: string; icon: string; color: string } {
  return id === "status"
    ? STATUS_HEADING
    : { title: sectionTitle(id), icon: sectionIcon(id), color: sectionColor(id) };
}

function titleCard(id: RollupId | "status"): Record<string, unknown> {
  const heading = sectionHeading(id);
  return {
    type: SECTION_TITLE,
    section: id,
    title: heading.title,
    icon: heading.icon,
    color: heading.color,
    grid_options: FULL,
  };
}

function cameraCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
): Record<string, unknown> {
  return named(
    {
      type: "picture-entity",
      entity,
      camera_image: entity,
      camera_view: "live",
      show_name: true,
      show_state: true,
      aspect_ratio: "16:9",
      fit_mode: "contain",
      tap_action: { action: "more-info" },
      hold_action: { action: "none" },
      double_tap_action: { action: "none" },
      grid_options: FULL,
    },
    entity,
    states,
    roomName,
  );
}

function entityCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  extra: Record<string, unknown> = {},
  absorbedSensors?: readonly string[],
): Record<string, unknown> {
  return named(
    {
      type: mushroomCardType("entity-card"),
      entity,
      ...extra,
      grid_options: gridFor(
        layout,
        entityTitle(entity, states, roomName),
        withAbsorbedSecondaries(entitySecondaries(states[entity], layout), absorbedSensors, states, roomName, entity, layout),
      ),
    },
    entity,
    states,
    roomName,
  );
}

const BOOLEAN_ON_ICON = "mdi:check-circle-outline";
const BOOLEAN_OFF_ICON = "mdi:close-circle-outline";

/**
 * Same split as an on/off light: the icon toggles, and the rest of the row
 * opens more-info. The entity card binds one action to the whole row.
 */
function booleanHelperCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
): Record<string, unknown> {
  const title = entityTitle(entity, states, roomName);
  const state = states[entity];
  const literal = layout.literalState;
  const on = state?.state === "on";
  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary: literal ? shownState(state) : `{{ states('${entity}') | title }}`,
    icon: literal
      ? shownIcon(state, on ? BOOLEAN_ON_ICON : BOOLEAN_OFF_ICON)
      : `{{ state_attr('${entity}', 'icon') or ('${BOOLEAN_ON_ICON}' if is_state('${entity}', 'on') else '${BOOLEAN_OFF_ICON}') }}`,
    icon_color: literal ? (on ? "amber" : "grey") : `{{ 'amber' if is_state('${entity}', 'on') else 'grey' }}`,
    tap_action: { action: "more-info" },
    hold_action: { action: "more-info" },
    double_tap_action: { action: "none" },
    icon_tap_action: performAction("input_boolean.toggle", entity),
    icon_hold_action: { action: "more-info" },
    icon_double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, entitySecondaries(state, layout)),
  };
}

function climateCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  absorbedSensors?: readonly string[],
): Record<string, unknown> {
  const domain = entity.split(".")[0];
  if (domain === "climate") {
    const custom = buildThermostatCardConfig(
      layout.thermostatCard,
      entity,
      entityTitle(entity, states, roomName),
      states[entity],
      FULL,
    );
    if (custom) return custom;
    return named(
      {
        type: mushroomCardType("climate-card"),
        entity,
        ...TOGGLE_ON_ICON_ACTIONS,
        grid_options: FULL,
      },
      entity,
      states,
      roomName,
    );
  }
  if (domain === "humidifier") {
    return named(
      {
        type: mushroomCardType("humidifier-card"),
        entity,
        show_target_humidity_control: true,
        ...TOGGLE_ON_ICON_ACTIONS,
        grid_options: FULL,
      },
      entity,
      states,
      roomName,
    );
  }
  // Sensors, water heaters, and any other climate-section entity. Mushroom has no water-heater card.
  return entityCard(entity, states, roomName, layout, {}, absorbedSensors);
}

function lockCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
): Record<string, unknown> {
  return named(
    {
      type: mushroomCardType("lock-card"),
      entity,
      grid_options: FULL,
    },
    entity,
    states,
    roomName,
  );
}

const ALARM_FEATURE_STATES: ReadonlyArray<readonly [number, string]> = [
  [1, "armed_home"],
  [2, "armed_away"],
  [4, "armed_night"],
  [32, "armed_vacation"],
  [16, "armed_custom_bypass"],
];

export function alarmSupportedStates(state: EntityState | undefined): string[] {
  const features = state?.attributes?.supported_features;
  if (typeof features === "number" && Number.isFinite(features) && features > 0) {
    const supported = ALARM_FEATURE_STATES
      .filter(([mask]) => (features & mask) !== 0)
      .map(([, name]) => name);
    if (supported.length > 0) return supported;
  }
  return ["armed_home", "armed_away"];
}

function countActiveAlarmAlerts(
  sections: AreaSections,
  states: Record<string, EntityState>,
): number {
  let count = 0;
  for (const troubles of Object.values(sections.alarmPanelTroubles ?? {})) {
    for (const id of troubles) {
      if (states[id]?.state === "on") count += 1;
    }
  }
  for (const system of sections.alarmSystems ?? []) {
    let sawSensorLowBattery = false;
    for (const id of system.troubleEntityIds) {
      if (states[id]?.state === "on") {
        count += 1;
        if (/_sensor_low_battery(?:_\d+)?$/.test(id)) sawSensorLowBattery = true;
      }
    }
    if (!sawSensorLowBattery && system.lowBatteryCountEntityId && positiveCount(states[system.lowBatteryCountEntityId]) > 0) {
      count += 1;
    }
    if (system.criticalBatteryCountEntityId && positiveCount(states[system.criticalBatteryCountEntityId]) > 0) {
      count += 1;
    }
  }
  for (const keypad of sections.alarmKeypads ?? []) {
    if (keypad.troubleEntityId && states[keypad.troubleEntityId]?.state === "on") count += 1;
  }
  return count;
}

function positiveCount(state: EntityState | undefined): number {
  const n = Number(state?.state);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function stripSystemPrefix(title: string, systemName: string): string {
  const trimmed = systemName.trim();
  if (!trimmed) return title;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = title.replace(new RegExp(`^${escaped}[\\s:–—-]+`, "i"), "").trim();
  return stripped || title;
}

function alarmAlertMeta(entityId: string): { icon: string; color: string } {
  if (entityId.includes("low_battery") || entityId.includes("battery_count")) {
    return { icon: "mdi:battery-alert", color: entityId.includes("critical") ? "red" : "amber" };
  }
  if (entityId.includes("battery_charging")) return { icon: "mdi:battery-charging", color: "amber" };
  if (entityId.includes("camera_not_reachable")) return { icon: "mdi:camera-off", color: "amber" };
  if (entityId.includes("ac_failure")) return { icon: "mdi:power-plug-off", color: "red" };
  if (entityId.includes("water_alert")) return { icon: "mdi:water-alert", color: "red" };
  if (entityId.includes("smoke_sensor")) return { icon: "mdi:smoke-detector-alert", color: "red" };
  if (entityId.includes("alarm_in_memory")) return { icon: "mdi:alarm-light", color: "red" };
  if (entityId.includes("not_responding")) return { icon: "mdi:lan-disconnect", color: "red" };
  return { icon: "mdi:alert-circle", color: "red" };
}

function alarmTroubleAlertCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  systemName = "",
  pairedLowBatteryCountId?: string,
): Record<string, unknown> {
  const rawTitle = entityTitle(entity, states, roomName);
  const title = systemName && !rawTitle.startsWith("{{") ? stripSystemPrefix(rawTitle, systemName) : rawTitle;
  const state = states[entity];
  const meta = alarmAlertMeta(entity);
  const literal = layout.literalState;

  let secondary: string;
  let secondarySample: string;
  if (pairedLowBatteryCountId && states[pairedLowBatteryCountId]) {
    const countState = states[pairedLowBatteryCountId];
    const count = positiveCount(countState);
    const devicesAttr = Array.isArray(countState?.attributes?.devices)
      ? countState.attributes.devices.filter((d): d is string => typeof d === "string" && d.trim() !== "")
      : [];
    const literalText =
      devicesAttr.length > 0
        ? `${count || devicesAttr.length} devices · ${devicesAttr.join(", ")}`
        : count > 0
          ? `${count} devices`
          : "Problem";
    secondarySample = literalText;
    secondary = literal
      ? literalText
      : `{% set c = states('${pairedLowBatteryCountId}') %}{% set devs = state_attr('${pairedLowBatteryCountId}', 'devices') or [] %}{% if devs | length > 0 %}{{ c }} devices · {{ devs | join(', ') }}{% elif c not in ['unknown', 'unavailable', 'none', '', '0'] %}{{ c }} devices{% else %}Problem{% endif %}`;
  } else {
    const activeCount = typeof state?.attributes?.active_count === "number" ? state.attributes.active_count : 0;
    const literalText = activeCount > 0 ? `Problem · ${activeCount} active` : "Problem";
    secondarySample = literalText;
    secondary = literal
      ? literalText
      : `{% set c = state_attr('${entity}', 'active_count') %}{{ 'Problem · ' ~ c ~ ' active' if c and c > 0 else 'Problem' }}`;
  }

  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary,
    icon: meta.icon,
    icon_color: meta.color,
    tap_action: { action: "more-info" },
    hold_action: { action: "none" },
    double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, [secondarySample]),
  };
}

function alarmRecentActivityCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  systemName: string,
): Record<string, unknown> {
  const rawTitle = entityTitle(entity, states, roomName);
  const title = !rawTitle.startsWith("{{") ? stripSystemPrefix(rawTitle, systemName) : "Recent Activity";
  const state = states[entity];
  const literal = layout.literalState;
  const rawState = state?.state;
  const hasValue = Boolean(rawState && rawState !== "unknown" && rawState !== "unavailable" && rawState !== "none");
  const literalSecondary = hasValue ? rawState! : UNAVAILABLE;
  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary: literal ? literalSecondary : `{{ states('${entity}') }}`,
    icon: literal ? shownIcon(state, "mdi:history") : `{{ state_attr('${entity}', 'icon') or 'mdi:history' }}`,
    icon_color: literal
      ? hasValue
        ? "blue"
        : "grey"
      : `{{ 'grey' if states('${entity}') in ['unknown', 'unavailable', 'none', ''] else 'blue' }}`,
    tap_action: { action: "more-info" },
    hold_action: { action: "none" },
    double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, [literalSecondary]),
  };
}

function alarmActionButtonCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  systemName: string,
): Record<string, unknown> {
  const rawTitle = entityTitle(entity, states, roomName);
  const title = !rawTitle.startsWith("{{") ? stripSystemPrefix(rawTitle, systemName) : rawTitle;
  const state = states[entity];
  const literal = layout.literalState;
  const fallbackIcon = entity.includes("stop_alarms")
    ? "mdi:alarm-off"
    : entity.includes("clear_alarms_in_memory")
      ? "mdi:alarm-light-off"
      : "mdi:gesture-tap-button";
  const service = buttonPressService(entity);
  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary: "Press",
    icon: literal ? shownIcon(state, fallbackIcon) : `{{ state_attr('${entity}', 'icon') or '${fallbackIcon}' }}`,
    icon_color: "red",
    tap_action: performAction(service, entity),
    hold_action: { action: "more-info" },
    double_tap_action: { action: "none" },
    icon_tap_action: performAction(service, entity),
    icon_hold_action: { action: "more-info" },
    icon_double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, ["Press"]),
  };
}

function alarmCountCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  systemName: string,
  fallbackIcon: string,
  color: string,
): Record<string, unknown> {
  const rawTitle = entityTitle(entity, states, roomName);
  const title = !rawTitle.startsWith("{{") ? stripSystemPrefix(rawTitle, systemName) : rawTitle;
  const state = states[entity];
  const literal = layout.literalState;
  const unit = typeof state?.attributes?.unit_of_measurement === "string" ? state.attributes.unit_of_measurement : "";
  const devicesAttr = Array.isArray(state?.attributes?.devices)
    ? state.attributes.devices.filter((d): d is string => typeof d === "string" && d.trim() !== "")
    : [];
  const baseText = unit ? `${state?.state ?? "0"} ${unit}` : `${state?.state ?? "0"}`;
  const literalText = devicesAttr.length > 0 ? `${baseText} · ${devicesAttr.join(", ")}` : baseText;
  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary: literal
      ? literalText
      : `{% set s = states('${entity}') %}{% set u = state_attr('${entity}', 'unit_of_measurement') %}{% set devs = state_attr('${entity}', 'devices') or [] %}{{ s }}{% if u %} {{ u }}{% endif %}{% if devs | length > 0 %} · {{ devs | join(', ') }}{% endif %}`,
    icon: literal ? shownIcon(state, fallbackIcon) : `{{ state_attr('${entity}', 'icon') or '${fallbackIcon}' }}`,
    icon_color: color,
    tap_action: { action: "more-info" },
    hold_action: { action: "none" },
    double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, [literalText]),
  };
}

function alarmKeypadCard(
  item: AlarmKeypadItem,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
): Record<string, unknown> {
  const title = stripRoomName(item.name, roomName) || item.name;
  const primaryEntity = item.troubleEntityId ?? item.batteryEntityId ?? "";
  const troubleState = item.troubleEntityId ? states[item.troubleEntityId]?.state : undefined;
  const batteryState = item.batteryEntityId ? states[item.batteryEntityId]?.state : undefined;
  const literal = layout.literalState;

  const hasBattery = Boolean(
    batteryState &&
      batteryState !== "None" &&
      batteryState !== "none" &&
      batteryState !== "unknown" &&
      batteryState !== "unavailable",
  );
  const batteryLower = hasBattery ? batteryState!.toLowerCase() : "";
  const troubleOn = troubleState === "on";
  const troubleUnknown = !troubleState || troubleState === "unknown" || troubleState === "unavailable";

  const literalParts: string[] = [];
  if (item.troubleEntityId) {
    literalParts.push(troubleOn ? "Trouble" : troubleUnknown ? UNAVAILABLE : "OK");
  }
  if (hasBattery) literalParts.push(`Battery: ${batteryState}`);
  if (literalParts.length === 0) literalParts.push("OK");
  const literalSecondary = literalParts.join(" · ");

  let secondaryTemplate: string;
  if (item.troubleEntityId && item.batteryEntityId) {
    secondaryTemplate =
      `{% set t = states('${item.troubleEntityId}') %}` +
      `{% set b = states('${item.batteryEntityId}') %}` +
      `{% set status = 'Trouble' if t == 'on' else ('Unavailable' if t in ['unavailable', 'unknown', ''] else 'OK') %}` +
      `{{ status }}{% if b not in ['None', 'none', 'unknown', 'unavailable', ''] %} · Battery: {{ b }}{% endif %}`;
  } else if (item.troubleEntityId) {
    secondaryTemplate =
      `{% set t = states('${item.troubleEntityId}') %}` +
      `{{ 'Trouble' if t == 'on' else ('Unavailable' if t in ['unavailable', 'unknown', ''] else 'OK') }}`;
  } else if (item.batteryEntityId) {
    secondaryTemplate =
      `{% set b = states('${item.batteryEntityId}') %}` +
      `{{ 'Battery: ' ~ b if b not in ['None', 'none', 'unknown', 'unavailable', ''] else 'OK' }}`;
  } else {
    secondaryTemplate = "OK";
  }

  const literalColor =
    troubleOn || batteryLower === "critical" || batteryLower === "low"
      ? "red"
      : batteryLower === "medium"
        ? "amber"
        : troubleUnknown && !hasBattery
          ? "grey"
          : "green";

  let colorTemplate: string;
  if (item.troubleEntityId && item.batteryEntityId) {
    colorTemplate =
      `{% set t = states('${item.troubleEntityId}') %}` +
      `{% set b = states('${item.batteryEntityId}') | lower %}` +
      `{% if t == 'on' or b in ['critical', 'low'] %}red{% elif b == 'medium' %}amber{% elif t in ['unavailable', 'unknown', ''] %}grey{% else %}green{% endif %}`;
  } else if (item.troubleEntityId) {
    colorTemplate =
      `{% set t = states('${item.troubleEntityId}') %}` +
      `{% if t == 'on' %}red{% elif t in ['unavailable', 'unknown', ''] %}grey{% else %}green{% endif %}`;
  } else if (item.batteryEntityId) {
    colorTemplate =
      `{% set b = states('${item.batteryEntityId}') | lower %}` +
      `{% if b in ['critical', 'low'] %}red{% elif b == 'medium' %}amber{% else %}green{% endif %}`;
  } else {
    colorTemplate = "green";
  }

  return {
    type: mushroomCardType("template-card"),
    ...(primaryEntity ? { entity: primaryEntity, entity_id: primaryEntity } : {}),
    primary: title,
    secondary: literal ? literalSecondary : secondaryTemplate,
    icon: "mdi:dialpad",
    icon_color: literal ? literalColor : colorTemplate,
    tap_action: primaryEntity ? { action: "more-info" } : { action: "none" },
    hold_action: { action: "none" },
    double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, [literalSecondary]),
  };
}

function alarmSystemCards(
  system: AlarmSystemItem,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
): Record<string, unknown>[] {
  const cards: Record<string, unknown>[] = [];
  if (system.recentActivityEntityId) {
    cards.push(alarmRecentActivityCard(system.recentActivityEntityId, states, roomName, layout, system.name));
  }

  const alertCards: Record<string, unknown>[] = [];
  let sawSensorLowBattery = false;
  for (const id of system.troubleEntityIds) {
    if (states[id]?.state !== "on") continue;
    const isSensorLowBattery = /_sensor_low_battery(?:_\d+)?$/.test(id);
    if (isSensorLowBattery) sawSensorLowBattery = true;
    alertCards.push(
      alarmTroubleAlertCard(
        id,
        states,
        roomName,
        layout,
        system.name,
        isSensorLowBattery ? system.lowBatteryCountEntityId : undefined,
      ),
    );
  }
  if (!sawSensorLowBattery && system.lowBatteryCountEntityId && positiveCount(states[system.lowBatteryCountEntityId]) > 0) {
    alertCards.push(
      alarmCountCard(system.lowBatteryCountEntityId, states, roomName, layout, system.name, "mdi:battery-alert", "amber"),
    );
  }
  if (system.criticalBatteryCountEntityId && positiveCount(states[system.criticalBatteryCountEntityId]) > 0) {
    alertCards.push(
      alarmCountCard(system.criticalBatteryCountEntityId, states, roomName, layout, system.name, "mdi:battery-alert", "red"),
    );
  }
  if (system.autoOffTimersEntityId && positiveCount(states[system.autoOffTimersEntityId]) > 0) {
    alertCards.push(
      alarmCountCard(system.autoOffTimersEntityId, states, roomName, layout, system.name, "mdi:timer-outline", "amber"),
    );
  }
  cards.push(...pairHalfWidthCards(alertCards));

  if (system.actionButtonEntityIds.length > 0) {
    cards.push(
      ...pairHalfWidthCards(
        system.actionButtonEntityIds.map((id) => alarmActionButtonCard(id, states, roomName, layout, system.name)),
      ),
    );
  }
  return cards;
}

function alarmCards(
  sections: AreaSections,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
): Record<string, unknown>[] {
  const cards: Record<string, unknown>[] = [];
  const allSystems = sections.alarmSystems ?? [];
  const systemsByPanel = new Map<string, AlarmSystemItem[]>();
  const orphanSystems: AlarmSystemItem[] = [];
  const alarmoType = alarmoCardType();
  const alarmoSet = alarmoType ? new Set(sections.alarmoPanels ?? []) : new Set<string>();
  const ownPanels = sections.alarms.filter((entity) => !alarmoSet.has(entity));
  const ownPanelSet = new Set(ownPanels);

  for (const system of allSystems) {
    const targetPanel =
      system.panelEntityId && ownPanelSet.has(system.panelEntityId)
        ? system.panelEntityId
        : ownPanels.length === 1
          ? ownPanels[0]
          : undefined;
    if (targetPanel) {
      const list = systemsByPanel.get(targetPanel);
      if (list) list.push(system);
      else systemsByPanel.set(targetPanel, [system]);
    } else {
      orphanSystems.push(system);
    }
  }

  for (const entity of sections.alarms) {
    const title = entityTitle(entity, states, roomName);
    const cardName = title && !title.startsWith("{{") ? title : undefined;
    if (alarmoType && alarmoSet.has(entity)) {
      const alarmoCard: Record<string, unknown> = {
        type: alarmoType,
        entity,
        grid_options: FULL,
      };
      if (cardName) alarmoCard.name = cardName;
      cards.push(
        withDeviceSensors(
          alarmoCard,
          sections.deviceSensors?.[entity],
          states,
          roomName,
          entity,
        ),
      );
      continue;
    }
    const panelTroubles = sections.alarmPanelTroubles?.[entity];
    const relatedSystems = systemsByPanel.get(entity);
    cards.push(
      withDeviceSensors(
        alarmPanelCardConfig({
          entity,
          name: cardName,
          roomName,
          states: alarmSupportedStates(states[entity]),
          panelTroubles,
          systems: relatedSystems,
        }),
        sections.deviceSensors?.[entity],
        states,
        roomName,
        entity,
      ),
    );
  }

  for (const system of orphanSystems) {
    cards.push(...alarmSystemCards(system, states, roomName, layout));
  }

  const keypads = sections.alarmKeypads ?? [];
  if (keypads.length > 0) {
    cards.push(...pairHalfWidthCards(keypads.map((item) => alarmKeypadCard(item, states, roomName, layout))));
  }
  return cards;
}

function vacuumCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
): Record<string, unknown> {
  return named(
    {
      type: mushroomCardType("vacuum-card"),
      entity,
      grid_options: FULL,
    },
    entity,
    states,
    roomName,
  );
}

/** Whole-row tap runs the service. Hold opens more-info. The icon uses the same actions. */
function commandCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  service: string,
  fallbackIcon: string,
  activeColor: string,
): Record<string, unknown> {
  const title = entityTitle(entity, states, roomName);
  const state = states[entity];
  const literal = layout.literalState;
  return {
    type: mushroomCardType("template-card"),
    entity,
    entity_id: entity,
    primary: title,
    secondary: literal ? shownState(state) : `{{ states('${entity}') | title }}`,
    icon: literal ? shownIcon(state, fallbackIcon) : `{{ state_attr('${entity}', 'icon') or '${fallbackIcon}' }}`,
    icon_color: literal
      ? state?.state === "on"
        ? activeColor
        : "grey"
      : `{{ '${activeColor}' if is_state('${entity}', 'on') else 'grey' }}`,
    tap_action: performAction(service, entity),
    hold_action: { action: "more-info" },
    double_tap_action: { action: "none" },
    icon_tap_action: performAction(service, entity),
    icon_hold_action: { action: "more-info" },
    icon_double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, entitySecondaries(states[entity], layout)),
  };
}

function buttonPressService(entity: string): string {
  const domain = entity.split(".")[0];
  return `${domain || "button"}.press`;
}

function performAction(service: string, entity: string): Record<string, unknown> {
  return {
    action: "perform-action",
    perform_action: service,
    target: { entity_id: entity },
  };
}

function bermudaCard(
  item: BermudaLocatedEntity,
  states: Record<string, EntityState>,
  layout: RowLayout,
): Record<string, unknown> {
  const distanceState = item.distanceEntityId ? states[item.distanceEntityId] : undefined;
  const formattedDistance = formatBermudaDistance(distanceState, layout.formatEntityState);
  const literal = layout.literalState;
  const secondary = literal
    ? formattedDistance ?? "Located here"
    : item.distanceEntityId
      ? `{% set d = states('${item.distanceEntityId}') %}{% if d not in ['unknown', 'unavailable', 'none', ''] %}{% set n = d | float(none) %}{% set u = state_attr('${item.distanceEntityId}', 'unit_of_measurement') %}{{ ('%.1f' % n) if n is not none else d }}{% if u %} {{ u }}{% endif %}{% else %}Located here{% endif %}`
      : "Located here";
  const secondarySamples = [formattedDistance ? widenNumericText(formattedDistance) : "Located here"];
  return {
    type: mushroomCardType("template-card"),
    entity: item.entityId,
    entity_id: item.entityId,
    primary: item.name,
    secondary,
    icon: item.icon,
    icon_color: "blue",
    tap_action: { action: "more-info" },
    hold_action: { action: "none" },
    double_tap_action: { action: "none" },
    grid_options: gridFor(layout, item.name, secondarySamples),
  };
}

function occupancyCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  pressureId?: string,
  absorbedSensors?: readonly string[],
): Record<string, unknown> {
  const title = entityTitle(entity, states, roomName);
  const state = states[entity];
  const literal = layout.literalState;
  const deviceName = title.startsWith("{{") ? "" : title;
  const pressure = pressureId
    ? `{% set p = '${pressureId}' %}{% if states(p) not in ['unknown', 'unavailable', 'none', ''] %} · {{ states(p) }}{% set unit = state_attr(p, 'unit_of_measurement') %}{% if unit %} {{ unit }}{% endif %}{% endif %}`
    : "";
  const absorbedLiteral =
    literal && absorbedSensors?.length
      ? formatDeviceSensors(absorbedSensors, states, {
          roomName,
          deviceName,
          formatEntityState: layout.formatEntityState,
        })
      : [];
  const absorbedTemplate =
    !literal && absorbedSensors?.length
      ? absorbedSensorsTemplate(absorbedSensors, states, roomName, deviceName)
      : "";
  return {
    type: mushroomCardType("template-card"),
    entity,
    primary: title,
    secondary: literal
      ? [occupancyLiteral(state, pressureId ? states[pressureId] : undefined), ...absorbedLiteral].join(" · ")
      : `{{ states('${entity}') | title }}${pressure}${absorbedTemplate}`,
    icon: literal ? shownIcon(state, "mdi:motion-sensor") : `{{ state_attr('${entity}', 'icon') or 'mdi:motion-sensor' }}`,
    icon_color: literal
      ? state?.state === "on"
        ? "amber"
        : "grey"
      : `{{ 'amber' if is_state('${entity}', 'on') else 'grey' }}`,
    tap_action: { action: "more-info" },
    hold_action: { action: "none" },
    grid_options: gridFor(
      layout,
      title,
      withAbsorbedSecondaries(occupancySecondaries(pressureId ? states[pressureId] : undefined), absorbedSensors, states, roomName, entity, layout),
    ),
  };
}

function satelliteCard(
  item: SatelliteItem,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
): Record<string, unknown> {
  const entity = item.entityId;
  const ledId = item.ledEntityId;
  const alarmId = item.alarmEntityId;
  const kiosk = item.deviceId ? kioskSatelliteCardType() : undefined;
  if (kiosk && item.deviceId) {
    return {
      type: kiosk,
      device: item.deviceId,
      entity,
      grid_options: FULL,
    };
  }
  const literal = layout.literalState;
  const led = ledId
    ? ` · LED: {{ states('${ledId}') | title }}{% if is_state('${ledId}', 'on') and state_attr('${ledId}', 'brightness') %} ({{ (state_attr('${ledId}', 'brightness') / 2.55) | round }}%){% endif %}`
    : "";
  const alarm = alarmId ? ` · Alarm: {{ 'On' if is_state('${alarmId}', 'on') else 'Off' }}` : "";
  const card: Record<string, unknown> = {
    type: mushroomCardType("template-card"),
    entity,
    primary: entityTitle(entity, states, roomName),
    secondary: literal
      ? satelliteLiteral(states[entity], ledId ? states[ledId] : undefined, alarmId ? states[alarmId] : undefined, Boolean(alarmId))
      : `{{ states('${entity}') | title }}${led}${alarm}`,
    icon: "mdi:tablet-dashboard",
    icon_color: literal
      ? states[entity]?.state === "idle"
        ? "blue"
        : "green"
      : `{{ 'blue' if is_state('${entity}', 'idle') else 'green' }}`,
    tap_action: { action: "more-info" },
    hold_action: { action: "none" },
    grid_options: gridFor(layout, entityTitle(entity, states, roomName), satelliteSecondaries(Boolean(ledId), Boolean(alarmId))),
  };
  if (ledId) {
    const ledOn = states[ledId]?.state === "on";
    card.badge_icon = literal ? (ledOn ? "mdi:led-on" : "mdi:led-off") : `{{ 'mdi:led-on' if is_state('${ledId}', 'on') else 'mdi:led-off' }}`;
    card.badge_color = literal ? (ledOn ? "amber" : "grey") : `{{ 'amber' if is_state('${ledId}', 'on') else 'grey' }}`;
  }
  return card;
}

function automationCard(
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
  layout: RowLayout,
  disabled = false,
): Record<string, unknown> {
  const literal = layout.literalState;
  const title = entityTitle(entity, states, roomName);
  return {
    type: mushroomCardType("template-card"),
    entity,
    primary: title,
    secondary: disabled
      ? "Disabled"
      : literal
        ? automationLiteral(states[entity])
        : `{% set lt = state_attr('${entity}', 'last_triggered') %}{{ relative_time(lt) + ' ago' if lt else 'Never triggered' }}`,
    icon: disabled ? "mdi:flash-off" : "mdi:flash",
    icon_color: disabled
      ? "grey"
      : literal
        ? states[entity]?.state === "on"
          ? "green"
          : "grey"
        : `{{ 'green' if is_state('${entity}', 'on') else 'grey' }}`,
    tap_action: { action: "more-info" },
    hold_action: {
      action: "perform-action",
      perform_action: "automation.toggle",
      target: { entity_id: entity },
    },
    double_tap_action: { action: "none" },
    grid_options: gridFor(layout, title, [disabled ? "Disabled" : "Never triggered"]),
  };
}

function named(
  card: Record<string, unknown>,
  entity: string,
  states: Record<string, EntityState>,
  roomName: string,
): Record<string, unknown> {
  const title = entityTitle(entity, states, roomName);
  if (!title.startsWith("{{")) card.name = title;
  return card;
}

export function entityTitle(entity: string, states: Record<string, EntityState>, roomName: string): string {
  const raw = states[entity]?.attributes?.friendly_name;
  if (typeof raw !== "string" || raw.trim() === "") {
    return `{{ state_attr('${entity}', 'friendly_name') }}`;
  }
  return stripRoomName(raw, roomName);
}

function resolveLayout(layout?: PopupLayout): RowLayout {
  const viewportWidth = layout?.viewportWidth && layout.viewportWidth > 0 ? layout.viewportWidth : readViewportWidth();
  return {
    viewportWidth,
    measure: layout?.measure,
    formatEntityState: layout?.formatEntityState,
    literalState: layout?.literalState === true,
    entityOrder: layout?.entityOrder,
    thermostatCard: layout?.thermostatCard,
  };
}

/** Same words Jinja's `| title` produces, so a demo row matches a rendered template. */
function shownState(state: EntityState | undefined): string {
  const raw = state?.state;
  if (typeof raw !== "string" || raw.trim() === "") return UNAVAILABLE;
  return raw.replace(/[A-Za-z]+(?:'[A-Za-z]+)?/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function shownIcon(state: EntityState | undefined, fallback: string): string {
  const icon = state?.attributes?.icon;
  return typeof icon === "string" && icon.trim() !== "" ? icon : fallback;
}

function occupancyLiteral(state: EntityState | undefined, pressure: EntityState | undefined): string {
  let text = shownState(state);
  if (!pressure) return text;
  const raw = pressure.state;
  if (!raw || raw === "unknown" || raw === "unavailable" || raw === "none") return text;
  text += ` · ${raw}`;
  const unit = pressure.attributes?.unit_of_measurement;
  if (typeof unit === "string" && unit !== "") text += ` ${unit}`;
  return text;
}

function satelliteLiteral(
  state: EntityState | undefined,
  led: EntityState | undefined,
  alarm: EntityState | undefined,
  hasAlarm: boolean,
): string {
  let text = shownState(state);
  if (led) {
    text += ` · LED: ${shownState(led)}`;
    const brightness = led.attributes?.brightness;
    if (led.state === "on" && typeof brightness === "number") {
      text += ` (${Math.round(brightness / 2.55)}%)`;
    }
  }
  if (hasAlarm) text += ` · Alarm: ${alarm?.state === "on" ? "On" : "Off"}`;
  return text;
}

function automationLiteral(state: EntityState | undefined): string {
  const triggered = state?.attributes?.last_triggered;
  if (typeof triggered !== "string" || triggered.trim() === "") return "Never triggered";
  const then = Date.parse(triggered);
  if (Number.isNaN(then)) return "Never triggered";
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 45) return "seconds ago";
  const minutes = Math.round(seconds / 60);
  if (minutes < 45) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 22) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export function pairHalfWidthCards(cards: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  const remaining = [...cards];
  const result: Record<string, unknown>[] = [];
  const isHalf = (card: Record<string, unknown>): boolean =>
    (card.grid_options as { columns?: unknown } | undefined)?.columns === 6;

  while (remaining.length > 0) {
    const first = remaining.shift()!;
    result.push(first);
    if (!isHalf(first)) continue;
    if (remaining.length > 0 && isHalf(remaining[0])) {
      result.push(remaining.shift()!);
      continue;
    }
    const partnerIdx = remaining.findIndex(isHalf);
    if (partnerIdx > 0) {
      result.push(...remaining.splice(partnerIdx, 1));
    }
  }
  return result;
}

function gridFor(
  layout: RowLayout,
  primary: string,
  secondaries: readonly string[],
  ledOrOptions: boolean | Pick<HalfRowOptions, "led" | "rightReserve"> = false,
): { columns: number } {
  const options = typeof ledOrOptions === "boolean" ? { led: ledOrOptions } : ledOrOptions;
  return rowColumns(primary, secondaries, layout.viewportWidth, { ...options, measure: layout.measure });
}

function entitySecondaries(state: EntityState | undefined, layout: RowLayout): string[] {
  const lines = [displayedState(state, "unavailable", layout)];
  const current = currentStateLine(state, layout);
  if (current) lines.push(current);
  return lines;
}

function withAbsorbedSecondaries(
  baseLines: string[],
  absorbedSensors: readonly string[] | undefined,
  states: Record<string, EntityState>,
  roomName: string,
  entity: string,
  layout: RowLayout,
): string[] {
  if (!absorbedSensors || absorbedSensors.length === 0) return baseLines;
  const title = entityTitle(entity, states, roomName);
  const deviceName = title.startsWith("{{") ? "" : title;
  const parts = formatDeviceSensors(absorbedSensors, states, {
    roomName,
    deviceName,
    formatEntityState: layout.formatEntityState,
  });
  if (parts.length === 0) return baseLines;
  const suffix = ` · ${parts.map((part) => widenNumericText(part)).join(" · ")}`;
  const state = states[entity];
  const current = currentStateLine(state, layout);
  if (current && state && state.state !== "unavailable" && state.state !== "unknown") {
    return [`${current}${suffix}`];
  }
  return baseLines.map((line) => `${line}${suffix}`);
}

function absorbedSensorsTemplate(
  sensorIds: readonly string[],
  states: Record<string, EntityState>,
  roomName: string,
  deviceName: string,
): string {
  return sensorIds
    .map((id) => {
      const state = states[id];
      const unit = state?.attributes?.unit_of_measurement;
      const hasUnit = typeof unit === "string" && unit.trim() !== "";
      if (hasUnit) {
        return `{% set s = states('${id}') %}{% if s not in ['unknown', 'unavailable', 'none', ''] %}{% set u = state_attr('${id}', 'unit_of_measurement') %} · {{ s }}{% if u %} {{ u }}{% endif %}{% endif %}`;
      }
      const label = state ? sensorLabel(state, roomName, deviceName).replace(/['\\]/g, "\\$&") : "";
      const prefix = label ? `${label}: ` : "";
      return `{% set s = states('${id}') %}{% if s not in ['unknown', 'unavailable', 'none', ''] %} · ${prefix}{{ s | title }}{% endif %}`;
    })
    .join("");
}

function selectSecondaries(state: EntityState | undefined, layout: RowLayout): string[] {
  const lines = entitySecondaries(state, layout);
  const options = state?.attributes?.options;
  if (!Array.isArray(options)) return lines;
  for (const option of options) {
    if (typeof option === "string" && option.trim() !== "") lines.push(option);
  }
  return lines;
}

function occupancySecondaries(pressure: EntityState | undefined): string[] {
  if (!pressure) return [UNAVAILABLE];
  const raw = pressure.state;
  if (!raw || raw === "unknown" || raw === "unavailable" || raw === "none") return [UNAVAILABLE];
  const unit = pressure.attributes?.unit_of_measurement;
  const value = widenNumericText(raw);
  const suffix = typeof unit === "string" && unit !== "" ? `${value} ${unit}` : value;
  return [UNAVAILABLE, `${UNAVAILABLE} · ${suffix}`];
}

function satelliteSecondaries(led: boolean, alarm: boolean): string[] {
  const parts = [UNAVAILABLE];
  if (led) parts.push("LED: Unavailable");
  if (alarm) parts.push("Alarm: Off");
  return [parts.join(" · ")];
}

function displayedState(state: EntityState | undefined, sample: string, layout: RowLayout): string {
  const format = layout.formatEntityState;
  if (format && state) {
    try {
      const text = format(state, sample);
      if (typeof text === "string" && text.trim() !== "") return text.trim();
    } catch {
      // Fall through to the English word the card shows when formatting is unavailable.
    }
  }
  return sample === "unavailable" ? UNAVAILABLE : sample;
}

function currentStateLine(state: EntityState | undefined, layout: RowLayout): string | undefined {
  if (!state) return undefined;
  const format = layout.formatEntityState;
  if (format) {
    try {
      const text = format(state);
      if (typeof text === "string" && text.trim() !== "") return widenNumericText(text.trim());
    } catch {
      // Use the raw state below.
    }
  }
  return widenNumericText(rawWithUnit(state));
}

function rawWithUnit(state: EntityState): string {
  const unit = state.attributes?.unit_of_measurement;
  const raw = state.state ?? "";
  if (typeof unit === "string" && unit !== "" && raw !== "unknown" && raw !== "unavailable" && raw !== "") {
    return `${raw} ${unit}`;
  }
  return raw;
}

/** One extra digit, so a value that grows from 9.9 to 10.0 still fits. */
function widenNumericText(value: string): string {
  return value.replace(/-?\d+(?:\.\d+)?/, (match) => {
    const sign = match.startsWith("-") ? "-" : "";
    return `${sign}0${match.slice(sign.length)}`;
  });
}
