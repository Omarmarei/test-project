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
        p(`Ouvrez les Paramètres, puis «${NB}${n.sources}${NB}». Choisissez «${NB}${n.addPhone}${NB}», ouvrez sur votre téléphone la page indiquée à l’écran, puis entrez-y le lien de votre liste de lecture ou les identifiants de votre fournisseur.`),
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
        p(`«${NB}${n.connection}${NB}», dans les Paramètres, vous indique laquelle.`),
      ],
    },
    account: {
      title: 'Codes : votre compte',
      hint: 'PRV-AUTH, PRV-EXPIRED et deux autres',
      blocks: [
        code('PRV-AUTH', 'Le fournisseur a refusé les identifiants. Vérifiez le nom d’utilisateur et le mot de passe.'),
        code('PRV-EXPIRED', 'L’abonnement a pris fin. Communiquez avec votre fournisseur.'),
        code('PRV-BLOCKED', 'Le fournisseur a bloqué le compte.'),
        code('PRV-MAX-CONNECTIONS', 'Le compte est déjà utilisé sur le nombre maximal d’écrans permis.'),
      ],
    },
    stream: {
      title: 'Codes : le flux',
      hint: 'PRV-HTTP, PRV-TIMEOUT et trois autres',
      blocks: [
        code('PRV-HTTP', 'Le serveur a répondu par une erreur. Un nombre après le code donne sa réponse : 404, la chaîne n’existe plus; 5xx, le serveur a un problème.'),
        code('PRV-UNREACHABLE', 'Le serveur du fournisseur n’a pas répondu.'),
        code('PRV-TIMEOUT', 'Le serveur a mis trop de temps à répondre.'),
        code('PRV-STALLED', 'L’image s’est arrêtée et n’est pas revenue.'),
        code('PRV-BAD-STREAM', 'Le flux est endommagé, ou ce n’est pas une vidéo.'),
      ],
    },
    other: {
      title: 'Codes : la télé, Internet, l’application',
      hint: 'NET-OFFLINE, TV-UNSUPPORTED et APP-ERROR',
      blocks: [
        code('NET-OFFLINE', 'La télé n’a aucune connexion Internet.'),
        code('TV-UNSUPPORTED', 'Cette télé ne peut pas lire ce format.'),
        code('APP-ERROR', 'Un problème dans Lablo. Envoyez un rapport au soutien.'),
        code('CFG-BLOCKLIST', 'Ce lien figure sur une liste d’adresses que Lablo n’ouvre pas.'),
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
        p(`Choisissez d’abord «${NB}${n.report}${NB}» dans les Paramètres. Cette option envoie le modèle de votre télé, l’état de l’application et les erreurs récentes, jamais vos liens ni vos identifiants, et affiche un code de soutien. Donnez-nous ce code avec votre question.`),
        { kind: 'code', text: 'Votre code de soutien', none: 'Aucun code pour l’instant.' },
      ],
    },
  };
}
