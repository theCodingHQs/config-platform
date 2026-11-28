import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  type GridExportTemplateDefinition,
  GridExportTemplateDefinitionSchema,
  validateGridFormulas,
} from '@config-platform/schema';
import { renderGridTemplateToXlsxBuffer } from '../src/records/export/grid-xlsx-renderer.js';
import { toDxfStyle } from '../src/records/export/xlsx-conditional-formats.js';

const template = (conditionalFormats: any[]): GridExportTemplateDefinition => ({
  kind: 'grid',
  version: 1,
  schemaVersion: 2,
  parameters: [],
  datasets: [],
  filenameExpression: '"highlights"',
  pdf: { mode: 'table' },
  sheets: [
    {
      id: 's1',
      name: 'Report',
      order: 0,
      merges: [],
      cells: { '0:0': { value: 5 }, '1:0': { value: 50 }, '2:0': { value: 500 } },
      regions: [],
      conditionalFormats,
    },
  ],
});

const rules = [
  { ref: 'A1:A3', type: 'cellIs', cellIs: { operator: 'greaterThanOrEqual', formulae: ['50'], style: { fill: { fgColor: '#FEE2E2' }, font: { color: '#B91C1C', bold: true } } } },
  { ref: 'A1:A3', type: 'cellIs', cellIs: { operator: 'equal', formulae: ['"Done"'], style: { font: { color: '#047857' } } } },
  { ref: 'A1:A3', type: 'expression', expression: { formula: 'AND(A1<>"",COUNTIF($A$1:$A$3,A1)>1)', style: { fill: { fgColor: '#FEF3C7' } } } },
  { ref: 'B1:B3', type: 'colorScale', colorScale: { cfvo: [{ type: 'min', color: '#F8696B' }, { type: 'percentile', value: 50, color: '#FFEB84' }, { type: 'max', color: '#63BE7B' }] } },
  { ref: 'C1:C3', type: 'dataBar', dataBar: { min: { type: 'min' }, max: { type: 'max' }, color: '#3B82F6', negativeColor: '#EF4444', gradient: false, showValue: true } },
  { ref: 'D1:D3', type: 'iconSet', iconSet: { iconSet: '3Arrows', reverse: false, showValue: true, cfvo: [{ type: 'percent', value: 0 }, { type: 'percent', value: 33 }, { type: 'percent', value: 67 }] } },
];

describe('Grid template conditional formats in Excel', () => {
  it('accepts every rule kind the designer saves', () => {
    expect(GridExportTemplateDefinitionSchema.safeParse(template(rules)).success).toBe(true);
  });

  it('writes highlight rules, colour scales, data bars and icon sets in priority order', async () => {
    const buffer = await renderGridTemplateToXlsxBuffer(template(rules));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const cfs = (wb.getWorksheet('Report') as any).conditionalFormattings as Array<{ ref: string; rules: any[] }>;
    const all = cfs.flatMap((cf) => cf.rules.map((r) => ({ ref: cf.ref, ...r })));

    expect(all.map((r) => r.type)).toEqual(['cellIs', 'cellIs', 'expression', 'colorScale', 'dataBar', 'iconSet']);
    expect(all.map((r) => r.priority)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(all[0]).toMatchObject({ operator: 'greaterThanOrEqual', formulae: ['50'] });
    expect(all[1]).toMatchObject({ operator: 'equal', formulae: ['"Done"'] });
    expect(all[2].formulae).toEqual(['AND(A1<>"",COUNTIF($A$1:$A$3,A1)>1)']);
    expect(all[3].cfvo).toEqual([{ type: 'min' }, { type: 'percentile', value: 50 }, { type: 'max' }]);

    // Excel paints a conditional fill from its bgColor; the old renderer passed hex strings it ignored
    const xml = await (await JSZip.loadAsync(buffer)).file('xl/styles.xml')!.async('string');
    const dxfs = xml.match(/<dxfs[\s\S]*?<\/dxfs>/)![0];
    expect(dxfs).toContain('FFFEE2E2');
    expect(dxfs).toContain('FFB91C1C');
    const sheetXml = await (await JSZip.loadAsync(buffer)).file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheetXml).toMatch(/<dataBar[\s\S]*FF3B82F6/);
    expect(sheetXml).toContain('FFEF4444'); // negative bar colour (Excel 2010+ extension)
    expect(sheetXml).toMatch(/<colorScale>[\s\S]*FFF8696B[\s\S]*FFFFEB84[\s\S]*FF63BE7B/);
  });

  it('converts a highlight style into an Excel differential format', () => {
    expect(toDxfStyle({ fill: { fgColor: '#DCFCE7' }, font: { color: '#166534', italic: true, strike: true } })).toEqual({
      font: { color: { argb: 'FF166534' }, italic: true, strike: true },
      fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
    });
    expect(toDxfStyle({})).toBeUndefined();
  });

  it('lets highlight formulas use any Excel function but refuses ones that reach outside the workbook', () => {
    expect(validateGridFormulas(template(rules)).valid).toBe(true);
    const dateRule = { ref: 'A1:A3', type: 'expression', expression: { formula: 'FLOOR(A1,1)=TODAY()' } };
    expect(validateGridFormulas(template([dateRule])).valid).toBe(true);

    const unsafe = [
      { ref: 'A1', type: 'expression', expression: { formula: 'WEBSERVICE("http://x")<>""' } },
      { ref: 'A1', type: 'cellIs', cellIs: { operator: 'equal', formulae: ['[other.xlsx]Sheet1!A1'] } },
      { ref: 'A1', type: 'colorScale', colorScale: { cfvo: [{ type: 'formula', value: 'INDIRECT("A1")', color: '#FFFFFF' }, { type: 'max', color: '#000000' }] } },
    ];
    const result = validateGridFormulas(template(unsafe));
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(3);
    expect(GridExportTemplateDefinitionSchema.safeParse(template(unsafe)).success).toBe(false);
  });
});
