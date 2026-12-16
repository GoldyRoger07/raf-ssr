import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { AdminApi } from '../../core/admin-api.service';
import { errorMessage } from '../../core/api';
import { FirstSoloInviteConfig, FirstSoloInviteTexts, FirstSoloInviteView } from '../../core/models';

type Channel = 'popup' | 'push' | 'email';
type DelayUnit = 'minutes' | 'hours' | 'days';

/** Comparaison stable : meme ordre des champs, quizId absent (omis par le serveur) = null. */
function signature(c: FirstSoloInviteConfig): string {
  return JSON.stringify([c.enabled, c.quizMode, c.quizId ?? null, c.popupEnabled, c.popupDelaySeconds, c.popupMax,
    c.emailEnabled, c.pushEnabled, c.firstSendHours, c.resendDays, c.maxSends, c.texts.popupTitle, c.texts.popupBody,
    c.texts.popupButton, c.texts.pushTitle, c.texts.pushBody, c.texts.emailSubject, c.texts.emailBody]);
}

const UNIT_SECONDS: Record<DelayUnit, number> = { minutes: 60, hours: 3_600, days: 86_400 };

/** Valeurs d'exemple pour l'apercu. */
const SAMPLE = {
  titre: 'Culture generale',
  prix: '5 crédits',
  prime: '500 HTG',
  prenom: 'Marie',
  offert: 'Ta première partie est offerte !',
};

interface TextField {
  key: keyof FirstSoloInviteTexts;
  label: string;
  max: 'titleMax' | 'bodyMax' | 'buttonMax' | 'emailBodyMax';
  multiline: boolean;
}

/**
 * Invitation au premier quiz solo (dans l'ecran « Invitations ») : interrupteur, quiz propose (au hasard ou precis),
 * fenetre dans l'app (delai de reapparition, affichages max), email et push (premier
 * envoi, relances, envois max), textes avec variables et apercu, statistiques.
 * Enregistre d'un bloc, trace au journal d'audit.
 */
