import type { PlatformStats } from '../api';
import { formatCount, formatShare } from './formatStats';

export function PassMetrics({ stats, compact = false }: { stats: PlatformStats; compact?: boolean }) {
  const metrics = [
    { label: 'Программы в каталоге', value: formatCount(stats.publishedCourses), description: 'Опубликованные программы' },
    { label: 'Завершения курсов', value: formatCount(stats.completedEnrollments), description: 'Один слушатель может пройти несколько курсов' },
    { label: 'Сертификаты выданы', value: formatCount(stats.issuedCertificates), description: 'После выполнения условий программы' },
    {
      label: 'Успешные попытки теста',
      value: formatShare(stats.passedAttempts, stats.testAttempts),
      description: stats.testAttempts
        ? `${formatCount(stats.passedAttempts)} из ${formatCount(stats.testAttempts)} попыток`
        : 'Попыток пока не было',
    },
  ];

  return <dl className={`platform-metrics${compact ? ' platform-metrics--compact' : ''}`}>
    {metrics.map(({ label, value, description }) => (
      <div className="platform-metric" key={label}>
        <dt>{label}</dt>
        <dd className="platform-metric-value">{value}</dd>
        {(!compact || label === 'Успешные попытки теста') && <dd className="platform-metric-note">{description}</dd>}
      </div>
    ))}
  </dl>;
}

export function DemoDataNote() {
  return <p className="analytics-demo-note"><strong>Учебный стенд.</strong> Показатели включают демонстрационные записи.</p>;
}
