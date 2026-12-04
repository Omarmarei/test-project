import type { HandList } from './select';

/**
 * Lablo's own names for the city list (RELAY step 69c1), by GeoNames id, over GeoNames' dumps of
 * 2026-11-29. Every Arabic name here waits for a native reader (Omar's list): the ones marked
 * "unsure" first.
 *
 * - **Written:** the Arab-country towns of 50,000 or more GeoNames has no usable Arabic name for,
 *   from their romanised names (and GeoNames' own where it flagged a right name historic or
 *   colloquial: Wad Medani, Idku).
 * - **Corrected:** the 160 largest Arab-country cities were read one by one (`pnpm cities --review
 *   160`); these are where GeoNames' choice was wrong (another place, the emirate, no «ال») or
 *   weaker than the usual name.
 * - **English:** where GeoNames' name is a transliteration few would type, or a fort's or district's.
 * - **Extra search words (`also`):** other spellings people type (Mecca, Hodeidah, «أبو ظبي»).
 * - **Left out:** candidates that are no town of their own or that no source could name.
 * - **Added (step 78y2):** rows GeoNames files under a country outside the list, listed under
 *   another with these names (Omar's decision 12, 2026-12-02: Jerusalem under Palestine).
 */
export const HAND: HandList = {
  names: {
    // Corrected: GeoNames' Arabic names another place, a district, or drops «ال».
    379252: { ar: 'الخرطوم' }, // Khartoum: «خرطوم»
    109223: { ar: 'المدينة المنورة', also: 'Medina' }, // Madinah: «المدينة»
    250441: { ar: 'عمّان' }, // Amman: «عمان», which reads as Oman
    379251: { ar: 'الخرطوم بحري' }, // Khartoum North: «بحري»
    379003: { ar: 'الأبيض' }, // El Obeid: «الأبي»
    371760: { ar: 'كوستي' }, // Kosti: «ربك» (Rabak, another town)
    2542051: { ar: 'المحمدية' }, // Mohammedia (Morocco): «الهراويين» (Lahraouyine, another town)
    2219905: { ar: 'الخمس' }, // Al Khums: «المرقب» (the district)
    285787: { ar: 'مدينة الكويت' }, // Kuwait City: «الكويت» (the country)
    292913: { en: 'Al Ain' }, // GeoNames: "Al Ain City"
    98530: { ar: 'السماوة' }, // As Samawah: «السماوه»
    98156: { ar: 'بحركة' }, // Baharkah: «بركه»
    353828: { ar: 'كوم حمادة' }, // Kawm Hamadah: «كوم حماده»
    71334: { ar: 'صعدة' }, // Sa'dah: «صعده»
    359849: { ar: 'السنطة' }, // As Santah: «السنطه»
    380129: { ar: 'الدويم' }, // Ad Douiem: «الدويم (مدينة)»
    6546693: { ar: 'بوجنيبة' }, // Boujniba: «ابي الجعد (البلدية)» (Bejaad, another town)
    358600: { ar: 'ناصر', en: 'Nasser', also: 'Bush بوش' }, // GeoNames: "Bush", «ناصر-بوش سابقا» (unsure)
    // Corrected: the name of the district or municipality, not the town's.
    92430: { ar: 'الحمدانية' }, // Al-Hamdaniya: «قضاء الحمدانية»
    2499193: { ar: 'الدويرة' }, // Douera: «بلدية دويرة»
    2487852: { ar: 'المرسى الكبير' }, // Mers el Kebir: «بلدية المرسى الكبير»
    6871926: { ar: 'العلم' }, // Al-'Alam: «ناحية العلم»
    99226: { ar: 'الإسكندرية', en: 'Al Iskandariyah' }, // GeoNames: "Nahiyat al Iskandariyah", «ناحية الإسكندرية»
    99434: { ar: 'غماس', en: 'Ghammas' }, // GeoNames: "Nahiyat Ghammas", «ناحية غماس»
    98589: { ar: 'الشنافية', en: 'Ash Shinafiyah' }, // GeoNames: "Nahiyat ash Shinafiyah", «ناحية الشنافية»
    // Written: GeoNames flags its right name historic or colloquial, or spells it with Persian letters.
    364103: { ar: 'ود مدني' }, // Wad Medani
    355628: { ar: 'إدكو' }, // Idku
    287830: { ar: 'عبري' }, // Ibri
    92511: { ar: 'قلعة سكر' }, // Qal'at Sukkar: «قلعة سکر»
    // Written: no Arabic name in GeoNames (50,000 people or more).
    360890: { ar: 'الخصوص' }, // Al Khusus
    353802: { ar: 'كوم أمبو' }, // Kom Ombo
    353219: { ar: 'مدينة السادس من أكتوبر', also: '6 أكتوبر' }, // 6th of October City
    13631407: { ar: 'أبو الخصيب', en: 'Abu al-Khasib' }, // GeoNames: "Abu al-Kahsib"
    2529013: { ar: 'تمارة' }, // Temara
    10920963: { ar: 'سلا الجديدة' }, // Sale Al Jadida
    13512674: { ar: 'لوسيل' }, // Lusail
    10374934: { ar: 'أيت ملول' }, // Ait Melloul
    101732: { ar: 'عنيزة' }, // Unaizah
    2552615: { ar: 'دار بوعزة' }, // Dar Bouazza
    361179: { ar: 'الحوامدية' }, // Al Hawamidiyah
    2556272: { ar: 'برشيد' }, // Berrechid
    2498392: { ar: 'العلمة' }, // El Eulma
    2558470: { ar: 'الخميسات' }, // Khemisset
    2545957: { ar: 'إنزكان' }, // Inezgane
    286647: { ar: 'صحم' }, // Saham
    2544001: { ar: 'القصر الكبير' }, // Ksar El Kebir
    347907: { ar: 'سنورس' }, // Sinnuris
    2473164: { ar: 'سيدي حسين' }, // Sidi Husayn
    379149: { ar: 'المناقل' }, // Al Manaqil
    2467243: { ar: 'ساقية الدائر' }, // Sakiet ed Daier
    11204413: { ar: 'المروج' }, // El Mourouj
    2508287: { ar: 'عين البيضاء' }, // Ain Beida
    2530048: { ar: 'تاوريرت' }, // Taourirt
    2554006: { ar: 'بوسكورة' }, // Bouskoura
    2548830: { ar: 'الفقيه بن صالح', en: 'Fquih Ben Salah' }, // GeoNames: "Al Fqih Ben Calah"
    387345: { ar: 'أبو غرق' }, // Abu Gharaq
    2549979: { ar: 'قلعة السراغنة' }, // El Kelaa des Srarhna
    2532945: { ar: 'سيدي سليمان' }, // Sidi Slimane
    2213618: { ar: 'قصر بن غشير' }, // Qasr Bin Ghashir
    2210394: { ar: 'تاجوراء', en: 'Tajura' }, // GeoNames: "Tajura'"
    2467242: { ar: 'ساقية الزيت' }, // Sakiet ez Zit
    2548489: { ar: 'جرسيف' }, // Guercif
    2539134: { ar: 'أولاد تايمة' }, // Oulad Teima
    2487772: { ar: 'مسعد' }, // Messaad
    2556018: { ar: 'ابن جرير' }, // Ben Guerir
    12718669: { ar: 'ويسلان' }, // Ouislane
    7870240: { ar: 'رواد', also: 'Raoued' }, // Rawad
    2528659: { ar: 'تيفلت' }, // Tiflet
    2508737: { ar: 'آفلو' }, // Aflou
    2473540: { ar: 'المرسى' }, // La Marsa
    2504622: { ar: 'بني مراد' }, // Beni Mered
    10375044: { ar: 'القليعة' }, // Lqoliaa
    361473: { ar: 'البدرشين' }, // Al Badrashayn
    2497849: { ar: 'الخروب' }, // El Khroub
    2473626: { ar: 'الكرم' }, // Le Kram
    2490584: { ar: 'مغنية' }, // Maghnia
    2537545: { ar: 'صفرو' }, // Sefrou
    110325: { ar: 'الدوادمي' }, // Ad Dawadimi
    362865: { ar: 'أبو النمرس' }, // Abu an Numrus
    13118447: { ar: 'مدينة محمد بن زايد' }, // Mohammed Bin Zayed City
    2548818: { ar: 'الفنيدق' }, // Fnidek
    13132712: { ar: 'التضامن' }, // Ettadhamen
    2494610: { ar: 'حامة بوزيان' }, // Hamma Bouziane
    356000: { ar: 'حوش عيسى' }, // Hawsh 'Isa
    13132711: { ar: 'دوار هيشر' }, // Douar Hicher
    360928: { ar: 'الخانكة' }, // Al Khankah
    2482886: { ar: 'الرويسات' }, // Rouissat
    447022: { ar: 'حاجياوة' }, // Hajiawa (unsure)
    2494073: { ar: 'حاسي بحبح' }, // Hassi Bahbah
    352679: { ar: 'مشتول السوق' }, // Mashtul as Suq
    12718688: { ar: 'سوق أربعاء الغرب' }, // Souk El Arbaa (unsure: «سوق الأربعاء»)
    12495725: { ar: 'بارق' }, // Bariq
    358970: { ar: 'بسيون' }, // Basyun
    2526488: { ar: 'اليوسفية' }, // Youssoufia
    347542: { ar: 'طامية' }, // Tamiyah
    103035: { ar: 'رابغ' }, // Rabigh
    109253: { ar: 'الليث' }, // Al Lith
    353223: { ar: 'مدينة السادات', en: 'Sadat City' }, // GeoNames: "Madinat as Sadat"
    2479247: { ar: 'السوقر' }, // Sougueur
    12718676: { ar: 'الهراويين' }, // Lahraouyine
    2542987: { ar: 'مرتيل' }, // Martil
    355595: { ar: 'إهناسيا المدينة' }, // Ihnasya al Madinah
    2560841: { ar: 'عين حرودة' }, // Ain Harrouda
    2503874: { ar: 'بئر الجير' }, // Bir el Djir
    362882: { ar: 'أبو المطامير' }, // Abu al Matamir
    2481246: { ar: 'سيدي عيسى' }, // Sidi Aissa
    2473499: { ar: 'المحمدية' }, // La Mohammedia (Tunisia)
    2504072: { ar: 'البسباس' }, // Besbes
    2501404: { ar: 'الشريعة' }, // Cheria
    2464168: { ar: 'وادي الليل' }, // Oued Lill
    2532412: { ar: 'سوق السبت أولاد النمة' }, // Souq Sebt Oulad Nemma
    2467920: { ar: 'قربة' }, // Korba
    377108: { ar: 'برام' }, // Buram
    2508002: { ar: 'عين مليلة' }, // Ain M'Lila
    2562055: { ar: 'الصخيرات' }, // Skhirate
    2540810: { ar: 'وزان' }, // Ouezzane
    2489865: { ar: 'المشرية' }, // Mecheria
    104828: { ar: 'مدينة الملك فيصل العسكرية' }, // King Faisal Military City
    2467246: { ar: 'سقانص' }, // Skanes
    11204500: { ar: 'علي منجلي' }, // Ali Mendjeli
    355596: { ar: 'إهناسيا الخضراء' }, // Ihnasiyah (al Khadra)
    2473551: { ar: 'المقارسة' }, // El Mgarsa (unsure)
    2473483: { ar: 'القلعة الكبرى' }, // Kelaa Kebira
    2473496: { ar: 'المكنين' }, // Moknine
    2487293: { ar: 'المحمدية' }, // Mohammadia (Algeria)
    2555519: { ar: 'بنسليمان' }, // Benslimane
    358388: { ar: 'دراو' }, // Daraw
    2555882: { ar: 'بني أنصار' }, // Beni Enzar
    2491578: { ar: 'القليعة' }, // Kolea
    2542898: { ar: 'المضيق' }, // Mdiq
    2479609: { ar: 'سيق' }, // Sig
    2536074: { ar: 'سيدي بنور' }, // Sidi Bennour
    12326384: { ar: 'الطاهير', en: 'Taher' }, // GeoNames: "District of Taher"
    2542227: { ar: 'ميدلت' }, // Midelt
    2498954: { ar: 'الشطية' }, // Ech Chettia
    2491323: { ar: 'قصر البخاري' }, // Ksar el Boukhari
    376450: { ar: 'الدلنج' }, // Dilling
    12718654: { ar: 'امبره' }, // Mbera (unsure)
    13132710: { ar: 'المنيهلة' }, // Mnihla
    2495524: { ar: 'القرارة' }, // Guerara
    2491050: { ar: 'الأربعاء' }, // Larbaa
    360464: { ar: 'الواسطى' }, // Al Wasitah
    2595352: { ar: 'لكصر' }, // Ksar (Nouakchott)
    2503181: { ar: 'بوفاريك' }, // Boufarik
    2219356: { ar: 'السواني' }, // As Sawani
    2527645: { ar: 'تغانمين' }, // Tirhanimine (unsure)
    2504099: { ar: 'البرواقية' }, // Berrouaghia
    2507877: { ar: 'عين التوتة' }, // Ain Touta
    13132452: { ar: 'أردمتا' }, // Ardamata
    10375207: { ar: 'الدراركة' }, // My Drarga
    2468106: { ar: 'قصر هلال' }, // Ksar Hellal
    372773: { ar: 'كاس' }, // Kas
    2499055: { ar: 'الذرعان' }, // Drean
    2483757: { ar: 'الرغاية' }, // Reghaia
    109380: { ar: 'الخفجي' }, // Al Khafji
    2501541: { ar: 'شلغوم العيد' }, // Chelghoum el Aid
    2560939: { ar: 'عين عودة' }, // Ain El Aouda
    2494065: { ar: 'حاسي بونيف', en: 'Hassi Bounif' }, // GeoNames: "Assi Bou Nif"
    13118438: { ar: 'السجعة' }, // Al Sajaah
    2555567: { ar: 'بن جرار' }, // Ben Jerrar (unsure)
    2210221: { ar: 'ترهونة' }, // Tarhuna
    2490183: { ar: 'المنصورة' }, // Mansoura (Algeria)
    2552292: { ar: 'الدروة' }, // Ad Darwa
    2542013: { ar: 'العروي' }, // Al Aaroui
    2544720: { ar: 'قصبة تادلة' }, // Kasba Tadla
    2497269: { ar: 'النجمة' }, // En Nedjma
    2491335: { ar: 'قصر الشلالة' }, // Ksar Chellala
    2507979: { ar: 'عين ولمان' }, // Ain Oulmene
    12718663: { ar: 'أبي الجعد' }, // Bejaad
    10797349: { ar: 'سيدي الطيبي' }, // Sidi Taibi
    2475612: { ar: 'طولقة' }, // Tolga
    370181: { ar: 'مليط' }, // Mellit
    13680586: { ar: 'شيلادزي' }, // Sheladiz
    // Written: under 50,000, but Ţarīf Kalbā (its outskirts) is left out for it.
    291763: { ar: 'كلباء' }, // Kalba
    // Extra search words: other spellings people type.
    104515: { also: 'Mecca' },
    292968: { also: 'أبو ظبي' },
    358619: { also: 'بور سعيد' },
    377039: { also: 'بور سودان' },
    105343: { also: 'Jiddah' },
    79415: { also: 'Hodeidah' },
    71137: { also: "Sana'a" },
    70225: { also: 'Taizz' },
    78754: { also: 'Al Mukalla' },
    287286: { also: 'Masqat' },
    2548885: { also: 'Fez' },
    2542997: { also: 'Marrakech' },
    99532: { also: 'Basra' },
    95446: { also: 'Arbil Hawler' },
    98463: { also: 'Sulaimani Slemani' },
    96994: { also: 'Duhok Dohuk' },
    99454: { also: 'Fallujah' },
    99347: { also: 'Hilla' },
    99762: { also: 'Diwaniya' },
    360761: { also: 'Mansoura' },
    349076: { also: 'Shubra El Kheima' },
    360829: { also: 'Mahalla' },
    361320: { also: 'Faiyum Fayoum' },
    359173: { also: 'Beni Suef' },
    349158: { also: 'Shebin El Kom' },
    354502: { also: 'Kafr El Sheikh' },
    355795: { also: 'Helwan' },
    350550: { also: 'Qena' },
    359783: { also: 'Asyut' },
    109571: { also: 'Hofuf' },
    109435: { also: 'Jubail' },
    107304: { also: 'Buraidah' },
    379062: { also: 'Gedaref' },
    2214846: { also: 'Misrata' },
    2218970: { also: 'Zawiya' },
    2210247: { also: 'Tarabulus' },
    173576: { also: 'Lattakia' },
    170794: { also: 'Deir Ezzor' },
    172955: { also: 'Raqqa' },
    170017: { also: 'Hama' },
    173811: { also: 'Hasakah' },
    379303: { also: 'Geneina' },
    360923: { also: 'Kharga' },
  },
  exclude: {
    101760: "Sulţānah: a district of Madinah (GeoNames gives it 946,697 people), not a town of its own",
    2581754: 'Douane: no Tunisian town of that name could be found (Dar Chaabane is beside it)',
    290680: 'Ţarīf Kalbā: the outskirts of Kalba, which is listed',
    // GeoNames lists these towns twice: the other row (with GeoNames' Arabic name) is kept.
    10303650: 'Simele: the same town as Sumayl (90532)',
    379302: 'El Geneina Fort: the same town as Al-Junaynah (379303)',
    12640357: 'Al-Kharijah: the same town as Al Kharjah (360923)',
    101313: 'Turayf: the same town as Turaif (101312)',
    2216885: 'Zawiya: the same town as Az Zawiyah (2218970)',
    // Step 69c2 (the picker shows the names): a US consolidated city's "balance" row beside its town's.
    7160204: 'City of Milford (balance): the same town as Milford, CT (4838652)',
  },
  add: {
    // GeoNames files Jerusalem under IL (PPLA), and East Jerusalem under PS only as a city section (PPLX).
    281184: { country: 'PS', ar: 'القدس', en: 'Jerusalem', also: 'Al Quds' },
  },
};
