import { describe, expect, it } from 'vitest';
import { fileAsked } from './file-asked';

/* Which file a label asks for: the resume, or one the site reads to fill its own form from. */

describe('a file asked for in another language', () => {
  it.each([
    'Lebenslauf (bitte ausfüllen)',
    'Lebenslauf: unbedingt ausfüllen',
    'Lebenslauf – ausfüllen ist Pflicht',
    'Lebenslauf (ausfüllen erforderlich)',
    'CV (à remplir)',
    'CV (doit être rempli)',
    'CV, doit être complété',
    'CV (à compléter)',
    'CV et lettre (doivent être remplis)',
    'CV (remplissage obligatoire)',
    'CV (à remplir obligatoirement)',
    'Currículum (por rellenar)',
    'Currículum (a completar)',
    'CV (debe rellenarse)',
    'CV (debe completarse)',
    'CV (relleno obligatorio)',
    'CV (rellenado obligatorio)',
    'CV (verplicht invullen)',
    'CV: invullen is verplicht',
    'CV (preenchimento obrigatório)',
    'Anexe seu CV (campo de preenchimento obrigatório)',
    'CV (a preencher)',
    'CV (por preencher)',
    'CV deve ser preenchido *',
    'CV (compilazione obbligatoria)',
    'CV (campo da compilare)',
    'CV (måste fyllas i)',
    'CV (ska fyllas i)',
    'CV (skall fyllas i)',
    'CV (obligatoriskt att fylla i)',
    'CV (må fylles ut)',
    'CV (skal fylles ut)',
    'CV (obligatorisk å fylle ut)',
    'CV (skal udfyldes)',
    'CV (må udfyldes)',
    'CV (täytettävä)',
    'CV (do wypełnienia)',
    'CV (wymaga uzupełnienia)',
    'CV (należy uzupełnić)',
    'CV (trzeba wypełnić)',
    'CV (nutno vyplnit)',
    'CV (nutné vyplnit)',
    'CV (třeba vyplnit)',
    'CV (povinné vyplnit)',
    'CV (k vyplnění)',
    'CV (povinné vyplnění)',
  ])('is the resume where its box must be filled in: %s', (label) => {
    expect(fileAsked(label.toLowerCase())).toBe('resume');
  });

  it.each([
    'Bifoga ditt CV och berätta hur du uppfyller kraven',
    'Legg ved CV som viser at du oppfyller kravene',
    'Un CV qui montre que vous remplissez les critères',
    'Un CV montrant que vous remplissez les conditions',
    'Un CV montrant que vous remplissez nos exigences',
    'Anexe um CV que mostre como preenche os requisitos',
    'Liitä CV, joka kertoo miten täytät vaatimukset',
  ])('is the resume where it’s to show they meet the requirements: %s', (label) => {
    expect(fileAsked(label.toLowerCase())).toBe('resume');
  });

  it.each([
    'Formular mit Lebenslauf ausfüllen',
    'Remplir le formulaire à partir de mon CV',
    'Formulaire à remplir avec mon CV',
    'Rellenar el formulario con el CV',
    'CV para rellenar',
    'Formulier invullen met cv',
    'Preencher com o meu CV',
    'Preenchimento automático com CV',
    'Compila con il CV',
    'Fyll i formuläret från ditt CV',
    'Fyll ut skjemaet med CV',
    'Udfyld formularen med dit CV',
    'Täytä lomake CV:n tiedoilla',
    'Wypełnij formularz na podstawie CV',
    'Vyplnit z CV',
  ])('is one the site reads where it says it fills the form from it: %s', (label) => {
    expect(fileAsked(label.toLowerCase())).toBe('unknown');
  });
});
