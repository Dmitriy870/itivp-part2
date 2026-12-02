import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { useSession } from '../sessionContext';
import RequestError from '../RequestError';

export default function ProfilePage() {
  const { user, saveProfile } = useSession();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    setError(undefined);
    try { await saveProfile(fullName.trim()); setSaved(true); }
    catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  return <>
    <Link className="back-link" to="/#my-courses">← В личный кабинет</Link>
    <h1 className="route-title">Профиль слушателя</h1>
    <form className="editor" onSubmit={submit}>
      <p>{user?.email}</p>
      <p>Укажите ФИО до сдачи итогового теста. Оно будет записано в именной сертификат и доступно по ссылке проверки подлинности.</p>
      <label>Фамилия, имя, отчество (при наличии)
        <input required minLength={5} maxLength={160} value={fullName} disabled={busy}
          autoComplete="name" onChange={(event) => { setFullName(event.target.value); setSaved(false); }} />
      </label>
      <p>Уже выданные сертификаты сохраняют ФИО на момент выдачи. Изменение профиля не переписывает их.</p>
      {error !== undefined && <RequestError error={error} message="Не удалось сохранить профиль." />}
      {saved && <p className="operation-status" role="status">Профиль сохранён.</p>}
      <button className="primary-button" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить профиль'}</button>
    </form>
  </>;
}
