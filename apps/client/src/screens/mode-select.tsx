import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { BotLevel } from '@qa/engine';
import { MatchFigure } from '../components/character';
import { Button } from '../components/ui/button';
import { PageHead } from '../components/ui/page-head';
import { en } from '../i18n/en';
import { send } from '../net/connection';
import { usePlayerName } from '../state/player-name';
import { BotLevelPicker } from './bot-level';
import './mode-select.css';

function ModeCard({
  tag,
  live = false,
  aside,
  figure,
  caption,
  who,
  title,
  text,
  facts,
  testId,
  children,
}: {
  tag: string;
  /** Green dot: played against people online. */
  live?: boolean;
  aside: string;
  figure: ReactNode;
  caption: string;
  who: string;
  title: string;
  text: string;
  facts: readonly (readonly [string, ReactNode])[];
  testId?: string;
  /** The buttons. */
  children: ReactNode;
}) {
  return (
    <article className="mode-card panel" data-testid={testId}>
      <div className="panel__head">
        <span className="panel__title mode-card__tag">
          {live && <i className="live-dot" aria-hidden="true" />}
          {tag}
        </span>
        <span className="panel__aside">{aside}</span>
      </div>
      <div className="mode-card__figure" aria-hidden="true">
        {figure}
        <div className="mode-card__caption">
          <span>{caption}</span>
          <span>{who}</span>
        </div>
      </div>
      <h2>{title}</h2>
      <p className="mode-card__text">{text}</p>
      <dl className="mode-card__facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mode-card__actions">{children}</div>
    </article>
  );
}

/**
 * ui-spec §4 Choose a mode: the two online modes, plus Bot Arena (play against server bots at
 * once, in a private room). There is still no local or hot-seat mode.
 */
export function ModeSelect() {
  const navigate = useNavigate();
  const [name] = usePlayerName();
  const [level, setLevel] = useState<BotLevel>('NORMAL');
  const t = en.mode;
  // The server answers with ROOM_STATE (PLAYING), and the app shell opens the game screen.
  const botGame = (mode: 'SOLO' | 'TEAM') =>
    send({ type: 'BOT_GAME', mode, playerName: name, level });
  return (
    <main className="page">
      <PageHead eyebrow={t.eyebrow} title={t.title} onBack={() => navigate('/')} />
      <div className="mode-grid">
        <ModeCard
          tag={t.online}
          live
          aside={t.playersTag(2)}
          figure={<MatchFigure blue={['blue']} red={['red']} />}
          caption={`${t.figure}a`}
          who={t.soloWho}
          title={t.soloTitle}
          text={t.soloText}
          facts={[
            [t.players, t.soloPlayers],
            [t.opponent, t.onlinePlayer],
          ]}
        >
          <Button data-testid="mode-solo" onClick={() => navigate('/lobby?mode=solo')}>
            {t.select}
          </Button>
        </ModeCard>
        <ModeCard
          tag={t.online}
          live
          aside={t.playersTag(4)}
          figure={<MatchFigure blue={['blue', 'blue']} red={['red', 'red']} />}
          caption={`${t.figure}b`}
          who={t.teamWho}
          title={t.teamTitle}
          text={t.teamText}
          facts={[
            [t.players, t.teamPlayers],
            [t.chat, t.teamChat],
          ]}
        >
          <Button data-testid="mode-team" onClick={() => navigate('/lobby?mode=team')}>
            {t.select}
          </Button>
        </ModeCard>
        <ModeCard
          tag={t.botBadge}
          aside={t.noWaiting}
          figure={<MatchFigure blue={['blue']} red={['bot']} />}
          caption={`${t.figure}c`}
          who={t.botWho}
          title={t.botTitle}
          text={t.botText}
          facts={[
            [t.opponent, t.bot],
            [
              t.difficulty,
              <BotLevelPicker
                key="level"
                value={level}
                onChange={setLevel}
                testId="mode-bot-level"
              />,
            ],
          ]}
          testId="mode-bot"
        >
          <Button data-testid="mode-bot-solo" onClick={() => botGame('SOLO')}>
            {t.botSolo}
          </Button>
          <Button data-testid="mode-bot-team" onClick={() => botGame('TEAM')}>
            {t.botTeam}
          </Button>
        </ModeCard>
      </div>
      <p className="mode-screen__note">
        <b>{t.figure}</b>
        {t.figureText}
      </p>
    </main>
  );
}
