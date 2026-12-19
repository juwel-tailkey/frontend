/**
 * Preview screens are built from the Figma prototype and are switched off by
 * default, so the deployed app is unchanged until someone sets
 * VITE_PREVIEW_SCREENS=true in the front end's .env and rebuilds.
 */
export const PREVIEW_SCREENS = import.meta.env.VITE_PREVIEW_SCREENS === "true";
