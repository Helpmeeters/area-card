export const BERMUDA_MUSIC_CARD_TAG = "bermuda-music-card";

/**
 * Lovelace type for the installed Helpmeet: Bermuda Music Card (`custom:bermuda-music-card`).
 * Returns `undefined` when the Bermuda Music Card frontend plugin is not registered.
 */
export function bermudaMusicCardType(): string | undefined {
  if (elementDefined(BERMUDA_MUSIC_CARD_TAG)) return `custom:${BERMUDA_MUSIC_CARD_TAG}`;
  return undefined;
}

function elementDefined(name: string): boolean {
  if (typeof customElements === "undefined" || typeof customElements.get !== "function") return false;
  return Boolean(customElements.get(name));
}
