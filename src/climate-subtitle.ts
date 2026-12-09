import { HUMIDITY_ICON_MARK, TEMPERATURE_ICON_MARK } from "./automation-subtitle";
import { entityTitle } from "./popup-cards";
import type { EntityState } from "./sections";

export interface ClimateSubtitleItem {
  deviceClass: "temperature" | "humidity";
  icon: string;
  label: string;
  value: string;
  tooltip: string;
  text: string;
}

/** Structured temperature and humidity readings for the collapsed subtitle and its tooltips. */
export function climateSubtitleItems(
  entities: readonly string[],
  states: Record<string, EntityState | undefined>,
  roomName: string,
  formatEntityState?: (state: EntityState) => string,
): ClimateSubtitleItem[] {
  const items: ClimateSubtitleItem[] = [];
  for (const id of entities) {
    const entityState = states[id];
    if (!entityState) continue;
    const deviceClass = temperatureOrHumidityClass(id, entityState);
    if (!deviceClass) continue;
    const title = entityTitle(id, states as Record<string, EntityState>, roomName);
    const label = title.startsWith("{{") ? "" : title;
    const value = formattedValue(entityState, formatEntityState);
    if (value === "") continue;
    const icon = deviceClass === "temperature" ? "mdi:thermometer" : "mdi:water-percent";
    const mark = deviceClass === "temperature" ? TEMPERATURE_ICON_MARK : HUMIDITY_ICON_MARK;
    items.push({
      deviceClass,
      icon,
      label,
      value,
      tooltip: label ? `${label}: ${value}` : value,
      text: `${mark} ${value}`,
    });
  }
  return items;
}

/**
 * One line under the room name, from temperature and humidity sensors only.
 * Uses icon marks instead of sensor names; full names and values appear in tooltips.
 * An empty string means the button should not set state_content.
 */
export function climateSubtitle(
  entities: readonly string[],
  states: Record<string, EntityState | undefined>,
  roomName: string,
  formatEntityState?: (state: EntityState) => string,
): string {
  return climateSubtitleItems(entities, states, roomName, formatEntityState)
    .map((item) => item.text)
    .join(" · ");
}

function temperatureOrHumidityClass(
  entityId: string,
  entityState: EntityState,
): "temperature" | "humidity" | null {
  if (entityId.split(".")[0] !== "sensor") return null;
  const deviceClass = entityState.attributes?.device_class;
  if (deviceClass === "temperature" || deviceClass === "humidity") return deviceClass;
  return null;
}

function formattedValue(entityState: EntityState, formatEntityState?: (state: EntityState) => string): string {
  if (formatEntityState) return formatEntityState(entityState) ?? "";
  const unit = entityState.attributes?.unit_of_measurement;
  const raw = entityState.state ?? "";
  if (typeof unit === "string" && unit !== "" && raw !== "unknown" && raw !== "unavailable" && raw !== "") {
    return `${raw} ${unit}`;
  }
  return raw;
}
