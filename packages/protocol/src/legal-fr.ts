import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';

/**
 * The terms of use and the privacy policy in French, with the words around them (RELAY step 84e3):
 * Canadian French, as the TV's and the website's catalogs (formal "vous"; télé, courriel, jumeler),
 * a draft for counsel and the native reviewer (step 84h) like the others. ./legal.ts puts it
 * together with the other languages for the web app. On the TV it rides fr.js: apps/tv/src/i18n/fr.ts
 * re-exports it and its loader keeps it in `LEGAL` as the catalog arrives, so settings.js holds none
 * of it. The shape, the facts and the draft's flag are ./legal-common.ts's; the English has the same
 * sections (legal.test.ts).
 *
 * OQLF typography: « » with a no-break space inside, a no-break space before a colon and between a
 * number and its unit, no space before ; ! ?, and the typographic apostrophe. Imports only types: a
 * module that two of the TV's lazy files import would become a file of its own. Plain words only,
 * no markup.
 */

/** U+00A0, the no-break space, as `${NB}` in a template (lint refuses it raw there). */
const NB = String.fromCharCode(0xa0);
/** U+202F, the narrow no-break space before a question mark (step 87h's «${NB}Code perdu${NNB}?${NB}», as the website writes it). */
const NNB = String.fromCharCode(0x202f);
/** The website's "Lost your code?" page, quoted. */
const LOST = `«${NB}Code perdu${NNB}?${NB}»`;

/**
 * GeoNames' credit (RELAY step 69c2): the city list for prayer times (cities.js) is GeoNames' data
 * under CC BY 4.0, whose §3(a)(1) asks for the source, the licence and its address, a note that it
 * was changed, and its disclaimer. On About's info page and in the terms' last section.
 */
const GEONAMES = `Noms et coordonnées des villes${NB}: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtrés et modifiés par Lablo; fournis tels quels.`;

