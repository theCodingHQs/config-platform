import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useLeaveGuard, LEAVE_MESSAGE } from '../src/components/use-leave-guard';

function Editor({ dirty, onBack }: { dirty: boolean; onBack: (left: boolean) => void }) {
  const confirmLeave = useLeaveGuard(dirty);
  const navigated = vi.fn();
  return (
    <div>
      {/* Stands in for a router link: its own click handler runs unless the guard stopped the click */}
      <a href="/studio/pages" onClick={(e) => { e.preventDefault(); navigated(); (window as any).__navigated = ((window as any).__navigated || 0) + 1; }}>Pages</a>
      <a href="/studio/pages" target="_blank" rel="noreferrer">Pages in a new tab</a>
      <button onClick={() => onBack(confirmLeave())}>Back</button>
    </div>
  );
}

describe('useLeaveGuard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    (window as any).__navigated = 0;
  });

  it('lets a link through without asking while nothing is unsaved', () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(<Editor dirty={false} onBack={() => {}} />);
    fireEvent.click(screen.getByText('Pages'));
    expect(confirm).not.toHaveBeenCalled();
    expect((window as any).__navigated).toBe(1);
  });

  it('asks before following an in-app link with unsaved work, and stays when cancelled', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Editor dirty onBack={() => {}} />);
    fireEvent.click(screen.getByText('Pages'));
    expect(confirm).toHaveBeenCalledWith(LEAVE_MESSAGE);
    expect((window as any).__navigated ?? 0).toBe(0);
    fireEvent.click(screen.getByText('Pages'));
    expect((window as any).__navigated).toBe(1);
    // A new tab doesn't leave the editor, so it isn't asked about
    fireEvent.click(screen.getByText('Pages in a new tab'));
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('gives an editor’s own Back button the same question', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const results: boolean[] = [];
    const { rerender } = render(<Editor dirty onBack={(left) => results.push(left)} />);
    fireEvent.click(screen.getByText('Back'));
    rerender(<Editor dirty={false} onBack={(left) => results.push(left)} />);
    fireEvent.click(screen.getByText('Back'));
    expect(results).toEqual([false, true]);
  });

  it('warns when the tab is closed or reloaded with unsaved work', () => {
    const { rerender } = render(<Editor dirty onBack={() => {}} />);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    rerender(<Editor dirty={false} onBack={() => {}} />);
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
  });
});
