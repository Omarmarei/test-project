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
          'Usted acepta estos términos al presionar “Acepto” cuando configura Lablo. Si no los acepta, por favor no use la aplicación.',
        ],
      },
      {
        heading: 'Sus fuentes',
        paragraphs: [
          'Para ver cualquier cosa, usted agrega una lista de reproducción (M3U) o credenciales (Xtream) de un proveedor. Lablo nunca le proporciona uno ni le sugiere uno.',
          'Usted es responsable de lo que agrega, de lo que agrega un teléfono que autoriza como ayudante, y de tener el derecho de verlo donde vive.',
        ],
      },
      {
        heading: 'La prueba gratuita',
        paragraphs: [
          `Cada televisor recibe la aplicación completa gratis una sola vez, durante ${k.licence.trialDays} días desde su primer contacto con nuestro servidor, con una cuenta regresiva. Después, para ver se necesita una licencia; Configuración, el diagnóstico, el soporte y la copia de seguridad siguen disponibles.`,
          `Donde los pagos aún no están activados para la tienda y el país de su televisor, no hay cuenta regresiva, pero Lablo se bloquea tras ${k.licence.trialDays} días sin contactar con nuestro servidor. Si se activan después, cada televisor allí recibe ${k.licence.trialDays} días desde ese día. Un televisor que rechazó el uso de su ID no tiene prueba hasta que usted lo permita.`,
        ],
      },
      {
        heading: 'Comprar una licencia',
        paragraphs: [
          'Una licencia es una compra única: One, para un televisor, o Home, para todos los televisores de su código Lablo. Donde se ofrece, One puede pasar a Home. La tienda muestra el precio en su país antes del pago. Nada se renueva solo.',
          'Se compra en la tienda de su televisor (Samsung Checkout en Samsung, donde una cuenta compra One una sola vez; Paymentwall en LG) o, donde se ofrece, en nuestro sitio web con Paymentwall. Un cupón nuestro da lo que indica: One, Home o la aplicación por un tiempo; algunos tienen fecha límite.',
          'En nuestro sitio web, un correo opcional recibe su código, y “¿Perdió su código?” lo reenvía.',
        ],
      },
      {
        heading: 'Dónde se ofrece Lablo',
        paragraphs: [
          'Lablo solo se ofrece en los países que hemos abierto. En otro país no se puede configurar un televisor nuevo y no se vende nada; uno configurado antes sigue sin copia de seguridad, sincronización ni informes de uso.',
          'Nuestro sitio web vende al precio de su país, y un código comprado allí solo funciona en televisores de ese país.',
        ],
      },
      {
        heading: 'Sus televisores y cómo mover una licencia',
        paragraphs: [
          `Una licencia pertenece a un código Lablo, que admite hasta ${k.licence.tvs} televisores. Home los cubre todos. One cubre el televisor que la compró o escribió su código; si este deja el código, la toma el televisor sin licencia más antiguo del código. Los demás conservan su prueba gratuita.`,
          `Cualquier televisor del código puede quitar otro. Para cubrir uno nuevo, quite otro y agréguelo con el código; One pasa como se indicó. Se pueden quitar hasta ${k.licence.removals} en cualquier período de ${k.licence.removalDays} días.`,
          'Quien tenga su código Lablo puede usar su licencia, ver las fuentes y credenciales compartidas y quitar sus televisores, así que no lo comparta.',
        ],
      },
      {
        heading: 'Reembolsos',
        paragraphs: [
          `Si cambia de opinión, el reembolso depende del país de la compra. Egipto: en ${k.refunds.EG.days} días, usada o no la licencia, el dinero en ${k.refunds.EG.moneyDays}. Catar: en ${k.refunds.QA.days} días, si la licencia no se ha usado. Arabia Saudita, para compras desde el 26 de mayo de 2027: en ${k.refunds.SA.days} días, usada o no, el dinero en ${k.refunds.SA.moneyDays}. En los demás países no ofrecemos ninguno.`,
          'Si Lablo tiene un defecto, la garantía de la ley sigue vigente en todos los países.',
          `Pídalo a la tienda donde compró o escriba a ${k.contact}. Una licencia reembolsada deja de contar en sus televisores, y reembolsar una One también termina su mejora.`,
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
          'Para cumplir una orden judicial o un aviso válido, o para proteger Lablo, podemos a distancia desactivar una función, detener la reproducción o cerrar la aplicación, para todos o para algunos países, o bloquear la dirección de una fuente para todos.',
          `Un televisor con licencia solo se bloquea tras ${k.licence.offlineDays} días sin internet, nunca por un fallo de nuestro servidor.`,
        ],
      },
      {
        heading: 'Avisos de infracción',
        paragraphs: [
          `Si cree que algo se está usando con Lablo de una forma que infringe sus derechos, escriba a ${k.contact} e indique qué se infringe, dónde y cómo contactarlo.`,
        ],
      },
      {
        heading: 'Sin garantía, límites, contacto',
        paragraphs: [
          'Lablo se ofrece tal como está y según su disponibilidad, sin ninguna promesa de que funcione con su proveedor o de que nunca falle. En la medida en que la ley lo permita, no somos responsables de pérdidas derivadas de su uso ni de lo que usted vea con él.',
          `Podemos cambiar estos términos. Su televisor muestra el cambio y le pregunta de nuevo; con una licencia puede conservar los anteriores, sin ella tiene ${k.noticeDays} días. Preguntas: ${k.contact}.`,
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
          'Sus listas de reproducción, credenciales, favoritos y lo que ve se guardan en su televisor. No hay que crear una cuenta ni hay publicidad, y nunca sabemos qué canales o películas ve.',
          'Algunas cosas opcionales salen de su televisor: una copia de seguridad cifrada, la sincronización entre sus televisores, la vinculación o el control por teléfono e informes de uso. Cada televisor también pide a nuestro servidor su licencia y los ajustes de la aplicación, y tiene allí un registro sin nombre ni tarjeta, y un correo solo si nos da uno. Esta página explica qué envía cada cosa y cuánto se conserva.',
        ],
      },
      {
        heading: 'Sus fuentes',
        paragraphs: [
          'Los enlaces y credenciales que agrega se guardan en su televisor. Lablo se conecta con su proveedor desde el propio televisor; nuestros servidores nunca se conectan con su proveedor y nunca ven sus transmisiones.',
          'Su televisor envía unas credenciales a su proveedor como lo pide la dirección de este: sin cifrar si empieza por http. A nosotros, un enlace o unas credenciales solo llegan dentro de una copia de seguridad, una sincronización entre sus televisores o una vinculación de teléfono, y siempre cifrados (vea más abajo).',
        ],
      },
      {
        heading: 'El ID del televisor y su copia de seguridad',
        paragraphs: [
          'Lablo le pregunta antes de cada uso del ID de dispositivo de este televisor: buscar su copia de seguridad, iniciar su prueba gratuita y crear su ID de licencia, y conservar su copia. Solo se envían números creados a partir del ID, nunca el ID.',
          `La copia contiene sus fuentes, favoritos, historial, configuración (con la ciudad de los horarios de oración), código Lablo y las claves de los ayudantes. Se cifra en el televisor, así que no podemos leerla, y se guarda con un número que no podemos vincular con usted, hasta ${k.retention.backup} días sin actualizarse. Puede desactivarla o excluir sus credenciales en Configuración.`,
        ],
      },
      {
        heading: 'La sincronización entre sus televisores',
        paragraphs: [
          'Solo se sincronizan los televisores que comparten un código Lablo, cada uno después de que usted elija Compartir en él. Sus favoritos, listas de canales, lo que vio, la configuración, el control parental, las fuentes (con sus credenciales) y los perfiles se cifran en el televisor con una clave derivada del código Lablo, así que no podemos leerlos.',
          `Las opciones propias de cada televisor, como su idioma, sus informes y su reproductor, nunca se sincronizan. Las copias de un código sin actualizarse durante ${k.retention.sync} días se eliminan.`,
        ],
      },
      {
        heading: 'La vinculación de su teléfono',
        paragraphs: [
          'Cuando agrega una fuente desde su teléfono, el televisor muestra un código corto y un enlace. Lo que escribe en el teléfono se cifra solo para su televisor, así que el servidor transmite un mensaje que no puede leer. Si escribe el código en lugar de escanearlo, nuestro servidor también transmite la clave del televisor. El televisor nombra el servidor o el archivo y solo lo abre si usted elige Agregar. Un teléfono ayudante: sin código, misma pregunta.',
          'Una vinculación se elimina después de una hora, y un archivo que envíe desde el teléfono, después de 24 horas; cualquiera de los dos puede tardar hasta un día más.',
        ],
      },
      {
        heading: 'El control por teléfono',
        paragraphs: [
          `Lo que pasa entre su teléfono y su televisor se cifra de extremo a extremo. Nuestro relé lo transmite y no guarda nada de ello. Anota cuándo termina una sesión (tras ${k.room.hours} horas, o ${k.room.idleMinutes} minutos sin nadie conectado), hashes de sus claves y el uso del día por dirección de internet, bajo un hash con clave.`,
          'Su teléfono guarda la clave de su televisor en su propio navegador. Un teléfono que autoriza como ayudante puede agregar una fuente y cambiar favoritos, grupos, canales y algunos ajustes desde cualquier lugar mientras Lablo esté abierto.',
        ],
      },
      {
        heading: 'Informes de uso y de fallos',
        paragraphs: [
          `Lablo puede enviar informes de uso y de errores: la versión de la aplicación y el tipo de televisor, con qué frecuencia la reproducción empieza, se detiene o falla (en cifras aproximadas) y el tipo de error. Nunca contienen sus enlaces, credenciales ni nombres de canales, y van con un número aleatorio que cambia cada ${k.reports.idDays} días y después de un borrado.`,
          `Están desactivados hasta que usted los active, al configurar Lablo o en Configuración, y puede desactivarlos en Configuración en cualquier momento. No se anota ni se envía nada mientras se usa un perfil para niños. Los informes ya enviados se conservan ${k.retention.telemetry} días.`,
        ],
      },
      {
        heading: 'Pasos de configuración en los informes',
        paragraphs: [
          'Con los informes activados, Lablo también anota algunos pasos, cada uno una sola vez y solo con ese mismo número aleatorio: el primer inicio, la primera fuente, la primera reproducción, una vuelta una semana después, el inicio de la prueba y el bloqueo cuando termina.',
          `Se conservan ${k.retention.telemetry} días como los demás informes y se detienen cuando desactiva los informes.`,
        ],
      },
      {
        heading: 'El informe a soporte',
        paragraphs: [
          'Solo cuando elige “Enviar un informe a soporte”, Lablo envía el modelo, el idioma y la zona horaria de su televisor, el estado de la aplicación, cuántas fuentes tiene y su tamaño, y las reproducciones y errores recientes, sin ID, sin enlaces y sin credenciales. Recibe un código de soporte para mencionarlo cuando nos escriba.',
          `El informe se conserva ${k.retention.report} días. Para limitar abusos guardamos un hash con clave de su dirección de internet durante un día como máximo, nunca la dirección.`,
        ],
      },
      {
        heading: 'El registro de su licencia',
        paragraphs: [
          'Por cada televisor, nuestro servidor de licencias guarda un hash de su ID de licencia y de un secreto, que no se vinculan con su copia de seguridad ni con su ID de dispositivo, con el tipo de televisor, el día en que se vio por primera vez, y el día en que empezó su prueba y su país. Y su acuerdo con los términos (versión, idioma, fecha, país).',
          'Por cada código Lablo: un ID con hash, la marca y el modelo de cada televisor, sellados para que solo los televisores del código puedan leerlos, cuándo se agregaron, se vieron y se quitaron televisores, los intentos rechazados, una congelación y el último pago iniciado.',
        ],
      },
      {
        heading: 'Lo que anota cada comprobación de licencia',
        paragraphs: [
          'El número del televisor que muestra Configuración es el inicio del hash de su registro de licencia: cítelo a soporte.',
          'Cada comprobación anota su fecha, la versión de Lablo, el país del televisor según su dirección de internet y su tienda, y si esa dirección está en una lista de redes VPN y centros de datos. Solo se guarda lo último, nunca la dirección.',
          `Cada país se guarda ${k.retention.country} días tras la última comprobación desde allí, para detectar una licencia en varios países. Un bloqueo o una congelación se guarda con su motivo, un pago detenido con un hash del recibo, y los códigos probados en vano como fechas y cuentas.`,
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
          'También guardamos lo que costó cada compra: el importe y su moneda, su valor en dólares estadounidenses y el país, según la dirección de internet (nunca la dirección misma) o, en Samsung, según la tienda. Los usamos para nuestra contabilidad y nuestras declaraciones de impuestos, para comprobar que un pago está completo, en los totales diarios y en un aviso para nosotros, y se guardan con el registro de licencia de arriba.',
        ],
      },
      {
        heading: 'Totales diarios',
        paragraphs: [
          'Cada día, nuestro servidor cuenta también totales a partir de los informes y de los registros de licencia: televisores nuevos, televisores que enviaron informes, reproducciones fallidas, cierres inesperados, funciones del televisor, coincidencias de la guía y pasos de configuración, por tipo de televisor, versión o país, y compras, regalos y reembolsos por producto, tienda, país y moneda. Un total no contiene ningún número de instalación, televisor, código, correo ni dirección, así que se conserva después de borrar los informes y de eliminar un registro.',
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
          'Un reembolso elimina de inmediato la dirección de su pedido, y el enlace para dejar de recibir correos sobre una compra la elimina de todas sus compras. Las novedades por correo son una lista aparte, con su propio enlace.',
          `Un enlace de “¿Perdió su código?” funciona una sola vez, durante ${k.buyerMail.lostLinkHours} horas.`,
        ],
      },
      {
        heading: 'Novedades por correo',
        paragraphs: [
          `Solo si se suscribe en nuestro sitio web, guardamos la dirección de correo electrónico que nos da, su idioma y las fechas en que se suscribió y confirmó: no está vinculada a ningún televisor, copia de seguridad, vinculación ni compra. No se envía nada hasta que la confirme desde el correo que le enviamos, y una dirección no confirmada se elimina después de ${k.confirmHours} horas.`,
          'Cada correo tiene un enlace para darse de baja. Usarlo elimina su dirección de inmediato.',
        ],
      },
      {
        heading: 'Sus derechos, contacto',
        paragraphs: [
          `Puede eliminar su copia de seguridad desde Configuración, desactivar los informes en cualquier momento y eliminar una dirección de correo con el enlace de nuestros correos para dejar de recibirlos. Para preguntar por sus datos o por el registro de su televisor, escriba a ${k.contact} e indique el número del televisor que muestra Configuración.`,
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
