import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { changeUserRole, getAdminUsers } from '../api';
import type { AdminUser, User } from '../api';
import RequestError from '../RequestError';
import { useSession } from '../sessionContext';
import { roleLabels, userRoles } from '../shared/userRoles';
import { useResource } from '../useResource';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' });

function RoleDialog({ account, onClose, onSaved }: {
  account: AdminUser;
  onClose: () => void;
  onSaved: (updated: AdminUser) => void;
}) {
  const [role, setRole] = useState(account.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || account.role === role) return;
    setSaving(true);
    setError(undefined);
    try {
      onSaved(await changeUserRole(account.id, role));
    } catch (failure) {
      setError(failure);
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="role-dialog" aria-labelledby="role-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}>
      <form onSubmit={submit}>
        <h2 id="role-dialog-title">Изменить роль</h2>
        <p>{account.email} · {roleLabels[account.role]}</p>
        <div className="role-field">
          <label htmlFor="admin-role-choice">Новая роль</label>
          <select id="admin-role-choice" className="control-field" value={role} disabled={saving} onChange={(event) => {
            setRole(event.target.value as User['role']);
            setError(undefined);
          }}>
            {userRoles.map((value) => <option key={value} value={value}>{roleLabels[value]}</option>)}
          </select>
        </div>
        {role === 'admin' && role !== account.role && (
          <p className="role-warning">Администратор сможет управлять всеми курсами и назначать роли другим пользователям.</p>
        )}
        {error !== undefined && <RequestError error={error} message="Не удалось изменить роль." />}
        <div className="role-dialog-actions">
          <button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Отмена</button>
          <button type="submit" className="primary-button" disabled={saving || role === account.role}>
            {saving ? 'Сохраняем…' : 'Подтвердить'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function AdminUsersPage() {
  const { user } = useSession();
  const { state, reload } = useResource(getAdminUsers, true, user?.id);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [includeDemo, setIncludeDemo] = useState(false);
  const [account, setAccount] = useState<AdminUser | null>(null);
  const [message, setMessage] = useState('');
  const accounts = state.status === 'ready' ? state.data : [];
  const term = search.trim().toLowerCase();
  const demoAccounts = accounts.filter(({ isDemo }) => isDemo).length;
  const category = includeDemo ? accounts : accounts.filter(({ isDemo }) => !isDemo);
  const visible = category.filter(({ email, fullName, role }) => (
    (!roleFilter || role === roleFilter) && (!term || email.toLowerCase().includes(term) || fullName?.toLowerCase().includes(term))
  ));

  function onSaved(updated: AdminUser) {
    setMessage(`${updated.email}: новая роль — «${roleLabels[updated.role]}».`);
    setAccount(null);
    reload();
  }

  return <>
    <section className="analytics-intro">
      <div>
        <p className="eyebrow">Админ-панель</p>
        <h1 className="route-title">Пользователи и роли</h1>
        <p>Находите учётные записи и управляйте правами доступа. Свою роль изменить нельзя.</p>
      </div>
      <Link to="/stats" className="secondary-button">Статистика платформы →</Link>
    </section>
    {message && <p className="operation-status" role="status">{message}</p>}
    {state.status === 'loading' && <p className="empty-state" role="status">Загружаем пользователей…</p>}
    {state.status === 'error' && <RequestError error={state.error} message="Не удалось загрузить пользователей." retry={reload} />}
    {state.status === 'ready' && (
      <section className="admin-accounts" aria-labelledby="admin-accounts-title">
        <h2 id="admin-accounts-title">Учётные записи</h2>
        <div className="admin-filters">
          <div className="role-field">
            <label htmlFor="admin-user-search">Поиск</label>
            <input id="admin-user-search" className="control-field" type="search" value={search} placeholder="Email или имя"
              onChange={(event) => setSearch(event.target.value)} />
          </div>
          <div className="role-field">
            <label htmlFor="admin-role-filter">Роль</label>
            <select id="admin-role-filter" className="control-field" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
              <option value="">Все роли</option>
              {userRoles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
            </select>
          </div>
        </div>
        {demoAccounts > 0 && <label className="admin-demo-filter">
          <input type="checkbox" checked={includeDemo} onChange={(event) => setIncludeDemo(event.target.checked)} />
          Показывать демо-учётки ({demoAccounts})
        </label>}
        <p className="admin-result-count" role="status">Показано: {visible.length} из {category.length}</p>
        {visible.length === 0 ? <p className="empty-state">По этим фильтрам никого не найдено.</p> : (
          <ul className="admin-user-list">
            {visible.map((row) => (
              <li className="admin-user-row" key={row.id}>
                <div className="admin-user-identity">
                  <strong>{row.fullName || row.email}</strong>
                  {row.fullName && <span>{row.email}</span>}
                  <small>{row.isDemo ? 'Демо · ' : ''}Регистрация: {dateFormat.format(new Date(row.createdAt))}</small>
                </div>
                <span className={`admin-role-badge admin-role-badge--${row.role}`}>{roleLabels[row.role]}</span>
                {row.id === user?.id
                  ? <span className="admin-self-label">Ваш аккаунт</span>
                  : <button type="button" className="secondary-button" aria-label={`Изменить роль: ${row.email}`} onClick={() => {
                    setAccount(row);
                    setMessage('');
                  }}>Изменить роль</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    )}
    {account && <RoleDialog account={account} onClose={() => setAccount(null)} onSaved={onSaved} />}
  </>;
}
