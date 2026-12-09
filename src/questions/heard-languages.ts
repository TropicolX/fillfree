import type { Language } from './language';
import { all, LETTER, part, word } from './wording';

/*
 * Where they found the job, asked in the other languages fillfree writes in (SPEC 4.14): how forms
 * in each language ask it, and the words there for an employer's own careers page. As in English
 * (`asksHowHeard`), finding, seeing or learning count only with the job, the posting or the
 * employer after them, as "Wie haben Sie Ihre letzte Stelle gefunden?" asks something else. And
 * "us", the job or the employer count only right beside the verb that hears or finds them ("von uns
 * erfahren", "entendu parler de nous", "hörde du om oss"), never anywhere in the question: "bei
 * uns", "chez nous" and "med oss" ask about something else. The verbs that only
 * hear or find out about something say so with anything after them, as English "hear" and "find
 * out about" do, since a form may name the employer there ("Wie haben Sie von Northwind
 * erfahren?"). Those that also mean knowing something ("kendskab til", "kännedom om", "kjent
 * med", "tomou conhecimento", "pris connaissance") keep to us or the job. Reading too little here
 * only leaves a question to the person or a model; reading too much types where they found this job
 * into a question that asks something else, so these lean narrow. Every wording has a question it
 * matches in `engine/question-set-languages.ts`. In my own words.
 */

type Elsewhere<T> = Readonly<Record<Exclude<Language, 'en'>, T>>;

/** Each language's words for the job, the posting or the employer, as a verb's object. */
const DE_JOB =
  '(diese|die|unsere|dieser|der|unserer) (stelle|stellenanzeige|stellenausschreibung|ausschreibung|anzeige|position|firma)|(dieses|das|unser|unserem) (stellenangebot|jobangebot|unternehmen)';
const FR_JOB =
  '(ce|notre) (poste|job|emploi)|(cette|notre) (offre|annonce|opportunité|entreprise|société)';
const FR_POSTING = '(ce|notre) poste|(cette|notre) (offre|annonce|opportunité)';
const ES_JOB =
  '(esta|la|nuestra) vacante|(esta|nuestra) (oferta|convocatoria)|(este|nuestro) (puesto|anuncio)|nuestra (empresa|compa[nñ][ií]a)';
const NL_JOB = '(deze|onze) (vacature|functie|baan|positie|rol)|de vacature|(dit|ons) bedrijf';
const PT_JOB =
  '(a|esta|essa|a nossa|nossa) vaga|(esta|essa|a nossa|nossa) (oportunidade|oferta|posi[cç][aã]o|empresa)|(este|esse|o nosso|nosso) (an[uú]ncio|cargo|emprego)';
const PT_OF_JOB =
  '(da|desta|dessa|da nossa) vaga|(desta|dessa|da nossa) (oportunidade|oferta|posi[cç][aã]o|empresa)|(deste|desse|do nosso) (an[uú]ncio|cargo|emprego)';
const IT_JOB =
  "(questa|la nostra|nostra) (posizione|offerta|opportunit[aà]|azienda)|(questo|il nostro|nostro|l['’]) ?annuncio";
const SV_JOB =
  'tjänsten|annonsen|platsannonsen|jobbet|rollen|företaget|(den här|denna|vår) (tjänst|tjänsten|annons|annonsen|platsannons|platsannonsen|roll|rollen)';
const NO_JOB =
  'stillingen|annonsen|stillingsannonsen|utlysningen|jobben|rollen|selskapet|bedriften|(denne|vår) (stillingen|annonsen|stillingsannonsen|rollen|jobben)';
/**
 * What only Danish names after "om": Norwegian's "hørte du om" is Danish's too, so the employer
 * named after it is read as Norwegian, which comes first, unless what follows is Danish's own.
 * After "denne" or "dette" that's a noun without its ending, "denne stilling" where Norwegian says
 * "denne stillingen".
 */
const DA_OWN =
  'os|opslaget|stillingsopslaget|jobopslaget|jobbet|virksomheden|firmaet|vores|jeres|(denne|dette) (stilling|opslag|stillingsopslag|jobopslag|job|virksomhed)';
const DA_JOB =
  'stillingen|opslaget|stillingsopslaget|jobopslaget|jobbet|rollen|virksomheden|firmaet|(denne|dette|vores) (stilling|opslag|stillingsopslag|jobopslag)';

