import { useRef, useState } from 'react';
import { Check, LogIn, UserPlus } from 'lucide-react';
import { apiRequest, errorMessage } from '../api';
import { useApiList } from '../hooks';

export default function ConferenceRegistration({ conferenceId, userId, token, busy, setBusy, onRequireAuth, notify }) {
  const registrations = useApiList(token && userId ? '/registrations' : null, token);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  // Organizers receive everyone's registrations, so always match BOTH ids.
  const registration = registrations.items.find((item) =>
    String(item.conferenceId) === String(conferenceId) && String(item.userId) === String(userId));

  async function toggleRegistration() {
    if (!token || !userId) { onRequireAuth(); return; }
    if (busy || inFlight.current || registrations.loading || registrations.error) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      if (registration) {
        await apiRequest('/registrations/' + encodeURIComponent(registration.id), { token, method: 'DELETE' }, 204);
        registrations.updateItems((items) => items.filter((item) => item.id !== registration.id));
        notify('Запись на конференцию отменена.');
      } else {
        const created = await apiRequest('/registrations', { token, method: 'POST', json: { conferenceId } }, 201);
        if (created?.id) registrations.updateItems((items) => [...items, created]);
        else registrations.reload();
        notify('Ты зарегистрирован на конференцию.');
      }
    } catch (err) {
      if (err.status === 409) {
        registrations.reload();
        setError('Ты уже зарегистрирован. Обновляем информацию о записи.');
      } else if (err.status === 404 && registration) {
        registrations.reload();
        setError('Эта запись уже отменена. Обновляем список.');
      } else {
        setError(errorMessage(err));
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="registration-panel" aria-labelledby="registration-title">
      <div>
        <h3 id="registration-title">Участие в конференции</h3>
        <p className="muted">{!token ? 'Войди, чтобы записаться как слушатель.' : registrations.loading ? 'Проверяем твою запись…' :
          registration ? 'Ты зарегистрирован как слушатель.' : 'Запишись на мероприятие — регистрация сохранится в твоём аккаунте.'}</p>
      </div>
      {registration && <span className="registration-confirmed"><Check size={16} /> Запись подтверждена</span>}
      <button type="button" className={'button ' + (registration ? 'secondary' : 'primary')}
        disabled={busy || registrations.loading || Boolean(registrations.error)} onClick={toggleRegistration}>
        {!token ? <LogIn size={17} /> : <UserPlus size={17} />}
        {!token ? 'Войти и зарегистрироваться' : busy ? 'Сохраняем…' : registration ? 'Отменить запись' : 'Зарегистрироваться'}
      </button>
      {registrations.error && <p className="form-alert" role="alert">
        {[401, 403].includes(registrations.status) ? 'Войди снова, чтобы управлять записью.' : registrations.error}
        <button type="button" className="text-button" disabled={busy} onClick={() => { setError(''); registrations.reload(); }}>Повторить</button>
      </p>}
      {error && <p className="form-alert" role="alert">{error}</p>}
    </section>
  );
}
