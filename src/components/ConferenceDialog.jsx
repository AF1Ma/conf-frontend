import { useState } from 'react';
import { Bookmark, CalendarDays, Layers3, MapPin, Mic2, Plus } from 'lucide-react';
import { formatDate } from '../dates';
import { useApiList } from '../hooks';
import Modal from './Modal';
import TalkSubmission from './TalkSubmission';
import CreateTrackForm from './CreateTrackForm';
import ConferenceRegistration from './ConferenceRegistration';
import ConferencePartners from './ConferencePartners';

export default function ConferenceDialog({ conference, saved, onSave, onClose, token, user, onSubmitted, onTrackCreated, onRequireAuth, notify }) {
  const [stage, setStage] = useState('details');
  const [busy, setBusy] = useState(false);
  const { items: tracks, loading, error, reload } = useApiList('/tracks?' +
    new URLSearchParams({ conferenceId: conference.id }));
  const submitting = stage === 'submission';
  const creatingTrack = stage === 'track';
  const isOrganizer = Boolean(token && user?.role === 'Organizer');
  const canManage = isOrganizer && String(conference.organizerId) === user.id;

  return (
    <Modal id="conference-title" busy={busy} onDismiss={onClose}>
      <div className="modal-emblem">
        {submitting ? <Mic2 size={24} /> : creatingTrack ? <Layers3 size={24} /> : <CalendarDays size={24} />}
      </div>
      <p className="eyebrow">{submitting ? 'ПОДАЧА ДОКЛАДА' : creatingTrack ? 'ОРГАНИЗАТОР' : 'КОНФЕРЕНЦИЯ'}</p>
      <h2 id="conference-title">{submitting ? 'Подать доклад' : creatingTrack ? 'Новая секция' : conference.title}</h2>
      {submitting && <>
        <p className="muted modal-intro">{conference.title}</p>
        <TalkSubmission tracks={tracks} token={token} speakerId={user?.id} busy={busy} setBusy={setBusy}
          onBack={() => setStage('details')} onSuccess={onSubmitted} />
      </>}
      {creatingTrack && <>
        <p className="muted modal-intro">{conference.title}</p>
        <CreateTrackForm conferenceId={conference.id} token={token} busy={busy} setBusy={setBusy}
          onBack={() => setStage('details')} onCreated={() => { reload(); setStage('details'); onTrackCreated(); }} />
      </>}
      {stage === 'details' && <>
        <div className="conference-facts">
          <div><CalendarDays size={18} /><span><small>Даты проведения · МСК</small>
            <strong>{formatDate(conference.startDate)}</strong>
            {conference.endDate && <span className="muted">до {formatDate(conference.endDate)}</span>}
          </span></div>
          <div><MapPin size={18} /><span><small>Место проведения</small><strong>{conference.location || 'Уточняется'}</strong></span></div>
        </div>
        <h3 className="modal-section-title">О конференции</h3>
        <p className="conference-description">{conference.description || 'Описание пока не добавлено.'}</p>
        <ConferenceRegistration key={token || 'guest'} conferenceId={conference.id} userId={user?.id} token={token}
          busy={busy} setBusy={setBusy} onRequireAuth={onRequireAuth} notify={notify} />
        <div className="track-heading">
          <h3 className="modal-section-title"><Layers3 size={17} /> Секции</h3>
          {canManage && <button type="button" className="text-button" disabled={busy} onClick={() => setStage('track')}>
            <Plus size={16} /> Добавить секцию
          </button>}
        </div>
        {loading && <p className="muted" role="status">Загружаем секции…</p>}
        {error && <p className="form-alert" role="alert">{error} <button type="button" className="text-button" onClick={reload}>Повторить</button></p>}
        {!loading && !error && tracks.length === 0 && <p className="muted">Секции пока не добавлены. Подать доклад можно, когда появится секция.</p>}
        {tracks.length > 0 && <ul className="track-list">{tracks.map((track) => <li key={track.id}>{track.name}</li>)}</ul>}
        <ConferencePartners conferenceId={conference.id} token={token} canManage={isOrganizer}
          busy={busy} setBusy={setBusy} notify={notify} />
        <div className="modal-actions">
          <button type="button" className="button secondary" aria-pressed={saved} disabled={busy} onClick={onSave}>
            <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'В расписании' : 'В расписание'}
          </button>
          <button type="button" className="button primary" disabled={busy || loading || Boolean(error) || tracks.length === 0}
            onClick={() => setStage('submission')}><Mic2 size={18} /> Хочу стать спикером</button>
        </div>
      </>}
    </Modal>
  );
}
