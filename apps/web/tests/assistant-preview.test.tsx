import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AssistantChatInput, AssistantEvent, AssistantPreviewRequest } from '@config-platform/schema';

const mocks = vi.hoisted(() => ({ send: vi.fn(), toPng: vi.fn() }));
vi.mock('../src/assistant/preview/preview-api', () => ({ sendPreview: mocks.send }));
vi.mock('../src/assistant/preview/svg-to-png', async (original) => ({
  ...(await original<typeof import('../src/assistant/preview/svg-to-png')>()),
  svgToPng: mocks.toPng,
}));

import { darkMode, pictureSize, standaloneSvg } from '../src/assistant/preview/svg-to-png';
import { PreviewStage, seedSymbols } from '../src/assistant/preview/PreviewStage';
import { useAssistantChat } from '../src/assistant/use-assistant-chat';
import { forStorage } from '../src/assistant/chat-storage';

afterEach(() => {
  cleanup();
  mocks.send.mockReset();
  mocks.toPng.mockReset();
});

const NS = 'http://www.w3.org/2000/svg';
const el = (name: string, attrs: Record<string, string>) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

describe('a picture of a drawing', () => {
  it('says which mode it was drawn in, also when the person follows the system setting', () => {
    const root = document.documentElement;
    root.setAttribute('data-theme', 'system');
    root.style.colorScheme = 'dark';
    expect(darkMode()).toBe(true);
    root.style.colorScheme = 'light';
    expect(darkMode()).toBe(false);
    root.removeAttribute('data-theme');
    root.style.colorScheme = '';
  });

  it('is sized for Claude: big drawings smaller, small ones larger', () => {
    expect(pictureSize(200, 100)).toEqual({ width: 600, height: 300, scale: 3 });
    expect(pictureSize(3136, 1000)).toEqual({ width: 1568, height: 500, scale: 0.5 });
  });

  it("carries the theme's colours, stops animations, leaves out pictures from other sites and paints the background", () => {
    const svg = el('svg', { class: 'vis-scene', viewBox: '0 0 200 100' }) as SVGSVGElement;
    svg.style.setProperty('--vis-blue', 'royalblue');
    svg.append(
      el('rect', { x: '0', y: '0', width: '50', height: '20', fill: 'var(--vis-blue)' }),
      el('image', { href: 'https://example.com/logo.png', width: '10', height: '10' }),
      el('image', { href: 'data:image/png;base64,AAAA', width: '10', height: '10' }),
    );
    document.body.append(svg);
    const { markup, leftOut } = standaloneSvg(svg, 200, 100, 'linen');
    expect(leftOut).toBe(1);
    expect(markup).toContain('fill="royalblue"');
    expect(markup).not.toContain('example.com');
    expect(markup).toContain('data:image/png;base64,AAAA');
    expect(markup).toMatch(/width="600" height="300"/);
    expect(markup).toContain('* { animation: none !important');
    expect(markup).toMatch(/<rect x="0" y="0" width="200" height="100" fill="linen"/);
    svg.remove();
  });
});

describe('drawings the assistant asks to see', () => {
  const request: AssistantPreviewRequest = {
    id: 'apv_test00000001',
    visual: { name: 'Panel', kind: 'drawing', definition: { version: 2, width: 200, height: 100, mode: 'flat', grid: false, gridSize: 10, nodes: [{ id: 'g', kind: 'symbol', ref: '<<1.id>>', attrs: { x: 10, y: 10 } }] } },
    symbols: [{ ref: '<<1.id>>', definition: { version: 2, width: 40, height: 40, mode: 'flat', grid: false, gridSize: 10, nodes: [{ id: 'dot', kind: 'ellipse', attrs: { x: 20, y: 20, rx: 10, ry: 10 } }] } }],
  };
  const wrapper = (client: QueryClient) => ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

  it('are drawn out of sight with their unsaved symbols, and the picture goes back', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedSymbols(client, request);
    mocks.toPng.mockResolvedValue({ dataUrl: 'data:image/png;base64,PIC', width: 600, height: 300, note: 'light mode' });
    mocks.send.mockResolvedValue(undefined);
    const done = vi.fn();
    const { container } = render(<PreviewStage queue={[request]} onDone={done} />, { wrapper: wrapper(client) });
    // The symbol from the request is drawn, not a missing-symbol placeholder
    await waitFor(() => expect(container.querySelector('ellipse')).not.toBeNull());
    await waitFor(() => expect(done).toHaveBeenCalledWith('apv_test00000001', 'data:image/png;base64,PIC'), { timeout: 4000 });
    expect(mocks.send).toHaveBeenCalledWith('apv_test00000001', { image: 'data:image/png;base64,PIC', note: 'light mode' });
    expect(mocks.toPng.mock.calls[0][1]).toMatchObject({ width: 200, height: 100 });
  });

  it("tell the assistant when the browser couldn't make the picture", async () => {
    mocks.toPng.mockRejectedValue(new Error('no canvas here'));
    mocks.send.mockResolvedValue(undefined);
    const done = vi.fn();
    const client = new QueryClient();
    seedSymbols(client, request);
    render(<PreviewStage queue={[request]} onDone={done} />, { wrapper: wrapper(client) });
    await waitFor(() => expect(done).toHaveBeenCalledWith('apv_test00000001'), { timeout: 4000 });
    expect(mocks.send).toHaveBeenCalledWith('apv_test00000001', { error: 'no canvas here' });
  });

  it('reach the stage from the chat, and their pictures show with the answer but are not saved', async () => {
    const onPreview = vi.fn();
    let finish!: () => void;
    const ask = vi.fn(async (_input: AssistantChatInput, onEvent: (e: AssistantEvent) => void) => {
      onEvent({ type: 'step', text: 'Looking at the drawing' });
      onEvent({ type: 'preview', request });
      await new Promise<void>((r) => (finish = r));
      onEvent({ type: 'done' });
    });
    const { result } = renderHook(() => useAssistantChat('/studio/visuals', ask, { onPreview }));
    act(() => void result.current.send('Draw a panel'));
    await waitFor(() => expect(onPreview).toHaveBeenCalledWith(request));
    act(() => result.current.addPreview('data:image/png;base64,PIC'));
    expect(result.current.turns.at(-1)?.previews).toEqual(['data:image/png;base64,PIC']);
    await act(async () => finish());
    expect(JSON.stringify(forStorage(result.current.turns))).not.toContain('base64,PIC');
  });
});
