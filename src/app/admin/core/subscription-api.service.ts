import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from './api';

/** Codes des plans : FREE, CHASSEUR, LEGENDE (les noms affiches sont modifiables). */
export type PlanCode = 'FREE' | 'CHASSEUR' | 'LEGENDE' | string;

export interface SubscriptionConfig {
  enabled: boolean;
  leaderPercent: number;
  reminderDays: number;
}

export interface SubscriptionPlan {
  code: PlanCode;
  name: string;
  priceHtg: number;
  /** Parties solo par sujet et par jour ; 0 = illimite. */
  dailyPlays: number;
  rank: number;
  bounty: boolean;
  hintLevel: number;
  active: boolean;
}

export interface CurrentSubscription {
  plan: SubscriptionPlan;
  periodStart: string | null;
  periodEnd: string | null;
  autoRenew: boolean;
  nextPlan: SubscriptionPlan | null;
  /** PAID, GIFT, PROMO ; null au plan Gratuit. */
  source: string | null;
}

export interface Subscriber {
  userId: number;
  name: string;
  email: string;
  planCode: PlanCode;
  planName: string;
  periodStart: string;
  periodEnd: string;
  autoRenew: boolean;
  nextPlanCode: string | null;
  source: string;
}

export interface SubscriberPage {
  items: Subscriber[];
  total: number;
  page: number;
  size: number;
}

export interface SubscriptionEvent {
  id: number;
  kind: string;
  planCode: string;
  previousPlan: string | null;
  priceHtg: number;
  creditsPaid: number;
  discountPercent: number | null;
  promoCode: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  actorName: string | null;
  reason: string | null;
  createdAt: string;
}

export interface UserSubscription {
  current: CurrentSubscription;
  events: SubscriptionEvent[];
}

export interface SubscriptionStats {
  days: number;
  htgRate: number;
  active: { code: string; name: string; active: number; autoRenew: number }[];
  activeTotal: number;
  revenueCredits: number;
  revenueHtg: number;
  payments: number;
  newSubscriptions: number;
  upgrades: number;
  renewals: number;
  ended: number;
  renewFailed: number;
  renewalPercent: number;
  gifts: number;
  promoDays: number;
  monthlyRecurringCredits: number;
  commissionsHtg: number;
  daily: { day: string; credits: number; payments: number }[];
}

export interface PromoCode {
  id: number;
  code: string;
  kind: 'DISCOUNT' | 'DAYS';
  planCode: string | null;
  discountPercent: number | null;
  days: number | null;
  maxUses: number | null;
  uses: number;
  expiresAt: string | null;
  active: boolean;
  note: string | null;
  createdAt: string;
}

export interface PromoRedemption {
  userId: number;
  name: string;
  email: string;
  at: string;
}

export interface SubscriptionCommission {
  id: number;
  leaderId: number;
  leaderName: string;
  playerId: number;
  playerName: string;
  baseCredits: number;
  percent: number;
  amountHtg: number;
  createdAt: string;
}

/** Libelles des evenements d'abonnement. */
export const EVENT_LABELS: Record<string, string> = {
  SUBSCRIBE: 'Souscription',
  RENEW: 'Renouvellement',
  UPGRADE: 'Montee de plan',
  DOWNGRADE_SCHEDULED: 'Descente programmee',
  DOWNGRADE_CANCELLED: 'Descente annulee',
  DOWNGRADED: 'Nouveau plan (descente)',
  GIFT: 'Offert par le staff',
  PROMO_DAYS: 'Jours offerts (code)',
  EXPIRED: 'Termine',
  RENEW_FAILED: 'Credits insuffisants',
  AUTO_RENEW_ON: 'Renouvellement active',
  AUTO_RENEW_OFF: 'Renouvellement coupe',
};

export const SOURCE_LABELS: Record<string, string> = {
  PAID: 'Paye',
  GIFT: 'Offert',
  PROMO: 'Code promo',
};

/**
 * Abonnements : consultation ADMIN, modifications SUPER_ADMIN (controle cote serveur).
 * Fourni par les routes du back-office (admin.routes.ts), avec le HttpClient qui ajoute le jeton.
 */
@Injectable()
export class SubscriptionApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_BASE_URL)}/api/admin/subscriptions`;

  config(): Observable<SubscriptionConfig> {
    return this.http.get<SubscriptionConfig>(`${this.base}/config`);
  }

  setConfig(config: SubscriptionConfig): Observable<SubscriptionConfig> {
    return this.http.put<SubscriptionConfig>(`${this.base}/config`, config);
  }

  plans(): Observable<SubscriptionPlan[]> {
    return this.http.get<SubscriptionPlan[]>(`${this.base}/plans`);
  }

  updatePlan(code: string, body: { name: string; priceHtg: number; dailyPlays: number; active: boolean }):
      Observable<SubscriptionPlan> {
    return this.http.put<SubscriptionPlan>(`${this.base}/plans/${code}`, body);
  }

  subscribers(filters: { plan?: string | null; q?: string; expiringDays?: number | null; autoRenew?: boolean | null;
      page: number; size: number }): Observable<SubscriberPage> {
    let params = new HttpParams().set('page', filters.page).set('size', filters.size);
    if (filters.plan) {
      params = params.set('plan', filters.plan);
    }
    if (filters.q) {
      params = params.set('q', filters.q);
    }
    if (filters.expiringDays) {
      params = params.set('expiringDays', filters.expiringDays);
    }
    if (filters.autoRenew != null) {
      params = params.set('autoRenew', filters.autoRenew);
    }
    return this.http.get<SubscriberPage>(`${this.base}/subscribers`, { params });
  }

  forUser(userId: number): Observable<UserSubscription> {
    return this.http.get<UserSubscription>(`${this.base}/users/${userId}`);
  }

  gift(userId: number, body: { plan: string; days: number; reason: string }): Observable<CurrentSubscription> {
    return this.http.post<CurrentSubscription>(`${this.base}/users/${userId}/gift`, body);
  }

  stats(days: number): Observable<SubscriptionStats> {
    return this.http.get<SubscriptionStats>(`${this.base}/stats`, { params: { days } });
  }

  commissions(days: number): Observable<SubscriptionCommission[]> {
    return this.http.get<SubscriptionCommission[]>(`${this.base}/commissions`, { params: { days } });
  }

  promos(): Observable<PromoCode[]> {
    return this.http.get<PromoCode[]>(`${this.base}/promo-codes`);
  }

  createPromo(body: { code: string; kind: string; plan: string | null; discountPercent: number | null;
      days: number | null; maxUses: number | null; expiresAt: string | null; note: string | null }):
      Observable<PromoCode> {
    return this.http.post<PromoCode>(`${this.base}/promo-codes`, body);
  }

  setPromoActive(id: number, active: boolean): Observable<PromoCode> {
    return this.http.put<PromoCode>(`${this.base}/promo-codes/${id}/active`, { active });
  }

  redemptions(id: number): Observable<PromoRedemption[]> {
    return this.http.get<PromoRedemption[]>(`${this.base}/promo-codes/${id}/redemptions`);
  }
}
