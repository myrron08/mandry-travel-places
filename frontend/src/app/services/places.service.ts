import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../environment';
import { PlaceDetails, SearchResponse } from '../models/place';

@Injectable({ providedIn: 'root' })
export class PlacesService {
  private readonly http = inject(HttpClient);

  search(opts: { city?: string; query?: string; lat?: number; lon?: number }) {
    let params = new HttpParams();
    if (opts.city) params = params.set('city', opts.city);
    if (opts.query) params = params.set('q', opts.query);
    if (opts.lat != null && opts.lon != null) {
      params = params.set('lat', String(opts.lat)).set('lon', String(opts.lon));
    }

    return this.http.get<SearchResponse>(`${environment.apiBase}/places`, { params });
  }

  details(id: string) {
    return this.http.get<PlaceDetails>(
      `${environment.apiBase}/places/${encodeURIComponent(id)}`,
    );
  }
}
