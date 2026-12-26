import { describe, expect, it } from 'vitest';
import { languageOf } from './language';
import { LANGUAGES } from './words';

/** A few lines of a posting for someone to plan ferries' routes, in each language. */
const POSTINGS = {
  German:
    'Du planst die Routen der Fähren und bist mit dem Wetter auf der See vertraut. Wir sind ein kleines Team und freuen uns auf dich.',
  French:
    'Vous planifiez les routes des ferries et suivez la météo en mer avec une petite équipe. Nous sommes au port et travaillons avec les pilotes.',
  Dutch:
    'Je plant de routes van de veerboten en volgt het weer op zee. Wij zijn een klein team en werken met de loodsen aan de haven.',
  Afrikaans:
    'Jy beplan die roetes van die veerbote en volg die weer op see. Ons is ’n klein span wat met die loodse werk, en jy hou daarvan om by ander te leer, ook as die see rof is.',
  Swedish:
    'Du planerar färjornas rutter och följer vädret till havs. Vi är ett litet team som arbetar med lotsarna och hamnen, och du trivs med att lära dig.',
  Norwegian:
    'Du planlegger rutene for fergene og følger været på havet. Vi er et lite team som jobber med losene, og du liker å lære av andre.',
  Danish:
    'Du planlægger ruterne for færgerne og følger vejret på havet. Vi er et lille hold, som arbejder med lodserne, og du kan lide at lære af andre.',
  Icelandic:
    'Þú skipuleggur leiðir ferjanna og fylgist með veðrinu á sjó. Við erum lítið teymi sem vinnur með hafnsögumönnum við höfnina, og þú hefur gaman af því að læra af öðrum.',
  Finnish:
    'Suunnittelet lauttojen reitit ja seuraat säätä merellä. Meillä on pieni tiimi ja sinulla on kokemusta sekä kartoista että säästä. Työ on satamassa ja myös merellä.',
  Spanish:
    'Planificas las rutas de los transbordadores y sigues el tiempo en el mar. Somos un equipo pequeño que trabaja con los prácticos del puerto.',
  Portuguese:
    'Você planeja as rotas das balsas e acompanha o tempo no mar. Somos uma equipe pequena que trabalha com os práticos do porto e não para de aprender.',
  Italian:
    'Pianifichi le rotte dei traghetti e segui il tempo in mare. Siamo una piccola squadra che lavora con i piloti della costa e con la gente di mare.',
  Catalan:
    'Planifiques les rutes dels ferris i segueixes el temps al mar. Som un equip petit que treballa amb els pràctics del port, i busquem algú per a la costa.',
  Polish:
    'Planujesz trasy promów i śledzisz pogodę na morzu. Jest nas niewielu, pracujemy w porcie oraz z pilotami i nie boimy się nauki od innych.',
  Czech:
    'Plánuješ trasy trajektů a sleduješ počasí na moři. Jsme malý tým, který pracuje v přístavu s lodivody, a hledáme někoho, kdo se rád učí, a to i na moři.',
  Slovak:
    'Plánuješ trasy trajektov a sleduješ počasie na mori. Sme malý tím, ktorý pracuje v prístave s lodivodmi, a hľadáme niekoho, kto sa rád učí, a to aj na mori.',
  Croatian:
    'Planiraš rute trajekata i pratiš vrijeme na moru. Mi smo mali tim koji radi u luci s peljarima, a ti se rado učiš od drugih i na moru i u luci.',
  Slovenian:
    'Načrtuješ poti trajektov in spremljaš vreme na morju. Smo majhna ekipa, ki dela v pristanišču s piloti, in iščemo nekoga, ki se rad uči od drugih na morju.',
  Hungarian:
    'Megtervezed a kompok útvonalait, és figyeled az időjárást a tengeren. Kis csapat vagyunk a kikötőben, és olyan embert keresünk, aki nem csak a térképet, hanem az embereket is szereti.',
  Romanian:
    'Planifici rutele feriboturilor și urmărești vremea pe mare. Suntem o echipă mică din port, care lucrează cu piloții, și căutăm pe cineva care vrea să învețe de la alții.',
  Turkish:
    'Feribot rotalarını planlar ve denizdeki havayı izlersin. Limanda kılavuz kaptanlar ile çalışan küçük bir ekibiz ve yeni bir şey öğrenmek için hevesli olan, harita da hava da seven birini arıyoruz.',
  Estonian:
    'Sa plaanid praamide marsruute ja jälgid ilma merel. Meie väike meeskond on sadamas ja töötab lootsidega. Otsime inimest, kes oskab oma tööd ning õpib ka teistelt.',
  Latvian:
    'Tu plāno prāmju maršrutus un seko laikam jūrā. Mēs esam maza komanda, kas ar locmaņiem strādā ostā, un meklējam cilvēku, kas mācās no citiem arī ziemā.',
  Lithuanian:
    'Planuoji keltų maršrutus ir stebi orus jūroje. Mes esame maža komanda, dirbame su locmanais ir ieškome žmogaus, kuris nori mokytis iš kitų, ar tai uoste, ar jūroje, iki vasaros ir už jos.',
  Indonesian:
    'Anda merencanakan rute feri dan memantau cuaca di laut. Kami adalah tim kecil yang bekerja dengan para pandu di pelabuhan, dan mencari orang yang mau belajar dari orang lain.',
  Malay:
    'Anda merancang laluan feri dan memantau cuaca di laut. Kami ialah pasukan kecil yang bekerja dengan juru pandu di pelabuhan, dan mencari orang yang boleh dan mahu belajar.',
  Vietnamese:
    'Bạn lên kế hoạch cho các tuyến phà và theo dõi thời tiết trên biển. Chúng tôi là một nhóm nhỏ ở cảng, làm việc với các hoa tiêu và tìm người ham học hỏi.',
  Ukrainian: 'Ви плануєте маршрути поромів і стежите за погодою на морі.',
  Russian: 'Вы планируете маршруты паромов и следите за погодой на море.',
  Serbian: 'Планираш руте трајеката и пратиш време на мору. Тражимо некога ко ће радити и ноћу.',
  Bulgarian:
    'Планирате маршрутите на фериботите и следите времето в морето. Търсим човек, който обича вятъра.',
  Japanese: 'フェリーの航路を計画し、海の天気を見守ります。',
  Chinese: '规划渡轮航线，关注海上天气。',
  Korean: '여객선 항로를 계획하고 바다 날씨를 살핍니다.',
  Greek: 'Σχεδιάζεις τα δρομολόγια των πλοίων και παρακολουθείς τον καιρό.',
  Hebrew: 'תכנון מסלולי המעבורות ומעקב אחר מזג האוויר בים.',
  Arabic: 'تخطيط مسارات العبارات ومتابعة الطقس في البحر.',
  Persian: 'مسیر کشتی‌ها را برنامه‌ریزی می‌کنید و آب و هوای دریا را پیگیری می‌کنید.',
  Urdu: 'آپ فیری کے راستوں کی منصوبہ بندی کرتے ہیں اور سمندر کے موسم پر نظر رکھتے ہیں۔',
  Thai: 'วางแผนเส้นทางเรือเฟอร์รี่และติดตามสภาพอากาศในทะเล',
};
const ENGLISH =
  'You plan the routes of the ferries and follow the weather at sea. We are a small team, and you will work with the pilots of the harbour.';

