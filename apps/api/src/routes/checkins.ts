import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { uploadPhoto, getSignedPhotoUrl } from '../services/storage';
import { config } from '../config';

export const checkinsRouter = Router();
checkinsRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_PHOTO_SIZE_MB * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/heic', 'image/heif'].includes(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, HEIC photos are accepted'));
    }
    cb(null, true);
  },
});

const newCheckinSchema = z.object({
  siteId: z.string().cuid(),
  checkinDate: z.string().datetime(),
  notes: z.string().max(2000).optional(),
  photoMeta: z
    .string()
    .transform((s) => JSON.parse(s) as Array<{ lat?: number; lng?: number; takenAt?: string }>)
    .optional(),
});

// POST /api/checkins — rancher submits a new check-in with photos
checkinsRouter.post('/', upload.array('photos'), async (req: AuthRequest, res, next) => {
  try {
    const body = newCheckinSchema.parse(req.body);
    const files = req.files as Express.Multer.File[];

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'At least one photo is required' });
    }

    // Verify site belongs to a ranch the user has access to
    const site = await prisma.monitoringSite.findUnique({ where: { id: body.siteId } });
    if (!site) return res.status(404).json({ error: 'Site not found' });
    if (req.user!.role !== 'ADMIN' && !req.user!.ranchIds.includes(site.ranchId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const checkin = await prisma.siteCheckin.create({
      data: {
        siteId: body.siteId,
        submittedBy: req.user!.id,
        checkinDate: new Date(body.checkinDate),
        notes: body.notes,
        status: 'SUBMITTED',
      },
    });

    // Upload all photos to S3 in parallel
    const photoMeta = body.photoMeta ?? [];
    const photoRecords = await Promise.all(
      files.map(async (file, i) => {
        const { s3Key, s3Url, fileHash, fileSizeBytes } = await uploadPhoto(
          file.buffer,
          file.mimetype,
          checkin.id,
          file.originalname,
        );
        const meta = photoMeta[i];
        return {
          checkinId: checkin.id,
          s3Key,
          s3Url,
          lat: meta?.lat ?? null,
          lng: meta?.lng ?? null,
          takenAt: meta?.takenAt ? new Date(meta.takenAt) : null,
          fileHash,
          fileSizeBytes,
          mimeType: 'image/jpeg',
        };
      }),
    );

    await prisma.checkinPhoto.createMany({ data: photoRecords });

    return res.status(201).json({ checkinId: checkin.id, photoCount: photoRecords.length });
  } catch (err) {
    next(err);
  }
});

// GET /api/checkins?siteId=&status=
checkinsRouter.get('/', async (req: AuthRequest, res, next) => {
  try {
    const { siteId, status, page = '1', limit = '20' } = req.query as Record<string, string>;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where: Record<string, unknown> = {};
    if (siteId) where.siteId = siteId;
    if (status) where.status = status;

    // Ranchers only see their own ranch's sites
    if (req.user!.role !== 'ADMIN') {
      where.site = { ranchId: { in: req.user!.ranchIds } };
    }

    const [checkins, total] = await Promise.all([
      prisma.siteCheckin.findMany({
        where,
        include: {
          site: { select: { name: true, ranchId: true } },
          photos: { select: { id: true, s3Key: true, lat: true, lng: true, takenAt: true } },
          user: { select: { name: true } },
        },
        orderBy: { submittedAt: 'desc' },
        skip,
        take: parseInt(limit),
      }),
      prisma.siteCheckin.count({ where }),
    ]);

    // Sign photo URLs
    const withUrls = await Promise.all(
      checkins.map(async (c) => ({
        ...c,
        photos: await Promise.all(
          c.photos.map(async (p) => ({
            ...p,
            url: await getSignedPhotoUrl(p.s3Key),
          })),
        ),
      })),
    );

    return res.json({ checkins: withUrls, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
});

// GET /api/checkins/:id
checkinsRouter.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const checkin = await prisma.siteCheckin.findUnique({
      where: { id: req.params.id },
      include: {
        site: { select: { name: true, ranchId: true, lat: true, lng: true } },
        photos: true,
        user: { select: { name: true, email: true } },
      },
    });

    if (!checkin) return res.status(404).json({ error: 'Check-in not found' });
    if (req.user!.role !== 'ADMIN' && !req.user!.ranchIds.includes(checkin.site.ranchId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const photos = await Promise.all(
      checkin.photos.map(async (p) => ({ ...p, url: await getSignedPhotoUrl(p.s3Key) })),
    );

    return res.json({ ...checkin, photos });
  } catch (err) {
    next(err);
  }
});
