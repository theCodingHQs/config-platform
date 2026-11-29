import { describe, it, expect } from 'vitest';
import { buildPersonalMonthlyBudgetBenchmark, type GridConditionalFormatRule } from '@config-platform/schema';
import {
  gridToUniverConditionalRules,
  univerToGridConditionalRules,
  toHexColor,
  UNIVER_CONDITIONAL_FORMATTING_RESOURCE,
} from '../src/studio/export-grid/conditional-formats';
import { gridTemplateToUniver, univerToGridTemplate } from '../src/studio/export-grid/univer-adapter';

const roundTrip = (rules: GridConditionalFormatRule[]) => univerToGridConditionalRules(gridToUniverConditionalRules(rules));
const range = (startRow: number, endRow: number, startColumn: number, endColumn = startColumn) => ({ startRow, endRow, startColumn, endColumn });

describe('conditional formats between templates and the designer', () => {
  it('round-trips highlight rules, colour scales and data bars', () => {
    const rules: GridConditionalFormatRule[] = [
      { ref: 'B2:B20', type: 'cellIs', cellIs: { operator: 'greaterThanOrEqual', formulae: ['100'], style: { fill: { fgColor: '#FEE2E2' }, font: { color: '#B91C1C', bold: true } } } },
      { ref: 'B2:B20', type: 'cellIs', cellIs: { operator: 'between', formulae: ['10', '20'], style: { font: { italic: true, underline: true, strike: true } } } },
      { ref: 'C2:C20', type: 'cellIs', cellIs: { operator: 'equal', formulae: ['"Late ""today"""'], style: { fill: { fgColor: '#FEF3C7' } } } },
      { ref: 'D2:D20 F2:F20', type: 'expression', expression: { formula: 'AND(D2>0,D2<E2)', style: { fill: { fgColor: '#DCFCE7' } } } },
      { ref: 'E2:E20', type: 'colorScale', colorScale: { cfvo: [{ type: 'min', color: '#F8696B' }, { type: 'percentile', value: 50, color: '#FFEB84' }, { type: 'max', color: '#63BE7B' }] } },
      { ref: 'G2:G20', type: 'dataBar', dataBar: { min: { type: 'num', value: 0 }, max: { type: 'formula', value: 'MAX($G$2:$G$20)' }, color: '#3B82F6', negativeColor: '#EF4444', gradient: false, showValue: false } },
    ];
    expect(roundTrip(rules)).toEqual(rules);
  });

  it('round-trips icon sets, which Univer lists from the top icon down', () => {
    const benchmark = buildPersonalMonthlyBudgetBenchmark();
    const iconSets = benchmark.sheets.flatMap((s) => s.conditionalFormats || []);
    expect(iconSets.length).toBeGreaterThan(0);
    // The designer saves the defaults a hand-written template may leave out
    const normalised = iconSets.map((cf) => ({ ...cf, iconSet: Object.assign({ reverse: false, showValue: true }, cf.iconSet) }));
    expect(roundTrip(iconSets)).toEqual(normalised);

    const [univer] = gridToUniverConditionalRules([
      { ref: 'A1:A9', type: 'iconSet', iconSet: { iconSet: '3Arrows', reverse: true, showValue: false, cfvo: [{ type: 'percent', value: 0 }, { type: 'num', value: 40 }, { type: 'num', value: 80 }] } },
    ]);
    // The top icon covers 80 and up; reversed, it shows the last icon of the set
    expect(univer.rule.config[0]).toMatchObject({ operator: 'greaterThanOrEqual', value: { type: 'num', value: 80 }, iconId: '2' });
    expect(univer.rule.config[1]).toMatchObject({ value: { type: 'num', value: 40 }, iconId: '1' });
    expect(univer.rule.isShowValue).toBe(false);
  });

  it('keeps a comparison with a cell reference as a formula Univer can draw', () => {
    const [univer] = gridToUniverConditionalRules([{ ref: 'B2:B9', type: 'cellIs', cellIs: { operator: 'greaterThan', formulae: ['$H$1'] } }]);
    expect(univer.rule).toMatchObject({ type: 'highlightCell', subType: 'formula', value: '=B2>$H$1' });
  });

  it('saves the designer-only highlight kinds as the Excel formula that does the same', () => {
    const style = { bg: { rgb: 'rgb(254, 226, 226)' } };
    const saved = univerToGridConditionalRules([
      { cfId: '1', ranges: [range(1, 9, 1)], stopIfTrue: false, rule: { type: 'highlightCell', subType: 'text', operator: 'containsText', value: 'late', style } },
      { cfId: '2', ranges: [range(1, 9, 1)], stopIfTrue: false, rule: { type: 'highlightCell', subType: 'duplicateValues', style } },
      { cfId: '3', ranges: [range(1, 9, 2)], stopIfTrue: false, rule: { type: 'highlightCell', subType: 'rank', isBottom: false, isPercent: false, value: 3, style } },
      { cfId: '4', ranges: [range(1, 9, 3)], stopIfTrue: false, rule: { type: 'highlightCell', subType: 'timePeriod', operator: 'today', style } },
      { cfId: '5', ranges: [range(1, 9, 2)], stopIfTrue: false, rule: { type: 'highlightCell', subType: 'average', operator: 'lessThan', style } },
    ]);
    expect(saved.map((r) => [r.ref, r.expression?.formula])).toEqual([
      ['B2:B10', 'NOT(ISERROR(SEARCH("late",B2)))'],
      ['B2:B10', 'AND(B2<>"",COUNTIF($B$2:$B$10,B2)>1)'],
      ['C2:C10', 'C2>=LARGE($C$2:$C$10,MIN(3,COUNT($C$2:$C$10)))'],
      ['D2:D10', 'FLOOR(D2,1)=TODAY()'],
      ['C2:C10', 'C2<AVERAGE($C$2:$C$10)'],
    ]);
    // Univer's colour picker gives rgb(); the template keeps hex
    expect(saved[0].expression?.style).toEqual({ fill: { fgColor: '#FEE2E2' } });
  });

  it('normalises colours to #RRGGBB', () => {
    expect(toHexColor('rgb(59, 130, 246)')).toBe('#3B82F6');
    expect(toHexColor('#abc')).toBe('#AABBCC');
    expect(toHexColor('')).toBeUndefined();
  });

  it('loads template rules into the designer plugin and saves its live rules', () => {
    const benchmark = buildPersonalMonthlyBudgetBenchmark();
    const sheetId = benchmark.sheets[0].id;
    const snapshot = gridTemplateToUniver(benchmark);
    const resource = snapshot.resources.find((r: any) => r.name === UNIVER_CONDITIONAL_FORMATTING_RESOURCE);
    const loaded = JSON.parse(resource.data);
    expect(loaded[sheetId]).toHaveLength(benchmark.sheets[0].conditionalFormats.length);

    // A rule added in the designer replaces the template copy on save
    const live = { [sheetId]: [{ cfId: 'new', ranges: [range(4, 6, 2)], stopIfTrue: false, rule: { type: 'highlightCell', subType: 'number', operator: 'lessThan', value: 0, style: { cl: { rgb: '#DC2626' } } } }] };
    const saved = univerToGridTemplate(snapshot, undefined, live);
    expect(saved.sheets[0].conditionalFormats).toEqual([
      { ref: 'C5:C7', type: 'cellIs', cellIs: { operator: 'lessThan', formulae: ['0'], style: { font: { color: '#DC2626' } } } },
    ]);
  });
});

describe('wrapped text in the designer', () => {
  it('wraps with Univer’s WRAP strategy (3) and saves it back as wrapped; overflow (1) is not wrapping', () => {
    const template = {
      kind: 'grid' as const, version: 1, schemaVersion: 2, parameters: [], datasets: [], filenameExpression: '', pdf: { mode: 'table' as const },
      sheets: [{ id: 's', name: 'S', order: 0, merges: [], regions: [], conditionalFormats: [], cells: { '0:0': { value: 'Share of Downtime (hours)', style: { alignment: { wrapText: true } } } } }],
    };
    const snapshot = gridTemplateToUniver(template);
    expect(snapshot.sheets.s.cellData[0][0].s.tb).toBe(3);
    expect(univerToGridTemplate(snapshot).sheets[0].cells['0:0'].style?.alignment?.wrapText).toBe(true);
    snapshot.sheets.s.cellData[0][0].s.tb = 1;
    expect(univerToGridTemplate(snapshot).sheets[0].cells['0:0'].style?.alignment?.wrapText).toBeUndefined();
  });
});
