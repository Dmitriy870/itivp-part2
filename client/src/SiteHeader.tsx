import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useSession } from './sessionContext';
import { roleLabels } from './shared/userRoles';

function SectionLinks({ signedIn }: { signedIn: boolean }) {
  return <>
    <Link to="/courses">Каталог</Link>
    <Link to="/#webinars">Вебинары</Link>
    <Link to="/stats">Статистика</Link>
    {signedIn && <Link to="/#my-courses">Мои программы</Link>}
  </>;
}

export default function SiteHeader({ onSignOut }: { onSignOut?: () => Promise<void> }) {
  const { user, checking, signOut } = useSession();
  const navigate = useNavigate();
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) {
        menu.current?.removeAttribute('open');
      }
    }

    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  function closeMenu() {
    menu.current?.removeAttribute('open');
  }

  async function handleSignOut() {
    closeMenu();
    trigger.current?.focus();
    if (onSignOut) {
      await onSignOut();
    } else {
      await signOut().catch(() => undefined);
      navigate('/#account');
    }
  }

  return (
    <header className="topbar">
      <Link className="brand" to="/" aria-label="ПрофКурс — на главную">
        <span className="brand-mark" aria-hidden="true">П</span>
        <span>ПрофКурс</span>
      </Link>
      <nav className="topbar-nav" aria-label="Основная навигация" onClick={closeMenu}>
        <SectionLinks signedIn={Boolean(user)} />
      </nav>
      <div className="topbar-actions">
        {!checking && !user && <Link className="topbar-trigger topbar-sign-in" to="/#account">Войти</Link>}
        <details ref={menu} className={user ? 'header-menu' : 'header-menu header-menu--guest'} onKeyDown={(event) => {
          if (event.key !== 'Escape' || !event.currentTarget.open) return;
          event.preventDefault();
          closeMenu();
          trigger.current?.focus();
        }}>
          <summary ref={trigger} className="topbar-trigger">
            {user && <span className="header-avatar" aria-hidden="true">
              {(user.fullName?.trim() || user.email).slice(0, 1).toUpperCase()}
            </span>}
            <span className="header-menu-desktop">Аккаунт</span>
            <span className="header-menu-mobile">Меню</span>
            <span className="header-chevron" aria-hidden="true" />
          </summary>
          <div className="header-popover">
            {user && <div className="header-identity">
              <strong>{user.fullName || user.email}</strong>
              {user.fullName && <span>{user.email}</span>}
              <span>{roleLabels[user.role]}</span>
            </div>}
            <nav className="header-mobile-links" aria-label="Основная навигация" onClick={closeMenu}>
              <SectionLinks signedIn={Boolean(user)} />
            </nav>
            {user ? <div className="header-account-links">
              <Link to="/profile" onClick={closeMenu}>Профиль</Link>
              {user.role !== 'user' && <Link to="/courses/mine" onClick={closeMenu}>Кабинет преподавателя</Link>}
              {user.role === 'admin' && <Link to="/admin/users" onClick={closeMenu}>Админ-панель</Link>}
              <button type="button" className="header-logout" onClick={handleSignOut}>Выйти</button>
            </div> : !checking && <Link className="header-guest-link" to="/#account" onClick={closeMenu}>Вход и регистрация</Link>}
          </div>
        </details>
      </div>
    </header>
  );
}
