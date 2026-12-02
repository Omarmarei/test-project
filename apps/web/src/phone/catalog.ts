/**
 * The phone page's text in English and Arabic (RELAY step 31b). `apps/web` may import only
 * `protocol` and `crypto`, so the TV's catalogs (`apps/tv/src/i18n`) are out of reach: this is the
 * page's own small one, in the TV's terms (its `field.*` and `error.*` texts where they apply).
 * `test/phone-catalog.test.ts` holds the two languages to the same keys, placeholders and plural
 * forms.
 *
 * A message is a string, or plural forms chosen by `Intl.PluralRules` for `{n}` (`#` is the
 * number). Placeholders are `{name}`; each value goes in between FSI and PDI, so a code, a link or
 * a brand keeps its own direction inside the other language's sentence.
 */
import type { PairStatus } from '@lablo/protocol';
import type { SourceType } from './form';
import type { Lang } from './lang';

type Plural = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & { readonly other: string };
export type Message = string | Plural;

export const EN = {
  'meta.title': 'Lablo: send a source to your TV',
  'meta.description': 'Send your IPTV login or playlist link to Lablo on your TV, encrypted on your phone.',
  'app.name': 'Lablo',
  'lang.other': 'العربية',

  'code.title': 'Send a source to your TV',
  'code.body': 'Type the code Lablo shows on your TV, or scan the QR code next to it with your phone’s camera.',
  'code.label': 'Code from your TV',
  'code.continue': 'Continue',
  'code.checking': 'Checking the code…',
  'code.format': 'A code has 8 letters and numbers, like {example}.',
  'code.unknown': 'No TV is showing this code. Check it and try again.',
  'code.ended': 'This code has ended. Show a new code on your TV, then scan it or type it here.',

  'error.limited': { one: 'Too many tries. Try again in # minute.', other: 'Too many tries. Try again in # minutes.' },
  'error.network': 'Couldn’t reach Lablo. Check your internet connection and try again.',

  'form.title': 'Add your source',
  'form.for': 'For the TV showing {code}',
  'form.otherCode': 'Use another code',
  'form.body': 'Use the details your provider gave you. Lablo comes with no sources of its own.',
  'form.type': 'Source type',
  'type.xtream': '{name} login',
  'type.m3u': '{format} playlist link',
  'type.file': '{format} playlist file',
  'field.server': 'Server address',
  'field.serverHint': 'As your provider sent it. {scheme} is added if you leave it out.',
  'field.username': 'Username',
  'field.password': 'Password',
  'field.showPassword': 'Show password',
  'field.playlist': 'Playlist link',
  'field.linkHint': 'Starts with {http} or {https}',
  'field.file': 'Playlist file',
  'field.fileChoose': 'Choose a file',
  'field.fileChange': 'Choose another file',
  'field.fileHint': 'The {format} file your provider sent you, up to {max}',
  'field.fileChosen': '{name}, {size}',
  'field.noFile': 'Choose the playlist file',
  'field.fileEmpty': 'This file is empty',
  'field.fileLarge': 'This file is larger than {max}',
  'field.fileUnreadable': 'This file couldn’t be read. Choose it again.',
  'size.kb': '{n} KB',
  'size.mb': '{n} MB',
  'field.epg': 'Guide link (optional)',
  'field.epgHint': 'An {format} link, if your provider gave you one',
  'field.epgAdd': 'Add another guide link',
  'field.epgRemove': 'Remove this guide link',
  'field.name': 'Name (optional)',
  'field.nameHint': 'Shown in your list of sources',
  'field.required': 'Fill this in',
  'field.url': 'Enter a link that starts with {http} or {https}',
  'field.spaces': 'A link can’t contain spaces',
  'field.long': 'This is too long',
  'form.private': 'Your details are encrypted on this phone. Only your TV can read them.',
  'form.check': 'Check the fields marked above.',
  'form.send': 'Send to TV',
  'form.sending': 'Sending…',
  'form.sendingFile': 'Encrypting and sending the file…',

  'check.title': 'Confirm a login on your TV',
  'check.body': 'Your TV asks for the login of one of its sources before it sets a PIN. Type it as your provider gave it.',

  'link.title': 'Add your TV to your Lablo code',
  'link.body': 'Type the Lablo code from a TV that’s on it: there, open Settings › Licence › Show the Lablo code.',
  'link.private': 'Your Lablo code is encrypted on this phone. Only the TV showing the code can read it.',
  'field.lablo': 'Lablo code',
  'field.labloHint': '{n} letters and numbers, as your TV shows it',
  'field.labloCode': 'A Lablo code has {n} letters and numbers. Check it against the one on your TV.',

  'progress.title': 'Sending to your TV',
  'progress.sent': 'Sent',
  'progress.sentWaiting': 'Sent. Waiting for your TV to pick it up.',
  'progress.received': 'Received by your TV',
  'progress.receivedChecking': 'Your TV has it. Checking the source…',
  'progress.receivedLogin': 'Your TV has it. Checking the login…',
  'progress.receivedLink': 'Your TV has it. Adding it to your Lablo code…',
  'progress.result': 'Result',

  'done.okTitle': 'Added',
  'done.ok': 'Your TV is loading the source now.',
  'done.failedTitle': 'Your TV couldn’t add it',
  'done.auth_failed': 'The provider didn’t accept this username and password.',
  'done.expired': 'This account has expired. Contact your provider.',
  'done.unreachable': 'Your TV couldn’t reach the server. Check the address and try again.',
  'done.unreachableFile': 'Your TV couldn’t read the file. Check that it’s the playlist file your provider sent, then try again.',
  'done.blocked': 'This source can’t be used with Lablo.',
  'done.matchTitle': 'Login confirmed',
  'done.match': 'Your TV recognised the login. Choose the new PIN on your TV.',
  'done.noMatchTitle': 'Not confirmed',
  'done.no_match': 'This isn’t the login of a source on your TV.',
  'done.joinedTitle': 'TV added',
  'done.joined': 'Your TV is on your Lablo code now.',
  'done.unknown_code': 'No TVs use this Lablo code. Check it against the one on your other TV.',
  'done.full': 'This Lablo code has 5 TVs already. Remove one on another TV, in Settings › Licence › Your TVs.',
  'done.elsewhere': 'This TV is on another Lablo code. Remove it there first, in Settings › Licence › Your TVs.',
  'done.join_failed': 'Your TV couldn’t join the code. Check its internet connection, then try again.',
  'done.newCode': 'Sending again needs a new code from your TV.',
  'done.fix': 'Fix and send again',
  'done.another': 'Add another source',

  'lost.title': 'Check your TV',
  'lost.body': 'This page can no longer follow the code, so your TV is the place to see how it went.',
  'lost.again': 'Send with a new code',

  // The remote page `/r` (step 77d2): its own title, the states of the link and the TV, and each end.
  'remote.meta.title': 'Lablo: phone remote',
  'remote.meta.description': 'Use your phone with Lablo on your TV. What it sends is encrypted between your phone and your TV.',
  'remote.title': 'Phone remote',
  'remote.connecting': 'Connecting…',
  'remote.waiting': 'Waiting for your TV…',
  'remote.waitingHint': 'Keep Lablo open on your TV, on the screen with the QR code.',
  'remote.pairingTitle': 'Check the number',
  'remote.pairing': 'Your TV shows the same number. If your TV asks, confirm it there.',
  'remote.number': 'The number',
  'remote.connectedTitle': 'Connected to your TV',
  'remote.up': 'Your phone is connected to your TV.',
  'remote.down': 'The connection was lost. Reconnecting…',
  'remote.away': 'Your TV isn’t connected right now. Keep Lablo open on your TV.',
  'remote.private': 'What this page sends is encrypted on this phone. Only your TV can read it.',
  'remote.pad': 'Remote keys',
  'remote.key.UP': 'Up',
  'remote.key.DOWN': 'Down',
  'remote.key.LEFT': 'Left',
  'remote.key.RIGHT': 'Right',
  'remote.key.OK': 'OK',
  'remote.key.BACK': 'Back',
  'remote.key.PLAY_PAUSE': 'Play or pause',
  'remote.key.CH_UP': 'Channel up',
  'remote.key.CH_DOWN': 'Channel down',
  'remote.key.RED': 'Red',
  'remote.key.GREEN': 'Green',
  'remote.key.YELLOW': 'Yellow',
  'remote.key.BLUE': 'Blue',
  'remote.chUp': 'CH +',
  'remote.chDown': 'CH −',
  'remote.keyRefused': 'Your TV can’t take keys right now. Check what it shows.',
  'remote.type': 'Type on your TV',
  'remote.typeNone': 'Select a text box on your TV',
  'remote.typePassword': 'Typing here replaces the password',
  'remote.typeDone': 'Done',
  'remote.typeRefused': 'Your TV can’t take typing right now. Check what it shows.',
  'remote.tabPad': 'Remote',
  'remote.tabSearch': 'Search',
  'remote.search': 'Search your TV',
  'remote.searchHint': 'Channels, movies and series, by part of a name',
  'remote.searching': 'Searching…',
  'remote.searchNone': 'Nothing has these words.',
  'remote.searchCount': { one: '# result', other: '# results' },
  'remote.searchBest': 'The best {n} of {total}',
  'remote.searchMore': 'Show more',
  'remote.kind.live': 'Channel',
  'remote.kind.movie': 'Movie',
  'remote.kind.series': 'Series',
  'remote.searchLocked': 'Lablo is locked on your TV. Check your TV to unlock it.',
  'remote.searchMissing': 'This isn’t on your TV any more. Search again.',
  'remote.searchRefused': 'Your TV can’t do this right now. Check what it shows.',
  'remote.searchFailed': 'Your TV didn’t answer. Try again.',
  'remote.badTitle': 'This link doesn’t work',
  'remote.bad': 'Scan the QR code on your TV again.',
  'remote.badAction': 'Type a code instead',
  'remote.codeTitle': 'Connect to your TV',
  'remote.codeBody': 'On your TV, open Phone remote in Settings. Type the code it shows, or scan its QR code with your phone’s camera.',
  'remote.codeContinue': 'Connect',
  'remote.timeTitle': 'This remote has ended',
  'remote.time': 'To use your phone again, scan the QR code on your TV.',
  'remote.goneTitle': 'This QR code has ended',
  'remote.gone': 'Scan the QR code your TV shows now.',
  'remote.takenTitle': 'Another phone is connected',
  'remote.taken': 'Another phone is already the remote for this TV.',
  'remote.replacedTitle': 'Open in another tab',
  'remote.replaced': 'This remote is open in another tab or window.',
  'remote.replacedAction': 'Use it here',
  'remote.refusedTitle': 'Something went wrong',
  'remote.refused': 'Scan the QR code on your TV again.',
  'remote.declinedTitle': 'Not confirmed on your TV',
  'remote.declined': 'Your TV didn’t accept this phone.',
  'remote.declinedAction': 'Try again',
  'remote.byeTitle': 'Your TV closed the remote',
  'remote.bye': 'To use your phone again, scan the QR code on your TV.',
  'remote.versionTitle': 'This page is out of date',
  'remote.version': 'Reload it to connect to your TV.',
  'remote.versionAction': 'Reload',
} as const satisfies Readonly<Record<string, Message>>;

