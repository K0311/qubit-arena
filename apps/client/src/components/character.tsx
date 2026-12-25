import { useId, type CSSProperties, type ReactNode } from 'react';
import { boardPoint, POSITIONS } from '@qa/engine';
import { litColor, stateColors } from '../theme/state-colors';
import { colors } from '../theme/tokens';
import './character.css';

/** 'open' is a seat nobody has taken yet: only its dashed ring is drawn. */
export type Fighter = 'blue' | 'red' | 'bot' | 'open';

export type Spot = {
  x: number;
  y: number;
  scale: number;
  color: string;
  /** Where the eyes look: −1 is left, 1 is right. */
  look: number;
  robot?: boolean;
  open?: boolean;
  /** Ring colour, when it is not the body's. */
  ring?: string;
};

/**
 * The dome characters of the board as a drawing (ui-spec §2.4). SVG and not 3D: a page shows
 * several of these, and they must also work without a graphics card.
 */
export function Characters({
  spots,
  viewBox,
  pad,
  field = false,
  behind,
  front,
}: {
  spots: Spot[];
  viewBox: string;
  pad?: Spot;
  /** The oval and halfway line under the players in a room. */
  field?: boolean;
  /** Other shapes, drawn before and after the characters. */
  behind?: ReactNode;
  front?: ReactNode;
}) {
  const id = useId();
  return (
    <svg className="characters" viewBox={viewBox} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}light`} cx="0.36" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.16" />
        </radialGradient>
      </defs>
      {pad && <ellipse className="characters__pad" cx={pad.x} cy={pad.y} rx="34" ry="17" />}
      {field && (
        <path
          className="characters__field"
          d="M2 108a178 30 0 1 0 356 0a178 30 0 1 0-356 0M180 78v60"
        />
      )}
      {behind}
      {spots.map((s, i) => (
        <g
          key={i}
          transform={`translate(${s.x} ${s.y}) scale(${s.scale})`}
          style={{ '--i': i, color: litColor(s.color) } as CSSProperties}
        >
          <ellipse
            className={`character__ring ${s.open ? 'character__ring--open' : ''}`}
            rx="51"
            ry="14"
            pathLength="120"
            style={s.ring ? { stroke: s.ring } : undefined}
          />
          {!s.open && (
            <g className="character__hop">
              <g className="character__body">
                {s.robot && (
                  <g className="character__antenna">
                    <path d="M0-50V-74" />
                    <circle cy="-76" r="5" />
                  </g>
                )}
                {['currentColor', `url(#${id}light)`].map((fill) => (
                  <path key={fill} d="M-40-11A40 40 0 0 1 40-11A40 11 0 0 1-40-11Z" fill={fill} />
                ))}
                {s.robot && <path className="character__seam" d="M-34-32A34 9 0 0 0 34-32" />}
                <g transform={`translate(${s.look * 13} -29)`}>
                  <g className="character__eyes">
                    {[-1, 1].map((side) =>
                      s.robot ? (
                        <rect key={side} x={side * 10 - 5} y="-2" width="10" height="4" />
                      ) : (
                        <ellipse
                          key={side}
                          rx="3.2"
                          ry="7.5"
                          transform={`translate(${side * 9.5} 0) rotate(${side * 14})`}
                        />
                      ),
                    )}
                  </g>
                </g>
              </g>
            </g>
          )}
        </g>
      ))}
      {front}
    </svg>
  );
}

/**
 * Blue on the left against Red on the right; the second of a team stands a step behind, nearer
 * the middle.
 */
export function MatchFigure({
  blue,
  red,
  field = false,
}: {
  blue: Fighter[];
  red: Fighter[];
  field?: boolean;
}) {
  const side = (team: Fighter[], sign: -1 | 1) =>
    team.map((f, i): Spot => {
      const back = i > 0;
      const x = team.length === 1 ? (field ? 112 : 78) : back ? 60 : field ? 124 : 116;
      return {
        x: 180 + sign * x,
        y: back ? 96 : 112,
        scale: back ? 0.86 : 1.04,
        color: sign < 0 ? colors.teamBlue : colors.teamRed,
        look: -sign,
        robot: f === 'bot',
        open: f === 'open',
      };
    });
  // Drawn from back to front, so the near ones overlap their partners.
  const spots = [...side(blue, -1), ...side(red, 1)].sort((a, b) => a.y - b.y);
  return <Characters spots={spots} viewBox="0 0 360 138" field={field} />;
}

/** The six states waiting around an empty ball pad, placed as on the board. */
export function WaitingRing() {
  const spots = POSITIONS.map((p): Spot => {
    const { x, y } = boardPoint(p);
    return {
      x: 210 + x * 146,
      y: 150 - y * 84,
      scale: 0.94 - y * 0.16,
      color: stateColors[p],
      look: Math.abs(x) < 0.01 ? 0 : -Math.sign(x),
    };
  }).sort((a, b) => a.y - b.y);
  const pad = { x: 210, y: 150, scale: 1, color: colors.accentGold, look: 0 };
  return <Characters spots={spots} pad={pad} viewBox="0 0 420 270" />;
}

/** One player, small: beside a name. */
export function PlayerIcon() {
  const spot = { x: 60, y: 62, scale: 1, color: colors.teamBlue, look: 0.6 };
  return <Characters spots={[spot]} viewBox="4 4 112 78" />;
}
