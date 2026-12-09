import { describe, expect, it } from 'vitest';
import { degreeAndSchool, degreeOf, titleAndCompany } from './roles';

describe('telling a role from its company', () => {
  it('goes by the word a job title ends with, whichever side it is on', () => {
    expect(titleAndCompany('Senior Product Designer, Parcel')).toEqual({
      title: 'Senior Product Designer',
      company: 'Parcel',
      location: '',
      unsure: false,
    });
    expect(titleAndCompany('Parcel — Senior Product Designer')).toMatchObject({
      title: 'Senior Product Designer',
      company: 'Parcel',
      unsure: false,
    });
    expect(titleAndCompany('Senior Product Designer, Parcel, Portland, OR')).toEqual({
      title: 'Senior Product Designer',
      company: 'Parcel',
      location: 'Portland, OR',
      unsure: false,
    });
    expect(titleAndCompany('Designer at Parcel')).toMatchObject({
      title: 'Designer',
      company: 'Parcel',
    });
    expect(titleAndCompany('Freelance Illustrator')).toEqual({
      title: 'Freelance Illustrator',
      company: '',
      location: '',
      unsure: false,
    });
  });

  it('takes the title and the company from a heading and the line under it, in either order', () => {
    expect(titleAndCompany('Parcel', 'Senior Designer')).toEqual({
      title: 'Senior Designer',
      company: 'Parcel',
      location: '',
      unsure: false,
    });
    expect(titleAndCompany('Senior Product Designer', 'Parcel, Portland')).toEqual({
      title: 'Senior Product Designer',
      company: 'Parcel',
      location: 'Portland',
      unsure: false,
    });
    expect(titleAndCompany('Senior Product Designer', 'Parcel, Portland, OR')).toMatchObject({
      company: 'Parcel',
      location: 'Portland, OR',
    });
    expect(titleAndCompany('Atlas Freight', 'Head of Product')).toMatchObject({
      title: 'Head of Product',
      company: 'Atlas Freight',
      unsure: false,
    });
  });

  it("keeps a company's legal suffix with its name, never taking it for the place", () => {
    expect(titleAndCompany('Product Designer', 'Kumo, Inc.')).toMatchObject({
      company: 'Kumo, Inc.',
      location: '',
    });
    expect(titleAndCompany('Product Designer', 'Kumo, Ltd., Accra, Ghana')).toMatchObject({
      company: 'Kumo, Ltd.',
      location: 'Accra, Ghana',
    });
    expect(titleAndCompany('Product Designer, Kumo, Inc.')).toMatchObject({
      title: 'Product Designer',
      company: 'Kumo, Inc.',
      location: '',
    });
    expect(titleAndCompany('Designer at Kumo, LLC, Accra, Ghana')).toMatchObject({
      company: 'Kumo, LLC',
      location: 'Accra, Ghana',
    });
  });

  it("says so when it can't tell which side is the role", () => {
    expect(titleAndCompany('Operations, Swift Parcels')).toEqual({
      title: 'Operations',
      company: 'Swift Parcels',
      location: '',
      unsure: true,
    });
  });
});

describe('telling a degree from its school', () => {
  it('reads the degree, its field and the school, in either order', () => {
    expect(degreeAndSchool('B.A. Design, Example University')).toEqual({
      degree: 'B.A.',
      field: 'Design',
      institution: 'Example University',
      unsure: false,
    });
    expect(degreeAndSchool('Example University — Bachelor of Science in Statistics')).toEqual({
      degree: 'Bachelor of Science',
      field: 'Statistics',
      institution: 'Example University',
      unsure: false,
    });
    expect(degreeAndSchool('MBA, Example Business')).toMatchObject({ degree: 'MBA', field: '' });
    expect(degreeAndSchool('B.Sc. Naval Architecture, University of Lagos, Nigeria')).toEqual({
      degree: 'B.Sc.',
      field: 'Naval Architecture',
      institution: 'University of Lagos, Nigeria',
      unsure: false,
    });
    expect(degreeAndSchool('Example State University')).toMatchObject({
      degree: '',
      institution: 'Example State University',
    });
  });

  it('takes the degree and the school from a heading and the line under it, in either order', () => {
    const degree = {
      degree: 'B.Sc.',
      field: 'Naval Architecture',
      institution: 'University of Lagos',
      unsure: false,
    };
    expect(degreeAndSchool('University of Lagos', 'B.Sc. Naval Architecture')).toEqual(degree);
    expect(degreeAndSchool('B.Sc. Naval Architecture', 'University of Lagos')).toEqual(degree);
  });

  it("says so when it can't tell the degree from the school", () => {
    expect(degreeAndSchool('Design, Example Studio')).toMatchObject({ unsure: true });
  });
});

