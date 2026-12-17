/**
 * The ten key points of the terms in French (./legal-key-en.ts says what they are for): the same
 * points, in the same order, with the same numbers. A no-break space (`NB`) stands before ":" and
 * between a number and its word.
 */
import type { LegalFacts, LegalKeys } from './legal-common';

const NB = String.fromCharCode(0xa0);

export function frenchKeys(k: LegalFacts): LegalKeys {
  return {
    points: [
      'Lablo est un lecteur. Il est fourni sans chaînes, ni films, ni listes, et nous n’aidons personne à en trouver.',
      'Vous choisissez vos propres Sources, et vous êtes responsable d’avoir le droit de les utiliser.',
      `L’Essai dure ${k.licence.trialDays}${NB}jours, une seule fois par Appareil, sans carte. Il a besoin d’un numéro tiré de l’identifiant de l’Appareil, que nous demandons d’abord. Sans lui, il n’y a pas d’Essai. Après l’Essai, ou sans Essai, Lablo se verrouille jusqu’à ce que vous achetiez une Licence.`,
      `Vous achetez une Licence, pas la propriété. One vaut pour ${k.licence.oneTvs}${NB}Appareil, Home pour ${k.licence.tvs}${NB}Appareils au plus. Vous payez une fois, et rien ne se renouvelle. Elle fonctionne aussi longtemps que nous proposons Lablo pour votre Appareil. Nous pouvons arrêter un jour, nous ne donnons pas de date, et la Licence prend fin alors.`,
      `Un Appareil avec une Licence resté ${k.licence.offlineDays}${NB}jours sans Internet se verrouille jusqu’à ce qu’il joigne de nouveau notre serveur.`,
      `Si vous changez d’avis${NB}:`,
      `Si Lablo est défectueux, vous avez la garantie que la loi vous donne. Au-delà, nous ne donnons aucune autre garantie, et notre responsabilité est limitée${NB}: nous payons au plus ce que vous avez payé ou ${k.liabilityUsd}${NB}dollars américains, le montant le plus élevé des deux, dans la mesure où la loi le permet.`,
      `Nous pouvons bloquer à distance une Source, une fonction, un Appareil ou toute l’application${NB}: après une notification ou un ordre, quand nous savons qu’une Source porte atteinte à des droits, pour la sécurité, ou en cas d’Abus. L’Appareil vous dit pourquoi, sauf si la loi l’interdit.`,
      '',
      'Lablo contacte notre serveur pour chercher ses réglages et pour gérer l’Essai ou la Licence. La sauvegarde, la synchronisation et les rapports d’utilisation ne fonctionnent que si vous dites oui à chacun. Accepter ici n’est un oui à aucun d’eux.',
    ],
    refunds: {
      EG: `Égypte${NB}: ${k.refunds.EG.days}${NB}jours, licence utilisée ou non.`,
      QA: `Qatar${NB}: ${k.refunds.QA.days}${NB}jours, si la Licence n’a pas été utilisée.`,
      SA: `Arabie saoudite, à partir du 26${NB}mai 2027${NB}: ${k.refunds.SA.days}${NB}jours, licence utilisée ou non.`,
      none: `Tout autre Pays ouvert, et l’Arabie saoudite avant ce jour${NB}: nous ne remboursons pas un changement d’avis. Si Lablo est défectueux, voyez le point${NB}7.`,
    },
    law: {
      egypt: 'La loi de l’Égypte s’applique, et les tribunaux du Caire décident.',
      saudi: 'En Arabie saoudite, la loi et les tribunaux d’Arabie saoudite s’appliquent.',
      saudiAlone: 'La loi et les tribunaux d’Arabie saoudite s’appliquent.',
      california: 'Un Consommateur en Californie peut y faire juger une demande qui y est née.',
    },
  };
}
