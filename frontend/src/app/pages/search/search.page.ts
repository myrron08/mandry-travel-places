import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, finalize, of, switchMap, tap } from 'rxjs';
import { PlaceCardComponent } from '../../components/place-card/place-card.component';
import { SearchResponse } from '../../models/place';
import { GeolocationService } from '../../services/geolocation.service';
import { PlacesService } from '../../services/places.service';
import { rememberView } from '../../services/view-memory';

const LAST_CITY_KEY = 'mandry.lastCity';

function readLastCity(): string {
  try {
    return localStorage.getItem(LAST_CITY_KEY) || '';
  } catch {
    return '';
  }
}

function writeLastCity(city: string): void {
  try {
    localStorage.setItem(LAST_CITY_KEY, city);
  } catch {
    /* приватний режим — просто не запам'ятаємо */
  }
}

@Component({
  selector: 'app-search-page',
  standalone: true,
  imports: [ReactiveFormsModule, PlaceCardComponent],
  templateUrl: './search.page.html',
  styleUrl: './search.page.scss',
})
export class SearchPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly placesApi = inject(PlacesService);
  private readonly geo = inject(GeolocationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly geoSupported = this.geo.supported;
  readonly loading = signal(false);
  readonly locating = signal(false);
  readonly error = signal<string | null>(null);
  readonly result = signal<SearchResponse | null>(null);
  private searchSeq = 0;

  readonly form = this.fb.nonNullable.group({
    city: [readLastCity()],
    query: [''],
  });

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        tap((params) => {
          this.form.patchValue(
            {
              city: params.get('city') ?? this.form.controls.city.value,
              query: params.get('q') ?? '',
            },
            { emitEvent: false },
          );
        }),
        switchMap((params) => {
          const query = params.get('q') ?? '';
          const lat = params.get('lat');
          const lon = params.get('lon');
          const city = params.get('city') ?? '';

          if (!lat && !city) {
            return of(null);
          }

          if (lat || lon) {
            const latN = Number(lat);
            const lonN = Number(lon);
            if (
              !lat ||
              !lon ||
              !Number.isFinite(latN) ||
              !Number.isFinite(lonN) ||
              latN < -90 ||
              latN > 90 ||
              lonN < -180 ||
              lonN > 180
            ) {
              this.searchSeq += 1;
              this.loading.set(false);
              this.error.set('Некоректні координати');
              this.result.set(null);
              return of(null);
            }
          }

          this.loading.set(true);
          this.error.set(null);
          const requestId = ++this.searchSeq;

          const opts =
            lat && lon
              ? { lat: Number(lat), lon: Number(lon), query }
              : { city, query };

          return this.placesApi.search(opts).pipe(
            finalize(() => {
              if (requestId === this.searchSeq) this.loading.set(false);
            }),
            catchError((err: HttpErrorResponse) => {
              if (requestId === this.searchSeq) {
                const message =
                  typeof err.error?.error === 'string'
                    ? err.error.error
                    : 'Пошук не вдався. Перевір, чи запущений API.';
                this.error.set(message);
                this.result.set(null);
              }
              return of(null);
            }),
          );
        }),
      )
      .subscribe((data) => {
        if (!data) return;
        rememberView(this.router.url);
        this.result.set(data);
        if (data.locationLabel) {
          this.form.controls.city.setValue(data.locationLabel, { emitEvent: false });
          writeLastCity(data.locationLabel);
        }
      });
  }

  submit(): void {
    const city = this.form.controls.city.value.trim();
    const query = this.form.controls.query.value.trim();
    if (!city) {
      this.error.set('Напиши місто — або натисни «біля мене», якщо браузер віддасть координати.');
      return;
    }

    writeLastCity(city);
    void this.router.navigate(['/search'], {
      queryParams: { city, q: query || null, lat: null, lon: null },
    });
  }

  async nearMe(): Promise<void> {
    this.error.set(null);
    this.locating.set(true);
    try {
      const pos = await this.geo.getPosition();
      const query = this.form.controls.query.value.trim();
      await this.router.navigate(['/search'], {
        queryParams: {
          lat: pos.lat.toFixed(5),
          lon: pos.lon.toFixed(5),
          q: query || null,
          city: null,
        },
      });
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Геолокація не спрацювала');
    } finally {
      this.locating.set(false);
    }
  }

  cacheNote(): string | null {
    const data = this.result();
    if (!data?.cached || data.cacheRemainingMs == null) return null;
    const minutes = Math.max(1, Math.round(data.cacheRemainingMs / 60000));
    return `З кешу, ще близько ${minutes} хв`;
  }
}
