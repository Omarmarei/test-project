import type { HelpBlock, HelpNames, HelpTopicTexts } from '../settings/help-text';

/**
 * Settings › "Help"'s Arabic words (RELAY step 40c; a file of their own since step 84e1). They ride
 * ar.js: ./ar.ts re-exports them and ./language-files.ts keeps them in `HELP` (./loaded.ts) with
 * the catalog, so settings.js holds no help text. The blocks are English's (./help-en.ts), in the
 * same order; codes are never translated, and the remote's keys follow the remote's own labels.
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread. Imports only types: the
 * root project type-checks test/ and e2e/ without JSX.
 */

function p(text: string): HelpBlock {
  return { kind: 'p', text };
}

function code(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: true };
}

function key(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: false };
}

export function arabicHelp(n: HelpNames): HelpTopicTexts {
  return {
    add: {
      title: 'إضافة قائمة تشغيل أو بيانات دخول',
      hint: 'رابط مزوّدك أو بيانات دخوله، من هاتفك',
      blocks: [
        p(`افتح الإعدادات ثم «${n.sources}». اختر «${n.addPhone}» وافتح الصفحة التي تظهر على هاتفك، واكتب فيها رابط قائمة التشغيل أو بيانات دخول مزوّدك.`),
        p('يعطيك مزوّدك إمّا رابط قائمة تشغيل (M3U) أو عنوان خادم مع اسم مستخدم وكلمة مرور (Xtream). لا يقدّم لابلو أي قنوات بنفسه.'),
        p(`لتغيير بيانات الدخول لاحقًا، افتح «${n.sources}» واختر المصدر.`),
      ],
    },
    play: {
      title: 'قناة لا تعمل',
      hint: 'معنى الرسالة التي تظهر على الشاشة',
      blocks: [
        p('عندما تفشل قناة، تظهر بطاقة تذكر السبب ورمزًا. السبب واحد من أربعة:'),
        key('الإنترنت', 'التلفزيون غير متصل أو الشبكة متوقفة.'),
        key('المزوّد', 'خادم مزوّدك أو حسابك.'),
        key('التلفزيون', 'لا يستطيع هذا التلفزيون تشغيل هذا النوع من البث.'),
        key('التطبيق', 'عطل في لابلو نفسه.'),
        p(`«${n.connection}» في الإعدادات يخبرك أيّها هو.`),
      ],
    },
    account: {
      title: 'الرموز: حسابك',
      hint: 'PRV-AUTH وPRV-EXPIRED ورمزان آخران',
      blocks: [
        code('PRV-AUTH', 'رفض المزوّد بيانات الدخول. تحقّق من اسم المستخدم وكلمة المرور.'),
        code('PRV-EXPIRED', 'انتهى الاشتراك. اسأل مزوّدك.'),
        code('PRV-BLOCKED', 'حظر المزوّد الحساب.'),
        code('PRV-MAX-CONNECTIONS', 'الحساب مستخدم بالفعل على أقصى عدد من الشاشات يسمح به.'),
      ],
    },
    stream: {
      title: 'الرموز: البث',
      hint: 'PRV-HTTP وPRV-TIMEOUT وثلاثة أخرى',
      blocks: [
        code('PRV-HTTP', 'ردّ الخادم بخطأ. الرقم بعد الرمز هو ردّه: 404 القناة لم تعد موجودة، و5xx الخادم يعاني من مشكلة.'),
        code('PRV-UNREACHABLE', 'لم يردّ خادم المزوّد.'),
        code('PRV-TIMEOUT', 'تأخّر الخادم كثيرًا في الرد.'),
        code('PRV-STALLED', 'توقفت الصورة ولم تعد.'),
        code('PRV-BAD-STREAM', 'البث تالف، أو ليس فيديو.'),
      ],
    },
    other: {
      title: 'الرموز: التلفزيون والإنترنت والتطبيق',
      hint: 'NET-OFFLINE وTV-UNSUPPORTED وAPP-ERROR',
      blocks: [
        code('NET-OFFLINE', 'التلفزيون غير متصل بالإنترنت.'),
        code('TV-UNSUPPORTED', 'لا يستطيع هذا التلفزيون تشغيل هذه الصيغة.'),
        code('APP-ERROR', 'عطل في لابلو. أرسل تقريرًا إلى الدعم.'),
        code('CFG-BLOCKLIST', 'هذا الرابط ضمن قائمة عناوين لا يفتحها لابلو.'),
      ],
    },
    keys: {
      title: 'أزرار جهاز التحكم',
      hint: 'الأزرار الملونة وأزرار القنوات وغيرها',
      blocks: [
        key('OK', 'اختيار. على قناة: إظهار شريط المعلومات.'),
        key('رجوع', 'شاشة واحدة إلى الخلف. على قناة: إخفاء شريط المعلومات، ثم إغلاق القناة.'),
        key('أعلى، أسفل، CH+، CH−','على قناة: القناة التالية والسابقة.'),
        key('0–9', 'اكتب رقم قناة ثم OK.'),
        key('Info', 'إظهار شريط المعلومات أو إخفاؤه.'),
        key('تشغيل/إيقاف مؤقت', 'على قناة: إيقاف مؤقت، ثم متابعة. على قناة عليها «إعادة»، يفعل OK على الخط الزمني في شريط المعلومات الشيء نفسه.'),
        key('يسار', 'على قناة عليها «إعادة»: دقيقة إلى الخلف، وشريط المعلومات مخفي أو على خطّه الزمني.'),
        key('الأصفر، Prev', 'على قناة: العودة إلى القناة الأخيرة.'),
        key('الأصفر', 'في قائمة القنوات: التحكم بالهاتف.'),
        key('الأحمر', 'مفضّلات القناة.'),
        key('الأخضر، Guide', 'دليل البرامج.'),
        key('الأزرق', 'البحث، في قائمة القنوات.'),
        key('Audio، Subtitles', 'خيارات الصوت والترجمة.'),
      ],
    },
    support: {
      title: 'التواصل مع الدعم',
      hint: 'العنوان ورمز الدعم الخاص بك',
      blocks: [
        p('أخبرنا بما يحدث، وعلى أي قناة، وماذا تقول الشاشة.'),
        { kind: 'mail', text: 'راسلنا على' },
        p(`اختر «${n.report}» في الإعدادات أولًا. يرسل طراز تلفزيونك وحالة التطبيق والأعطال الأخيرة، دون روابطك أو بيانات دخولك أبدًا، ويعرض رمز دعم. أعطنا هذا الرمز مع سؤالك.`),
        { kind: 'code', text: 'رمز الدعم الخاص بك', none: 'لا يوجد رمز بعد.' },
      ],
    },
  };
}
