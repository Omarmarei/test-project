import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';

/**
 * The terms of use and the privacy policy in Spanish, with the words around them (RELAY step 84e3):
 * US Latin American Spanish, as the TV's and the website's catalogs (formal "usted"; televisor,
 * credenciales, vincular, “ ” quotes), a draft for counsel and the native reviewer (step 84h) like
 * the others. ./legal.ts puts it together with the other languages for the web app. On the TV it
 * rides es.js: apps/tv/src/i18n/es.ts re-exports it and its loader keeps it in `LEGAL` as the
 * catalog arrives, so settings.js holds none of it. The shape, the facts and the draft's flag are
 * ./legal-common.ts's; the English has the same sections (legal.test.ts).
 *
 * Imports only types: a module that two of the TV's lazy files import would become a file of its
 * own. Plain words only, no markup.
 */

/**
 * GeoNames' credit (RELAY step 69c2): the city list for prayer times (cities.js) is GeoNames' data
 * under CC BY 4.0, whose §3(a)(1) asks for the source, the licence and its address, a note that it
 * was changed, and its disclaimer. On About's info page and in the terms' last section.
 */
const GEONAMES = 'Nombres y coordenadas de ciudades: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtrados y modificados por Lablo; se ofrecen tal como están.';

function terms(k: LegalFacts): LegalDoc {
  return {
    title: 'Términos de uso',
    sections: [
      {
        heading: 'Qué es Lablo',
        paragraphs: [
          'Lablo es un reproductor multimedia para su televisor. No ofrece canales, películas, series, música ni ningún otro contenido, y no está vinculado a ningún proveedor de contenido, revendedor ni panel de suscripciones.',
          'Al usar Lablo, usted acepta estos términos. Si no los acepta, por favor no use la aplicación.',
        ],
      },
      {
        heading: 'Sus fuentes',
        paragraphs: [
          'Para ver cualquier cosa, usted agrega una lista de reproducción (M3U) o credenciales (Xtream) de un proveedor. Lablo nunca le proporciona uno ni le sugiere uno.',
          'Usted es responsable de lo que agrega y de tener el derecho de verlo donde vive.',
        ],
      },
      {
        heading: 'Lo que no debe hacer',
        paragraphs: [
          'No use Lablo para ver, copiar o compartir contenido que no tiene derecho a usar, ni para eludir una protección que tenga.',
          'No use Lablo para atacar, sobrecargar o sondear nuestros servidores, y no revenda la aplicación ni sus servicios de copia de seguridad y vinculación.',
        ],
      },
      {
        heading: 'Nuestros servidores',
        paragraphs: [
          'La copia de seguridad, la vinculación de un teléfono, los informes de uso y el informe a soporte son servicios opcionales. Podemos cambiarlos, limitarlos o suspenderlos.',
          'Para cumplir una orden judicial o un aviso válido, podemos desactivar a distancia una función de Lablo o bloquear la dirección de una fuente, para todos o para un solo país.',
        ],
      },
      {
        heading: 'Avisos de infracción',
        paragraphs: [
          `Si cree que algo se está usando con Lablo de una forma que infringe sus derechos, escriba a ${k.contact} e indique qué se infringe, dónde y cómo contactarlo.`,
          'El nombre de nuestro agente designado para estos avisos se agregará aquí antes del lanzamiento.',
        ],
      },
      {
        heading: 'Sin garantía, límites, contacto',
        paragraphs: [
          'Lablo se ofrece tal como está y según su disponibilidad, sin costo, sin ninguna promesa de que funcione con su proveedor o de que nunca falle. En la medida en que la ley lo permita, no somos responsables de pérdidas derivadas de su uso ni de lo que usted vea con él.',
          `Podemos actualizar estos términos; la fecha aparece en la página web. La ley aplicable y el tribunal competente se indicarán en el texto final. Preguntas: ${k.contact}.`,
          GEONAMES,
        ],
      },
    ],
  };
}

