/**
 * Is the marketplace open to everyone? While false it is a preview: only the people in lib/server/marketgate.ts can open it,
 * nothing on the website links to it and search engines are not told about it.
 */
export const MARKET_PUBLIC: boolean = false;
/** Where the marketplace is. The pen drive edition opens it on the website, in the computer's browser. */
export const MARKET_URL = "/marketplace";
export const MARKET_NAME = "SankhyaOS Marketplace";
