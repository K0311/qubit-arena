import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Mode } from '@qa/engine';
import { Podium } from '../components/figures';
import { Button } from '../components/ui/button';
import { PageHead } from '../components/ui/page-head';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import { send } from '../net/connection';
import { useGame } from '../state/store';
import './accounts.css';

const MODES: readonly Mode[] = ['SOLO', 'TEAM'];
/** Rows the server sends at most. */
const TABLE_SIZE = 50;

/** ui-spec §17 Leaderboard: the top 50 by Elo rating, one table per mode. */
export function LeaderboardScreen() {
  const t = en.leaderboard;
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('SOLO');
  const rows = useGame((s) => s.leaderboard[mode]);
  const me = useGame((s) => s.account?.name.toLowerCase() ?? null);
  useEffect(() => send({ type: 'GET_LEADERBOARD', mode }), [mode]);

  const mine = rows?.find((r) => r.name.toLowerCase() === me);

  return (
    <main className="page leaderboard">
      <PageHead eyebrow={t.eyebrow} title={t.title} onBack={() => navigate(-1)} />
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
          <Button size="small" onClick={() => navigate('/account')}>
            {t.signIn} →
          </Button>
        )}
      </div>
      <div className="leaderboard__grid">
        <Panel title={t.top} aside={en.modes[mode]} className="podium">
          {rows && rows.length > 0 && (
            <>
              <p className="figure-caption">
                {t.figure} {t.figureText}
              </p>
              <div className="podium__figure">
                <Podium players={rows.length} />
              </div>
              <ol className="podium__places">
                {rows.slice(0, 3).map((r) => (
                  <li key={r.name} className={`podium__place podium__place--${r.rank}`}>
                    <span>{t.place(r.rank)}</span>
                    <b title={r.name}>{r.name}</b>
                    <strong>{r.rating}</strong>
                  </li>
                ))}
              </ol>
            </>
          )}
          {rows?.length === 0 && (
            <div className="page-empty">
              <h3>{t.nobody}</h3>
              <p>{t.nobodyText}</p>
            </div>
          )}
          {rows && (
            <div className="podium__mine">
              <span>{t.yourRank}</span>
              {mine ? (
                <p>
                  <b>{t.place(mine.rank)}</b> {t.yourGames(mine.rating, mine.games)}
                </p>
              ) : (
                <p>{!me ? t.guest : rows.length < TABLE_SIZE ? t.unranked : t.belowTable}</p>
              )}
            </div>
          )}
        </Panel>
        <Panel title={t.rankings} aside={t.rankingsAside} className="rankings">
          {rows === null ? (
            <div className="page-empty">
              <p>{en.common.loading}</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="page-empty" data-testid="leaderboard-empty">
              <h3>{t.empty}</h3>
              <p>{t.emptyText}</p>
            </div>
          ) : (
            // Focusable, so the keyboard can scroll it.
            <div className="table-scroll" tabIndex={0} role="region" aria-label={t.rankings}>
              <table className="table leaderboard__table">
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
                  {rows.map((r) => (
                    <tr
                      key={r.name}
                      data-testid={`leaderboard-row-${r.rank}`}
                      className={r === mine ? 'is-you' : undefined}
                    >
                      <td className={r.rank <= 3 ? `medal--${r.rank}` : undefined}>{r.rank}</td>
                      <td title={r.name}>
                        {r.name}
                        {r === mine && <span className="you-tag">{t.you}</span>}
                      </td>
                      <td>{r.rating}</td>
                      <td>{r.games}</td>
                      <td>{r.wins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
      <p className="page-note">{t.note}</p>
    </main>
  );
}
