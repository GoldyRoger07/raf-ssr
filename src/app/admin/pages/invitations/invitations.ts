import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';

import { AdminApi } from '../../core/admin-api.service';
import { errorMessage } from '../../core/api';
import { InviteKind, InvitesOverview } from '../../core/models';
import FirstSoloInvite from '../first-solo-invite/first-solo-invite';
import InstallInvite from '../install-invite/install-invite';

/** Icone et couleur de chaque invitation dans la liste. */
const LOOK: Record<InviteKind, { icon: string; color: string; goal: string }> = {
  FIRST_SOLO: { icon: 'pi pi-trophy', color: 'bg-amber-500', goal: 'ont joue en solo' },
  INSTALL: { icon: 'pi pi-mobile', color: 'bg-emerald-500', goal: "ont installe l'app" },
};

/**
 * Ecran « Invitations » : toutes les invitations aux joueurs (premier quiz solo, installer
 * l'app, et les suivantes) au meme endroit. En haut, la liste dans l'ordre de priorite
 * (une seule fenetre a la fois dans l'app, la premiere due ; les envois partent dans cet
 * ordre) avec l'etat et le resultat de chacune, et l'ecart minimum entre deux emails ou
 * push. En dessous, les reglages de l'invitation choisie (?invitation=INSTALL).
 */
@Component({
  selector: 'admin-invitations',
  imports: [FormsModule, ButtonModule, InputNumberModule, MessageModule, FirstSoloInvite, InstallInvite],
  templateUrl: './invitations.html',
})
export default class Invitations {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly overview = signal<InvitesOverview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly selected = signal<InviteKind>('FIRST_SOLO');
  protected gapHours = 24;

  protected readonly look = LOOK;

  constructor() {
    const asked = this.route.snapshot.queryParamMap.get('invitation');
    if (asked === 'INSTALL' || asked === 'FIRST_SOLO') {
      this.selected.set(asked);
    }
    this.load();
  }

  protected load(): void {
    this.api.invites().subscribe({
      next: (overview) => this.show(overview),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected select(kind: InviteKind): void {
    this.selected.set(kind);
    void this.router.navigate([], { queryParams: { invitation: kind }, replaceUrl: true });
  }

  /** Monte ou descend une invitation dans l'ordre de priorite ; enregistre aussitot. */
  protected move(kind: InviteKind, step: -1 | 1): void {
    const overview = this.overview();
    if (!overview) {
      return;
    }
    const order = [...overview.order];
    const from = order.indexOf(kind);
    const to = from + step;
    if (from < 0 || to < 0 || to >= order.length) {
      return;
    }
    [order[from], order[to]] = [order[to], order[from]];
    this.save(order, overview.gapHours, 'Ordre enregistre');
  }

  protected gapChanged(): boolean {
    const overview = this.overview();
    return !!overview && this.gapHours !== overview.gapHours;
  }

  protected saveGap(): void {
    const overview = this.overview();
    if (overview && this.gapHours !== null && this.gapHours >= 0 && this.gapHours <= overview.gapHoursMax) {
      this.save(overview.order, this.gapHours, 'Ecart enregistre');
    }
  }

  private save(order: InviteKind[], gapHours: number, summary: string): void {
    this.saving.set(true);
    this.api.updateInvites(order, gapHours).subscribe({
      next: (overview) => {
        this.show(overview);
        this.saving.set(false);
        this.messages.add({ severity: 'success', summary });
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: 'Enregistrement impossible', detail: errorMessage(error) });
      },
    });
  }

  private show(overview: InvitesOverview): void {
    this.overview.set(overview);
    this.gapHours = overview.gapHours;
    this.error.set(null);
  }
}
