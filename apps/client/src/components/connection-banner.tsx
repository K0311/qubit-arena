import { useGame } from '../state/store';
import { en } from '../i18n/en';

/** "Waiting for server" is a banner, not a route (ui-spec §3). */
export function ConnectionBanner() {
  const status = useGame((s) => s.status);
  if (status === 'open' || status === 'idle') return null;
  const lost = status === 'reconnecting';
  return (
    <div
      className={`net-banner${lost ? ' net-banner--lost' : ''}`}
      role="status"
      data-testid="net-status"
    >
      <span className="spinner" aria-hidden="true" />
      {lost && <b>{en.net.lost}</b>}
      <span>{lost ? en.net.reconnecting : en.net.connecting}</span>
      <small>{en.net.retryNote}</small>
    </div>
  );
}
