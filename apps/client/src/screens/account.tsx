import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Mode } from '@qa/engine';
import { accountNameSchema, passwordSchema, type HistoryEntry } from '@qa/protocol';
import { Button } from '../components/ui/button';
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
    <Panel accent="cyan" className="account__form">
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
          <span className="caption">{t.name}</span>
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
          <span className="caption">{t.password}</span>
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
          <p className="caption account__rules">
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
      <p className="muted account__note">{t.guestNote}</p>
    </Panel>
  );
}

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
      <td>{new Date(h.endedAt).toLocaleDateString()}</td>
      <td>{en.modes[h.mode]}</td>
      <td className={`account__result account__result--${result}`}>{t[result]}</td>
      <td className="ket">
        {h.blueScore} : {h.redScore}
      </td>
      <td>{others.join(', ')}</td>
      <td className={change === null ? 'muted' : change >= 0 ? 'is-up' : 'is-down'}>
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
      <Panel accent="gold" className="account__who">
        <p className="account__name">{t.signedInAs(name)}</p>
        <div className="row">
          <Button variant="secondary" size="small" onClick={() => navigate('/leaderboard')}>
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
        </div>
      </Panel>
      <div className="account__stats">
        {MODES.map((m) => {
          const s = profile?.stats[m];
          return (
            <Panel key={m} title={en.modes[m]} data-testid={`account-rating-${m}`}>
              <p className="account__rating">{s ? s.rating : '…'}</p>
              <p className="caption">
                {t.rating} · {s ? s.games : 0} {t.games.toLowerCase()}
              </p>
              {s && (
                <p className="muted">{t.record(s.wins, s.draws, s.games - s.wins - s.draws)}</p>
              )}
            </Panel>
          );
        })}
      </div>
      <Panel title={t.recent}>
        {!profile ? (
          <p className="muted">{en.common.loading}</p>
        ) : profile.history.length === 0 ? (
          <p className="muted">{t.noMatches}</p>
        ) : (
          <table className="account__table">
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
    <main className="screen account">
      <header className="screen__header">
        <h1>{en.account.title}</h1>
        <Button variant="secondary" size="small" onClick={() => navigate(-1)}>
          {en.common.back}
        </Button>
      </header>
      {name ? <ProfileView name={name} profile={profile} /> : <AuthForm />}
    </main>
  );
}
