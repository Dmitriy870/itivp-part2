import { Link } from 'react-router';
import type { CSSProperties } from 'react';
import { getPlatformStats } from '../api';
import type { PlatformStats } from '../api';
import RequestError from '../RequestError';
import { useResource } from '../useResource';
import { DemoDataNote, PassMetrics } from './PlatformMetrics';
import { formatCount, formatShare } from './formatStats';

const shortMonth = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' });
const monthAndYear = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const snapshotDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' });

function CompletionChart({ stats }: { stats: PlatformStats }) {
  const { activeEnrollments: active, completedEnrollments: completed, learners } = stats;
  const total = active + completed;
  const degrees = total ? completed / total * 360 : 0;
  return (
    <figure className="analytics-card" aria-labelledby="completion-chart-title">
      <figcaption>
        <h2 id="completion-chart-title">Как проходят обучение</h2>
        <p>Доля завершённых программ среди активных и завершённых записей.</p>
      </figcaption>
      <div className="completion-chart">
        <span className="sr-only">Доля завершённых программ: {total ? formatShare(completed, total) : 'нет данных'}.</span>
        <div className="completion-ring" aria-hidden="true"
          style={{ background: `conic-gradient(var(--forest) 0deg ${degrees}deg, #dce8ce ${degrees}deg 360deg)` }}>
          <div><strong>{formatShare(completed, total)}</strong><span>завершено</span></div>
        </div>
        <dl className="completion-legend">
          <div><dt><i className="completion-swatch" />Завершено</dt><dd>{formatCount(completed)}</dd></div>
          <div><dt><i className="completion-swatch completion-swatch--active" />В процессе</dt><dd>{formatCount(active)}</dd></div>
          <div><dt>Всего записей</dt><dd>{formatCount(total)}</dd></div>
          <div><dt>Уникальных слушателей</dt><dd>{formatCount(learners)}</dd></div>
        </dl>
      </div>
      {!total && <p className="chart-note">Пока нет записей на обучение.</p>}
    </figure>
  );
}

function CertificateChart({ stats }: { stats: PlatformStats }) {
  const values = stats.certificatesByMonth;
  const max = Math.max(1, ...values.map(({ count }) => count));
  return (
    <figure className="analytics-card" aria-labelledby="certificate-chart-title">
      <figcaption>
        <h2 id="certificate-chart-title">Динамика сертификатов</h2>
        <p>Выдача по месяцам · текущий и пять предыдущих месяцев (UTC).</p>
      </figcaption>
      <ol className="certificate-chart">
        {values.map(({ month, count }) => {
          const date = new Date(`${month}-01T00:00:00Z`);
          return (
            <li key={month}>
              <span className="sr-only">{monthAndYear.format(date)}: </span>
              <div className="certificate-bar-space" style={{ '--bar-share': `${count / max * 100}%` } as CSSProperties}>
                <span className="certificate-bar-value">{formatCount(count)}</span>
                <span className="certificate-bar" aria-hidden="true" />
              </div>
              <time aria-hidden="true" dateTime={month}>{shortMonth.format(date)}</time>
            </li>
          );
        })}
      </ol>
      {values.every(({ count }) => count === 0) && <p className="chart-note">За этот период сертификаты не выдавались.</p>}
    </figure>
  );
}

export default function PlatformStatsPage() {
  const { state, reload } = useResource(getPlatformStats);
  return <>
    <section className="analytics-intro">
      <div>
        <p className="eyebrow">ПрофКурс в цифрах</p>
        <h1 className="route-title">Результаты обучения</h1>
        <p>Сколько программ завершили слушатели, как они справляются с итоговыми тестами и сколько сертификатов получили.</p>
      </div>
      <Link className="primary-button" to="/courses">Выбрать программу →</Link>
    </section>
    {state.status === 'loading' && <p className="empty-state" role="status">Загружаем статистику…</p>}
    {state.status === 'error' && <RequestError error={state.error} message="Не удалось загрузить статистику." retry={reload} />}
    {state.status === 'ready' && <>
      {state.data.includesDemoData && <DemoDataNote />}
      <PassMetrics stats={state.data} />
      <div className="analytics-grid">
        <CompletionChart stats={state.data} />
        <CertificateChart stats={state.data} />
      </div>
      <p className="analytics-footnote">
        Данные на {snapshotDate.format(new Date(state.data.asOf))} · Учтены результаты по всем программам, включая снятые с публикации.
        Отменённые записи не включены. Процент успешных попыток относится к сдачам тестов, а не к числу слушателей.
      </p>
    </>}
  </>;
}