describe('the language something is written in', () => {
  it.each(Object.entries(POSTINGS))('is told: %s', (language, posting) => {
    expect(languageOf(posting)).toBe(language);
    // By the name a posting would ask for it by, so one that does asks for it once.
    expect(LANGUAGES).toContain(language);
  });

  it('is told in capitals too', () => {
    expect(languageOf(POSTINGS.German.toUpperCase())).toBe('German');
  });

  it('is none for English, as whoever reads fillfree reads it', () => {
    expect(languageOf(ENGLISH)).toBeUndefined();
  });

  it.each([
    [
      '“Bachelor’s”',
      'What’s a day like?\nHere’s what I do\nBachelor’s degree a plus\nLet’s do a call',
    ],
    [
      '“401(k)”',
      '$120k - $150k a year\n401(k) match\nWhat I do\nA home office\nDo a call?\nA plan',
    ],
    [
      '“U.S.”, “we’ve”, “K-5” and “V-shaped”',
      'K-5 school, U.S. only\nWhat we’ve got\nU.S. licence\nV-shaped hulls\nK-12\nWe’ve room\nU.S. visa',
    ],
    ['“S3” and “SE1”', 'S3 buckets\nSE1 office\nV8 pumps\nZ1 berth\nS3\nSE1 only\nV8\nZ1 crane'],
    ['“Denver, CO”', 'Denver, CO\nWhat I do\nA day shift\nDo a round\nA plan\nHow do I start?'],
  ])('is none for English in short lines with %s in them', (_what, lines) => {
    expect(languageOf(lines)).toBeUndefined();
  });

  it('is the same with a mark at the end of each word', () => {
    expect(languageOf(POSTINGS.German.replaceAll(' ', ', '))).toBe('German');
  });

  it.each(['German', 'French', 'Japanese'] as const)(
    'is none for one that’s all in English as well: %s',
    (language) => {
      expect(languageOf(`${POSTINGS[language]}\n${ENGLISH}`)).toBeUndefined();
      expect(languageOf(`${ENGLISH}\n${POSTINGS[language]}`)).toBeUndefined();
    },
  );

  it('is none for a line that says it in both', () => {
    const both =
      'Wir planen die Routen der Fähren mit den Lotsen für dich und die Crew / We plan the routes of the ferries with the pilots for you and the crew';
    expect(languageOf(both)).toBeUndefined();
  });

  it('is the rest’s where a line of it is in English, or a few of its words', () => {
    const about = 'We are a small team at the harbour, and we work with the pilots of the coast.';
    expect(languageOf(`${about}\n${POSTINGS.German}`)).toBe('German');
    // A list's lines, with no stop at their ends, count one by one.
    const asks =
      'Erfahrung mit der Planung von Routen\nDu bist auf der See zu Hause\nFreude an der Arbeit im Hafen\nSicher im Umgang mit den Lotsen';
    expect(languageOf(`${ENGLISH}\n${asks}`)).toBe('German');
    expect(languageOf(`${POSTINGS.Japanese} ECDIS, AIS`)).toBe('Japanese');
  });

  it('is told where most of its letters are the names of tools', () => {
    const tools =
      '规划渡轮航线\n编写航线服务的代码\n精通 Java，熟悉 Spring Boot、Spring Cloud、MyBatis\n熟悉 MySQL、Redis、Kafka、Elasticsearch\n了解 Docker、Kubernetes、Jenkins';
    expect(languageOf(tools)).toBe('Chinese');
    // Its sentences have no space between them.
    expect(
      languageOf(`${ENGLISH}\n规划渡轮航线。关注海上天气。编写航线服务的代码。与领航员沟通。`),
    ).toBe('Chinese');
  });

  it('isn’t told by a word or a name from another', () => {
    expect(languageOf(`${POSTINGS.Korean} (株) 무(無)관`)).toBe('Korean');
    expect(languageOf(`${POSTINGS.Korean} 對고객 업무`)).toBe('Korean');
    const berths = Array.from({ length: 5 }, () => POSTINGS.Russian).join('\n');
    expect(languageOf(`${berths}\nПричал «Їжак»`)).toBe('Russian');
    expect(languageOf(`${POSTINGS.German} Dein Schiff ist die «Буревестник».`)).toBe('German');
  });

  it.each(['Ukrainian', 'Russian', 'Arabic', 'Japanese'] as const)(
    'isn’t told by a line in %s, whose words are few and letters many',
    (language) => {
      expect(languageOf(`${POSTINGS.German}\n${POSTINGS[language]}`)).toBe('German');
      expect(languageOf(`${POSTINGS.German}\n${`${POSTINGS[language]}\n`.repeat(4)}`)).toBe(
        language,
      );
    },
  );

  it.each(['任天堂やソニー', '카카오'])('is Chinese where it names %s', (company) => {
    const posting =
      '规划渡轮航线，关注海上天气。编写航线服务的代码，与领航员沟通需求。维护港口的地图和潮汐数据。参加每周的技术评审会议。';
    expect(languageOf(`${posting}\n有${company}项目经验者优先`)).toBe('Chinese');
  });

  it.each([
    ['Japanese', 'Korean'],
    ['Japanese', 'Chinese'],
    ['Japanese', 'Bulgarian'],
    ['Chinese', 'Korean'],
    ['Chinese', 'Japanese'],
    ['Russian', 'Ukrainian'],
    ['Russian', 'Kazakh'],
    ['Bulgarian', 'Ukrainian'],
    ['Arabic', 'Urdu'],
    ['Persian', 'Urdu'],
    ['Hebrew', 'Greek'],
    ['Thai', 'Chinese'],
  ] as const)('is %s with a line in %s in it', (language, line) => {
    const lines = {
      ...POSTINGS,
      Chinese: '我们欢迎会说中文的员工，请您直接联系我们。',
      Kazakh: 'Сіз паромдардың бағыттарын жоспарлайсыз және теңіздегі ауа райын қадағалайсыз.',
    };
    const posting = Array.from({ length: 6 }, () => lines[language]).join('\n');
    expect(languageOf(`${posting}\n${lines[line]}`)).toBe(language);
  });

  it.each([
    [
      'Russian',
      'Обязанности\nПроверка маршрутов паромов\nПодготовка карт и документов\nТребования\nЗнание портов и причалов\nУмение работать в команде\nУсловия\nУдалённая работа\nМедицинская страховка',
    ],
    [
      'Bulgarian',
      'Изисквания\nПознания по навигация и океанография\nОпит с карти и документация\nПредлагаме\nРабота на смени\nЗаплата и премия\nПлатен отпуск',
    ],
    [
      'Bulgarian',
      'Сервитьор на ферибот\nТърсим сервитьор за лятото\nОпит като сервитьор\nПредлагаме\nЗаплата и бакшиши за всеки сервитьор',
    ],
    [
      'Persian',
      'آشنا با نقشه دریایی و قوانین بندر\nمسلط به نرم افزار مسیر کشتی\nدقیق و منظم\nمحل کار بندر\nحقوق طبق قانون کار و بیمه',
    ],
    ['Persian', 'مسير كشتي ها را برنامه ريزي مي كنيد و آب و هواي دريا را پيگيري مي كنيد'],
    [
      'Urdu',
      'بحری نقشہ اور بندرگاہ کا تجربہ\nموسم کا علم اور ٹیم کا ساتھ\nتنخواہ اور سالانہ چھٹی\nکام کا مقام بندرگاہ',
    ],
  ])('is %s in a short list too, with few of its own letters', (language, list) => {
    expect(languageOf(list)).toBe(language);
  });

  it('is Japanese where it’s a table, all but a few letters of it Chinese characters', () => {
    const table =
      '募集職種：航路計画担当\n業務内容：航路計画、気象確認、潮汐資料の管理、月次報告\n応募資格：海運実務経験3年以上\n雇用形態：正社員（試用期間3ヶ月）\n勤務地：港湾事務所、最寄り駅から徒歩5分\n給与：年収450万円〜600万円、賞与年2回\n福利厚生：社会保険完備、交通費全額支給、退職金制度\n休日休暇：完全週休二日制、祝日、年末年始、有給休暇\n選考方法：書類選考、面接2回';
    expect(languageOf(table)).toBe('Japanese');
  });

  it('is told in either of its alphabets, however few letters of its own it has', () => {
    const latin =
      'Planiraš rute trajekata i pratiš vreme na moru. Mi smo mali tim koji radi u luci sa pilotima, a tražimo nekoga ko uči od drugih. Znaš šta je more i gde su karte.';
    expect(languageOf(latin)).toBe('Serbian');
    const cyrillic =
      'Планираш руте трајеката и пратиш време на мору. Наш мали тим ради у луци са пилотима. Тражимо некога ко воли карте и море. Нудимо рад у две смене, стан поред луке и земљу под ногама сваке друге недеље.';
    expect(languageOf(cyrillic)).toBe('Serbian');
  });

  it('is none for one it doesn’t know, whichever words or letters it shares', () => {
    // Tagalog, with small words of Slovak's, and Macedonian.
    expect(
      languageOf(
        'Magplano ng ruta sa dagat na malapit sa daungan\nMagbantay sa panahon na nasa laot\nMakipag-usap sa mga piloto na nasa daungan sa umaga',
      ),
    ).toBeUndefined();
    expect(
      languageOf('Ги планираш рутите на траектите и го следиш времето на море со својот тим.'),
    ).toBeUndefined();
    expect(
      languageOf('Ќе ги планираш рутите и ќе го следиш времето со љубов кон морето и коњите.'),
    ).toBeUndefined();
    // Belarusian, Kazakh and Mongolian.
    for (const other of [
      'Вы плануеце маршруты паромаў і сочыце за надвор’ем на моры разам з лоцманамі.',
      'Сіз паромдардың бағыттарын жоспарлайсыз және теңіздегі ауа райын қадағалайсыз.',
      'Та гатлага онгоцны чиглэлийг төлөвлөж, далайн цаг агаарыг ажиглана.',
    ]) {
      expect(languageOf(other)).toBeUndefined();
    }
  });

  it('is none for too few words to tell', () => {
    expect(languageOf('Route planning und mehr, in der Nordsee')).toBeUndefined();
    expect(languageOf('Routen für die Fähren, mit den Lotsen und auf See')).toBeUndefined();
    expect(languageOf('ECDIS, AIS, 2027')).toBeUndefined();
    expect(languageOf('')).toBeUndefined();
  });
});
