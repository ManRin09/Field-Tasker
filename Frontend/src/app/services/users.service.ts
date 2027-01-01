import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { HANDLE_FORBIDDEN_INLINE } from '../core/interceptors/http-context.tokens';
import type {
  CreateTenantUserPayload,
  PaginatedTenantUsers,
  TenantUser,
  TenantUserRole,
  UpdateTenantUserPayload,
} from '../models/tenant-user.model';

export interface ListTenantUsersParams {
  readonly page?: number;
  readonly limit?: number;
  readonly role?: TenantUserRole;
  readonly isActive?: boolean;
  readonly projectId?: string;
}

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  listUsers(params?: ListTenantUsersParams): Observable<PaginatedTenantUsers> {
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('limit', String(params?.limit ?? 100));

    if (params?.role !== undefined) {
      httpParams = httpParams.set('role', params.role);
    }
    if (params?.isActive !== undefined) {
      httpParams = httpParams.set('isActive', String(params.isActive));
    }
    if (params?.projectId?.trim()) {
      httpParams = httpParams.set('projectId', params.projectId.trim());
    }

    return this.http.get<PaginatedTenantUsers>(`${this.apiBaseUrl}/users`, {
      params: httpParams,
      context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
    });
  }

  createUser(payload: CreateTenantUserPayload): Observable<TenantUser> {
    return this.http.post<TenantUser>(`${this.apiBaseUrl}/users`, payload, {
      context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
    });
  }

  updateUser(id: string, payload: UpdateTenantUserPayload): Observable<TenantUser> {
    return this.http.patch<TenantUser>(
      `${this.apiBaseUrl}/users/${encodeURIComponent(id)}`,
      payload,
      { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) },
    );
  }

  deactivateUser(id: string): Observable<TenantUser> {
    return this.http.delete<TenantUser>(`${this.apiBaseUrl}/users/${encodeURIComponent(id)}`, {
      context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
    });
  }
}
