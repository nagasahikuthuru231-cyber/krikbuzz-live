import { getAIProvider } from './provider.js';

// Deterministic templates built only from delivery fields. Used whenever the AI is unavailable.
export function fallbackCommentary(ball) {
  const bat = ball.batter;
  const bowl = ball.bowler;
  if (ball.wicket) {
    const how = ball.wicketType ? ` (${ball.wicketType})` : '';
    return `Huge wicket! ${bat} is out${how} to ${bowl}.`;
  }
  if (ball.extraType === 'wide') return `Wide from ${bowl}, and one extra added.`;
  if (ball.extraType === 'no_ball') return `No-ball from ${bowl}, a free hit is coming up.`;
  if (ball.extraType === 'bye') return `Bye runs taken off ${bowl}'s delivery.`;
  if (ball.extraType === 'leg_bye') return `Leg bye runs off ${bat}'s pads.`;
  if (ball.runs === 6) return `A huge six from ${bat} changes the momentum!`;
  if (ball.runs === 4) return `Cracking four by ${bat}, racing to the boundary.`;
  if (ball.runs === 0) return `A dot ball from ${bowl}, ${bat} can't get it away.`;
  return `${bat} works it for ${ball.runs} run${ball.runs === 1 ? '' : 's'} off ${bowl}.`;
}

const SYSTEM =
  'You write exactly one short line of live cricket commentary (maximum 18 words). ' +
  'Use only the delivery facts provided. Never invent statistics, scores or players beyond those given.';

export async function generateCommentary(ball, provider = getAIProvider()) {
  if (provider.enabled) {
    try {
      const facts = {
        batter: ball.batter, bowler: ball.bowler, runs: ball.runs, extras: ball.extras,
        extraType: ball.extraType, wicket: ball.wicket, wicketType: ball.wicketType,
      };
      const text = await provider.complete({ system: SYSTEM, user: JSON.stringify(facts), maxTokens: 60 });
      if (text) return text.slice(0, 240);
    } catch (err) {
      console.warn('[commentary] AI unavailable, using fallback:', err.message);
    }
  }
  return fallbackCommentary(ball);
}