function terms(k: LegalFacts): LegalDoc {
  return {
    title: 'Conditions d’utilisation',
    sections: [
      {
        heading: 'Ce qu’est Lablo',
        paragraphs: [
          'Lablo est un lecteur multimédia pour votre télé. Il ne fournit aucune chaîne, aucun film, aucune série, aucune musique ni aucun autre contenu, et il n’est lié à aucun fournisseur de contenu, revendeur ou panneau d’abonnements.',
          `Vous acceptez ces conditions en appuyant sur «${NB}J’accepte${NB}» à la configuration de Lablo. Si vous ne les acceptez pas, veuillez ne pas utiliser l’application.`,
        ],
      },
      {
        heading: 'Vos sources',
        paragraphs: [
          'Pour regarder quoi que ce soit, vous ajoutez une liste de lecture (M3U) ou des identifiants (Xtream) d’un fournisseur. Lablo n’en fournit jamais et n’en suggère jamais.',
          'Vous êtes responsable de ce que vous ajoutez, de ce qu’ajoute un téléphone que vous autorisez à vous aider, et d’avoir le droit de le regarder là où vous vivez.',
        ],
      },
      {
        heading: 'L’essai gratuit',
        paragraphs: [
          `Chaque télé a toute l’application gratuitement, une seule fois, pendant ${k.licence.trialDays}${NB}jours dès son premier contact avec notre serveur, avec un compte à rebours. Ensuite, regarder exige une licence; les Paramètres, les diagnostics, le soutien et la sauvegarde restent accessibles.`,
          `Là où les paiements ne sont pas encore activés pour la boutique et le pays de votre télé, aucun compte à rebours, mais Lablo se verrouille après ${k.licence.trialDays}${NB}jours sans joindre notre serveur. S’ils le sont plus tard, chaque télé y a ${k.licence.trialDays}${NB}jours dès ce jour. Une télé qui a refusé l’usage de son ID d’appareil n’a pas d’essai tant que vous ne l’autorisez pas.`,
        ],
      },
      {
        heading: 'Acheter une licence',
        paragraphs: [
          `Une licence est un achat unique${NB}: One, pour une télé, ou Home, pour toutes celles de votre code Lablo. Si c’est offert, One peut passer à Home. La boutique affiche d’abord le prix dans votre pays. Rien ne se renouvelle automatiquement.`,
          `Elle s’achète dans la boutique de votre télé (Samsung Checkout sur Samsung, où un compte achète One une seule fois; Paymentwall sur LG) ou, si c’est offert, sur notre site Web (Paymentwall). Un bon donne ce qu’il indique${NB}: One, Home ou l’application pour un temps; certains ont une date limite.`,
          `Sur notre site Web, un courriel facultatif reçoit votre code; ${LOST} le renvoie.`,
        ],
      },
      {
        heading: 'Où Lablo est offert',
        paragraphs: [
          'Lablo n’est offert que dans les pays que nous avons ouverts. Dans un autre pays, une nouvelle télé ne peut pas être configurée et rien n’est vendu; une télé configurée avant continue sans sauvegarde, synchronisation ni rapports d’utilisation.',
          'Notre site Web vend au prix de votre pays, et un code acheté là ne fonctionne que sur les télés de ce pays.',
        ],
      },
      {
        heading: 'Vos télés et le transfert d’une licence',
        paragraphs: [
          `Une licence appartient à un code Lablo, qui compte jusqu’à ${k.licence.tvs}${NB}télés. Home les couvre toutes. One couvre la télé qui l’a achetée ou qui a tapé son code; si elle quitte le code, la plus ancienne télé du code sans licence la reprend. Les autres gardent leur essai gratuit.`,
          `Toute télé du code peut en retirer une autre. Pour couvrir une nouvelle télé, retirez-en une autre et ajoutez-la avec le code; One passe comme indiqué ci-dessus. Au plus ${k.licence.removals}${NB}retraits sur toute période de ${k.licence.removalDays}${NB}jours.`,
          `Qui a votre code Lablo peut utiliser votre licence, voir les sources et identifiants partagés et retirer vos télés${NB}: gardez-le pour vous.`,
        ],
      },
      {
        heading: 'Remboursements',
        paragraphs: [
          `Si vous changez d’avis, le remboursement dépend du pays de l’achat. Égypte${NB}: sous ${k.refunds.EG.days}${NB}jours, licence utilisée ou non, l’argent rendu sous ${k.refunds.EG.moneyDays}. Qatar${NB}: sous ${k.refunds.QA.days}${NB}jours, si la licence n’a pas été utilisée. Arabie saoudite, pour un achat dès le 26${NB}mai 2027${NB}: sous ${k.refunds.SA.days}${NB}jours, utilisée ou non, l’argent rendu sous ${k.refunds.SA.moneyDays}. Dans les autres pays, nous n’en offrons pas.`,
          'Si Lablo a un défaut, la garantie de la loi s’applique dans tous les pays.',
          `Adressez-vous à la boutique de l’achat ou écrivez à ${k.contact}. Une licence remboursée ne compte plus sur vos télés, et rembourser une One met aussi fin à sa mise à niveau.`,
        ],
      },
      {
        heading: 'Ce qui est interdit',
        paragraphs: [
          'N’utilisez pas Lablo pour regarder, copier ou partager du contenu que vous n’avez pas le droit d’utiliser, ni pour contourner une protection qui s’y applique.',
          'N’utilisez pas Lablo pour attaquer, surcharger ou sonder nos serveurs, et ne revendez ni l’application ni ses services de sauvegarde et de jumelage.',
          'Nous pouvons bloquer une télé, ou geler un code Lablo et donc toutes ses télés, s’ils servent en violation de ces conditions, par exemple un code partagé bien au-delà de ses télés. Une télé bloquée se verrouille, ses Paramètres et le soutien restant ouverts; écrivez-nous si vous croyez à une erreur.',
        ],
      },
      {
        heading: 'Nos serveurs',
        paragraphs: [
          'La sauvegarde, la synchronisation entre vos télés, le jumelage d’un téléphone, la télécommande par téléphone, les rapports d’utilisation et le rapport au soutien sont des services facultatifs. Nous pouvons les modifier, les limiter ou y mettre fin.',
          'Pour respecter une ordonnance d’un tribunal ou un avis valide, ou pour protéger Lablo, nous pouvons à distance désactiver une fonction, arrêter la lecture ou fermer l’application, pour tous ou pour certains pays, ou bloquer l’adresse d’une source pour tous.',
          `Une télé sous licence ne se verrouille qu’après ${k.licence.offlineDays}${NB}jours sans Internet, jamais à cause de notre serveur.`,
        ],
      },
      {
        heading: 'Avis de violation',
        paragraphs: [
          `Si vous croyez qu’une utilisation de Lablo porte atteinte à vos droits, écrivez à ${k.contact} en précisant ce qui est violé, où, et comment vous joindre.`,
        ],
      },
      {
        heading: 'Aucune garantie, limites, contact',
        paragraphs: [
          'Lablo est fourni tel quel et selon sa disponibilité, sans promesse qu’il fonctionne avec votre fournisseur ni qu’il soit sans panne. Dans la mesure permise par la loi, nous ne sommes pas responsables des pertes liées à son utilisation ou à ce que vous regardez.',
          `Si ces conditions changent, votre télé le montre et redemande votre accord; avec une licence, vous pouvez garder les anciennes, sinon vous avez ${k.noticeDays}${NB}jours. Questions${NB}: ${k.contact}.`,
          GEONAMES,
        ],
      },
    ],
  };
}

