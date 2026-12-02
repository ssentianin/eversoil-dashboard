import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useOfflineSync } from '../../hooks/useOfflineSync';

interface DashboardData {
  ranch: { name: string; location: string; certificationStatus: string; certificationStart: string };
  latestSoilTest: { organicMatterPct: number; testDate: string; priorYearPct: number | null; priorYear: string | null; scope: string } | null;
  latestNutrientTest: { omega3Mg: number; omega6Mg: number; testDate: string; product: string; lab: string; sampleId: string } | null;
  totalLotsThisYear: number;
  renewalDate: string | null;
  checkinsDue: number;
  recentCheckins: Array<{ id: string; siteName: string; status: string; submittedAt: string }>;
  recentLots: Array<{ id: string; productType: string; processingDate: string }>;
  dataSyncStatus: { soilLastImport: string | null; nutrientLastImport: string | null };
}

const DEMO_DATA: DashboardData = {
  ranch: { name: "Carter Ranch", location: "Big Horn Mountains, WY - 27,000 acres (7,000 deeded, 20,000 leased)", certificationStatus: "ACTIVE", certificationStart: "2024-01-01" },
  // Real series (RC, Nov 24 2026): 1.1% baseline -> 2.26% (2020) -> 5.0% (2024), 566 irrigated acres. Display only.
  latestSoilTest: { organicMatterPct: 5.0, testDate: "2024", priorYearPct: 2.26, priorYear: "2020", scope: "566 irrigated acres" },
  // Real result, display only (not supplier-fed; see README > Chain of data custody). Edacious sample AQHUQ, Carter ribeye, raw, fat cap on, per 100 g.
  latestNutrientTest: { omega3Mg: 147.4, omega6Mg: 239.9, testDate: "2026-11-05T12:00:00", product: "Ribeye", lab: "Edacious", sampleId: "AQHUQ" },
  totalLotsThisYear: 8,
  renewalDate: "2026-12-31",
  checkinsDue: 2,
  recentCheckins: [
    { id: "ci-001", siteName: "North Pasture — Site A", status: "VERIFIED", submittedAt: "2024-06-01T10:00:00Z" },
    { id: "ci-002", siteName: "River Bottom — Site C", status: "SUBMITTED", submittedAt: "2024-06-15T14:30:00Z" },
    { id: "ci-003", siteName: "South Ridge — Site B", status: "VERIFIED", submittedAt: "2024-05-20T09:15:00Z" },
  ],
  recentLots: [
    { id: "lot-20240601", productType: "Ground Beef", processingDate: "2024-06-01" },
    { id: "lot-20240515", productType: "Strip Steak", processingDate: "2024-05-15" },
    { id: "lot-20240420", productType: "Ground Beef", processingDate: "2024-04-20" },
  ],
  dataSyncStatus: { soilLastImport: "2024-06-01T08:00:00Z", nutrientLastImport: "2024-06-01T08:00:00Z" },
};

