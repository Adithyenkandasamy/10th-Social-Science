import { EUROPE_MEDITERRANEAN_MAP } from "./europe-mediterranean";
import type { RegionMapDefinition } from "./types";

export type { RegionMapDefinition } from "./types";

// Region map files live in dedicated modules (Europe, World, India, Tamil Nadu, etc.)
// so lessons select their map by `lesson.map.region` without embedding drawing code in MapTab.
const REGION_MAPS: Record<string, RegionMapDefinition> = {
  europe_mediterranean: EUROPE_MEDITERRANEAN_MAP,
};

export function resolveRegionMap(region: string): RegionMapDefinition {
  return REGION_MAPS[region] ?? EUROPE_MEDITERRANEAN_MAP;
}
