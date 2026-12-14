import type { HelpBlock, HelpNames, HelpTopicTexts } from '../settings/help-text';

/**
 * Settings › "Help"'s Spanish words (US Latin American Spanish, RELAY step 84e1). They ride es.js:
 * ./es.ts re-exports them and ./language-files.ts keeps them in `HELP` (./loaded.ts) with the
 * catalog. The blocks are English's (./help-en.ts), in the same order; the screen's words come
 * from ./es.ts (and the names a line quotes from the catalog itself, `HelpNames`). Formal
 * "usted", “ ” quotes. Codes are never translated; Info, Prev, Guide, Audio, Subtitles and
 * CH+/CH− stay as the remote prints them, as in Arabic.
 *
 * A draft for a native reviewer (step 84h), as ./es.ts is: the release build refuses it while
 * `CATALOG_DRAFT` is true (tools/build/src/catalog-gate.ts). The reviewer's pass sets it to false.
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread. Imports only types.
 */
export const CATALOG_DRAFT = true;

function p(text: string): HelpBlock {
  return { kind: 'p', text };
}

function code(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: true };
}

function key(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: false };
}

export function spanishHelp(n: HelpNames): HelpTopicTexts {
  return {
    add: {
      title: 'Agregar una lista o credenciales',
      hint: 'Enlace o credenciales de su proveedor, desde su teléfono',
      blocks: [
        p(`Abra Configuración y luego “${n.sources}”. Elija “${n.addPhone}”, abra en su teléfono la página que aparece y escriba allí el enlace de su lista de reproducción o las credenciales de su proveedor.`),
        p('Su proveedor le da un enlace de lista de reproducción (M3U) o una dirección de servidor con un nombre de usuario y una contraseña (Xtream). Lablo no tiene canales propios.'),
        p(`Para cambiar las credenciales más adelante, abra “${n.sources}” y elija la fuente.`),
      ],
    },
    play: {
      title: 'Un canal no se reproduce',
      hint: 'Qué significa el mensaje en pantalla',
      blocks: [
        p('Cuando un canal falla, aparece un aviso que indica la causa y muestra un código. La causa es una de estas cuatro:'),
        key('Internet', 'Su televisor no está conectado o la red no funciona.'),
        key('Proveedor', 'El servidor de su proveedor o su cuenta.'),
        key('Televisor', 'Este televisor no puede reproducir ese tipo de transmisión.'),
        key('Aplicación', 'Un fallo del propio Lablo.'),
        p(`“${n.connection}”, en Configuración, le indica cuál es.`),
      ],
    },
    account: {
      title: 'Códigos: su cuenta',
      hint: 'PRV-AUTH, PRV-EXPIRED y dos más',
      blocks: [
        code('PRV-AUTH', 'El proveedor rechazó las credenciales. Verifique el nombre de usuario y la contraseña.'),
        code('PRV-EXPIRED', 'La suscripción venció. Consulte a su proveedor.'),
        code('PRV-BLOCKED', 'El proveedor bloqueó la cuenta.'),
        code('PRV-MAX-CONNECTIONS', 'La cuenta ya se está usando en todas las pantallas que permite.'),
      ],
    },
    stream: {
      title: 'Códigos: la transmisión',
      hint: 'PRV-HTTP, PRV-TIMEOUT y tres más',
      blocks: [
        code('PRV-HTTP', 'El servidor respondió con un error. Un número después del código es su respuesta: 404, el canal ya no existe; 5xx, el servidor tiene problemas.'),
        code('PRV-UNREACHABLE', 'El servidor del proveedor no respondió.'),
        code('PRV-TIMEOUT', 'El servidor tardó demasiado en responder.'),
        code('PRV-STALLED', 'La imagen se detuvo y no volvió.'),
        code('PRV-BAD-STREAM', 'La transmisión está dañada o no es un video.'),
      ],
    },
    other: {
      title: 'Códigos: televisor, internet, aplicación',
      hint: 'NET-OFFLINE, TV-UNSUPPORTED, APP-ERROR',
      blocks: [
        code('NET-OFFLINE', 'El televisor no tiene conexión a internet.'),
        code('TV-UNSUPPORTED', 'Este televisor no puede reproducir ese formato.'),
        code('APP-ERROR', 'Un fallo en Lablo. Envíe un informe a soporte.'),
        code('CFG-BLOCKLIST', 'Este enlace está en una lista de direcciones que Lablo no abre.'),
      ],
    },
    keys: {
      title: 'Teclas del control remoto',
      hint: 'Teclas de colores, de canales y las demás',
      blocks: [
        key('OK', 'Elegir. En un canal: mostrar la barra de información.'),
        key('Atrás', 'Volver una pantalla. En un canal: ocultar la barra de información y luego cerrar el canal.'),
        key('Arriba, Abajo, CH+, CH−', 'En un canal: el canal siguiente y el anterior.'),
        key('0–9', 'Escriba un número de canal y luego presione OK.'),
        key('Info', 'Mostrar u ocultar la barra de información.'),
        key('Reproducir/Pausa', 'En un canal: pausar y luego seguir. En un canal marcado Repetir, OK en la línea de tiempo de la barra de información hace lo mismo.'),
        key('Izquierda', 'En un canal marcado Repetir: un minuto atrás, con la barra de información oculta o en su línea de tiempo.'),
        key('Amarillo, Prev', 'En un canal: volver al último canal visto.'),
        key('Amarillo', 'En la lista de canales: el control por teléfono.'),
        key('Rojo', 'Los favoritos del canal.'),
        key('Verde, Guide', 'La guía de programación.'),
        key('Azul', 'Buscar, en la lista de canales.'),
        key('Audio, Subtitles', 'Las opciones de audio y subtítulos.'),
      ],
    },
    support: {
      title: 'Contactar a soporte',
      hint: 'La dirección y su código de soporte',
      blocks: [
        p('Cuéntenos qué pasa, en qué canal y qué dice la pantalla.'),
        { kind: 'mail', text: 'Escríbanos a' },
        p(`Primero elija “${n.report}” en Configuración. Envía el modelo de su televisor, el estado de la aplicación y los errores recientes, nunca sus enlaces ni credenciales, y muestra un código de soporte. Compártanos ese código junto con su pregunta.`),
        { kind: 'code', text: 'Su código de soporte', none: 'Aún no hay código.' },
      ],
    },
  };
}
