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
          'En utilisant Lablo, vous acceptez ces conditions. Si vous ne les acceptez pas, veuillez ne pas utiliser l’application.',
        ],
      },
      {
        heading: 'Vos sources',
        paragraphs: [
          'Pour regarder quoi que ce soit, vous ajoutez une liste de lecture (M3U) ou des identifiants (Xtream) d’un fournisseur. Lablo n’en fournit jamais et n’en suggère jamais.',
          'Vous êtes responsable de ce que vous ajoutez, et d’avoir le droit de le regarder là où vous vivez.',
        ],
      },
      {
        heading: 'L’essai gratuit',
        paragraphs: [
          `Chaque télé profite gratuitement de toute l’application pendant ${k.licence.trialDays}${NB}jours dès son premier démarrage, avec un compte à rebours dès le premier jour. Ensuite, regarder exige une licence; les Paramètres, les diagnostics, le soutien et la sauvegarde restent accessibles.`,
          `Là où les paiements ne sont pas encore activés pour la boutique et le pays de votre télé, il n’y a ni compte à rebours ni verrouillage. S’ils le sont plus tard, chaque télé y obtient ${k.licence.trialDays}${NB}jours à partir de ce jour. Une télé qui a refusé l’usage de son ID d’appareil n’a pas d’essai gratuit tant que vous ne l’autorisez pas sur la télé.`,
        ],
      },
      {
        heading: 'Acheter une licence',
        paragraphs: [
          `Une licence est un achat unique${NB}: One, pour une télé, ou Home, pour toutes les télés de votre code Lablo. Là où c’est offert, une One peut passer à Home. La boutique affiche son prix pour votre pays avant que vous payiez. Rien ne se renouvelle automatiquement.`,
          'Vous l’achetez dans la boutique de votre télé (Samsung Checkout sur Samsung, Paymentwall sur LG) ou, là où c’est offert, sur notre site Web par Paymentwall. Un bon que nous remettons aux bêta-testeurs débloque une licence Home.',
          `Sur notre site Web, un courriel facultatif reçoit votre code, et ${LOST} peut le lui renvoyer.`,
        ],
      },
      {
        heading: 'Le prix d’un pays sur notre site Web',
        paragraphs: [
          `Là où notre site Web vend au prix propre à un pays, la page le dit avant que vous payiez${NB}: un code acheté à ce prix ne fonctionne que sur les télés de ce pays.`,
        ],
      },
      {
        heading: 'Vos télés et le transfert d’une licence',
        paragraphs: [
          `Une licence appartient à un code Lablo, qui compte jusqu’à ${k.licence.tvs}${NB}télés. Home les couvre toutes. One couvre la télé qui l’a achetée ou qui a tapé son code; si cette télé quitte le code, la première télé ajoutée qu’aucune licence ne couvre la reprend. Les autres télés gardent leur propre essai gratuit.`,
          `Toute télé du code peut en retirer une autre. Pour transférer une licence à une nouvelle télé, retirez-en une et ajoutez la nouvelle avec le code. Au plus ${k.licence.removals}${NB}télés peuvent être retirées sur toute période de ${k.licence.removalDays}${NB}jours.`,
          `Quiconque a votre code Lablo peut utiliser votre licence et retirer vos télés${NB}: gardez-le pour vous.`,
        ],
      },
      {
        heading: 'Remboursements',
        paragraphs: [
          `Vous pouvez demander un remboursement dans les ${k.licence.refundDays}${NB}jours suivant un achat${NB}: adressez-vous à la boutique où vous l’avez fait, ou écrivez à ${k.contact}. Une fois un achat remboursé, sa licence ne compte plus sur vos télés. Une mise à niveau ne compte que tant que la licence One qu’elle a mise à niveau compte${NB}: rembourser cette One met aussi fin à la mise à niveau.`,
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
          'Pour respecter une ordonnance d’un tribunal ou un avis valide, nous pouvons désactiver à distance une fonction de Lablo ou bloquer l’adresse d’une source, pour tous ou pour un seul pays.',
        ],
      },
      {
        heading: 'Avis de violation',
        paragraphs: [
          `Si vous croyez qu’une utilisation de Lablo porte atteinte à vos droits, écrivez à ${k.contact} en précisant ce qui est violé, où, et comment vous joindre.`,
          'Le nom de notre mandataire désigné pour ces avis sera ajouté ici avant le lancement.',
        ],
      },
      {
        heading: 'Aucune garantie, limites, contact',
        paragraphs: [
          'Lablo est fourni tel quel et selon sa disponibilité, sans promesse qu’il fonctionne avec votre fournisseur ni qu’il soit sans panne. Dans la mesure permise par la loi, nous ne sommes pas responsables des pertes liées à son utilisation ou à ce que vous regardez.',
          `Ces conditions peuvent changer; la date figure sur la page Web. La loi applicable et le tribunal compétent seront précisés dans le texte final. Questions${NB}: ${k.contact}.`,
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
          'Vos listes de lecture, identifiants, favoris et ce que vous regardez restent sur votre télé. Nous n’avons aucun compte à votre nom, aucune publicité et aucun suivi de ce que vous regardez.',
          `Quelques éléments facultatifs quittent votre télé${NB}: une sauvegarde chiffrée, la synchronisation entre vos télés, le jumelage ou la télécommande d’un téléphone, et des rapports d’utilisation anonymes. Un essai ou une licence a aussi un dossier sur notre serveur de licences, sans nom ni carte, et un courriel seulement si vous en donnez un. Cette page indique ce que chacun envoie et combien de temps il est conservé.`,
        ],
      },
      {
        heading: 'Vos sources',
        paragraphs: [
          'Les liens et identifiants que vous ajoutez sont conservés sur votre télé. Lablo communique avec votre fournisseur depuis la télé elle-même; nos serveurs ne contactent jamais votre fournisseur et ne voient jamais vos flux.',
          'Un lien ou des identifiants ne quittent la télé que dans une sauvegarde, une synchronisation entre vos télés ou un jumelage de téléphone, et seulement chiffrés (voir ci-dessous).',
        ],
      },
      {
        heading: 'L’ID de la télé et votre sauvegarde',
        paragraphs: [
          'Avec votre consentement, Lablo utilise l’ID d’appareil de cette télé pour trouver et chiffrer une sauvegarde de vos sources et de vos favoris, pour les retrouver après une mise à jour ou une réinitialisation, et pour créer l’ID de licence de la télé. L’ID lui-même ne quitte jamais votre télé.',
          `La sauvegarde est chiffrée sur la télé avant l’envoi; nous ne pouvons donc pas la lire. Elle est conservée sous un ID qui ne peut pas être relié à vous, et supprimée après ${k.retention.backup}${NB}jours sans mise à jour. Vous pouvez la désactiver, ou en exclure vos identifiants, dans les Paramètres.`,
        ],
      },
      {
        heading: 'La synchronisation entre vos télés',
        paragraphs: [
          `Seules les télés qui partagent un code Lablo se synchronisent. Vos favoris, listes de chaînes, ce que vous avez regardé, paramètres, paramètres parentaux, sources (identifiants compris) et profils sont chiffrés sur la télé avec une clé tirée du code Lablo${NB}: nous ne pouvons donc pas les lire.`,
          `Les choix propres à chaque télé, comme sa langue, ses rapports et son lecteur, ne sont jamais synchronisés. Les copies d’un code sans mise à jour pendant ${k.retention.sync}${NB}jours sont supprimées.`,
        ],
      },
      {
        heading: 'Le jumelage de votre téléphone',
        paragraphs: [
          `Quand vous ajoutez une source depuis votre téléphone, la télé affiche un code court et un lien. Ce que vous tapez sur le téléphone est chiffré pour votre télé seulement${NB}: le serveur transmet un message qu’il ne peut pas lire.`,
          `Un jumelage est supprimé après une heure, et un fichier envoyé depuis le téléphone, après 24${NB}heures.`,
        ],
      },
      {
        heading: 'La télécommande par téléphone',
        paragraphs: [
          `Ce qui passe entre votre téléphone et votre télé est chiffré de bout en bout. Notre relais le transmet et ne conserve rien${NB}: une session n’existe qu’en mémoire et prend fin après ${k.room.hours}${NB}heures, ou après ${k.room.idleMinutes}${NB}minutes sans personne de connecté.`,
          'Votre téléphone conserve la clé de votre télé dans son propre navigateur.',
        ],
      },
      {
        heading: 'Rapports d’utilisation et de plantage',
        paragraphs: [
          `Lablo peut envoyer des rapports anonymes${NB}: la version de l’application et le type de télé, la fréquence à laquelle la lecture démarre, s’interrompt ou échoue (en nombres approximatifs) et le type d’erreur. Ils ne contiennent jamais vos liens, vos identifiants ni les noms des chaînes, et utilisent un numéro d’installation aléatoire qui change après un effacement.`,
          `Ils sont conservés ${k.retention.telemetry}${NB}jours. Vous pouvez les désactiver dans les Paramètres.`,
        ],
      },
      {
        heading: 'Étapes de configuration dans les rapports',
        paragraphs: [
          `Si les rapports sont activés, Lablo note aussi quelques étapes, chacune une fois par installation et avec le seul numéro d’installation aléatoire${NB}: le premier démarrage, la première source, la première lecture, un retour une semaine plus tard, le début de l’essai et le verrouillage à sa fin.`,
          `Elles sont conservées ${k.retention.telemetry}${NB}jours comme les autres rapports, et cessent quand vous désactivez les rapports.`,
        ],
      },
      {
        heading: 'Le rapport au soutien',
        paragraphs: [
          `Seulement si vous choisissez «${NB}Envoyer un rapport au soutien${NB}», Lablo envoie le modèle de votre télé, l’état de l’application et les erreurs récentes, sans ID, sans liens et sans identifiants. Vous obtenez un code de soutien à donner quand vous nous écrivez.`,
          `Le rapport est conservé ${k.retention.report}${NB}jours. Votre adresse Internet sert à limiter les abus et n’est pas enregistrée.`,
        ],
      },
      {
        heading: 'Votre dossier de licence',
        paragraphs: [
          'Pour chaque télé, notre serveur de licences conserve un hachage de son ID de licence et d’un secret, qui ne peuvent pas être reliés à sa sauvegarde ni à son ID d’appareil, avec le type de télé, le jour où elle a été vue pour la première fois, ainsi que le jour où son essai a commencé et son pays.',
          `Pour chaque code Lablo${NB}: un ID haché, la marque et le modèle de chaque télé, scellés pour que seules les télés du code puissent les lire, et le moment où des télés ont été retirées.`,
        ],
      },
      {
        heading: 'Ce que note chaque vérification de licence',
        paragraphs: [
          `L’ID de télé affiché dans les Paramètres est le début du hachage de votre dossier de licence${NB}: citez-le au soutien.`,
          'Chaque vérification note sa date, la version de l’application, le pays de la télé selon son adresse Internet et selon sa boutique, et si cette adresse est sur une liste de réseaux VPN et de centres de données. Seule la dernière valeur est gardée, jamais l’adresse.',
          `Chaque pays d’où la télé a vérifié est gardé ${k.retention.country}${NB}jours après la dernière vérification de là, pour repérer une licence utilisée dans plusieurs pays. Des blocages, gels et codes essayés en vain, nous ne gardons que dates et comptes.`,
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
          `Quand la boutique nous l’indique, nous conservons aussi ce que chaque achat a coûté${NB}: le montant et sa devise, sa valeur en dollars américains et le pays d’où il a été fait, déduit de l’adresse internet (jamais l’adresse elle-même). Ils ne servent qu’à notre comptabilité et à nos déclarations fiscales, et sont conservés avec le dossier de licence ci-dessus.`,
        ],
      },
      {
        heading: 'Totaux quotidiens',
        paragraphs: [
          `Chaque jour, notre serveur compte aussi des totaux à partir des rapports et des dossiers de licence${NB}: combien de télés de chaque type, version et pays ont commencé un essai, envoyé des rapports ou échoué à lire, et combien d’achats et de remboursements il y a eu par produit, boutique, pays et devise. Un total ne contient aucun numéro d’installation, télé, code, courriel ni adresse${NB}: il est donc conservé après la suppression des rapports et l’effacement d’un dossier.`,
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
          'Un remboursement supprime aussitôt l’adresse de sa commande, et le lien d’arrêt de chaque courriel la supprime aussitôt partout où nous la conservons.',
          `Un lien ${LOST} fonctionne une seule fois, pendant ${k.buyerMail.lostLinkMinutes}${NB}minutes.`,
        ],
      },
      {
        heading: 'Nouvelles par courriel',
        paragraphs: [
          `Seulement si vous vous y abonnez sur notre site Web, nous conservons l’adresse courriel que vous donnez et rien d’autre à votre sujet${NB}: elle n’est liée à aucune télé, sauvegarde, jumelage ni achat. Rien n’est envoyé avant que vous la confirmiez à partir du courriel que nous vous envoyons, et une adresse non confirmée est supprimée après ${k.confirmHours}${NB}heures.`,
          'Chaque courriel contient un lien pour vous désabonner. L’utiliser supprime aussitôt votre adresse.',
        ],
      },
      {
        heading: 'Vos droits, contact',
        paragraphs: [
          `Vous pouvez supprimer votre sauvegarde dans les Paramètres, désactiver les rapports en tout temps et supprimer une adresse courriel avec le lien d’arrêt de nos courriels. Nous n’avons aucun compte à votre nom, donc la plupart des demandes ne nécessitent rien de notre part. Pour toute question sur vos données, écrivez à ${k.contact}.`,
          'Le conseiller juridique ajoutera avant le lancement les fondements juridiques et les droits prévus par les lois des pays où Lablo est offert.',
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
