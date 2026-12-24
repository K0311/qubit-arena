import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Mode } from '@qa/engine';
import { accountNameSchema, passwordSchema, type HistoryEntry } from '@qa/protocol';
import { PlayerIcon } from '../components/character';
import { OrbitFigure } from '../components/figures';
import { Button } from '../components/ui/button';
import { PageHead } from '../components/ui/page-head';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import { send } from '../net/connection';
import { useGame, type Profile } from '../state/store';
import './accounts.css';

type Tab = 'signIn' | 'register';
const MODES: readonly Mode[] = ['SOLO', 'TEAM'];

/** Sign in or create an account (ui-spec §16). The password never leaves this form but to the server. */
function AuthForm() {
  const t = en.account;
  const serverError = useGame((s) => s.authError);
  const [tab, setTab] = useState<Tab>('signIn');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError ?? serverError;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    useGame.setState({ authError: null });
    if (tab === 'register') {
      // The same schemas the server checks, so the message comes before the round trip.
      if (!accountNameSchema.safeParse(name).success) return setLocalError(t.badName);
      if (!passwordSchema.safeParse(password).success) return setLocalError(t.shortPassword);
    }
    setLocalError(null);
    send({ type: tab === 'register' ? 'REGISTER' : 'LOGIN', name: name.trim(), password });
  };

  const switchTo = (next: Tab) => {
    setTab(next);
    setLocalError(null);
    useGame.setState({ authError: null });
  };

  return (
    <Panel
      title={tab === 'register' ? t.registerTab : t.signInTab}
      aside={t.guestNow}
      className="account__form"
    >
      <div className="segmented" role="tablist">
        {(['signIn', 'register'] as const).map((x) => (
          <button
            key={x}
            type="button"
            role="tab"
            aria-selected={tab === x}
            className={tab === x ? 'is-on' : ''}
            data-testid={`account-tab-${x}`}
            onClick={() => switchTo(x)}
          >
            {x === 'signIn' ? t.signInTab : t.registerTab}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="account__fields">
        <label className="field">
          <span>{t.name}</span>
          <input
            data-testid="account-name"
            value={name}
            maxLength={24}
            autoComplete="username"
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>{t.password}</span>
          <input
            data-testid="account-password"
            type="password"
            value={password}
            maxLength={72}
            autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {tab === 'register' && (
          <p className="account__rules">
            {t.nameRule}
            <br />
            {t.passwordRule}
          </p>
        )}
        {error && (
          <p className="account__error" role="alert" data-testid="account-error">
            {error}
          </p>
        )}
        <Button type="submit" data-testid="account-submit">
          {tab === 'register' ? t.submitRegister : t.submitSignIn}
        </Button>
      </form>
      <p className="account__note">{t.guestNote}</p>
    </Panel>
  );
}

/** The page is in English, so its dates are too: a Thai browser would show the year 2569. */
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function resultOf(h: HistoryEntry): 'win' | 'loss' | 'draw' {
  if (h.winner === 'DRAW') return 'draw';
  return h.winner === h.side ? 'win' : 'loss';
}

function MatchRow({ h }: { h: HistoryEntry }) {
  const t = en.account;
  const result = resultOf(h);
  const others = h.players.filter((p) => p.seat !== h.seat).map((p) => p.name);
  const change =
    h.ratingBefore !== null && h.ratingAfter !== null ? h.ratingAfter - h.ratingBefore : null;
  return (
    <tr data-testid={`account-match-${h.matchId}`}>
      <td>{DATE.format(new Date(h.endedAt))}</td>
      <td>{en.modes[h.mode]}</td>
      <td className={`account__result account__result--${result}`}>{t[result]}</td>
      <td className="account__score">
        {h.blueScore} : {h.redScore}
      </td>
      <td className="account__players">{others.join(', ')}</td>
      <td className={change === null ? 'account__unrated' : change >= 0 ? 'is-up' : 'is-down'}>
        {change === null ? t.unrated : `${change >= 0 ? '+' : ''}${change}`}
      </td>
    </tr>
  );
}

function ProfileView({ name, profile }: { name: string; profile: Profile | null }) {
  const t = en.account;
  const navigate = useNavigate();
  return (
    <div className="account__profile">
      <Panel className="account__who">
        <div className="account__icon">
          <PlayerIcon />
        </div>
        <div className="account__name">
          <span>{t.signedInAs}</span>
          <h2>{name}</h2>
        </div>
        <Button size="small" onClick={() => navigate('/leaderboard')}>
          {t.leaderboard}
        </Button>
        <Button
          variant="secondary"
          size="small"
          data-testid="account-signout"
          onClick={() => send({ type: 'LOGOUT' })}
        >
          {t.signOut}
        </Button>
      </Panel>
      <div className="account__stats">
        {MODES.map((m) => {
          const s = profile?.stats[m];
          return (
            <Panel key={m} title={en.modes[m]} aside={t.rating} data-testid={`account-rating-${m}`}>
              <div className="account__stat">
                <p>
                  <strong>{s ? s.rating : '…'}</strong>
                  {t.gamesPlayed(s ? s.games : 0)}
                </p>
                {s && (
                  <p>
                    {t.recordLabel}
                    <b>{t.record(s.wins, s.draws, s.games - s.wins - s.draws)}</b>
                  </p>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
      <Panel title={t.recent} aside={t.recentAside}>
        {!profile ? (
          <p className="account__none">{en.common.loading}</p>
        ) : profile.history.length === 0 ? (
          <p className="account__none">{t.noMatches}</p>
        ) : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label={t.recent}>
            <table className="table account__table">
              <thead>
                <tr>
                  <th>{t.when}</th>
                  <th>{t.mode}</th>
                  <th>{t.resultCol}</th>
                  <th>{t.score}</th>
                  <th>{t.players}</th>
                  <th>{t.change}</th>
                </tr>
              </thead>
              <tbody>
                {profile.history.map((h) => (
                  <MatchRow key={h.matchId} h={h} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** ui-spec §16 Account: sign in / create account for a guest; profile once signed in. */
export function AccountScreen() {
  const navigate = useNavigate();
  const account = useGame((s) => s.account);
  const profile = useGame((s) => s.profile);
  const name = account?.name;
  useEffect(() => {
    if (name) send({ type: 'GET_PROFILE' });
  }, [name]);
  return (
    <main className="page account">
      <PageHead eyebrow={en.account.eyebrow} title={en.account.title} onBack={() => navigate(-1)} />
      {name ? (
        <ProfileView name={name} profile={profile} />
      ) : (
        <div className="account__guest">
          <figure>
            <figcaption className="figure-caption">
              {en.account.figure} {en.account.figureText}
            </figcaption>
            <OrbitFigure />
          </figure>
          <AuthForm />
        </div>
      )}
    </main>
  );
}
