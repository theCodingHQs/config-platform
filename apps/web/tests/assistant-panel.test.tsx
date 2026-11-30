import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, renderHook, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AssistantChatInput, AssistantEvent, AssistantChatSummary } from '@config-platform/schema';
import type { ChatTurn } from '../src/assistant/use-assistant-chat';

const api = vi.hoisted(() => ({
  status: vi.fn(),
  ask: vi.fn(),
  fetchChats: vi.fn(),
  fetchChat: vi.fn(),
  saveChat: vi.fn(),
  updateChat: vi.fn(),
  deleteChat: vi.fn(),
}));
vi.mock('../src/assistant/assistant-api', async (original) => ({
  ...(await original<typeof import('../src/assistant/assistant-api')>()),
  fetchAssistantStatus: api.status,
  askAssistant: api.ask,
}));
vi.mock('../src/assistant/assistant-chats-api', async (original) => ({
  ...(await original<typeof import('../src/assistant/assistant-chats-api')>()),
  fetchChats: api.fetchChats,
  fetchChat: api.fetchChat,
  saveChat: api.saveChat,
  updateChat: api.updateChat,
  deleteChat: api.deleteChat,
}));

import { AssistantButton } from '../src/assistant/AssistantButton';
import { ChatHistory, dayGroup, when } from '../src/assistant/ChatHistory';
import { chatTitle, forStorage, fromStorage, lastChat, rememberChat } from '../src/assistant/chat-storage';
import { useChatSaving } from '../src/assistant/use-chat-saving';

const turn = (role: 'user' | 'assistant', text: string, extra: Partial<ChatTurn> = {}): ChatTurn => ({
  role,
  text,
  steps: [],
  parts: role === 'assistant' && text ? [{ kind: 'text', text }] : [],
  proposals: {},
  ...extra,
});
const summary = (id: string, title: string, extra: Partial<AssistantChatSummary> = {}): AssistantChatSummary => ({
  id,
  title,
  pinned: false,
  turnCount: 2,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...extra,
});
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/studio/data']}>{children}</MemoryRouter>
  </QueryClientProvider>
);

beforeEach(() => {
  localStorage.clear();
  for (const fn of Object.values(api)) fn.mockReset();
  api.status.mockResolvedValue({ available: true, brain: 'claude', model: 'Claude Opus 5.5' });
  api.fetchChats.mockResolvedValue([]);
  api.saveChat.mockImplementation(async (id: string, input: { title: string }) => summary(id, input.title));
  api.ask.mockImplementation(async (_input: AssistantChatInput, onEvent: (e: AssistantEvent) => void) => {
    onEvent({ type: 'step', text: 'Looking at the data entities' });
    onEvent({ type: 'text', text: 'You have **2** entities.' });
    onEvent({ type: 'done' });
  });
});
afterEach(() => cleanup());