export const HOW_HEARD_ELSEWHERE: Elsewhere<readonly RegExp[]> = {
  de: [
    all(
      word('wie|wo|woher|wodurch'),
      word(`(von|auf) (uns|${DE_JOB}) (aufmerksam|erfahren|gehört|gestoßen)`),
    ),
    all(
      word('wie|wo|woher|wodurch'),
      word(
        '(haben sie|hast du|habt ihr) (zuerst |erstmals )?(von|über) [^?.!;]{1,60}? (erfahren|gehört)|(sind sie|bist du|seid ihr) (zuerst |erstmals )?auf [^?.!;]{1,60}? aufmerksam geworden',
      ),
    ),
    all(word('wie|wo'), word(`(${DE_JOB}) (gefunden|gesehen|entdeckt)`)),
    word('woher (kennen sie|kennst du) uns'),
  ],
  fr: [
    all(
      word('comment|où|par quels? (biais|moyens?|canal|canaux)'),
      word(
        `entendu parler (de|du|des|d)|(eu connaissance|pris connaissance) d(e |['’])(nous|${FR_JOB}|l['’](offre|annonce))|nous (avez|as)[- ](vous|tu) (connue?s?|vue?s?|trouvée?s?|découverte?s?)|(connue?s?|trouvée?s?|découverte?s?) (${FR_JOB})|vue?s? (${FR_POSTING})`,
      ),
    ),
  ],
  es: [
    all(
      word('c[oó]mo|d[oó]nde|por (qu[eé]|cu[aá]l) (medio|v[ií]a|canal)'),
      word(
        `(te enteraste|se enter[oó]|supiste|supo|o[ií]ste hablar|oy[oó] hablar|(has|ha|han) o[ií]do hablar) (de|del)|nos (conociste|conoci[oó]|encontraste|encontr[oó])|(conociste|conoci[oó]|viste|vio|encontraste|encontr[oó]) (${ES_JOB})|(llegaste|lleg[oó]) a (${ES_JOB})`,
      ),
    ),
  ],
  nl: [
    all(
      word('hoe|waar|waardoor|via welk (kanaal|medium)'),
      word(
        `(over|van) (ons|${NL_JOB}) (gehoord|vernomen)|bij (ons|${NL_JOB}) terecht ?gekomen|(ons|${NL_JOB}) (gevonden|gezien|ontdekt)|op (ons|${NL_JOB}) gekomen`,
      ),
    ),
    all(
      word('hoe|waar|waardoor|via welk (kanaal|medium)'),
      word(
        '(heb je|heb jij|hebt u|heeft u|hebben jullie) (voor het eerst )?(over|van) [^?.!;]{1,60}? (gehoord|vernomen)',
      ),
    ),
    word('hoe (ken|kent) (je|jij|u) ons'),
  ],
  pt: [
    all(
      word('como|onde|por onde|por qual (meio|canal)'),
      word(
        `(ficou sabendo|ouviu falar) (de|da|do|das|dos|sobre)|(soube|tomou conhecimento|teve conhecimento) (de n[oó]s|${PT_OF_JOB})|nos (conheceu|encontrou|descobriu|viu)|chegou at[eé] n[oó]s|(conheceu|encontrou|descobriu|viu) (${PT_JOB})`,
      ),
    ),
  ],
  it: [
    all(
      word('come|dove|da dove|tramite quale|attraverso quale|in che modo'),
      word(
        `(saputo|venut[oaie] a (conoscenza|sapere)|sentito parlare) (di|del|dello|della|dei|degli|delle|dell)|ci (hai|ha|avete) (conosciut[oaie]|trovat[oaie]|scopert[oaie]|vist[oaie])|(conosciut[oaie]|vist[oaie]|trovat[oaie]|scopert[oaie]) (${IT_JOB})`,
      ),
    ),
  ],
  sv: [
    // Not "såg" after "hur": "Hur såg rollen ut?" asks what it looked like.
    all(
      word('hur|var|varifrån|(genom|via) vilken kanal'),
      word(
        `(hörde|hört|höra)( du| ni)?( talas)? om|fick( du| ni)? (reda på|veta om)|fick( du| ni)? kännedom om (oss|${SV_JOB})|(hittade|hittat)( du| ni)? (oss|hit|tjänsten|annonsen|platsannonsen|(den här|denna) (tjänsten|annonsen|platsannonsen))|kom( du| ni)? i kontakt med (oss|företaget)`,
      ),
    ),
    word('var (såg|har) du( sett)? (tjänsten|annonsen|platsannonsen|jobbannonsen)'),
  ],
  no: [
    all(
      word('hvordan|hvor|(via|gjennom) hvilken kanal'),
      word(
        `(hørte|hørt)( du| dere)? om(?! (${DA_OWN})(?!${LETTER}))|fikk( du| dere)? (vite|høre) om|ble( du| dere)? oppmerksom på|ble( du| dere)? kjent med (oss|${NO_JOB})|(fant|funnet)( du| dere)? (oss|stillingen|annonsen|stillingsannonsen|utlysningen|denne (stillingen|annonsen|stillingsannonsen))|kom( du| dere)? i kontakt med (oss|selskapet|bedriften)`,
      ),
    ),
    word('hvor (så du|har du sett) (stillingen|annonsen|stillingsannonsen|utlysningen)'),
  ],
  da: [
    all(
      word('hvordan|hvor|(via|gennem) hvilken kanal'),
      word(
        `(hørte|hørt)( du| i)? om|blev( du| i)? opmærksom på|fik( du| i)? (kendskab til|øje på) (os|${DA_JOB})|blev( du| i)? bekendt med (os|${DA_JOB})|(fandt|fundet)( du| i)? (os|stillingen|opslaget|stillingsopslaget|jobopslaget|dette (opslag|stillingsopslag|jobopslag)|denne stilling)|kom( du| i)? i kontakt med (os|virksomheden|firmaet)`,
      ),
    ),
    word('hvor (så du|har du set) (stillingen|opslaget|stillingsopslaget|jobopslaget|annoncen)'),
  ],
};

