import { describe, it, expect } from 'vitest';
import { evaluateGridExportFilename } from '../src/records/export/grid-export-filename.js';

const context = {
  templateName: 'Daily Output',
  entityName: 'machine_log',
  entityLabel: 'Machine Log',
  parameters: { line: 'Line 2', p_line: 'Line 2' },
  now: new Date('2026-11-26T08:00:00Z'),
};

describe('grid export file names', () => {
  it('names the file after the template when no name is set', () => {
    expect(evaluateGridExportFilename('', context)).toBe('Daily Output.xlsx');
    expect(evaluateGridExportFilename(undefined, context)).toBe('Daily Output.xlsx');
    // Placeholders the designer used to fill in by itself are not a chosen name
    expect(evaluateGridExportFilename('"budget_report"', context)).toBe('Daily Output.xlsx');
    expect(evaluateGridExportFilename('"budget_export"', context)).toBe('Daily Output.xlsx');
    // …and so are the names the old starter layouts filled in
    expect(evaluateGridExportFilename('"machine_log_operations_report"', context)).toBe('Daily Output.xlsx');
    expect(evaluateGridExportFilename('"orders_executive_report"', context)).toBe('Daily Output.xlsx');
    expect(evaluateGridExportFilename('"production_target_tracker"', context)).toBe('Daily Output.xlsx');
  });

  it('uses plain text as typed, and reads the quoted form older templates kept', () => {
    expect(evaluateGridExportFilename('Shift summary', context)).toBe('Shift summary.xlsx');
    expect(evaluateGridExportFilename('"daily_output_sheet"', context)).toBe('daily_output_sheet.xlsx');
    expect(evaluateGridExportFilename('report.xlsx', context)).toBe('report.xlsx');
  });

  it('fills in placeholders: date, month, template, entity and parameter values', () => {
    expect(evaluateGridExportFilename('{{ template.name }} {{ date }}', context)).toBe('Daily Output 2026-11-26.xlsx');
    expect(evaluateGridExportFilename('{{ entity.label }}_{{ month }}', context)).toBe('Machine Log_2026-11.xlsx');
    expect(evaluateGridExportFilename('Output {{ params.line }}', context)).toBe('Output Line 2.xlsx');
  });

  it('falls back to the template name when a placeholder does not evaluate', () => {
    expect(evaluateGridExportFilename('Output {{ nope( }}', context)).toBe('Daily Output.xlsx');
    expect(evaluateGridExportFilename('{{ params.missing }}', context)).toBe('Daily Output.xlsx');
  });

  it('keeps unsafe characters out of the name', () => {
    expect(evaluateGridExportFilename('../../etc/passwd', context)).not.toMatch(/[/\\]/);
    expect(evaluateGridExportFilename('a\r\nb', context)).toBe('ab.xlsx');
  });
});
