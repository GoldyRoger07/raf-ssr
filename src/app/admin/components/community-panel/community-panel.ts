import { Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { errorMessage } from '../../core/api';
import {
  COMMENTS_STATE_OPTIONS,
  CommentsState,
  CommunityApi,
  CommunityType,
  TargetState,
} from '../../core/community-api.service';

/**
 * Fil de commentaires et j'aime d'un element (actualite, quiz) : ouvrir, verrouiller ou
 * fermer, couper les j'aime, publier un message RAF, aller a la moderation du fil.
 */
@Component({
  selector: 'community-panel',
  imports: [FormsModule, RouterLink, ButtonModule, DialogModule, SelectModule, TextareaModule, ToggleSwitchModule],
  template: `
    <div class="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">J'aime et commentaires</h3>
        @if (state(); as s) {
          <span class="text-xs text-slate-500">
            {{ s.likeCount }} j'aime · {{ s.commentCount }} commentaire(s){{ s.pendingCount ? ' · ' + s.pendingCount + ' en attente' : '' }}
          </span>
        }
      </div>
      @if (state(); as s) {
        <div class="flex flex-wrap items-center gap-4">
          <p-select [options]="stateOptions" [ngModel]="s.commentsState" (ngModelChange)="save($event, s.likesEnabled)"
                    optionLabel="label" optionValue="value" styleClass="w-60" [disabled]="busy()" ariaLabel="Etat des commentaires" />
          <label class="flex items-center gap-2 text-sm">
            <p-toggleswitch [ngModel]="s.likesEnabled" (ngModelChange)="save(s.commentsState, $event)" [disabled]="busy()" />
            J'aime
          </label>
          <a [routerLink]="['/admin/communaute']" [queryParams]="{ type: type(), targetId: targetId() }"
             class="text-sm text-orange-600 hover:underline">Moderer le fil</a>
          <p-button label="Message RAF" icon="pi pi-megaphone" size="small" severity="secondary" [outlined]="true"
                    (onClick)="officialOpen.set(true)" [disabled]="s.commentsState === 'CLOSED'" />
        </div>
        <p class="mt-2 text-xs text-slate-500">
          Les reglages globaux (onglet Reglages de Communaute) passent avant : coupes, ce fil reste ferme quoi qu'il arrive.
        </p>
      } @else if (loadError(); as message) {
        <p class="text-sm text-red-600">{{ message }}</p>
      }
    </div>

    <p-dialog header="Message RAF" [visible]="officialOpen()" (visibleChange)="officialOpen.set($event)" [modal]="true"
              [style]="{ width: '34rem' }" [breakpoints]="{ '640px': '95vw' }" [draggable]="false" appendTo="body">
      <label class="flex flex-col gap-1 text-sm">
        Commentaire signe RAF, publie aussitot
        <textarea pTextarea rows="5" maxlength="2000" [(ngModel)]="officialBody"></textarea>
      </label>
      <label class="mt-3 flex items-center gap-2 text-sm">
        <p-toggleswitch [(ngModel)]="officialPinned" /> Epingler en tete du fil
      </label>
      <ng-template #footer>
        <p-button label="Annuler" severity="secondary" [text]="true" (onClick)="officialOpen.set(false)" />
        <p-button label="Publier" icon="pi pi-send" [loading]="busy()" [disabled]="!officialBody.trim()" (onClick)="postOfficial()" />
      </ng-template>
    </p-dialog>
  `,
})
export class CommunityPanel {
  private readonly api = inject(CommunityApi);
  private readonly messages = inject(MessageService);

  readonly type = input.required<CommunityType>();
  readonly targetId = input.required<number>();

  protected readonly stateOptions = COMMENTS_STATE_OPTIONS;
  protected readonly state = signal<TargetState | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly officialOpen = signal(false);
  protected officialBody = '';
  protected officialPinned = false;

  constructor() {
    effect(() => {
      const type = this.type();
      const id = this.targetId();
      this.state.set(null);
      this.api.target(type, id).subscribe({
        next: (state) => this.state.set(state),
        error: (error) => this.loadError.set(errorMessage(error)),
      });
    });
  }

  protected save(commentsState: CommentsState, likesEnabled: boolean): void {
    this.busy.set(true);
    this.api.updateTarget(this.type(), this.targetId(), commentsState, likesEnabled).subscribe({
      next: (state) => {
        this.busy.set(false);
        this.state.set(state);
        this.messages.add({ severity: 'success', summary: 'Fil mis a jour' });
      },
      error: (error) => {
        this.busy.set(false);
        this.messages.add({ severity: 'error', summary: 'Operation impossible', detail: errorMessage(error) });
      },
    });
  }

  protected postOfficial(): void {
    this.busy.set(true);
    this.api.postOfficial(this.type(), this.targetId(), this.officialBody.trim(), null, this.officialPinned).subscribe({
      next: () => {
        this.busy.set(false);
        this.officialOpen.set(false);
        this.officialBody = '';
        this.officialPinned = false;
        this.messages.add({ severity: 'success', summary: 'Message RAF publie' });
        this.api.target(this.type(), this.targetId()).subscribe((state) => this.state.set(state));
      },
      error: (error) => {
        this.busy.set(false);
        this.messages.add({ severity: 'error', summary: 'Publication impossible', detail: errorMessage(error) });
      },
    });
  }
}
