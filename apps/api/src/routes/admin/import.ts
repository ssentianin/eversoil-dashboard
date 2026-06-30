import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireAdmin, AuthRequest } from '../../middleware/auth';
import { parseSnaplandsCSV, parseVanVlietCSV } from '../../services/csvParser';
import { hashFile } from '../../services/storage';

export const adminImportRouter = Router();
adminImportRouter.use(requireAuth, requireAdmin);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// POST /api/admin/import/soil — import Snaplands annual soil test CSV
adminImportRouter.post('/soil', upload.single('file'), async (req: AuthRequest, res, next) => {
  try {
    const { ranchId } = z.object({ ranchId: z.string().cuid() }).parse(req.body);
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { rows, fileHash, rowCount } = parseSnaplandsCSV(req.file.buffer);

    // Validate all site names exist for this ranch before committing anything
    const siteNames = [...new Set(rows.map((r) => r.site_name))];
    const sites = await prisma.monitoringSite.findMany({
      where: { ranchId, name: { in: siteNames } },
    });
    const siteMap = new Map(sites.map((s) => [s.name, s.id]));
    const missing = siteNames.filter((n) => !siteMap.has(n));
    if (missing.length > 0) {
      return res.status(422).json({
        error: `Site names not found for this ranch: ${missing.join(', ')}. Create them in the admin panel first.`,
      });
    }

    // Check for duplicate snaplands IDs (idempotent import)
    const existingIds = new Set(
      (
        await prisma.soilTest.findMany({
          where: { snaplandsVerificationId: { in: rows.map((r) => r.snaplands_sample_id) } },
          select: { snaplandsVerificationId: true },
        })
      ).map((r) => r.snaplandsVerificationId),
    );

    const newRows = rows.filter((r) => !existingIds.has(r.snaplands_sample_id));
    if (newRows.length === 0) {
      return res.json({ imported: 0, skipped: rowCount, message: 'All rows already imported (idempotent)' });
    }

    // Import in a transaction
    const imported = await prisma.$transaction(async (tx) => {
      let count = 0;
      for (const row of newRows) {
        const soilTest = await tx.soilTest.create({
          data: {
            siteId: siteMap.get(row.site_name)!,
            testDate: new Date(row.test_date),
            organicMatterPct: parseFloat(row.organic_matter_pct),
            waterInfiltrationRate: row.water_infiltration_rate ? parseFloat(row.water_infiltration_rate) : null,
            ph: row.ph ? parseFloat(row.ph) : null,
            cationExchangeCapacity: row.cec ? parseFloat(row.cec) : null,
            nitrogenPpm: row.nitrogen_ppm ? parseFloat(row.nitrogen_ppm) : null,
            phosphorusPpm: row.phosphorus_ppm ? parseFloat(row.phosphorus_ppm) : null,
            potassiumPpm: row.potassium_ppm ? parseFloat(row.potassium_ppm) : null,
            snaplandsVerificationId: row.snaplands_sample_id,
            dataSource: 'CSV_IMPORT',
          },
        });
        await tx.verificationLog.create({
          data: {
            soilTestId: soilTest.id,
            sourceSystem: 'Snaplands',
            ingestionMethod: 'CSV_IMPORT',
            ingestedBy: req.user!.id,
            rawFileHash: fileHash,
            originalFilename: req.file!.originalname,
            status: 'VERIFIED',
          },
        });
        count++;
      }
      return count;
    });

    return res.json({ imported, skipped: rowCount - imported, fileHash });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/import/nutrient — import Van Vliet nutrient test CSV
adminImportRouter.post('/nutrient', upload.single('file'), async (req: AuthRequest, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { rows, fileHash, rowCount } = parseVanVlietCSV(req.file.buffer);

    const existingIds = new Set(
      (
        await prisma.nutrientTest.findMany({
          where: { vanVlietVerificationId: { in: rows.map((r) => r.sample_id) } },
          select: { vanVlietVerificationId: true },
        })
      ).map((r) => r.vanVlietVerificationId),
    );

    const newRows = rows.filter((r) => !existingIds.has(r.sample_id));

    const lotIds = [...new Set(newRows.map((r) => r.lot_id))];
    const lots = await prisma.lot.findMany({ where: { id: { in: lotIds } }, select: { id: true } });
    const validLotIds = new Set(lots.map((l) => l.id));
    const missingLots = lotIds.filter((id) => !validLotIds.has(id));
    if (missingLots.length > 0) {
      return res.status(422).json({ error: `Lot IDs not found: ${missingLots.join(', ')}` });
    }

    const imported = await prisma.$transaction(async (tx) => {
      let count = 0;
      for (const row of newRows) {
        const nutrientTest = await tx.nutrientTest.create({
          data: {
            lotId: row.lot_id,
            testDate: new Date(row.test_date),
            omega3Mg: parseFloat(row.omega3_mg),
            omega6Mg: parseFloat(row.omega6_mg),
            vitaminEMg: row.vitamin_e_mg ? parseFloat(row.vitamin_e_mg) : null,
            ironMg: row.iron_mg ? parseFloat(row.iron_mg) : null,
            b12Mcg: row.b12_mcg ? parseFloat(row.b12_mcg) : null,
            zincMg: row.zinc_mg ? parseFloat(row.zinc_mg) : null,
            cla: row.cla ? parseFloat(row.cla) : null,
            cadmiumPpm: row.cadmium_ppm ? parseFloat(row.cadmium_ppm) : null,
            leadPpm: row.lead_ppm ? parseFloat(row.lead_ppm) : null,
            arsenicPpm: row.arsenic_ppm ? parseFloat(row.arsenic_ppm) : null,
            nickelPpm: row.nickel_ppm ? parseFloat(row.nickel_ppm) : null,
            heavyMetalsClear: row.heavy_metals_clear.toLowerCase() === 'true' || row.heavy_metals_clear === '1',
            vanVlietVerificationId: row.sample_id,
            dataSource: 'CSV_IMPORT',
          },
        });
        await tx.verificationLog.create({
          data: {
            nutrientTestId: nutrientTest.id,
            sourceSystem: 'VanVlietLab',
            ingestionMethod: 'CSV_IMPORT',
            ingestedBy: req.user!.id,
            rawFileHash: fileHash,
            originalFilename: req.file!.originalname,
            status: 'VERIFIED',
          },
        });
        count++;
      }
      return count;
    });

    return res.json({ imported, skipped: rowCount - imported, fileHash });
  } catch (err) {
    next(err);
  }
});
