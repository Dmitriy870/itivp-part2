import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { certificateDownloadUrl, completeLesson, getLearningPlan, submitAssessment } from '../api';
import type { AssessmentAttempt, LearningPlan } from '../api';
import RequestError from '../RequestError';
import { useResource } from '../useResource';
import { formatDateTime } from '../shared/dateTime';

function FinalAssessment({ courseId, assessment, reload }: {
  courseId: string; assessment: NonNullable<LearningPlan['assessment']>; reload: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [result, setResult] = useState<AssessmentAttempt>();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const response = await submitAssessment(courseId, Object.entries(answers).map(([questionId, optionId]) => ({ questionId, optionId })));
      setResult(response.data.attempt);
    } catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  return <section className="editor">
    <h2>{assessment.title}</h2>
    <p>Проходной балл: {assessment.passingScore}%. Осталось попыток: {assessment.attemptsRemaining}.</p>
    {!assessment.unlocked && <p role="status">Тест откроется после завершения всех занятий.</p>}
    {assessment.passed && <p className="operation-status" role="status">Итоговый тест успешно сдан. Курс завершён.</p>}
    {result ? <div role="status"><h3>{result.passed ? 'Тест сдан' : 'Пока не удалось пройти тест'}</h3>
      <p>Ваш результат: {result.score}%.</p>
      <button className="primary-button" type="button" onClick={reload}>Обновить результаты обучения</button>
    </div> : assessment.unlocked && !assessment.passed && assessment.attemptsRemaining > 0 && (
      <form onSubmit={submit}>
        <fieldset className="quiz-questions" disabled={busy}>
          {assessment.questions.map((question, index) => <fieldset className="quiz-question" key={question.id}>
            <legend>{index + 1}. {question.prompt}</legend>
            {question.options.map((option) => <label className="quiz-option" key={option.id}>
              <input type="radio" required name={question.id} value={option.id} checked={answers[question.id] === option.id}
                onChange={() => setAnswers({ ...answers, [question.id]: option.id })} />{option.text}
            </label>)}
          </fieldset>)}
        </fieldset>
        {error !== undefined && <RequestError error={error} message="Не удалось отправить ответы." />}
        <button className="primary-button" disabled={busy}>{busy ? 'Проверяем ответы…' : 'Завершить тест и проверить ответы'}</button>
      </form>
    )}
    {!assessment.passed && assessment.attemptsRemaining === 0 && <p role="alert">Попытки закончились. Обратитесь к преподавателю для обсуждения результата.</p>}
    {assessment.attempts.length > 0 && <details><summary>История попыток</summary><ul>
      {assessment.attempts.map((attempt) => <li key={attempt.id}>
        {formatDateTime(attempt.submittedAt)} — {attempt.score}% · {attempt.passed ? 'Сдано' : 'Не сдано'}
      </li>)}
    </ul></details>}
  </section>;
}

function LearningWorkspace({ courseId, plan, reload }: { courseId: string; plan: LearningPlan; reload: () => void }) {
  const [selected, setSelected] = useState(plan.lessons.find((lesson) => !lesson.completed)?.id ?? plan.lessons[0]?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const lesson = plan.lessons.find((item) => item.id === selected);
  async function complete() {
    if (!lesson) return;
    setBusy(true);
    setError(undefined);
    try { await completeLesson(courseId, lesson.id); reload(); }
    catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  return <>
    <p className="eyebrow">Личный кабинет · Учебные материалы</p>
    <h1 className="route-title">{plan.course.title}</h1>
    <p className="user-pill">{plan.status === 'completed' ? 'Программа завершена' : 'Обучение идёт'}</p>
    {!plan.studentName && plan.course.certificateIssued && <p className="empty-state">Для именного сертификата <Link to="/profile">укажите ФИО в профиле</Link> до сдачи итогового теста.</p>}
    <div className="learning-progress"><label htmlFor="course-progress">Изучено {plan.progress.completed} из {plan.progress.total} занятий · {plan.progress.percent}%</label>
      <progress id="course-progress" max={100} value={plan.progress.percent} />
    </div>
    <div className="learning-workspace">
      <nav className="lesson-navigation" aria-label="Занятия курса">
        {plan.lessons.map((item) => <button key={item.id} type="button" disabled={busy}
          className={selected === item.id ? 'lesson-nav-button selected' : 'lesson-nav-button'}
          aria-current={selected === item.id ? 'step' : undefined} onClick={() => { setSelected(item.id); setError(undefined); }}>
          <span>{item.completed ? '✓ ' : ''}{item.position}. {item.title}</span><small>{item.durationMinutes} мин.</small>
        </button>)}
      </nav>
      {lesson && <article className="lesson-material">
        <h2>{lesson.title}</h2>
        {lesson.content ? <div className="lesson-text">{lesson.content}</div>
          : <p className="empty-state">Преподаватель ещё не добавил учебный материал.</p>}
        {lesson.resourceUrl && <a className="secondary-button" href={lesson.resourceUrl} target="_blank" rel="noreferrer">Дополнительный материал ↗</a>}
        {error !== undefined && <RequestError error={error} message="Не удалось сохранить прогресс." />}
        <p><button className="primary-button" type="button" disabled={busy || lesson.completed || !lesson.content}
          onClick={complete}>{busy ? 'Сохраняем…' : lesson.completed ? '✓ Занятие пройдено' : 'Материал изучен · Завершить занятие'}</button></p>
      </article>}
    </div>
    {plan.lessons.length === 0 && <p className="empty-state">Программа курса ещё не заполнена. Обратитесь к преподавателю.</p>}
    {plan.assessment ? <FinalAssessment courseId={courseId} assessment={plan.assessment} reload={reload} />
      : <p className="empty-state">{plan.course.certificateIssued
        ? 'Итоговый тест пока не опубликован. Сертификат выдаётся только после итоговой проверки знаний.'
        : 'Для этой программы итоговый тест и сертификат не предусмотрены. Обучение завершается после всех занятий.'}</p>}
    {plan.certificate && <section className="certificate-success"><h2>Сертификат выдан</h2>
      <p>{plan.certificate.number}</p><Link className="primary-button" to={`/certificates/verify/${plan.certificate.number}`}>Открыть сертификат</Link>
      {' '}<a className="secondary-button" href={certificateDownloadUrl(plan.certificate.number)}>Скачать PDF</a>
    </section>}
  </>;
}

export default function LearningPage() {
  const { id = '' } = useParams();
  const load = useCallback((signal: AbortSignal) => getLearningPlan(id, signal), [id]);
  const { state, reload } = useResource(load);
  return <>
    <Link className="back-link" to="/#my-courses">← Моё обучение</Link>
    {state.status === 'loading' && <p className="empty-state" role="status">Загружаем материалы…</p>}
    {state.status === 'error' && <RequestError error={state.error} message="Не удалось открыть обучение." retry={reload} />}
    {state.status === 'ready' && <LearningWorkspace key={id} courseId={id} plan={state.data.data} reload={reload} />}
  </>;
}