/** An employer's own careers page, as an answer in each language says it. */
export const CAREERS_PAGE_ELSEWHERE: Elsewhere<string> = {
  de: 'Ihre Karriereseite',
  fr: 'Votre page carrières',
  es: 'Su página de empleo',
  nl: 'Jullie vacaturepagina',
  pt: 'A página de carreiras da empresa',
  it: 'La vostra pagina carriere',
  sv: 'Er karriärsida',
  no: 'Karrieresiden deres',
  da: 'Jeres karriereside',
};

/**
 * How a list's option says where they found the job, in the other languages, by what it names:
 * the employer's careers page, its website, a website at all, a job board, or online at all. Read
 * as `heardOption` reads them, in lower case with straight apostrophes, after English's pattern
 * for each.
 */
export interface OptionWordings {
  careers: readonly RegExp[];
  company: readonly RegExp[];
  website: readonly RegExp[];
  board: readonly RegExp[];
  online: readonly RegExp[];
}

/**
 * Words an option starts with: "online" counts only where the option says it first, as "site
 * internet de l'entreprise" is the employer's website.
 */
const first = (source: string) => new RegExp(`^(?:${source})(?!${LETTER})`, 'u');

export const OPTIONS_ELSEWHERE: Elsewhere<OptionWordings> = {
  de: {
    careers: [part('karriere-?(seite|portal|website|webseite|bereich)')],
    company: [
      part('(unternehmens|firmen)-?(website|webseite|homepage)'),
      word('(website|webseite|homepage|internetseite) (des unternehmens|der firma)'),
    ],
    website: [word('webseite|homepage|internetseite')],
    board: [part('jobbörse|stellenbörse|jobportal|stellenportal|stellenmarkt|jobplattform')],
    online: [first('internet')],
  },
  fr: {
    careers: [word('(site|page|espace|portail) (carrières?|recrutement)')],
    company: [
      word("site (web |internet )?(de l'entreprise|de la société|de l'employeur|officiel)"),
    ],
    website: [word('site (web|internet)')],
    board: [word("sites? d'(offres d')?emploi|plateformes? d'emploi|jobboards?")],
    online: [first('en ligne')],
  },
  es: {
    careers: [word('trabaja con nosotros|(p[aá]gina|portal|secci[oó]n|sitio) de carreras')],
    company: [
      word(
        '(sitio|p[aá]gina) web (de la empresa|de la compa[nñ][ií]a|corporativ[oa])|web (de la empresa|corporativa)',
      ),
    ],
    website: [word('(sitio|p[aá]gina) web')],
    board: [word('portal(es)? de (empleo|trabajo)|bolsas? de (trabajo|empleo)')],
    online: [first('en l[ií]nea')],
  },
  nl: {
    careers: [word('werken ?bij|carrièrepagina|carrièresite|carrièrewebsite')],
    company: [
      word(
        'bedrijfswebsite|bedrijfssite|(website|site) van (het bedrijf|de organisatie|de werkgever)',
      ),
    ],
    website: [],
    board: [part('vacaturesite|vacaturebank|vacatureplatform|vacaturewebsite')],
    online: [first('internet')],
  },
  pt: {
    careers: [word('(p[aá]gina|site|portal) de carreiras|trabalhe (conosco|connosco)')],
    company: [word('(site|p[aá]gina) (da empresa|corporativ[oa]|institucional)')],
    website: [],
    board: [word('(sites?|portal|portais|plataformas?) de (vagas|empregos?)')],
    online: [first('on-?line')],
  },
  it: {
    careers: [word('(pagina|sito|sezione|portale) carriere|lavora con noi')],
    company: [word("sito (web |internet )?(dell'azienda|aziendale|della società|ufficiale)")],
    website: [word('sito (web|internet)')],
    board: [word('(siti|sito|portali|portale) di (annunci di |offerte di )?lavoro')],
    online: [first('in rete')],
  },
  sv: {
    careers: [word('karriärsidan?|karriärwebben?|karriärportalen?|jobba hos oss')],
    company: [word('företagets (webbplats|hemsida|webbsida|sajt)')],
    website: [word('hemsida|webbplats|webbsida')],
    board: [part('jobbsajt|jobbportal|platsbank|rekryteringssajt')],
    online: [first('internet|(på )?nätet')],
  },
  no: {
    careers: [word('karrieresiden?|karriereportalen?')],
    company: [word('(selskapets|bedriftens|firmaets) (nettside|nettsted|hjemmeside)')],
    website: [word('nettside|nettsted|hjemmeside')],
    board: [part('jobbportal|stillingsportal|jobbnettsted')],
    online: [first('internett|(på )?nett(et)?')],
  },
  da: {
    careers: [word('karrieresiden?|karriereportalen?|job hos os')],
    company: [word('(virksomhedens|firmaets) (hjemmeside|website)')],
    website: [word('hjemmeside')],
    board: [part('jobportal|jobdatabase|jobbank')],
    online: [first('internet(tet)?|(på )?nettet')],
  },
};
