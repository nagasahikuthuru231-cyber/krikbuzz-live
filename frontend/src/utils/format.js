export const formatOvers = (legalBalls = 0) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

export const runRate = (runs = 0, legalBalls = 0) => (legalBalls ? ((runs * 6) / legalBalls).toFixed(2) : '0.00');

export function ballLabel(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return 'Wd';
  if (ball.extraType === 'no_ball') return 'Nb';
  if (ball.extraType === 'bye') return `${ball.extras}b`;
  if (ball.extraType === 'leg_bye') return `${ball.extras}lb`;
  return String(ball.runs);
}

export function ballTone(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  if (ball.extraType) return 'extra';
  return 'normal';
}

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