function privacy(k: LegalFacts): LegalDoc {
  return {
    title: 'Politique de confidentialité',
    sections: [
      {
        heading: 'En bref',
        paragraphs: [
          'Vos listes, identifiants, favoris et ce que vous regardez sont conservés sur votre télé. Il n’y a aucun compte à créer ni aucune publicité, et nous ne savons jamais quelles chaînes ou quels films vous regardez.',
          `Quelques éléments facultatifs quittent votre télé${NB}: une sauvegarde chiffrée, la synchronisation entre vos télés, le jumelage ou la télécommande d’un téléphone, et des rapports d’utilisation. Chaque télé demande aussi à notre serveur sa licence et les réglages de Lablo, et y a un dossier sans nom ni carte, et un courriel seulement si vous en donnez un. Voici ce que chacun envoie et sa durée de conservation.`,
        ],
      },
      {
        heading: 'Vos sources',
        paragraphs: [
          'Les liens et identifiants que vous ajoutez sont conservés sur votre télé. Lablo communique avec votre fournisseur depuis la télé elle-même; nos serveurs ne contactent jamais votre fournisseur et ne voient jamais vos flux.',
          `Votre télé envoie des identifiants à leur fournisseur comme l’exige son adresse${NB}: sans chiffrement si elle commence par http. À nous, un lien ou des identifiants n’arrivent que dans une sauvegarde, une synchronisation entre vos télés ou un jumelage de téléphone, et seulement chiffrés (voir ci-dessous).`,
        ],
      },
      {
        heading: 'L’ID de la télé et votre sauvegarde',
        paragraphs: [
          `Lablo demande votre accord avant chaque usage de l’ID d’appareil de cette télé${NB}: chercher sa sauvegarde, démarrer son essai gratuit et créer son ID de licence, conserver sa sauvegarde. Seuls des numéros tirés de l’ID sont envoyés, jamais l’ID.`,
          `La sauvegarde contient vos sources, favoris, historique, paramètres (dont la ville des heures de prière), code Lablo et clés des téléphones de confiance. Chiffrée sur la télé, elle nous est illisible. Elle est gardée sous un numéro que nous ne pouvons pas relier à vous, jusqu’à ${k.retention.backup}${NB}jours sans mise à jour. Désactivez-la ou excluez-en vos identifiants dans les Paramètres.`,
        ],
      },
      {
        heading: 'La synchronisation entre vos télés',
        paragraphs: [
          `Seules les télés qui partagent un code Lablo se synchronisent, chacune après que vous y avez choisi Partager. Vos favoris, listes de chaînes, ce que vous avez regardé, paramètres, paramètres parentaux, sources (identifiants compris) et profils sont chiffrés sur la télé avec une clé tirée du code Lablo${NB}: nous ne pouvons donc pas les lire.`,
          `Les choix propres à chaque télé, comme sa langue, ses rapports et son lecteur, ne sont jamais synchronisés. Les copies d’un code sans mise à jour pendant ${k.retention.sync}${NB}jours sont supprimées.`,
        ],
      },
      {
        heading: 'Le jumelage de votre téléphone',
        paragraphs: [
          `Quand vous ajoutez une source depuis votre téléphone, la télé affiche un code court et un lien. Ce que vous tapez sur le téléphone est chiffré pour votre télé seulement${NB}: le serveur transmet un message qu’il ne peut pas lire. Si vous tapez le code au lieu de le balayer, notre serveur transmet aussi la clé de la télé. La télé nomme le serveur ou le fichier et ne l’ouvre qu’une fois Ajouter choisi. Pour un téléphone de confiance${NB}: aucun code, même question.`,
          `Un jumelage est supprimé après une heure, et un fichier envoyé depuis le téléphone, après 24${NB}heures; l’un ou l’autre peut prendre jusqu’à un jour de plus.`,
        ],
      },
      {
        heading: 'La télécommande par téléphone',
        paragraphs: [
          `Ce qui passe entre votre téléphone et votre télé est chiffré de bout en bout. Notre relais le transmet et n’en conserve rien. Il note la fin d’une session (après ${k.room.hours}${NB}heures, ou ${k.room.idleMinutes}${NB}minutes sans personne de connecté), des hachages de ses clés et l’usage du jour par adresse Internet, sous un hachage à clé.`,
          'Votre téléphone conserve la clé de votre télé dans son propre navigateur. Un téléphone que vous autorisez à vous aider peut ajouter une source et modifier favoris, groupes, chaînes et certains paramètres de n’importe où pendant que Lablo est ouvert.',
        ],
      },
      {
        heading: 'Rapports d’utilisation et de plantage',
        paragraphs: [
          `Lablo peut envoyer ces rapports${NB}: la version de l’application et le type de télé, la fréquence des lectures, des interruptions et des échecs (en nombres approximatifs) et le type d’erreur. Ils ne contiennent jamais vos liens, vos identifiants ni les noms des chaînes, et partent sous un numéro aléatoire qui change tous les ${k.reports.idDays}${NB}jours et après un effacement.`,
          `Ils restent désactivés tant que vous ne les activez pas, à la configuration ou dans les Paramètres, où vous pouvez les désactiver en tout temps. Rien n’est noté ni envoyé sous un profil enfant. Les rapports envoyés sont conservés ${k.retention.telemetry}${NB}jours.`,
        ],
      },
      {
        heading: 'Étapes de configuration dans les rapports',
        paragraphs: [
          `Si les rapports sont activés, Lablo note aussi quelques étapes, chacune une seule fois et avec ce même numéro aléatoire seulement${NB}: le premier démarrage, la première source, la première lecture, un retour une semaine plus tard, le début de l’essai et le verrouillage à sa fin.`,
          `Elles sont conservées ${k.retention.telemetry}${NB}jours comme les autres rapports, et cessent quand vous désactivez les rapports.`,
        ],
      },
      {
        heading: 'Le rapport au soutien',
        paragraphs: [
          `Seulement si vous choisissez «${NB}Envoyer un rapport au soutien${NB}», Lablo envoie le modèle, la langue et le fuseau horaire de votre télé, l’état de l’application, le nombre et la taille de vos sources, les lectures et erreurs récentes, sans ID, sans liens et sans identifiants. Vous obtenez un code de soutien à donner quand vous nous écrivez.`,
          `Le rapport est conservé ${k.retention.report}${NB}jours. Pour limiter les abus, nous gardons un hachage à clé de votre adresse Internet un jour au plus, jamais l’adresse.`,
        ],
      },
      {
        heading: 'Votre dossier de licence',
        paragraphs: [
          'Pour chaque télé, notre serveur de licences conserve un hachage de son ID de licence et d’un secret, qui ne peuvent pas être reliés à sa sauvegarde ni à son ID d’appareil, avec le type de télé, le jour où elle a été vue pour la première fois, ainsi que le jour où son essai a commencé et son pays. Avec lui, votre accord aux conditions (version, langue, date, pays).',
          `Pour chaque code Lablo${NB}: un ID haché, la marque et le modèle de chaque télé, scellés pour que seules les télés du code puissent les lire, quand des télés ont été ajoutées, vues et retirées, les ajouts refusés, un gel et le dernier paiement commencé.`,
        ],
      },
      {
        heading: 'Ce que note chaque vérification de licence',
        paragraphs: [
          `Le numéro de télé affiché dans les Paramètres est le début du hachage de votre dossier de licence${NB}: citez-le au soutien.`,
          'Chaque vérification note sa date, la version de Lablo, le pays de la télé selon son adresse Internet et sa boutique, et si cette adresse est sur une liste de réseaux VPN et centres de données. Seul le dernier état est gardé, jamais l’adresse.',
          `Chaque pays est gardé ${k.retention.country}${NB}jours après la dernière vérification de là, pour repérer une licence dans plusieurs pays. Un blocage ou un gel est gardé avec son motif, un paiement arrêté avec un hachage du reçu, et les codes essayés en vain en dates et comptes.`,
        ],
      },
      {
        heading: 'Vos achats',
        paragraphs: [
          `Pour chaque licence, nous conservons son type, la télé qu’elle couvre si c’est une One, son éventuelle date de fin, la boutique, un hachage du reçu ou de la commande, l’éventuel pays auquel est réservé le code d’une commande sur notre site et la date d’un éventuel remboursement. La boutique traite le paiement${NB}: nous ne conservons aucun nom, carte ni adresse postale, et un courriel seulement si vous en donnez un (ci-dessous).`,
          'Ces dossiers sont conservés tant que Lablo exploite le service de licences, afin qu’un essai ne puisse pas recommencer. Écrivez-nous pour poser une question sur les vôtres.',
        ],
      },
      {
        heading: 'Le prix de vos achats',
        paragraphs: [
          `Nous conservons aussi ce que chaque achat a coûté${NB}: le montant et sa devise, sa valeur en dollars américains et le pays, selon l’adresse Internet (jamais l’adresse elle-même) ou, sur Samsung, selon la boutique. Ils servent à notre comptabilité et à nos déclarations fiscales, à vérifier qu’un paiement est complet, aux totaux quotidiens et à une alerte pour nous, et sont conservés avec le dossier de licence ci-dessus.`,
        ],
      },
      {
        heading: 'Totaux quotidiens',
        paragraphs: [
          `Chaque jour, notre serveur compte aussi des totaux à partir des rapports et des dossiers de licence${NB}: nouvelles télés, télés ayant envoyé des rapports, lectures échouées, plantages, fonctions de la télé, correspondances du guide et étapes de configuration, par type de télé, version ou pays, et achats, cadeaux et remboursements par produit, boutique, pays et devise. Un total ne contient aucun numéro d’installation, télé, code, courriel ni adresse${NB}: il est donc conservé après la suppression des rapports et l’effacement d’un dossier.`,
        ],
      },
      {
        heading: 'Courriels au sujet de votre achat',
        paragraphs: [
          `Si vous donnez un courriel en achetant un code sur notre site Web, nous le conservons avec sa langue. Nous n’y écrivons qu’au sujet de ce code${NB}: le code lui-même, puis de nouveau si vous le demandez par ${LOST}.`,
          'L’adresse va aussi à Paymentwall, pour son propre reçu. La copie de votre code gardée pour ce courriel est chiffrée, et effacée une fois le courriel envoyé. Chaque code que nous créons est aussi gardé chiffré, pour que seule notre équipe d’assistance puisse vous le redonner.',
        ],
      },
      {
        heading: 'Durée de conservation d’un courriel',
        paragraphs: [
          `Jusqu’à ce que le code soit utilisé et son courriel envoyé (nous essayons pendant ${k.buyerMail.codeRetryDays}${NB}jours). Avec un code qu’aucune télé n’a utilisé, au plus ${k.buyerMail.unusedKeptDays}${NB}jours après le paiement.`,
          'Un remboursement supprime aussitôt l’adresse de sa commande, et le lien d’arrêt d’un courriel sur un achat la supprime de tous vos achats. Les nouvelles par courriel sont une liste à part, avec leur propre lien d’arrêt.',
          `Un lien ${LOST} fonctionne une seule fois, pendant ${k.buyerMail.lostLinkHours}${NB}heures.`,
        ],
      },
      {
        heading: 'Nouvelles par courriel',
        paragraphs: [
          `Seulement si vous vous y abonnez sur notre site Web, nous conservons l’adresse courriel que vous donnez, sa langue et les dates de votre abonnement et de votre confirmation${NB}: elle n’est liée à aucune télé, sauvegarde, jumelage ni achat. Rien n’est envoyé avant que vous la confirmiez à partir du courriel que nous vous envoyons, et une adresse non confirmée est supprimée après ${k.confirmHours}${NB}heures.`,
          'Chaque courriel contient un lien pour vous désabonner. L’utiliser supprime aussitôt votre adresse.',
        ],
      },
      {
        heading: 'Vos droits, contact',
        paragraphs: [
          `Vous pouvez supprimer votre sauvegarde dans les Paramètres, désactiver les rapports en tout temps et supprimer une adresse courriel avec le lien d’arrêt de nos courriels. Pour toute question sur vos données ou sur le dossier de votre télé, écrivez à ${k.contact} en citant le numéro de télé affiché dans les Paramètres.`,
        ],
      },
    ],
  };
}