describe('saving chats', () => {
  it('titles a chat by its first question and shows a chat saved mid-answer as stopped', () => {
    expect(chatTitle([])).toBe('New chat');
    expect(chatTitle([turn('user', 'How many orders\nper month?')])).toBe('How many orders');
    expect(chatTitle([turn('user', 'x'.repeat(100))])).toHaveLength(78);

    const waiting = turn('assistant', '', {
      pending: true,
      parts: [{ kind: 'proposal', id: 'ap_1' }],
      proposals: { ap_1: { proposal: { id: 'ap_1', title: 'T', changes: [] }, status: 'pending', sending: true } },
    });
    const stored = forStorage([turn('user', 'Build it'), waiting]);
    expect((stored[1] as any).proposals.ap_1.sending).toBeUndefined();
    const back = fromStorage(stored);
    expect(back[1]).toMatchObject({ stopped: true, proposals: { ap_1: { status: 'expired' } } });
    // A saved turn from before parts existed still shows its text
    expect(fromStorage([{ role: 'assistant', text: 'Hi' }])[0].parts).toEqual([{ kind: 'text', text: 'Hi' }]);

    rememberChat('ac_abc12345');
    expect(lastChat()).toBe('ac_abc12345');
    rememberChat(null);
    expect(lastChat()).toBeNull();
  });

  it('saves shortly after changes, not twice when nothing changed, and at once when another chat opens', async () => {
    const save = vi.fn(async (id: string, input: { title: string }) => summary(id, input.title));
    const one = [turn('user', 'First'), turn('assistant', 'Answer')];
    const { result, rerender } = renderHook(({ id, turns }) => useChatSaving(id, turns, save, 30), { wrapper, initialProps: { id: 'ac_one123456', turns: [] as ChatTurn[] } });
    expect(save).not.toHaveBeenCalled();
    rerender({ id: 'ac_one123456', turns: one });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toBe('ac_one123456');
    expect(save.mock.calls[0][1]).toMatchObject({ title: 'First', turns: [{ role: 'user', text: 'First' }, { role: 'assistant', text: 'Answer' }] });
    expect(lastChat()).toBe('ac_one123456');

    rerender({ id: 'ac_one123456', turns: [...one] });
    await new Promise((r) => setTimeout(r, 60));
    expect(save).toHaveBeenCalledTimes(1);

    // A change, then another chat opens before the wait is over: the change is saved now
    rerender({ id: 'ac_one123456', turns: [...one, turn('user', 'More')] });
    const opened = [turn('user', 'Old')];
    act(() => result.current.opened('ac_two123456', opened));
    rerender({ id: 'ac_two123456', turns: opened });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1][0]).toBe('ac_one123456');
    await new Promise((r) => setTimeout(r, 60));
    // The chat just opened isn't sent back unchanged
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe('the saved chats list', () => {
  it('groups chats, searches them, pins and deletes after asking', () => {
    const now = Date.now();
    expect(dayGroup(new Date(now).toISOString(), now)).toBe('Today');
    expect(dayGroup(new Date(now - 40 * 86_400_000).toISOString(), now)).toBe('Older');
    expect(when(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5 min');

    const onOpen = vi.fn();
    const onPin = vi.fn();
    const onDelete = vi.fn();
    render(
      <ChatHistory
        chats={[summary('ac_pinned0001', 'Plant setup', { pinned: true }), summary('ac_today00001', 'Excel report'), summary('ac_older00001', 'Old review', { updatedAt: new Date(now - 40 * 86_400_000).toISOString() })]}
        loading={false}
        error={null}
        activeId="ac_today00001"
        onOpen={onOpen}
        onNew={vi.fn()}
        onPin={onPin}
        onDelete={onDelete}
      />
    );
    expect(within(screen.getByRole('region', { name: 'Pinned' })).getByText('Plant setup')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Today' })).getByText('Excel report')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Older' })).getByText('Old review')).toBeTruthy();
    expect(screen.getByText(/latest 30 chats are kept\. Pin a chat to keep it for good \(up to 20\)/)).toBeTruthy();

    fireEvent.click(screen.getByText('Old review'));
    expect(onOpen).toHaveBeenCalledWith('ac_older00001');
    fireEvent.click(screen.getByRole('button', { name: 'Pin Excel report' }));
    expect(onPin).toHaveBeenCalledWith('ac_today00001', true);
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Plant setup' }));
    expect(onPin).toHaveBeenCalledWith('ac_pinned0001', false);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Old review' }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith('ac_older00001');

    fireEvent.change(screen.getByLabelText('Search chats'), { target: { value: 'excel' } });
    expect(screen.queryByText('Plant setup')).toBeNull();
    expect(screen.getByText('Excel report')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search chats'), { target: { value: 'nothing like it' } });
    expect(screen.getByText('No chat matches.')).toBeTruthy();
  });
});

describe('the assistant from the header button', () => {
  it('keeps the chat when closed, goes full screen with the saved chats beside it, and opens an old chat', async () => {
    render(<AssistantButton />, { wrapper });
    fireEvent.click(await screen.findByRole('button', { name: /Assistant/ }));
    expect(screen.getByRole('heading', { name: 'What shall we build today?' })).toBeTruthy();
    expect(screen.getByText('Claude Opus 5.5')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'How many records does each entity have?' }));
    await waitFor(() => expect(screen.getByText('2').tagName).toBe('STRONG'));
    expect(screen.getByRole('button', { name: /Worked through 1 step/ })).toBeTruthy();
    await waitFor(() => expect(api.saveChat).toHaveBeenCalled());
    expect(api.saveChat.mock.calls.at(-1)![1].title).toBe('How many records does each entity have?');

    // Closing keeps the chat
    fireEvent.click(screen.getByRole('button', { name: 'Close assistant' }));
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Assistant/ }));
    expect(screen.getByText('2').tagName).toBe('STRONG');

    // Full screen: the saved chats beside the conversation
    const chatId = api.saveChat.mock.calls.at(-1)![0];
    api.fetchChats.mockResolvedValue([summary(chatId, 'How many records does each entity have?'), summary('ac_older00001', 'Machine register')]);
    api.fetchChat.mockResolvedValue({
      ...summary('ac_older00001', 'Machine register'),
      turns: [
        { role: 'user', text: 'Make a machine register', steps: [], parts: [], proposals: {} },
        { role: 'assistant', text: 'The register is ready.', steps: [], parts: [{ kind: 'text', text: 'The register is ready.' }], proposals: {} },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    const saved = await screen.findByRole('navigation', { name: 'Saved chats' });
    fireEvent.click(await within(saved).findByText('Machine register'));
    await waitFor(() => expect(screen.getByText('The register is ready.')).toBeTruthy());
    expect(api.fetchChat).toHaveBeenCalledWith('ac_older00001');
    expect(screen.getByRole('banner').textContent).toContain('Make a machine register');
    expect(localStorage.getItem('assistant-view')).toBe('full');

    // Esc leaves full screen
    fireEvent.keyDown(screen.getByLabelText('Your question'), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Saved chats' })).toBeNull();

    // In the panel, the saved chats open over the conversation
    fireEvent.click(screen.getByRole('button', { name: 'Saved chats' }));
    expect(await screen.findByRole('navigation', { name: 'Saved chats' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Saved chats' })).getByRole('button', { name: /New chat/ }));
    expect(screen.getByRole('heading', { name: 'What shall we build today?' })).toBeTruthy();
  });

  it('brings back the last chat after a reload', async () => {
    localStorage.setItem('assistant-last-chat', 'ac_last000001');
    api.fetchChat.mockResolvedValue({
      ...summary('ac_last000001', 'Earlier'),
      turns: [
        { role: 'user', text: 'Earlier question', steps: [], parts: [], proposals: {} },
        { role: 'assistant', text: 'Earlier answer', pending: true, steps: [], parts: [{ kind: 'text', text: 'Earlier answer' }], proposals: {} },
      ],
    });
    render(<AssistantButton />, { wrapper });
    fireEvent.click(await screen.findByRole('button', { name: /Assistant/ }));
    expect(await screen.findByText('Earlier answer')).toBeTruthy();
    expect(screen.getByText('Stopped.')).toBeTruthy();
    expect(api.fetchChat).toHaveBeenCalledWith('ac_last000001');
    // Nothing changed, so it isn't saved again
    await new Promise((r) => setTimeout(r, 900));
    expect(api.saveChat).not.toHaveBeenCalled();
  });

  it('forgets a last chat that is gone', async () => {
    localStorage.setItem('assistant-last-chat', 'ac_gone000001');
    api.fetchChat.mockRejectedValue(new Error('Chat not found'));
    render(<AssistantButton />, { wrapper });
    fireEvent.click(await screen.findByRole('button', { name: /Assistant/ }));
    await waitFor(() => expect(localStorage.getItem('assistant-last-chat')).toBeNull());
    expect(screen.getByRole('heading', { name: 'What shall we build today?' })).toBeTruthy();
  });
});
