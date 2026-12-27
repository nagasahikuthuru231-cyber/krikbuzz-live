import * as matchService from '../services/matchService.js';
import * as predictionService from '../services/predictionService.js';
import * as chatService from '../services/chatService.js';
import * as askService from '../services/askService.js';
import { ballsQuerySchema, matchIdParam, predictionSchema, chatSchema, chatQuerySchema, askSchema, simulateSchema } from '../validators/schemas.js';
import { startSimulator, stopSimulator, getSimulatorStatus } from '../simulator/simulator.js';
import { setDesired } from '../simulator/leader.js';
import { DEMO_MATCH } from '../simulator/config.js';
import { HttpError } from '../utils/httpError.js';

export async function listMatches(_req, res) {
  res.json({ matches: await matchService.listMatches() });
}

export async function getBalls(req, res) {
  const { id } = matchIdParam.parse(req.params);
  const { since } = ballsQuerySchema.parse(req.query);
  res.json({ balls: await matchService.getBallsSince(id, since) });
}

export async function getScoreboard(req, res) {
  const { id } = matchIdParam.parse(req.params);
  res.json(await matchService.getScoreboard(id));
}

export async function getPredictionState(req, res) {
  const { id } = matchIdParam.parse(req.params);
  res.json(await predictionService.getPredictionState(id, req.user?.id ?? null));
}

export async function placePrediction(req, res) {
  const { id } = matchIdParam.parse(req.params);
  const body = predictionSchema.parse(req.body);
  const prediction = await predictionService.placePrediction({ matchId: id, userId: req.user.id, ...body });
  res.status(201).json({ prediction });
}

export async function getLeaderboard(req, res) {
  const { id } = matchIdParam.parse(req.params);
  res.json(await predictionService.getLeaderboard(id, req.user?.id ?? null));
}

export async function getChat(req, res) {
  const { id } = matchIdParam.parse(req.params);
  const { after } = chatQuerySchema.parse(req.query);
  res.json(await chatService.getHistory(id, after));
}

export async function postChat(req, res) {
  const { id } = matchIdParam.parse(req.params);
  const { text } = chatSchema.parse(req.body);
  const message = await chatService.postMessage({ matchId: id, user: req.user, text });
  res.status(201).json({ message });
}

export async function ask(req, res) {
  const { id } = matchIdParam.parse(req.params);
  const { question } = askSchema.parse(req.body);
  res.json(await askService.askMatch(id, question));
}

export async function simulate(req, res) {
  const { id } = matchIdParam.parse(req.params);
  const { action } = simulateSchema.parse(req.body);
  if (id !== DEMO_MATCH.id) throw new HttpError(404, 'Match not found');
  let result;
  if (action === 'start') {
    await setDesired(true);
    result = await startSimulator();
  } else {
    await setDesired(false);
    await stopSimulator();
    result = { stopped: true };
  }
  res.json({ simulator: getSimulatorStatus(), result });
}
