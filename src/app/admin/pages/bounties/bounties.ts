import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { Observable } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import { BountyApi, BountyConfig, BountyDetail, BountyKey, BountyStatus, BountySummary } from '../../core/bounty-api.service';
import { HaitiDatePipe, HtgPipe } from '../../core/format';

/**
 * Chasse aux cles : la prime, ses cles cachees dans des quiz solo, son classement et son
 * versement. Les administrateurs consultent ; seul le SUPER_ADMIN modifie et verse.
 */
@Component({
  selector: 'admin-bounties',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    ConfirmDialogModule,
    DialogModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TableModule,
    TagModule,
    TextareaModule,
    ToggleSwitchModule,
    HaitiDatePipe,
    HtgPipe,
  ],
  templateUrl: './bounties.html',
})
export default class Bounties {
  private readonly api = inject(BountyApi);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);
  protected readonly superAdmin = inject(AuthService).isSuperAdmin;

  protected readonly list = signal<BountySummary[]>([]);
  protected readonly detail = signal<BountyDetail | null>(null);
  protected readonly config = signal<BountyConfig | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly formOpen = signal(false);
  protected editingId: number | null = null;
  protected form: { title: string; amountHtg: number | null; inOrder: boolean; keyCount: number | null } = this.emptyForm();

  protected readonly keyOpen = signal(false);
  protected keyForm: { id: number; name: string; color: string; hint: string; hint2: string; hint3: string;
    quizId: number | null; found: boolean } = {
    id: 0, name: '', color: '#D4AF37', hint: '', hint2: '', hint3: '', quizId: null, found: false,
  };
  protected readonly quizOptions = signal<{ label: string; value: number; disabled: boolean }[]>([]);

  protected readonly refuseOpen = signal(false);
  protected refuseReason = '';

  protected configForm: BountyConfig = { name: '', subtitle: '', autoPayout: false };

  protected readonly statuses: Record<BountyStatus, { label: string; severity: 'secondary' | 'success' | 'info' | 'danger' }> = {
    DRAFT: { label: 'Brouillon', severity: 'secondary' },
    RUNNING: { label: 'En cours', severity: 'success' },
    WON: { label: 'Terminee', severity: 'info' },
    CANCELLED: { label: 'Annulee', severity: 'danger' },
  };

  constructor() {
    this.api.config().subscribe({
      next: (config) => this.showConfig(config),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.api.list().subscribe({
      next: (list) => {
        this.list.set(list);
        if (list.length) {
          this.open(list[0].id);
        }
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected open(id: number): void {
    this.api.get(id).subscribe({
      next: (detail) => this.detail.set(detail),
      error: (error) => this.fail(error),
    });
  }

  protected state(status: BountyStatus) {
    return this.statuses[status];
  }

  protected editable(b: BountyDetail): boolean {
    return this.superAdmin() && (b.status === 'DRAFT' || b.status === 'RUNNING');
  }

  protected configChanged(saved: BountyConfig): boolean {
    const f = this.configForm;
    return f.name.trim() !== saved.name || f.subtitle.trim() !== saved.subtitle || f.autoPayout !== saved.autoPayout;
  }

  protected saveConfig(): void {
    this.busy.set(true);
    this.api.setConfig(this.configForm).subscribe({
      next: (config) => {
        this.showConfig(config);
        this.done('Reglages enregistres');
      },
      error: (error) => this.fail(error),
    });
  }

  protected newBounty(): void {
    this.editingId = null;
    this.form = this.emptyForm();
    this.formOpen.set(true);
  }

  protected editBounty(b: BountyDetail): void {
    this.editingId = b.id;
    this.form = { title: b.title, amountHtg: b.amountHtg, inOrder: b.inOrder, keyCount: b.keys.length };
    this.formOpen.set(true);
  }

  protected saveBounty(): void {
    const { title, amountHtg, inOrder, keyCount } = this.form;
    if (!title.trim() || !amountHtg || !keyCount) {
      return;
    }
    const body = { title: title.trim(), amountHtg, inOrder };
    this.run(this.editingId === null ? this.api.create({ ...body, keyCount }) : this.api.update(this.editingId, body),
      'Prime enregistree', () => this.formOpen.set(false));
  }

  protected changeKeyCount(b: BountyDetail, delta: 1 | -1): void {
    const last = b.keys[b.keys.length - 1];
    const apply = () => this.run(this.api.setKeyCount(b.id, b.keys.length + delta), delta > 0 ? 'Cle ajoutee' : 'Cle retiree');
    if (delta > 0 && b.status === 'DRAFT') {
      apply();
      return;
    }
    this.confirmation.confirm({
      header: delta > 0 ? 'Ajouter une cle' : 'Retirer une cle',
      message: delta > 0
        ? 'La prime est en cours : les joueurs devront trouver une cle de plus. Elle reste introuvable tant que vous ne '
          + 'l\'avez pas cachee dans un quiz. Continuer ?'
        : `La cle ${last.position} (${last.name}) sera retiree.` + this.wouldWin(b) + ' Continuer ?',
      acceptLabel: delta > 0 ? 'Ajouter' : 'Retirer',
      rejectLabel: 'Annuler',
      accept: apply,
    });
  }

  protected editKey(b: BountyDetail, key: BountyKey): void {
    this.keyForm = {
      id: key.id, name: key.name, color: key.color, hint: key.hint ?? '', hint2: key.hint2 ?? '', hint3: key.hint3 ?? '',
      quizId: key.quizId, found: key.foundCount > 0,
    };
    const taken = new Set(b.keys.filter((k) => k.id !== key.id).map((k) => k.quizId));
    this.api.quizOptions().subscribe({
      next: (options) => {
        const items = options.map((q) => ({
          value: q.id,
          disabled: !q.eligible || taken.has(q.id),
          label: q.title + (taken.has(q.id) ? ' - contient deja une cle' : q.reason ? ` - ${q.reason}` : '')
            + (q.hidden ? ' (masque)' : q.status !== 'RUNNING' ? ' (pas ouvert)' : ''),
        }));
        // Quiz termine depuis : il n'est plus propose, mais reste celui de la cle.
        if (key.quizId && !items.some((i) => i.value === key.quizId)) {
          items.unshift({ value: key.quizId, disabled: false, label: key.quizTitle ?? `Quiz ${key.quizId}` });
        }
        this.quizOptions.set(items);
        this.keyOpen.set(true);
      },
      error: (error) => this.fail(error),
    });
  }

  protected saveKey(b: BountyDetail): void {
    const k = this.keyForm;
    this.run(this.api.updateKey(b.id, k.id, {
      name: k.name.trim(), color: k.color, hint: k.hint.trim() || null, hint2: k.hint2.trim() || null,
      hint3: k.hint3.trim() || null, quizId: k.quizId,
    }), 'Cle enregistree', () => this.keyOpen.set(false));
  }

  /** Retrait de la derniere cle, prime en cours : ceux qui ont deja toutes les autres gagnent aussitot. */
  private wouldWin(b: BountyDetail): string {
    if (b.status !== 'RUNNING') {
      return '';
    }
    const last = b.keys[b.keys.length - 1].position;
    const winners = b.leaderboard.filter((r) => r.keys === b.keys.length - 1 && !r.positions.includes(last));
    if (!winners.length) {
      return " Aucun joueur n'a toutes les autres cles : personne ne gagne aussitot.";
    }
    return ` ${winners[0].name} a deja toutes les autres cles et gagnera aussitot la prime`
      + (winners.length > 1 ? ` (devant ${winners.slice(1).map((w) => w.name).join(', ')}, a egalite de cles).` : '.');
  }

  protected start(b: BountyDetail): void {
    const hidden = b.keys.filter((k) => k.quizId).length;
    const later = b.keys.length - hidden;
    this.confirmation.confirm({
      header: 'Lancer la prime',
      message: `La prime de ${b.amountHtg} HTG et ses ${b.keys.length} cle(s) seront annoncees dans l'Actualite. `
        + (later > 0
          ? `${later} cle(s) ne sont pas encore cachees : personne ne pourra gagner avant que vous les cachiez, `
            + 'et les joueurs ne le savent pas. '
          : '')
        + 'Seules les parties lancees ensuite comptent. Lancer ?',
      acceptLabel: 'Lancer',
      rejectLabel: 'Annuler',
      accept: () => this.run(this.api.start(b.id), 'Prime lancee'),
    });
  }

  protected cancel(b: BountyDetail): void {
    const draft = b.status === 'DRAFT';
    this.confirmation.confirm({
      header: draft ? 'Supprimer le brouillon' : 'Annuler la prime',
      message: draft ? 'Ce brouillon sera supprime. Continuer ?'
        : 'La prime s\'arrete sans gagnant et les cles trouvees sont perdues. C\'est definitif. Continuer ?',
      acceptLabel: draft ? 'Supprimer' : 'Annuler la prime',
      rejectLabel: 'Retour',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.busy.set(true);
        this.api.cancel(b.id, null).subscribe({
          next: () => {
            this.detail.set(null);
            this.done(draft ? 'Brouillon supprime' : 'Prime annulee');
            this.reload();
            if (!draft) {
              this.open(b.id);
            }
          },
          error: (error) => this.fail(error),
        });
      },
    });
  }

  protected pay(b: BountyDetail): void {
    this.confirmation.confirm({
      header: 'Verser la prime',
      message: `${b.amountHtg} HTG seront credites sur le solde de gains (retirable) de ${b.winnerName}. `
        + 'Verifiez d\'abord sa fiche et ses comptes lies. Verser ?',
      acceptLabel: 'Verser',
      rejectLabel: 'Annuler',
      accept: () => this.run(this.api.pay(b.id), 'Prime versee'),
    });
  }

  protected askRefuse(): void {
    this.refuseReason = '';
    this.refuseOpen.set(true);
  }

  protected refuse(b: BountyDetail): void {
    if (!this.refuseReason.trim()) {
      return;
    }
    this.run(this.api.refuseWinner(b.id, this.refuseReason.trim()), 'Gagnant refuse, la chasse reprend',
      () => this.refuseOpen.set(false));
  }

  private run(call: Observable<BountyDetail>, summary: string, after?: () => void): void {
    this.busy.set(true);
    call.subscribe({
      next: (detail) => {
        this.detail.set(detail);
        after?.();
        this.done(summary);
        this.reload();
      },
      error: (error) => this.fail(error),
    });
  }

  private reload(): void {
    this.api.list().subscribe({ next: (list) => this.list.set(list), error: () => undefined });
  }

  private showConfig(config: BountyConfig): void {
    this.config.set(config);
    this.configForm = { ...config };
  }

  private emptyForm() {
    return { title: '', amountHtg: null as number | null, inOrder: true, keyCount: 3 as number | null };
  }

  private done(summary: string): void {
    this.busy.set(false);
    this.messages.add({ severity: 'success', summary });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.messages.add({ severity: 'error', summary: 'Action impossible', detail: errorMessage(error) });
  }
}
