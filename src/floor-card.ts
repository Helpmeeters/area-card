import { loadDisabledAutomations } from "./automations";
import type { PresenceBadge } from "./button-config";
import { hideAreaDotTooltip, showAreaDotTooltip } from "./dot-tooltip";
import { floorClimateSummary, type FloorClimateSummary } from "./floor-climate";
import { createFloorOptionsButton, syncFloorOptionsButton } from "./floor-menu";
import {
  floorCollapsedAreasKey,
  floorContentKey,
  floorExpandedKey,
  floorRuntimeConfig,
  floorSortByPresenceKey,
  nextFloorContent,
  parseFloorContent,
  type FloorContent,
  type FloorRuntimeConfig,
} from "./floor-state";
import { areasOnFloor, computeFloorHide, floorDisplay, type AreaRef } from "./floors";
import { floorPresenceInfo, formatPresenceBadge } from "./presence";
import {
  DOT_GAP_PX,
  DOT_ICON_PX,
  DOT_PX,
  FLOOR_CHEVRON_PX,
  collapsedDotSlots,
  floorDotRow,
  rollupLabel,
  sectionRollups,
  withoutSections,
  type FloorDot,
  type RollupId,
  type SectionRollup,
} from "./rollups";
import { applyChipPins, classifyArea, type ClassifierHass } from "./sections";
import { PINNED_KEY_PREFIX } from "./pinned-entities";
import {
  createInstanceId,
  floorChildAreaScope,
  isInCardPreview,
  isLocalDevElement,
  registerCardInstance,
  resolveCardInstanceScope,
  splitScopedStateId,
  unregisterCardInstance,
  type ResolvedInstanceScope,
} from "./instance-scope";
import {
  cachedFloorCollapsedAreas,
  cachedFloorContent,
  cachedFloorExpanded,
  cachedFloorSortByPresence,
  cachedPins,
  claimLegacyAreaState,
  claimLegacyFloorState,
  ensureUserData,
  saveFloorCollapsedAreas,
  saveFloorContent,
  saveFloorExpanded,
  saveFloorSortByPresence,
  subscribeUserData,
} from "./user-data";

type AreaCardElement = HTMLElement & {
  hass?: ClassifierHass;
  setConfig?: (config: Record<string, unknown>) => void;
  setInheritedScope?: (scope: string, explicit: boolean) => void;
  setContentSection?: (section: Exclude<FloorContent, "pinned"> | null) => void;
};

const CONFIG_FORM = {
  schema: [
    {
      name: "floor",
      required: true,
      selector: { floor: {} },
    },
  ],
};

class FloorCard extends HTMLElement {
  private _config?: FloorRuntimeConfig;
  private _hass?: ClassifierHass;
  private _expanded = true;
  private _collapsedAreas = 0;
  private _sortByPresence = true;
  private _content: FloorContent = "pinned";
  private dotModels: FloorDot[] = [];
  private headerEl?: HTMLElement;
  private bodyEl?: HTMLElement;
  private presenceEl?: HTMLElement;
  private climateEl?: HTMLElement;
  private optionsBtn?: HTMLButtonElement;
  private pinEl?: HTMLButtonElement;
  private dotsEl?: HTMLElement;
  private dotsStructure = "";
  private areaEls = new Map<string, AreaCardElement>();
  private renderedFloor?: string;
  private renderedAreas?: string;
  private renderedHide?: string;
  private renderedAreaScope?: string;
  private inheritedScope?: ResolvedInstanceScope;
  private running = false;
  private queued = false;
  private unsubscribeUserData?: () => void;

  static getConfigForm(): typeof CONFIG_FORM {
    return CONFIG_FORM;
  }

  static getStubConfig(hass?: ClassifierHass): { floor: string; instance_id: string } {
    const first = hass?.floors ? Object.keys(hass.floors)[0] : undefined;
    return { floor: first || "floor", instance_id: createInstanceId() };
  }

  getConfigForm(): typeof CONFIG_FORM {
    return FloorCard.getConfigForm();
  }

  createRenderRoot(): HTMLElement {
    return this;
  }

  getCardSize(): number {
    if (!this._expanded) {
      const visibleCount = Math.min(this.areaEls.size, this._collapsedAreas);
      return 1 + 2 * visibleCount;
    }
    return 1 + 2 * this.areaEls.size;
  }

