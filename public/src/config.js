// Site-wide settings, shared by the browser code (public/src) and the Node build
// scripts (scripts/). Plain ES module with no imports, so both can load it.

// Placeholder product name. Renaming the site is a one-line change here: the page
// title, the About dialog and the data scripts' User-Agent all read this constant.
export const SITE_NAME = 'World.com';

export const SITE_URL = 'https://world.jonathansewe.com';
export const SOURCE_URL = 'https://github.com/jonathansewe/World_globe';

// Wikidata Query Service endpoint. WDQS is moving to a new backend in 2026-27 with
// new URLs (DATA_SOURCES.md, source 2): when that happens, change only this line.
export const WDQS_ENDPOINT = 'https://query.wikidata.org/sparql';

// GDELT DOC 2.0 API endpoint (DATA_SOURCES.md, source 4).
export const GDELT_DOC_ENDPOINT = 'https://api.gdeltproject.org/api/v2/doc/doc';

// User-Agent for build-time requests. Wikimedia asks for a descriptive one with contact info.
export const BOT_USER_AGENT = `${SITE_NAME} data refresh (${SOURCE_URL})`;

// NASA GIBS WMTS root for Web Mercator tiles (DATA_SOURCES.md, section 10; PLAN.md M7).
export const GIBS_WMTS_ROOT = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
// The layer M7 uses: no date dimension (a fixed mosaic), JPEG tiles, zoom levels 0–8.
// Facts from scripts/check-gibs.mjs in CI on 2026-12-12 (DATA_SOURCES.md section 10).
export const GIBS_LAYER = 'BlueMarble_ShadedRelief_Bathymetry';
export const GIBS_TILE_MATRIX_SET = 'GoogleMapsCompatible_Level8';
export const GIBS_MAX_LEVEL = 8;
