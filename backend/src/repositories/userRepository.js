import { prisma } from '../config/prisma.js';

const publicFields = { id: true, name: true, email: true, role: true };

export const findById = (id) => prisma.user.findUnique({ where: { id }, select: publicFields });
export const findByEmail = (email) => prisma.user.findUnique({ where: { email } });
export const create = (data) => prisma.user.create({ data, select: publicFields });
