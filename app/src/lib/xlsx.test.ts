import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { classeur, colonne } from './xlsx';

describe('classeur Excel', () => {
  it('colonnes A, Z, AA, AZ, BA', () => {
    expect([0, 25, 26, 51, 52].map(colonne)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA']);
  });
  it('feuilles, titres en gras, nombres et textes échappés', () => {
    const z = unzipSync(classeur([{ nom: 'Heures : décembre', lignes: [['Agent', 'Heures'], ['Karim <B> & co', 7.5], ['Sam', null]], largeurs: [20, 10], decimales: [1] }, { nom: 'Total', lignes: [['x']] }]));
    expect(Object.keys(z).sort()).toEqual(
      ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'].sort(),
    );
    expect(strFromU8(z['xl/workbook.xml'])).toContain('<sheet name="Heures   décembre" sheetId="1" r:id="rId1"/>');
    const f = strFromU8(z['xl/worksheets/sheet1.xml']);
    expect(f).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Agent</t></is></c>');
    expect(f).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Karim &lt;B&gt; &amp; co</t></is></c>');
    expect(f).toContain('<c r="B2" s="2"><v>7.5</v></c>');
    expect(f).toContain('<row r="3"><c r="A3"');
    expect(f).toContain('<col min="1" max="1" width="20" customWidth="1"/>');
  });
});
