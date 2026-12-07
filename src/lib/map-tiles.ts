export type MapTileMode = "satellite" | "street";

export const DEFAULT_MAP_TILE_MODE: MapTileMode = "satellite";

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY?.trim() || "";

export interface TileProviderConfig {
  url: string;
  attribution: string;
  maxZoom: number;
  label: string;
}

export const MAP_TILE_PROVIDERS: Record<MapTileMode, TileProviderConfig> = {
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    maxZoom: 19,
    label: "Satellite",
  },
  street: MAPTILER_KEY
    ? {
        url: `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`,
        attribution: "&copy; MapTiler &copy; OpenStreetMap contributors",
        maxZoom: 20,
        label: "Street",
      }
    : {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        attribution: "Tiles &copy; Esri",
        maxZoom: 19,
        label: "Street",
      },
};
