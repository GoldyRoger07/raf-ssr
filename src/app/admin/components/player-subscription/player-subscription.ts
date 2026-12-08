import { Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';

import { errorMessage } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import { CreditsPipe, HaitiDatePipe } from '../../core/format';
import {
  EVENT_LABELS, SOURCE_LABELS, SubscriptionApi, SubscriptionPlan, UserSubscription,
} from '../../core/subscription-api.service';

/**
 * Fiche joueur : son abonnement en cours, l'historique (paiements, renouvellements, offres)
 * et, pour le SUPER_ADMIN, « Offrir un abonnement » (plan, jours, motif).
 */
@Component({
  selector: 'admin-player-subscription',
  imports: [FormsModule, ButtonModule, DialogModule, InputNumberModule, InputTextModule, SelectModule, CreditsPipe,
    HaitiDatePipe],
  templateUrl: './player-subscription.html',
})
export class PlayerSubscription {
  readonly userId = input.required<number>();

  private readonly api = inject(SubscriptionApi);
  private readonly messages = inject(MessageService);
  protected readonly superAdmin = inject(AuthService).isSuperAdmin;

  protected readonly data = signal<UserSubscription | null>(null);
  protected readonly plans = signal<SubscriptionPlan[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly giftOpen = signal(false);
  protected giftPlan: string | null = null;
  protected giftDays: number | null = 30;
  protected giftReason = '';

  protected readonly eventLabels = EVENT_LABELS;
  protected readonly sourceLabels = SOURCE_LABELS;

  constructor() {
    this.api.plans().subscribe({ next: (list) => this.plans.set(list) });
    effect(() => {
      const id = this.userId();
      if (id) {
        this.load(id);
      }
    });
  }

  protected paidPlans(): { label: string; value: string }[] {
    return this.plans().filter((p) => p.code !== 'FREE').map((p) => ({ label: p.name, value: p.code }));
  }

  protected planName(code: string | null): string {
    return this.plans().find((p) => p.code === code)?.name ?? code ?? '';
  }

  protected openGift(): void {
    this.giftPlan = this.data()?.current.plan.code !== 'FREE' ? this.data()!.current.plan.code : 'CHASSEUR';
    this.giftDays = 30;
    this.giftReason = '';
    this.giftOpen.set(true);
  }

  protected gift(): void {
    if (!this.giftPlan || !this.giftDays || !this.giftReason.trim()) {
      return;
    }
    this.busy.set(true);
    this.api.gift(this.userId(), { plan: this.giftPlan, days: this.giftDays, reason: this.giftReason.trim() })
      .subscribe({
        next: (current) => {
          this.busy.set(false);
          this.giftOpen.set(false);
          this.messages.add({ severity: 'success', summary: 'Abonnement offert',
            detail: `${current.plan.name} jusqu'au ${new Date(current.periodEnd!).toLocaleDateString('fr-FR')}.` });
          this.load(this.userId());
        },
        error: (error) => {
          this.busy.set(false);
          this.messages.add({ severity: 'error', summary: 'Echec', detail: errorMessage(error) });
        },
      });
  }

  private load(id: number): void {
    this.api.forUser(id).subscribe({
      next: (data) => this.data.set(data),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }
}
