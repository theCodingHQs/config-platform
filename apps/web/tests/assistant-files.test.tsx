import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, renderHook, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AssistantChatInput, AssistantEvent } from '@config-platform/schema';

const api = vi.hoisted(() => ({ status: vi.fn(), ask: vi.fn(), upload: vi.fn(), saveChat: vi.fn(), fetchChats: vi.fn() }));
vi.mock('../src/assistant/assistant-api', async (original) => ({
  ...(await original<typeof import('../src/assistant/assistant-api')>()),
  fetchAssistantStatus: api.status,
  askAssistant: api.ask,
}));
vi.mock('../src/assistant/assistant-chats-api', async (original) => ({
  ...(await original<typeof import('../src/assistant/assistant-chats-api')>()),
  saveChat: api.saveChat,
  fetchChats: api.fetchChats,
}));
vi.mock('../src/assistant/assistant-files-api', async (original) => ({
  ...(await original<typeof import('../src/assistant/assistant-files-api')>()),
  uploadAssistantFile: api.upload,
}));

import { AssistantButton } from '../src/assistant/AssistantButton';
import { usePendingFiles } from '../src/assistant/use-pending-files';
import { fileSize } from '../src/assistant/AttachmentChips';

const file = (name: string, size = 2048, type = 'image/png') => new File([new Uint8Array(size)], name, { type });
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/studio/visuals']}>{children}</MemoryRouter>
  </QueryClientProvider>
);

beforeEach(() => {
  localStorage.clear();
  for (const fn of Object.values(api)) fn.mockReset();
  api.status.mockResolvedValue({ available: true, brain: 'claude', model: 'Claude Opus 5.5' });
  api.fetchChats.mockResolvedValue([]);
  api.saveChat.mockImplementation(async (id: string) => ({ id, title: 't', pinned: false, turnCount: 2, createdAt: '', updatedAt: '' }));
  api.upload.mockImplementation(async (_chat: string, f: File) => ({ id: `af_${f.name.replace(/\W/g, '').toLowerCase().padEnd(8, 'x')}`, name: f.name, kind: f.type.startsWith('image/') ? 'image' : 'sheet', size: f.size }));
  api.ask.mockImplementation(async (_input: AssistantChatInput, onEvent: (e: AssistantEvent) => void) => {
    onEvent({ type: 'text', text: 'I see a press line.' });
    onEvent({ type: 'done' });
  });
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => cleanup());

describe('files waiting for the next question', () => {
  it('uploads each at once, refuses what is too big or too many, and starts empty for another chat', async () => {
    let finish!: (v: unknown) => void;
    api.upload.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const { result, rerender } = renderHook(({ chat }) => usePendingFiles(chat), { initialProps: { chat: 'ac_one123456' } });
    act(() => result.current.add([file('design.png'), file('huge.pdf', 11 * 1024 * 1024, 'application/pdf')]));
    expect(result.current.files.map((f) => f.status)).toEqual(['uploading', 'failed']);
    expect(result.current.files[0].preview).toBe('blob:preview');
    expect(result.current.files[1].error).toBe('Files can be up to 10 MB');
    expect(result.current.uploading).toBe(true);
    expect(api.upload).toHaveBeenCalledTimes(1);
    expect(api.upload.mock.calls[0][0]).toBe('ac_one123456');

    await act(async () => finish({ id: 'af_design0001', name: 'design.png', kind: 'image', size: 2048 }));
    expect(result.current.ready).toEqual([{ id: 'af_design0001', name: 'design.png', kind: 'image', size: 2048 }]);

    act(() => result.current.add([file('1.png'), file('2.png'), file('3.png'), file('4.png')]));
    expect(result.current.files).toHaveLength(5);
    expect(result.current.notice).toBe('Up to 5 files per question.');

    rerender({ chat: 'ac_two123456' });
    expect(result.current.files).toEqual([]);
    expect(fileSize(820 * 1024)).toBe('820 KB');
    expect(fileSize(2.4 * 1024 * 1024)).toBe('2.4 MB');
  });
});

describe('attaching from the assistant', () => {
  it('attaches a picked file and a pasted screenshot, and sends them with the question', async () => {
    render(<AssistantButton />, { wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    fireEvent.change(screen.getByLabelText('Choose files to attach'), { target: { files: [file('machines.xlsx', 4096, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')] } });
    const box = screen.getByLabelText('Your question');
    const pasted = file('image.png');
    fireEvent.paste(box, { clipboardData: { files: [pasted], types: ['Files'] } });

    const waiting = await screen.findByRole('list', { name: 'Files to send' });
    await waitFor(() => expect(within(waiting).queryByText('Attaching…')).toBeNull());
    expect(within(waiting).getByText('machines.xlsx')).toBeTruthy();
    expect(within(waiting).getByText('image.png')).toBeTruthy();

    // A file can be taken off again
    fireEvent.change(screen.getByLabelText('Choose files to attach'), { target: { files: [file('wrong.png')] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove wrong.png' }));

    fireEvent.change(box, { target: { value: 'Rebuild this visual' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByText('I see a press line.')).toBeTruthy());

    const sent = api.ask.mock.calls[0][0] as AssistantChatInput;
    expect(sent.messages.at(-1)).toEqual({ role: 'user', content: 'Rebuild this visual', attachments: ['af_machinesxlsx', 'af_imagepng'] });
    // The question shows its files; the composer is empty again
    const shown = screen.getByRole('list', { name: 'Attached files' });
    expect(within(shown).getByText('machines.xlsx')).toBeTruthy();
    expect(within(shown).getByRole('img', { name: 'image.png' }).getAttribute('src')).toMatch(/\/assistant\/files\/af_imagepng$/);
    expect(screen.queryByRole('list', { name: 'Files to send' })).toBeNull();

    // The next question sends the earlier files along again
    fireEvent.change(box, { target: { value: 'Same colours?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(api.ask).toHaveBeenCalledTimes(2));
    expect((api.ask.mock.calls[1][0] as AssistantChatInput).messages[0].attachments).toEqual(['af_machinesxlsx', 'af_imagepng']);
  });

  it('sends files without words, and waits for uploads before sending', async () => {
    let finish!: (v: unknown) => void;
    api.upload.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    render(<AssistantButton />, { wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    fireEvent.change(screen.getByLabelText('Choose files to attach'), { target: { files: [file('spec.pdf', 1000, 'application/pdf')] } });
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish({ id: 'af_spec00001', name: 'spec.pdf', kind: 'pdf', size: 1000, note: '3 pages' }));
    expect(screen.getByText('3 pages')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(api.ask).toHaveBeenCalled());
    expect((api.ask.mock.calls[0][0] as AssistantChatInput).messages.at(-1)).toEqual({ role: 'user', content: 'Have a look at the attached files.', attachments: ['af_spec00001'] });
  });
});