  getGridOptions(): { columns: string; rows: string } {
    return { columns: "full", rows: "auto" };
  }

  setInheritedScope(scope: string, explicit: boolean): void {
    const prev = this.inheritedScope;
    if (prev && prev.scope === scope && prev.explicit === explicit) return;
    this.inheritedScope = { scope, explicit };
    if (this.isConnected) this.syncInstanceRegistration();
    this.schedule();
  }

  setConfig(config: {
    floor?: unknown;
    sort_by_presence?: unknown;
    collapsed_areas?: unknown;
    instance_id?: unknown;
  }): void {
    if (!config || typeof config.floor !== "string" || config.floor.trim() === "") {
      throw new Error("Floor is required");
    }
    if (this._config?.floor !== config.floor) {
      this.headerEl?.remove();
      this.bodyEl?.remove();
      this.headerEl = undefined;
      this.bodyEl = undefined;
      this.presenceEl = undefined;
      this.climateEl = undefined;
      this.optionsBtn = undefined;
      this.pinEl = undefined;
      this.dotsEl = undefined;
      this.dotsStructure = "";
      this.dotModels = [];
      this.areaEls.clear();
      this.renderedFloor = undefined;
      this.renderedAreas = undefined;
      this.renderedHide = undefined;
      this.renderedAreaScope = undefined;
    }
    this._config = floorRuntimeConfig(config.floor, {
      sortByPresence: typeof config.sort_by_presence === "boolean" ? config.sort_by_presence : undefined,
      collapsedAreas: typeof config.collapsed_areas === "number" ? config.collapsed_areas : undefined,
      instanceId: config.instance_id,
    });
    if (this.isConnected) this.syncInstanceRegistration();
    this.schedule();
  }

  private resolvedFloorInstance(): ResolvedInstanceScope {
    return resolveCardInstanceScope(this, {
      kind: "floor",
      targetId: this._config?.floor || "floor",
      explicitInstanceId: this._config?.instanceId,
      inheritedScope: this.inheritedScope,
    });
  }

  private resolvedAreaScope(floorInstance: ResolvedInstanceScope): string {
    return floorChildAreaScope(floorInstance.scope, floorInstance.explicit, Boolean(this.inheritedScope));
  }

  private syncInstanceRegistration(): void {
    const floorId = this._config?.floor;
    if (!this.isConnected || !floorId) {
      unregisterCardInstance(this);
      return;
    }
    registerCardInstance(this, {
      kind: "floor",
      targetId: floorId,
      explicitScope: this.inheritedScope ? this.inheritedScope.scope : this._config?.instanceId,
      inherited: Boolean(this.inheritedScope),
      onPeerChange: () => {
        if (this.isConnected) this.schedule();
      },
    });
  }

  get hass(): ClassifierHass | undefined {
    return this._hass;
  }

  set hass(value: ClassifierHass) {
    this._hass = value;
    this.schedule();
  }

  connectedCallback(): void {
    this.style.display = "block";
    this.syncInstanceRegistration();
    this.unsubscribeUserData?.();
    this.unsubscribeUserData = subscribeUserData((key: string) => {
      const floorId = this._config?.floor;
      if (!floorId) return;
      const floorInstance = this.resolvedFloorInstance();
      const floorScope = floorInstance.scope;
      const areaScope = this.resolvedAreaScope(floorInstance);
      if (key === floorExpandedKey(floorId, floorScope)) {
        this._expanded = cachedFloorExpanded(floorId, floorScope);
        if (!this.headerEl) return;
        this.syncChevron();
        this.syncBody();
      } else if (key === floorCollapsedAreasKey(floorId, floorScope)) {
        this._collapsedAreas = cachedFloorCollapsedAreas(floorId, floorScope) ?? this._config?.collapsedAreas ?? 0;
        if (!this.headerEl) return;
        this.syncOptionsButton(this.areaEls.size);
        this.syncBody();
      } else if (key === floorSortByPresenceKey(floorId, floorScope)) {
        this._sortByPresence = cachedFloorSortByPresence(floorId, floorScope) ?? this._config?.sortByPresence ?? true;
        if (!this.headerEl) return;
        this.syncOptionsButton(this.areaEls.size);
        this.schedule();
      } else if (key === floorContentKey(floorId, floorScope)) {
        this._content = cachedFloorContent(floorId, floorScope);
        if (!this.headerEl) return;
        this.syncPin();
        this.syncDots(this.dotModels);
        this.applyContentSection();
      } else if (key.startsWith(PINNED_KEY_PREFIX)) {
        const { instanceId } = splitScopedStateId(key.slice(PINNED_KEY_PREFIX.length));
        if (instanceId === areaScope) this.schedule();
      }
    });
    this.schedule();
  }

