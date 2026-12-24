import { useState } from 'react';
import { useNavigate } from 'react-router';
import { PlayerIcon } from '../components/character';
import { Button } from '../components/ui/button';
import { PageHead } from '../components/ui/page-head';
import { Panel } from '../components/ui/panel';
import { Stepper } from '../components/ui/stepper';
import { Toggle } from '../components/ui/toggle';
import { en } from '../i18n/en';
import { usePlayerName } from '../state/player-name';
import { useSettings, type Settings } from '../state/settings';
import { useGame } from '../state/store';
import { CAMERA_VIEWS, hasWebGL } from '../components/board3d/layout';
import './settings.css';

function Choice<T extends string | number>({
  label,
  note,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  /** Small second line under the label. */
  note?: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  testId?: string;
}) {
  return (
    <div className="settings-row" role="radiogroup" aria-label={label} data-testid={testId}>
      <span className="stepper__label">
        {label}
        {note && <small>{note}</small>}
      </span>
      <div className="segmented">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={o.disabled}
            className={value === o.value ? 'is-on' : ''}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** ui-spec §12 Settings: personal, saved in localStorage, never part of the game state. */
export function SettingsScreen() {
  const navigate = useNavigate();
  const s = useSettings();
  const set = (patch: Partial<Settings>) => s.set(patch);
  const [name, setName] = usePlayerName();
  const [draft, setDraft] = useState(name);
  const account = useGame((st) => st.account);
  const t = en.settings;
  const [webgl] = useState(hasWebGL);
  const board3d = s.board === '3D' && webgl;

  return (
    <main className="page settings-screen">
      <PageHead eyebrow={t.eyebrow} title={t.title} onBack={() => navigate(-1)} />
      <p className="page-note">{t.note}</p>
      <div className="settings-grid">
        <div className="settings-col">
          <Panel title={t.display}>
            <Choice
              label={t.board}
              value={webgl ? s.board : '2D'}
              options={[
                { value: '2D', label: t.board2d },
                { value: '3D', label: webgl ? t.board3d : t.board3dNoGl, disabled: !webgl },
              ]}
              onChange={(board) => set({ board })}
            />
            <Choice
              label={t.camera}
              note={t.cameraNote}
              value={s.camera}
              options={CAMERA_VIEWS.map((v) => ({
                value: v,
                label: t.cameras[v],
                disabled: !board3d,
              }))}
              onChange={(camera) => set({ camera })}
              testId="settings-camera"
            />
            <Choice
              label={t.reduceMotion}
              value={s.reduceMotion}
              options={[
                { value: 'system', label: t.motionSystem },
                { value: 'on', label: t.motionOn },
              ]}
              onChange={(reduceMotion) => set({ reduceMotion })}
              testId="settings-motion"
            />
            <Stepper
              label={t.swirl}
              value={s.swirl}
              min={0}
              max={100}
              step={10}
              format={(v) => `${v} %`}
              onChange={(swirl) => set({ swirl })}
            />
            <Toggle
              label={t.labels}
              checked={s.showLabels}
              onChange={(showLabels) => set({ showLabels })}
            />
            <Toggle
              label={t.tips}
              note={t.tipsNote}
              checked={s.tips}
              onChange={(tips) => set({ tips })}
            />
          </Panel>
          <Panel title={t.audio}>
            <Toggle label={t.sfx} checked={s.sfx} onChange={(sfx) => set({ sfx })} />
            <Toggle label={t.music} checked={s.music} onChange={(music) => set({ music })} />
            <Stepper
              label={t.volume}
              value={s.volume}
              min={0}
              max={100}
              step={10}
              format={(v) => `${v} %`}
              onChange={(volume) => set({ volume })}
              testId="settings-volume"
            />
          </Panel>
        </div>
        {/* Right column: who you are first, then how the game plays. */}
        <div className="settings-col">
          <Panel
            title={t.account}
            aside={account ? t.signedIn : t.guest}
            className="settings-account"
          >
            <div className="settings-badge" aria-hidden="true">
              <PlayerIcon />
              <p>
                <span>{account ? en.badge.account : en.badge.label}</span>
                {account?.name ?? name}
              </p>
            </div>
            {account ? (
              <>
                {/* Signed in (P-6.1): games use the account name, so there is nothing to edit. */}
                <Button
                  size="small"
                  data-testid="settings-account"
                  onClick={() => navigate('/account')}
                >
                  {en.badge.account} →
                </Button>
              </>
            ) : (
              <>
                <form
                  className="settings-name"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setName(draft);
                  }}
                >
                  <label htmlFor="settings-name">{t.displayName}</label>
                  <input
                    id="settings-name"
                    value={draft}
                    maxLength={24}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <Button size="small" type="submit" disabled={draft.trim() === name}>
                    {en.badge.save}
                  </Button>
                </form>
                <p className="settings-account__note">{t.nameNote}</p>
                <Button
                  size="small"
                  data-testid="settings-sign-in"
                  onClick={() => navigate('/account')}
                >
                  {en.badge.signIn} →
                </Button>
              </>
            )}
          </Panel>
          <Panel title={t.gameplay}>
            <Choice
              label={t.speed}
              value={s.speed}
              options={[
                { value: 0.5, label: '0.5×' },
                { value: 1, label: '1×' },
                { value: 2, label: '2×' },
              ]}
              onChange={(speed) => set({ speed })}
            />
            <Choice
              label={t.ball}
              value={s.ball}
              options={[
                { value: 'football', label: t.football },
                { value: 'heart', label: t.heart },
                { value: 'star', label: t.star },
              ]}
              onChange={(ball) => set({ ball })}
              testId="settings-ball"
            />
          </Panel>
        </div>
      </div>
    </main>
  );
}
