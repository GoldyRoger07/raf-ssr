import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { errorMessage } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import { CreditsPipe, HaitiDatePipe, HtgPipe, haitiLocalToIso } from '../../core/format';
import {
  PromoCode, PromoRedemption, SOURCE_LABELS, Subscriber, SubscriberPage, SubscriptionApi, SubscriptionCommission,
  SubscriptionConfig, SubscriptionPlan, SubscriptionStats,
} from '../../core/subscription-api.service';

/** Saisie d'un plan ; {@code unlimited} : 0 partie = illimite. */
interface PlanDraft {
  name: string;
  priceHtg: number | null;
  dailyPlays: number | null;
  unlimited: boolean;
  active: boolean;
}

/**
 * Abonnements : « Mode abonnement » (solo gratuit, chasse aux cles reservee aux abonnes),
 * plans et prix, statistiques, abonnes, codes promo et commissions des leaders. Consultation
 * pour les administrateurs, modifications reservees au SUPER_ADMIN.
 */
@Component({
  selector: 'admin-subscriptions',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    SelectButtonModule,
    ToggleSwitchModule,
    CreditsPipe,
    HaitiDatePipe,
    HtgPipe,
  ],
  templateUrl: './subscriptions.html',
})
export default class Subscriptions {
  private readonly api = inject(SubscriptionApi);
  private readonly messages = inject(MessageService);
  protected readonly superAdmin = inject(AuthService).isSuperAdmin;

