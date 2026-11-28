import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppBarProvider } from '../src/context/app-bar-context';
import { VisualsStudio } from '../src/studio/visuals/VisualsStudio';

const remove = vi.fn();
vi.mock('../src/visuals/visuals-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/visuals/visuals-api')>();
  return {
    ...actual,
    visualsApi: {
      ...actual.visualsApi,
      list: vi.fn(async () => [
        { id: 'v_station', name: 'Process line: Station', kind: 'symbol', elementCount: 10, updatedAt: '2026-10-26T10:00:00Z' },
        { id: 'v_old', name: 'Old sketch', kind: 'drawing', elementCount: 0, updatedAt: '2026-10-27T10:00:00Z' },
      ]),
      remove: (id: string) => remove(id),
    },
  };
});
vi.mock('../src/library/shared-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/library/shared-api')>();
  return { ...actual, sharedApi: { ...actual.sharedApi, list: vi.fn(async () => []) } };
});

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AppBarProvider>
        <MemoryRouter initialEntries={['/studio/visuals']}>
          <Routes>
            <Route path="/studio/visuals" element={<VisualsStudio />} />
          </Routes>
        </MemoryRouter>
      </AppBarProvider>
    </QueryClientProvider>,
  );
}

describe('Visuals list: action results in the status bar', () => {
  beforeEach(() => {
    remove.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('a refused delete says why in the status bar, not in the page', async () => {
    remove.mockRejectedValue(new Error('This symbol is placed in "Process line". Remove it from there first.'));
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Process line: Station' }));

    await waitFor(() => expect(screen.getByTestId('app-status-notification')).toHaveTextContent('placed in "Process line"'));
    expect(screen.getByTestId('app-status-notification')).toHaveClass('app-statusbar-message-error');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a delete that works says so in the status bar', async () => {
    remove.mockResolvedValue(undefined);
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Old sketch' }));

    await waitFor(() => expect(screen.getByTestId('app-status-notification')).toHaveTextContent('Deleted "Old sketch"'));
    expect(remove).toHaveBeenCalledWith('v_old');
  });
});