export type MessageKey = keyof typeof EN;

export const AR: Readonly<Record<MessageKey, Message>> = {
  'meta.title': 'لابلو: أرسل مصدرًا إلى تلفازك',
  'meta.description': 'أرسل بيانات دخول IPTV أو رابط قائمة التشغيل إلى لابلو على تلفازك، مشفّرة على هاتفك.',
  'app.name': 'لابلو',
  'lang.other': 'English',

  'code.title': 'أرسل مصدرًا إلى تلفازك',
  'code.body': 'اكتب الرمز الذي يعرضه لابلو على تلفازك، أو امسح رمز QR المجاور له بكاميرا هاتفك.',
  'code.label': 'الرمز الظاهر على تلفازك',
  'code.continue': 'متابعة',
  'code.checking': 'جارٍ التحقق من الرمز…',
  'code.format': 'يتكوّن الرمز من 8 أحرف وأرقام، مثل {example}.',
  'code.unknown': 'لا يعرض أي تلفاز هذا الرمز. تحقّق منه وحاول مرة أخرى.',
  'code.ended': 'انتهت صلاحية هذا الرمز. اعرض رمزًا جديدًا على تلفازك، ثم امسحه أو اكتبه هنا.',

  'error.limited': {
    zero: 'محاولات كثيرة جدًا. حاول مرة أخرى بعد قليل.',
    one: 'محاولات كثيرة جدًا. حاول مرة أخرى بعد دقيقة واحدة.',
    two: 'محاولات كثيرة جدًا. حاول مرة أخرى بعد دقيقتين.',
    few: 'محاولات كثيرة جدًا. حاول مرة أخرى بعد # دقائق.',
    many: 'محاولات كثيرة جدًا. حاول مرة أخرى بعد # دقيقة.',
    other: 'محاولات كثيرة جدًا. حاول مرة أخرى بعد # دقيقة.',
  },
  'error.network': 'تعذّر الاتصال بلابلو. تحقّق من اتصالك بالإنترنت وحاول مرة أخرى.',

  'form.title': 'أضف مصدرك',
  'form.for': 'إلى التلفاز الذي يعرض الرمز {code}',
  'form.otherCode': 'استخدام رمز آخر',
  'form.body': 'استخدم البيانات التي أرسلها لك مزوّد الخدمة. لا يأتي لابلو بأي مصادر خاصة به.',
  'form.type': 'نوع المصدر',
  'type.xtream': 'تسجيل دخول {name}',
  'type.m3u': 'رابط قائمة تشغيل {format}',
  'type.file': 'ملف قائمة تشغيل {format}',
  'field.server': 'عنوان الخادم',
  'field.serverHint': 'كما أرسله مزوّد الخدمة. تُضاف {scheme} إن لم تكتبها.',
  'field.username': 'اسم المستخدم',
  'field.password': 'كلمة المرور',
  'field.showPassword': 'إظهار كلمة المرور',
  'field.playlist': 'رابط قائمة التشغيل',
  'field.linkHint': 'يبدأ بـ {http} أو {https}',
  'field.file': 'ملف قائمة التشغيل',
  'field.fileChoose': 'اختيار ملف',
  'field.fileChange': 'اختيار ملف آخر',
  'field.fileHint': 'ملف {format} الذي أرسله لك مزوّد الخدمة، بحجم {max} كحدّ أقصى',
  'field.fileChosen': '{name}، {size}',
  'field.noFile': 'اختر ملف قائمة التشغيل',
  'field.fileEmpty': 'هذا الملف فارغ',
  'field.fileLarge': 'حجم هذا الملف أكبر من {max}',
  'field.fileUnreadable': 'تعذّرت قراءة هذا الملف. اختره مرة أخرى.',
  'size.kb': '{n} كيلوبايت',
  'size.mb': '{n} ميغابايت',
  'field.epg': 'رابط الدليل (اختياري)',
  'field.epgHint': 'رابط {format}، إن أعطاك إياه مزوّد الخدمة',
  'field.epgAdd': 'إضافة رابط دليل آخر',
  'field.epgRemove': 'إزالة رابط الدليل هذا',
  'field.name': 'الاسم (اختياري)',
  'field.nameHint': 'يظهر في قائمة مصادرك',
  'field.required': 'هذا الحقل مطلوب',
  'field.url': 'أدخل رابطًا يبدأ بـ {http} أو {https}',
  'field.spaces': 'لا يمكن أن يحتوي الرابط على مسافات',
  'field.long': 'هذا النص أطول من المسموح',
  'form.private': 'تُشفَّر بياناتك على هذا الهاتف، ولا يستطيع قراءتها إلا تلفازك.',
  'form.check': 'تحقّق من الحقول المُشار إليها أعلاه.',
  'form.send': 'إرسال إلى التلفاز',
  'form.sending': 'جارٍ الإرسال…',
  'form.sendingFile': 'جارٍ تشفير الملف وإرساله…',

  'check.title': 'تأكيد بيانات الدخول على تلفازك',
  'check.body': 'يطلب تلفازك بيانات الدخول لأحد مصادره قبل تعيين رمز سري. اكتبها كما أعطاك إياها مزوّد الخدمة.',

  'link.title': 'أضِف تلفازك إلى رمز لابلو',
  'link.body': 'اكتب رمز لابلو من تلفاز مضاف إليه: افتح عليه الإعدادات › الترخيص › عرض رمز لابلو.',
  'link.private': 'يُشفَّر رمز لابلو على هذا الهاتف، ولا يقرؤه إلا التلفاز الذي يعرض الرمز.',
  'field.lablo': 'رمز لابلو',
  'field.labloHint': '{n} حرفًا ورقمًا، كما يعرضه تلفازك',
  'field.labloCode': 'يتكوّن رمز لابلو من {n} حرفًا ورقمًا. قارنه بالرمز الظاهر على تلفازك.',

  'progress.title': 'جارٍ الإرسال إلى تلفازك',
  'progress.sent': 'تم الإرسال',
  'progress.sentWaiting': 'تم الإرسال. بانتظار أن يستلمه تلفازك.',
  'progress.received': 'استلمه تلفازك',
  'progress.receivedChecking': 'استلمه تلفازك. جارٍ التحقق من المصدر…',
  'progress.receivedLogin': 'استلمه تلفازك. جارٍ التحقق من بيانات الدخول…',
  'progress.receivedLink': 'وصل إلى تلفازك. جارٍ إضافته إلى رمز لابلو…',
  'progress.result': 'النتيجة',

  'done.okTitle': 'تمت الإضافة',
  'done.ok': 'يحمّل تلفازك المصدر الآن.',
  'done.failedTitle': 'تعذّر على تلفازك إضافته',
  'done.auth_failed': 'لم يقبل مزوّد الخدمة اسم المستخدم وكلمة المرور هذين.',
  'done.expired': 'انتهت صلاحية هذا الحساب. تواصل مع مزوّد الخدمة.',
  'done.unreachable': 'تعذّر على تلفازك الوصول إلى الخادم. تحقّق من العنوان وحاول مرة أخرى.',
  'done.unreachableFile': 'تعذّر على تلفازك قراءة الملف. تحقّق من أنه ملف قائمة التشغيل الذي أرسله مزوّد الخدمة، ثم حاول مرة أخرى.',
  'done.blocked': 'لا يمكن استخدام هذا المصدر مع لابلو.',
  'done.matchTitle': 'تم التأكيد',
  'done.match': 'تعرّف تلفازك على بيانات الدخول. اختر الرمز السري الجديد على تلفازك.',
  'done.noMatchTitle': 'لم يتم التأكيد',
  'done.no_match': 'هذه ليست بيانات الدخول لأي مصدر على تلفازك.',
  'done.joinedTitle': 'تمت إضافة التلفاز',
  'done.joined': 'أصبح تلفازك على رمز لابلو الآن.',
  'done.unknown_code': 'لا يستخدم أي تلفاز رمز لابلو هذا. قارنه بالرمز الظاهر على تلفازك الآخر.',
  'done.full': 'على رمز لابلو هذا 5 أجهزة تلفاز بالفعل. أزِل واحدًا من تلفاز آخر، في الإعدادات › الترخيص › أجهزة التلفاز لديك.',
  'done.elsewhere': 'هذا التلفاز على رمز لابلو آخر. أزِله من هناك أولًا، في الإعدادات › الترخيص › أجهزة التلفاز لديك.',
  'done.join_failed': 'تعذّر على تلفازك الانضمام إلى الرمز. تحقّق من اتصاله بالإنترنت، ثم حاول مرة أخرى.',
  'done.newCode': 'تحتاج إلى رمز جديد من تلفازك لإعادة الإرسال.',
  'done.fix': 'التعديل والإرسال مجددًا',
  'done.another': 'إضافة مصدر آخر',

  'lost.title': 'تحقّق من تلفازك',
  'lost.body': 'لم تعد هذه الصفحة قادرة على متابعة الرمز، لذا ستجد النتيجة على تلفازك.',
  'lost.again': 'الإرسال برمز جديد',

  'remote.meta.title': 'لابلو: التحكم بالهاتف',
  'remote.meta.description': 'استخدم هاتفك مع لابلو على تلفازك. ما يرسله مشفّر بين هاتفك وتلفازك.',
  'remote.title': 'التحكم بالهاتف',
  'remote.connecting': 'جارٍ الاتصال…',
  'remote.waiting': 'بانتظار تلفازك…',
  'remote.waitingHint': 'أبقِ لابلو مفتوحًا على تلفازك، على الشاشة التي تعرض رمز QR.',
  'remote.pairingTitle': 'تحقّق من الرقم',
  'remote.pairing': 'يعرض تلفازك الرقم نفسه. إن طلب تلفازك التأكيد، فأكّده عليه.',
  'remote.number': 'الرقم',
  'remote.connectedTitle': 'متّصل بتلفازك',
  'remote.up': 'هاتفك متّصل بتلفازك.',
  'remote.down': 'انقطع الاتصال. جارٍ إعادة الاتصال…',
  'remote.away': 'تلفازك غير متّصل الآن. أبقِ لابلو مفتوحًا على تلفازك.',
  'remote.private': 'ما ترسله هذه الصفحة يُشفَّر على هذا الهاتف، ولا يستطيع قراءته إلا تلفازك.',
  'remote.pad': 'أزرار التحكم',
  'remote.key.UP': 'أعلى',
  'remote.key.DOWN': 'أسفل',
  'remote.key.LEFT': 'يسار',
  'remote.key.RIGHT': 'يمين',
  'remote.key.OK': 'موافق',
  'remote.key.BACK': 'رجوع',
  'remote.key.PLAY_PAUSE': 'تشغيل أو إيقاف مؤقت',
  'remote.key.CH_UP': 'القناة التالية',
  'remote.key.CH_DOWN': 'القناة السابقة',
  'remote.key.RED': 'الأحمر',
  'remote.key.GREEN': 'الأخضر',
  'remote.key.YELLOW': 'الأصفر',
  'remote.key.BLUE': 'الأزرق',
  'remote.chUp': 'قناة +',
  'remote.chDown': 'قناة −',
  'remote.keyRefused': 'لا يستطيع تلفازك استقبال الأزرار الآن. تحقّق ممّا يعرضه.',
  'remote.type': 'اكتب على تلفازك',
  'remote.typeNone': 'اختر خانة نص على تلفازك',
  'remote.typePassword': 'ما تكتبه هنا يحلّ محلّ كلمة المرور',
  'remote.typeDone': 'تم',
  'remote.typeRefused': 'لا يستطيع تلفازك استقبال الكتابة الآن. تحقّق ممّا يعرضه.',
  'remote.tabPad': 'جهاز التحكم',
  'remote.tabSearch': 'البحث',
  'remote.search': 'ابحث في تلفازك',
  'remote.searchHint': 'القنوات والأفلام والمسلسلات، بجزء من الاسم',
  'remote.searching': 'جارٍ البحث…',
  'remote.searchNone': 'لا يوجد ما يحتوي هذه الكلمات.',
  'remote.searchCount': { zero: 'لا توجد نتائج', one: 'نتيجة واحدة', two: 'نتيجتان', few: '# نتائج', many: '# نتيجةً', other: '# نتيجة' },
  'remote.searchBest': 'أفضل {n} من {total}',
  'remote.searchMore': 'عرض المزيد',
  'remote.kind.live': 'قناة',
  'remote.kind.movie': 'فيلم',
  'remote.kind.series': 'مسلسل',
  'remote.searchLocked': 'لابلو مقفل على تلفازك. راجع تلفازك لفتحه.',
  'remote.searchMissing': 'لم يعد هذا موجودًا على تلفازك. ابحث مرة أخرى.',
  'remote.searchRefused': 'لا يستطيع تلفازك فعل ذلك الآن. تحقّق ممّا يعرضه.',
  'remote.searchFailed': 'لم يردّ تلفازك. حاول مرة أخرى.',
  'remote.badTitle': 'هذا الرابط لا يعمل',
  'remote.bad': 'امسح رمز QR الظاهر على تلفازك مرة أخرى.',
  'remote.badAction': 'اكتب رمزًا بدلًا من ذلك',
  'remote.codeTitle': 'اتصل بتلفازك',
  'remote.codeBody': 'على تلفازك، افتح «التحكم بالهاتف» من الإعدادات. اكتب الرمز الذي يعرضه، أو امسح رمز QR الخاص به بكاميرا هاتفك.',
  'remote.codeContinue': 'اتصال',
  'remote.timeTitle': 'انتهت جلسة التحكم',
  'remote.time': 'لاستخدام هاتفك مرة أخرى، امسح رمز QR الظاهر على تلفازك.',
  'remote.goneTitle': 'انتهت صلاحية رمز QR هذا',
  'remote.gone': 'امسح رمز QR الذي يعرضه تلفازك الآن.',
  'remote.takenTitle': 'هاتف آخر متّصل',
  'remote.taken': 'هناك هاتف آخر يتحكّم بهذا التلفاز بالفعل.',
  'remote.replacedTitle': 'مفتوح في علامة تبويب أخرى',
  'remote.replaced': 'التحكم مفتوح في علامة تبويب أو نافذة أخرى.',
  'remote.replacedAction': 'استخدامه هنا',
  'remote.refusedTitle': 'حدث خطأ ما',
  'remote.refused': 'امسح رمز QR الظاهر على تلفازك مرة أخرى.',
  'remote.declinedTitle': 'لم يتم التأكيد على تلفازك',
  'remote.declined': 'لم يقبل تلفازك هذا الهاتف.',
  'remote.declinedAction': 'المحاولة مرة أخرى',
  'remote.byeTitle': 'أغلق تلفازك التحكم بالهاتف',
  'remote.bye': 'لاستخدام هاتفك مرة أخرى، امسح رمز QR الظاهر على تلفازك.',
  'remote.versionTitle': 'هذه الصفحة قديمة',
  'remote.version': 'أعد تحميلها للاتصال بتلفازك.',
  'remote.versionAction': 'إعادة التحميل',
};

