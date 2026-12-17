import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { SpaceBackground } from './components/space-background';
import { ConnectionBanner } from './components/connection-banner';
import { InRoomBar } from './components/in-room-bar';
import { StudyBar } from './components/study-bar';
import { Toasts } from './components/ui/toast';
import { connection } from './net/connection';
import { useGame } from './state/store';
import { MainMenu } from './screens/main-menu';
import { ModeSelect } from './screens/mode-select';
import { Lobby } from './screens/lobby';
import { RoomScreen } from './screens/room';
import { GameScreen } from './screens/game/game-screen';
import { SettingsScreen } from './screens/settings';
import { AboutScreen } from './screens/about';
import { TutorialScreen } from './screens/tutorial';
import { AccountScreen } from './screens/account';
import { LeaderboardScreen } from './screens/leaderboard';
import { StudyScreen } from './screens/study';
import { applyDocumentSettings, useSettings } from './state/settings';
import { useAudio } from './lib/sound/use-sound';

/** Follow the server: a room we are in opens its screen, a started game opens the game. */
function RouteSync() {
  const code = useGame((s) => s.room?.code);
  const status = useGame((s) => s.room?.status);
  const tutorial = useGame((s) => s.room?.tutorial);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!code || !status) return;
    const target = tutorial
      ? `/tutorial/${tutorial}`
      : status === 'WAITING'
        ? `/room/${code}`
        : `/game/${code}`;
    if (pathname !== target) navigate(target);
    // Only when the room or its status changes, so the user can still browse menus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, status, tutorial]);
  return null;
}

/** Remounts on every path change so each screen fades in (ui-spec §13). */
function RouteFade({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="route-fade">
      {children}
    </div>
  );
}

/** Routes from ui-spec §3. */
export function App() {
  useEffect(() => {
    connection();
  }, []);
  const motion = useSettings((s) => s.reduceMotion);
  const tips = useSettings((s) => s.tips);
  const speed = useSettings((s) => s.speed);
  useEffect(
    () => applyDocumentSettings({ reduceMotion: motion, tips, speed }),
    [motion, tips, speed],
  );
  useAudio();
  return (
    <div className="app">
      <SpaceBackground />
      <ConnectionBanner />
      <InRoomBar />
      <StudyBar />
      <RouteSync />
      <RouteFade>
        <Routes>
          <Route path="/" element={<MainMenu />} />
          <Route path="/play" element={<ModeSelect />} />
          <Route path="/lobby" element={<Lobby />} />
          <Route path="/room/:code" element={<RoomScreen />} />
          <Route path="/game/:id" element={<GameScreen />} />
          <Route path="/tutorial" element={<TutorialScreen />} />
          <Route path="/tutorial/:lesson" element={<TutorialScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="/account" element={<AccountScreen />} />
          <Route path="/leaderboard" element={<LeaderboardScreen />} />
          <Route path="/about" element={<AboutScreen />} />
          <Route path="/study" element={<StudyScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </RouteFade>
      <Toasts />
    </div>
  );
}