  protected readonly config = signal<SubscriptionConfig | null>(null);
  protected readonly plans = signal<SubscriptionPlan[]>([]);
  protected readonly stats = signal<SubscriptionStats | null>(null);
  protected readonly subscribers = signal<SubscriberPage | null>(null);
  protected readonly promos = signal<PromoCode[]>([]);
  protected readonly redemptions = signal<Record<number, PromoRedemption[]>>({});
  protected readonly commissions = signal<SubscriptionCommission[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  // Reglages
  protected enabled = false;
  protected leaderPercent: number | null = 10;
  protected reminderDays: number | null = 3;

  // Plans
  protected drafts: Record<string, PlanDraft> = {};

  // Statistiques et commissions
  protected days = 30;
  protected readonly periods = [
    { label: '7 jours', value: 7 },
    { label: '30 jours', value: 30 },
    { label: '90 jours', value: 90 },
    { label: '1 an', value: 365 },
  ];

  // Abonnes
  protected planFilter: string | null = null;
  protected query = '';
  protected expiringDays: number | null = null;
  protected autoRenewFilter: boolean | null = null;
  protected page = 0;
  protected readonly size = 50;
  protected readonly expiringOptions = [
    { label: 'Toutes les echeances', value: null },
    { label: 'Dans 3 jours', value: 3 },
    { label: 'Dans 7 jours', value: 7 },
  ];
  protected readonly renewOptions = [
    { label: 'Renouvellement : tous', value: null },
    { label: 'Renouvellement allume', value: true },
    { label: 'Renouvellement coupe', value: false },
  ];

  // Nouveau code promo
  protected promoCode = '';
  protected promoKind: 'DISCOUNT' | 'DAYS' = 'DISCOUNT';
  protected promoPlan: string | null = null;
  protected promoPercent: number | null = 20;
  protected promoDays: number | null = 7;
  protected promoMaxUses: number | null = null;
  protected promoExpires = '';
  protected promoNote = '';
  protected readonly kinds = [
    { label: 'Reduction 1er mois', value: 'DISCOUNT' },
    { label: 'Jours offerts', value: 'DAYS' },
  ];

  protected readonly sourceLabels = SOURCE_LABELS;

  constructor() {
    this.api.config().subscribe({
      next: (config) => this.showConfig(config),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.loadPlans();
    this.loadStats();
    this.loadSubscribers();
    this.loadPromos();
  }

  // --- Reglages -----------------------------------------------------------------

  protected configChanged(c: SubscriptionConfig): boolean {
    return this.enabled !== c.enabled || this.leaderPercent !== c.leaderPercent || this.reminderDays !== c.reminderDays;
  }

  protected resetConfig(c: SubscriptionConfig): void {
    this.showConfig(c);
  }

  protected saveConfig(): void {
    if (this.leaderPercent == null || !this.reminderDays) {
      return;
    }
    this.busy.set(true);
    this.api.setConfig({ enabled: this.enabled, leaderPercent: this.leaderPercent, reminderDays: this.reminderDays })
      .subscribe({
        next: (config) => {
          this.showConfig(config);
          this.done('Abonnements enregistres', config.enabled
            ? 'Mode abonnement allume : le solo est gratuit et la chasse aux cles reservee aux abonnes.'
            : 'Mode abonnement coupe : le solo fonctionne comme avant.');
        },
        error: (error) => this.fail(error),
      });
  }

  private showConfig(config: SubscriptionConfig): void {
    this.config.set(config);
    this.enabled = config.enabled;
    this.leaderPercent = config.leaderPercent;
    this.reminderDays = config.reminderDays;
  }

  // --- Plans --------------------------------------------------------------------

  /** Credits debites pour ce prix, au taux du moment (arrondi au credit superieur). */
  protected creditsFor(priceHtg: number | null): number | null {
    const rate = this.stats()?.htgRate;
    return priceHtg == null || !rate ? null : Math.ceil(priceHtg / rate);
  }

  protected planChanged(p: SubscriptionPlan): boolean {
    const d = this.drafts[p.code];
    return !!d && (d.name !== p.name || d.priceHtg !== p.priceHtg || d.active !== p.active
      || (d.unlimited ? 0 : d.dailyPlays) !== p.dailyPlays);
  }

  protected savePlan(p: SubscriptionPlan): void {
    const d = this.drafts[p.code];
    const plays = d.unlimited ? 0 : d.dailyPlays;
    if (!d.name.trim() || plays == null || d.priceHtg == null) {
      return;
    }
    this.busy.set(true);
    this.api.updatePlan(p.code, { name: d.name.trim(), priceHtg: d.priceHtg, dailyPlays: plays, active: d.active })
      .subscribe({
        next: (updated) => {
          this.plans.update((list) => list.map((x) => (x.code === updated.code ? updated : x)));
          this.drafts[updated.code] = this.draft(updated);
          this.done(updated.name, 'Plan enregistre.');
        },
        error: (error) => this.fail(error),
      });
  }

  protected planName(code: string | null): string {
    return this.plans().find((p) => p.code === code)?.name ?? code ?? '';
  }

  protected paidPlans(): { label: string; value: string | null }[] {
    return this.plans().filter((p) => p.code !== 'FREE').map((p) => ({ label: p.name, value: p.code }));
  }

  protected planFilterOptions(): { label: string; value: string | null }[] {
    return [{ label: 'Tous les plans', value: null }, ...this.paidPlans()];
  }

  private loadPlans(): void {
    this.api.plans().subscribe({
      next: (list) => {
        this.plans.set(list);
        this.drafts = Object.fromEntries(list.map((p) => [p.code, this.draft(p)]));
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  private draft(p: SubscriptionPlan): PlanDraft {
    return { name: p.name, priceHtg: p.priceHtg, dailyPlays: p.dailyPlays || 1, unlimited: p.dailyPlays === 0,
      active: p.active };
  }

  // --- Statistiques et commissions ----------------------------------------------

  protected loadStats(): void {
    this.api.stats(this.days).subscribe({
      next: (stats) => this.stats.set(stats),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.api.commissions(this.days).subscribe({
      next: (list) => this.commissions.set(list),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected dailyWidth(stats: SubscriptionStats, credits: number): number {
    const max = Math.max(1, ...stats.daily.map((d) => d.credits));
    return Math.round((credits / max) * 100);
  }

  protected commissionsTotal(): number {
    return this.commissions().reduce((sum, c) => sum + c.amountHtg, 0);
  }

  // --- Abonnes ------------------------------------------------------------------

  protected search(): void {
    this.page = 0;
    this.loadSubscribers();
  }

  protected goTo(page: number): void {
    this.page = page;
    this.loadSubscribers();
  }

  protected pages(p: SubscriberPage): number {
    return Math.max(1, Math.ceil(p.total / p.size));
  }

  protected expiresSoon(s: Subscriber): boolean {
    return new Date(s.periodEnd).getTime() - Date.now() < 3 * 86_400_000;
  }

  private loadSubscribers(): void {
    this.api.subscribers({ plan: this.planFilter, q: this.query.trim(), expiringDays: this.expiringDays,
      autoRenew: this.autoRenewFilter, page: this.page, size: this.size }).subscribe({
      next: (page) => this.subscribers.set(page),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  // --- Codes promo --------------------------------------------------------------

  protected promoValid(): boolean {
    const code = this.promoCode.trim();
    if (code.length < 3) {
      return false;
    }
    return this.promoKind === 'DISCOUNT'
      ? this.promoPercent != null && this.promoPercent >= 1 && this.promoPercent <= 100
      : !!this.promoPlan && this.promoDays != null && this.promoDays >= 1;
  }

  protected createPromo(): void {
    if (!this.promoValid()) {
      return;
    }
    this.busy.set(true);
    this.api.createPromo({
      code: this.promoCode.trim().toUpperCase(),
      kind: this.promoKind,
      plan: this.promoPlan,
      discountPercent: this.promoKind === 'DISCOUNT' ? this.promoPercent : null,
      days: this.promoKind === 'DAYS' ? this.promoDays : null,
      maxUses: this.promoMaxUses || null,
      expiresAt: this.promoExpires ? haitiLocalToIso(this.promoExpires) : null,
      note: this.promoNote.trim() || null,
    }).subscribe({
      next: (promo) => {
        this.promos.update((list) => [promo, ...list]);
        this.promoCode = '';
        this.promoNote = '';
        this.done(promo.code, 'Code promo cree.');
      },
      error: (error) => this.fail(error),
    });
  }

  protected togglePromo(promo: PromoCode): void {
    this.busy.set(true);
    this.api.setPromoActive(promo.id, !promo.active).subscribe({
      next: (updated) => {
        this.promos.update((list) => list.map((p) => (p.id === updated.id ? updated : p)));
        this.done(updated.code, updated.active ? 'Code reactive.' : 'Code desactive.');
      },
      error: (error) => this.fail(error),
    });
  }

  protected showRedemptions(promo: PromoCode): void {
    if (this.redemptions()[promo.id]) {
      this.redemptions.update((map) => {
        const copy = { ...map };
        delete copy[promo.id];
        return copy;
      });
      return;
    }
    this.api.redemptions(promo.id).subscribe({
      next: (list) => this.redemptions.update((map) => ({ ...map, [promo.id]: list })),
      error: (error) => this.fail(error),
    });
  }

  protected promoSummary(p: PromoCode): string {
    const plan = p.planCode ? this.planName(p.planCode) : 'tous les plans';
    return p.kind === 'DISCOUNT'
      ? `-${p.discountPercent} % sur le 1er mois (${plan})`
      : `${p.days} jour(s) offerts du plan ${plan}`;
  }

  protected promoExpired(p: PromoCode): boolean {
    return (!!p.expiresAt && new Date(p.expiresAt).getTime() < Date.now())
      || (p.maxUses != null && p.uses >= p.maxUses);
  }

  private loadPromos(): void {
    this.api.promos().subscribe({
      next: (list) => this.promos.set(list),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  // --- Outils -------------------------------------------------------------------

  private done(summary: string, detail: string): void {
    this.busy.set(false);
    this.messages.add({ severity: 'success', summary, detail });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.messages.add({ severity: 'error', summary: 'Echec', detail: errorMessage(error) });
  }
}