export const CATALOGS: Readonly<Record<Lang, Readonly<Record<MessageKey, Message>>>> = { en: EN, ar: AR };

const STATUS_TEXT: Readonly<Record<PairStatus, MessageKey>> = {
  ok: 'done.ok',
  auth_failed: 'done.auth_failed',
  expired: 'done.expired',
  unreachable: 'done.unreachable',
  blocked: 'done.blocked',
  match: 'done.match',
  no_match: 'done.no_match',
  joined: 'done.joined',
  unknown_code: 'done.unknown_code',
  full: 'done.full',
  elsewhere: 'done.elsewhere',
  join_failed: 'done.join_failed',
};

/** The done view's title for the TV's status: an add's, a check's (step 38c4), or a link's (step 73b2a). */
export function statusTitle(status: PairStatus): MessageKey {
  if (status === 'ok') return 'done.okTitle';
  if (status === 'match') return 'done.matchTitle';
  if (status === 'joined') return 'done.joinedTitle';
  return status === 'no_match' ? 'done.noMatchTitle' : 'done.failedTitle';
}

/**
 * The words for the TV's status. The TV answers `unreachable` for any failure but a login's or a
 * refusal's: after a file (step 31d2b2b) that is a file it couldn't read (broken, gone, not a
 * playlist, or not downloaded), never a server it couldn't reach. `sentType` is what this page
 * sent for the code (`null`: it can't know).
 */
