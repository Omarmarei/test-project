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
        p(`Abra Configuración y luego “${n.sources}”. Elija “${n.addPhone}”, abra en su teléfono la página que aparece y escriba allí el enlace de su lista de reproducción o las credenciales de su proveedor. Después elija “${n.add}” en el televisor.`),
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
        p(`“${n.connection}”, en Configuración, le indica cuál es. “Códigos de error”, el último tema de la Ayuda, explica cada código.`),
      ],
    },
    features: {
      title: 'Qué puede hacer Lablo',
      hint: 'Y dónde encontrar cada cosa',
      blocks: [
        p('En Configuración:'),
        key(n.follows, 'Los próximos programas que coinciden con un equipo, un programa o cualquier palabra, con recordatorios.'),
        key(n.prayer, 'Para su ciudad, con avisos, la fecha hégira y las cuentas regresivas de Ramadán.'),
        key(n.profiles, 'Favoritos para cada persona, y un perfil para niños.'),
        key(n.channels, 'Cambiar el nombre o el número de los canales, u ocultarlos.'),
        key(n.appearance, 'Temas, texto más grande, lista compacta y cuadrícula de canales.'),
        key(n.player, 'Idiomas de audio y subtítulos, la imagen y un temporizador de apagado.'),
        key(n.backup, 'Si la activó, recupera sus favoritos y su configuración después de reinstalar.'),
        p('Arriba de la lista de canales, y en la guía de programación:'),
        key(n.home, 'Lo que estaba viendo y lo que viene. Desde Películas, Series o Buscar abiertos allí, Atrás vuelve a Inicio.'),
        key(n.search, 'Canales, películas y series juntos, en letras árabes o latinas.'),
        key(n.remind, `En un programa próximo, en la guía. “${n.reminders}”, en Configuración, muestra los suyos.`),
      ],
    },
    phone: {
      title: 'Usar su teléfono con el televisor',
      hint: 'Como control remoto, teclado o ayudante',
      blocks: [
        p(`Abra “${n.remote}” en Configuración, o presione Amarillo en la lista de canales. Escanee el código de la pantalla con la cámara de su teléfono.`),
        p('Su teléfono funciona entonces como control remoto, y como teclado cuando el televisor pide texto.'),
        p('Un teléfono también puede pedir quedarse como ayudante, desde la misma página. Si lo permite en el televisor, puede agregar una fuente y cambiar favoritos, grupos, canales y algunos ajustes desde cualquier lugar mientras Lablo esté abierto, pero nunca el control parental. El televisor pregunta antes de agregar una fuente de un ayudante.'),
        p(`“${n.phones}”, en Configuración, muestra los ayudantes. Presione OK en uno para quitarlo.`),
      ],
    },
    family: {
      title: 'Perfiles, niños y el PIN',
      hint: 'Favoritos para cada persona, y lo que ven los niños',
      blocks: [
        p(`Abra “${n.profiles}” en Configuración para agregar un perfil. Cada uno tiene sus propios favoritos, listas y progreso.`),
        p('Cambie un perfil a niños y luego elija las listas y los grupos que puede ver. Los niños no ven nada más.'),
        p(`“${n.watching}”, en Configuración, cambia a otro perfil.`),
        p(`“${n.parental}”, en Configuración, crea un PIN. Los grupos bloqueados quedan ocultos hasta que lo escriba. Si olvida el PIN, cree uno nuevo allí con las credenciales de una de sus fuentes.`),
      ],
    },
    prayer: {
      title: 'Horarios de oración en el televisor',
      hint: 'Su ciudad, los avisos, la fecha hégira y Ramadán',
      blocks: [
        p(`Abra “${n.prayer}” en Configuración y elija su ciudad. La próxima oración aparece entonces junto al reloj.`),
        p('Presione OK en una oración para ajustar su hora a la de su mezquita local y para elegir su aviso: un mensaje, una pausa o silencio.'),
        p('La fecha hégira también puede aparecer junto al reloj. Muévala un día si su país empieza el mes antes o después. En Ramadán, allí aparece el tiempo que falta para el Iftar o el Suhur.'),
      ],
    },
    licence: {
      title: 'Su licencia',
      hint: 'La prueba gratuita, One o Home, y sus otros televisores',
      blocks: [
        p('La prueba gratuita incluye todo Lablo, y los días que quedan aparecen en la pantalla. Cuando termina, Lablo se bloquea hasta que el televisor tenga una licencia. Sus fuentes, favoritos y configuración quedan en el televisor.'),
        p('Una Licencia One cubre un televisor. Una Licencia Home cubre todos sus televisores, hasta 5. Se paga una sola vez, y cada una funciona mientras ofrezcamos Lablo para su televisor. El televisor necesita internet al menos una vez cada 60 días.'),
        p(`Para agregar un televisor a una Licencia Home, elija “Ya tengo una licencia” en el televisor nuevo. Luego, en un televisor que tenga la licencia, abra “${n.licence}” en Configuración, elija “Agregar un televisor” y escriba el código de vinculación que muestra el televisor nuevo.`),
        p('Para pasar una licencia a otro televisor, quite primero el anterior en “Sus televisores”, en la misma página. Una Licencia One pasa entonces al televisor sin licencia que lleva más tiempo en su código Lablo.'),
        p(`Si cambia de opinión, en Egipto tiene 14 días para pedir un reembolso, en Catar 3 si la licencia no se ha usado, y en Arabia Saudita 7 para una compra a partir del 26 de mayo de 2027. Durante esos días, “Pedir un reembolso” está en “${n.licence}”, en Configuración, en el televisor que la compró. Para lo demás, escriba a soporte: “Contactar a soporte”, en la Ayuda, tiene la dirección.`),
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
        p(`Primero elija “${n.report}”. Envía el modelo y los ajustes de su televisor, el estado de la aplicación, las reproducciones y los errores recientes, nunca sus enlaces ni credenciales, y muestra un código de soporte. Compártanos ese código junto con su pregunta.`),
        { kind: 'code', text: 'Su código de soporte', none: 'Aún no hay código.' },
      ],
    },
    codes: {
      title: 'Códigos de error',
      hint: 'PRV-AUTH, NET-OFFLINE y los demás',
      blocks: [
        code('PRV-AUTH', 'El proveedor rechazó las credenciales. Verifique el nombre de usuario y la contraseña.'),
        code('PRV-EXPIRED', 'La suscripción venció. Consulte a su proveedor.'),
        code('PRV-BLOCKED', 'El proveedor bloqueó la cuenta.'),
        code('PRV-MAX-CONNECTIONS', 'La cuenta ya se está usando en todas las pantallas que permite.'),
        code('PRV-HTTP', 'El servidor respondió con un error. Un número después del código es su respuesta: 404, el canal ya no existe; 5xx, el servidor tiene problemas.'),
        code('PRV-UNREACHABLE', 'El servidor del proveedor no respondió.'),
        code('PRV-TIMEOUT', 'El servidor tardó demasiado en responder.'),
        code('PRV-STALLED', 'La imagen se detuvo y no volvió.'),
        code('PRV-BAD-STREAM', 'La transmisión está dañada o no es un video.'),
        code('NET-OFFLINE', 'El televisor no tiene conexión a internet.'),
        code('TV-UNSUPPORTED', 'Este televisor no puede reproducir ese formato.'),
        code('APP-ERROR', 'Un fallo en Lablo. Envíe un informe a soporte.'),
        code('CFG-BLOCKLIST', 'Este enlace está en una lista de direcciones que Lablo no abre.'),
      ],
    },
  };
}
