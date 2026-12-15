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
        heading: 'La prueba gratuita',
        paragraphs: [
          `Cada televisor recibe la aplicación completa gratis durante ${k.licence.trialDays} días desde su primer inicio, con una cuenta regresiva desde el primer día. Después, para ver contenido se necesita una licencia; Configuración, el diagnóstico, el soporte y la copia de seguridad siguen disponibles.`,
          `Donde los pagos aún no están activados para la tienda y el país de su televisor, no hay cuenta regresiva ni bloqueo. Si se activan más adelante, cada televisor allí recibe ${k.licence.trialDays} días desde ese día. Un televisor que rechazó el uso de su ID de dispositivo no tiene prueba gratuita hasta que usted lo permita en el televisor.`,
        ],
      },
      {
        heading: 'Comprar una licencia',
        paragraphs: [
          'Una licencia es una compra única: One, para un televisor, o Home, para todos los televisores de su código Lablo. Donde se ofrece, una One puede pasar a Home. La tienda muestra su precio para su país antes de que pague. Nada se renueva solo.',
          'Se compra en la tienda de su televisor (Samsung Checkout en Samsung, Paymentwall en LG) o, donde se ofrece, en nuestro sitio web mediante Paymentwall. Un cupón que damos a quienes prueban la beta desbloquea una licencia Home.',
          'En nuestro sitio web, un correo opcional recibe su código, y “¿Perdió su código?” puede enviárselo de nuevo.',
        ],
      },
      {
        heading: 'El precio de un país en nuestro sitio web',
        paragraphs: [
          'Donde nuestro sitio web vende al precio propio de un país, la página lo indica antes de que pague: un código comprado a ese precio solo funciona en televisores de ese país.',
        ],
      },
      {
        heading: 'Sus televisores y cómo mover una licencia',
        paragraphs: [
          `Una licencia pertenece a un código Lablo, que admite hasta ${k.licence.tvs} televisores. Home los cubre todos. One cubre el televisor que la compró o escribió su código; si ese televisor deja el código, la toma el primer televisor agregado que ninguna licencia cubra. Los demás conservan su propia prueba gratuita.`,
          `Cualquier televisor del código puede quitar otro. Para mover una licencia a un televisor nuevo, quite uno y agregue el nuevo con el código. Se pueden quitar como máximo ${k.licence.removals} televisores en cualquier período de ${k.licence.removalDays} días.`,
          'Quien tenga su código Lablo puede usar su licencia y quitar sus televisores, así que no lo comparta.',
        ],
      },
      {
        heading: 'Reembolsos',
        paragraphs: [
          `Puede pedir un reembolso dentro de los ${k.licence.refundDays} días posteriores a una compra: pídalo a la tienda donde compró o escriba a ${k.contact}. Una vez reembolsada una compra, su licencia deja de contar en sus televisores. Una mejora solo cuenta mientras cuente la licencia One que mejoró, así que reembolsar esa One también termina la mejora.`,
        ],
      },
      {
        heading: 'Lo que no debe hacer',
        paragraphs: [
          'No use Lablo para ver, copiar o compartir contenido que no tiene derecho a usar, ni para eludir una protección que tenga.',
          'No use Lablo para atacar, sobrecargar o sondear nuestros servidores, y no revenda la aplicación ni sus servicios de copia de seguridad y vinculación.',
          'Podemos bloquear un televisor, o congelar un código Lablo y con él todos sus televisores, si se usan en contra de estos términos, por ejemplo un código compartido mucho más allá de sus televisores. Un televisor bloqueado queda cerrado, con Configuración y soporte aún abiertos; escríbanos si cree que es un error.',
        ],
      },
      {
        heading: 'Nuestros servidores',
        paragraphs: [
          'La copia de seguridad, la sincronización entre sus televisores, la vinculación de un teléfono, el control por teléfono, los informes de uso y el informe a soporte son servicios opcionales. Podemos cambiarlos, limitarlos o suspenderlos.',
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
          'Lablo se ofrece tal como está y según su disponibilidad, sin ninguna promesa de que funcione con su proveedor o de que nunca falle. En la medida en que la ley lo permita, no somos responsables de pérdidas derivadas de su uso ni de lo que usted vea con él.',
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
          'Algunas cosas opcionales salen de su televisor: una copia de seguridad cifrada, la sincronización entre sus televisores, la vinculación o el control por teléfono e informes de uso anónimos. Una prueba o una licencia también tiene un registro en nuestro servidor de licencias, sin nombre ni tarjeta, y un correo solo si nos da uno. Esta página explica qué envía cada una y por cuánto tiempo se conserva.',
        ],
      },
      {
        heading: 'Sus fuentes',
        paragraphs: [
          'Los enlaces y credenciales que agrega se guardan en su televisor. Lablo se conecta con su proveedor desde el propio televisor; nuestros servidores nunca se conectan con su proveedor y nunca ven sus transmisiones.',
          'Un enlace o unas credenciales solo salen del televisor dentro de una copia de seguridad, una sincronización entre sus televisores o una vinculación de teléfono, y siempre cifrados (vea más abajo).',
        ],
      },
      {
        heading: 'El ID del televisor y su copia de seguridad',
        paragraphs: [
          'Con su consentimiento, Lablo usa el ID de dispositivo de este televisor para encontrar y cifrar una copia de seguridad de sus fuentes y favoritos, para que vuelvan después de una actualización o un restablecimiento, y para crear el ID de licencia del televisor. El ID en sí nunca sale de su televisor.',
          `La copia se cifra en el televisor antes de enviarse, así que no podemos leerla. Se guarda con un ID que no puede vincularse con usted y se elimina tras ${k.retention.backup} días sin actualizarse. Puede desactivarla, o excluir sus credenciales, en Configuración.`,
        ],
      },
      {
        heading: 'La sincronización entre sus televisores',
        paragraphs: [
          'Solo se sincronizan los televisores que comparten un código Lablo. Sus favoritos, listas de canales, lo que vio, la configuración, el control parental, las fuentes (con sus credenciales) y los perfiles se cifran en el televisor con una clave derivada del código Lablo, así que no podemos leerlos.',
          `Las opciones propias de cada televisor, como su idioma, sus informes y su reproductor, nunca se sincronizan. Las copias de un código sin actualizarse durante ${k.retention.sync} días se eliminan.`,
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
        heading: 'El control por teléfono',
        paragraphs: [
          `Lo que pasa entre su teléfono y su televisor se cifra de extremo a extremo. Nuestro relé lo transmite y no guarda nada: una sesión solo existe en memoria y termina después de ${k.room.hours} horas, o después de ${k.room.idleMinutes} minutos sin nadie conectado.`,
          'Su teléfono guarda la clave de su televisor en su propio navegador.',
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
        heading: 'Pasos de configuración en los informes',
        paragraphs: [
          'Con los informes activados, Lablo también anota algunos pasos, cada uno una vez por instalación y solo con el número de instalación aleatorio: el primer inicio, la primera fuente, la primera reproducción, una vuelta una semana después, el inicio de la prueba y el bloqueo cuando termina.',
          `Se conservan ${k.retention.telemetry} días como los demás informes y se detienen cuando desactiva los informes.`,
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
        heading: 'El registro de su licencia',
        paragraphs: [
          'Por cada televisor, nuestro servidor de licencias guarda un hash de su ID de licencia y de un secreto, que no pueden vincularse con su copia de seguridad ni con su ID de dispositivo, junto con el tipo de televisor, el día en que se vio por primera vez, y el día en que empezó su prueba y su país.',
          'Por cada código Lablo: un ID con hash, la marca y el modelo de cada televisor, sellados para que solo los televisores del código puedan leerlos, y cuándo se quitaron televisores.',
        ],
      },
      {
        heading: 'Lo que anota cada comprobación de licencia',
        paragraphs: [
          'El ID del televisor que muestra Configuración es el inicio del hash con el que se guarda su registro de licencia: cítelo a soporte.',
          'Cada comprobación anota su fecha, la versión de la aplicación, el país del televisor según su dirección de internet y su tienda, y si esa dirección está en una lista de redes VPN y centros de datos. Solo se guarda lo último, nunca la dirección.',
          `Cada país desde el que comprobó el televisor se guarda ${k.retention.country} días tras la última comprobación desde allí, para detectar una licencia usada en varios países. De bloqueos, congelaciones y códigos probados en vano solo guardamos fechas y cuentas.`,
        ],
      },
      {
        heading: 'Sus compras',
        paragraphs: [
          'Por cada licencia guardamos su tipo, el televisor que cubre si es una One, su fecha de fin si la tiene, la tienda, un hash del recibo o del pedido, el país al que se limita el código de un pedido de nuestro sitio web, si lo hay, y la fecha de un posible reembolso. La tienda se encarga del pago: no guardamos ningún nombre, tarjeta ni dirección postal, y un correo solo si nos da uno (abajo).',
          'Estos registros se conservan mientras Lablo ofrezca el servicio de licencias, para que una prueba no pueda empezar de nuevo. Escríbanos para preguntar por los suyos.',
        ],
      },
      {
        heading: 'El precio de sus compras',
        paragraphs: [
          'Cuando la tienda nos lo indica, guardamos también lo que costó cada compra: el importe y su moneda, su valor en dólares estadounidenses y el país desde el que se hizo, deducido de la dirección de internet (nunca la dirección misma). Solo los usamos para nuestra contabilidad y nuestras declaraciones de impuestos, y se guardan con el registro de licencia de arriba.',
        ],
      },
      {
        heading: 'Totales diarios',
        paragraphs: [
          'Cada día, nuestro servidor cuenta también totales a partir de los informes y de los registros de licencia: cuántos televisores de cada tipo, versión y país empezaron una prueba, enviaron informes o no pudieron reproducir, y cuántas compras y reembolsos hubo por producto, tienda, país y moneda. Un total no contiene ningún número de instalación, televisor, código, correo ni dirección, así que se conserva después de borrar los informes y de eliminar un registro.',
        ],
      },
      {
        heading: 'Correos sobre su compra',
        paragraphs: [
          'Si nos da un correo al comprar un código en nuestro sitio web, lo guardamos con su idioma. Solo le escribimos sobre ese código: el código mismo, y de nuevo si lo pide con “¿Perdió su código?”.',
          'La dirección también llega a Paymentwall, para su propio recibo. La copia de su código guardada para este correo está cifrada, y se borra una vez enviado el correo. Cada código que creamos también se guarda cifrado, para que solo nuestro equipo de soporte pueda dárselo de nuevo.',
        ],
      },
      {
        heading: 'Cuánto tiempo guardamos un correo',
        paragraphs: [
          `Hasta que el código esté en uso y su correo se haya enviado (lo intentamos durante ${k.buyerMail.codeRetryDays} días). Con un código que ningún televisor ha usado, como mucho ${k.buyerMail.unusedKeptDays} días después del pago.`,
          'Un reembolso elimina de inmediato la dirección de su pedido, y el enlace para dejar de recibir correos, que va en cada uno, la elimina de todo lo que guardamos.',
          `Un enlace de “¿Perdió su código?” funciona una sola vez, durante ${k.buyerMail.lostLinkMinutes} minutos.`,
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
          `Puede eliminar su copia de seguridad desde Configuración, desactivar los informes en cualquier momento y eliminar una dirección de correo con el enlace de nuestros correos para dejar de recibirlos. No tenemos ninguna cuenta suya, así que la mayoría de las solicitudes no requieren nada de nuestra parte. Si desea preguntar sobre sus datos, escriba a ${k.contact}.`,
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
