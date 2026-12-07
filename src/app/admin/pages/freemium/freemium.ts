import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { AdminApi } from '../../core/admin-api.service';
import { errorMessage } from '../../core/api';
import { FreemiumConfig, FreemiumQuizChoice, FreemiumStats, FreemiumSubject } from '../../core/models';

/** Saisie en cours d'un sujet : limite propre (null = globale) et quiz relie (null = aucun). */
interface SubjectDraft {
  dailyLimit: number | null;
  quizId: number | null;
}

/**
 * Freemium : l'entrainement gratuit sert de porte d'entree aux quiz solo payants. Chaque sujet
 * d'entrainement est relie a la main a un quiz solo, propose quand les entrainements du jour
 * sont epuises et dans un rappel unique (app + email). Statistiques de conversion.
 */
@Component({
  selector: 'admin-freemium',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    InputNumberModule,
    MessageModule,
    SelectModule,
    SelectButtonModule,
    TableModule,
    TagModule,
    ToggleSwitchModule,
  ],
  templateUrl: './freemium.html',
})
export default class Freemium {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);

  protected readonly config = signal<FreemiumConfig | null>(null);
  protected readonly subjects = signal<FreemiumSubject[]>([]);
  protected readonly quizzes = signal<{ label: string; value: number | null }[]>([]);
  protected readonly stats = signal<FreemiumStats | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected enabled = false;
  protected reminderAfter: number | null = 5;
  protected dailyLimit: number | null = 3;
  protected drafts: Record<number, SubjectDraft> = {};

  protected days = 30;
  protected readonly periods = [
    { label: '7 jours', value: 7 },
    { label: '30 jours', value: 30 },
    { label: '90 jours', value: 90 },
  ];

  constructor() {
    this.api.freemium().subscribe({
      next: (config) => this.showConfig(config),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.api.freemiumQuizzes().subscribe({
      next: (list) => this.quizzes.set([
        { label: 'Aucun quiz relie', value: null },
        ...list.map((q: FreemiumQuizChoice) => ({ label: `${q.title} (${this.status(q.status)})`, value: q.id })),
      ]),
      error: (error) => this.error.set(errorMessage(error)),
    });
    this.loadSubjects();
    this.loadStats();
  }

  protected status(status: string | null): string {
    switch (status) {
      case 'RUNNING': return 'ouvert';
      case 'DRAFT': return 'brouillon';
      case 'FINISHED': return 'termine';
      case 'CANCELLED': return 'annule';
      default: return status ? status.toLowerCase() : '';
    }
  }

  protected configChanged(c: FreemiumConfig): boolean {
    return this.enabled !== c.enabled || this.reminderAfter !== c.reminderAfter || this.dailyLimit !== c.dailyLimit;
  }

  protected saveConfig(): void {
    if (!this.reminderAfter || !this.dailyLimit) {
      return;
    }
    this.busy.set(true);
    this.api.setFreemium({ enabled: this.enabled, reminderAfter: this.reminderAfter, dailyLimit: this.dailyLimit })
      .subscribe({
        next: (config) => {
          this.showConfig(config);
          this.loadSubjects();
          this.done('Freemium enregistre', config.enabled
            ? 'Les joueurs voient le quiz solo relie a chaque sujet.'
            : "L'entrainement fonctionne comme avant, sans proposition ni rappel.");
        },
        error: (error) => this.fail(error),
      });
  }

  protected subjectChanged(s: FreemiumSubject): boolean {
    const d = this.drafts[s.categoryId];
    return !!d && (d.dailyLimit !== s.dailyLimit || d.quizId !== s.quizId);
  }

  protected saveSubject(s: FreemiumSubject): void {
    const d = this.drafts[s.categoryId];
    this.busy.set(true);
    this.api.setFreemiumSubject(s.categoryId, d.dailyLimit || null, d.quizId).subscribe({
      next: (updated) => {
        this.subjects.update((list) => list.map((x) => (x.categoryId === updated.categoryId ? updated : x)));
        this.drafts[updated.categoryId] = { dailyLimit: updated.dailyLimit, quizId: updated.quizId };
        this.done(updated.name, updated.quizId && !updated.quizOffered
          ? "Enregistre. Le quiz relie n'est pas ouvert aux joueurs : rien n'est propose pour l'instant."
          : 'Enregistre.');
      },
      error: (error) => this.fail(error),
    });
  }

  protected loadStats(): void {
    this.api.freemiumStats(this.days).subscribe({
      next: (stats) => this.stats.set(stats),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  private loadSubjects(): void {
    this.api.freemiumSubjects().subscribe({
      next: (list) => {
        this.subjects.set(list);
        this.drafts = Object.fromEntries(list.map((s) => [s.categoryId, { dailyLimit: s.dailyLimit, quizId: s.quizId }]));
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  private showConfig(config: FreemiumConfig): void {
    this.config.set(config);
    this.enabled = config.enabled;
    this.reminderAfter = config.reminderAfter;
    this.dailyLimit = config.dailyLimit;
  }

  private done(summary: string, detail: string): void {
    this.busy.set(false);
    this.messages.add({ severity: 'success', summary, detail });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.messages.add({ severity: 'error', summary: 'Echec', detail: errorMessage(error) });
  }
}
