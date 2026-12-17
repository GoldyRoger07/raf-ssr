import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { MessageModule } from 'primeng/message';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { AdminApi } from '../../core/admin-api.service';
import { errorMessage } from '../../core/api';
import { CorrectionConfig, CorrectionQuiz, CorrectionSubject, CorrectionsOverview } from '../../core/models';

/** Valeur propre d'un sujet ou d'un quiz dans un menu : '' = globale. */
type Own = '' | 'true' | 'false';

const toOwn = (value: boolean | null): Own => (value === null ? '' : value ? 'true' : 'false');
const fromOwn = (value: Own): boolean | null => (value === '' ? null : value === 'true');

/**
 * Ecran « Corrections » : ce que le joueur voit apres chaque question.
 * Entrainement : bonne reponse et explication (actives par defaut), globales puis par sujet.
 * Solo : « juste / faux » sans jamais la bonne reponse (coupe par defaut), global puis par
 * quiz ; jamais pour une partie visee par l'anti-fraude, ni en soumission groupee.
 * Groupe : inchange (juste / faux a la cloture du quiz).
 */
@Component({
  selector: 'admin-corrections',
  imports: [FormsModule, RouterLink, MessageModule, ToggleSwitchModule],
  templateUrl: './corrections.html',
})
export default class Corrections {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);

  protected readonly overview = signal<CorrectionsOverview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly config = computed(() => this.overview()?.config ?? null);
  protected readonly pauseSeconds = computed(() => (this.overview()?.feedbackPauseMs ?? 0) / 1000);

  constructor() {
    this.api.corrections().subscribe({
      next: (overview) => this.overview.set(overview),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected own(value: boolean | null): Own {
    return toOwn(value);
  }

  protected yesNo(value: boolean): string {
    return value ? 'oui' : 'non';
  }

  /** Interrupteur global : enregistre aussitot. */
  protected setGlobal(key: keyof CorrectionConfig, value: boolean): void {
    const current = this.config();
    if (!current) {
      return;
    }
    this.busy.set(true);
    this.api.updateCorrections({ ...current, [key]: value }).subscribe({
      next: (config) => {
        this.overview.update((o) => (o ? { ...o, config } : o));
        this.busy.set(false);
        this.toast('Reglage enregistre');
      },
      error: (error) => this.fail(error),
    });
  }

  protected setSubject(subject: CorrectionSubject, field: 'showAnswer' | 'showExplanation', value: Own): void {
    const next = { ...subject, [field]: fromOwn(value) };
    this.busy.set(true);
    this.api.updateCorrectionSubject(subject.categoryId, next.showAnswer, next.showExplanation).subscribe({
      next: (saved) => {
        this.overview.update((o) =>
          o ? { ...o, subjects: o.subjects.map((s) => (s.categoryId === saved.categoryId ? saved : s)) } : o,
        );
        this.busy.set(false);
        this.toast(saved.name + ' : enregistre');
      },
      error: (error) => this.fail(error),
    });
  }

  protected setQuiz(quiz: CorrectionQuiz, value: Own): void {
    this.busy.set(true);
    this.api.updateCorrectionQuiz(quiz.quizId, fromOwn(value)).subscribe({
      next: (saved) => {
        this.overview.update((o) =>
          o ? { ...o, quizzes: o.quizzes.map((q) => (q.quizId === saved.quizId ? saved : q)) } : o,
        );
        this.busy.set(false);
        this.toast(saved.title + ' : enregistre');
      },
      error: (error) => this.fail(error),
    });
  }

  /** Ce que voit vraiment le joueur sur ce quiz, et pourquoi. */
  protected quizEffect(quiz: CorrectionQuiz): { on: boolean; why: string } {
    const o = this.overview();
    const wanted = quiz.answerFeedback ?? o?.config.soloAnswerFeedback ?? false;
    if (!wanted) {
      return { on: false, why: 'Rien pendant la partie' };
    }
    if (quiz.playMode === 'BATCH') {
      return { on: false, why: 'Soumission en une fois : impossible' };
    }
    if (quiz.antiFraud || o?.antiFraudAllPlayers) {
      return { on: false, why: 'Anti-fraude active : rien' };
    }
    return { on: true, why: 'Juste / faux apres chaque question' };
  }

  private toast(summary: string): void {
    this.messages.add({ severity: 'success', summary });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.messages.add({ severity: 'error', summary: errorMessage(error) });
  }
}
