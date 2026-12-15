import type { PresenceBadge } from "./button-config";
import {
  dismissAreaDotTooltip,
  hideAreaDotTooltip,
  refreshOpenTooltipTarget,
  showAreaDotTooltip,
} from "./dot-tooltip";
import type { AreaIdentitySummary } from "./frigate-identity";
import { syncPresencePill } from "./popup-chrome";

const deviceLists = new WeakMap<HTMLElement, readonly string[]>();

function createWarning(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "area-card-unavailable";
  const icon = document.createElement("ha-icon");
  icon.setAttribute("icon", "mdi:alert-circle");
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);

  const show = () => {
    const devices = deviceLists.get(button);
    if (devices) showAreaDotTooltip(button, { devices });
  };
  button.addEventListener("pointerenter", show);
  button.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") dismissAreaDotTooltip();
  });
  button.addEventListener("focus", show);
  button.addEventListener("blur", hideAreaDotTooltip);
  button.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      hideAreaDotTooltip();
    }
  });
  // The surrounding Bubble button navigates to the room. A tap here only shows the list.
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    show();
  });
  return button;
}

/** Both Bubble headers need a name row even when the warning is the only badge. */
export function syncRoomNameRow(
  header: ParentNode,
  badge: PresenceBadge | null,
  identity?: AreaIdentitySummary | null,
  devices: readonly string[] = [],
  hasBermuda = false,
): HTMLElement | null {
  const name = header.querySelector(".bubble-name");
  if (!(name instanceof HTMLElement)) return null;
  const needed = Boolean(badge || hasBermuda || devices.length);
  let row = name.parentElement;
  if (!row || !row.classList.contains("area-card-name-row")) {
    if (!needed) return null;
    row = document.createElement("div");
    row.className = "area-card-name-row";
    name.before(row);
    row.append(name);
  }
  const warning = row.querySelector<HTMLElement>(":scope > .area-card-unavailable");
  if (devices.length) {
    const button = warning ?? createWarning();
    const previous = deviceLists.get(button);
    if (previous?.length !== devices.length || devices.some((name, i) => previous[i] !== name)) {
      deviceLists.set(button, devices);
      button.setAttribute("aria-label", `Unavailable devices: ${devices.join(", ")}`);
      refreshOpenTooltipTarget(button, { devices });
    }
    if (!warning) row.append(button);
  } else {
    if (warning) {
      refreshOpenTooltipTarget(warning, null);
      warning.remove();
    }
    if (!needed) {
      row.before(name);
      row.remove();
      return null;
    }
  }
  syncPresencePill(row, name, badge, identity);
  return row;
}
