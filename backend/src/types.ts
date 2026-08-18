export type PlaceTip = {
  text: string;
  source: string;
};

export type PlaceSummary = {
  id: string;
  name: string;
  category: string;
  rating: number | null;
  address: string;
  lat: number | null;
  lon: number | null;
  photo: string | null;
  distance: number | null;
};

export type PlaceDetails = PlaceSummary & {
  photos: string[];
  tips: PlaceTip[];
  website: string | null;
  wikiUrl: string | null;
  osmUrl: string | null;
};

export type SearchPayload = {
  cached: boolean;
  cacheRemainingMs: number | null;
  locationLabel: string;
  results: PlaceSummary[];
};

export type GeoPoint = {
  lat: number;
  lon: number;
  label: string;
  boundingBox?: string;
};
