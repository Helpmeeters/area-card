export const ALARMO_CARD_TAG = "alarmo-card";

/**
 * Lovelace type for the installed Alarmo Card (`custom:alarmo-card`).
 * Returns `undefined` when the Alarmo Card frontend plugin is not registered.
 */
export function alarmoCardType(): string | undefined {
  if (elementDefined(ALARMO_CARD_TAG)) return `custom:${ALARMO_CARD_TAG}`;
  return undefined;
}

function elementDefined(name: string): boolean {
  if (typeof customElements === "undefined" || typeof customElements.get !== "function") return false;
  return Boolean(customElements.get(name));
}
