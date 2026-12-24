import type { ReactNode } from 'react';
import type { BotLevel, Mode } from '@qa/engine';
import type { RoomSettings } from '@qa/protocol';
import { Panel } from '../components/ui/panel';
import { Stepper } from '../components/ui/stepper';
import { Toggle } from '../components/ui/toggle';
import { en } from '../i18n/en';
import { deckSummary, minutesSeconds, seconds } from '../lib/format';
import { BotLevelPicker } from './bot-level';

export type MatchConfig = {
  mode: Mode;
  targetScore: number;
  timeLimitMs: number;
  turnTimerMs: number;
  suddenDeath: boolean;
  deckCounts: Readonly<Record<string, number>>;
};

const MIN = 60_000;

/** A setting that cannot be changed here: plain text, so it does not look like a control. */
function Fixed({ label, value }: { label: string; value: string }) {
  return (
    <div className="settings-row">
      <span className="stepper__label">{label}</span>
      <output className="settings-value" aria-label={label}>
        {value}
      </output>
    </div>
  );
}

/**
 * Match settings panel (ui-spec §6). Defaults come from the engine via the room the server
 * sends, so they always match rules.md §5. Bounds match the protocol's roomSettingsSchema.
 */
export function MatchSettings({
  config,
  botLevel,
  editable,
  onChange,
  children,
}: {
  config: MatchConfig;
  /** Room setting, not a rule (P-6.4); left out where no room exists. */
  botLevel?: BotLevel;
  editable: boolean;
  onChange?: (settings: RoomSettings) => void;
  /** Foot of the panel, under the rows. */
  children?: ReactNode;
}) {
  const steppers = [
    {
      label: en.room.targetScore,
      value: config.targetScore,
      min: 1,
      max: 21,
      format: String,
      set: (v: number): RoomSettings => ({ targetScore: v }),
      testId: 'setting-target',
    },
    {
      label: en.room.matchTimer,
      value: config.timeLimitMs,
      min: MIN,
      max: 60 * MIN,
      step: MIN,
      format: minutesSeconds,
      set: (v: number): RoomSettings => ({ timeLimitMs: v }),
      testId: 'setting-match-timer',
    },
    {
      label: en.room.turnTimer,
      value: config.turnTimerMs,
      min: 10_000,
      max: 300_000,
      step: 5_000,
      format: seconds,
      set: (v: number): RoomSettings => ({ turnTimerMs: v }),
      testId: 'setting-turn-timer',
    },
  ];
  return (
    <Panel
      title={en.room.settings}
      aside={editable ? en.room.youHost : en.room.setByHost}
      className="match-settings"
      data-testid="match-settings"
    >
      <div className="match-settings__rows">
        {steppers.map(({ set, ...s }) =>
          editable ? (
            <Stepper key={s.testId} {...s} onChange={(v) => onChange?.(set(v))} />
          ) : (
            <Fixed key={s.testId} label={s.label} value={s.format(s.value)} />
          ),
        )}
        <div className="settings-row">
          <span className="stepper__label">{en.room.deck}</span>
          <span className="settings-value match-settings__deck">
            {deckSummary(config.deckCounts)}
          </span>
        </div>
        {editable ? (
          <Toggle
            label={en.room.suddenDeath}
            checked={config.suddenDeath}
            onChange={(v) => onChange?.({ suddenDeath: v })}
          />
        ) : (
          <Fixed
            label={en.room.suddenDeath}
            value={config.suddenDeath ? en.room.on : en.room.off}
          />
        )}
        {botLevel &&
          (editable ? (
            <div className="settings-row">
              <span className="stepper__label">{en.botLevel.label}</span>
              <BotLevelPicker
                value={botLevel}
                testId="setting-bot-level"
                onChange={(level) => onChange?.({ botLevel: level })}
              />
            </div>
          ) : (
            <Fixed label={en.botLevel.label} value={en.botLevel[botLevel]} />
          ))}
      </div>
      {children}
    </Panel>
  );
}
