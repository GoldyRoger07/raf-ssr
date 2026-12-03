import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL, Page } from './api';

export type CommunityType = 'NEWS' | 'QUIZ';
export type CommentStatus = 'VISIBLE' | 'PENDING' | 'HIDDEN' | 'DELETED';
export type CommentsState = 'OPEN' | 'LOCKED' | 'CLOSED';

export interface CommunitySettings {
  enabled: boolean;
  types: Record<CommunityType, { comments: boolean; likes: boolean }>;
  maxLength: number;
  minIntervalSeconds: number;
  dailyLimit: number;
  /** Signalements qui masquent un commentaire ; 0 : jamais. */
  reportThreshold: number;
}

export interface AdminComment {
  id: number;
  targetType: CommunityType;
  targetId: number;
  targetTitle: string | null;
  parentId: number | null;
  userId: number;
  authorName: string | null;
  authorEmail: string | null;
  official: boolean;
  body: string;
  status: CommentStatus;
  pinned: boolean;
  editedAt: string | null;
  createdAt: string;
  likeCount: number;
  replyCount: number;
  moderatedBy: string | null;
  moderatedAt: string | null;
  moderationNote: string | null;
  authorBanned: boolean;
  openReports: number;
}

export type ReportReason = 'INSULT' | 'SPAM' | 'SCAM' | 'SEXUAL' | 'OTHER';

export interface CommentReport {
  id: number;
  userId: number;
  reporterName: string | null;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface BannedWord {
  id: number;
  word: string;
  createdAt: string;
}

export interface TargetState {
  type: CommunityType;
  id: number;
  commentsState: CommentsState;
  likesEnabled: boolean;
  likeCount: number;
  commentCount: number;
  pendingCount: number;
}

export interface CommunityBan {
  userId: number;
  name: string | null;
  email: string | null;
  until: string | null;
  reason: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface CommentFilters {
  status?: CommentStatus | null;
  type?: CommunityType | null;
  targetId?: number | null;
  userId?: number | null;
  q?: string;
  /** Seulement ceux qui ont des signalements a traiter. */
  reported?: boolean;
}

/** Likes et commentaires des joueurs : moderation (tout le staff), reglages (administrateurs). */
@Injectable()
export class CommunityApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_BASE_URL)}/api/admin/community`;

  settings(): Observable<CommunitySettings> {
    return this.http.get<CommunitySettings>(`${this.base}/settings`);
  }

  updateSettings(settings: Partial<CommunitySettings>): Observable<CommunitySettings> {
    return this.http.put<CommunitySettings>(`${this.base}/settings`, settings);
  }

  comments(page: number, size: number, filters: CommentFilters): Observable<Page<AdminComment>> {
    let params = new HttpParams().set('page', page).set('size', size);
    for (const key of ['status', 'type', 'targetId', 'userId'] as const) {
      const value = filters[key];
      if (value !== null && value !== undefined) {
        params = params.set(key, value);
      }
    }
    if (filters.q?.trim()) {
      params = params.set('q', filters.q.trim());
    }
    if (filters.reported) {
      params = params.set('reported', true);
    }
    return this.http.get<Page<AdminComment>>(`${this.base}/comments`, { params });
  }

  reports(commentId: number): Observable<CommentReport[]> {
    return this.http.get<CommentReport[]>(`${this.base}/comments/${commentId}/reports`);
  }

  dismissReports(commentId: number): Observable<AdminComment> {
    return this.http.post<AdminComment>(`${this.base}/comments/${commentId}/reports/dismiss`, {});
  }

  bannedWords(): Observable<BannedWord[]> {
    return this.http.get<BannedWord[]>(`${this.base}/banned-words`);
  }

  addBannedWord(word: string): Observable<BannedWord[]> {
    return this.http.post<BannedWord[]>(`${this.base}/banned-words`, { word });
  }

  removeBannedWord(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/banned-words/${id}`);
  }

  hide(id: number, note: string | null): Observable<AdminComment> {
    return this.http.post<AdminComment>(`${this.base}/comments/${id}/hide`, { note });
  }

  show(id: number, note: string | null = null): Observable<AdminComment> {
    return this.http.post<AdminComment>(`${this.base}/comments/${id}/show`, { note });
  }

  pin(id: number, pinned: boolean): Observable<AdminComment> {
    const url = `${this.base}/comments/${id}/pin`;
    return pinned ? this.http.post<AdminComment>(url, {}) : this.http.delete<AdminComment>(url);
  }

  delete(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/comments/${id}`);
  }

  postOfficial(type: CommunityType, targetId: number, body: string, parentId: number | null, pinned: boolean)
    : Observable<AdminComment> {
    return this.http.post<AdminComment>(`${this.base}/${type}/${targetId}/comments`, { body, parentId, pinned });
  }

  target(type: CommunityType, id: number): Observable<TargetState> {
    return this.http.get<TargetState>(`${this.base}/${type}/${id}`);
  }

  updateTarget(type: CommunityType, id: number, commentsState: CommentsState, likesEnabled: boolean)
    : Observable<TargetState> {
    return this.http.put<TargetState>(`${this.base}/${type}/${id}`, { commentsState, likesEnabled });
  }

  bans(): Observable<CommunityBan[]> {
    return this.http.get<CommunityBan[]>(`${this.base}/bans`);
  }

  /** days null : interdiction definitive. */
  ban(userId: number, days: number | null, reason: string | null): Observable<unknown> {
    return this.http.put(`${this.base}/bans/${userId}`, { days, reason });
  }

  unban(userId: number): Observable<unknown> {
    return this.http.delete(`${this.base}/bans/${userId}`);
  }
}

export const COMMENTS_STATE_OPTIONS: { label: string; value: CommentsState }[] = [
  { label: 'Ouverts', value: 'OPEN' },
  { label: 'Verrouilles (lecture seule)', value: 'LOCKED' },
  { label: 'Fermes (masques)', value: 'CLOSED' },
];

export const COMMENT_STATUS_LABELS: Record<CommentStatus, { label: string; severity: 'success' | 'warn' | 'danger' | 'secondary' }> = {
  VISIBLE: { label: 'Visible', severity: 'success' },
  PENDING: { label: 'En attente', severity: 'warn' },
  HIDDEN: { label: 'Masque', severity: 'danger' },
  DELETED: { label: 'Supprime', severity: 'secondary' },
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  INSULT: 'Insulte ou harcelement',
  SPAM: 'Spam ou publicite',
  SCAM: 'Arnaque',
  SEXUAL: 'Contenu sexuel',
  OTHER: 'Autre',
};

export const COMMUNITY_TYPE_LABELS: Record<CommunityType, string> = {
  NEWS: 'Actualite',
  QUIZ: 'Quiz',
};
