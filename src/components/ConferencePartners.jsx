import { useRef, useState } from 'react';
import { Building2, Plus, Trash2 } from 'lucide-react';
import { apiRequest, errorMessage } from '../api';
import { useApiList } from '../hooks';

export default function ConferencePartners({ conferenceId, token, canManage, busy, setBusy, notify }) {
  const partners = useApiList('/partners?' + new URLSearchParams({ conferenceId }));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  async function mutate(action) {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { setError([401, 403].includes(err.status) ? 'Войдите как организатор, чтобы управлять партнёрами.' : errorMessage(err)); }
    finally { inFlight.current = false; setBusy(false); }
  }

  function add(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const companyName = form.get('companyName').trim();
    const tier = form.get('tier').trim() || 'General';
    const logoUrl = form.get('logoUrl').trim();
    if (!companyName) { setError('Введи название компании.'); return; }
    return mutate(async () => {
      const created = await apiRequest('/partners', { token, method: 'POST', json: { conferenceId, companyName, tier, logoUrl } }, 201);
      if (created?.id) partners.updateItems((items) => [...items, created]);
      else partners.reload();
      setAdding(false);
      notify('Партнёр добавлен.');
    });
  }

  function remove(partner) {
    return mutate(async () => {
      await apiRequest('/partners/' + encodeURIComponent(partner.id), { token, method: 'DELETE' }, 204);
      partners.updateItems((items) => items.filter((item) => item.id !== partner.id));
      notify('Партнёр удалён.');
    });
  }

  return (
    <section className="partners-section" aria-labelledby="partners-title">
      <div className="track-heading">
        <h3 id="partners-title" className="modal-section-title"><Building2 size={17} /> Партнёры</h3>
        {canManage && !adding && <button type="button" className="text-button" disabled={busy || partners.loading || Boolean(partners.error)}
          onClick={() => { setError(''); setAdding(true); }}><Plus size={16} /> Добавить партнёра</button>}
      </div>
      {partners.loading && <p className="muted" role="status">Загружаем партнёров…</p>}
      {partners.error && <p className="form-alert" role="alert">{partners.error}
        <button type="button" className="text-button" disabled={busy} onClick={partners.reload}>Повторить</button>
      </p>}
      {!partners.loading && !partners.error && !partners.items.length && <p className="muted">Партнёры пока не добавлены.</p>}
      <ul className="partner-list">
        {partners.items.map((partner) => <li key={partner.id}>
          <div><strong>{partner.companyName}</strong><span className="partner-tier">{partner.tier || 'General'}</span></div>
          {canManage && <button type="button" className="icon-button" disabled={busy}
            aria-label={'Удалить партнёра ' + partner.companyName} onClick={() => remove(partner)}><Trash2 size={17} /></button>}
        </li>)}
      </ul>
      {canManage && adding && <form className="stack-form partner-form" onSubmit={add} aria-busy={busy}>
        <fieldset disabled={busy}>
          <label>Название компании <input name="companyName" required maxLength={120} /></label>
          <label>Уровень партнёрства <input name="tier" defaultValue="General" maxLength={50} /></label>
          <label>Ссылка на логотип <input name="logoUrl" type="url" maxLength={500} placeholder="https://example.com/logo.png" /></label>
        </fieldset>
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => { setAdding(false); setError(''); }}>Отмена</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Добавить партнёра'}</button>
        </div>
      </form>}
      {error && <p className="form-alert" role="alert">{error}</p>}
    </section>
  );
}
