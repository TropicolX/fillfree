import { describe, expect, it } from 'vitest';
import { companyAsked } from './company-asked';

describe('a company’s name as it’s asked for', () => {
  it('has no legal form, however it’s written, and none of its case, accents or marks', () => {
    for (const name of [
      ...['Pilot & Søner', ' PILOT and soner ', 'Pilot & Söner, Inc.', 'Pilot & Søner Corporation'],
      ...['Pilot & Søner A/S', 'Pilot & Söner AB', 'Pilot & Soner B.V.', 'Pilot & Soner N.V.'],
      ...['Pilot & Söner GmbH', 'Pilot & Söner GmbH & Co. KG', 'Pilot & Söner KGaA'],
      ...['Pilot & Soner S.r.l.', 'Pilot & Soner S.p.A.', 'Pilot & Soner S.à r.l.'],
      ...['Pilot & Soner, S.L.', 'Pilot & Soner S.A. de C.V.', 'Pilot & Soner SA de CV'],
      ...['Pilot & Soner Sp. z o.o.', 'Pilot & Soner Sp. z oo', 'Pilot & Soner s.r.o.'],
      ...['Pilot & Soner Ltda.', 'Pilot & Soner Sdn. Bhd.', 'Pilot & Soner Pty Ltd'],
      ...['Pilot & Soner Pvt. Ltd.', 'Pilot & Soner Private Limited', 'Pilot & Soner L.L.C.'],
      ...['Pilot & Soner Co., Ltd.', 'Pilot & Soner & Co.'],
    ]) {
      expect(companyAsked(name), name).toBe('pilot and soner');
    }
  });

  it('keeps a word that only starts or ends like one, and a name that is one', () => {
    for (const [name, asked] of [
      ['Harbour U.S.A.', 'harbour u s a'],
      ['Harbour USA', 'harbour usa'],
      ['Coastal and Cold', 'coastal and cold'],
      ['Pilot and Company', 'pilot and company'],
      ['Harbour Visa', 'harbour visa'],
      ['AG', 'ag'],
      ['Co Harbour', 'co harbour'],
      ['K & K Inc', 'k and k'],
      ['K Ltd', 'k'],
      ['K.L.L.C.', 'k'],
      ['!', ''],
    ] as const) {
      expect(companyAsked(name), name).toBe(asked);
    }
  });
});
