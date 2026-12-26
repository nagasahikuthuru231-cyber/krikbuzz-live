// Pure intent parsing and exact answers. Numeric answers come from database facts, never from the LLM.
export const OFF_TOPIC = 'I can only answer questions about this match: score, wickets, overs, run rate, batters, bowlers, last over, top scorer and target.';
export const UNKNOWN = 'The current match data does not contain an answer to that yet. Try asking about the score, wickets, run rate, overs, batters, bowler, last over, top scorer or target.';

const RULES = [
  ['top_scorer', /top (run )?scorer|highest (individual )?score|most runs|highest scorer/i],
  ['partnership', /partnership/i],
  ['fours', /\bfours?\b|boundar(y|ies)/i],
  ['target', /\btargets?\b|\bchase\b|\bto win\b|\bneed(ed)? to win\b/i],
  ['run_rate', /run ?rate|\brr\b/i],
  ['last_over', /last over|previous over|prev over/i],
  ['wickets', /wicket/i],
  ['bowler', /bowl(er|ing)/i],
  ['batter', /\bbat(ter|ting|sman)|striker|on strike/i],
  ['score', /score|total|runs/i],
];

const CRICKET_TERMS = /(cricket|match|over|innings|ball|team|score|wicket|run|batter|bowler|bowling|batting|target|boundary|four|six|partnership)/i;

export function parseIntent(question) {
  for (const [intent, pattern] of RULES) {
    if (pattern.test(question)) return intent;
  }
  return CRICKET_TERMS.test(question) ? 'unknown' : 'off_topic';
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function answerFromFacts(intent, f) {
  switch (intent) {
    case 'top_scorer':
      return f.topScorer ? `${f.topScorer.name} is the top scorer with ${plural(f.topScorer.runs, 'run')}.` : 'No runs have been scored yet.';
    case 'partnership':
      return 'Partnership totals are not tracked in the current match data.';
    case 'fours':
      return `${f.currentBatter} has hit ${plural(f.currentBatterFours, 'four')} in this match.`;
    case 'target':
      return f.target != null
        ? `The target is ${f.target}. ${plural(f.requiredRuns ?? 0, 'run')} needed from ${plural(f.ballsRemaining, 'ball')}.`
        : 'No target is set: this is the first innings.';
    case 'run_rate':
      return `The current run rate is ${f.runRate} (${f.score}/${f.wickets} after ${f.overs} overs).`;
    case 'last_over':
      return f.lastOverRuns == null
        ? 'No over has been completed in this innings yet.'
        : `The last completed over (over ${f.lastOverNumber}) produced ${plural(f.lastOverRuns, 'run')}.`;
    case 'wickets':
      return `${plural(f.wickets, 'wicket')} ${f.wickets === 1 ? 'has' : 'have'} fallen in innings ${f.innings} for ${f.battingTeam}.`;
    case 'bowler':
      return `${f.currentBowler} is bowling for ${f.bowlingTeam}.`;
    case 'batter':
      return `${f.currentBatter} is on strike for ${f.battingTeam}.`;
    case 'score':
      return `${f.battingTeam} are ${f.score}/${f.wickets} after ${f.overs} overs.`;
    default:
      return null;
  }
}

export { RULES };
