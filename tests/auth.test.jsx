import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { useAuth } from '../src/hooks';
import { apiRequest } from '../src/api';
import { json } from './setup';

const profile = { userId: 'listener-1', fullName: 'Участник', email: 'listener@example.com', role: 'Listener' };

test('a cached Organizer role without a JWT cannot authenticate the user', () => {
  localStorage.setItem('userId', 'fake');
  localStorage.setItem('role', 'Organizer');
  const { result } = renderHook(useAuth);
  expect(result.current.user).toBeNull();
  expect(result.current.token).toBe('');
  expect(result.current.checking).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('a saved JWT is verified through /auth/me and the server role replaces cached data', async () => {
  sessionStorage.setItem('science-conferences.session', 'saved-jwt');
  localStorage.setItem('userId', 'fake');
  localStorage.setItem('role', 'Organizer');
  fetch.mockResolvedValue(json(profile));
  const { result } = renderHook(useAuth);
  await waitFor(() => expect(result.current.user?.role).toBe('Listener'));
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('/api/auth/me');
  expect(options.headers.get('Authorization')).toBe('Bearer saved-jwt');
  expect(localStorage.getItem('role')).toBe('Listener');
});

test('login refuses a tokenless response; a valid JWT is persisted and attached to protected requests', async () => {
  const { result } = renderHook(useAuth);
  expect(() => result.current.signIn(profile)).toThrow('JWT');
  expect(result.current.user).toBeNull();
  act(() => result.current.signIn({ ...profile, access_token: 'login-jwt' }));
  expect(sessionStorage.getItem('science-conferences.session')).toBe('login-jwt');
  fetch.mockResolvedValue(json([]));
  await apiRequest('/registrations', { token: result.current.token });
  expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer login-jwt');
});

test('a protected 401 expires the matching session instead of leaving organizer controls unlocked', async () => {
  const { result } = renderHook(useAuth);
  act(() => result.current.signIn({ ...profile, role: 'Organizer', access_token: 'expired-jwt' }));
  fetch.mockResolvedValue(new Response(null, { status: 401 }));
  await act(async () => {
    await expect(apiRequest('/talk-submissions', { token: 'expired-jwt' })).rejects.toMatchObject({ status: 401 });
  });
  expect(result.current.user).toBeNull();
  expect(result.current.token).toBe('');
  expect(sessionStorage.getItem('science-conferences.session')).toBeNull();
  expect(result.current.verificationError).toContain('Сессия истекла');
});

test('a 403 reports access denied but keeps a valid listener session', async () => {
  const { result } = renderHook(useAuth);
  act(() => result.current.signIn({ ...profile, access_token: 'listener-jwt' }));
  fetch.mockResolvedValue(new Response(null, { status: 403 }));
  await expect(apiRequest('/talk-submissions', { token: 'listener-jwt' })).rejects.toMatchObject({ status: 403 });
  expect(result.current.user.role).toBe('Listener');
});
