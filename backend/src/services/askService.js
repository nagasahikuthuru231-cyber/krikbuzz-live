import * as matchRepo from '../repositories/matchRepository.js';
import { getScoreboard } from './matchService.js';
import { getAIProvider } from '../ai/provider.js';
import { parseIntent, answerFromFacts, OFF_TOPIC, UNKNOWN } from '../ai/askIntent.js';

const GROUNDING_SYSTEM =
  'You answer questions about a cricket match using ONLY the JSON facts provided. ' +
  'Never invent scores, statistics, players or events. If the facts do not contain the answer, ' +
  'say: "The current match data does not contain that information." Keep it to two sentences.';

async function buildFacts(matchId) {
  const board = await getScoreboard(matchId);
  const { innings, match } = board;
  const completed = Math.floor(innings.legalBalls / 6);
  const lastOverRuns = completed > 0
    ? (await matchRepo.findOverBalls(matchId, match.currentInnings, completed)).reduce((s, b) => s + b.runs + b.extras, 0)
    : null;

  const byBatter = await matchRepo.runsByBatter(matchId);
  const top = byBatter.reduce((best, r) => ((r._sum.runs ?? 0) > (best?._sum.runs ?? -1) ? r : best), null);
  const fours = await matchRepo.countFours(matchId, innings.currentBatter);

  return {
    innings: innings.number,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    score: innings.runs,
    wickets: innings.wickets,
    overs: innings.overs,
    runRate: innings.runRate.toFixed(2),
    target: match.target,
    requiredRuns: innings.requiredRuns,
    ballsRemaining: innings.ballsRemaining,
    currentBatter: innings.currentBatter,
    currentBowler: innings.currentBowler,
    currentBatterFours: fours,
    topScorer: top ? { name: top.batter, runs: top._sum.runs ?? 0 } : null,
    lastOverNumber: completed || null,
    lastOverRuns,
    matchStatus: match.status,
  };
}

export async function askMatch(matchId, question) {
  const intent = parseIntent(question);
  if (intent === 'off_topic') return { answer: OFF_TOPIC, source: 'rules' };

  const facts = await buildFacts(matchId);
  const direct = answerFromFacts(intent, facts);
  if (direct) return { answer: direct, source: 'database' };

  const provider = getAIProvider();
  if (provider.enabled) {
    try {
      const text = await provider.complete({
        system: GROUNDING_SYSTEM,
        user: `Question: ${question}\nMatch facts (JSON): ${JSON.stringify(facts)}`,
        maxTokens: 150,
      });
      if (text) return { answer: text, source: 'llm' };
    } catch (err) {
      console.warn('[ask] AI provider unavailable:', err.message);
    }
  }
  return { answer: UNKNOWN, source: 'rules' };
}
