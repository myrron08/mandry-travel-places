export interface PlaceTip {
  text: string;
  source: string;
}

export interface PlaceSummary {
  id: string;
  name: string;
  category: string;
  rating: number | null;
  address: string;
  lat: number | null;
  lon: number | null;
  photo: string | null;
  distance: number | null;
}

export interface PlaceDetails extends PlaceSummary {
  photos: string[];
  tips: PlaceTip[];
  website: string | null;
  wikiUrl: string | null;
  osmUrl: string | null;
}

export interface SearchResponse {
  cached: boolean;
  cacheRemainingMs: number | null;
  locationLabel: string;
  results: PlaceSummary[];
}

export interface WishlistItem extends PlaceSummary {
  addedAt: number;
}

export function toWishlistItem(place: PlaceSummary): WishlistItem {
  return {
    ...place,
    addedAt: Date.now(),
  };
}
