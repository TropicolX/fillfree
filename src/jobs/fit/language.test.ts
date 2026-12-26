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
  Swedish:
    'Du planerar färjornas rutter och följer vädret till havs. Vi är ett litet team som arbetar med lotsarna och hamnen, och du trivs med att lära dig.',
  Norwegian:
    'Du planlegger rutene for fergene og følger været på havet. Vi er et lite team som jobber med losene, og du liker å lære av andre.',
  Danish:
    'Du planlægger ruterne for færgerne og følger vejret på havet. Vi er et lille hold, som arbejder med lodserne, og du kan lide at lære af andre.',
  Finnish:
    'Suunnittelet lauttojen reitit ja seuraat säätä merellä. Meillä on pieni tiimi ja sinulla on kokemusta sekä kartoista että säästä. Työ on satamassa ja myös merellä.',
  Spanish:
    'Planificas las rutas de los transbordadores y sigues el tiempo en el mar. Somos un equipo pequeño que trabaja con los prácticos del puerto.',
  Portuguese:
    'Você planeja as rotas das balsas e acompanha o tempo no mar. Somos uma equipe pequena que trabalha com os práticos do porto e não para de aprender.',
  Italian:
    'Pianifichi le rotte dei traghetti e segui il tempo in mare. Siamo una piccola squadra che lavora con i piloti della costa e con la gente di mare.',
  Polish:
    'Planujesz trasy promów i śledzisz pogodę na morzu. Jest nas niewielu, pracujemy w porcie oraz z pilotami i nie boimy się nauki od innych.',
  Czech:
    'Plánuješ trasy trajektů a sleduješ počasí na moři. Jsme malý tým, který pracuje v přístavu s lodivody, a hledáme někoho, kdo se rád učí, a to i na moři.',
  Lithuanian:
    'Planuoji keltų maršrutus ir stebi orus jūroje. Mes esame maža komanda, dirbame su locmanais ir ieškome žmogaus, kuris nori mokytis iš kitų, ar tai uoste, ar jūroje, iki vasaros ir už jos.',
  Ukrainian: 'Ви плануєте маршрути поромів і стежите за погодою на морі.',
  Russian: 'Вы планируете маршруты паромов и следите за погодой на море.',
  Bulgarian: 'Планирате маршрутите на фериботите и следите времето в морето.',
  Japanese: 'フェリーの航路を計画し、海の天気を見守ります。',
  Chinese: '规划渡轮航线，关注海上天气。',
  Korean: '여객선 항로를 계획하고 바다 날씨를 살핍니다.',
  Greek: 'Σχεδιάζεις τα δρομολόγια των πλοίων και παρακολουθείς τον καιρό.',
  Hebrew: 'תכנון מסלולי המעבורות ומעקב אחר מזג האוויר בים.',
  Arabic: 'تخطيط مسارات العبارات ومتابعة الطقس في البحر.',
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

  it.each(['German', 'French', 'Japanese'] as const)(
    'is none for one that’s all in English as well: %s',
    (language) => {
      expect(languageOf(`${POSTINGS[language]}\n${ENGLISH}`)).toBeUndefined();
      expect(languageOf(`${ENGLISH}\n${POSTINGS[language]}`)).toBeUndefined();
    },
  );

  it('is the rest’s where a line of it is in English, or a few of its words', () => {
    const about = 'We are a small team at the harbour, and we work with the pilots of the coast.';
    expect(languageOf(`${about}\n${POSTINGS.German}`)).toBe('German');
    // A list's lines, with no stop at their ends, count one by one.
    const asks =
      'Erfahrung mit der Planung von Routen\nDu bist auf der See zu Hause\nFreude an der Arbeit im Hafen\nSicher im Umgang mit den Lotsen';
    expect(languageOf(`${ENGLISH}\n${asks}`)).toBe('German');
    expect(languageOf(`${POSTINGS.Japanese} ECDIS, AIS`)).toBe('Japanese');
  });

  it('is none for too few words to tell', () => {
    expect(languageOf('Route planning und mehr, in der Nordsee')).toBeUndefined();
    expect(languageOf('ECDIS, AIS, 2027')).toBeUndefined();
    expect(languageOf('')).toBeUndefined();
  });
});
