import { useReduceMotion } from '../../lib/use-reduce-motion';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
  useRef,
} from 'react';
import { useNavigate } from 'react-router';
import { CARD_KINDS, sideOf, type Card, type CardKind, type PlayerId, type Side } from '@qa/engine';
import { Board2D, type EdgeRef } from '../../components/board/board-2d';
import { CAMERA_VIEWS, hasWebGL } from '../../components/board3d/layout';
import '../../components/board3d/board-3d.css';
import { CardBack, GateCard } from '../../components/cards/gate-card';
import { Loader } from '../../components/ui/loader';
import { Button } from '../../components/ui/button';
import { Modal } from '../../components/ui/modal';
import { en } from '../../i18n/en';
import { buildLog } from '../../lib/game-log';
import { previewMove } from '../../lib/preview';
import { useNow } from '../../lib/use-now';
import { send } from '../../net/connection';
import { useSettings } from '../../state/settings';
import { useGame, type GameViewData } from '../../state/store';
import { ActionLog } from './action-log';
import { BoardToast } from './board-toast';
import { ChallengeOverlay, useChallengeReveal } from './challenge-overlay';
import { FlipCards } from './flip-cards';
import { ResultOverlay } from './result-overlay';
import { useAnimationPlayer } from '../../lib/anim/use-animation';
import { useGameSounds } from '../../lib/sound/use-sound';
import { AnimatedBoard2D, AnimatedStatePanel, CardFly, Dice } from './anim-hud';
import { ImpactFx } from './impact-fx';
import { EmotePicker } from './emotes';
import { TeamChat } from './team-chat';
import { TeamFogTip } from './team-fog-tip';
import { Banner, Clocks, Scoreboard, TurnBar, TurnToast } from './hud';
import { FullscreenButton } from './fullscreen';
import { BoardCaptions, MateHand, ScoreBar, TurnPill } from './solo-hud';
import './game.css';
import './overlays.css';
import './solo.css';

const STAGE_W = 1920;
const STAGE_H = 1080;

type StageSize = { width: number; height: number; scale: number };

/**
 * The tutorial is laid out on the 1920 × 1080 grid of ui-spec §7.1 and scaled to the window. A game
 * (`flow`) fills the window instead: it only shrinks below 1280 × 760, so small text
 * stays readable, and grows past 1440 × 900.
 */