  disconnectedCallback(): void {
    unregisterCardInstance(this);
    this.unsubscribeUserData?.();
    this.unsubscribeUserData = undefined;
  }

  private schedule(): void {
    if (this.running) {
      this.queued = true;
      return;
    }
    this.running = true;
    void this.render()
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Floor Card failed to render";
        this.showError(message);
      })
      .finally(() => {
        this.running = false;
        if (this.queued) {
          this.queued = false;
          this.schedule();
        }
      });
  }

  private async render(): Promise<void> {
    if (!this._config || !this._hass) return;

    const hass = this._hass;
    const floorId = this._config.floor;
    this.syncInstanceRegistration();
    const floorInstance = this.resolvedFloorInstance();
    const floorScope = floorInstance.scope;
    const areaScope = this.resolvedAreaScope(floorInstance);
    const same = () =>
      this._hass === hass &&
      this._config?.floor === floorId &&
      this.resolvedFloorInstance().scope === floorScope;
    await ensureUserData(hass);
    if (!same()) return;
    const canClaimLegacy = !floorInstance.explicit && !isLocalDevElement(this) && !isInCardPreview(this);
    if (canClaimLegacy) {
      await claimLegacyFloorState(hass, floorId, floorScope);
      if (!same()) return;
    }
    this._expanded = cachedFloorExpanded(floorId, floorScope);
    this._collapsedAreas = cachedFloorCollapsedAreas(floorId, floorScope) ?? this._config.collapsedAreas;
    this._sortByPresence = cachedFloorSortByPresence(floorId, floorScope) ?? this._config.sortByPresence;
    this._content = cachedFloorContent(floorId, floorScope);
    const { name, icon } = floorDisplay(hass, floorId);
    const areas = areasOnFloor(hass, floorId, this._sortByPresence);
    if (canClaimLegacy && areas.length > 0) {
      await Promise.all(areas.map((area) => claimLegacyAreaState(hass, area.areaId, areaScope)));
      if (!same()) return;
    }
    const classified = areas.map((area) =>
      applyChipPins(classifyArea(hass, area.areaId), cachedPins(area.areaId, areaScope).chip, hass.states ?? {}),
    );
    const climate = floorClimateSummary(classified, hass.states ?? {});
    const hideList = computeFloorHide(classified);
    const slots = collapsedDotSlots(hideList);
    const groups = await Promise.all(
      classified.map(async (sections) => {
        const visible = withoutSections(sections, hideList);
        const disabled = await loadDisabledAutomations(hass, visible.automations);
        return sectionRollups(visible, hass.states ?? {}, disabled);
      }),
    );
    if (!same()) return;

    const areasKey = areas.map((a) => a.areaId).join(",");
    const hideKey = hideList.join(",");
    const areaScopeKey = `${areaScope}|${floorInstance.explicit ? "1" : "0"}`;
    const dots = floorDotRow(slots, groups);
    const presenceInfo = hideList.includes("occupancy")
      ? { hasSensors: false, occupied: false, lastChangedMs: null }
      : floorPresenceInfo(classified, hass.states ?? {});
    const presenceBadge = formatPresenceBadge(presenceInfo);
    const occupancyTip = floorOccupancyTooltip(groups);

    // Build the fixed chrome on first render
    if (!this.headerEl) {
      this.headerEl = this.buildHeader();
      this.bodyEl = document.createElement("div");
      this.bodyEl.className = "floor-card-body";
      this.bodyEl.style.cssText = "display:flex;flex-direction:column;gap:8px";
      this.append(this.headerEl, this.bodyEl);
    }

    // Rebuild header content when floor identity changes
    const floorKey = `${floorId}|${name}|${icon}`;
    if (this.renderedFloor !== floorKey) {
      this.populateHeader(this.headerEl, icon, name);
      this.renderedFloor = floorKey;
    }

    // Keep chevron in sync with collapse state
    this.syncChevron();
    this.syncPresence(presenceBadge, occupancyTip);
    this.syncClimate(climate);
    this.syncOptionsButton(areas.length);
    this.dotModels = dots;
    this.syncPin();
    this.syncDots(dots);

    // Rebuild area list when membership or order changes
    if (this.renderedAreas !== areasKey) {
      this.syncAreaCards(areas, hass, hideList, areaScope, floorInstance.explicit);
      this.renderedAreas = areasKey;
      this.renderedHide = hideKey;
      this.renderedAreaScope = areaScopeKey;
    } else if (this.renderedHide !== hideKey || this.renderedAreaScope !== areaScopeKey) {
      // Area list unchanged but hidden sections or scope changed — update child configs
      for (const [areaId, el] of this.areaEls) {
        el.setInheritedScope?.(areaScope, floorInstance.explicit);
        el.setConfig?.({ area: areaId, hide_sections: hideList });
      }
      this.renderedHide = hideKey;
      this.renderedAreaScope = areaScopeKey;
    }

    this.syncBody();
    this.applyContentSection();

    // Always forward hass to every area card
    for (const el of this.areaEls.values()) {
      el.hass = hass;
    }

    this.querySelector("[data-floor-card-error]")?.remove();
  }

  private buildHeader(): HTMLElement {
    const header = document.createElement("div");
    header.className = "floor-card-header";
    // Inline styles: the card renders inside a Lovelace shadow tree, so a
    // document stylesheet does not reach it.
    header.style.cssText = [
      "display:flex",
      "flex-direction:column",
      "align-items:stretch",
      "box-sizing:border-box",
      "gap:2px",
      "padding:2px 0 4px",
      "background:none",
      "overflow:visible",
      "cursor:pointer",
      "user-select:none",
      "color:var(--primary-text-color)",
    ].join(";");
    header.addEventListener("click", (event) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(".floor-card-pin, .floor-card-dot, .floor-card-options-btn, .floor-card-options-menu")
      ) {
        return;
      }
      this.toggle();
    });
    return header;
  }

  private populateHeader(header: HTMLElement, icon: string | null, name: string): void {
    header.innerHTML = "";

    let iconEl: HTMLElement | undefined;
    if (icon) {
      iconEl = document.createElement("ha-icon");
      iconEl.className = "floor-card-icon";
      iconEl.setAttribute("icon", icon);
      iconEl.style.cssText = [
        "display:inline-flex",
        "flex:0 0 auto",
        "width:24px",
        "height:24px",
        "margin:0 22px 0 8px",
        "--mdc-icon-size:24px",
        "color:var(--primary-text-color)",
      ].join(";");
    }

    const nameEl = document.createElement("h4");
    nameEl.className = "floor-card-name";
    nameEl.textContent = name;
    nameEl.style.cssText = [
      "display:block",
      "flex:0 1 auto",
      "margin:0 12px 0 " + (icon ? "0" : "16px"),
      "padding:0",
      "min-width:0",
      "font-family:inherit",
      "font-size:16px",
      "font-weight:600",
      "line-height:1.6",
      "color:var(--primary-text-color)",
      "white-space:nowrap",
      "overflow:hidden",
      "text-overflow:ellipsis",
    ].join(";");

    this.presenceEl = document.createElement("span");
    this.presenceEl.className = "floor-card-presence-pill";
    this.presenceEl.style.cssText = [
      "display:none",
      "align-items:center",
      "flex:0 0 auto",
      "margin:0",
      "padding:1px 6px",
      "border-radius:999px",
      "font-size:10px",
      "font-weight:600",
      "line-height:16px",
      "letter-spacing:0.01em",
      "white-space:nowrap",
    ].join(";");
    this.presenceEl.addEventListener("pointerenter", () => {
      const text = this.presenceEl?.dataset.areaTip;
      if (!text || !this.presenceEl) return;
      showAreaDotTooltip(this.presenceEl, text);
    });
    this.presenceEl.addEventListener("pointerleave", hideAreaDotTooltip);
    this.presenceEl.addEventListener("pointerdown", hideAreaDotTooltip);

    this.climateEl = document.createElement("span");
    this.climateEl.className = "floor-card-climate";
    this.climateEl.style.cssText = [
      "display:none",
      "flex:0 1 auto",
      "min-width:0",
      "margin:0",
      "font-size:13px",
      "font-weight:500",
      "line-height:1.4",
      "color:var(--secondary-text-color)",
      "white-space:nowrap",
      "overflow:hidden",
      "text-overflow:ellipsis",
    ].join(";");

    const lineEl = document.createElement("div");
    lineEl.className = "floor-card-line";
    lineEl.style.cssText = [
      "flex:1 1 0",
      "min-width:0",
      "height:6px",
      `margin:0 ${DOT_GAP_PX}px 0 0`,
      "border-radius:6px",
      "opacity:0.6",
      "background-color:var(--bubble-line-background-color, var(--ha-card-background-color, var(--secondary-background-color)))",
    ].join(";");

    this.optionsBtn = createFloorOptionsButton({
      onCollapsedAreasChange: (next) => {
        const hass = this._hass;
        const floorId = this._config?.floor;
        if (!hass || !floorId) return;
        const floorScope = this.resolvedFloorInstance().scope;
        void saveFloorCollapsedAreas(hass, floorId, next, floorScope).then(() => {
          if (this._config?.floor !== floorId || this.resolvedFloorInstance().scope !== floorScope) return;
          this._collapsedAreas = next;
          this.syncOptionsButton(this.areaEls.size);
          this.syncBody();
        });
      },
      onSortByPresenceChange: (next) => {
        const hass = this._hass;
        const floorId = this._config?.floor;
        if (!hass || !floorId) return;
        const floorScope = this.resolvedFloorInstance().scope;
        void saveFloorSortByPresence(hass, floorId, next, floorScope).then(() => {
          if (this._config?.floor !== floorId || this.resolvedFloorInstance().scope !== floorScope) return;
          this._sortByPresence = next;
          this.syncOptionsButton(this.areaEls.size);
          this.schedule();
        });
      },
    });

    if (this.optionsBtn) this.optionsBtn.style.margin = "0";

    this.pinEl = document.createElement("button");
    this.pinEl.type = "button";
    this.pinEl.className = "floor-card-pin";
    this.pinEl.setAttribute("aria-label", "Pinned entities");
    this.pinEl.style.cssText = [
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "box-sizing:border-box",
      "flex:0 0 auto",
      `margin:0 ${DOT_GAP_PX}px 0 0`,
      "padding:0",
      "border:none",
      "border-radius:50%",
      "cursor:pointer",
      `width:${DOT_PX}px`,
      `height:${DOT_PX}px`,
      `--mdc-icon-size:${DOT_ICON_PX}px`,
      "color:var(--secondary-text-color)",
    ].join(";");
    const pinIcon = document.createElement("ha-icon");
    pinIcon.setAttribute("icon", "mdi:pin");
    pinIcon.style.cssText = [
      "display:flex",
      `width:${DOT_ICON_PX}px`,
      `height:${DOT_ICON_PX}px`,
      `--mdc-icon-size:${DOT_ICON_PX}px`,
      "color:inherit",
      "pointer-events:none",
    ].join(";");
    this.pinEl.append(pinIcon);
    this.pinEl.addEventListener("pointerenter", () => {
      if (!this.pinEl) return;
      showAreaDotTooltip(this.pinEl, "Pinned entities");
    });
    this.pinEl.addEventListener("pointerleave", hideAreaDotTooltip);
    this.pinEl.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      hideAreaDotTooltip();
    });
    this.pinEl.addEventListener("click", (event) => {
      event.stopPropagation();
      event.preventDefault();
      this.chooseContent("pinned");
    });

    this.dotsEl = document.createElement("div");
    this.dotsEl.className = "floor-card-dots";
    this.dotsEl.style.cssText = [
      "display:flex",
      "align-items:center",
      "justify-content:flex-end",
      "flex:0 0 auto",
      "min-width:0",
      "overflow:visible",
      `gap:${DOT_GAP_PX}px`,
    ].join(";");
    this.dotsStructure = "";

    const chevronWrap = document.createElement("div");
    chevronWrap.className = "floor-card-chevron";
    chevronWrap.style.cssText = [
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "flex:0 0 auto",
      "box-sizing:border-box",
      `width:${FLOOR_CHEVRON_PX}px`,
      `height:${FLOOR_CHEVRON_PX}px`,
      "margin-left:8px",
      "border-radius:18px",
      "background-color:var(--bubble-icon-background-color, rgba(255, 255, 255, 0.7))",
      "--mdc-icon-size:20px",
      "color:var(--primary-text-color)",
    ].join(";");
    const chevronEl = document.createElement("ha-icon");
    chevronEl.dataset.floorChevron = "";
    chevronEl.setAttribute("icon", this.chevronIcon());
    chevronWrap.append(chevronEl);

    const titleRow = document.createElement("div");
    titleRow.className = "floor-card-title";
    titleRow.style.cssText = [
      "display:flex",
      "align-items:center",
      "box-sizing:border-box",
      "min-width:0",
      "min-height:calc(var(--row-height, 44px) * 0.8 + var(--row-gap, 8px) * (0.8 - 1))",
    ].join(";");
    if (iconEl) titleRow.append(iconEl);
    titleRow.append(nameEl, lineEl, this.pinEl, this.dotsEl, chevronWrap);

    const meta = document.createElement("div");
    meta.className = "floor-card-meta";
    meta.style.cssText = [
      "display:flex",
      "align-items:center",
      "gap:8px",
      "box-sizing:border-box",
      "min-width:0",
      "min-height:22px",
      `padding-left:${icon ? "54px" : "16px"}`,
      "padding-right:8px",
    ].join(";");
    meta.append(this.presenceEl, this.climateEl, this.optionsBtn);
    header.append(titleRow, meta);
  }

  private syncOptionsButton(maxAreas: number): void {
    if (!this.optionsBtn) return;
    syncFloorOptionsButton(this.optionsBtn, {
      collapsedAreas: this._collapsedAreas,
      sortByPresence: this._sortByPresence,
      maxAreas,
    });
  }

  private syncPresence(badge: PresenceBadge | null, tip: string | null): void {
    if (!this.presenceEl) return;
    if (!badge) {
      this.presenceEl.style.display = "none";
      this.presenceEl.textContent = "";
      delete this.presenceEl.dataset.areaTip;
      return;
    }
    this.presenceEl.style.display = "inline-flex";
    this.presenceEl.textContent = badge.text;
    this.presenceEl.dataset.occupied = badge.occupied ? "1" : "0";
    this.presenceEl.style.background = badge.occupied
      ? "color-mix(in srgb, var(--success-color, #4caf50) 20%, transparent)"
      : "color-mix(in srgb, var(--secondary-text-color, #888) 16%, transparent)";
    this.presenceEl.style.color = badge.occupied
      ? "var(--success-color, #4caf50)"
      : "var(--secondary-text-color)";
    if (tip) this.presenceEl.dataset.areaTip = tip;
    else delete this.presenceEl.dataset.areaTip;
  }

  private syncClimate(climate: FloorClimateSummary): void {
    if (!this.climateEl) return;
    const parts = [climate.temperature, climate.humidity].filter(
      (part): part is string => typeof part === "string" && part.length > 0,
    );
    if (parts.length === 0) {
      this.climateEl.style.display = "none";
      this.climateEl.textContent = "";
      return;
    }
    this.climateEl.style.display = "block";
    this.climateEl.textContent = parts.join(" · ");
  }

  private syncDots(dots: FloorDot[]): void {
    const row = this.dotsEl;
    if (!row) return;
    const live = dots.some((dot) => dot.state !== "empty");
    row.style.display = live ? "flex" : "none";
    if (!live) {
      if (row.childElementCount) row.replaceChildren();
      this.dotsStructure = "";
      return;
    }
    const structure = dots.map((dot) => `${dot.id}:${dot.state}`).join(",");
    if (structure !== this.dotsStructure || row.childElementCount !== dots.length) {
      this.dotsStructure = structure;
      row.replaceChildren(...dots.map((dot) => this.makeDot(dot)));
    } else {
      dots.forEach((dot, index) => {
        const el = row.children[index];
        if (el instanceof HTMLElement) this.paintDot(el, dot);
      });
    }
  }

  private makeDot(dot: FloorDot): HTMLElement {
    const el = document.createElement("div");
    el.className = "floor-card-dot";
    el.style.cssText = [
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "box-sizing:border-box",
      `flex:0 0 ${DOT_PX}px`,
      `width:${DOT_PX}px`,
      `height:${DOT_PX}px`,
      "padding:0",
      "border-radius:50%",
      "overflow:hidden",
    ].join(";");
    const icon = document.createElement("ha-icon");
    icon.setAttribute("icon", dot.icon);
    icon.style.cssText = [
      "display:flex",
      `width:${DOT_ICON_PX}px`,
      `height:${DOT_ICON_PX}px`,
      `--mdc-icon-size:${DOT_ICON_PX}px`,
      "color:inherit",
    ].join(";");
    el.append(icon);
    el.addEventListener("click", (event) => {
      event.stopPropagation();
      event.preventDefault();
      if (el.style.pointerEvents === "none") return;
      const clicked = parseFloorContent(dot.id);
      if (clicked === "pinned") return;
      this.chooseContent(clicked);
    });
    el.addEventListener("pointerenter", () => {
      const text = el.dataset.areaTip;
      if (!text) return;
      showAreaDotTooltip(el, text);
    });
    el.addEventListener("pointerleave", hideAreaDotTooltip);
    el.addEventListener("pointerdown", hideAreaDotTooltip);
    this.paintDot(el, dot);
    return el;
  }

  private paintDot(el: HTMLElement, dot: FloorDot): void {
    if (dot.label) el.dataset.areaTip = dot.label;
    else delete el.dataset.areaTip;
    const empty = dot.state === "empty";
    const selected = this._content === dot.id;
    el.style.visibility = "visible";
    el.style.pointerEvents = empty ? "none" : "auto";
    el.style.cursor = empty ? "default" : "pointer";
    el.style.background = dot.background;
    el.style.color = dot.color;
    const shadows: string[] = [];
    if (dot.ring) shadows.push(`inset 0 0 0 1.5px ${dot.ring}`);
    if (selected) {
      shadows.push("0 0 0 1.5px var(--ha-card-background, var(--card-background-color, #fff))");
      shadows.push("0 0 0 3px var(--primary-color)");
    }
    el.style.boxShadow = shadows.length > 0 ? shadows.join(", ") : "none";
    if (empty) {
      el.removeAttribute("role");
      el.removeAttribute("aria-pressed");
      el.removeAttribute("aria-label");
    } else {
      el.setAttribute("role", "button");
      el.setAttribute("aria-pressed", selected ? "true" : "false");
      el.setAttribute("aria-label", dot.label ?? dot.id);
    }
    const icon = el.querySelector("ha-icon");
    if (icon instanceof HTMLElement) {
      icon.style.display = empty ? "none" : "flex";
      icon.style.pointerEvents = "none";
    }
  }

  private syncPin(): void {
    const pin = this.pinEl;
    if (!pin) return;
    const selected = this._content === "pinned";
    pin.setAttribute("aria-pressed", selected ? "true" : "false");
    pin.style.background = selected ? "var(--primary-color)" : "transparent";
    pin.style.color = selected ? "var(--text-primary-color, #fff)" : "var(--secondary-text-color)";
    pin.style.boxShadow = selected ? "none" : "inset 0 0 0 1.5px var(--secondary-text-color)";
  }

  private applyContentSection(): void {
    const section = this._content === "pinned" ? null : this._content;
    for (const el of this.areaEls.values()) el.setContentSection?.(section);
  }

  private chooseContent(clicked: FloorContent): void {
    const next = nextFloorContent(this._content, clicked);
    if (next === this._content) return;
    const hass = this._hass;
    const floorId = this._config?.floor;
    if (!hass || !floorId) return;
    const floorScope = this.resolvedFloorInstance().scope;
    this._content = next;
    this.syncPin();
    this.syncDots(this.dotModels);
    this.applyContentSection();
    void saveFloorContent(hass, floorId, next, floorScope).then(
      () => undefined,
      () => {
        if (this._config?.floor !== floorId || this.resolvedFloorInstance().scope !== floorScope) return;
        this._content = cachedFloorContent(floorId, floorScope);
        this.syncPin();
        this.syncDots(this.dotModels);
        this.applyContentSection();
      },
    );
  }

  private chevronIcon(): string {
    return this._expanded ? "mdi:chevron-up" : "mdi:chevron-down";
  }

  private syncChevron(): void {
    const chevron = this.headerEl?.querySelector<HTMLElement>("[data-floor-chevron]");
    if (chevron) {
      chevron.setAttribute("icon", this.chevronIcon());
    }
  }

  private syncAreaCards(
    areas: AreaRef[],
    hass: ClassifierHass,
    hideList: RollupId[],
    areaScope: string,
    explicit: boolean,
  ): void {
    const nextEls = new Map<string, AreaCardElement>();
    const fragment = document.createDocumentFragment();

    for (const { areaId } of areas) {
      let el = this.areaEls.get(areaId);
      if (!el) {
        el = document.createElement("area-card") as AreaCardElement;
      }
      el.setInheritedScope?.(areaScope, explicit);
      el.setConfig?.({ area: areaId, hide_sections: hideList });
      nextEls.set(areaId, el);
      fragment.appendChild(el);
    }

    // Remove elements that belong to areas no longer on this floor
    for (const [areaId, el] of this.areaEls) {
      if (!nextEls.has(areaId)) el.remove();
    }

    if (this.bodyEl) {
      this.bodyEl.innerHTML = "";
      this.bodyEl.appendChild(fragment);
    }

    this.areaEls = nextEls;
  }

  private toggle(): void {
    const hass = this._hass;
    const floorId = this._config?.floor;
    if (!hass || !floorId) return;
    const floorScope = this.resolvedFloorInstance().scope;
    const next = !this._expanded;
    void saveFloorExpanded(hass, floorId, next, floorScope).then(
      () => {
        if (this._config?.floor !== floorId || this.resolvedFloorInstance().scope !== floorScope) return;
        this._expanded = next;
        this.syncChevron();
        this.syncBody();
      },
      () => {
        // A rejected save leaves the floor open or closed as it was.
      },
    );
  }

  private syncBody(): void {
    if (!this.bodyEl) return;
    const collapsedLimit = this._collapsedAreas;
    const showBody = this._expanded || (collapsedLimit > 0 && this.areaEls.size > 0);
    // An empty display value clears the flex set on the body, so the 8px gap
    // never applies and the area cards stack with no column gap.
    this.bodyEl.style.display = showBody ? "flex" : "none";

    let index = 0;
    for (const el of this.areaEls.values()) {
      const visible = this._expanded || index < collapsedLimit;
      el.style.display = visible ? "" : "none";
      index++;
    }
  }

  private showError(message: string): void {
    let error = this.querySelector("[data-floor-card-error]");
    if (!error) {
      error = document.createElement("div");
      error.setAttribute("data-floor-card-error", "");
      this.append(error);
    }
    error.textContent = message;
  }
}

function floorOccupancyTooltip(groups: readonly (readonly SectionRollup[])[]): string | null {
  let merged: SectionRollup | undefined;
  for (const group of groups) {
    const occ = group.find((rollup) => rollup.id === "occupancy");
    if (!occ) continue;
    if (!merged) merged = { ...occ };
    else {
      merged.active += occ.active;
      merged.total += occ.total;
    }
  }
  return merged ? rollupLabel(merged) : null;
}

if (!customElements.get("floor-card")) {
  customElements.define("floor-card", FloorCard);
}

type CustomCard = {
  type: string;
  name: string;
  description: string;
  preview: boolean;
  documentationURL: string;
};

const registry = window as Window & { customCards?: CustomCard[] };
registry.customCards = registry.customCards || [];
if (!registry.customCards.some((card) => card.type === "floor-card")) {
  registry.customCards.push({
    type: "floor-card",
    name: "Floor Card",
    description: "Collapsible floor header with one Area Card per area on the floor",
    preview: true,
    documentationURL: "https://github.com/Helpmeeters/area-card#floor-card",
  });
}
