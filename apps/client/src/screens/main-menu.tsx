import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { boardPoint, POSITIONS } from '@qa/engine';
import { Button } from '../components/ui/button';
import { en } from '../i18n/en';
import { hasGraphicsCard } from '../lib/graphics-card';
import { usePlayerName } from '../state/player-name';
import { useGame } from '../state/store';
import { KET } from '../lib/format';
import './main-menu.css';

/** three.js is large; the menu text shows first and the board fades in when it arrives. */
const MenuBoard = lazy(() => import('../components/board3d/menu-board'));

const ICON = {
  edit: 'M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6L7 20.7a2 2 0 0 0 .8-.5z',
  cancel: 'M18 6 6 18M6 6l12 12',
  save: 'M20 6 9 17l-5-5',
};

function Icon({ name }: { name: keyof typeof ICON }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON[name]} />
    </svg>
  );
}

/** Signed in: the account name, which opens the account screen (ui-spec §16). */
function AccountBadge({ name }: { name: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="badge"
      data-testid="player-badge"
      onClick={() => navigate('/account')}
    >
      <span className="badge__label">{en.badge.account}</span>
      <span className="badge__name">{name}</span>
    </button>
  );
}

/** A guest's name; clicking it opens a field. Names follow playerNameSchema: 1–24 characters. */
function GuestBadge() {
  const [name, setName] = usePlayerName();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const badge = useRef<HTMLButtonElement>(null);
  const edited = useRef(false);
  const editing = draft !== null;
  // The field is gone after an edit, so hand the keyboard focus back to the name.
  useEffect(() => {
    if (editing) edited.current = true;
    else if (edited.current) badge.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <button
        ref={badge}
        type="button"
        className="badge"
        data-testid="player-badge"
        onClick={() => {
          setError(false);
          setDraft(name);
        }}
        title={en.badge.edit}
      >
        <span className="badge__label">{en.badge.label}</span>
        <span className="badge__name">{name}</span>
        <Icon name="edit" />
      </button>
    );
  }
  return (
    <form
      className="badge-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.trim()) return setError(true);
        setName(draft);
        setDraft(null);
        useGame.getState().pushToast(en.badge.saved);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setDraft(null);
      }}
    >
      <div className={`badge badge--edit${error ? ' badge--error' : ''}`}>
        <span className="badge__label">{en.badge.label}</span>
        <input
          aria-label={en.badge.edit}
          aria-invalid={error}
          aria-describedby="name-hint"
          value={draft}
          maxLength={24}
          autoFocus
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(false);
          }}
        />
        <button
          type="button"
          className="badge__icon"
          aria-label={en.badge.cancel}
          onClick={() => setDraft(null)}
        >
          <Icon name="cancel" />
        </button>
        <button type="submit" className="badge__icon badge__icon--save" aria-label={en.badge.save}>
          <Icon name="save" />
        </button>
      </div>
      <p
        id="name-hint"
        className={`badge__hint${error ? ' badge__hint--error' : ''}`}
        role={error ? 'alert' : undefined}
      >
        {error ? en.badge.empty : en.badge.rule}
      </p>
    </form>
  );
}

function PlayerBadge() {
  const account = useGame((s) => s.account);
  const navigate = useNavigate();
  if (account) return <AccountBadge name={account.name} />;
  return (
    <>
      <GuestBadge />
      <Button variant="secondary" data-testid="menu-sign-in" onClick={() => navigate('/account')}>
        {en.badge.signIn}
      </Button>
    </>
  );
}

/**
 * The six states on a ring, for browsers without a graphics card to draw the 3D board. Placed with the
 * engine's boardPoint() so it matches the real board (|+⟩ at the top).
 */
function StillScene() {
  return (
    <div className="menu-scene" aria-hidden="true">
      <div className="menu-scene__orbit" />
      <div className="menu-scene__orbit menu-scene__orbit--2" />
      {POSITIONS.map((s) => (
        <span
          key={s}
          className={`menu-scene__node menu-scene__node--${s.toLowerCase()}`}
          style={{
            // boardPoint has y up; CSS has y down. 42 px is half a node.
            left: `calc(50% + ${boardPoint(s).x * 41}% - 42px)`,
            top: `calc(50% - ${boardPoint(s).y * 41}% - 42px)`,
          }}
        >
          <span className="ket">{KET[s]}</span>
        </span>
      ))}
      <span className="menu-scene__ball">🏈</span>
    </div>
  );
}

/** The board is decoration: if it cannot load or draw, the menu must still work. */
class BoardGuard extends Component<{ onFail: () => void; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

const ITEMS = [
  { label: en.menu.play, path: '/play', testId: 'menu-play' },
  { label: en.menu.tutorial, path: '/tutorial', testId: 'menu-tutorial' },
  { label: en.menu.leaderboard, path: '/leaderboard', testId: 'menu-leaderboard' },
  { label: en.menu.settings, path: '/settings' },
  { label: en.menu.about, path: '/about' },
];

/** ui-spec §4 Main menu. */
export function MainMenu() {
  const navigate = useNavigate();
  const [live, setLive] = useState(hasGraphicsCard);
  return (
    <main className="menu">
      {live && (
        <BoardGuard onFail={() => setLive(false)}>
          <Suspense fallback={null}>
            <MenuBoard />
          </Suspense>
        </BoardGuard>
      )}
      <div className="menu__plate" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        {!live && <StillScene />}
        <p className="menu__caption">
          <b>{en.menu.figure}</b>
          {live ? en.menu.figureLive : en.menu.figureText}
        </p>
      </div>
      <header className="menu__top">
        <PlayerBadge />
      </header>
      <div className="menu__left">
        <p className="menu__eyebrow">{en.menu.eyebrow}</p>
        <h1 className="logo" aria-label={en.app.title}>
          {en.app.title.split(' ').map((word) => (
            <span key={word}>{word}</span>
          ))}
        </h1>
        <p className="menu__tagline">{en.app.tagline}</p>
        <p className="menu__pitch">{en.app.pitch}</p>
        <nav className="menu__items">
          {ITEMS.map((item, i) => (
            <button
              key={item.path}
              type="button"
              className={`menu-item${i === 0 ? ' menu-item--main' : ''}`}
              data-testid={item.testId}
              onClick={() => navigate(item.path)}
            >
              <span className="menu-item__no" aria-hidden="true">
                {`0${i + 1}`}
              </span>
              {item.label}
              <span className="menu-item__arrow" aria-hidden="true">
                →
              </span>
            </button>
          ))}
        </nav>
      </div>
      <footer className="menu__footer">
        {en.app.version} · {en.app.footer}
      </footer>
    </main>
  );
}
