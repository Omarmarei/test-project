import type { HelpBlock, HelpNames, HelpTopicTexts } from '../settings/help-text';

/**
 * Settings › "Help"'s French words (Canadian French, RELAY step 84e1). They ride fr.js: ./fr.ts
 * re-exports them and ./language-files.ts keeps them in `HELP` (./loaded.ts) with the catalog.
 * The blocks are English's (./help-en.ts), in the same order; the screen's words come from ./fr.ts
 * (and the names a line quotes from the catalog itself, `HelpNames`). Formal "vous"; OQLF
 * typography: « » with U+00A0 inside, U+00A0 before a colon. Codes are never translated; Info,
 * Prev, Guide, Audio, Subtitles and CH+/CH− stay as the remote prints them, as in Arabic.
 *
 * A draft for a native reviewer (step 84h), as ./fr.ts is: the release build refuses it while
 * `CATALOG_DRAFT` is true (tools/build/src/catalog-gate.ts). The reviewer's pass sets it to false.
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread. Imports only types.
 */
export const CATALOG_DRAFT = true;

/** U+00A0, the no-break space inside « » and before a colon, as `${NB}` in a template (lint refuses it raw there; plain strings carry it raw). */
const NB = String.fromCharCode(0xa0);

function p(text: string): HelpBlock {
  return { kind: 'p', text };
}

function code(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: true };
}

function key(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: false };
}

