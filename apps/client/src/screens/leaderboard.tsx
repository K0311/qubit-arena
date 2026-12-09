import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Mode } from '@qa/engine';
import { Button } from '../components/ui/button';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import { send } from '../net/connection';
import { useGame } from '../state/store';
import './accounts.css';

const MODES: readonly Mode[] = ['SOLO', 'TEAM'];

/** ui-spec §17 Leaderboard: the top 50 by Elo rating, one table per mode. */
export function LeaderboardScreen() {
  const t = en.leaderboard;
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('SOLO');
  const rows = useGame((s) => s.leaderboard[mode]);
  const me = useGame((s) => s.account?.name.toLowerCase() ?? null);
  useEffect(() => send({ type: 'GET_LEADERBOARD', mode }), [mode]);

  return (
    <main className="screen leaderboard">
      <header className="screen__header">
        <h1>{t.title}</h1>
        <Button variant="secondary" size="small" onClick={() => navigate(-1)}>
          {en.common.back}
        </Button>
      </header>
      <div className="leaderboard__bar">
        <div className="segmented" role="tablist" aria-label={en.account.mode}>
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={mode === m ? 'is-on' : ''}
              data-testid={`leaderboard-mode-${m}`}
              onClick={() => setMode(m)}
            >
              {en.modes[m]}
            </button>
          ))}
        </div>
        {!me && (
          <Button variant="secondary" size="small" onClick={() => navigate('/account')}>
            {t.signIn}
          </Button>
        )}
      </div>
      <Panel>
        {rows === null ? (
          <p className="muted">{en.common.loading}</p>
        ) : rows.length === 0 ? (
          <p className="muted" data-testid="leaderboard-empty">
            {t.empty}
          </p>
        ) : (
          <table className="account__table leaderboard__table">
            <thead>
              <tr>
                <th>{t.rank}</th>
                <th>{t.player}</th>
                <th>{t.rating}</th>
                <th>{t.games}</th>
                <th>{t.wins}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const you = r.name.toLowerCase() === me;
                return (
                  <tr
                    key={r.name}
                    data-testid={`leaderboard-row-${r.rank}`}
                    className={you ? 'is-you' : undefined}
                  >
                    <td
                      className={
                        r.rank <= 3 ? `leaderboard__medal leaderboard__medal--${r.rank}` : ''
                      }
                    >
                      {r.rank}
                    </td>
                    <td>
                      {r.name}
                      {you && <span className="caption"> · {t.you}</span>}
                    </td>
                    <td className="leaderboard__rating">{r.rating}</td>
                    <td>{r.games}</td>
                    <td>{r.wins}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
      <p className="caption">{t.note}</p>
    </main>
  );
}
