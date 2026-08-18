import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { RatingComponent } from '../../components/rating/rating.component';
import { PlaceDetails } from '../../models/place';
import { PlacesService } from '../../services/places.service';
import { lastView } from '../../services/view-memory';
import { WishlistService } from '../../services/wishlist.service';
import { displayPhoto } from '../../utils/photo';

@Component({
  selector: 'app-place-detail-page',
  standalone: true,
  imports: [RatingComponent],
  templateUrl: './place-detail.page.html',
  styleUrl: './place-detail.page.scss',
})
export class PlaceDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly placesApi = inject(PlacesService);
  readonly wishlist = inject(WishlistService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly activePhoto = signal<string | null>(null);

  readonly place = toSignal(
    this.route.paramMap.pipe(
      map((params) => params.get('id') ?? ''),
      distinctUntilChanged(),
      tap(() => {
        this.loading.set(true);
        this.error.set(null);
        this.activePhoto.set(null);
      }),
      switchMap((id) => this.loadDetails(id)),
    ),
    { initialValue: null as PlaceDetails | null },
  );

  readonly saved = computed(() => {
    const place = this.place();
    return place ? this.wishlist.has(place.id) : false;
  });

  toggle(): void {
    const place = this.place();
    if (place) this.wishlist.toggle(place);
  }

  back(): void {
    void this.router.navigateByUrl(lastView());
  }

  photoSrc(url: string | null | undefined): string | null {
    return displayPhoto(url);
  }

  private loadDetails(id: string) {
    if (!id) {
      this.loading.set(false);
      this.error.set('Невідомий ідентифікатор місця');
      return of(null);
    }

    return this.placesApi.details(id).pipe(
      tap((place) => {
        this.activePhoto.set(place.photos[0] || place.photo);
        this.loading.set(false);
      }),
      catchError((err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(
          typeof err.error?.error === 'string' ? err.error.error : 'Не витягнув деталі місця',
        );
        return of(null);
      }),
    );
  }
}
