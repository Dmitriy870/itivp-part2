import { Link } from 'react-router';
import { useSession } from './sessionContext';

export default function MobileNavigation() {
  const { user } = useSession();
  return <details className="mobile-navigation">
    <summary>Меню</summary>
    <nav aria-label="Мобильная навигация" onClick={(event) => {
      if ((event.target as HTMLElement).closest('a')) event.currentTarget.closest('details')?.removeAttribute('open');
    }}>
      <Link to="/courses">Каталог</Link>
      {user && user.role !== 'user' && <Link to="/courses/mine">Кабинет преподавателя</Link>}
      {user && <Link to="/#my-courses">Моё обучение</Link>}
      {user && <Link to="/profile">Профиль</Link>}
      <Link to="/#webinars">Вебинары</Link>
      <Link to="/#account">{user ? 'Личный кабинет' : 'Вход и регистрация'}</Link>
    </nav>
  </details>;
}
