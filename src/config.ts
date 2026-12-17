// The Bun server hosts both the site and API on the same origin.
export const EARTHMC_API_URL =
  import.meta.env.VITE_API_URL || "/api/v4";

// Public Dynmap/Map base used for "View on map" links.
export const EARTHMC_MAP_URL = "https://map.earthmc.net";