export default function Dashboard() {
  const { pendingCount, isOnline, syncing } = useOfflineSync();

  // Demo mode: use sample data until the API backend is connected
  const data = DEMO_DATA;
  const isLoading = false;

  const omegaRatio = data.latestNutrientTest
    ? (data.latestNutrientTest.omega6Mg / data.latestNutrientTest.omega3Mg).toFixed(2)
    : null;

  const omTrend = data.latestSoilTest?.priorYearPct != null
    ? data.latestSoilTest.organicMatterPct - data.latestSoilTest.priorYearPct
    : null;

  const daysToRenewal = data.renewalDate
    ? Math.ceil((new Date(data.renewalDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      {/* Offline / sync status banner */}
      {(!isOnline || pendingCount > 0) && (
        <div className={`rounded-lg px-4 py-3 text-sm flex items-center gap-3 ${!isOnline ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-blue-50 text-blue-800 border border-blue-200'}`}>
          <span>{!isOnline ? '📶 Offline mode' : syncing ? '⬆ Syncing…' : `⬆ ${pendingCount} check-in${pendingCount !== 1 ? 's' : ''} pending upload`}</span>
        </div>
      )}

      {/* Check-in due banner */}
      {data.checkinsDue > 0 && (
        <div className="rounded-lg px-4 py-3 bg-yellow-50 border border-yellow-200 flex items-center justify-between">
          <p className="text-sm text-yellow-800 font-medium">
            {data.checkinsDue} site check-in{data.checkinsDue !== 1 ? 's' : ''} due soon
          </p>
          <Link to="/portal/soil/checkins/new" className="text-sm text-yellow-700 underline">Submit now →</Link>
        </div>
      )}

      {/* Top band */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{data.ranch.name}</h1>
          <p className="text-sm text-gray-500">{data.ranch.location}</p>
        </div>
        <div className="text-right">
          <span className={`text-xs px-3 py-1 rounded-full font-medium ${data.ranch.certificationStatus === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
            {data.ranch.certificationStatus}
          </span>
          {daysToRenewal !== null && (
            <p className="text-xs text-gray-400 mt-1">Renewal in {daysToRenewal} days</p>
          )}
        </div>
      </div>

      {/* Stat row */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard
          label="Soil organic matter"
          value={data.latestSoilTest ? `${data.latestSoilTest.organicMatterPct}%` : '—'}
          trend={omTrend != null ? `${omTrend >= 0 ? '+' : ''}${omTrend.toFixed(2)} points since ${data.latestSoilTest?.priorYear} (${data.latestSoilTest?.priorYearPct}%)` : undefined}
          trendPositive={omTrend != null && omTrend >= 0}
          sub={data.latestSoilTest ? `${data.latestSoilTest.testDate} test, ${data.latestSoilTest.scope}` : 'No test on file'}
          href="/portal/soil/history"
        />
        <StatCard
          label="Omega-6:3 ratio"
          value={omegaRatio ? `${omegaRatio}:1` : '—'}
          sub={data.latestNutrientTest ? `${data.latestNutrientTest.product}, ${data.latestNutrientTest.lab} sample ${data.latestNutrientTest.sampleId}, results ${new Date(data.latestNutrientTest.testDate).toLocaleDateString()} (lower is better)` : 'No test on file'}
          href="/portal/nutrient-data/history"
        />
        <StatCard
          label="Lots certified this year"
          value={String(data.totalLotsThisYear)}
          href="/portal/lots/list"
        />
      </div>

      {/* Two-column body */}
      <div className="grid grid-cols-2 gap-6">
        <section className="bg-white rounded-xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-medium text-gray-900">Recent check-ins</h2>
            <Link to="/portal/soil/checkins/history" className="text-xs text-green-700">View all</Link>
          </div>
          <div className="space-y-3">
            {data.recentCheckins.length === 0 && <p className="text-sm text-gray-400">No check-ins yet</p>}
            {data.recentCheckins.map((c) => (
              <Link key={c.id} to={`/portal/soil/checkins/history`} className="flex items-center justify-between hover:bg-gray-50 -mx-2 px-2 py-1.5 rounded-lg">
                <div>
                  <p className="text-sm text-gray-900">{c.siteName}</p>
                  <p className="text-xs text-gray-400">{new Date(c.submittedAt).toLocaleDateString()}</p>
                </div>
                <StatusPill status={c.status} />
              </Link>
            ))}
          </div>
          <Link to="/portal/soil/checkins/new" className="mt-4 block w-full text-center text-sm py-2 rounded-lg border border-green-600 text-green-700 hover:bg-green-50 transition-colors">
            + New check-in
          </Link>
        </section>

        <section className="bg-white rounded-xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-medium text-gray-900">Recent lots</h2>
            <Link to="/portal/lots/list" className="text-xs text-green-700">View all</Link>
          </div>
          <div className="space-y-3">
            {data.recentLots.length === 0 && <p className="text-sm text-gray-400">No lots recorded</p>}
            {data.recentLots.map((l) => (
              <Link key={l.id} to={`/portal/lots/${l.id}`} className="flex items-center justify-between hover:bg-gray-50 -mx-2 px-2 py-1.5 rounded-lg">
                <div>
                  <p className="text-sm text-gray-900">{l.productType}</p>
                  <p className="text-xs text-gray-400">{new Date(l.processingDate).toLocaleDateString()}</p>
                </div>
                <span className="text-xs text-gray-400 font-mono">{l.id.slice(-6)}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Sync status footer */}
      <div className="flex gap-6 text-xs text-gray-400 pt-2">
        <span>Soil data: {data.dataSyncStatus.soilLastImport ? `CSV imported ${new Date(data.dataSyncStatus.soilLastImport).toLocaleDateString()}` : 'Not yet imported'}</span>
        <span>Nutrient data: {data.dataSyncStatus.nutrientLastImport ? `CSV imported ${new Date(data.dataSyncStatus.nutrientLastImport).toLocaleDateString()}` : 'Not yet imported'}</span>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, trend, trendPositive, href }: {
  label: string; value: string; sub?: string; trend?: string; trendPositive?: boolean; href: string;
}) {
  return (
    <Link to={href} className="bg-white rounded-xl border border-gray-100 p-5 hover:border-green-200 transition-colors block">
      <p className="text-xs text-gray-400 uppercase tracking-wide font-medium">{label}</p>
      <p className="text-3xl font-semibold text-gray-900 mt-1">{value}</p>
      {trend && <p className={`text-xs mt-1 font-medium ${trendPositive ? 'text-green-600' : 'text-red-500'}`}>{trend}</p>}
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </Link>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    SUBMITTED: 'bg-yellow-100 text-yellow-700',
    VERIFIED: 'bg-green-100 text-green-700',
    REJECTED: 'bg-red-100 text-red-700',
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${map[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {status.toLowerCase()}
    </span>
  );
}
