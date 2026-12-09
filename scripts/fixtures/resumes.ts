// Writes the resume fixtures the resume reader's tests read, for made-up people only (SPEC 2.8).
// Run: node --experimental-strip-types scripts/fixtures/resumes.ts
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const OUT = resolve(import.meta.dirname, '../../src/resume/fixtures');

/** A zip with no dates or extras, so writing it again gives the same bytes. */
function zip(entries: readonly { name: string; data: string }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const raw = Buffer.from(data);
    const body = deflateRawSync(raw);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(8, 10);
    record.writeUInt32LE(body.length, 20);
    record.writeUInt32LE(raw.length, 24);
    record.writeUInt16LE(nameBytes.length, 28);
    record.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, body);
    central.push(record, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (text: string, bold = false) =>
  `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}${text
    .split('\t')
    .map((piece) => `<w:t xml:space="preserve">${escape(piece)}</w:t>`)
    .join('<w:tab/>')}</w:r>`;
const paragraph = (inner: string, style?: string) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;

const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>${[
  paragraph(run('Mei Tanaka'), 'Title'),
  // A text box, as many resume templates hold the contact details: Word writes it twice, once for
  // new readers (mc:Choice) and once for old ones (mc:Fallback).
  paragraph(
    `${run('Contact')}<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx><w:txbxContent>${paragraph(run('Open to remote work'))}</w:txbxContent></wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox><w:txbxContent>${paragraph(run('Open to remote work'))}</w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r>`,
  ),
  paragraph(run('mei.tanaka@example.com · +81 90 0000 0000 · Osaka, Japan')),
  paragraph(''),
  paragraph(run('Experience'), 'Heading1'),
  paragraph(run('Product Designer, Kumo', true)),
  paragraph(run('Osaka\t2021 to now')),
  paragraph(
    `${run('Led the checkout redesign')}<w:r><w:br/></w:r>${run('Shipped the design system')}`,
  ),
  paragraph(`<w:hyperlink r:id="rId9">${run('portfolio.example.com')}</w:hyperlink>`),
  paragraph(run('Education'), 'Heading1'),
  `<w:tbl><w:tr><w:tc>${paragraph(run('B.A. Design, Example University'))}</w:tc><w:tc>${paragraph(run('2014 to 2018'))}</w:tc></w:tr></w:tbl>`,
  paragraph(run('Skills'), 'Heading2'),
  paragraph(`${run('Figma, ')}${run('prototyping', true)}${run(', user research')}`),
].join('')}<w:sectPr/></w:body></w:document>`;

writeFileSync(
  resolve(OUT, 'mei-tanaka.docx'),
  zip([
    {
      name: '[Content_Types].xml',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: '_rels/.rels',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    },
    { name: 'word/document.xml', data: document },
  ]),
);
console.log('wrote mei-tanaka.docx');

/*
 * PDFs, printed by Chromium from HTML, in the two layouts resumes mostly come in: one column, and a
 * full-width header over a narrow sidebar and a main column.
 */
const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; font: 10.5pt/1.4 Helvetica, Arial, sans-serif; color: #111; }
  h1 { margin: 0 0 4pt; font-size: 24pt; }
  h2 { margin: 14pt 0 4pt; font-size: 13pt; letter-spacing: 0.04em; }
  p { margin: 0 0 3pt; }
  .role { display: flex; justify-content: space-between; font-weight: bold; }
  .columns { display: flex; gap: 28pt; margin-top: 10pt; }
  .side { width: 30%; }
  .main { flex: 1; }
</style></head><body>${body}</body></html>`;

const oneColumn = page(`
  <h1>Alex Rivera</h1>
  <p>alex.rivera@example.com · +1 555 0100 200 · Portland, OR · linkedin.com/in/alex-rivera-example</p>
  <h2>EXPERIENCE</h2>
  <p class="role"><span>Senior Product Designer, Parcel</span><span>2021 to now</span></p>
  <p>• Led the checkout redesign, lifting completed orders by 18%</p>
  <p>• Built the design system the web and app teams share</p>
  <p class="role"><span>Product Designer, Tessel</span><span>2017 to 2021</span></p>
  <p>• Designed the onboarding flow for new shops</p>
  <h2>EDUCATION</h2>
  <p class="role"><span>B.A. Design, Example State University</span><span>2010 to 2014</span></p>
  <h2>SKILLS</h2>
  <p>Figma, prototyping, user research, design systems</p>
`);

const twoColumns = page(`
  <h1>Sam Okoro</h1>
  <p>Data Analyst</p>
  <div class="columns">
    <div class="side">
      <h2>CONTACT</h2>
      <p>sam.okoro@example.com</p>
      <p>+234 800 000 0000</p>
      <p>Lagos, Nigeria</p>
      <h2>SKILLS</h2>
      <p>SQL</p>
      <p>Python</p>
      <p>Tableau</p>
      <h2>LANGUAGES</h2>
      <p>English, Yoruba</p>
    </div>
    <div class="main">
      <h2>SUMMARY</h2>
      <p>Analyst who turns messy sales data into weekly decisions for retail teams.</p>
      <h2>EXPERIENCE</h2>
      <p class="role"><span>Data Analyst, Bolu Stores</span><span>2020 to now</span></p>
      <p>• Built the weekly sales dashboard used by 40 store managers</p>
      <p>• Cut the monthly report from three days to one</p>
      <h2>EDUCATION</h2>
      <p class="role"><span>B.Sc. Statistics, Example University</span><span>2015 to 2019</span></p>
    </div>
  </div>
`);

const browser = await chromium.launch();
const tab = await browser.newPage();
// Two columns, then a line across both, then two columns again, as some templates set a summary.
const bands = page(`
  <h1>Kofi Mensah</h1>
  <div class="columns">
    <div class="side">
      <h2>CONTACT</h2>
      <p>kofi.mensah@example.com</p>
      <p>+233 20 000 0000</p>
      <p>Accra, Ghana</p>
    </div>
    <div class="main">
      <h2>SUMMARY</h2>
      <p>Operations lead for a growing logistics team.</p>
      <p>Runs the weekly planning for twelve vans.</p>
      <p>Trains every new dispatcher.</p>
    </div>
  </div>
  <p style="margin: 10pt 0;">Open to operations roles in Accra, Kumasi and remote teams across West Africa.</p>
  <div class="columns">
    <div class="side">
      <h2>SKILLS</h2>
      <p>Route planning</p>
      <p>Excel</p>
      <p>Hiring</p>
    </div>
    <div class="main">
      <h2>EXPERIENCE</h2>
      <p>Operations Lead, Swift Parcels</p>
      <p>Dispatcher, Swift Parcels</p>
      <p>Driver, Swift Parcels</p>
    </div>
  </div>
`);

// A page with no text at all, as a scanned resume is to a reader.
const noText = page(`<div style="width: 300pt; height: 400pt; background: #ccd;"></div>`);
for (const [name, html] of [
  ['alex-rivera.pdf', oneColumn],
  ['sam-okoro.pdf', twoColumns],
  ['scan.pdf', noText],
  ['kofi-mensah.pdf', bands],
] as const) {
  await tab.setContent(html);
  await tab.pdf({
    path: resolve(OUT, name),
    format: 'A4',
    margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' },
  });
  console.log(`wrote ${name}`);
}
await browser.close();