function privacy(k: LegalFacts): LegalDoc {
  return {
    title: 'Política de privacidad',
    sections: [
      {
        heading: 'En resumen',
        paragraphs: [
          'Sus listas de reproducción, credenciales, favoritos y lo que ve se quedan en su televisor. No tenemos ninguna cuenta suya, ni publicidad, ni seguimiento de lo que ve.',
          'Tres cosas opcionales salen de su televisor: una copia de seguridad cifrada, la vinculación de un teléfono e informes de uso anónimos. Puede desactivar cada una. Esta página explica qué envía cada una y por cuánto tiempo se conserva.',
        ],
      },
      {
        heading: 'Sus fuentes',
        paragraphs: [
          'Los enlaces y credenciales que agrega se guardan en su televisor. Lablo se conecta con su proveedor desde el propio televisor; nuestros servidores nunca se conectan con su proveedor y nunca ven sus transmisiones.',
          'Un enlace o unas credenciales solo salen del televisor dentro de una copia de seguridad o de una vinculación de teléfono, y siempre cifrados (vea más abajo).',
        ],
      },
      {
        heading: 'El ID del televisor y su copia de seguridad',
        paragraphs: [
          'Con su consentimiento en el primer inicio, Lablo usa el ID de dispositivo de este televisor para encontrar y cifrar una copia de seguridad de sus fuentes y favoritos, para que vuelvan después de una actualización o un restablecimiento. El ID en sí nunca sale de su televisor.',
          `La copia se cifra en el televisor antes de enviarse, así que no podemos leerla. Se guarda con un ID que no puede vincularse con usted y se elimina tras ${k.retention.backup} días sin actualizarse. Puede desactivarla, o excluir sus credenciales, en Configuración.`,
        ],
      },
      {
        heading: 'La vinculación de su teléfono',
        paragraphs: [
          'Cuando agrega una fuente desde su teléfono, el televisor muestra un código corto y un enlace. Lo que escribe en el teléfono se cifra solo para su televisor, así que el servidor transmite un mensaje que no puede leer.',
          'Una vinculación se elimina después de una hora, y un archivo que envíe desde el teléfono, después de 24 horas.',
        ],
      },
      {
        heading: 'Informes de uso y de fallos',
        paragraphs: [
          'Lablo puede enviar informes anónimos: la versión de la aplicación y el tipo de televisor, con qué frecuencia la reproducción empieza, se detiene o falla (en cifras aproximadas) y el tipo de error. Nunca contienen sus enlaces, credenciales ni nombres de canales, y usan un número de instalación aleatorio que cambia después de un borrado.',
          `Se conservan ${k.retention.telemetry} días. Puede desactivarlos en Configuración.`,
        ],
      },
      {
        heading: 'El informe a soporte',
        paragraphs: [
          'Solo cuando elige “Enviar un informe a soporte”, Lablo envía el modelo de su televisor, el estado de la aplicación y los errores recientes, sin ID, sin enlaces y sin credenciales. Recibe un código de soporte para mencionarlo cuando nos escriba.',
          `El informe se conserva ${k.retention.report} días. Su dirección de internet se usa para limitar abusos y no se guarda.`,
        ],
      },
      {
        heading: 'Novedades por correo',
        paragraphs: [
          `Solo si se suscribe en nuestro sitio web, guardamos la dirección de correo electrónico que nos da y nada más sobre usted: no está vinculada a ningún televisor, copia de seguridad, vinculación ni compra. No se envía nada hasta que la confirme desde el correo que le enviamos, y una dirección no confirmada se elimina después de ${k.confirmHours} horas.`,
          'Cada correo tiene un enlace para darse de baja. Usarlo elimina su dirección de inmediato.',
        ],
      },
      {
        heading: 'Sus derechos, contacto',
        paragraphs: [
          `Puede eliminar su copia de seguridad desde Configuración y desactivar los informes en cualquier momento. Como no tenemos ninguna cuenta ni datos legibles sobre usted, la mayoría de las solicitudes no requieren nada de nuestra parte. Si desea preguntar sobre sus datos, escriba a ${k.contact}.`,
          'El asesor legal agregará antes del lanzamiento las bases legales y los derechos según las leyes de los países donde se ofrece Lablo.',
        ],
      },
    ],
  };
}

const CHROME: LegalChrome = {
  about: 'Acerca de Lablo',
  aboutLine: 'La versión, qué es Lablo, los términos y la política de privacidad',
  disclaimer: [
    'Lablo es un reproductor. No ofrece canales, películas ni otro contenido, y no está vinculado a ningún proveedor.',
    'Para ver, agregue una lista de reproducción o credenciales de un proveedor que tenga derecho a usar. Usted es responsable de lo que agrega.',
  ],
  credits: [GEONAMES],
  version: 'Versión',
  terms: 'Términos de uso',
  termsHint: 'Lo que puede y no puede hacer con Lablo',
  privacy: 'Política de privacidad',
  privacyHint: 'Lo que se queda en su televisor, lo que se envía y por cuánto tiempo',
  previous: 'Anterior',
  next: 'Siguiente',
  close: 'Cerrar',
  pageOf: (n, total) => `Página ${n} de ${total}`,
  updated: 'Última actualización',
  contact: 'Contacto',
  colon: ':',
};

export function spanishLegal(k: LegalFacts): LegalText {
  return { lang: 'es', docs: { terms: terms(k), privacy: privacy(k) }, chrome: CHROME };
}
