import { useEffect, useRef } from 'react';
import type { Side } from '@qa/engine';
import { useSettings } from '../../state/settings';
import type { GameViewData } from '../../state/store';
import type { AnimationPlayer } from '../anim/player';
import { cuesForStep } from './cues';
import { synth } from './synth';

/**
 * App-wide audio (P-6.3): follow the settings, start the audio context on the first gesture
 * (browsers block sound before one), and give every enabled button a soft click.
 */
export function useAudio() {
  const sfx = useSettings((s) => s.sfx);
  const music = useSettings((s) => s.music);
  const volume = useSettings((s) => s.volume);

  useEffect(() => {
    synth.configure({ sfx, music, volume });
  }, [sfx, music, volume]);

  useEffect(() => {
    const unlock = () => synth.unlock();
    const click = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target.closest('button') : null;
      if (el && !el.disabled) synth.play('click');
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('click', click, true);
    };
  }, []);
}

/** Run `fn` once the board has finished animating, so a cue never talks over the move. */
function whenIdle(player: AnimationPlayer, fn: () => void): () => void {
  const id = setInterval(() => {
    if (player.busy(performance.now())) return;
    clearInterval(id);
    fn();
  }, 100);
  return () => clearInterval(id);
}

/** Seconds left on your own turn timer when the warning ticks start. */
const TICK_FROM_S = 5;

/**
 * In-game sound: every animation step plays its cues as it starts on screen, a chime says it is
 * your turn, the last seconds of your turn tick, and the end of the game plays a jingle.
 */
export function useGameSounds({
  player,
  view,
  mySide,
  myTurn,
  turnMs,
}: {
  player: AnimationPlayer;
  view: GameViewData | null;
  mySide: Side | null;
  myTurn: boolean;
  turnMs: number | null;
}) {
  useEffect(
    () =>
      player.onStart((step, dur) => {
        for (const cue of cuesForStep(step, dur)) synth.play(cue.sound, cue.atMs, cue.note);
      }),
    [player],
  );

  useEffect(() => {
    if (!myTurn) return;
    return whenIdle(player, () => synth.play('turn'));
  }, [myTurn, player]);

  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    if (!myTurn || turnMs === null) {
      lastTick.current = null;
      return;
    }
    const s = Math.ceil(turnMs / 1000);
    if (s > 0 && s <= TICK_FROM_S && s !== lastTick.current) synth.play('tick');
    lastTick.current = s;
  }, [myTurn, turnMs]);

  // Only a game that ends while this screen is open plays the jingle, not one opened finished.
  const phase = view?.phase;
  const seenPhase = useRef(phase);
  const winner = view?.winner ?? null;
  useEffect(() => {
    const before = seenPhase.current;
    seenPhase.current = phase;
    if (phase !== 'FINISHED' || before === undefined || before === 'FINISHED') return;
    const jingle =
      !winner || winner === 'DRAW' ? 'draw' : !mySide || winner === mySide ? 'win' : 'lose';
    return whenIdle(player, () => synth.play(jingle));
  }, [phase, winner, mySide, player]);
}
