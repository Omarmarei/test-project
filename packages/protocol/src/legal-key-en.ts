/**
 * The ten key points of the terms in English: the TV shows them before "I agree", and the terms' page
 * at its top. Written from the facts, as the terms are (./legal-common.ts, `LegalKeys`). A draft,
 * as they are.
 */
import type { LegalFacts, LegalKeys } from './legal-common';

export function englishKeys(k: LegalFacts): LegalKeys {
  return {
    points: [
      'Lablo is a player. It comes with no channels, films or lists, and we help nobody to find any.',
      'You choose your own Sources, and you are responsible for having the right to use them.',
      `The Trial is ${k.licence.trialDays} days, once for each Device, with no card. It needs a number made from the Device's ID, which we ask for first. Without it there is no Trial. After the Trial, or without one, Lablo locks until you buy a Licence.`,
      `You buy a Licence, not ownership. One is for ${k.licence.oneTvs} Device, Home for up to ${k.licence.tvs} Devices. You pay once, and nothing renews. It works for as long as we offer Lablo for your Device. We may stop one day, we name no date, and the Licence ends then.`,
      `A Device with a Licence that has had no internet for ${k.licence.offlineDays} days locks until it reaches our server again.`,
      'If you change your mind:',
      `If Lablo is faulty, you have the warranty that the law gives you. Beyond it, we give no other warranty, and our liability is limited: the most that we pay is what you paid or ${k.liabilityUsd} US dollars, whichever is higher, as far as the law allows.`,
      'We can block a Source, a function, a Device or the whole app from afar: after a notice or an order, when we know that a Source infringes, for security, or for Misuse. The Device tells you why, unless the law forbids it.',
      '',
      'Lablo contacts our server to fetch its settings and to run the Trial or the Licence. Backup, sync and usage reports run only if you say yes to each. Agreeing here is no yes to any of them.',
    ],
    refunds: {
      EG: `Egypt: ${k.refunds.EG.days} days, used or not.`,
      QA: `Qatar: ${k.refunds.QA.days} days, if the Licence was not used.`,
      SA: `Saudi Arabia, from 26 May 2027: ${k.refunds.SA.days} days, used or not.`,
      none: 'Every other Open Country, and Saudi Arabia before that day: we do not pay back for a change of mind. If Lablo is faulty, see point 7.',
    },
    law: {
      egypt: 'The law of Egypt applies, and the courts of Cairo decide.',
      saudi: 'In Saudi Arabia, the law and the courts of Saudi Arabia apply.',
      saudiAlone: 'The law and the courts of Saudi Arabia apply.',
      california: 'A Consumer in California may have a claim that arose there decided there.',
    },
  };
}
