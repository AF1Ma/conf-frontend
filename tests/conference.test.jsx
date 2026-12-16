import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import ConferenceRegistration from '../src/components/ConferenceRegistration';
import ConferencePartners from '../src/components/ConferencePartners';
import ConferenceDialog from '../src/components/ConferenceDialog';
import ModerationPanel from '../src/components/ModerationPanel';
import { json } from './setup';

const own = { id: 'my-registration', conferenceId: 'conf-1', userId: 'me', status: 'Confirmed' };
const someoneElse = { ...own, id: 'someone-elses-registration', userId: 'someone-else' };
const notify = vi.fn();

function Registration({ token = 'jwt', userId = 'me', onRequireAuth = vi.fn() }) {
  const [busy, setBusy] = useState(false);
  return <ConferenceRegistration conferenceId="conf-1" token={token} userId={userId} busy={busy} setBusy={setBusy}
    onRequireAuth={onRequireAuth} notify={notify} />;
}
function Partners() {
  const [busy, setBusy] = useState(false);
  return <ConferencePartners conferenceId="conf-1" token="organizer-jwt" canManage busy={busy} setBusy={setBusy} notify={notify} />;
}

test('a guest is offered login without calling the protected registrations API', async () => {
  const requireAuth = vi.fn();
  render(<Registration token="" userId={undefined} onRequireAuth={requireAuth} />);
  await userEvent.click(screen.getByRole('button', { name: 'Войти и зарегистрироваться' }));
  expect(requireAuth).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});

test('an organizer registers themselves even when GET returns another attendee registration', async () => {
  fetch.mockResolvedValueOnce(json([someoneElse])).mockResolvedValueOnce(json(own, 201));
  render(<Registration />);
  const button = await screen.findByRole('button', { name: 'Зарегистрироваться' });
  await waitFor(() => expect(button.disabled).toBe(false));
  await userEvent.click(button);
  await screen.findByRole('button', { name: 'Отменить запись' });
  const [url, options] = fetch.mock.calls[1];
  expect(url).toBe('/api/registrations');
  expect(options.method).toBe('POST');
  expect(JSON.parse(options.body)).toEqual({ conferenceId: 'conf-1' });
  expect(options.headers.get('Authorization')).toBe('Bearer jwt');
});