@Component({
  selector: 'admin-first-solo-invite',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    SelectButtonModule,
    TextareaModule,
    ToggleSwitchModule,
  ],
  templateUrl: './first-solo-invite.html',
})
export default class FirstSoloInvite {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);

  /** Enregistre : l'ecran « Invitations » met a jour sa vue d'ensemble. */
  readonly saved = output<void>();

  protected readonly view = signal<FirstSoloInviteView | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  /** Brouillon edite ; compare a la vue enregistree pour la barre « Modifications non enregistrees ». */
  protected form: FirstSoloInviteConfig | null = null;
  protected delayValue = 1;
  protected delayUnit: DelayUnit = 'hours';
  protected unlimited = false;
  protected channel: Channel = 'popup';

  protected readonly modes = [
    { label: 'Au hasard', value: 'RANDOM' },
    { label: 'Quiz precis', value: 'SPECIFIC' },
  ];
  protected readonly units = [
    { label: 'minutes', value: 'minutes' },
    { label: 'heures', value: 'hours' },
    { label: 'jours', value: 'days' },
  ];
  protected readonly channels = [
    { label: 'Fenetre', value: 'popup' },
    { label: 'Push', value: 'push' },
    { label: 'Email', value: 'email' },
  ];

  protected readonly fields: Record<Channel, TextField[]> = {
    popup: [
      { key: 'popupTitle', label: 'Titre', max: 'titleMax', multiline: false },
      { key: 'popupBody', label: 'Texte', max: 'bodyMax', multiline: true },
      { key: 'popupButton', label: 'Bouton', max: 'buttonMax', multiline: false },
    ],
    push: [
      { key: 'pushTitle', label: 'Titre', max: 'titleMax', multiline: false },
      { key: 'pushBody', label: 'Texte', max: 'bodyMax', multiline: true },
    ],
    email: [
      { key: 'emailSubject', label: 'Objet', max: 'titleMax', multiline: false },
      { key: 'emailBody', label: 'Texte', max: 'emailBodyMax', multiline: true },
    ],
  };

  protected readonly quizOptions = computed(() =>
    (this.view()?.quizzes ?? []).map((q) => ({
      value: q.id,
      label: q.title,
      hint: q.playable ? 'Ouvert' : this.statusLabel(q.status),
      playable: q.playable,
    })),
  );

  constructor() {
    this.load();
  }

  protected load(): void {
    this.api.firstSoloInvite().subscribe({
      next: (view) => this.show(view),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  // --- Etat ----------------------------------------------------------------------

  protected changed(): boolean {
    const view = this.view();
    return !!view && !!this.form && signature(this.draft()) !== signature(view.config);
  }

  protected reset(): void {
    const view = this.view();
    if (view) {
      this.show(view);
    }
  }

  /** Quiz precis choisi mais pas ouvert aux joueurs : un tirage le remplace. */
  protected chosenPaused(): boolean {
    const form = this.form;
    if (!form || form.quizMode !== 'SPECIFIC' || form.quizId === null) {
      return false;
    }
    return !this.quizOptions().find((q) => q.value === form.quizId)?.playable;
  }

  protected noChannel(): boolean {
    return !!this.form && !this.form.popupEnabled && !this.form.emailEnabled && !this.form.pushEnabled;
  }

  protected delayInvalid(): boolean {
    const view = this.view();
    if (!view || !this.delayValue) {
      return true;
    }
    const seconds = this.delayValue * UNIT_SECONDS[this.delayUnit];
    return seconds < view.bounds.popupDelayMin || seconds > view.bounds.popupDelayMax;
  }

  protected canSave(): boolean {
    const form = this.form;
    return !!form && !this.delayInvalid() && !(form.quizMode === 'SPECIFIC' && form.quizId === null)
      && !!form.firstSendHours?.toString() && !!form.resendDays && !!form.maxSends
      && (this.unlimited || !!form.popupMax);
  }

  // --- Textes --------------------------------------------------------------------

  protected placeholder(key: keyof FirstSoloInviteTexts): string {
    return this.view()?.defaults[key] ?? '';
  }

  protected insert(key: keyof FirstSoloInviteTexts, variable: string): void {
    if (!this.form) {
      return;
    }
    const current = this.form.texts[key] || this.placeholder(key);
    this.form.texts[key] = `${current}${current.endsWith(' ') ? '' : ' '}{${variable}}`;
  }

  protected customized(channel: Channel): boolean {
    return !!this.form && this.fields[channel].some((f) => !!this.form!.texts[f.key]);
  }

  protected useDefaults(channel: Channel): void {
    if (this.form) {
      for (const f of this.fields[channel]) {
        this.form.texts[f.key] = '';
      }
    }
  }

  protected preview(key: keyof FirstSoloInviteTexts): string {
    const template = this.form?.texts[key]?.trim() || this.placeholder(key);
    // Mode abonnement : ni prix ni prime, ni premiere partie offerte (le solo est inclus).
    const sample: Record<string, string> = this.view()?.subscriptionMode
      ? { ...SAMPLE, prix: '', prime: '', offert: '' }
      : SAMPLE;
    return template
      .replace(/\{([^{}]*)\}/g, (match, name: string) => sample[name.trim().toLowerCase()] ?? match)
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  // --- Enregistrement ------------------------------------------------------------

  protected save(): void {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    this.api.updateFirstSoloInvite(this.draft()).subscribe({
      next: (view) => {
        this.show(view);
        this.saving.set(false);
        this.saved.emit();
        this.messages.add({
          severity: 'success',
          summary: 'Invitation enregistree',
          detail: view.config.enabled ? 'Les joueurs concernes seront invites.' : "L'invitation est coupee.",
        });
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: 'Enregistrement impossible', detail: errorMessage(error) });
      },
    });
  }

  // --- Affichage -----------------------------------------------------------------

  protected delayLabel(seconds: number): string {
    if (seconds % 86_400 === 0) {
      return `${seconds / 86_400} j`;
    }
    if (seconds % 3_600 === 0) {
      return `${seconds / 3_600} h`;
    }
    if (seconds % 60 === 0) {
      return `${seconds / 60} min`;
    }
    return `${seconds} s`;
  }

  protected statusLabel(status: string): string {
    return (
      {
        DRAFT: 'Brouillon',
        REGISTRATION: 'Inscriptions',
        SCHEDULED: 'Programme',
        RUNNING: 'En cours, masque',
        CLOSING: 'Cloture',
      } as Record<string, string>
    )[status] ?? status;
  }

  protected percent(part: number, total: number): number {
    return total ? Math.round((part / total) * 1000) / 10 : 0;
  }

  private draft(): FirstSoloInviteConfig {
    const form = this.form!;
    return {
      ...form,
      quizId: form.quizMode === 'SPECIFIC' ? form.quizId : null,
      popupDelaySeconds: Math.round((this.delayValue || 0) * UNIT_SECONDS[this.delayUnit]),
      popupMax: this.unlimited ? 0 : form.popupMax,
      texts: { ...form.texts },
    };
  }

  private show(view: FirstSoloInviteView): void {
    this.view.set(view);
    this.error.set(null);
    const config = view.config;
    this.form = { ...config, quizId: config.quizId ?? null, texts: { ...config.texts } };
    const seconds = config.popupDelaySeconds;
    this.delayUnit = seconds % 86_400 === 0 ? 'days' : seconds % 3_600 === 0 ? 'hours' : 'minutes';
    this.delayValue = Math.max(1, Math.round(seconds / UNIT_SECONDS[this.delayUnit]));
    this.unlimited = config.popupMax === 0;
    if (this.unlimited) {
      this.form.popupMax = 5;
    }
  }
}
