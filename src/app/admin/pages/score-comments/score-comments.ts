import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';

import { AdminApi } from '../../core/admin-api.service';
import { errorMessage } from '../../core/api';
import { ScoreComments as Bank } from '../../core/models';

type BandKey = 'low' | 'mid' | 'high';

const TEXT_MAX = 80;
const PER_BAND_MAX = 50;

/**
 * Banque des commentaires affiches a la fin d'une partie (quiz et entrainement) selon
 * la note obtenue. L'app tire un commentaire au hasard dans la plage de la note.
 * Enregistre d'un bloc, trace au journal d'audit.
 */
@Component({
  selector: 'admin-score-comments',
  imports: [FormsModule, ButtonModule, InputTextModule, MessageModule],
  templateUrl: './score-comments.html',
})
export default class ScoreComments {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);

  protected readonly textMax = TEXT_MAX;
  protected readonly perBandMax = PER_BAND_MAX;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly bands: { key: BandKey; label: string; hint: string; color: string }[] = [
    { key: 'low', label: 'Note sous 50 %', hint: 'Encourager a reessayer.', color: 'text-red-600' },
    { key: 'mid', label: 'Note de 50 % a 60 %', hint: 'Les bornes 50 % et 60 % comprises.', color: 'text-amber-600' },
    { key: 'high', label: 'Note au-dessus de 60 %', hint: 'Feliciter, sans-faute compris.', color: 'text-green-600' },
  ];

  /** Une case par commentaire ; les cases vides sont ignorees a l'enregistrement. */
  protected form: Record<BandKey, { text: string }[]> = { low: [], mid: [], high: [] };

  constructor() {
    this.api.scoreComments().subscribe({
      next: (bank) => {
        this.show(bank);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.loading.set(false);
      },
    });
  }

  protected add(key: BandKey): void {
    if (this.form[key].length < PER_BAND_MAX) {
      this.form[key].push({ text: '' });
    }
  }

  protected remove(key: BandKey, index: number): void {
    this.form[key].splice(index, 1);
  }

  protected filled(key: BandKey): number {
    return this.form[key].filter((c) => c.text.trim()).length;
  }

  protected save(): void {
    const empty = this.bands.find((b) => this.filled(b.key) === 0);
    if (empty) {
      this.messages.add({
        severity: 'warn',
        summary: 'Plage vide',
        detail: `Gardez au moins un commentaire pour « ${empty.label} ».`,
      });
      return;
    }
    const pick = (key: BandKey) => this.form[key].map((c) => c.text.trim()).filter(Boolean);
    this.saving.set(true);
    this.api.updateScoreComments({ low: pick('low'), mid: pick('mid'), high: pick('high') }).subscribe({
      next: (bank) => {
        this.show(bank);
        this.saving.set(false);
        this.messages.add({
          severity: 'success',
          summary: 'Commentaires enregistres',
          detail: "Les joueurs les verront a leur prochaine ouverture de l'app.",
        });
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: 'Enregistrement impossible', detail: errorMessage(error) });
      },
    });
  }

  private show(bank: Bank): void {
    this.form = {
      low: bank.low.map((text) => ({ text })),
      mid: bank.mid.map((text) => ({ text })),
      high: bank.high.map((text) => ({ text })),
    };
  }
}