const CHROME: LegalChrome = {
  about: 'À propos de Lablo',
  aboutLine: 'La version, ce qu’est Lablo, les conditions et la confidentialité',
  disclaimer: [
    'Lablo est un lecteur. Il ne fournit aucune chaîne, aucun film ni aucun autre contenu, et il n’est lié à aucun fournisseur.',
    'Pour regarder, ajoutez une liste de lecture ou des identifiants d’un fournisseur que vous avez le droit d’utiliser. Vous êtes responsable de ce que vous ajoutez.',
  ],
  credits: [GEONAMES],
  version: 'Version',
  terms: 'Conditions d’utilisation',
  termsHint: 'Ce que vous pouvez faire ou non avec Lablo',
  privacy: 'Politique de confidentialité',
  privacyHint: 'Ce qui reste sur votre télé, ce qui est envoyé et combien de temps',
  previous: 'Précédent',
  next: 'Suivant',
  close: 'Fermer',
  pageOf: (n, total) => `Page ${n} de ${total}`,
  updated: 'Dernière mise à jour',
  contact: 'Contact',
  colon: `${NB}:`,
};

export function frenchLegal(k: LegalFacts): LegalText {
  return { lang: 'fr', docs: { terms: terms(k), privacy: privacy(k) }, chrome: CHROME };
}
