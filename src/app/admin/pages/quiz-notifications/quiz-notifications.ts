import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { AdminApi } from '../../core/admin-api.service';
import { errorMessage } from '../../core/api';
import { QuizNotifyConfig, QuizNotifyKind, QuizNotifyKindView } from '../../core/models';

type KindKey = 'solo' | 'group';

/** Valeurs d'exemple pour l'apercu du message. */
const SAMPLE: Record<KindKey, Record<string, string>> = {
  solo: { titre: 'Culture generale', prix: '500' },
  group: { titre: 'Grand quiz du samedi', ticket: 'le ticket coute 2 credit(s)' },
};

/**
 * Annonce d'un nouveau quiz aux joueurs, separement pour le solo et le groupe : envoi
 * automatique (case « Prevenir les joueurs » cochee par defaut a la publication), canaux
 * push et notification dans l'app, titre et texte avec variables. Enregistre d'un bloc,
 * trace au journal d'audit.
 */
@Component({
  selector: 'admin-quiz-notifications',
  imports: [FormsModule, ButtonModule, CheckboxModule, InputTextModule, MessageModule, TextareaModule, ToggleSwitchModule],
  templateUrl: './quiz-notifications.html',
})
export default class QuizNotifications {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);

  protected readonly config = signal<QuizNotifyConfig | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly kinds: { key: KindKey; label: string; icon: string; when: string }[] = [
    { key: 'solo', label: 'Nouveau quiz solo', icon: 'pi pi-user', when: "a l'ouverture d'un quiz solo" },
    { key: 'group', label: 'Nouveau quiz de groupe', icon: 'pi pi-users', when: 'a la mise en vente des tickets' },
  ];

  protected form: Record<KindKey, QuizNotifyKind> = {
    solo: { enabled: true, push: true, inbox: true, title: '', body: '' },
    group: { enabled: true, push: true, inbox: true, title: '', body: '' },
  };

  constructor() {
    this.api.quizNotifications().subscribe({
      next: (config) => {
        this.show(config);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.loading.set(false);
      },
    });
  }

  protected view(key: KindKey): QuizNotifyKindView {
    return this.config()![key];
  }

  /** Ajoute une variable a la fin du texte. */
  protected insert(key: KindKey, variable: string): void {
    const kind = this.form[key];
    const body = kind.body || this.view(key).defaultBody;
    kind.body = `${body}${body.endsWith(' ') ? '' : ' '}{${variable}}`;
  }

  protected useDefault(key: KindKey): void {
    this.form[key].title = '';
    this.form[key].body = '';
  }

  protected noChannel(key: KindKey): boolean {
    return !this.form[key].push && !this.form[key].inbox;
  }

  protected previewTitle(key: KindKey): string {
    return this.render(this.form[key].title.trim() || this.view(key).defaultTitle, SAMPLE[key]);
  }

  protected previewBody(key: KindKey): string {
    return this.render(this.form[key].body.trim() || this.view(key).defaultBody, SAMPLE[key]);
  }

  protected save(): void {
    if (this.noChannel('solo') || this.noChannel('group')) {
      this.messages.add({
        severity: 'warn',
        summary: 'Aucun canal',
        detail: "Gardez au moins le push ou la notification dans l'app, ou coupez l'envoi automatique.",
      });
      return;
    }
    this.saving.set(true);
    this.api.updateQuizNotifications(this.form.solo, this.form.group).subscribe({
      next: (config) => {
        this.show(config);
        this.saving.set(false);
        this.messages.add({ severity: 'success', summary: 'Annonces enregistrees', detail: 'Les prochains quiz publies suivront ces reglages.' });
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: 'Enregistrement impossible', detail: errorMessage(error) });
      },
    });
  }

  private show(config: QuizNotifyConfig): void {
    this.config.set(config);
    for (const key of ['solo', 'group'] as KindKey[]) {
      const { enabled, push, inbox, title, body } = config[key];
      this.form[key] = { enabled, push, inbox, title, body };
    }
  }

  private render(template: string, values: Record<string, string>): string {
    return template.replace(/\{([^{}]*)\}/g, (match, name: string) => values[name.trim().toLowerCase()] ?? match);
  }
}
