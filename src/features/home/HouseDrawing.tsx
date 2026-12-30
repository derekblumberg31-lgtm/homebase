import { useEffect } from 'react';
import { paintChrome } from '../../app/theme';
import type { Season, Sky } from './insights';

/** Left edge, top, width and height, in the order they go dark: the ones people look at first. */
const WINDOWS = [
  [52, 107, 14, 18],
  [78, 74, 14, 16],
  [133, 108, 13, 14],
  [52, 74, 14, 16],
  [78, 107, 14, 18],
] as const;

const BLOSSOM = [[13, 78], [24, 70], [31, 82], [18, 92], [29, 97], [9, 95], [22, 107]] as const;
const LEAVES = [[8, 137], [33, 139], [27, 136], [156, 138]] as const;
const STARS = [[6, 8], [47, 11], [101, 14], [119, 40], [11, 52]] as const;

/**
 * The front of the house, for a `.scene`: the door is the color people chose, and one window is dark for each job the bar
 * under it counts as overdue or due soon. The bar says all of that already, so screen readers skip the drawing.
 */
export function HouseDrawing({ dark = 0, sky, season }: { dark?: number; sky: Sky; season: Season }) {
  // The phone's status bar takes the sky's color while the house is on screen.
  useEffect(() => {
    paintChrome();
    return paintChrome;
  }, [sky, season]);

  const winter = season === 'winter';
  // The sky over the low wing stays clear, because the opening screen's buttons sit there.
  return (
    <svg className="house" viewBox="0 0 168 150" aria-hidden="true" focusable="false">
      {sky === 'night' ? (
        <g className="house-moon">
          <path d="M28 13a11 11 0 1 0 9 17 9.5 9.5 0 0 1-9-17Z" />
          {STARS.map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="1" />
          ))}
        </g>
      ) : (
        <circle className="house-sun" cx={sky === 'day' ? 27 : 150} cy={sky === 'day' ? 26 : 68} r={sky === 'day' ? 11 : 15} />
      )}

      {/* The tree changes with the season. */}
      <path className="house-trunk" d="M19 134c1-10 1-22 0-34l4-1c0 12 0 24 2 35Z" />
      {winter ? (
        <path className="house-branches" d="M21 104 10 90m11 6 12-13M21 100V72m0 14-8-9m8 4 7-9M10 90l-6-1m29-6 1-7" />
      ) : (
        <path className="house-leaf" d="M21 60c10 0 16 8 15 17 6 4 6 12 1 17 0 9-7 14-14 12-4 4-10 3-12-1-8 0-12-7-9-14-4-6-1-13 4-15 0-9 7-16 15-16Z" />
      )}
      {season === 'spring' && BLOSSOM.map(([x, y]) => <circle key={x} className="house-blossom" cx={x} cy={y} r="2.2" />)}
      {season === 'fall' && LEAVES.map(([x, y]) => <ellipse key={x} className="house-leaf" cx={x} cy={y} rx="2.4" ry="1.3" />)}

      {/* The side wing, with the front door. */}
      <path className="house-chimney" d="M128 56h11v20h-11Z" />
      <path className="house-wall-2" d="M98 92h54v42H98Z" />
      <path className="house-roof" d="M96 95V70h49l13 25Z" />
      {winter && <path className="house-snow" d="M96 68h50l5 9c-4 3-8 0-12 1-5 2-8 3-13 0-4-2-8 1-12 1-5 0-9-2-18 0ZM126.5 53.5h14V57h-14Z" />}
      <path className="house-trim" d="M106 103h18v31h-18Z" />
      <path className="house-door" d="M108 105h14v29h-14Z" />
      <path className="house-lit" d="M111 109h8v6h-8Z" />
      <circle className="house-trim" cx="119.5" cy="121" r="1" />

      {/* The front, under its own gable. */}
      <path className="house-wall" d="M44 134V60l28-34 28 34v74Z" />
      <path className="house-roof" d="m72 18 40 47.5-7 5L72 31 39 70.5l-7-5Z" />
      {winter && <path className="house-snow" d="m72 15 30 35.5c-3 2-5 0-8-3L72 21 50 47.5c-3 3-5 5-8 3Z" />}
      <circle className="house-trim" cx="72" cy="52" r="7" />
      <circle className="house-lit" cx="72" cy="52" r="5" />
      <path className="house-bar" d="M72 47v10m-5-5h10" />
      {WINDOWS.map(([x, y, w, h], i) => (
        <g key={i}>
          <rect className="house-trim" x={x - 2} y={y - 2} width={w + 4} height={h + 4} />
          <rect className={i < dark ? 'house-unlit' : 'house-lit'} x={x} y={y} width={w} height={h} />
          <path className="house-bar" d={`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`} />
        </g>
      ))}

      <path className="house-shrub" d="M130 134c-1-6 4-9 8-7 2-4 9-4 10 0 4-2 9 1 8 7Z" />
      <path className="house-path" d="M107 134h16l7 16h-30Z" />
    </svg>
  );
}
