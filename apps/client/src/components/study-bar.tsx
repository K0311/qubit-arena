import { useLocation, useNavigate } from 'react-router';
import { en } from '../i18n/en';
import { useGame } from '../state/store';
import { Button } from './ui/button';

/**
 * While a study is open and the participant is on another screen (tutorial, game), this bar
 * brings them back (ui-spec §18). It hides during play so it never covers the game.
 */
export function StudyBar() {
  const study = useGame((s) => s.study);
  const playing = useGame((s) => s.room?.status === 'PLAYING');
  const { pathname } = useLocation();
  const navigate = useNavigate();
  if (!study || study.stage === 'DONE' || pathname === '/study' || playing) return null;
  return (
    <div className="study-bar" role="status" data-testid="study-bar">
      <span>{en.study.bar(study.code, en.study.stages[study.stage])}</span>
      <Button size="small" data-testid="study-bar-back" onClick={() => navigate('/study')}>
        {en.study.back}
      </Button>
    </div>
  );
}