describe("reading a degree's grade after its field", () => {
  it('takes a class or a score after the field for its grade', () => {
    expect(degreeOf('Bachelor of Science in Economics, First Class Honours (4.6/5.0)')).toEqual({
      degree: 'Bachelor of Science',
      field: 'Economics',
      grade: 'First Class Honours (4.6/5.0)',
    });
    expect(degreeOf('B.A. History, 2:1')).toEqual({
      degree: 'B.A.',
      field: 'History',
      grade: '2:1',
    });
    expect(degreeOf('M.Sc. Data Science, GPA 3.9/4.0')).toMatchObject({ grade: 'GPA 3.9/4.0' });
    expect(degreeOf('M.Sc. Data Science (3.9/4.0)')).toEqual({
      degree: 'M.Sc.',
      field: 'Data Science',
      grade: '3.9/4.0',
    });
    expect(degreeOf('Bachelor of Design, Second Class Upper')).toMatchObject({
      field: 'Design',
      grade: 'Second Class Upper',
    });
  });

  it('takes a class with no field before it for the grade, not the field', () => {
    expect(degreeOf('Master of Science, Distinction')).toEqual({
      degree: 'Master of Science',
      field: '',
      grade: 'Distinction',
    });
    expect(degreeOf('Bachelor of Arts with Honours')).toEqual({
      degree: 'Bachelor of Arts',
      field: '',
      grade: 'with Honours',
    });
    // With no degree's name before it, a word is the field, as any course is.
    expect(degreeOf('Distinction')).toEqual({ degree: '', field: 'Distinction' });
    // An honours course keeps its field: only what's all grade is the grade.
    expect(degreeOf('BSc Honours Psychology')).toEqual({
      degree: 'BSc',
      field: 'Honours Psychology',
    });
    expect(degreeOf('B.A. Honours in English')).toEqual({
      degree: 'B.A.',
      field: 'Honours in English',
    });
  });

  it('takes the grade from a degree set on one line, wherever its class or score sits', () => {
    expect(degreeAndSchool('Bachelor of Design, Second Class Upper')).toEqual({
      degree: 'Bachelor',
      field: 'Design',
      institution: '',
      unsure: false,
      grade: 'Second Class Upper',
    });
    expect(
      degreeAndSchool('B.Sc. Naval Architecture, First Class, Example State University'),
    ).toEqual({
      degree: 'B.Sc.',
      field: 'Naval Architecture',
      institution: 'Example State University',
      unsure: false,
      grade: 'First Class',
    });
    // A part with another mark in it holds the school too: the mark splits it off as before, and
    // the class is still the grade.
    expect(
      degreeAndSchool('B.Sc. Naval Architecture, First Class · Example State University'),
    ).toMatchObject({
      field: 'Naval Architecture',
      institution: 'Example State University',
      grade: 'First Class',
    });
    expect(
      degreeAndSchool('Example State University, B.Sc. Naval Architecture, 2:1'),
    ).toMatchObject({
      degree: 'B.Sc.',
      field: 'Naval Architecture',
      institution: 'Example State University',
      grade: '2:1',
    });
  });

  it("leaves out a mark after the degree's name, and takes a grade after a column gap", () => {
    expect(degreeOf("Master's, Marine Biology\tGPA: 3.7")).toEqual({
      degree: "Master's",
      field: 'Marine Biology',
      grade: 'GPA: 3.7',
    });
  });

  it('leaves out the word "degree" after the degree\'s name', () => {
    expect(degreeOf("Bachelor's degree in Marine Biology")).toEqual({
      degree: "Bachelor's",
      field: 'Marine Biology',
    });
    expect(degreeOf("Master's Degree, Data Science")).toEqual({
      degree: "Master's",
      field: 'Data Science',
    });
  });

  it('keeps another field after a comma in the field, and gives no grade where there is none', () => {
    expect(degreeOf('B.A. Economics, Politics')).toEqual({
      degree: 'B.A.',
      field: 'Economics, Politics',
    });
    expect(degreeOf('B.Sc. Naval Architecture')).toEqual({
      degree: 'B.Sc.',
      field: 'Naval Architecture',
    });
  });
});
