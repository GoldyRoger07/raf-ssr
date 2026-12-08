import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from './api';

export type BountyStatus = 'DRAFT' | 'RUNNING' | 'WON' | 'CANCELLED';

export interface BountyConfig {
  name: string;
  subtitle: string;
  autoPayout: boolean;
}

export interface BountySummary {
  id: number;
  title: string;
  amountHtg: number;
  status: BountyStatus;
  keys: number;
  players: number;
  winnerName: string | null;
  payoutStatus: 'PENDING' | 'PAID' | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface BountyKey {
  id: number;
  position: number;
  name: string;
  color: string;
  hint: string | null;
  /** Mode abonnement : 2e indice (abonnes) et 3e indice (plan le plus haut). */
  hint2: string | null;
  hint3: string | null;
  quizId: number | null;
  quizTitle: string | null;
  placedAt: string | null;
  foundCount: number;
  firstFinderName: string | null;
  firstFoundAt: string | null;
  warnings: string[];
}

export interface BountyRank {
  rank: number;
  userId: number;
  name: string;
  keys: number;
  positions: number[];
  lastFoundAt: string;
}

export interface BountyDetail {
  id: number;
  title: string;
  amountHtg: number;
  inOrder: boolean;
  status: BountyStatus;
  startedAt: string | null;
  finishedAt: string | null;
  winnerUserId: number | null;
  winnerName: string | null;
  payoutStatus: 'PENDING' | 'PAID' | null;
  paidAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  keys: BountyKey[];
  leaderboard: BountyRank[];
  refusals: BountyRefusal[];
}

/** Gagnant refuse : ses cles retirees, plus de collecte dans cette prime. */
export interface BountyRefusal {
  userId: number;
  name: string;
  reason: string;
  keysRemoved: number;
  byName: string | null;
  at: string;
}

export interface BountyQuizOption {
  id: number;
  title: string;
  status: string;
  hidden: boolean;
  eligible: boolean;
  reason: string | null;
}

/** Chasse aux cles : lecture pour les administrateurs, modifications pour le SUPER_ADMIN. */
@Injectable()
export class BountyApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_BASE_URL)}/api/admin/bounties`;

  list(): Observable<BountySummary[]> {
    return this.http.get<BountySummary[]>(this.base);
  }

  config(): Observable<BountyConfig> {
    return this.http.get<BountyConfig>(`${this.base}/config`);
  }

  setConfig(config: BountyConfig): Observable<BountyConfig> {
    return this.http.put<BountyConfig>(`${this.base}/config`, config);
  }

  quizOptions(): Observable<BountyQuizOption[]> {
    return this.http.get<BountyQuizOption[]>(`${this.base}/quiz-options`);
  }

  get(id: number): Observable<BountyDetail> {
    return this.http.get<BountyDetail>(`${this.base}/${id}`);
  }

  create(body: { title: string; amountHtg: number; inOrder: boolean; keyCount: number }): Observable<BountyDetail> {
    return this.http.post<BountyDetail>(this.base, body);
  }

  update(id: number, body: { title: string; amountHtg: number; inOrder: boolean }): Observable<BountyDetail> {
    return this.http.put<BountyDetail>(`${this.base}/${id}`, body);
  }

  setKeyCount(id: number, keyCount: number): Observable<BountyDetail> {
    return this.http.put<BountyDetail>(`${this.base}/${id}/key-count`, { keyCount });
  }

  updateKey(id: number, keyId: number,
            body: { name: string; color: string; hint: string | null; hint2: string | null; hint3: string | null;
              quizId: number | null }): Observable<BountyDetail> {
    return this.http.put<BountyDetail>(`${this.base}/${id}/keys/${keyId}`, body);
  }

  start(id: number): Observable<BountyDetail> {
    return this.http.post<BountyDetail>(`${this.base}/${id}/start`, {});
  }

  cancel(id: number, reason: string | null): Observable<unknown> {
    return this.http.post(`${this.base}/${id}/cancel`, { reason });
  }

  refuseWinner(id: number, reason: string): Observable<BountyDetail> {
    return this.http.post<BountyDetail>(`${this.base}/${id}/refuse`, { reason });
  }

  pay(id: number): Observable<BountyDetail> {
    return this.http.post<BountyDetail>(`${this.base}/${id}/pay`, {});
  }
}
