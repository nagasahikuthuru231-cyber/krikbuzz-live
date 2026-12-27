import { Router } from 'express';
import { requireAuth, optionalAuth, requireRole } from '../middlewares/auth.js';
import { authLimiter } from '../middlewares/rateLimit.js';
import * as authRaw from '../controllers/authController.js';
import * as matchRaw from '../controllers/matchController.js';
import * as adminRaw from '../controllers/adminController.js';

// Express 4 does not forward rejected promises from async handlers to the error
// middleware, so a thrown HttpError/ZodError would hang the request. Wrap them.
const wrapAll = (mod) =>
  Object.fromEntries(
    Object.entries(mod).map(([name, fn]) => [
      name,
      typeof fn === 'function' ? (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next) : fn,
    ]),
  );
const auth = wrapAll(authRaw);
const match = wrapAll(matchRaw);
const admin = wrapAll(adminRaw);

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));

router.post('/auth/signup', authLimiter, auth.signup);
router.post('/auth/login', authLimiter, auth.login);
router.get('/auth/me', requireAuth, auth.me);

router.get('/matches', match.listMatches);
router.get('/matches/:id/balls', match.getBalls);
router.get('/matches/:id/scoreboard', match.getScoreboard);
router.get('/matches/:id/predictions/state', optionalAuth, match.getPredictionState);
router.post('/matches/:id/predictions', requireAuth, match.placePrediction);
router.get('/matches/:id/leaderboard', optionalAuth, match.getLeaderboard);
router.get('/matches/:id/chat', match.getChat);
router.post('/matches/:id/chat', requireAuth, match.postChat);
router.post('/matches/:id/ask', match.ask);
router.post('/matches/:id/simulate', requireAuth, requireRole('admin'), match.simulate);

router.get('/admin/status', requireAuth, requireRole('admin'), admin.status);

export default router;
