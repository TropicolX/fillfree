import { describe, expect, it } from 'vitest';
import { askedOf, typedOnCard } from '../writing/write';
import type { Language } from './language';
import { partsOf } from './parts';
import { ASKING_IN } from './parts-languages';
import { LETTER } from './wording';

/**
 * Questions as forms in the other languages word them, each with its parts. Every one asks after a
 * question or a sentence that sets the scene, so a wording read or missed shows. In my own words.
 */
const SET: readonly (readonly [language: Language, question: string, parts: string[]])[] = [
  // German: telling them to answer.
  [
    'de',
    'Warum Northwind? Beschreiben Sie ein Projekt, das Sie geleitet haben.',
    ['Warum Northwind?', 'Beschreiben Sie ein Projekt, das Sie geleitet haben.'],
  ],
  [
    'de',
    'Wir bauen Fähren. Erzähl uns von deinem letzten Projekt.',
    ['Erzähl uns von deinem letzten Projekt.'],
  ],
  [
    'de',
    'Was reizt Sie an der Rolle? Erklären Sie Ihren Werdegang.',
    ['Was reizt Sie an der Rolle?', 'Erklären Sie Ihren Werdegang.'],
  ],
  [
    'de',
    'Warum jetzt? Bitte erläutern Sie Ihre Erfahrung mit Fahrplänen.',
    ['Warum jetzt?', 'Bitte erläutern Sie Ihre Erfahrung mit Fahrplänen.'],
  ],
  [
    'de',
    'Wie arbeiten Sie im Team? Schildern Sie eine schwierige Lage.',
    ['Wie arbeiten Sie im Team?', 'Schildern Sie eine schwierige Lage.'],
  ],
  ['de', 'Warum wir? Nennen Sie drei Gründe.', ['Warum wir?', 'Nennen Sie drei Gründe.']],
  [
    'de',
    'Warum Northwind? Teilen Sie uns mit, was Sie antreibt.',
    ['Warum Northwind?', 'Teilen Sie uns mit, was Sie antreibt.'],
  ],
  [
    'de',
    'Warum diese Stelle? Gib ein Beispiel aus deiner Arbeit.',
    ['Warum diese Stelle?', 'Gib ein Beispiel aus deiner Arbeit.'],
  ],
  [
    'de',
    'Was haben Sie gelernt? Kurz fassen Sie Ihr Projekt zusammen.',
    ['Was haben Sie gelernt?', 'Kurz fassen Sie Ihr Projekt zusammen.'],
  ],
  // German: two asks joined by "und".
  [
    'de',
    'Was hat Sie gereizt und was würden Sie heute anders machen?',
    ['Was hat Sie gereizt', 'Was würden Sie heute anders machen?'],
  ],
  [
    'de',
    'Welches Projekt war Ihr größtes und warum?',
    ['Welches Projekt war Ihr größtes', 'Warum?'],
  ],
  [
    'de',
    'Was machen Sie gern und wieso passt das zu uns?',
    ['Was machen Sie gern', 'Wieso passt das zu uns?'],
  ],
  ['de', 'Was hat Sie überrascht und weshalb?', ['Was hat Sie überrascht', 'Weshalb?']],
  ['de', 'Was haben Sie gebaut und wie lief es?', ['Was haben Sie gebaut', 'Wie lief es?']],
  [
    'de',
    'Wie lange waren Sie dort und wo arbeiten Sie heute?',
    ['Wie lange waren Sie dort', 'Wo arbeiten Sie heute?'],
  ],
  [
    'de',
    'Wie lange ist Ihre Kündigungsfrist und wann können Sie anfangen?',
    ['Wie lange ist Ihre Kündigungsfrist', 'Wann können Sie anfangen?'],
  ],
  [
    'de',
    'Was reizt Sie an Fähren und welche Erfahrung bringen Sie mit?',
    ['Was reizt Sie an Fähren', 'Welche Erfahrung bringen Sie mit?'],
  ],
  ['de', 'Was war das Ziel und wer hat entschieden?', ['Was war das Ziel', 'Wer hat entschieden?']],
  // German: one ask, as its question words are only listed, a scene is only set, or a short
  // abbreviation is no sentence's end.
  [
    'de',
    'Beschreiben Sie, was, wie und warum Sie es geändert haben.',
    ['Beschreiben Sie, was, wie und warum Sie es geändert haben.'],
  ],
  // Nor is a word that asks only where it's needed or possible.
  [
    'de',
    'Beschreiben Sie Ihre Aufgaben und wo möglich Ihre Ergebnisse.',
    ['Beschreiben Sie Ihre Aufgaben und wo möglich Ihre Ergebnisse.'],
  ],
  [
    'de',
    'Nennen Sie Ihre Werkzeuge und wo nötig die Gründe.',
    ['Nennen Sie Ihre Werkzeuge und wo nötig die Gründe.'],
  ],
  [
    'de',
    'Erklären Sie, was, wie, und warum Sie es geändert haben.',
    ['Erklären Sie, was, wie, und warum Sie es geändert haben.'],
  ],
  ['de', 'Stell dir vor, ein Kunde ruft an. Wie reagierst du?', ['Wie reagierst du?']],
  // Nor is a noun German writes with a capital, though it's spelled as a verb that asks.
  [
    'de',
    'Teil der Rolle sind regelmäßige Reisen. Wärst du dazu bereit?',
    ['Wärst du dazu bereit?'],
  ],
  ['de', 'Teile des Projekts liefen schief. Was haben Sie gelernt?', ['Was haben Sie gelernt?']],
  [
    'de',
    'Beschreiben Sie ein Projekt, z. B. Ihre Abschlussarbeit.',
    ['Beschreiben Sie ein Projekt, z. B. Ihre Abschlussarbeit.'],
  ],
  [
    'de',
    'Nennen Sie Ihre Stärken, d. h. Ihre Fähigkeiten.',
    ['Nennen Sie Ihre Stärken, d. h. Ihre Fähigkeiten.'],
  ],
  [
    'de',
    'Beschreiben Sie Ihre Aufgaben, u. a. Planung und Einkauf.',
    ['Beschreiben Sie Ihre Aufgaben, u. a. Planung und Einkauf.'],
  ],
  ['de', 'Nennen Sie Ihre Rolle bzw. Ihren Titel.', ['Nennen Sie Ihre Rolle bzw. Ihren Titel.']],
  ['de', 'Nennen Sie ggf. Ihre Referenzen.', ['Nennen Sie ggf. Ihre Referenzen.']],
  // A sentence may start with a capital outside A to Z.
  [
    'de',
    'Wir sind ein kleines Team. Über welches Projekt möchten Sie sprechen?',
    ['Über welches Projekt möchten Sie sprechen?'],
  ],

  // French: telling them to answer.
  [
    'fr',
    'Pourquoi Northwind ? Décrivez un projet que vous avez mené.',
    ['Pourquoi Northwind ?', 'Décrivez un projet que vous avez mené.'],
  ],
  [
    'fr',
    'Pourquoi ce poste ? Expliquez votre parcours.',
    ['Pourquoi ce poste ?', 'Expliquez votre parcours.'],
  ],
  [
    'fr',
    'Qu’est-ce qui vous motive ? Racontez une situation difficile.',
    ['Qu’est-ce qui vous motive ?', 'Racontez une situation difficile.'],
  ],
  [
    'fr',
    'Pourquoi nous ? Parlez-nous de votre dernier projet.',
    ['Pourquoi nous ?', 'Parlez-nous de votre dernier projet.'],
  ],
  [
    'fr',
    'Pourquoi maintenant ? Présentez votre parcours en quelques lignes.',
    ['Pourquoi maintenant ?', 'Présentez votre parcours en quelques lignes.'],
  ],
  [
    'fr',
    'Quel est votre rôle ? Partagez un exemple concret.',
    ['Quel est votre rôle ?', 'Partagez un exemple concret.'],
  ],
  [
    'fr',
    'Pourquoi ce métier ? Donnez un exemple de votre travail.',
    ['Pourquoi ce métier ?', 'Donnez un exemple de votre travail.'],
  ],
  [
    'fr',
    'Quelles sont vos forces ? Citez trois outils que vous maîtrisez.',
    ['Quelles sont vos forces ?', 'Citez trois outils que vous maîtrisez.'],
  ],
  [
    'fr',
    'Où habitez-vous ? Indiquez votre date de disponibilité.',
    ['Où habitez-vous ?', 'Indiquez votre date de disponibilité.'],
  ],
  [
    'fr',
    'Pourquoi ce secteur ? Détaillez votre expérience en planification.',
    ['Pourquoi ce secteur ?', 'Détaillez votre expérience en planification.'],
  ],
  [
    'fr',
    'Pourquoi nous ? Merci de décrire votre parcours.',
    ['Pourquoi nous ?', 'Merci de décrire votre parcours.'],
  ],
  [
    'fr',
    'Pourquoi ce poste ? Veuillez expliquer votre motivation.',
    ['Pourquoi ce poste ?', 'Veuillez expliquer votre motivation.'],
  ],
  [
    'fr',
    'Pourquoi nous ? Brièvement, racontez une réussite.',
    ['Pourquoi nous ?', 'Brièvement, racontez une réussite.'],
  ],
  // French: two asks joined by "et".
  ['fr', 'Qu’avez-vous appris et pourquoi ?', ['Qu’avez-vous appris', 'Pourquoi ?']],
  [
    'fr',
    'Quel projet avez-vous mené et comment l’avez-vous organisé ?',
    ['Quel projet avez-vous mené', 'Comment l’avez-vous organisé ?'],
  ],
  [
    'fr',
    'Quel est votre poste actuel et où travaillez-vous ?',
    ['Quel est votre poste actuel', 'Où travaillez-vous ?'],
  ],
  [
    'fr',
    'Quel est votre préavis et quand pouvez-vous commencer ?',
    ['Quel est votre préavis', 'Quand pouvez-vous commencer ?'],
  ],
  [
    'fr',
    'Pourquoi ce poste et quelles compétences apportez-vous ?',
    ['Pourquoi ce poste', 'Quelles compétences apportez-vous ?'],
  ],
  [
    'fr',
    'Quelle équipe avez-vous dirigée et combien de personnes y travaillaient ?',
    ['Quelle équipe avez-vous dirigée', 'Combien de personnes y travaillaient ?'],
  ],
  // French: one ask.
  [
    'fr',
    'Expliquez quoi, comment et pourquoi vous avez changé le planning.',
    ['Expliquez quoi, comment et pourquoi vous avez changé le planning.'],
  ],
  [
    'fr',
    'Expliquez comment, et pourquoi, vous avez changé le planning.',
    ['Expliquez comment, et pourquoi, vous avez changé le planning.'],
  ],
  [
    'fr',
    'Décrivez votre rôle et ce que vous avez appris.',
    ['Décrivez votre rôle et ce que vous avez appris.'],
  ],
  [
    'fr',
    'Décrivez votre approche et quand c’est possible vos résultats.',
    ['Décrivez votre approche et quand c’est possible vos résultats.'],
  ],
  ['fr', 'Présente dans trente ports, Northwind recrute. Pourquoi nous ?', ['Pourquoi nous ?']],

  // Spanish: telling them to answer.
  [
    'es',
    '¿Por qué crees que encajas? Cuéntanos retos que has afrontado:',
    ['¿Por qué crees que encajas?', 'Cuéntanos retos que has afrontado'],
  ],
  [
    'es',
    '¿Por qué Northwind? Describe un proyecto que hayas liderado.',
    ['¿Por qué Northwind?', 'Describe un proyecto que hayas liderado.'],
  ],
  [
    'es',
    '¿Por qué este puesto? Explícanos tu trayectoria.',
    ['¿Por qué este puesto?', 'Explícanos tu trayectoria.'],
  ],
  [
    'es',
    '¿Qué te motiva? Háblanos de tu último proyecto.',
    ['¿Qué te motiva?', 'Háblanos de tu último proyecto.'],
  ],
  [
    'es',
    '¿Por qué ahora? Comparte un ejemplo concreto.',
    ['¿Por qué ahora?', 'Comparte un ejemplo concreto.'],
  ],
  [
    'es',
    '¿Cuál es tu rol? Indica tu fecha de disponibilidad.',
    ['¿Cuál es tu rol?', 'Indica tu fecha de disponibilidad.'],
  ],
  [
    'es',
    '¿Por qué nosotros? Menciona tres herramientas que domines.',
    ['¿Por qué nosotros?', 'Menciona tres herramientas que domines.'],
  ],
  [
    'es',
    '¿Qué has aprendido? Enumera tus tareas principales.',
    ['¿Qué has aprendido?', 'Enumera tus tareas principales.'],
  ],
  [
    'es',
    '¿Por qué este sector? Danos un ejemplo de tu trabajo.',
    ['¿Por qué este sector?', 'Danos un ejemplo de tu trabajo.'],
  ],
  [
    'es',
    '¿Qué hiciste? Resume el proyecto en pocas palabras.',
    ['¿Qué hiciste?', 'Resume el proyecto en pocas palabras.'],
  ],
  [
    'es',
    '¿Por qué el puerto? Detalla tu experiencia con horarios.',
    ['¿Por qué el puerto?', 'Detalla tu experiencia con horarios.'],
  ],
  [
    'es',
    '¿Por qué nosotros? Por favor, describe tu experiencia.',
    ['¿Por qué nosotros?', 'Por favor, describe tu experiencia.'],
  ],
  [
    'es',
    '¿Por qué ahora? Brevemente, cuéntanos tu historia.',
    ['¿Por qué ahora?', 'Brevemente, cuéntanos tu historia.'],
  ],
  // A question may start after a full stop with its opening mark.
  ['es', 'Trabajamos en el puerto. ¿Por qué quieres unirte?', ['¿Por qué quieres unirte?']],
  // Spanish: two asks joined by "y".
  [
    'es',
    '¿Qué proyecto lideraste y qué aprendiste?',
    ['¿Qué proyecto lideraste', 'Qué aprendiste?'],
  ],
  [
    'es',
    '¿Qué te atrae del puesto y por qué ahora?',
    ['¿Qué te atrae del puesto', 'Por qué ahora?'],
  ],
  [
    'es',
    '¿Qué herramienta usas y cómo la aprendiste?',
    ['¿Qué herramienta usas', 'Cómo la aprendiste?'],
  ],
  [
    'es',
    '¿Cuál es tu puesto actual y dónde trabajas?',
    ['¿Cuál es tu puesto actual', 'Dónde trabajas?'],
  ],
  [
    'es',
    '¿Cuál es tu preaviso y cuándo podrías empezar?',
    ['¿Cuál es tu preaviso', 'Cuándo podrías empezar?'],
  ],
  ['es', '¿Qué te motiva y cuáles son tus metas?', ['¿Qué te motiva', 'Cuáles son tus metas?']],
  [
    'es',
    '¿Qué proyecto lideraste y quién lo aprobó?',
    ['¿Qué proyecto lideraste', 'Quién lo aprobó?'],
  ],
  [
    'es',
    '¿Qué equipo dirigiste y cuántas personas había?',
    ['¿Qué equipo dirigiste', 'Cuántas personas había?'],
  ],
  // Spanish: one ask, as "como" without its accent asks nothing, and listed question words are one.
  ['es', '¿Trabajaste como capitán y como piloto?', ['¿Trabajaste como capitán y como piloto?']],
  [
    'es',
    'Explica qué, cómo y por qué cambiaste el horario.',
    ['Explica qué, cómo y por qué cambiaste el horario.'],
  ],
  [
    'es',
    'Cuenta con un equipo de veinte personas. ¿Por qué te interesa?',
    ['¿Por qué te interesa?'],
  ],
  ['es', 'Detalle importante: el puesto es remoto. ¿Dónde vives?', ['¿Dónde vives?']],
  [
    'es',
    'Describe tu papel y cuando sea posible tus resultados.',
    ['Describe tu papel y cuando sea posible tus resultados.'],
  ],
  // Dutch: telling them to answer.
  [
    'nl',
    'Waarom Northwind? Beschrijf een project dat je hebt geleid.',
    ['Waarom Northwind?', 'Beschrijf een project dat je hebt geleid.'],
  ],
  [
    'nl',
    'Waarom deze rol? Omschrijf je huidige taken.',
    ['Waarom deze rol?', 'Omschrijf je huidige taken.'],
  ],
  [
    'nl',
    'Wat drijft je? Vertel ons over je laatste project.',
    ['Wat drijft je?', 'Vertel ons over je laatste project.'],
  ],
  [
    'nl',
    'Waarom nu? Leg uit wat je zou veranderen.',
    ['Waarom nu?', 'Leg uit wat je zou veranderen.'],
  ],
  ['nl', 'Waarom wij? Licht je keuze toe.', ['Waarom wij?', 'Licht je keuze toe.']],
  [
    'nl',
    'Wat is je rol? Geef een voorbeeld uit je werk.',
    ['Wat is je rol?', 'Geef een voorbeeld uit je werk.'],
  ],
  [
    'nl',
    'Waarom deze sector? Noem drie sterke punten.',
    ['Waarom deze sector?', 'Noem drie sterke punten.'],
  ],
  [
    'nl',
    'Waarom de haven? Deel een concreet voorbeeld.',
    ['Waarom de haven?', 'Deel een concreet voorbeeld.'],
  ],
  [
    'nl',
    'Wat heb je gebouwd? Vat je project kort samen.',
    ['Wat heb je gebouwd?', 'Vat je project kort samen.'],
  ],
  // Dutch: two asks joined by "en".
  [
    'nl',
    'Wat heb je gebouwd en wat zou je anders doen?',
    ['Wat heb je gebouwd', 'Wat zou je anders doen?'],
  ],
  [
    'nl',
    'Waar werk je nu en wat heb je er geleerd?',
    ['Waar werk je nu', 'Wat heb je er geleerd?'],
  ],
  ['nl', 'Welk project was je grootste en waarom?', ['Welk project was je grootste', 'Waarom?']],
  ['nl', 'Wat heb je gemaakt en hoe ging het?', ['Wat heb je gemaakt', 'Hoe ging het?']],
  [
    'nl',
    'Hoe lang werkte je daar en waar werk je nu?',
    ['Hoe lang werkte je daar', 'Waar werk je nu?'],
  ],
  [
    'nl',
    'Wat is je opzegtermijn en wanneer kun je beginnen?',
    ['Wat is je opzegtermijn', 'Wanneer kun je beginnen?'],
  ],
  [
    'nl',
    'Wat trekt je aan in de rol en welke ervaring breng je mee?',
    ['Wat trekt je aan in de rol', 'Welke ervaring breng je mee?'],
  ],
  ['nl', 'Wat was het doel en wie besliste?', ['Wat was het doel', 'Wie besliste?']],
  [
    'nl',
    'Welk team leidde je en hoeveel mensen werkten er?',
    ['Welk team leidde je', 'Hoeveel mensen werkten er?'],
  ],
  // Dutch: one ask.
  ['nl', 'Deel van je werk is reizen. Ben je daartoe bereid?', ['Ben je daartoe bereid?']],
  [
    'nl',
    'Licht en ruimte zijn belangrijk voor ons. Waarom wil je hier werken?',
    ['Waarom wil je hier werken?'],
  ],
  // "wat" is "some" too, and a word that asks only where it's needed or
  // possible asks nothing.
  ['nl', 'Spreek je Engels en wat Duits?', ['Spreek je Engels en wat Duits?']],
  ['nl', 'Heb je ervaring met Java en wat Python?', ['Heb je ervaring met Java en wat Python?']],
  [
    'nl',
    'Beschrijf je aanpak en waar mogelijk je resultaten.',
    ['Beschrijf je aanpak en waar mogelijk je resultaten.'],
  ],
  [
    'nl',
    'Noem je taken en wanneer nodig je hulpmiddelen.',
    ['Noem je taken en wanneer nodig je hulpmiddelen.'],
  ],
  [
    'nl',
    'Leg uit wat, hoe en waarom je het hebt veranderd.',
    ['Leg uit wat, hoe en waarom je het hebt veranderd.'],
  ],

  // Portuguese: telling them to answer.
  [
    'pt',
    'Por que a Northwind? Descreva um projeto que liderou.',
    ['Por que a Northwind?', 'Descreva um projeto que liderou.'],
  ],
  [
    'pt',
    'Por que esta vaga? Conte-nos sobre a sua trajetória.',
    ['Por que esta vaga?', 'Conte-nos sobre a sua trajetória.'],
  ],
  ['pt', 'O que o motiva? Explique a sua escolha.', ['O que o motiva?', 'Explique a sua escolha.']],
  [
    'pt',
    'Por que agora? Fale-nos do seu último projeto.',
    ['Por que agora?', 'Fale-nos do seu último projeto.'],
  ],
  [
    'pt',
    'Qual é o seu papel? Partilhe um exemplo concreto.',
    ['Qual é o seu papel?', 'Partilhe um exemplo concreto.'],
  ],
  [
    'pt',
    'Por que nós? Indique a sua data de disponibilidade.',
    ['Por que nós?', 'Indique a sua data de disponibilidade.'],
  ],
  [
    'pt',
    'Por que este setor? Mencione três ferramentas que domina.',
    ['Por que este setor?', 'Mencione três ferramentas que domina.'],
  ],
  [
    'pt',
    'O que aprendeu? Enumere as suas tarefas principais.',
    ['O que aprendeu?', 'Enumere as suas tarefas principais.'],
  ],
  [
    'pt',
    'O que fez? Resuma o projeto em poucas palavras.',
    ['O que fez?', 'Resuma o projeto em poucas palavras.'],
  ],
  [
    'pt',
    'Quais são os seus pontos fortes? Cite três exemplos.',
    ['Quais são os seus pontos fortes?', 'Cite três exemplos.'],
  ],
  [
    'pt',
    'Por que o porto? Dê-nos um exemplo do seu trabalho.',
    ['Por que o porto?', 'Dê-nos um exemplo do seu trabalho.'],
  ],
  [
    'pt',
    'Por que nós? Por favor, descreva a sua experiência.',
    ['Por que nós?', 'Por favor, descreva a sua experiência.'],
  ],
  [
    'pt',
    'Por que agora? Brevemente, conte-nos a sua história.',
    ['Por que agora?', 'Brevemente, conte-nos a sua história.'],
  ],
  // Portuguese: two asks joined by "e".
  ['pt', 'Que projeto liderou e o que aprendeu?', ['Que projeto liderou', 'O que aprendeu?']],
  ['pt', 'O que o atrai na vaga e por que agora?', ['O que o atrai na vaga', 'Por que agora?']],
  ['pt', 'Qual é o seu cargo e porquê?', ['Qual é o seu cargo', 'Porquê?']],
  [
    'pt',
    'Qual é o seu cargo atual e onde trabalha?',
    ['Qual é o seu cargo atual', 'Onde trabalha?'],
  ],
  [
    'pt',
    'Qual é o seu pré-aviso e quando pode começar?',
    ['Qual é o seu pré-aviso', 'Quando pode começar?'],
  ],
  ['pt', 'O que o motiva e qual é o seu objetivo?', ['O que o motiva', 'Qual é o seu objetivo?']],
  [
    'pt',
    'O que o motiva e quais são as suas metas?',
    ['O que o motiva', 'Quais são as suas metas?'],
  ],
  ['pt', 'Que projeto liderou e quem o aprovou?', ['Que projeto liderou', 'Quem o aprovou?']],
  [
    'pt',
    'Que equipa dirigiu e quantas pessoas havia?',
    ['Que equipa dirigiu', 'Quantas pessoas havia?'],
  ],
  // Portuguese: one ask.
  ['pt', 'Trabalhou como capitão e como piloto?', ['Trabalhou como capitão e como piloto?']],
  ['pt', 'Explique o que fez e porque o fez.', ['Explique o que fez e porque o fez.']],
  [
    'pt',
    'Descreva o seu papel e quando possível os seus resultados.',
    ['Descreva o seu papel e quando possível os seus resultados.'],
  ],
  [
    'pt',
    'Descreva a abordagem e onde possível os números.',
    ['Descreva a abordagem e onde possível os números.'],
  ],
  [
    'pt',
    'Conta com uma equipa de vinte pessoas. Por que lhe interessa?',
    ['Por que lhe interessa?'],
  ],
  ['pt', 'Fala-se inglês no escritório. Que línguas fala?', ['Que línguas fala?']],
  [
    'pt',
    'De segunda a sexta, a equipa trabalha no porto. Por que quer juntar-se?',
    ['Por que quer juntar-se?'],
  ],
  [
    'pt',
    'Explique o que, onde e quando mudou o horário.',
    ['Explique o que, onde e quando mudou o horário.'],
  ],

  // Italian: telling them to answer.
  [
    'it',
    'Perché Northwind? Descrivi un progetto che hai guidato.',
    ['Perché Northwind?', 'Descrivi un progetto che hai guidato.'],
  ],
  [
    'it',
    'Perché questo ruolo? Raccontaci il tuo percorso.',
    ['Perché questo ruolo?', 'Raccontaci il tuo percorso.'],
  ],
  ['it', 'Cosa ti motiva? Spiega la tua scelta.', ['Cosa ti motiva?', 'Spiega la tua scelta.']],
  [
    'it',
    'Perché ora? Condividi un esempio concreto.',
    ['Perché ora?', 'Condividi un esempio concreto.'],
  ],
  [
    'it',
    'Qual è il tuo ruolo? Indica la tua data di disponibilità.',
    ['Qual è il tuo ruolo?', 'Indica la tua data di disponibilità.'],
  ],
  [
    'it',
    'Perché noi? Elenca tre strumenti che conosci bene.',
    ['Perché noi?', 'Elenca tre strumenti che conosci bene.'],
  ],
  [
    'it',
    'Perché il porto? Parlaci del tuo ultimo progetto.',
    ['Perché il porto?', 'Parlaci del tuo ultimo progetto.'],
  ],
  [
    'it',
    'Perché questo settore? Dacci un esempio del tuo lavoro.',
    ['Perché questo settore?', 'Dacci un esempio del tuo lavoro.'],
  ],
  [
    'it',
    'Cosa hai fatto? Riassumi il progetto in poche parole.',
    ['Cosa hai fatto?', 'Riassumi il progetto in poche parole.'],
  ],
  [
    'it',
    'Quali sono i tuoi punti di forza? Cita tre esempi.',
    ['Quali sono i tuoi punti di forza?', 'Cita tre esempi.'],
  ],
  [
    'it',
    'Perché noi? Per favore, descrivi la tua esperienza.',
    ['Perché noi?', 'Per favore, descrivi la tua esperienza.'],
  ],
  [
    'it',
    'Perché ora? Brevemente, raccontaci la tua storia.',
    ['Perché ora?', 'Brevemente, raccontaci la tua storia.'],
  ],
  [
    'it',
    'Perché il mare? Gentilmente, indichi la sua disponibilità.',
    ['Perché il mare?', 'Gentilmente, indichi la sua disponibilità.'],
  ],
  // Italian: two asks joined by "e".
  [
    'it',
    'Che progetto hai guidato e cosa hai imparato?',
    ['Che progetto hai guidato', 'Cosa hai imparato?'],
  ],
  [
    'it',
    'Cosa ti attrae del ruolo e che cosa cambieresti?',
    ['Cosa ti attrae del ruolo', 'Che cosa cambieresti?'],
  ],
  [
    'it',
    'Quale progetto è stato il più grande e perché?',
    ['Quale progetto è stato il più grande', 'Perché?'],
  ],
  [
    'it',
    'Qual è il tuo ruolo attuale e dove lavori?',
    ['Qual è il tuo ruolo attuale', 'Dove lavori?'],
  ],
  [
    'it',
    'Qual è il tuo preavviso e quando puoi iniziare?',
    ['Qual è il tuo preavviso', 'Quando puoi iniziare?'],
  ],
  [
    'it',
    'Cosa ti motiva e quali sono i tuoi obiettivi?',
    ['Cosa ti motiva', 'Quali sono i tuoi obiettivi?'],
  ],
  [
    'it',
    'Che progetto hai guidato e chi lo ha approvato?',
    ['Che progetto hai guidato', 'Chi lo ha approvato?'],
  ],
  [
    'it',
    'Che squadra hai diretto e quante persone c’erano?',
    ['Che squadra hai diretto', 'Quante persone c’erano?'],
  ],
  // Italian: one ask.
  [
    'it',
    'Hai lavorato come capitano e come pilota?',
    ['Hai lavorato come capitano e come pilota?'],
  ],
  [
    'it',
    'Descrivi il tuo ruolo e quando possibile i risultati.',
    ['Descrivi il tuo ruolo e quando possibile i risultati.'],
  ],
  [
    'it',
    'Descrivi l’approccio e dove possibile i numeri.',
    ['Descrivi l’approccio e dove possibile i numeri.'],
  ],
  ['it', 'Racconti di mare sono la nostra storia. Perché vuoi unirti?', ['Perché vuoi unirti?']],
  [
    'it',
    'Spiega cosa, dove e quando hai cambiato l’orario.',
    ['Spiega cosa, dove e quando hai cambiato l’orario.'],
  ],

  // Swedish: telling them to answer.
  [
    'sv',
    'Varför Northwind? Beskriv ett projekt som du har lett.',
    ['Varför Northwind?', 'Beskriv ett projekt som du har lett.'],
  ],
  [
    'sv',
    'Varför den här rollen? Berätta om din bakgrund.',
    ['Varför den här rollen?', 'Berätta om din bakgrund.'],
  ],
  ['sv', 'Vad driver dig? Förklara ditt val.', ['Vad driver dig?', 'Förklara ditt val.']],
  ['sv', 'Varför nu? Dela ett konkret exempel.', ['Varför nu?', 'Dela ett konkret exempel.']],
  [
    'sv',
    'Vad är din roll? Ge ett exempel från ditt arbete.',
    ['Vad är din roll?', 'Ge ett exempel från ditt arbete.'],
  ],
  ['sv', 'Varför oss? Ange när du kan börja.', ['Varför oss?', 'Ange när du kan börja.']],
  [
    'sv',
    'Varför den här branschen? Nämn tre styrkor.',
    ['Varför den här branschen?', 'Nämn tre styrkor.'],
  ],
  [
    'sv',
    'Vad har du byggt? Sammanfatta projektet kort.',
    ['Vad har du byggt?', 'Sammanfatta projektet kort.'],
  ],
  [
    'sv',
    'Varför hamnen? Redogör för din erfarenhet.',
    ['Varför hamnen?', 'Redogör för din erfarenhet.'],
  ],
  [
    'sv',
    'Varför oss? Lista tre verktyg du behärskar.',
    ['Varför oss?', 'Lista tre verktyg du behärskar.'],
  ],
  [
    'sv',
    'Varför oss? Vänligen beskriv din erfarenhet.',
    ['Varför oss?', 'Vänligen beskriv din erfarenhet.'],
  ],
  [
    'sv',
    'Varför nu? Var vänlig och berätta din historia.',
    ['Varför nu?', 'Var vänlig och berätta din historia.'],
  ],
  // Swedish: two asks joined by "och".
  [
    'sv',
    'Vad har du byggt och vad skulle du göra annorlunda?',
    ['Vad har du byggt', 'Vad skulle du göra annorlunda?'],
  ],
  [
    'sv',
    'Vilket projekt var ditt största och varför?',
    ['Vilket projekt var ditt största', 'Varför?'],
  ],
  ['sv', 'Vad har du gjort och hur gick det?', ['Vad har du gjort', 'Hur gick det?']],
  [
    'sv',
    'Vad är din uppsägningstid och när kan du börja?',
    ['Vad är din uppsägningstid', 'När kan du börja?'],
  ],
  [
    'sv',
    'Vad lockar dig med rollen och vilken erfarenhet tar du med dig?',
    ['Vad lockar dig med rollen', 'Vilken erfarenhet tar du med dig?'],
  ],
  ['sv', 'Vad var målet och vem bestämde?', ['Vad var målet', 'Vem bestämde?']],
  // Swedish: one ask.
  [
    'sv',
    'Arbetade du som kapten och var du ansvarig för besättningen?',
    ['Arbetade du som kapten och var du ansvarig för besättningen?'],
  ],
  [
    'sv',
    'Lista över förmåner finns på vår sida. Varför vill du arbeta här?',
    ['Varför vill du arbeta här?'],
  ],
  [
    'sv',
    'Beskriv din roll och när det är möjligt dina resultat.',
    ['Beskriv din roll och när det är möjligt dina resultat.'],
  ],
  [
    'sv',
    'Beskriv ett verktyg, t.ex. Kajlogg eller Ankarplan, som du har byggt.',
    ['Beskriv ett verktyg, t.ex. Kajlogg eller Ankarplan, som du har byggt.'],
  ],
  [
    'sv',
    'Beskriv ett verktyg, t. ex. Kajlogg eller Ankarplan, som du har byggt.',
    ['Beskriv ett verktyg, t. ex. Kajlogg eller Ankarplan, som du har byggt.'],
  ],
  [
    'sv',
    'Beskriv ditt arbete med våra system, bl. a. Kajlogg och Ankarplan.',
    ['Beskriv ditt arbete med våra system, bl. a. Kajlogg och Ankarplan.'],
  ],
  [
    'sv',
    'Nämn ditt senaste uppdrag, dvs. Northwind eller ett annat rederi.',
    ['Nämn ditt senaste uppdrag, dvs. Northwind eller ett annat rederi.'],
  ],
  [
    'sv',
    'Nämn ditt senaste uppdrag, d. v. s. Northwind eller ett annat rederi.',
    ['Nämn ditt senaste uppdrag, d. v. s. Northwind eller ett annat rederi.'],
  ],
  [
    'sv',
    'Förklara vad, hur och varför du ändrade schemat.',
    ['Förklara vad, hur och varför du ändrade schemat.'],
  ],

  // Norwegian: telling them to answer.
  [
    'no',
    'Hvorfor Northwind? Beskriv et prosjekt du har ledet.',
    ['Hvorfor Northwind?', 'Beskriv et prosjekt du har ledet.'],
  ],
  [
    'no',
    'Hvorfor denne rollen? Fortell oss om bakgrunnen din.',
    ['Hvorfor denne rollen?', 'Fortell oss om bakgrunnen din.'],
  ],
  ['no', 'Hva driver deg? Forklar valget ditt.', ['Hva driver deg?', 'Forklar valget ditt.']],
  ['no', 'Hvorfor nå? Del et konkret eksempel.', ['Hvorfor nå?', 'Del et konkret eksempel.']],
  [
    'no',
    'Hva er rollen din? Gi et eksempel fra arbeidet ditt.',
    ['Hva er rollen din?', 'Gi et eksempel fra arbeidet ditt.'],
  ],
  ['no', 'Hvorfor oss? Oppgi når du kan begynne.', ['Hvorfor oss?', 'Oppgi når du kan begynne.']],
  [
    'no',
    'Hvorfor denne bransjen? Nevn tre styrker.',
    ['Hvorfor denne bransjen?', 'Nevn tre styrker.'],
  ],
  [
    'no',
    'Hva har du bygget? Oppsummer prosjektet kort.',
    ['Hva har du bygget?', 'Oppsummer prosjektet kort.'],
  ],
  [
    'no',
    'Hvorfor havnen? Redegjør for erfaringen din.',
    ['Hvorfor havnen?', 'Redegjør for erfaringen din.'],
  ],
  [
    'no',
    'Hvorfor oss? List opp tre verktøy du behersker.',
    ['Hvorfor oss?', 'List opp tre verktøy du behersker.'],
  ],
  [
    'no',
    'Hvorfor nå? Vennligst beskriv erfaringen din.',
    ['Hvorfor nå?', 'Vennligst beskriv erfaringen din.'],
  ],
  // Norwegian: two asks joined by "og".
  [
    'no',
    'Hva har du bygget og hva ville du gjort annerledes?',
    ['Hva har du bygget', 'Hva ville du gjort annerledes?'],
  ],
  [
    'no',
    'Hvilket prosjekt var ditt største og hvorfor?',
    ['Hvilket prosjekt var ditt største', 'Hvorfor?'],
  ],
  ['no', 'Hva har du laget og hvordan gikk det?', ['Hva har du laget', 'Hvordan gikk det?']],
  [
    'no',
    'Hvor lenge jobbet du der og hvor jobber du nå?',
    ['Hvor lenge jobbet du der', 'Hvor jobber du nå?'],
  ],
  [
    'no',
    'Hva er oppsigelsestiden din og når kan du begynne?',
    ['Hva er oppsigelsestiden din', 'Når kan du begynne?'],
  ],
  [
    'no',
    'Hva tiltrekker deg ved rollen og hvilken erfaring tar du med deg?',
    ['Hva tiltrekker deg ved rollen', 'Hvilken erfaring tar du med deg?'],
  ],
  ['no', 'Hva var målet og hvem bestemte?', ['Hva var målet', 'Hvem bestemte?']],
  // Norwegian: one ask.
  ['no', 'Del av jobben er å reise. Er du villig til det?', ['Er du villig til det?']],
  [
    'no',
    'Beskriv rollen din og når det er mulig resultatene dine.',
    ['Beskriv rollen din og når det er mulig resultatene dine.'],
  ],
  [
    'no',
    'Beskriv tilnærmingen og hvor det er mulig tallene.',
    ['Beskriv tilnærmingen og hvor det er mulig tallene.'],
  ],
  [
    'no',
    'Beskriv et verktøy, f.eks. Kaiplan eller Fergelogg, som du har bygget.',
    ['Beskriv et verktøy, f.eks. Kaiplan eller Fergelogg, som du har bygget.'],
  ],
  [
    'no',
    'Beskriv et verktøy, f. eks. Kaiplan eller Fergelogg, som du har bygget.',
    ['Beskriv et verktøy, f. eks. Kaiplan eller Fergelogg, som du har bygget.'],
  ],
  [
    'no',
    'Forklar hva, hvordan og hvorfor du endret planen.',
    ['Forklar hva, hvordan og hvorfor du endret planen.'],
  ],

  // Danish: telling them to answer.
  [
    'da',
    'Hvorfor Northwind? Beskriv et projekt, du har ledet.',
    ['Hvorfor Northwind?', 'Beskriv et projekt, du har ledet.'],
  ],
  [
    'da',
    'Hvorfor denne rolle? Fortæl os om din baggrund.',
    ['Hvorfor denne rolle?', 'Fortæl os om din baggrund.'],
  ],
  ['da', 'Hvad driver dig? Forklar dit valg.', ['Hvad driver dig?', 'Forklar dit valg.']],
  ['da', 'Hvorfor nu? Del et konkret eksempel.', ['Hvorfor nu?', 'Del et konkret eksempel.']],
  [
    'da',
    'Hvad er din rolle? Giv et eksempel fra dit arbejde.',
    ['Hvad er din rolle?', 'Giv et eksempel fra dit arbejde.'],
  ],
  [
    'da',
    'Hvorfor os? Angiv, hvornår du kan starte.',
    ['Hvorfor os?', 'Angiv, hvornår du kan starte.'],
  ],
  [
    'da',
    'Hvorfor denne branche? Nævn tre styrker.',
    ['Hvorfor denne branche?', 'Nævn tre styrker.'],
  ],
  [
    'da',
    'Hvad har du bygget? Opsummer projektet kort.',
    ['Hvad har du bygget?', 'Opsummer projektet kort.'],
  ],
  [
    'da',
    'Hvorfor havnen? Redegør for din erfaring.',
    ['Hvorfor havnen?', 'Redegør for din erfaring.'],
  ],
  ['da', 'Hvad har du lært? Uddyb dit svar.', ['Hvad har du lært?', 'Uddyb dit svar.']],
  [
    'da',
    'Hvorfor nu? Venligst angiv dit opsigelsesvarsel.',
    ['Hvorfor nu?', 'Venligst angiv dit opsigelsesvarsel.'],
  ],
  // Danish: two asks joined by "og".
  [
    'da',
    'Hvad har du bygget, og hvad ville du gøre anderledes?',
    ['Hvad har du bygget', 'Hvad ville du gøre anderledes?'],
  ],
  [
    'da',
    'Hvilket projekt var dit største og hvorfor?',
    ['Hvilket projekt var dit største', 'Hvorfor?'],
  ],
  ['da', 'Hvad har du lavet og hvordan gik det?', ['Hvad har du lavet', 'Hvordan gik det?']],
  [
    'da',
    'Hvor længe arbejdede du der og hvor arbejder du nu?',
    ['Hvor længe arbejdede du der', 'Hvor arbejder du nu?'],
  ],
  [
    'da',
    'Hvad er dit opsigelsesvarsel og hvornår kan du starte?',
    ['Hvad er dit opsigelsesvarsel', 'Hvornår kan du starte?'],
  ],
  [
    'da',
    'Hvad tiltrækker dig ved rollen og hvilken erfaring har du med?',
    ['Hvad tiltrækker dig ved rollen', 'Hvilken erfaring har du med?'],
  ],
  ['da', 'Hvad var målet og hvem besluttede?', ['Hvad var målet', 'Hvem besluttede?']],
  // Danish: one ask.
  ['da', 'Del af jobbet er at rejse. Er du villig til det?', ['Er du villig til det?']],
  [
    'da',
    'Beskriv din rolle og hvor det er muligt dine resultater.',
    ['Beskriv din rolle og hvor det er muligt dine resultater.'],
  ],
  [
    'da',
    'Beskriv din rolle og når det er muligt dine resultater.',
    ['Beskriv din rolle og når det er muligt dine resultater.'],
  ],
  [
    'da',
    'Beskriv et værktøj, f.eks. Kajplan eller Færgelog, som du har bygget.',
    ['Beskriv et værktøj, f.eks. Kajplan eller Færgelog, som du har bygget.'],
  ],
  [
    'da',
    'Beskriv et værktøj, f. eks. Kajplan eller Færgelog, som du har bygget.',
    ['Beskriv et værktøj, f. eks. Kajplan eller Færgelog, som du har bygget.'],
  ],
  [
    'da',
    'Forklar hvad, hvordan og hvorfor du ændrede planen.',
    ['Forklar hvad, hvordan og hvorfor du ændrede planen.'],
  ],
];

