import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { deleteAssessment, deleteLesson, getCurriculum, saveAssessment, saveLesson } from '../api';
import type { AssessmentInput, AssessmentQuestion, Curriculum, Lesson, LessonInput } from '../api';
import RequestError from '../RequestError';
import { useResource } from '../useResource';
import { newId } from '../shared/idGenerator';

function LessonEditor({ courseId, initial, position, onSaved }: {
  courseId: string; initial?: Lesson; position: number; onSaved: () => void;
}) {
  const [draft, setDraft] = useState<LessonInput>(initial ?? {
    title: '', position, durationMinutes: 45, content: '', resourceUrl: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await saveLesson(courseId, {
        title: draft.title, position: draft.position, durationMinutes: draft.durationMinutes,
        content: draft.content, resourceUrl: draft.resourceUrl?.trim() || null,
      }, initial?.id);
      onSaved();
    } catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  return (
    <form className="editor" onSubmit={submit}>
      <h2>{initial ? 'Редактировать занятие' : 'Добавить занятие'}</h2>
      <fieldset className="editor-fields" disabled={busy}>
        <label className="full-field">Название занятия
          <input required minLength={3} maxLength={180} value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        </label>
        <label>Порядковый номер
          <input type="number" required min={1} max={1000} value={draft.position || ''}
            onChange={(event) => setDraft({ ...draft, position: event.target.valueAsNumber })} />
        </label>
        <label>Длительность, мин.
          <input type="number" required min={1} max={1440} value={draft.durationMinutes || ''}
            onChange={(event) => setDraft({ ...draft, durationMinutes: event.target.valueAsNumber })} />
        </label>
        <label className="full-field">Учебный материал (обычный текст, без HTML)
          <textarea required minLength={20} maxLength={20000} rows={12} value={draft.content}
            onChange={(event) => setDraft({ ...draft, content: event.target.value })} />
        </label>
        <label className="full-field">Дополнительный материал (HTTPS, необязательно)
          <input type="url" pattern="https://.+" maxLength={2048} value={draft.resourceUrl ?? ''}
            onChange={(event) => setDraft({ ...draft, resourceUrl: event.target.value || null })} />
        </label>
      </fieldset>
      {error !== undefined && <RequestError error={error} message="Не удалось сохранить занятие." />}
      <button className="primary-button" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить занятие'}</button>
    </form>
  );
}

function blankQuestion(): AssessmentQuestion {
  const options = [{ id: newId(), text: '' }, { id: newId(), text: '' }];
  return { id: newId(), prompt: '', options, correctOptionId: options[0].id };
}

function AssessmentEditor({ courseId, initial, onSaved }: {
  courseId: string; initial: Curriculum['assessment']; onSaved: () => void;
}) {
  const [draft, setDraft] = useState<AssessmentInput>(() => initial ?? {
    title: 'Итоговый тест', passingScore: 70, maxAttempts: 3, published: false, questions: [blankQuestion()],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [confirming, setConfirming] = useState(false);
  function updateQuestion(index: number, patch: Partial<AssessmentQuestion>) {
    setDraft({ ...draft, questions: draft.questions.map((question, i) => i === index ? { ...question, ...patch } : question) });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await saveAssessment(courseId, {
        title: draft.title, passingScore: draft.passingScore, maxAttempts: draft.maxAttempts,
        published: draft.published, questions: draft.questions,
      });
      onSaved();
    } catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    setError(undefined);
    try { await deleteAssessment(courseId); onSaved(); }
    catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  return (
    <form className="editor" onSubmit={submit}>
      <h2>Итоговая проверка знаний</h2>
      <p>Один правильный ответ на вопрос. Ключ ответов доступен только автору и администратору.</p>
      <fieldset className="editor-fields" disabled={busy}>
        <label className="full-field">Название теста
          <input required minLength={3} maxLength={180} value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        </label>
        <label>Проходной балл, %
          <input required type="number" min={50} max={100} value={draft.passingScore || ''}
            onChange={(event) => setDraft({ ...draft, passingScore: event.target.valueAsNumber })} />
        </label>
        <label>Число попыток
          <input required type="number" min={1} max={10} value={draft.maxAttempts || ''}
            onChange={(event) => setDraft({ ...draft, maxAttempts: event.target.valueAsNumber })} />
        </label>
        {draft.questions.map((question, index) => (
          <fieldset className="question-editor full-field" key={question.id}>
            <legend>Вопрос {index + 1}</legend>
            <label>Формулировка
              <textarea required minLength={5} maxLength={2000} rows={2} value={question.prompt}
                onChange={(event) => updateQuestion(index, { prompt: event.target.value })} />
            </label>
            {question.options.map((option, optionIndex) => (
              <label key={option.id}>Вариант {optionIndex + 1}
                <input required maxLength={500} value={option.text} onChange={(event) => updateQuestion(index, {
                  options: question.options.map((item) => item.id === option.id ? { ...item, text: event.target.value } : item),
                })} />
              </label>
            ))}
            <label>Правильный вариант
              <select required value={question.correctOptionId ?? ''}
                onChange={(event) => updateQuestion(index, { correctOptionId: event.target.value })}>
                {question.options.map((option, i) => <option value={option.id} key={option.id}>Вариант {i + 1}</option>)}
              </select>
            </label>
            <div className="editor-actions">
              <button type="button" className="secondary-button" disabled={question.options.length >= 6}
                onClick={() => updateQuestion(index, { options: [...question.options, { id: newId(), text: '' }] })}>Добавить вариант</button>
              <button type="button" className="secondary-button" disabled={question.options.length <= 2}
                onClick={() => {
                  const options = question.options.slice(0, -1);
                  updateQuestion(index, { options, correctOptionId: options.some((item) => item.id === question.correctOptionId)
                    ? question.correctOptionId : options[0].id });
                }}>Убрать последний вариант</button>
              <button type="button" className="danger-button" disabled={draft.questions.length <= 1}
                onClick={() => setDraft({ ...draft, questions: draft.questions.filter((item) => item.id !== question.id) })}>Удалить вопрос</button>
            </div>
          </fieldset>
        ))}
        <button type="button" className="secondary-button" disabled={draft.questions.length >= 30}
          onClick={() => setDraft({ ...draft, questions: [...draft.questions, blankQuestion()] })}>Добавить вопрос</button>
        <label className="editor-check"><input type="checkbox" checked={draft.published}
          onChange={(event) => setDraft({ ...draft, published: event.target.checked })} /> Опубликовать тест</label>
      </fieldset>
      {error !== undefined && <RequestError error={error} message="Не удалось сохранить тест." />}
      <div className="editor-actions">
        <button className="primary-button" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить тест'}</button>
        {initial && <button type="button" className="danger-button" disabled={busy}
          onClick={() => setConfirming(true)}>Удалить тест</button>}
      </div>
      {confirming && <div className="delete-confirmation"><p>Удалить итоговый тест?</p>
        <button type="button" className="danger-button" disabled={busy} onClick={remove}>Да, удалить тест</button>{' '}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirming(false)}>Отмена</button>
      </div>}
    </form>
  );
}

function CurriculumEditor({ courseId, curriculum, reload }: { courseId: string; curriculum: Curriculum; reload: () => void }) {
  const [selected, setSelected] = useState<string>();
  const [confirming, setConfirming] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const selectedLesson = curriculum.lessons.find((item) => item.id === selected);
  async function remove(id: string) {
    setBusy(true);
    setError(undefined);
    try { await deleteLesson(courseId, id); reload(); }
    catch (failure) { setError(failure); } finally { setBusy(false); }
  }
  return (
    <>
      <h1 className="route-title">Учебная программа</h1><p>{curriculum.course.title}</p>
      {!curriculum.editable && <p className="empty-state" role="status">Программа зафиксирована: есть записи слушателей или история обучения. Изменения вносите в новый курс.</p>}
      <ol className="schedule-list">
        {curriculum.lessons.map((lesson) => <li key={lesson.id}>
          <div><strong>{lesson.position}. {lesson.title}</strong><span>{lesson.durationMinutes} мин. · {lesson.content ? 'Материал добавлен' : 'Материал не заполнен'}</span></div>
          {curriculum.editable && <div className="editor-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => setSelected(lesson.id)}>Изменить занятие</button>
            <button type="button" className="danger-button" disabled={busy} onClick={() => setConfirming(lesson.id)}>Удалить занятие</button>
          </div>}
        </li>)}
      </ol>
      {curriculum.lessons.length === 0 && <p className="empty-state">Занятий пока нет. Добавьте материал и итоговый тест до публикации курса.</p>}
      {confirming && <section className="delete-confirmation"><p>Удалить занятие «{curriculum.lessons.find((item) => item.id === confirming)?.title}»?</p>
        <button type="button" className="danger-button" disabled={busy} onClick={() => remove(confirming)}>Да, удалить занятие</button>{' '}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirming(undefined)}>Отмена</button>
      </section>}
      {error !== undefined && <RequestError error={error} message="Не удалось удалить занятие." />}
      {curriculum.editable && <>
        {selected && <button className="secondary-button" type="button" onClick={() => setSelected(undefined)}>Добавить новое занятие</button>}
        <LessonEditor key={selected ?? 'new'} courseId={courseId} initial={selectedLesson}
          position={Math.max(0, ...curriculum.lessons.map((item) => item.position)) + 1} onSaved={reload} />
        <AssessmentEditor courseId={courseId} initial={curriculum.assessment} onSaved={reload} />
      </>}
      {!curriculum.editable && <section className="editor"><h2>{curriculum.assessment?.title ?? 'Тест не добавлен'}</h2>
        {curriculum.assessment && <p>{curriculum.assessment.questions.length} вопросов · Проходной балл {curriculum.assessment.passingScore}% · {curriculum.assessment.published ? 'Опубликован' : 'Черновик'}</p>}
      </section>}
    </>
  );
}

export default function CurriculumPage() {
  const { id = '' } = useParams();
  const load = useCallback((signal: AbortSignal) => getCurriculum(id, signal), [id]);
  const { state, reload } = useResource(load);
  return <>
    <Link className="back-link" to={`/courses/${id}`}>← К курсу</Link>
    {state.status === 'loading' && <p className="empty-state" role="status">Загружаем программу…</p>}
    {state.status === 'error' && <RequestError error={state.error} message="Не удалось открыть программу." retry={reload} />}
    {state.status === 'ready' && <CurriculumEditor courseId={id} curriculum={state.data.data} reload={reload} />}
  </>;
}
