import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { getStudents } from '../api';
import RequestError from '../RequestError';
import { useResource } from '../useResource';
import { formatDate } from '../shared/dateTime';

const statusLabels = { active: 'Обучается', completed: 'Завершён', cancelled: 'Запись отменена' };

export default function StudentsPage() {
  const { id = '' } = useParams();
  const load = useCallback((signal: AbortSignal) => getStudents(id, signal), [id]);
  const { state, reload } = useResource(load);
  return <>
    <Link className="back-link" to={`/courses/${id}`}>← К курсу</Link>
    <div className="section-heading"><h1 className="route-title">Слушатели и успеваемость</h1>
      <button className="secondary-button" type="button" onClick={reload}>Обновить</button>
    </div>
    {state.status === 'loading' && <p className="empty-state" role="status">Загружаем список слушателей…</p>}
    {state.status === 'error' && <RequestError error={state.error} message="Не удалось загрузить слушателей." retry={reload} />}
    {state.status === 'ready' && (state.data.data.length ? <div className="table-scroll"><table className="students-table">
      <caption>Прогресс занятий и итоговых тестов</caption>
      <thead><tr><th>Слушатель</th><th>Статус</th><th>Занятия</th><th>Попытки</th><th>Лучший результат</th></tr></thead>
      <tbody>{state.data.data.map((student) => <tr key={student.id}>
        <td>{student.fullName || student.email}<small>{student.fullName && student.email}</small><small>Запись {formatDate(student.enrolledAt)}</small></td>
        <td>{statusLabels[student.status]}</td><td>{student.completedLessons} / {student.totalLessons}</td>
        <td>{student.attempts}</td><td>{student.bestScore === null ? 'Тест не начат' : `${student.bestScore}% · ${student.passed ? 'Сдано' : 'Не сдано'}`}</td>
      </tr>)}</tbody>
    </table></div> : <p className="empty-state">На этот курс пока никто не записался.</p>)}
  </>;
}
