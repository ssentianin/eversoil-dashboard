import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { prisma } from '../lib/prisma';

export interface AuthRequest extends Request {
  user?: { id: string; role: string; ranchIds: string[] };
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = jwt.verify(token, config.JWT_SECRET) as { sub: string };
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: { ranches: { select: { ranchId: true } } },
    });
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    req.user = {
      id: user.id,
      role: user.role,
      ranchIds: user.ranches.map((r) => r.ranchId),
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
  next();
}

export function requireRanchAccess(ranchIdParam = 'ranchId') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const ranchId = req.params[ranchIdParam] ?? req.body?.ranchId ?? req.query?.ranchId;
    if (req.user?.role === 'ADMIN') return next();
    if (!ranchId || !req.user?.ranchIds.includes(ranchId as string)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
