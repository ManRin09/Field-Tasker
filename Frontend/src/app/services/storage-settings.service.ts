import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { HANDLE_FORBIDDEN_INLINE } from '../core/interceptors/http-context.tokens';
import type {
  StorageSettingsOverview,
  UpdateStorageSettingsPayload,
} from '../models/storage-settings.model';

@Injectable({ providedIn: 'root' })
export class StorageSettingsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  getSettings(): Observable<StorageSettingsOverview> {
    return this.http.get<StorageSettingsOverview>(`${this.apiBaseUrl}/storage/settings`, {
      context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
    });
  }

  updateSettings(payload: UpdateStorageSettingsPayload): Observable<StorageSettingsOverview> {
    return this.http.patch<StorageSettingsOverview>(
      `${this.apiBaseUrl}/storage/settings`,
      payload,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }
}
