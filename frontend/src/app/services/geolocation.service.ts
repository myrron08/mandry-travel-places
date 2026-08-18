import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class GeolocationService {
  readonly supported = typeof navigator !== 'undefined' && 'geolocation' in navigator;

  getPosition(): Promise<{ lat: number; lon: number }> {
    return new Promise((resolve, reject) => {
      if (!this.supported) {
        reject(new Error('Цей браузер не вміє віддавати геолокацію'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error('Без дозволу на геолокацію шукатиму лише за містом'));
            return;
          }
          if (err.code === err.TIMEOUT) {
            reject(new Error('Геолокація зависла. Дозволь доступ або введи місто руками.'));
            return;
          }
          reject(new Error('Не вдалося визначити місце. Спробуй ввести місто руками.'));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 30_000 },
      );
    });
  }
}
