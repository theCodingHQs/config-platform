import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { AuthContext, usePageUser } from '../src/context/auth-context';

afterEach(() => cleanup());

const signedIn = (user: unknown) => ({ children }: { children: React.ReactNode }) => (
  <AuthContext.Provider value={{ user: user as never, loading: false, login: async () => user as never, signup: async () => user as never, acceptInvite: async () => user as never, logout: async () => {}, refetchUser: async () => {} }}>
    {children}
  </AuthContext.Provider>
);

describe('the person pages see as {{ user }}', () => {
  it('is the signed-in person, not a placeholder', () => {
    const { result } = renderHook(() => usePageUser(), { wrapper: signedIn({ id: 'u_42', email: 'sam@example.com', tenantId: 't_1', role: 'viewer' }) });
    expect(result.current).toEqual({ id: 'u_42', email: 'sam@example.com', name: 'sam@example.com', role: 'viewer' });
  });

  it('is undefined when nobody is signed in', () => {
    expect(renderHook(() => usePageUser()).result.current).toBeUndefined();
  });
});
