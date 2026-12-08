import { ChangeDetectionStrategy, Component, afterNextRender, computed } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TPipe } from '../i18n';
import { PublicPlan, loadPublicPlans, publicPlans } from '../plans-data';
import { SITE } from '../site';
import { IconComponent } from '../ui/icon';
import { PageHero, PlayCta, pageDescription } from '../ui/page';
import { RevealDirective } from '../ui/reveal';

/**
 * Plans d'abonnement (Gratuit, Chasseur, Legende ; noms et prix modifiables au back-office).
 * Visible seulement quand le « Mode abonnement » est allume.
 */
@Component({
  selector: 'raf-plans',
  imports: [TPipe, IconComponent, PageHero, PlayCta, RevealDirective, RouterLink],
  template: `
    <page-hero
      icon="crown"
      title="Les abonnements RAF"
      lead="Le solo est gratuit pour tester tes connaissances. Abonne-toi pour jouer plus et chasser les clés de la prime."
    />

    <section class="section">
      <div class="container">
        @if (data(); as d) {
          @if (d.enabled) {
            <div class="grid three plans">
              @for (p of d.plans; track p.code; let i = $index) {
                <article reveal [revealDelay]="i * 0.1" class="plan card-raf" [class.top]="p.rank === maxRank()">
                  <raf-icon [name]="icon(p)" [size]="54" />
                  <h2 class="font-display">{{ p.name }}</h2>
                  <p class="price">
                    @if (p.priceHtg === 0) {
                      {{ 'Gratuit' | t }}
                    } @else {
                      {{ htg(p.priceHtg) }} <small>{{ 'HTG / mois' | t }}</small>
                    }
                  </p>
                  @if (p.priceCredits > 0) {
                    <p class="credits">{{ 'soit {n} crédits pour {d} jours' | t: { n: p.priceCredits, d: d.periodDays } }}</p>
                  }
                  <ul>
                    <li>
                      <raf-icon name="check" [size]="22" />
                      @if (p.dailyPlays === 0) {
                        {{ 'Parties solo illimitées' | t }}
                      } @else if (p.dailyPlays === 1) {
                        {{ '1 partie solo par sujet et par jour' | t }}
                      } @else {
                        {{ '{n} parties solo par sujet et par jour' | t: { n: p.dailyPlays } }}
                      }
                    </li>
                    <li [class.off]="!p.bounty">
                      <raf-icon [name]="p.bounty ? 'key' : 'lock'" [size]="22" />
                      {{ (p.bounty ? 'Chasse aux clés : tes sans-faute récoltent les clés de la prime' : 'Pas de chasse aux clés') | t }}
                    </li>
                    <li>
                      <raf-icon name="info" [size]="22" />
                      {{ hints(p) | t }}
                    </li>
                    @if (p.priceHtg > 0) {
                      <li><raf-icon name="star" [size]="22" /> {{ 'Badge du plan sur ton profil, les classements et les commentaires' | t }}</li>
                    }
                  </ul>
                </article>
              }
            </div>
            <div reveal class="notes card-raf">
              <h3>{{ 'Bon à savoir' | t }}</h3>
              <ul>
                <li>{{ 'L’abonnement se paie avec tes crédits, depuis l’écran « Mon abonnement » de l’app.' | t }}</li>
                <li>{{ 'Il se renouvelle tout seul si tes crédits suffisent ; tu peux couper le renouvellement à tout moment.' | t }}</li>
                <li>{{ 'Passer à un plan supérieur est immédiat : tu ne paies que la différence pour les jours restants.' | t }}</li>
                <li>{{ 'Les clés déjà trouvées sont gardées si l’abonnement s’arrête : elles reprennent dès que tu te réabonnes.' | t }}</li>
                <li>{{ 'Les quiz de groupe ne changent pas : ticket, tirage et classement comme avant.' | t }}</li>
              </ul>
            </div>
            <p reveal class="open">
              <a class="btn3d green" [href]="site.playerAppUrl + '/abonnement'"><raf-icon name="crown" [size]="22" /> {{ 'Choisir mon abonnement' | t }}</a>
            </p>
          } @else {
            <p class="empty">{{ 'Les abonnements ne sont pas encore proposés.' | t }} <a routerLink="/">{{ 'Retour à l’accueil' | t }}</a></p>
          }
        } @else {
          <p class="empty">{{ 'Chargement…' | t }}</p>
        }
      </div>
    </section>

    <play-cta title="Teste-toi gratuitement" />
  `,
  styleUrl: './content.css',
  styles: `
    .plans { margin-bottom: 40px; }
    .plan { padding: 30px 26px; display: grid; gap: 10px; align-content: start; justify-items: start; }
    .plan.top { border-color: var(--raf-primary); box-shadow: 0 8px 0 var(--raf-edge); }
    .plan h2 { font-size: 2rem; font-weight: 400; }
    .price { font-family: var(--raf-font-display); font-size: 2.2rem; }
    .price small { font-family: var(--raf-font); font-size: 1rem; font-weight: 800; color: var(--raf-ink-soft); }
    .credits { font-weight: 700; color: var(--raf-ink-soft); margin-top: -6px; }
    .plan ul { display: grid; gap: 12px; margin-top: 8px; }
    .plan li { display: flex; align-items: flex-start; gap: 10px; font-weight: 700; line-height: 1.45; }
    .plan li.off { color: var(--raf-ink-soft); }
    .notes { padding: 26px; }
    .notes h3 { margin-bottom: 12px; }
    .notes ul { display: grid; gap: 8px; list-style: disc; padding-left: 20px; font-weight: 700; line-height: 1.5; }
    .open { margin-top: 40px; text-align: center; }
    .empty { text-align: center; font-weight: 800; color: var(--raf-ink-soft); }
    .empty a { color: var(--raf-edge-dark); text-decoration: underline; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class PlansPage {
  protected readonly site = SITE;
  protected readonly data = publicPlans;
  protected readonly maxRank = computed(() => Math.max(0, ...(publicPlans()?.plans ?? []).map((p) => p.rank)));

  constructor() {
    pageDescription('Les abonnements RAF : solo gratuit pour tester ses connaissances, plans Chasseur et Légende pour jouer plus et chasser les clés de la prime.');
    afterNextRender(() => loadPublicPlans());
  }

  protected htg(value: number): string {
    return new Intl.NumberFormat('fr-FR').format(value);
  }

  protected icon(p: PublicPlan): string {
    return p.rank === 0 ? 'user' : p.rank === this.maxRank() ? 'crown' : 'key';
  }

  protected hints(p: PublicPlan): string {
    return p.hintLevel >= 3 ? 'Les 3 indices de chaque clé'
      : p.hintLevel === 2 ? '2 indices par clé (le public + un indice abonné)'
      : 'L’indice public de chaque clé';
  }
}

