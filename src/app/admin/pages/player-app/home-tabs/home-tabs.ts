import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { AdminApi } from '../../../core/admin-api.service';
import { errorMessage } from '../../../core/api';
import { HomeTabSetting, HomeTabsConfig } from '../../../core/models';
import { GameIconComponent, GameIconDefsComponent } from '../../../ui/game-icon';

/** Nom de chaque icone pour le lecteur d'ecran et l'infobulle. */
const ICON_NAMES: Record<string, string> = {
  coin: 'Piece', cash: 'Billets', ticket: 'Ticket', trophy: 'Trophee', crown: 'Couronne', star: 'Etoile',
  home: 'Maison', chest: 'Coffre', sound: 'Son', bell: 'Cloche', heart: 'Coeur', comment: 'Bulle',
  user: 'Joueur', users: 'Joueurs', clock: 'Horloge', question: 'Question', gift: 'Cadeau', lock: 'Cadenas',
  check: 'Coche', phone: 'Telephone', mail: 'Enveloppe', key: 'Cle', device: 'Appareil', shield: 'Bouclier',
  bank: 'Banque', flame: 'Flamme', vote: 'Vote', settings: 'Reglages', info: 'Info', hourglass: 'Sablier',
  play: 'Lecture',
};

/**
 * Onglets de l'accueil de l'app joueur (Actualite, Entrainement, En groupe, Solo) : nom
 * francais et kreyol, icone, ordre, affiche ou cache, onglet ouvert a l'arrivee. Formulaire
 * enregistre d'un bloc ; l'app le prend en compte a la prochaine ouverture de l'accueil.
 */
@Component({
  selector: 'admin-home-tabs',
  imports: [FormsModule, ButtonModule, InputTextModule, ToggleSwitchModule, GameIconComponent, GameIconDefsComponent],
  templateUrl: './home-tabs.html',
})
export default class HomeTabs {
  private readonly api = inject(AdminApi);
  private readonly messages = inject(MessageService);

  protected readonly saved = signal<HomeTabsConfig | null>(null);
  protected readonly tabs = signal<HomeTabSetting[]>([]);
  protected readonly defaultTab = signal('actualite');
  protected readonly saving = signal(false);
  /** Onglet dont le choix d'icone est ouvert. */
  protected readonly picking = signal<string | null>(null);
  protected readonly iconNames = ICON_NAMES;
  protected readonly maxLength = 20;

  protected readonly visibleCount = computed(() => this.tabs().filter((tab) => tab.visible).length);
  protected readonly preview = computed(() => this.tabs().filter((tab) => tab.visible));
  protected readonly dirty = computed(() => {
    const saved = this.saved();
    return !!saved && (JSON.stringify(saved.tabs) !== JSON.stringify(this.tabs()) || saved.defaultTab !== this.defaultTab());
  });

  constructor() {
    this.api.homeTabs().subscribe({
      next: (config) => this.show(config),
      error: (error) => this.messages.add({ severity: 'error', summary: 'Onglets illisibles', detail: errorMessage(error) }),
    });
  }

  protected label(tab: HomeTabSetting): string {
    return tab.labelFr?.trim() || tab.defaultLabel;
  }

  protected move(index: number, step: -1 | 1): void {
    const tabs = [...this.tabs()];
    const to = index + step;
    if (to < 0 || to >= tabs.length) {
      return;
    }
    [tabs[index], tabs[to]] = [tabs[to], tabs[index]];
    this.tabs.set(tabs);
  }

  protected patch(key: string, change: Partial<HomeTabSetting>): void {
    this.tabs.update((tabs) => tabs.map((tab) => (tab.key === key ? { ...tab, ...change } : tab)));
    // L'onglet d'arrivee doit rester affiche : sinon, le premier affiche le devient.
    if (change.visible === false && this.defaultTab() === key) {
      const first = this.tabs().find((tab) => tab.visible);
      if (first) {
        this.defaultTab.set(first.key);
      }
    }
  }

  protected pickIcon(key: string, icon: string): void {
    this.patch(key, { icon });
    this.picking.set(null);
  }

  protected reset(): void {
    const saved = this.saved();
    if (saved) {
      this.show(saved);
    }
  }

  protected save(): void {
    const tabs = this.tabs().map((tab) => ({
      ...tab,
      labelFr: tab.labelFr?.trim() || null,
      labelHt: tab.labelHt?.trim() || null,
    }));
    this.saving.set(true);
    this.api.updateHomeTabs(tabs, this.defaultTab()).subscribe({
      next: (config) => {
        this.show(config);
        this.saving.set(false);
        this.messages.add({ severity: 'success', summary: 'Onglets enregistres',
          detail: "L'app les affiche a la prochaine ouverture de l'accueil." });
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: 'Onglets non enregistres', detail: errorMessage(error) });
      },
    });
  }

  private show(config: HomeTabsConfig): void {
    this.saved.set(config);
    this.tabs.set(config.tabs.map((tab) => ({ ...tab })));
    this.defaultTab.set(config.defaultTab);
  }
}
