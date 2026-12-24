import { useNavigate } from 'react-router';
import { DEFAULT_DECK_COUNTS } from '@qa/engine';
import { FlipCards } from '../components/cards/flip-cards';
import { BlochFigure } from '../components/figures';
import { PageHead } from '../components/ui/page-head';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import './about.css';

/**
 * About and card library (ui-spec §8): the game and its six states on the left; on the right every
 * card, which turns over to its rotation and the board moves generated from the engine.
 */
export function AboutScreen() {
  const navigate = useNavigate();
  const t = en.about;
  return (
    <main className="page about">
      <PageHead eyebrow={t.eyebrow} title={t.title} onBack={() => navigate(-1)} />
      <div className="about__grid">
        <Panel title={en.app.title} aside={en.app.version} className="about__intro">
          <p>{t.intro}</p>
          <p className="about__credit">{t.credit}</p>
          <BlochFigure />
          <p className="figure-caption">
            {t.figure} {t.figureText}
          </p>
        </Panel>
        <section>
          <h2>{t.library}</h2>
          <p className="about__note">{t.libraryNote}</p>
          <div data-testid="card-library">
            <FlipCards deckCounts={DEFAULT_DECK_COUNTS} testId="library-card" />
          </div>
        </section>
      </div>
    </main>
  );
}
