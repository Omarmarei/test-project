/**
 * The ten key points of the terms in Spanish (./legal-key-en.ts says what they are for): the same
 * points, in the same order, with the same numbers.
 */
import type { LegalFacts, LegalKeys } from './legal-common';

export function spanishKeys(k: LegalFacts): LegalKeys {
  return {
    points: [
      'Lablo es un reproductor. Viene sin canales, películas ni listas, y no ayudamos a nadie a encontrarlos.',
      'Usted elige sus propias Fuentes, y es responsable de tener el derecho de usarlas.',
      `La Prueba dura ${k.licence.trialDays} días, una sola vez por Dispositivo, sin tarjeta. Necesita un número creado a partir del identificador del Dispositivo, que pedimos primero. Sin él no hay Prueba. Después de la Prueba, o sin ella, Lablo se bloquea hasta que compre una Licencia.`,
      `Usted compra una Licencia, no la propiedad. One es para ${k.licence.oneTvs} Dispositivo, Home para hasta ${k.licence.tvs} Dispositivos. Paga una vez, y nada se renueva. Funciona mientras ofrezcamos Lablo para su Dispositivo. Podemos dejar de hacerlo algún día, no damos ninguna fecha, y la Licencia termina entonces.`,
      `Un Dispositivo con Licencia que ha estado ${k.licence.offlineDays} días sin Internet se bloquea hasta que vuelva a conectar con nuestro servidor.`,
      'Si cambia de opinión:',
      `Si Lablo tiene un defecto, usted tiene la garantía que le da la ley. Más allá de ella no damos ninguna otra garantía, y nuestra responsabilidad es limitada: lo máximo que pagamos es lo que usted pagó o ${k.liabilityUsd} dólares estadounidenses, lo que sea mayor, hasta donde la ley lo permita.`,
      'Podemos bloquear a distancia una Fuente, una función, un Dispositivo o toda la aplicación: después de un aviso o una orden, cuando sabemos que una Fuente infringe derechos, por seguridad o por Uso indebido. El Dispositivo le dice por qué, salvo que la ley lo prohíba.',
      '',
      'Lablo se conecta con nuestro servidor para obtener su configuración y para gestionar la Prueba o la Licencia. La copia de seguridad, la sincronización y los informes de uso solo funcionan si dice que sí a cada uno. Aceptar aquí no es un sí a ninguno de ellos.',
    ],
    refunds: {
      EG: `Egipto: ${k.refunds.EG.days} días, usada o no.`,
      QA: `Catar: ${k.refunds.QA.days} días, si la Licencia no se ha usado.`,
      SA: `Arabia Saudita, desde el 26 de mayo de 2027: ${k.refunds.SA.days} días, usada o no.`,
      none: 'Cualquier otro País abierto, y Arabia Saudita antes de ese día: no devolvemos el dinero por un cambio de opinión. Si Lablo tiene un defecto, vea el punto 7.',
    },
    law: {
      egypt: 'Se aplica la ley de Egipto, y deciden los tribunales de El Cairo.',
      saudi: 'En Arabia Saudita se aplican la ley y los tribunales de Arabia Saudita.',
      saudiAlone: 'Se aplican la ley y los tribunales de Arabia Saudita.',
      california: 'Un Consumidor en California puede pedir que una reclamación surgida allí se decida allí.',
    },
  };
}
