import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { getSignedPhotoUrl } from '../services/storage';

export const verifyRouter = Router();

// Public — no auth. This is what the QR code points to.
verifyRouter.get('/:lotId', async (req, res, next) => {
  try {
    const lot = await prisma.lot.findUnique({
      where: { id: req.params.lotId },
      include: {
        ranch: {
          select: {
            name: true,
            location: true,
            certificationStatus: true,
            certificationStart: true,
          },
        },
        animals: {
          include: {
            animal: {
              include: {
                grazingSites: {
                  include: {
                    site: {
                      include: {
                        soilTests: {
                          orderBy: { testDate: 'desc' },
                          take: 1,
                          include: { verificationLog: true },
                        },
                        checkins: {
                          where: { status: 'VERIFIED' },
                          orderBy: { checkinDate: 'desc' },
                          take: 4,
                          include: {
                            photos: { take: 1, select: { s3Key: true, takenAt: true } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        nutrientTests: {
          orderBy: { testDate: 'desc' },
          take: 1,
          include: { verificationLog: true },
        },
      },
    });

    if (!lot) return res.status(404).json({ error: 'Lot not found' });

    // Collect unique sites grazed by all animals in this lot
    const siteMap = new Map<string, (typeof lot.animals)[0]['animal']['grazingSites'][0]['site']>();
    for (const { animal } of lot.animals) {
      for (const { site } of animal.grazingSites) {
        siteMap.set(site.id, site);
      }
    }

    // Latest soil test across all grazed sites
    const allSoilTests = [...siteMap.values()]
      .flatMap((s) => s.soilTests)
      .sort((a, b) => b.testDate.getTime() - a.testDate.getTime());
    const latestSoilTest = allSoilTests[0] ?? null;

    // Recent verified check-in photos for timeline
    const checkinTimeline = await Promise.all(
      [...siteMap.values()]
        .flatMap((s) => s.checkins)
        .sort((a, b) => b.checkinDate.getTime() - a.checkinDate.getTime())
        .slice(0, 4)
        .map(async (c) => ({
          date: c.checkinDate,
          photoUrl: c.photos[0]?.s3Key ? await getSignedPhotoUrl(c.photos[0].s3Key) : null,
        })),
    );

    const nutrientTest = lot.nutrientTests[0] ?? null;

    return res.json({
      lot: {
        id: lot.id,
        productType: lot.productType,
        processingDate: lot.processingDate,
      },
      ranch: lot.ranch,
      soilVerification: latestSoilTest
        ? {
            organicMatterPct: latestSoilTest.organicMatterPct,
            testDate: latestSoilTest.testDate,
            verifiedBy: 'Snaplands LLC',
            verificationId: latestSoilTest.snaplandsVerificationId,
          }
        : null,
      checkinTimeline,
      nutrientVerification: nutrientTest
        ? {
            omega3Mg: nutrientTest.omega3Mg,
            omega6Mg: nutrientTest.omega6Mg,
            vitaminEMg: nutrientTest.vitaminEMg,
            ironMg: nutrientTest.ironMg,
            b12Mcg: nutrientTest.b12Mcg,
            zincMg: nutrientTest.zincMg,
            heavyMetalsClear: nutrientTest.heavyMetalsClear,
            testDate: nutrientTest.testDate,
            verifiedBy: 'Van Vliet Lab, Utah State University',
            verificationId: nutrientTest.vanVlietVerificationId,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});
