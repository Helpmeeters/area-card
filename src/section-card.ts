import type { ClassifierHass } from "./sections";
import { SECTION_CARD_TAG, SECTION_GRID_CLASS, SECTION_HEADER_CLASS } from "./tags";

export interface SectionCardConfig {
  type?: string;
  section?: string;
  title?: string;
  icon?: string;
  color?: string;
  cards?: Record<string, unknown>[];
  grid_options?: { columns?: number; rows?: number | string };
}

interface HuiCardElement extends HTMLElement {
  hass?: ClassifierHass;
  config?: Record<string, unknown>;
  load?: () => Promise<unknown> | void;
}

interface SectionTitleElement extends HTMLElement {
  setConfig?: (config: Record<string, unknown>) => void;
}

/** Picture-entity cameras, including rows wrapped around a camera card. */
export function isCameraSectionCard(card: Record<string, unknown>): boolean {
  let current: unknown = card;
  const seen = new Set<unknown>();
  while (current && typeof current === "object" && !Array.isArray(current) && !seen.has(current)) {
    seen.add(current);
    const record = current as Record<string, unknown>;
    if (record.type === "picture-entity" || typeof record.camera_image === "string") return true;
    current = record.card;
  }
  return false;
}

function columnSpanOf(card: Record<string, unknown>): number {
  const grid = card.grid_options;
  if (grid && typeof grid === "object" && !Array.isArray(grid)) {
    const cols = (grid as { columns?: unknown }).columns;
    if (typeof cols === "number" && Number.isFinite(cols) && cols > 0) {
      return Math.min(12, Math.max(1, Math.round(cols)));
    }
  }
  return 12;
}

function sectionTitleTagFor(host: HTMLElement): string {
  return host.localName.includes("-local-") ? "area-card-local-section-title" : "area-card-section-title";
}

if (typeof HTMLElement !== "undefined" && typeof customElements !== "undefined") {
  class AreaCardSectionCard extends HTMLElement {
    private config?: SectionCardConfig;
    private _hass?: ClassifierHass;
    private surfaceEl?: HTMLElement;
    private headerEl?: HTMLDivElement;
    private titleEl?: SectionTitleElement;
    private gridEl?: HTMLDivElement;
    private titleKey = "";
    private cellKeys: string[] = [];

    createRenderRoot(): HTMLElement {
      return this;
    }

    getCardSize(): number {
      return Math.max(1, (this.config?.cards?.length ?? 0) + 1);
    }

    getGridOptions(): { columns: number } {
      const cols = this.config?.grid_options?.columns;
      return { columns: typeof cols === "number" && cols > 0 ? cols : 6 };
    }

    setConfig(config: SectionCardConfig): void {
      this.config = config;
      this.syncDom();
    }

    set hass(value: ClassifierHass) {
      this._hass = value;
      if (!this.gridEl) return;
      for (const cell of this.gridEl.children) {
        const card = cell.querySelector("hui-card") as HuiCardElement | null;
        if (card) card.hass = value;
      }
    }

    get hass(): ClassifierHass | undefined {
      return this._hass;
    }

    connectedCallback(): void {
      this.classList.add("area-card-section-card");
      this.syncDom();
    }

    private ensureStructure(): void {
      if (this.surfaceEl && this.headerEl && this.titleEl && this.gridEl) return;
      this.classList.add("area-card-section-card");
      const surface = document.createElement("section");
      surface.className = "area-card-section-surface";
      const header = document.createElement("div");
      header.className = SECTION_HEADER_CLASS;
      const title = document.createElement(sectionTitleTagFor(this)) as SectionTitleElement;
      header.append(title);
      const grid = document.createElement("div");
      grid.className = SECTION_GRID_CLASS;
      surface.append(header, grid);
      this.replaceChildren(surface);
      this.surfaceEl = surface;
      this.headerEl = header;
      this.titleEl = title;
      this.gridEl = grid;
      this.titleKey = "";
      this.cellKeys = [];
    }

    private syncDom(): void {
      const config = this.config;
      if (!config) return;
      this.ensureStructure();
      const section = config.section ?? "";
      const cards = Array.isArray(config.cards) ? config.cards : [];
      const columns = this.getGridOptions().columns;

      if (section) this.dataset.section = section;
      else delete this.dataset.section;
      if (columns >= 12) this.dataset.fullWidth = "1";
      else delete this.dataset.fullWidth;
      const cameraCount = cards.filter((card) => isCameraSectionCard(card)).length;
      if (section === "security" && cameraCount > 1) this.dataset.multiCamera = "1";
      else delete this.dataset.multiCamera;

      if (this.surfaceEl) {
        const label = config.title || section || "Section";
        if (this.surfaceEl.getAttribute("aria-label") !== label) {
          this.surfaceEl.setAttribute("aria-label", label);
        }
      }
      if (this.headerEl) {
        if (section) this.headerEl.dataset.section = section;
        else delete this.headerEl.dataset.section;
      }
      if (this.gridEl) {
        if (section) this.gridEl.dataset.section = section;
        else delete this.gridEl.dataset.section;
      }

      if (this.titleEl) {
        const titleConfig = {
          section: config.section,
          title: config.title,
          icon: config.icon,
          color: config.color,
        };
        const nextTitleKey = JSON.stringify(titleConfig);
        if (this.titleKey !== nextTitleKey) {
          this.titleEl.setConfig?.(titleConfig);
          this.titleKey = nextTitleKey;
        }
      }

      const grid = this.gridEl;
      if (!grid) return;

      for (let i = 0; i < cards.length; i += 1) {
        const cardConfig = cards[i];
        const key = JSON.stringify(cardConfig);
        const span = columnSpanOf(cardConfig);
        let cell = grid.children[i] as HTMLElement | undefined;
        let huiCard: HuiCardElement | null = cell
          ? (cell.querySelector(":scope > hui-card") as HuiCardElement | null)
          : null;

        if (!cell || !huiCard) {
          cell = document.createElement("div");
          cell.className = "card";
          huiCard = document.createElement("hui-card") as HuiCardElement;
          cell.append(huiCard);
          grid.append(cell);
        }

        cell.style.setProperty("--column-size", String(span));
        if (span >= 12) cell.classList.add("full-width");
        else cell.classList.remove("full-width");
        if (isCameraSectionCard(cardConfig)) cell.dataset.camera = "1";
        else delete cell.dataset.camera;

        if (this._hass) huiCard.hass = this._hass;
        if (this.cellKeys[i] !== key) {
          huiCard.config = cardConfig;
          this.cellKeys[i] = key;
          void huiCard.load?.();
        }
      }

      while (grid.children.length > cards.length) {
        grid.lastElementChild?.remove();
      }
      this.cellKeys.length = cards.length;
    }
  }

  if (!customElements.get(SECTION_CARD_TAG)) {
    customElements.define(SECTION_CARD_TAG, AreaCardSectionCard);
  }
}
