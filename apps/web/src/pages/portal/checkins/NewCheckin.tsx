import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { submitCheckin } from '../../../hooks/useOfflineSync';
import { useOnlineStatus } from '../../../hooks/useOfflineSync';

interface Site { id: string; name: string; ranchId: string; }

export default function NewCheckin() {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const [siteId, setSiteId] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<Array<{ file: File; preview: string; lat?: number; lng?: number; takenAt?: string }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ queued?: boolean; checkinId?: string } | null>(null);
  const [error, setError] = useState('');

  const { data: sites } = useQuery<Site[]>({
    queryKey: ['sites'],
    queryFn: () => api.get('/soil/sites'),
  });

  const handleFiles = useCallback(async (files: FileList) => {
    const added: typeof photos = [];
    for (const file of Array.from(files)) {
      const preview = URL.createObjectURL(file);
      let lat: number | undefined, lng: number | undefined, takenAt: string | undefined;
      try {
        const pos = await new Promise<GeolocationPosition>((res, rej) =>
          navigator.geolocation.getCurrentPosition(res, rej, { timeout: 5000 }),
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
        takenAt = new Date().toISOString();
      } catch { /* GPS unavailable — that's fine, not blocking */ }
      added.push({ file, preview, lat, lng, takenAt });
    }
    setPhotos((p) => [...p, ...added]);
  }, []);

  const removePhoto = (i: number) => {
    setPhotos((p) => p.filter((_, idx) => idx !== i));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteId) { setError('Select a monitoring site'); return; }
    if (photos.length === 0) { setError('Add at least one photo'); return; }
    setSubmitting(true);
    setError('');
    try {
      const res = await submitCheckin({
        siteId,
        checkinDate: new Date().toISOString(),
        notes: notes || undefined,
        photos: photos.map(({ file, lat, lng, takenAt }) => ({ file, lat, lng, takenAt })),
      });
      setResult(res);
      if (!res.queued) {
        setTimeout(() => navigate('/portal/soil/checkins/history'), 1500);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (result?.queued) {
    return (
      <div className="max-w-lg mx-auto mt-16 text-center p-8 bg-amber-50 rounded-xl border border-amber-200">
        <div className="text-4xl mb-4">📶</div>
        <h2 className="text-xl font-semibold text-amber-900 mb-2">Saved offline</h2>
        <p className="text-amber-700 text-sm">Your check-in and photos are stored on this device. They'll upload automatically when you reconnect.</p>
      </div>
    );
  }

  if (result?.checkinId) {
    return (
      <div className="max-w-lg mx-auto mt-16 text-center p-8 bg-green-50 rounded-xl border border-green-200">
        <div className="text-4xl mb-4">✅</div>
        <h2 className="text-xl font-semibold text-green-900 mb-2">Check-in submitted</h2>
        <p className="text-green-700 text-sm">Sent to Snaplands for verification. Redirecting…</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      <div className="flex items-center gap-3 mb-6">
        <h1 className="text-2xl font-semibold">Submit site check-in</h1>
        {!isOnline && (
          <span className="text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-800 font-medium">
            Offline — will sync when connected
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Monitoring site</label>
          <select
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
          >
            <option value="">Select a site…</option>
            {sites?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Photos</label>
          <div
            className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:border-green-400 transition-colors"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); }}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              capture="environment"
              className="hidden"
              onChange={(e) => e.target.files && handleFiles(e.target.files)}
            />
            <p className="text-sm text-gray-500">Tap to take photos or choose from library</p>
            <p className="text-xs text-gray-400 mt-1">GPS coordinates will be captured automatically</p>
          </div>

          {photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2 mt-3">
              {photos.map((p, i) => (
                <div key={i} className="relative aspect-square">
                  <img src={p.preview} alt="" className="w-full h-full object-cover rounded-lg" />
                  {p.lat && (
                    <span className="absolute bottom-1 left-1 text-xs bg-black/60 text-white px-1 rounded">
                      GPS ✓
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Observations (optional)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            placeholder="Describe what you observed — pasture condition, grazing evidence, water sources, any concerns…"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 resize-none"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-green-700 text-white py-3 rounded-lg font-medium text-sm hover:bg-green-800 disabled:opacity-50 transition-colors"
        >
          {submitting ? 'Submitting…' : isOnline ? 'Submit check-in' : 'Save offline'}
        </button>
      </form>
    </div>
  );
}
