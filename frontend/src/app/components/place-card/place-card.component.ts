import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlaceSummary } from '../../models/place';
import { WishlistService } from '../../services/wishlist.service';
import { displayPhoto } from '../../utils/photo';
import { RatingComponent } from '../rating/rating.component';

@Component({
  selector: 'app-place-card',
  standalone: true,
  imports: [RouterLink, RatingComponent],
  templateUrl: './place-card.component.html',
  styleUrl: './place-card.component.scss',
})
export class PlaceCardComponent {
  private readonly wishlist = inject(WishlistService);
  private failedId = '';

  readonly place = input.required<PlaceSummary>();
  readonly compact = input(false);

  photoSrc(): string | null {
    if (this.failedId === this.place().id) return null;
    return displayPhoto(this.place().photo);
  }

  onPhotoError(): void {
    this.failedId = this.place().id;
  }

  saved(): boolean {
    return this.wishlist.has(this.place().id);
  }

  toggle(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.wishlist.toggle(this.place());
  }

  hue(): number {
    const id = this.place().id;
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) hash = (hash + id.charCodeAt(i) * 17) % 360;
    return hash;
  }

  distanceLabel(): string | null {
    const meters = this.place().distance;
    if (meters == null) return null;
    if (meters < 1000) return `${Math.round(meters)} м`;
    return `${(meters / 1000).toFixed(1)} км`;
  }
}
