import { useLocation, useNavigate } from 'react-router';
import { en } from '../i18n/en';
import { useGame } from '../state/store';
import { Button } from './ui/button';

/**
 * While a study is open and the participant is on another screen, this bar brings them back
 * (ui-spec §18). It hides while they are in a room: it would cover the game, the result has its
 * own Continue the study, and leaving a tutorial or game brings the bar back.
 */
export function StudyBar() {
  const study = useGame((s) => s.study);
  const inRoom = useGame((s) => s.room !== null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  if (!study || study.stage === 'DONE' || pathname === '/study' || inRoom) return null;
  return (
    <div className="page-bar page-bar--study" role="status" data-testid="study-bar">
      <i className="page-bar__dot" aria-hidden="true" />
      <b>{en.study.barLabel}</b>
      <span>{en.study.bar(study.code, en.study.stages[study.stage])}</span>
      <Button size="small" data-testid="study-bar-back" onClick={() => navigate('/study')}>
        {en.study.back}
      </Button>
    </div>
  );
}
