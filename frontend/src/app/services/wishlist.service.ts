import { computed, Injectable, signal } from '@angular/core';
import { PlaceSummary, toWishlistItem, WishlistItem } from '../models/place';

const STORAGE_KEY = 'mandry.wishlist';

@Injectable({ providedIn: 'root' })
export class WishlistService {
  private readonly itemsState = signal<WishlistItem[]>(this.read());

  readonly items = this.itemsState.asReadonly();
  readonly count = computed(() => this.itemsState().length);

  has(id: string): boolean {
    return this.itemsState().some((item) => item.id === id);
  }

  add(place: PlaceSummary): void {
    if (this.has(place.id)) return;
    const next = [toWishlistItem(place), ...this.itemsState()];
    this.persist(next);
  }

  remove(id: string): void {
    this.persist(this.itemsState().filter((item) => item.id !== id));
  }

  toggle(place: PlaceSummary): void {
    if (this.has(place.id)) this.remove(place.id);
    else this.add(place);
  }

  private persist(items: WishlistItem[]): void {
    this.itemsState.set(items);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* приватний режим або переповнення — список живе до рефреша */
    }
  }

  private read(): WishlistItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is WishlistItem =>
          Boolean(item && typeof item.id === 'string' && typeof item.name === 'string'),
      );
    } catch {
      return [];
    }
  }
}
