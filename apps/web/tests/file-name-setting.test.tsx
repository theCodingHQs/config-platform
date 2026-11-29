import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FileNameSetting, fileNameText, previewFileName } from '../src/studio/export-grid/FileNameSetting';

const now = new Date('2026-11-26T08:00:00Z');

describe('grid template file name', () => {
  it('reads older quoted names and treats the old automatic ones as not set', () => {
    expect(fileNameText('"daily_output_sheet"')).toBe('daily_output_sheet');
    expect(fileNameText('"orders_audit_report"')).toBe('');
    expect(fileNameText('"production_target_tracker"')).toBe('');
    expect(fileNameText('"budget_report"')).toBe('');
    expect(fileNameText(undefined)).toBe('');
    expect(fileNameText('Shift {{ date }}')).toBe('Shift {{ date }}');
  });

  it('previews the name the export will get', () => {
    expect(previewFileName('', 'Daily Output', '', now)).toBe('Daily Output.xlsx');
    expect(previewFileName('{{ template.name }} {{ date }}', 'Daily Output', '', now)).toBe('Daily Output 2026-11-26.xlsx');
    expect(previewFileName('{{ entity.label }}_{{ month }}', 'X', 'Machine Log', now)).toBe('Machine Log_2026-11.xlsx');
    expect(previewFileName('Output {{ params.line }}', 'X', '', now)).toBe('Output ‹line›.xlsx');
    expect(previewFileName('a/b:c', 'X', '', now)).toBe('a_b_c.xlsx');
  });

  it('edits the name and inserts placeholders where the cursor is', () => {
    let latest = '';
    function Harness() {
      const [value, setValue] = useState<string | undefined>('"daily_report"');
      return (
        <FileNameSetting
          value={value}
          templateName="Daily Output"
          parameters={[{ id: 'p1', name: 'line', label: 'Line', type: 'text', required: false }]}
          onChange={(v) => {
            latest = v;
            setValue(v);
          }}
        />
      );
    }
    render(<Harness />);
    expect(screen.getByTestId('file-name-button')).toHaveTextContent('daily_report.xlsx');

    fireEvent.click(screen.getByTestId('file-name-button'));
    const input = screen.getByTestId('file-name-input') as HTMLInputElement;
    expect(input.value).toBe('daily_report');

    fireEvent.change(input, { target: { value: 'Output ' } });
    input.setSelectionRange(7, 7);
    fireEvent.click(screen.getByRole('button', { name: '+ Line' }));
    expect(latest).toBe('Output {{ params.line }}');
    expect(screen.getByTestId('file-name-preview')).toHaveTextContent('Output ‹line›.xlsx');

    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByTestId('file-name-preview')).toHaveTextContent('Daily Output.xlsx');
  });
});
