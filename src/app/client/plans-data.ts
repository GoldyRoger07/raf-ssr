import { signal } from '@angular/core';

import { SITE } from './site';

/** Plan d'abonnement tel que publie par l'API (GET /api/public/subscriptions). */
export interface PublicPlan {
  code: string;
  name: string;
  priceHtg: number;
  priceCredits: number;
  /** Parties solo par sujet et par jour ; 0 = illimite. */
  dailyPlays: number;
  bounty: boolean;
  hintLevel: number;
  rank: number;
}

export interface PublicPlans {
  enabled: boolean;
  periodDays: number;
  htgRate: number;
  plans: PublicPlan[];
}

/**
 * Plans d'abonnement, lus dans le navigateur (le site est prerendu, le « Mode abonnement »
 * peut changer apres). null tant que la reponse n'est pas arrivee ou si l'API ne repond pas :
 * la page et le lien restent alors caches.
 */
export const publicPlans = signal<PublicPlans | null>(null);

let requested = false;

export function loadPublicPlans(): void {
  if (requested) {
    return;
  }
  requested = true;
  fetch(`${SITE.apiUrl}/api/public/subscriptions`)
    .then((response) => (response.ok ? response.json() : null))
    .then((plans: PublicPlans | null) => publicPlans.set(plans))
    .catch(() => undefined);
}
