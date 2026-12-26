import bcrypt from 'bcryptjs';
import * as userRepo from '../repositories/userRepository.js';
import { signToken } from '../middlewares/auth.js';
import { HttpError } from '../utils/httpError.js';

export async function signup({ email, password, name }) {
  if (await userRepo.findByEmail(email)) throw new HttpError(409, 'Email already registered');
  const passwordHash = await bcrypt.hash(password, 12);
  // Role is always "fan" here. The request body cannot elevate a user.
  const user = await userRepo.create({ email, name, passwordHash, role: 'fan' });
  return { token: signToken(user), user };
}

export async function login({ email, password }) {
  const row = await userRepo.findByEmail(email);
  const ok = row && (await bcrypt.compare(password, row.passwordHash));
  if (!ok) throw new HttpError(401, 'Invalid email or password');
  const user = { id: row.id, name: row.name, email: row.email, role: row.role };
  return { token: signToken(user), user };
}