export function frenchHelp(n: HelpNames): HelpTopicTexts {
  return {
    add: {
      title: 'Ajouter une liste ou des identifiants',
      hint: 'Lien ou identifiants du fournisseur, depuis votre téléphone',
      blocks: [
        p(`Ouvrez les Paramètres, puis «${NB}${n.sources}${NB}». Choisissez «${NB}${n.addPhone}${NB}», ouvrez sur votre téléphone la page indiquée à l’écran, puis entrez-y le lien de votre liste de lecture ou les identifiants de votre fournisseur. Choisissez ensuite «${NB}${n.add}${NB}» sur la télé.`),
        p('Votre fournisseur vous donne soit un lien de liste de lecture (M3U), soit une adresse de serveur avec un nom d’utilisateur et un mot de passe (Xtream). Lablo ne fournit aucune chaîne.'),
        p(`Pour modifier des identifiants plus tard, ouvrez «${NB}${n.sources}${NB}» et choisissez la source.`),
      ],
    },
    play: {
      title: 'Une chaîne ne fonctionne pas',
      hint: 'Ce que signifie le message à l’écran',
      blocks: [
        p('Quand la lecture d’une chaîne échoue, un encadré indique la cause et affiche un code. Il y a quatre causes possibles :'),
        key('Internet', 'Votre télé n’est pas connectée ou le réseau est en panne.'),
        key('Fournisseur', 'Le serveur de votre fournisseur ou votre compte.'),
        key('Télé', 'Cette télé ne peut pas lire ce type de flux.'),
        key('Application', 'Un problème dans Lablo lui-même.'),
        p(`«${NB}${n.connection}${NB}», dans les Paramètres, vous indique laquelle. «${NB}Codes d’erreur${NB}», le dernier sujet de l’Aide, explique chaque code.`),
      ],
    },
    features: {
      title: 'Ce que Lablo peut faire',
      hint: 'Et où trouver chaque chose',
      blocks: [
        p('Dans les Paramètres :'),
        key(n.follows, 'Les émissions à venir qui correspondent à une équipe, à une émission ou à des mots, avec des rappels.'),
        key(n.prayer, 'Pour votre ville, avec les alertes, la date hégirienne et les comptes à rebours du Ramadan.'),
        key(n.profiles, 'Des favoris pour chaque personne, et un profil enfant.'),
        key(n.channels, 'Renommer, renuméroter ou masquer des chaînes.'),
        key(n.appearance, 'Thèmes, texte agrandi, liste compacte et grille de chaînes.'),
        key(n.player, 'Langues du son et des sous-titres, image et minuterie de veille.'),
        key(n.backup, 'Une fois activée, ramène vos favoris et vos paramètres après une réinstallation.'),
        p('Au-dessus de la liste des chaînes, et dans le guide horaire :'),
        key(n.home, 'Ce que vous regardiez et ce qui s’en vient. Depuis Films, Séries ou Recherche ouverts là, Retour ramène à l’accueil.'),
        key(n.search, 'Les chaînes, les films et les séries ensemble, en lettres arabes ou latines.'),
        key(n.remind, `Sur une émission à venir, dans le guide. «${NB}${n.reminders}${NB}», dans les Paramètres, montre les vôtres.`),
      ],
    },
    phone: {
      title: 'Utiliser votre téléphone avec la télé',
      hint: 'Comme télécommande, clavier ou téléphone de confiance',
      blocks: [
        p(`Ouvrez «${NB}${n.remote}${NB}» dans les Paramètres, ou appuyez sur Jaune dans la liste des chaînes. Balayez le code à l’écran avec l’appareil photo de votre téléphone.`),
        p('Votre téléphone devient alors une télécommande, et un clavier quand la télé demande du texte.'),
        p('Un téléphone peut aussi demander à rester pour vous aider, depuis la même page. Si vous l’autorisez sur la télé, il peut ajouter une source et modifier les favoris, les groupes, les chaînes et certains paramètres de n’importe où pendant que Lablo est ouvert, mais jamais le contrôle parental. La télé vous demande avant d’ajouter une source venue d’un de ces téléphones.'),
        p(`«${NB}${n.phones}${NB}», dans les Paramètres, montre ces téléphones. Appuyez sur OK sur l’un d’eux pour le retirer.`),
      ],
    },
    family: {
      title: 'Profils, enfants et NIP',
      hint: 'Les favoris de chacun, et ce que voient les enfants',
      blocks: [
        p(`Ouvrez «${NB}${n.profiles}${NB}» dans les Paramètres pour ajouter un profil. Chacun a ses propres favoris, listes et points de reprise.`),
        p('Faites d’un profil un profil enfant, puis choisissez les listes et les groupes permis. Les enfants ne voient rien d’autre.'),
        p(`«${NB}${n.watching}${NB}», dans les Paramètres, passe à un autre profil.`),
        p(`«${NB}${n.parental}${NB}», dans les Paramètres, crée un NIP. Les groupes verrouillés restent cachés tant que vous ne l’entrez pas. Si vous oubliez le NIP, créez-en un nouveau au même endroit avec les identifiants d’une de vos sources.`),
      ],
    },
    prayer: {
      title: 'Les heures de prière sur la télé',
      hint: 'Votre ville, les alertes, la date hégirienne et le Ramadan',
      blocks: [
        p(`Ouvrez «${NB}${n.prayer}${NB}» dans les Paramètres et choisissez votre ville. La prochaine prière s’affiche ensuite près de l’horloge.`),
        p('Appuyez sur OK sur une prière pour ajuster son heure selon votre mosquée locale et pour choisir son alerte : un avis, une pause ou le son coupé.'),
        p('La date hégirienne peut aussi s’afficher près de l’horloge. Décalez-la d’un jour si votre pays commence le mois plus tôt ou plus tard. Pendant le Ramadan, le temps restant avant l’Iftar ou le Souhour s’y affiche.'),
      ],
    },
    licence: {
      title: 'Votre licence',
      hint: 'L’essai gratuit, One ou Home, et vos autres télés',
      blocks: [
        p('L’essai gratuit donne accès à tout Lablo, et les jours restants s’affichent à l’écran. À la fin, Lablo se verrouille jusqu’à ce que la télé ait une licence. Vos sources, favoris et paramètres restent sur la télé.'),
        p('Une Licence One couvre une télé. Une Licence Home couvre toutes vos télés, jusqu’à 5. Vous payez une seule fois, et chacune fonctionne aussi longtemps que nous proposons Lablo pour votre télé. La télé a besoin d’Internet au moins une fois tous les 60 jours.'),
        p(`Pour ajouter une télé à une Licence Home, choisissez «${NB}J’ai déjà une licence${NB}» sur la nouvelle télé. Ensuite, sur une télé qui a la licence, ouvrez «${NB}${n.licence}${NB}» dans les Paramètres, choisissez «${NB}Ajouter une télé${NB}» et entrez le code de liaison qu’affiche la nouvelle télé.`),
        p('Pour déplacer une licence vers une autre télé, retirez d’abord l’ancienne dans « Vos télés », sur la même page. Une Licence One passe alors à la télé sans licence qui est sur votre code Lablo depuis le plus longtemps.'),
        p(`Si vous changez d’avis, l’Égypte vous donne 14 jours pour demander un remboursement, le Qatar 3 si la licence n’a pas été utilisée, et l’Arabie saoudite 7 pour un achat fait à partir du 26 mai 2027. Pendant ces jours, «${NB}Demander un remboursement${NB}» se trouve dans «${NB}${n.licence}${NB}», dans les Paramètres, sur la télé qui l’a achetée. Pour le reste, écrivez au soutien${NB}: l’adresse est dans «${NB}Joindre le soutien${NB}», dans l’Aide.`),
      ],
    },
    keys: {
      title: 'Touches de la télécommande',
      hint: 'Touches de couleur, de chaîne et les autres',
      blocks: [
        key('OK', 'Choisir. Sur une chaîne : afficher la barre d’info.'),
        key('Retour', 'Revenir à l’écran précédent. Sur une chaîne : masquer la barre d’info, puis fermer la chaîne.'),
        key('Haut, Bas, CH+, CH−', 'Sur une chaîne : la chaîne suivante et la précédente.'),
        key('0–9', 'Entrez un numéro de chaîne, puis appuyez sur OK.'),
        key('Info', 'Afficher ou masquer la barre d’info.'),
        key('Lecture/Pause', 'Sur une chaîne : mettre en pause, puis reprendre. Sur une chaîne marquée Revoir, OK sur la ligne de temps de la barre d’info fait de même.'),
        key('Gauche', 'Sur une chaîne marquée Revoir : une minute en arrière, barre d’info masquée ou sur sa ligne de temps.'),
        key('Jaune, Prev', 'Sur une chaîne, revenir à la dernière chaîne regardée.'),
        key('Jaune', 'Dans la liste des chaînes, la télécommande par téléphone.'),
        key('Rouge', 'Les favoris de la chaîne.'),
        key('Vert, Guide', 'Le guide horaire.'),
        key('Bleu', 'La recherche, dans la liste des chaînes.'),
        key('Audio, Subtitles', 'Les options audio et de sous-titres.'),
      ],
    },
    support: {
      title: 'Joindre le soutien',
      hint: 'L’adresse et votre code de soutien',
      blocks: [
        p('Dites-nous ce qui se passe, sur quelle chaîne, et ce qu’affiche l’écran.'),
        { kind: 'mail', text: 'Écrivez-nous à' },
        p(`Choisissez d’abord «${NB}${n.report}${NB}». Ce bouton envoie le modèle et les réglages de votre télé, l’état de l’application, les lectures et les erreurs récentes, jamais vos liens ni vos identifiants, et affiche un code de soutien. Donnez-nous ce code avec votre question.`),
        { kind: 'code', text: 'Votre code de soutien', none: 'Aucun code pour l’instant.' },
      ],
    },
    codes: {
      title: 'Codes d’erreur',
      hint: 'PRV-AUTH, NET-OFFLINE et les autres',
      blocks: [
        code('PRV-AUTH', 'Le fournisseur a refusé les identifiants. Vérifiez le nom d’utilisateur et le mot de passe.'),
        code('PRV-EXPIRED', 'L’abonnement a pris fin. Communiquez avec votre fournisseur.'),
        code('PRV-BLOCKED', 'Le fournisseur a bloqué le compte.'),
        code('PRV-MAX-CONNECTIONS', 'Le compte est déjà utilisé sur le nombre maximal d’écrans permis.'),
        code('PRV-HTTP', 'Le serveur a répondu par une erreur. Un nombre après le code donne sa réponse : 404, la chaîne n’existe plus; 5xx, le serveur a un problème.'),
        code('PRV-UNREACHABLE', 'Le serveur du fournisseur n’a pas répondu.'),
        code('PRV-TIMEOUT', 'Le serveur a mis trop de temps à répondre.'),
        code('PRV-STALLED', 'L’image s’est arrêtée et n’est pas revenue.'),
        code('PRV-BAD-STREAM', 'Le flux est endommagé, ou ce n’est pas une vidéo.'),
        code('NET-OFFLINE', 'La télé n’a aucune connexion Internet.'),
        code('TV-UNSUPPORTED', 'Cette télé ne peut pas lire ce format.'),
        code('APP-ERROR', 'Un problème dans Lablo. Envoyez un rapport au soutien.'),
        code('CFG-BLOCKLIST', 'Ce lien figure sur une liste d’adresses que Lablo n’ouvre pas.'),
      ],
    },
  };
}