function useStage(flow: boolean): StageSize {
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  useLayoutEffect(() => {
    const fit = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  if (!flow) {
    const scale = Math.min(win.w / STAGE_W, win.h / STAGE_H) || 1;
    return { width: STAGE_W, height: STAGE_H, scale };
  }
  const small = Math.min(win.w / 1280, win.h / 760);
  const scale = (small < 1 ? small : Math.max(1, Math.min(win.w / 1440, win.h / 900))) || 1;
  return { width: win.w / scale, height: win.h / scale, scale };
}

function Stage({
  size: { width, height, scale },
  className = '',
  children,
}: {
  size: StageSize;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="stage-wrap">
      <div
        className={`stage ${className}`}
        style={{ width, height, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

/** Time left on both clocks, counted down locally from the last GAME_VIEW. */
function useClocks(view: GameViewData | null) {
  const clocks = useGame((s) => s.clocks);
  const at = useGame((s) => s.clocksAt);
  const now = useNow();
  if (!clocks || !view) return { gameMs: 0, turnMs: null as number | null };
  const running = view.phase === 'PLAYING';
  const elapsed = running ? Math.max(0, now - at) : 0;
  return {
    gameMs: view.timeUp ? 0 : Math.max(0, clocks.gameMs - elapsed),
    turnMs: clocks.turnMs === null ? null : Math.max(0, clocks.turnMs - elapsed),
  };
}

/** three.js loads only when a game opens (about 600 KB), so menus stay light. */
const Board3D = lazy(() => import('../../components/board3d/board-3d'));

/**
 * Tutorial (ui-spec §11): the same game layout with the lesson list on the left, the goals on
 * the right and a coach over the board. Only the card the coach asks for can be played.
 */
export type TutorialSlots = {
  readonly left: ReactNode;
  readonly right: ReactNode;
  readonly coach: ReactNode;
  /** The card the coach asks for; null while the coach is talking (no card can be played). */
  readonly requiredKind: CardKind | null;
  readonly statePanel: boolean;
  readonly onLeave: () => void;
};

/** ui-spec §7 game screen. */
export function GameScreen({ tutorial }: { tutorial?: TutorialSlots } = {}) {
  const navigate = useNavigate();
  const room = useGame((s) => s.room);
  const view = useGame((s) => s.view);
  const logGameMs = useGame((s) => s.clocks?.logGameMs);
  const leftRoom = useGame((s) => s.leftRoom);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [help, setHelp] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // Windows over the board. The state is what the game teaches, so it starts open; the log starts closed,
  // except for spectators, who have no hand to look at.
  const [stateOpen, setStateOpen] = useState(true);
  const [logOpen, setLogOpen] = useState<boolean | null>(null);
  // Team chat starts open: its place is empty and a team that does not see it does not use it.
  // While it is closed, the button counts what the teammate wrote after `chatReadAt`.
  const [chatOpen, setChatOpen] = useState(true);
  const [chatReadAt, setChatReadAt] = useState(0);
  const chat = useGame((s) => s.chat);
  const stateButton = useRef<HTMLButtonElement>(null);
  const { gameMs, turnMs } = useClocks(view);
  const reveal = useChallengeReveal(view);
  const settings = useSettings();
  const [webgl] = useState(hasWebGL);
  const use3D = settings.board === '3D' && webgl;
  const reduceMotion = useReduceMotion();
  // visual-design §4: one queue turns new log entries into animations for every view of the board.
  const player = useAnimationPlayer(view, { speed: settings.speed, reduce: reduceMotion });
  // "Your turn" waits for the board and for the result card over it.
  const toastUntil = useRef(0);
  const isBusy = useCallback(() => {
    const now = performance.now();
    return player.busy(now) || now < toastUntil.current;
  }, [player]);

  const viewer = view?.viewer ?? 'SPECTATOR';
  const you: PlayerId | null = viewer === 'SPECTATOR' ? null : viewer;
  const mode = view?.config.mode ?? room?.mode ?? 'SOLO';
  const flow = !tutorial;
  const stage = useStage(flow);
  const mySide: Side | null = you ? sideOf(mode, you) : null;
  const hand = useMemo<readonly Card[]>(() => (you && view?.hands[you]) || [], [you, view]);
  const selected = hand.find((c) => c.id === selectedId) ?? null;
  const myTurn = !!view && view.phase === 'PLAYING' && view.turn === you;
  const canPlay =
    myTurn && selected !== null && (!tutorial || selected.kind === tutorial.requiredKind);
  const boardRef = useRef<HTMLDivElement>(null);
  useGameSounds({ player, view, mySide, myTurn, turnMs: tutorial ? null : turnMs });

  const rows = useMemo(
    () => (view ? buildLog(view.log, view.config.mode, logGameMs ?? []) : []),
    [view, logGameMs],
  );
  const preview = useMemo(
    () => (view && selected && mySide ? previewMove(view.qubits, selected.kind, mySide) : null),
    [view, selected, mySide],
  );
  // Tutorial (ui-spec §11): before a card is picked, the board already points at the dome the
  // coached card leads to, so the learner knows where to look.
  const coached = tutorial?.requiredKind ?? null;
  const boardPreview = useMemo(
    () =>
      preview ??
      (view && coached && myTurn && mySide ? previewMove(view.qubits, coached, mySide) : null),
    [preview, view, coached, myTurn, mySide],
  );
  // Only on this player's turn: then the board fades every line their hand cannot use.
  const playable = useMemo<EdgeRef[]>(() => {
    if (!view || !mySide || !myTurn) return [];
    return hand.flatMap((c) => {
      const e = previewMove(view.qubits, c.kind, mySide).edge;
      return e ? [e] : [];
    });
  }, [view, hand, mySide, myTurn]);

  const play = () => {
    if (!canPlay || !selected) return;
    send({ type: 'PLAY_CARD', cardId: selected.id });
    setSelectedId(null);
  };

  // ui-spec §7.3 keys: 1–4 select, Enter plays, Esc cancels.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Enter belongs to the open window, not to the card picked behind it.
      if (help || confirmLeave) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= hand.length) {
        const id = hand[n - 1]!.id;
        setSelectedId((cur) => (cur === id ? null : id));
      } else if (e.key === 'Escape') {
        setSelectedId(null);
      } else if (e.key === 'Enter' && canPlay) {
        e.preventDefault();
        play();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const leave = () => {
    if (tutorial) {
      tutorial.onLeave();
      return;
    }
    send({ type: 'LEAVE' });
    leftRoom();
    navigate('/lobby');
  };

  if (!view || !room) {
    return (
      <main className="screen" data-testid="game-screen">
        <Loader label={en.common.loading} />
      </main>
    );
  }

  const team = mode === 'TEAM';
  // ui-spec §10: behind the result, the 3D board fills the screen in the low cinematic camera.
  const cinematic = use3D && view.phase === 'FINISHED' && !reveal;
  const orientation: Side = mySide ?? 'BLUE';
  const sides: Side[] = orientation === 'BLUE' ? ['BLUE', 'RED'] : ['RED', 'BLUE'];
  const caption = myTurn
    ? en.game.noPassing
    : you
      ? en.game.waitTurn(view.turn)
      : en.game.spectating;

  const boardProps = {
    ball: view.ball,
    orientation,
    playable,
    preview: boardPreview,
    showLabels: settings.showLabels,
    ballShape: settings.ball,
    swirl: settings.swirl,
    fogOwner: view.fogOwner ?? null,
  };
  const showLog = logOpen ?? !you;
  const chatSide = team ? mySide : null;
  const unread = chatOpen ? 0 : chat.filter((m) => m.at > chatReadAt && m.from !== you).length;
  const toggleChat = (open: boolean) => {
    if (!open) setChatReadAt(chat.at(-1)?.at ?? 0);
    setChatOpen(open);
  };
  const icons = (
    <>
      <button
        type="button"
        className="game-help"
        aria-label={en.game.help}
        onClick={() => setHelp(true)}
      >
        ?
      </button>
      {you && !tutorial && <EmotePicker />}
      <FullscreenButton />
    </>
  );
  const leaveButton = (
    <Button variant="secondary" size="small" onClick={() => setConfirmLeave(true)}>
      {en.game.leave}
    </Button>
  );
  const clocks = !tutorial && (
    <Clocks
      gameMs={gameMs}
      turnMs={view.phase === 'PLAYING' ? turnMs : null}
      turnTotalMs={view.config.turnTimerMs}
      deckCount={view.deckCount}
    />
  );
  const board2d = <AnimatedBoard2D {...boardProps} player={player} view={view} />;

  return (
    <main
      className={`game game--${team ? 'team' : 'solo'}${use3D ? '' : ' game--2d'}${tutorial ? ' game--tutorial' : ''}${you ? '' : ' game--spectator'}${cinematic ? ' game--result' : ''}`}
      data-testid="game-screen"
    >
      {/* ui-spec §1: the stage is 16:9 and mobile is out of scope; upright, it is too small to play. */}
      <div className="rotate-hint" role="note">
        <span aria-hidden="true">⟳</span>
        {en.game.rotateHint}
      </div>
      <Stage
        size={stage}
        className={
          flow
            ? `stage--flow${stage.height < 820 ? ' is-short' : ''}${stage.width < (team ? 1420 : 1340) ? ' is-narrow' : ''}`
            : ''
        }
      >
        {flow ? (
          <header className="solo-top">
            <ScoreBar room={room} view={view} you={you} />
            <TurnPill room={room} view={view} you={you} />
            {clocks}
            <div className="solo-top__icons">
              {icons}
              {leaveButton}
            </div>
          </header>
        ) : (
          <>
            <Scoreboard score={view.score} target={view.config.targetScore} />
            <div className="game-top">
              <TurnBar mode={mode} turn={view.turn} you={you} />
              <Banner rows={rows} logLength={view.log.length} />
            </div>
            <div className="game-actions">
              {leaveButton}
              {icons}
            </div>
            {clocks}
          </>
        )}
        <TurnToast active={myTurn} isBusy={isBusy} />
        {team && (
          <TeamFogTip
            ball={view.ball}
            owner={view.fogOwner ?? null}
            enabled={settings.tips && !tutorial}
          />
        )}
        {tutorial && <div className="game-left">{tutorial.left}</div>}

        <div className="game-board" data-board={use3D ? '3D' : '2D'} ref={boardRef}>
          {use3D ? (
            <>
              <Suspense fallback={board2d}>
                <Board3D
                  {...boardProps}
                  qubits={view.qubits}
                  camera={cinematic ? 'LOW' : settings.camera}
                  active={sideOf(mode, view.turn)}
                  reduceMotion={reduceMotion}
                  player={player}
                  scale={stage.scale}
                  {...(flow ? { onSphereClick: () => setStateOpen(true) } : {})}
                />
              </Suspense>
              <div className="board-minimap" aria-label={en.settings.minimap}>
                <span className="board-minimap__title">{en.game.map}</span>
                <Board2D
                  ball={view.ball}
                  orientation={orientation}
                  showLabels={false}
                  swirl={0}
                  decorative
                />
              </div>
              <div className="board-cams" role="radiogroup" aria-label={en.settings.camera}>
                {CAMERA_VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={settings.camera === v}
                    className={settings.camera === v ? 'is-on' : ''}
                    onClick={() => settings.set({ camera: v })}
                    data-testid={`camera-${v.toLowerCase()}`}
                  >
                    {en.settings.cameras[v]}
                  </button>
                ))}
              </div>
            </>
          ) : (
            board2d
          )}
          {flow && (
            <>
              <Banner rows={rows} logLength={view.log.length} />
              <BoardCaptions
                rows={rows}
                room={room}
                view={view}
                you={you}
                // In 3D the state window reaches down over the figure line, and says the same.
                figure={!(use3D && stateOpen)}
              />
            </>
          )}
          <Dice player={player} view={view} />
          <BoardToast player={player} until={toastUntil} />
          <ImpactFx player={player} reduce={reduceMotion} boardRef={boardRef} />
        </div>
        <CardFly
          view={view}
          you={you}
          speed={settings.speed}
          reduce={reduceMotion}
          sides={sides}
          {...(flow ? { stage } : {})}
        />

        {team && flow && <MateHand room={room} view={view} you={you} />}
        <div className="game-deck">
          <div className="game-deck__stack">
            <CardBack />
            <CardBack />
            <CardBack />
          </div>
          <span className="caption">{en.game.deck}</span>
          <span className="ket">{en.game.deckLeft(view.deckCount)}</span>
        </div>

        {you && (
          <div className={`game-hand${myTurn ? ' is-my-turn' : ''}`} role="group" aria-label="Hand">
            {hand.map((c, i) => {
              const isSel = c.id === selected?.id;
              const coached = !!tutorial && c.kind === tutorial.requiredKind;
              return (
                <GateCard
                  key={c.id}
                  kind={c.kind}
                  side={orientation}
                  selected={isSel}
                  disabled={!!tutorial && !coached}
                  className={coached ? 'is-coached' : undefined}
                  previewLine={isSel ? preview?.line : null}
                  previewNote={isSel ? preview?.note : null}
                  onSelect={() => setSelectedId(isSel ? null : c.id)}
                  data-testid={`hand-card-${i}`}
                  data-gate={c.kind}
                />
              );
            })}
          </div>
        )}

        {you && (
          <div className="game-play">
            {flow && (
              <div className="solo-preview">
                {en.game.preview}
                {preview ? (
                  <b className="ket" data-testid="preview-line">
                    {preview.line}
                    {preview.note && <small>{preview.note}</small>}
                  </b>
                ) : (
                  <span>{en.game.previewEmpty}</span>
                )}
              </div>
            )}
            {/* A dim Play card looked broken; the disabled button says what it is waiting for. */}
            <Button
              data-testid="play-card"
              className={canPlay ? undefined : 'game-play__idle'}
              disabled={!canPlay}
              onClick={play}
            >
              {canPlay ? en.game.playCard : myTurn ? en.game.pickCard : en.game.notYourTurn}
            </Button>
            <span className="caption">{flow && myTurn ? en.game.playNote : caption}</span>
            {!flow && preview && (
              <span className="game-play__preview ket" data-testid="preview-line">
                {preview.line}
                {preview.note ? ` · ${preview.note}` : ''}
              </span>
            )}
          </div>
        )}
        {!you && <p className="game-spectating caption">{en.game.spectating}</p>}

        {flow ? (
          <>
            {!stateOpen && (
              <button
                ref={stateButton}
                type="button"
                className="solo-window-button solo-window-button--state"
                aria-expanded={false}
                onClick={() => setStateOpen(true)}
              >
                {en.game.quantumStateButton}
                <i aria-hidden="true">›</i>
              </button>
            )}
            <div className="solo-window-buttons">
              {chatSide && (
                <button
                  type="button"
                  className="solo-window-button"
                  aria-expanded={chatOpen}
                  onClick={() => toggleChat(!chatOpen)}
                  data-testid="team-chat-toggle"
                >
                  {en.game.teamChatName}
                  {unread > 0 && (
                    <em
                      className={`is-${chatSide.toLowerCase()}`}
                      aria-label={en.game.unread(unread)}
                      data-testid="team-chat-unread"
                    >
                      {unread}
                    </em>
                  )}
                  <i aria-hidden="true">›</i>
                </button>
              )}
              <button
                type="button"
                className="solo-window-button"
                aria-expanded={showLog}
                onClick={() => setLogOpen(!showLog)}
              >
                {en.game.actionLogButton}
                <small>{en.game.logTurn(rows.filter((r) => r.kind === 'card').length)}</small>
                <i aria-hidden="true">›</i>
              </button>
            </div>
            {/* Closed windows stay in the page, hidden, so the test ids are always there. */}
            <div className="solo-window solo-window--state" hidden={!stateOpen}>
              <AnimatedStatePanel
                player={player}
                view={view}
                onClose={() => {
                  setStateOpen(false);
                  // The button exists only once the window is closed.
                  setTimeout(() => stateButton.current?.focus());
                }}
              />
            </div>
            <div
              className={`solo-window solo-window--log${chatSide && chatOpen ? ' is-over-chat' : ''}`}
              hidden={!showLog}
            >
              <ActionLog rows={rows} room={room} onClose={() => setLogOpen(false)} />
            </div>
            {chatSide && you && (
              <div className="solo-window solo-window--chat" hidden={!chatOpen}>
                <TeamChat
                  side={chatSide}
                  you={you}
                  open={chatOpen}
                  onClose={() => toggleChat(false)}
                />
              </div>
            )}
          </>
        ) : (
          <>
            {(!tutorial || tutorial.statePanel) && (
              <AnimatedStatePanel player={player} view={view} />
            )}
            {tutorial ? tutorial.right : <ActionLog rows={rows} room={room} />}
          </>
        )}
        {tutorial?.coach}
      </Stage>

      {(view.phase === 'CHALLENGE' || reveal) && (
        <ChallengeOverlay view={view} room={room} reveal={reveal} />
      )}
      {view.phase === 'FINISHED' && !reveal && <ResultOverlay view={view} room={room} />}

      <Modal
        open={help}
        wide
        title={en.game.gateReference}
        aside={en.game.gateReferenceAside(
          CARD_KINDS.length,
          CARD_KINDS.reduce((n, k) => n + view.config.deckCounts[k], 0),
        )}
        onClose={() => setHelp(false)}
      >
        <FlipCards deckCounts={view.config.deckCounts} side={orientation} />
        <div className="flip-foot">
          <p>
            {en.game.flipHint} · {en.game.keysHint}
          </p>
          <Button size="small" onClick={() => setHelp(false)}>
            {en.game.backToGame}
          </Button>
        </div>
      </Modal>
      <Modal
        open={confirmLeave}
        title={en.game.leaveTitle}
        aside={en.modes[mode]}
        onClose={() => setConfirmLeave(false)}
      >
        <h3 className="modal__question">{en.game.leaveQuestion}</h3>
        <p className="modal__text">
          {tutorial ? en.game.leaveTutorial : you ? en.game.leaveText : en.game.leaveWatching}
        </p>
        <div className="modal__actions">
          <Button onClick={() => setConfirmLeave(false)}>{en.game.stay}</Button>
          <Button variant="secondary" onClick={leave}>
            {en.game.leave}
          </Button>
        </div>
      </Modal>
    </main>
  );
}
