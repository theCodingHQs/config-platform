import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act, renderHook, waitFor } from '@testing-library/react';
import type { AssistantChatInput, AssistantEvent } from '@config-platform/schema';
import { readJsonLines } from '../src/assistant/assistant-api';
import { answerBlocks, AnswerText } from '../src/assistant/AnswerText';
import { useAssistantChat } from '../src/assistant/use-assistant-chat';

afterEach(() => cleanup());

/** A stream that delivers `text` in pieces of `size` characters */
function chunked(text: string, size: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size));
      c.close();
    },
  });
}

describe('reading the streamed answer', () => {
  it('rebuilds lines split across pieces and skips broken ones', async () => {
    const seen: unknown[] = [];
    await readJsonLines(chunked('{"type":"step","text":"Counting"}\n{"type":"text","text":"Hi"}\nnot json\n{"type":"done"}', 5), (v) => seen.push(v));
    expect(seen).toEqual([{ type: 'step', text: 'Counting' }, { type: 'text', text: 'Hi' }, { type: 'done' }]);
  });
});

describe('answer formatting', () => {
  it('turns lines into paragraphs and lists, and shows text never as HTML', () => {
    expect(answerBlocks('## Entities\nYou have:\n- **Orders**\n- Tasks\n1. one\n2. two\n\nDone.')).toEqual([
      { kind: 'p', text: 'Entities' },
      { kind: 'p', text: 'You have:' },
      { kind: 'ul', items: ['**Orders**', 'Tasks'] },
      { kind: 'ol', items: ['one', 'two'] },
      { kind: 'p', text: 'Done.' },
    ]);
    const { container } = render(<AnswerText text={'Use `total` and **bold** <img src=x onerror=alert(1)>'} />);
    expect(container.querySelector('code')?.textContent).toBe('total');
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

/** An assistant that plays back events; `hold` keeps the answer open until released */
function fakeAsk(events: AssistantEvent[], hold = false) {
  const asked: AssistantChatInput[] = [];
  let release: () => void = () => {};
  const ask = vi.fn(async (input: AssistantChatInput, onEvent: (e: AssistantEvent) => void, signal: AbortSignal) => {
    asked.push(input);
    for (const e of events) onEvent(e);
    if (hold) {
      await new Promise<void>((resolve) => {
        release = resolve;
        signal.addEventListener('abort', () => resolve());
      });
    }
  });
  return { ask, asked, release: () => release() };
}

describe('the assistant conversation', () => {
  it('shows what it looked at and the answer as it streams, then sends the history with the next question', async () => {
    const { ask, asked } = fakeAsk([
      { type: 'step', text: 'Counting Orders' },
      { type: 'text', text: 'You have ' },
      { type: 'text', text: '12 orders.' },
      { type: 'done' },
    ]);
    const { result } = renderHook(() => useAssistantChat('/studio/data', ask));
    await act(() => result.current.send('  How many orders?  '));
    expect(result.current.turns).toEqual([
      { role: 'user', text: 'How many orders?', steps: [], parts: [], proposals: {} },
      {
        role: 'assistant',
        text: 'You have 12 orders.',
        steps: ['Counting Orders'],
        parts: [{ kind: 'text', text: 'You have 12 orders.' }],
        proposals: {},
        pending: false,
        stopped: false,
      },
    ]);
    expect(asked[0]).toEqual({ messages: [{ role: 'user', content: 'How many orders?' }], screen: '/studio/data' });

    await act(() => result.current.send('And open ones?'));
    expect(asked[1].messages).toEqual([
      { role: 'user', content: 'How many orders?' },
      { role: 'assistant', content: 'You have 12 orders.' },
      { role: 'user', content: 'And open ones?' },
    ]);
  });

  it('shows problems, and leaves failed answers out of the history', async () => {
    const { ask, asked } = fakeAsk([{ type: 'error', message: "Claude refused the API key." }]);
    const { result } = renderHook(() => useAssistantChat('/', ask));
    await act(() => result.current.send('Hi'));
    expect(result.current.turns[1]).toMatchObject({ error: "Claude refused the API key.", pending: false });
    await act(() => result.current.send('Again'));
    expect(asked[1].messages).toEqual([{ role: 'user', content: 'Hi' }, { role: 'user', content: 'Again' }]);
  });

  it('can be stopped while answering; one question at a time', async () => {
    const { ask } = fakeAsk([{ type: 'text', text: 'Partial' }], true);
    const { result } = renderHook(() => useAssistantChat('/', ask));
    let sending!: Promise<void>;
    act(() => {
      sending = result.current.send('Long question');
    });
    await waitFor(() => expect(result.current.busy).toBe(true));
    await act(() => result.current.send('Another'));
    expect(ask).toHaveBeenCalledTimes(1);
    act(() => result.current.stop());
    await act(() => sending);
    expect(result.current.busy).toBe(false);
    expect(result.current.turns[1]).toMatchObject({ text: 'Partial', stopped: true });
  });

  it('shows proposed changes where they came, sends the answer, and refreshes the screens once applied', async () => {
    const onChanged = vi.fn();
    const decide = vi.fn(async () => {});
    let emit!: (e: AssistantEvent) => void;
    let finish!: () => void;
    const ask = vi.fn(async (_input: AssistantChatInput, onEvent: (e: AssistantEvent) => void) => {
      emit = onEvent;
      onEvent({ type: 'text', text: 'Here is the plan.' });
      onEvent({ type: 'proposal', proposal: { id: 'ap_1', title: 'Machines', changes: [] } });
      onEvent({ type: 'ping' });
      await new Promise<void>((resolve) => (finish = resolve));
    });
    const { result } = renderHook(() => useAssistantChat('/', ask, { decide, onChanged }));
    act(() => void result.current.send('Build machines'));
    await waitFor(() => expect(result.current.turns[1]?.proposals.ap_1?.status).toBe('pending'));
    expect(result.current.turns[1].parts).toEqual([{ kind: 'text', text: 'Here is the plan.' }, { kind: 'proposal', id: 'ap_1' }]);

    await act(() => result.current.answer('ap_1', true));
    expect(decide).toHaveBeenCalledWith('ap_1', true);
    expect(result.current.turns[1].proposals.ap_1.status).toBe('approved');
    act(() => {
      emit({ type: 'proposal-result', id: 'ap_1', status: 'applied', results: [] });
      emit({ type: 'text', text: 'Done.' });
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(result.current.turns[1].parts.at(-1)).toEqual({ kind: 'text', text: 'Done.' });
    expect(result.current.turns[1].text).toBe('Here is the plan.Done.');
    await act(async () => finish());
    expect(result.current.turns[1].proposals.ap_1.status).toBe('applied');
  });

  it('marks changes nobody answered as not applied when the answer ends, and shows a failed answer', async () => {
    const decide = vi.fn(async () => {
      throw new Error('These changes were already answered, or waited too long');
    });
    const { ask } = fakeAsk([{ type: 'proposal', proposal: { id: 'ap_2', title: 'x', changes: [] } }], true);
    const { result } = renderHook(() => useAssistantChat('/', ask, { decide }));
    let sending!: Promise<void>;
    act(() => {
      sending = result.current.send('Do it');
    });
    await waitFor(() => expect(result.current.turns[1]?.proposals.ap_2).toBeTruthy());
    await act(() => result.current.answer('ap_2', false));
    expect(result.current.turns[1].proposals.ap_2).toMatchObject({ status: 'pending', error: 'These changes were already answered, or waited too long' });
    act(() => result.current.stop());
    await act(() => sending);
    expect(result.current.turns[1].proposals.ap_2.status).toBe('expired');
  });
});

describe('chats', () => {
  it('starts a new chat, opens a saved one, and keeps a stopped answer out of the chat opened next', async () => {
    const { ask } = fakeAsk([{ type: 'text', text: 'Partial' }], true);
    const { result } = renderHook(() => useAssistantChat('/', ask));
    const first = result.current.chatId;
    expect(first).toMatch(/^ac_[a-z0-9]{9}$/);
    act(() => void result.current.send('Long question'));
    await waitFor(() => expect(result.current.busy).toBe(true));

    // Opening another chat stops the answer; what is left of it doesn't land in the opened chat
    const saved = [
      { role: 'user' as const, text: 'Old question', steps: [], parts: [], proposals: {} },
      { role: 'assistant' as const, text: 'Old answer', steps: [], parts: [{ kind: 'text' as const, text: 'Old answer' }], proposals: {} },
    ];
    await act(async () => result.current.openChat('ac_saved12345', saved));
    expect(result.current.chatId).toBe('ac_saved12345');
    expect(result.current.turns).toEqual(saved);
    expect(result.current.busy).toBe(false);

    act(() => result.current.newChat());
    expect(result.current.turns).toEqual([]);
    expect(result.current.chatId).not.toBe('ac_saved12345');
    expect(result.current.chatId).not.toBe(first);
  });
});

describe('a proposal card', () => {
  const proposal = {
    id: 'ap_9',
    title: 'Equipment register',
    changes: [
      { action: 'Create an entity', summary: 'Equipment with 5 fields', danger: false, method: 'POST' as const, path: '/schema/entities', body: { name: 'equipment' } },
      { action: 'Delete a page', summary: 'The old list', danger: true, method: 'DELETE' as const, path: '/pages/p_1' },
    ],
  };

  it('lists the changes with deletes marked, shows the details, and applies or declines', async () => {
    const { ProposalCard } = await import('../src/assistant/ProposalCard');
    const onAnswer = vi.fn();
    const { rerender } = render(<ProposalCard state={{ proposal, status: 'pending' }} onAnswer={onAnswer} />);
    expect(screen.getByRole('region', { name: 'Proposed changes: Equipment register' })).toBeTruthy();
    expect(screen.getByText('2 changes · waiting for you')).toBeTruthy();
    expect(screen.getByText('One change deletes something or takes away access.')).toBeTruthy();
    expect(screen.getByLabelText('Deletes or takes away access')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Details/ }));
    expect(screen.getByText(/1\. POST \/schema\/entities/).textContent).toContain('"name": "equipment"');

    fireEvent.click(screen.getByRole('button', { name: /Apply changes/ }));
    expect(onAnswer).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: "Don't apply" }));
    expect(onAnswer).toHaveBeenCalledWith(false);

    // Afterwards: what became of each change, and no buttons
    rerender(
      <ProposalCard
        state={{ proposal, status: 'failed', results: [{ action: 'Create an entity', ok: true }, { action: 'Delete a page', ok: false, message: 'Not allowed: builder role or higher required' }] }}
        onAnswer={onAnswer}
      />
    );
    expect(screen.getByRole('status').textContent).toContain('Not everything worked');
    expect(screen.getByLabelText('Done')).toBeTruthy();
    expect(screen.getByText('Not allowed: builder role or higher required')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Apply/ })).toBeNull();
  });
});
