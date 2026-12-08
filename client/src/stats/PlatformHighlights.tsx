import { Link } from 'react-router';
import { getPlatformStats } from '../api';
import { useResource } from '../useResource';
import { PassMetrics } from './PlatformMetrics';

export default function PlatformHighlights() {
  const { state } = useResource(getPlatformStats);
  if (state.status !== 'ready') return null;

  return (
    <section className="platform-highlights" aria-labelledby="platform-highlights-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">ПрофКурс в цифрах</p>
          <h2 id="platform-highlights-title">Результаты обучения</h2>
        </div>
        <Link className="secondary-button" to="/stats">Смотреть статистику →</Link>
      </div>
      <PassMetrics stats={state.data} compact />
    </section>
  );
}
