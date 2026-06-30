import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../lib/api';

interface VerifyData {
  lot: { id: string; productType: string; processingDate: string };
  ranch: { name: string; location: string; certificationStatus: string };
  soilVerification: {
    organicMatterPct: number;
    testDate: string;
    verifiedBy: string;
    verificationId: string | null;
  } | null;
  checkinTimeline: Array<{ date: string; photoUrl: string | null }>;
  nutrientVerification: {
    omega3Mg: number | null;
    omega6Mg: number | null;
    vitaminEMg: number | null;
    ironMg: number | null;
    b12Mcg: number | null;
    zincMg: number | null;
    heavyMetalsClear: boolean;
    testDate: string;
    verifiedBy: string;
    verificationId: string | null;
  } | null;
}

const CONVENTIONAL_OMEGA_RATIO = 7.0;

export default function VerifyPage() {
  const { lotId } = useParams<{ lotId: string }>();
  const [data, setData] = useState<VerifyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!lotId) return;
    api.get<VerifyData>(`/verify/${lotId}`)
      .then(setData)
      .catch(() => setError('This lot could not be found. Please check the QR code.'))
      .finally(() => setLoading(false));
  }, [lotId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-green-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
        <p className="text-gray-500 text-sm">{error || 'Lot not found'}</p>
      </div>
    );
  }

  const omegaRatio = data.nutrientVerification?.omega6Mg && data.nutrientVerification.omega3Mg
    ? (data.nutrientVerification.omega6Mg / data.nutrientVerification.omega3Mg).toFixed(1)
    : null;

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      {/* Identity strip */}
      <div className="bg-white border-b border-gray-100 px-6 py-5">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-widest font-medium">EverSoil</p>
            <h1 className="text-lg font-semibold text-gray-900">Certified Regenerative</h1>
          </div>
          <span className="text-xs px-3 py-1 rounded-full bg-green-100 text-green-800 font-medium">
            {data.ranch.certificationStatus}
          </span>
        </div>
        <p className="max-w-lg mx-auto text-xs text-gray-400 mt-1">Lot #{data.lot.id}</p>
      </div>

      <div className="max-w-lg mx-auto px-6 space-y-5 mt-6">
        {/* Ranch identity */}
        <div className="bg-white rounded-xl p-5 border border-gray-100">
          <h2 className="font-semibold text-gray-900">{data.ranch.name}</h2>
          <p className="text-sm text-gray-500 mt-0.5">{data.ranch.location}</p>
          <div className="mt-3 flex gap-4 text-sm text-gray-600">
            <span>{data.lot.productType}</span>
            <span>·</span>
            <span>Processed {new Date(data.lot.processingDate).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Soil verification */}
        {data.soilVerification && (
          <div className="bg-white rounded-xl p-5 border border-gray-100">
            <div className="flex items-start justify-between mb-3">
              <h3 className="font-medium text-gray-900">Soil health</h3>
              <VerifiedBadge label={data.soilVerification.verifiedBy} date={data.soilVerification.testDate} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold text-green-700">{data.soilVerification.organicMatterPct}%</span>
              <span className="text-sm text-gray-500">organic matter</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              Annual lab test · {new Date(data.soilVerification.testDate).toLocaleDateString()}
            </p>

            {/* Quarterly check-in photo timeline */}
            {data.checkinTimeline.length > 0 && (
              <div className="mt-4">
                <p className="text-xs text-gray-400 mb-2 uppercase tracking-wide">Active management between tests</p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {data.checkinTimeline.map((c, i) => (
                    <div key={i} className="flex-shrink-0 w-20">
                      {c.photoUrl
                        ? <img src={c.photoUrl} alt="" className="w-20 h-20 object-cover rounded-lg" />
                        : <div className="w-20 h-20 bg-gray-100 rounded-lg" />
                      }
                      <p className="text-xs text-gray-400 mt-1 text-center">
                        {new Date(c.date).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Nutrient verification */}
        {data.nutrientVerification && (
          <div className="bg-white rounded-xl p-5 border border-gray-100">
            <div className="flex items-start justify-between mb-3">
              <h3 className="font-medium text-gray-900">Nutrient profile — this lot</h3>
              <VerifiedBadge label={data.nutrientVerification.verifiedBy} date={data.nutrientVerification.testDate} />
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              {data.nutrientVerification.omega3Mg && (
                <NutrientStat label="Omega-3" value={`${data.nutrientVerification.omega3Mg} mg`} />
              )}
              {omegaRatio && (
                <NutrientStat label="ω-6:ω-3 ratio" value={`${omegaRatio}:1`} highlight />
              )}
              {data.nutrientVerification.vitaminEMg && (
                <NutrientStat label="Vitamin E" value={`${data.nutrientVerification.vitaminEMg} mg`} />
              )}
              {data.nutrientVerification.b12Mcg && (
                <NutrientStat label="Vitamin B12" value={`${data.nutrientVerification.b12Mcg} µg`} />
              )}
              {data.nutrientVerification.ironMg && (
                <NutrientStat label="Iron" value={`${data.nutrientVerification.ironMg} mg`} />
              )}
              {data.nutrientVerification.zincMg && (
                <NutrientStat label="Zinc" value={`${data.nutrientVerification.zincMg} mg`} />
              )}
            </div>

            <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 ${data.nutrientVerification.heavyMetalsClear ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
              <span>{data.nutrientVerification.heavyMetalsClear ? '✓' : '!'}</span>
              <span>{data.nutrientVerification.heavyMetalsClear ? 'Heavy metals panel: below detection limits' : 'Heavy metals: see lab report'}</span>
            </div>

            {/* Context vs. conventional */}
            {omegaRatio && (
              <p className="text-xs text-gray-400 mt-3">
                Conventional beef: ~{CONVENTIONAL_OMEGA_RATIO}:1 omega ratio. This lot: {omegaRatio}:1.
              </p>
            )}
          </div>
        )}

        {/* Verification footer */}
        <div className="text-center text-xs text-gray-400 space-y-1 pt-2">
          <p>Soil verified annually by <span className="text-gray-600">Snaplands LLC</span></p>
          <p>Nutrient content verified by <span className="text-gray-600">Van Vliet Lab, Utah State University</span></p>
          <p className="mt-2">
            <a href="https://eversoil.org" className="text-green-700 underline">eversoil.org</a>
          </p>
        </div>
      </div>
    </div>
  );
}

function VerifiedBadge({ label, date }: { label: string; date: string }) {
  return (
    <div className="text-right">
      <p className="text-xs text-green-700 font-medium">Verified</p>
      <p className="text-xs text-gray-400">{label.split(',')[0]}</p>
      <p className="text-xs text-gray-400">{new Date(date).toLocaleDateString()}</p>
    </div>
  );
}

function NutrientStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="bg-gray-50 rounded-lg p-3">
      <p className="text-xs text-gray-400">{label}</p>
      <p className={`text-base font-semibold mt-0.5 ${highlight ? 'text-green-700' : 'text-gray-900'}`}>{value}</p>
    </div>
  );
}
