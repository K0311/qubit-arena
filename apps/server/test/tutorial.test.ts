import { describe, expect, it } from 'vitest';
import { tutorialLesson } from '@qa/engine';
import { GameServer } from '../src/game-server';
import { ManualScheduler } from '../src/scheduler';
import { MemClient, NO_LIMITS } from './mem-client';

function start(lesson: number) {
  const clock = new ManualScheduler();
  const server = new GameServer({ scheduler: clock, limits: NO_LIMITS, botThinkMs: 1_000 });
  const me = new MemClient(server);
  me.say({ type: 'TUTORIAL', lesson, playerName: 'Ann' });
  const code = me.latest('ROOM_STATE').room.code;
  return { clock, server, me, room: () => server.room(code)! };
}

describe('Tutorial rooms (rules.md §11, ui-spec §11, P-5.3)', () => {
  it.each([1, 2, 3, 4, 5])(
    'lesson %i: private Solo room, learner in P1, bot in P2, started',
    (n) => {
      const { me } = start(n);
      const { room, you } = me.latest('ROOM_STATE');
      expect(room.status).toBe('PLAYING');
      expect(room.visibility).toBe('PRIVATE');
      expect(room.mode).toBe('SOLO');
      expect(room.tutorial).toBe(n);
      expect(you).toEqual({ seat: 'P1', host: true });
      expect(room.seats.P2).toMatchObject({ bot: true });
      const { view } = me.latest('GAME_VIEW');
      expect(view.turn).toBe('P1');
      const lesson = tutorialLesson(n);
      expect(view.hands.P1?.[0]?.kind).toBe(lesson.script[0]);
      expect(view.ball).toBe(lesson.kickoff);
    },
  );

  it('has no turn timer or game clock: a learner can read the coach as long as needed', () => {
    const { clock, me, room } = start(2);
    expect(me.latest('GAME_VIEW').clocks.turnMs).toBeNull();
    clock.advance(60 * 60 * 1000);
    expect(room().state!.turn).toBe('P1');
    expect(room().state!.log.some((e) => e.type === 'CARD_PLAYED')).toBe(false);
    expect(room().state!.timeUp).toBe(false);
  });

  it('the bot answers with I, so the ball stays where the learner put it', () => {
    const { clock, me, room } = start(1);
    const x = me.latest('GAME_VIEW').view.hands.P1!.find((c) => c.kind === 'X')!;
    me.say({ type: 'PLAY_CARD', cardId: x.id });
    clock.advance(1_000);
    const played = room().state!.log.filter((e) => e.type === 'CARD_PLAYED');
    expect(played.map((e) => e.type === 'CARD_PLAYED' && [e.player, e.card.kind, e.to])).toEqual([
      ['P1', 'X', 'ONE'],
      ['P2', 'I', 'ONE'],
    ]);
    expect(room().state!.turn).toBe('P1');
  });

  it('is not listed in the lobby', () => {
    const { server } = start(1);
    const other = new MemClient(server);
    other.say({ type: 'LIST_ROOMS' });
    expect(other.latest('ROOM_LIST').rooms).toEqual([]);
  });
});
