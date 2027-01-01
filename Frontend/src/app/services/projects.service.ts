import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { HANDLE_FORBIDDEN_INLINE } from '../core/interceptors/http-context.tokens';
import { AuthProfileResponse } from '../core/models/auth.model';
import {
  CreateProjectPayload,
  CreateProjectTaskPayload,
  InvitePreviewResponse,
  InviteStatusResponse,
  JoinProjectByInvitePayload,
  JoinProjectByInviteResponse,
  ListProjectsQuery,
  ListProjectTasksQuery,
  ProjectDetail,
  ProjectEvidenceItem,
  ProjectInvitePreview,
  ProjectInviteQrJsonResponse,
  ProjectMemberLocation,
  ProjectSettingsResponse,
  ProjectSummary,
  ProjectTaskFormResponse,
  ProjectTaskItem,
  ProjectTaskStatus,
  RedeemInviteResponse,
  ReportMemberLocationPayload,
  RotateQrInviteResponse,
  SubmitTaskFormResponsePayload,
  TaskDetail,
  TaskSubmission,
  UpdateProjectSettingsPayload,
  UpdateProjectTaskPayload,
  UploadEvidencePayload,
} from '../models/project-detail.model';

@Injectable({ providedIn: 'root' })
export class ProjectsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  getAuthProfile(): Observable<AuthProfileResponse> {
    return this.http.get<AuthProfileResponse>(`${this.apiBaseUrl}/auth/me`);
  }

  listProjects(query?: ListProjectsQuery): Observable<readonly ProjectSummary[]> {
    let params = new HttpParams();
    if (query?.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    if (query?.status) {
      params = params.set('status', query.status);
    }
    return this.http.get<readonly ProjectSummary[]>(`${this.apiBaseUrl}/projects`, { params });
  }

  getProjectDetail(projectId: string): Observable<ProjectDetail> {
    return this.http.get<ProjectDetail>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}`,
    );
  }

  getProjectSettings(projectId: string): Observable<ProjectSettingsResponse> {
    return this.http.get<ProjectSettingsResponse>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/settings`,
      { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) },
    );
  }

  reportMyLocation(
    projectId: string,
    payload: ReportMemberLocationPayload,
  ): Observable<ProjectMemberLocation> {
    return this.http.post<ProjectMemberLocation>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/locations/me`,
      payload,
      { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) },
    );
  }

  listTeamLocations(projectId: string): Observable<readonly ProjectMemberLocation[]> {
    return this.http.get<readonly ProjectMemberLocation[]>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/locations`,
      { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) },
    );
  }

  approveProjectMember(
    projectId: string,
    userId: string,
  ): Observable<{
    readonly projectId: string;
    readonly userId: string;
    readonly status: 'APPROVED' | 'REJECTED';
    readonly role: string;
  }> {
    return this.http.patch<{
      readonly projectId: string;
      readonly userId: string;
      readonly status: 'APPROVED' | 'REJECTED';
      readonly role: string;
    }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/approve`,
      {},
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  rejectProjectMember(
    projectId: string,
    userId: string,
  ): Observable<{
    readonly projectId: string;
    readonly userId: string;
    readonly status: 'APPROVED' | 'REJECTED';
    readonly role: string;
  }> {
    return this.http.patch<{
      readonly projectId: string;
      readonly userId: string;
      readonly status: 'APPROVED' | 'REJECTED';
      readonly role: string;
    }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/reject`,
      {},
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  removeProjectMember(
    projectId: string,
    userId: string,
  ): Observable<{
    readonly removed: true;
    readonly projectId: string;
    readonly userId: string;
  }> {
    return this.http.delete<{
      readonly removed: true;
      readonly projectId: string;
      readonly userId: string;
    }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  updateProjectMemberRole(
    projectId: string,
    userId: string,
    role: 'TECH' | 'SUPERVISOR',
  ): Observable<{
    readonly projectId: string;
    readonly userId: string;
    readonly previousRole: string;
    readonly role: 'TECH' | 'SUPERVISOR';
    readonly changed: boolean;
  }> {
    return this.http.patch<{
      readonly projectId: string;
      readonly userId: string;
      readonly previousRole: string;
      readonly role: 'TECH' | 'SUPERVISOR';
      readonly changed: boolean;
    }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/role`,
      { role },
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  updateProjectMemberActive(
    projectId: string,
    userId: string,
    isActive: boolean,
  ): Observable<{
    readonly projectId: string;
    readonly userId: string;
    readonly role: string;
    readonly isActive: boolean;
    readonly changed: boolean;
  }> {
    return this.http.patch<{
      readonly projectId: string;
      readonly userId: string;
      readonly role: string;
      readonly isActive: boolean;
      readonly changed: boolean;
    }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/status`,
      { isActive },
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  createProject(payload: CreateProjectPayload): Observable<ProjectDetail> {
    return this.http.post<ProjectDetail>(`${this.apiBaseUrl}/projects`, payload, {
      context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
    });
  }

  updateProject(
    projectId: string,
    payload: UpdateProjectSettingsPayload,
  ): Observable<ProjectDetail> {
    return this.http.patch<ProjectDetail>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}`,
      payload,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  updateProjectSettings(
    projectId: string,
    payload: UpdateProjectSettingsPayload,
  ): Observable<ProjectDetail> {
    return this.http.patch<ProjectDetail>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/settings`,
      payload,
    );
  }

  deleteProject(projectId: string): Observable<{ readonly deleted: true; readonly projectId: string }> {
    return this.http.delete<{ readonly deleted: true; readonly projectId: string }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}`,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  rotateQrInvite(projectId: string): Observable<RotateQrInviteResponse> {
    return this.http.post<RotateQrInviteResponse>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/qr-invite`,
      {},
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  getProjectInviteQrBlob(projectId: string, inviteId: string): Observable<Blob> {
    return this.http.get(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/invites/${encodeURIComponent(inviteId)}/qr`,
      {
        responseType: 'blob',
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  getProjectInviteQrJson(
    projectId: string,
    inviteId: string,
  ): Observable<ProjectInviteQrJsonResponse> {
    return this.http.get<ProjectInviteQrJsonResponse>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/invites/${encodeURIComponent(inviteId)}/qr`,
      {
        params: new HttpParams().set('format', 'json'),
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  previewInvite(code: string): Observable<InvitePreviewResponse> {
    return this.http.get<InvitePreviewResponse>(`${this.apiBaseUrl}/projects/invites/preview`, {
      params: new HttpParams().set('code', code.trim()),
    });
  }

  redeemInvite(code: string): Observable<RedeemInviteResponse> {
    return this.http.post<RedeemInviteResponse>(
      `${this.apiBaseUrl}/projects/invites/redeem`,
      { code: code.trim() },
      {
        withCredentials: true,
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  getInviteStatus(code?: string): Observable<InviteStatusResponse> {
    let params = new HttpParams();
    if (code?.trim()) {
      params = params.set('code', code.trim());
    }
    return this.http.get<InviteStatusResponse>(`${this.apiBaseUrl}/projects/invites/status`, {
      params,
      withCredentials: true,
    });
  }

  resolveInvite(code: string): Observable<ProjectInvitePreview> {
    return this.http.get<ProjectInvitePreview>(
      `${this.apiBaseUrl}/projects/invites/${encodeURIComponent(code.trim())}`,
    );
  }

  joinByInvite(payload: JoinProjectByInvitePayload): Observable<JoinProjectByInviteResponse> {
    return this.http.post<JoinProjectByInviteResponse>(
      `${this.apiBaseUrl}/projects/invites/join`,
      payload,
      { withCredentials: true },
    );
  }

  listProjectTasks(
    projectId: string,
    query?: ListProjectTasksQuery,
  ): Observable<readonly TaskDetail[]> {
    let params = new HttpParams();
    if (query?.status) {
      params = params.set('status', query.status);
    }
    if (query?.assignedToUserId?.trim()) {
      params = params.set('assignedToUserId', query.assignedToUserId.trim());
    }
    if (query?.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    return this.http.get<readonly TaskDetail[]>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/tasks`,
      {
        params,
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  getTaskDetail(taskId: string): Observable<TaskDetail> {
    return this.http.get<TaskDetail>(
      `${this.apiBaseUrl}/tasks/${encodeURIComponent(taskId)}`,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  createTask(projectId: string, payload: CreateProjectTaskPayload): Observable<ProjectTaskItem> {
    return this.http.post<ProjectTaskItem>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/tasks`,
      payload,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  updateTask(taskId: string, payload: UpdateProjectTaskPayload): Observable<ProjectTaskItem> {
    return this.http.patch<ProjectTaskItem>(
      `${this.apiBaseUrl}/tasks/${encodeURIComponent(taskId)}`,
      payload,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  deleteTaskById(taskId: string): Observable<{ readonly deleted: true; readonly taskId: string }> {
    return this.http.delete<{ readonly deleted: true; readonly taskId: string }>(
      `${this.apiBaseUrl}/tasks/${encodeURIComponent(taskId)}`,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  submitTaskEvidence(taskId: string, formData: FormData): Observable<TaskSubmission> {
    return this.http.post<TaskSubmission>(
      `${this.apiBaseUrl}/tasks/${encodeURIComponent(taskId)}/submissions`,
      formData,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  listTaskSubmissions(taskId: string): Observable<readonly TaskSubmission[]> {
    return this.http.get<readonly TaskSubmission[]>(
      `${this.apiBaseUrl}/tasks/${encodeURIComponent(taskId)}/submissions`,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  downloadSubmissionFileBlob(
    taskId: string,
    submissionId: string,
    fileId: string,
    asAttachment = false,
  ): Observable<Blob> {
    const params = asAttachment ? new HttpParams().set('download', '1') : new HttpParams();
    return this.http.get(
      `${this.apiBaseUrl}/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(submissionId)}/files/${encodeURIComponent(fileId)}`,
      {
        params,
        responseType: 'blob',
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  updateTaskStatus(
    projectId: string,
    taskId: string,
    status: ProjectTaskStatus,
  ): Observable<ProjectTaskItem> {
    return this.http.patch<ProjectTaskItem>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/status`,
      { status },
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  submitTaskFormResponse(
    projectId: string,
    taskId: string,
    payload: SubmitTaskFormResponsePayload,
  ): Observable<ProjectTaskFormResponse> {
    return this.http.post<ProjectTaskFormResponse>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/form-responses`,
      payload,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  deleteTask(
    projectId: string,
    taskId: string,
  ): Observable<{ readonly deleted: true; readonly taskId: string }> {
    return this.http.delete<{ readonly deleted: true; readonly taskId: string }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  uploadEvidence(
    projectId: string,
    payload: UploadEvidencePayload,
  ): Observable<ProjectEvidenceItem> {
    return this.http.post<ProjectEvidenceItem>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/evidences`,
      payload,
      {
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  getActaPdfMeta(
    projectId: string,
    actaId: string,
  ): Observable<{
    readonly projectId: string;
    readonly actaId: string;
    readonly code: string;
    readonly title: string;
    readonly clientSignerName: string;
    readonly signedAt: string;
  }> {
    return this.http.get<{
      readonly projectId: string;
      readonly actaId: string;
      readonly code: string;
      readonly title: string;
      readonly clientSignerName: string;
      readonly signedAt: string;
    }>(
      `${this.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/actas/${encodeURIComponent(actaId)}/pdf`,
    );
  }
}
