import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { sideOf, type PlayerId } from '@qa/engine';
import type { Room } from '@qa/protocol';
import { Button } from '../../components/ui/button';
import { PanelHead } from '../../components/ui/panel';
import { en } from '../../i18n/en';
import { minutesSeconds, seatAndName } from '../../lib/format';
import { sideName } from '../../lib/game-log';
import { gameInsights } from '../../lib/insights';
import { matchStats } from '../../lib/match-stats';
import { send } from '../../net/connection';
import { useGame, type GameViewData } from '../../state/store';

/** ui-spec §10 Result overlay: winner, score, end reason, stats and the next step. */
export function ResultOverlay({ view, room }: { view: GameViewData; room: Room }) {
  const navigate = useNavigate();
  const leftRoom = useGame((s) => s.leftRoom);
  const logGameMs = useGame((s) => s.clocks?.logGameMs);
  // Arrives a moment after the game ends, once the server has saved it (P-6.1).
  const rating = useGame((s) => s.ratingChange);
  // The study game just ended (ui-spec §18): the server already moved the study to the post-test.
  const studyNext = useGame((s) => s.study?.stage === 'POST' && s.study.gameMode !== null);
  const stats = useMemo(() => matchStats(view.log, logGameMs ?? []), [view.log, logGameMs]);
  const insights = useMemo(
    () => gameInsights(view.log, view.config.mode, view.viewer),
    [view.log, view.config.mode, view.viewer],
  );
  const t = en.result;
  const winner = view.winner ?? 'DRAW';
  const you = view.viewer === 'SPECTATOR' ? null : view.viewer;
  const mySide = you ? sideOf(view.config.mode, you) : null;
  const verdict =
    winner === 'DRAW' ? t.draw : !mySide ? null : winner === mySide ? t.victory : t.defeat;
  // The log keeps the match clock, which counts down.
  const left = logGameMs?.at(-1);
  const played =
    left === undefined ? '' : ` · ${minutesSeconds(Math.max(0, view.config.timeLimitMs - left))}`;

  // The pill says how the game ended; the line under it says why that decides the winner, so a
  // 0 : 0 win after a Quantum Challenge does not read as a mistake.
  const [reason, why] = ((): [string, string] => {
    switch (view.endReason) {
      case 'TARGET':
        return [t.reasonTarget(view.config.targetScore), t.whyTarget];
      case 'TIME':
        return [t.reasonTime, t.whyMore];
      case 'NO_CARDS':
        return [t.reasonCards, t.whyMore];
      case 'CHALLENGE':
      case 'DRAW':
        return stats.challenge
          ? [
              t.reasonChallenge(stats.challenge.BLUE, stats.challenge.RED),
              winner === 'DRAW' ? t.whyDraw : t.whyChallenge,
            ]
          : [t.reasonDraw, t.whyDraw];
      default:
        return ['', ''];
    }
  })();

  const mainMenu = () => {
    send({ type: 'LEAVE' });
    leftRoom();
    navigate('/');
  };
  const seats = (Object.keys(view.handCounts) as PlayerId[]).sort();

  return (
    <div className="overlay overlay--result" role="dialog" aria-modal="true" aria-label={t.title}>
      <div className="result panel">
        <PanelHead title={t.title} aside={en.modes[view.config.mode] + played} />
        <div className="result__top">
          <div>
            {verdict && <span className="result__verdict">{verdict}</span>}
            <h2 className="result__winner" data-testid="result-winner">
              {winner === 'DRAW' ? t.drawTitle : t.wins(sideName(winner))}
            </h2>
          </div>
          <p className="result__score" aria-label={`${view.score.BLUE} : ${view.score.RED}`}>
            <span className="result__blue">{view.score.BLUE}</span>
            <span>:</span>
            <span className="result__red">{view.score.RED}</span>
          </p>
        </div>
        <div className="result__reasons">
          <span className="pill" data-testid="result-reason">
            {reason}
          </span>
          {rating && (
            <span className="pill result__rating" data-testid="result-rating">
              {t.rating(rating.before, rating.after)}
            </span>
          )}
          {why && <p className="result__why">{why}</p>}
        </div>

        <div className="result__grid">
          <table className="result__table">
            <thead>
              <tr>
                <th>{t.player}</th>
                <th>{t.touchdowns}</th>
                <th>{t.cards}</th>
                <th>{t.measure}</th>
                <th>CNOT</th>
              </tr>
            </thead>
            <tbody>
              {seats.map((p) => {
                const s = stats.players[p] ?? { touchdowns: 0, cards: 0, measures: 0, cnots: 0 };
                return (
                  <tr
                    key={p}
                    className={`result__row--${sideOf(view.config.mode, p).toLowerCase()}`}
                  >
                    <td>
                      <b>{seatAndName(p, room.seats[p]?.name)}</b>
                      {p === you && ` · ${en.room.you}`}
                    </td>
                    <td>{s.touchdowns}</td>
                    <td>{s.cards}</td>
                    <td>{s.measures}</td>
                    <td>{s.cnots}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <dl className="result__summary">
            <div>
              <dt>{t.turns}</dt>
              <dd>{stats.turns}</dd>
            </div>
            <div>
              <dt>{t.entanglements}</dt>
              <dd>{stats.entanglements}</dd>
            </div>
            <div>
              <dt>{t.failedPunts}</dt>
              <dd>{stats.failedPunts}</dd>
            </div>
            <div>
              <dt>{t.longestFog}</dt>
              <dd>{stats.longestFogMs === null ? '—' : minutesSeconds(stats.longestFogMs)}</dd>
            </div>
          </dl>
        </div>

        <section className="result__insights" aria-label={t.insights} data-testid="result-insights">
          <h3>{t.insights}</h3>
          <ul>
            {insights.map((i) => (
              <li key={i.id} data-insight={i.id}>
                <b>{i.title}</b>
                <p>{i.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="result__actions">
          {you && (
            <Button
              // During the study the next step is the quiz, not another game.
              variant={studyNext ? 'secondary' : 'primary'}
              data-testid="result-play-again"
              onClick={() => send({ type: 'REMATCH' })}
            >
              {t.playAgain}
            </Button>
          )}
          <Button variant="secondary" onClick={mainMenu}>
            {t.mainMenu}
          </Button>
          {studyNext && (
            <Button data-testid="study-continue" onClick={() => navigate('/study')}>
              {en.study.continue}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