test('cancellation deletes only the current users registration and accepts an empty 204 response', async () => {
  fetch.mockResolvedValueOnce(json([someoneElse, own])).mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<Registration />);
  await userEvent.click(await screen.findByRole('button', { name: 'Отменить запись' }));
  await screen.findByRole('button', { name: 'Зарегистрироваться' });
  expect(fetch.mock.calls[1][0]).toBe('/api/registrations/my-registration');
  expect(fetch.mock.calls[1][1].method).toBe('DELETE');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('409 refreshes the registrations list and exposes cancellation instead of retrying POST', async () => {
  fetch.mockResolvedValueOnce(json([])).mockResolvedValueOnce(json({ message: 'Already registered' }, 409))
    .mockResolvedValueOnce(json([own]));
  render(<Registration />);
  const button = await screen.findByRole('button', { name: 'Зарегистрироваться' });
  await waitFor(() => expect(button.disabled).toBe(false));
  await userEvent.click(button);
  await screen.findByRole('button', { name: 'Отменить запись' });
  expect(fetch.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

test('a registration in flight disables the button and prevents duplicate POSTs', async () => {
  let complete;
  fetch.mockResolvedValueOnce(json([])).mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
  render(<Registration />);
  const button = await screen.findByRole('button', { name: 'Зарегистрироваться' });
  await waitFor(() => expect(button.disabled).toBe(false));
  await userEvent.dblClick(button);
  expect(screen.getByRole('button', { name: 'Сохраняем…' }).disabled).toBe(true);
  expect(fetch.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
  complete(json(own, 201));
  await screen.findByRole('button', { name: 'Отменить запись' });
});

test('partners are publicly fetched; organizer can add and delete with JWT and exact server fields', async () => {
  const partner = { id: 'partner-1', conferenceId: 'conf-1', companyName: 'Научный центр', tier: 'Gold', logoUrl: '' };
  fetch.mockResolvedValueOnce(json([])).mockResolvedValueOnce(json(partner, 201))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<Partners />);
  const addButton = screen.getByRole('button', { name: 'Добавить партнёра' });
  await waitFor(() => expect(addButton.disabled).toBe(false));
  expect(fetch.mock.calls[0][0]).toBe('/api/partners?conferenceId=conf-1');
  expect(fetch.mock.calls[0][1].headers.has('Authorization')).toBe(false);
  await userEvent.click(addButton);
  await userEvent.type(screen.getByLabelText('Название компании'), partner.companyName);
  fireEvent.change(screen.getByLabelText('Уровень партнёрства'), { target: { value: 'Gold' } });
  await userEvent.click(screen.getByRole('button', { name: 'Добавить партнёра' }));
  await screen.findByText('Научный центр');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ conferenceId: 'conf-1', companyName: partner.companyName, tier: 'Gold', logoUrl: '' });
  expect(fetch.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer organizer-jwt');
  await userEvent.click(screen.getByRole('button', { name: 'Удалить партнёра Научный центр' }));
  await waitFor(() => expect(screen.queryByText('Научный центр')).toBeNull());
  expect(fetch.mock.calls[2][0]).toBe('/api/partners/partner-1');
  expect(fetch.mock.calls[2][1].method).toBe('DELETE');
});

test('CFP loads conference tracks and submits their actual id rather than a hardcoded section', async () => {
  const track = { id: 'real-track-uuid-123', conferenceId: 'conf-1', name: 'Распределённые системы' };
  fetch.mockImplementation(async (url, options) => {
    if (url === '/api/tracks?conferenceId=conf-1') return json([track]);
    if (url === '/api/partners?conferenceId=conf-1') return json([]);
    if (url === '/api/talk-submissions' && options.method === 'POST') return json({ id: 'submission-1', status: 'Submitted' }, 201);
    throw new Error('Unexpected request: ' + url);
  });
  const submitted = vi.fn();
  render(<ConferenceDialog conference={{ id: 'conf-1', title: 'Научная конференция' }} token="" user={null}
    onSubmitted={submitted} onTrackCreated={vi.fn()} onRequireAuth={vi.fn()} onClose={vi.fn()} onSave={vi.fn()} notify={notify} />);
  await screen.findByText(track.name);
  await userEvent.click(screen.getByRole('button', { name: 'Хочу стать спикером' }));
  await userEvent.type(screen.getByLabelText(/Тема выступления/), 'Архитектура систем');
  await userEvent.selectOptions(screen.getByLabelText(/Секция/), track.id);
  await userEvent.click(screen.getByRole('button', { name: 'Отправить на модерацию' }));
  await waitFor(() => expect(submitted).toHaveBeenCalledOnce());
  const options = fetch.mock.calls.find(([url]) => url === '/api/talk-submissions')[1];
  expect(JSON.parse(options.body)).toMatchObject({ title: 'Архитектура систем', trackId: track.id, speakerId: 'speaker-1' });
});

test('moderation PATCH updates the status after the server response', async () => {
  const submission = { id: 'talk-1', title: 'Доклад', abstract: 'Тезисы', status: 'Submitted' };
  fetch.mockResolvedValueOnce(json([submission])).mockResolvedValueOnce(json({ submission: { ...submission, status: 'Approved' } }));
  render(<ModerationPanel token="organizer-jwt" notify={notify} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Принять' }));
  await screen.findByText('Одобрен');
  expect(screen.queryByRole('button', { name: 'Принять' })).toBeNull();
  expect(fetch.mock.calls[1][0]).toBe('/api/talk-submissions/talk-1/status');
  expect(fetch.mock.calls[1][1].method).toBe('PATCH');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ status: 'Approved' });
});

test('moderation explains 403 without showing mutation buttons', async () => {
  fetch.mockResolvedValue(new Response(null, { status: 403 }));
  render(<ModerationPanel token="listener-jwt" notify={notify} />);
  expect((await screen.findByRole('alert')).textContent).toContain('Войдите как организатор');
  expect(screen.queryByRole('button', { name: 'Принять' })).toBeNull();
});