export function statusKey(status: PairStatus, sentType: SourceType | null): MessageKey {
  return status === 'unreachable' && sentType === 'file' ? 'done.unreachableFile' : STATUS_TEXT[status];
}

/** First Strong Isolate and Pop Directional Isolate. */
export const FSI = String.fromCharCode(0x2068);
export const PDI = String.fromCharCode(0x2069);

export type Params = Readonly<Record<string, string | number>>;

/**
 * A file's size as the form shows it: whole kilobytes under a megabyte (rounded up: 0 only when
 * empty), else megabytes to one decimal (`2.5 MB`, `40 MB`). Binary units, as the 1 MiB frames
 * and the 40 MiB limit.
 */
export function fileSize(lang: Lang, bytes: number): string {
  if (bytes < 1048576) return t(lang, 'size.kb', { n: Math.ceil(bytes / 1024) });
  return t(lang, 'size.mb', { n: Math.round((bytes / 1048576) * 10) / 10 });
}

/** The message for `key` in `lang`, its plural form chosen by `params.n`, its placeholders filled. */
export function t(lang: Lang, key: MessageKey, params: Params = {}): string {
  const message = CATALOGS[lang][key];
  let text: string;
  if (typeof message === 'string') text = message;
  else {
    const n = Number(params.n ?? 0);
    text = (message[new Intl.PluralRules(lang).select(n)] ?? message.other).replace(/#/g, String(n));
  }
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? `${FSI}${String(params[name])}${PDI}` : whole));
}
