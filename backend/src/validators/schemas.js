import { z } from 'zod';

const sinceParam = z.preprocess(
  (v) => (v === undefined || v === '' ? 0 : Number(v)),
  z.number().int().min(0),
);

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(190),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().trim().min(1).max(60),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export const matchIdParam = z.object({ id: z.string().min(1).max(64) });
export const ballsQuerySchema = z.object({ since: sinceParam });

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(20),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

export const chatSchema = z.object({ text: z.string().trim().min(1).max(280) });
export const chatQuerySchema = z.object({ after: z.string().min(1).max(64).optional() });
export const askSchema = z.object({ question: z.string().trim().min(3).max(300) });
export const simulateSchema = z.object({ action: z.enum(['start', 'stop']) });