/** Some words as a whole wording reads them, in any case. */
const reads = (source: string) => new RegExp(source, 'iu');

describe('splitting a question in another language into its parts', () => {
  it('splits each question in the set into its parts, in its own language', () => {
    expect(
      SET.map(([language, question]) => [language, question, partsOf(question, language)]),
    ).toEqual(SET);
  });

  it('has a question in the set for every wording, so none is there unchecked', () => {
    const unread = Object.entries(ASKING_IN).flatMap(([language, asking]) => {
      const rows = SET.filter(([asked]) => asked === language);
      const tells = asking.tells.filter(
        (tell) =>
          !rows.some(([, , parts]) =>
            parts.some((part) =>
              reads(
                String.raw`^(?:(?:${asking.softens.join('|')})\s+)*(?:${tell})(?!${LETTER})`,
              ).test(part),
            ),
          ),
      );
      const softens = asking.softens.filter(
        (soft) =>
          !rows.some(([, , parts]) =>
            parts.some((part) =>
              reads(String.raw`^(?:${soft})\s+(?:${asking.tells.join('|')})(?!${LETTER})`).test(
                part,
              ),
            ),
          ),
      );
      const asks = asking.asks.filter(
        (ask) =>
          !rows.some(
            ([, question, parts]) =>
              parts.length > 1 &&
              reads(String.raw`(?<!${LETTER})${asking.and} (?:${ask})(?!${LETTER})`).test(question),
          ),
      );
      const asksNothing = asking.asksNothing.filter(
        (nothing) =>
          !rows.some(([, question]) =>
            reads(String.raw`(?<!${LETTER})${asking.and} (?:${nothing})`).test(question),
          ),
      );
      return [...tells, ...softens, ...asks, ...asksNothing].map(
        (wording) => `${language}: ${wording}`,
      );
    });
    expect(unread).toEqual([]);
  });

  it('reads a language’s words only on a question in it', () => {
    const asked = 'Wie lange ist Ihre Kündigungsfrist und wann können Sie anfangen?';
    expect(partsOf(asked)).toEqual([asked]);
    expect(partsOf(asked, 'fr')).toEqual([asked]);
    expect(partsOf(asked, 'de')).toHaveLength(2);
  });

  it('reads the question in the language its draft is written in', () => {
    const asked = 'Wie lange ist Ihre Kündigungsfrist und wann können Sie anfangen?';
    expect(askedOf({ question: asked, entry: typedOnCard('Drei Monate.') })).toMatchObject({
      parts: ['Wie lange ist Ihre Kündigungsfrist', 'Wann können Sie anfangen?'],
      language: 'de',
    });
  });
});
