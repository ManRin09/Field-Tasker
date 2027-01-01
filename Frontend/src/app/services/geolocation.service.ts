import { Injectable } from '@angular/core';

export interface GeolocationCoordinatesResult {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number | null;
}

export class GeolocationRequestError extends Error {
  constructor(
    readonly code: 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT',
    message: string,
  ) {
    super(message);
    this.name = 'GeolocationRequestError';
  }
}

@Injectable({ providedIn: 'root' })
export class GeolocationService {
  getCurrentPosition(): Promise<GeolocationCoordinatesResult> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== 'function'
    ) {
      return Promise.reject(
        new GeolocationRequestError(
          'UNSUPPORTED',
          'Tu navegador no soporta geolocalización. Puedes fijar el pin manualmente en el mapa.',
        ),
      );
    }

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: Number(position.coords.latitude.toFixed(6)),
            longitude: Number(position.coords.longitude.toFixed(6)),
            accuracy:
              typeof position.coords.accuracy === 'number' &&
              Number.isFinite(position.coords.accuracy)
                ? Math.round(position.coords.accuracy * 10) / 10
                : null,
          });
        },
        (error) => {
          switch (error?.code) {
            case 1:
              reject(
                new GeolocationRequestError(
                  'PERMISSION_DENIED',
                  'Permiso de ubicación denegado. Puedes fijar el pin manualmente en el mapa o continuar sin ubicación.',
                ),
              );
              break;
            case 2:
              reject(
                new GeolocationRequestError(
                  'POSITION_UNAVAILABLE',
                  'No fue posible obtener la señal GPS en este momento.',
                ),
              );
              break;
            case 3:
              reject(
                new GeolocationRequestError(
                  'TIMEOUT',
                  'Se agotó el tiempo de espera al detectar tu ubicación.',
                ),
              );
              break;
            default:
              reject(
                new GeolocationRequestError(
                  'POSITION_UNAVAILABLE',
                  'No se pudo detectar tu ubicación actual.',
                ),
              );
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 30_000,
        },
      );
    });
  }
}
