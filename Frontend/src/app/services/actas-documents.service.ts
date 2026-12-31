import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { HANDLE_FORBIDDEN_INLINE } from '../core/interceptors/http-context.tokens';
import {
  ActasDocumentFile,
  ActasFolderContents,
  ActasFolderItem,
} from '../models/actas-documents.model';

@Injectable({ providedIn: 'root' })
export class ActasDocumentsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  private inlineContext(): HttpContext {
    return new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true);
  }

  listContents(params: {
    readonly projectId?: string | null;
    readonly parentId?: string | null;
  }): Observable<ActasFolderContents> {
    let httpParams = new HttpParams();
    if (params.projectId) {
      httpParams = httpParams.set('projectId', params.projectId);
    }
    if (params.parentId) {
      httpParams = httpParams.set('parentId', params.parentId);
    }

    return this.http.get<ActasFolderContents>(`${this.apiBaseUrl}/actas-y-firmas/folders`, {
      params: httpParams,
      context: this.inlineContext(),
    });
  }

  createFolder(payload: {
    readonly name: string;
    readonly parentId?: string | null;
    readonly projectId?: string | null;
  }): Observable<ActasFolderItem> {
    return this.http.post<ActasFolderItem>(
      `${this.apiBaseUrl}/actas-y-firmas/folders`,
      {
        name: payload.name,
        parentId: payload.parentId ?? null,
        ...(payload.projectId ? { projectId: payload.projectId } : {}),
      },
      { context: this.inlineContext() },
    );
  }

  updateFolder(
    folderId: string,
    payload: { readonly name?: string; readonly parentId?: string | null },
  ): Observable<ActasFolderItem> {
    return this.http.patch<ActasFolderItem>(
      `${this.apiBaseUrl}/actas-y-firmas/folders/${encodeURIComponent(folderId)}`,
      payload,
      { context: this.inlineContext() },
    );
  }

  deleteFolder(
    folderId: string,
    recursive = false,
  ): Observable<{
    readonly deleted: true;
    readonly folderId: string;
    readonly deletedFoldersCount: number;
    readonly deletedFilesCount: number;
  }> {
    const params = recursive ? new HttpParams().set('recursive', 'true') : undefined;
    return this.http.delete<{
      readonly deleted: true;
      readonly folderId: string;
      readonly deletedFoldersCount: number;
      readonly deletedFilesCount: number;
    }>(`${this.apiBaseUrl}/actas-y-firmas/folders/${encodeURIComponent(folderId)}`, {
      params,
      context: this.inlineContext(),
    });
  }

  uploadFiles(payload: {
    readonly files: readonly File[];
    readonly projectId?: string | null;
    readonly folderId?: string | null;
    readonly title?: string;
    readonly taskId?: string | null;
  }): Observable<readonly ActasDocumentFile[]> {
    const formData = new FormData();
    for (const file of payload.files) {
      formData.append('files', file, file.name);
    }
    if (payload.projectId) {
      formData.append('projectId', payload.projectId);
    }
    if (payload.folderId) {
      formData.append('folderId', payload.folderId);
    }
    if (payload.title?.trim()) {
      formData.append('title', payload.title.trim());
    }
    if (payload.taskId) {
      formData.append('taskId', payload.taskId);
    }

    return this.http.post<readonly ActasDocumentFile[]>(
      `${this.apiBaseUrl}/actas-y-firmas/files`,
      formData,
      { context: this.inlineContext() },
    );
  }

  renameFile(
    fileId: string,
    payload: { readonly title: string },
  ): Observable<ActasDocumentFile> {
    return this.http.patch<ActasDocumentFile>(
      `${this.apiBaseUrl}/actas-y-firmas/files/${encodeURIComponent(fileId)}`,
      payload,
      { context: this.inlineContext() },
    );
  }

  moveFile(fileId: string, folderId: string | null): Observable<ActasDocumentFile> {
    return this.http.patch<ActasDocumentFile>(
      `${this.apiBaseUrl}/actas-y-firmas/files/${encodeURIComponent(fileId)}/move`,
      { folderId },
      { context: this.inlineContext() },
    );
  }

  deleteFile(fileId: string): Observable<{ readonly deleted: true; readonly fileId: string }> {
    return this.http.delete<{ readonly deleted: true; readonly fileId: string }>(
      `${this.apiBaseUrl}/actas-y-firmas/files/${encodeURIComponent(fileId)}`,
      { context: this.inlineContext() },
    );
  }

  downloadFileBlob(fileId: string, download = true): Observable<Blob> {
    const params = download ? new HttpParams().set('download', 'true') : undefined;
    return this.http.get(
      `${this.apiBaseUrl}/actas-y-firmas/files/${encodeURIComponent(fileId)}/download`,
      {
        params,
        responseType: 'blob',
        context: this.inlineContext(),
      },
    );
  }
}
