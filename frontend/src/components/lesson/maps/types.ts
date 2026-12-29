import type * as React from "react";

export interface RegionMapDefinition {
  id: string;
  width: number;
  height: number;
  sourceLabel: string;
  Artwork: React.ComponentType;
}
