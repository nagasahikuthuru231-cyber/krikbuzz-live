import * as authService from '../services/authService.js';
import { signupSchema, loginSchema } from '../validators/schemas.js';

export async function signup(req, res) {
  const body = signupSchema.parse(req.body);
  res.status(201).json(await authService.signup(body));
}

export async function login(req, res) {
  const body = loginSchema.parse(req.body);
  res.json(await authService.login(body));
}

export function me(req, res) {
  res.json({ user: req.user });
}
