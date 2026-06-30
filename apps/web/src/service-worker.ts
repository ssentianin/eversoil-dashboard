/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { NetworkFirst, CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { Queue } from 'workbox-background-sync';

declare const self: ServiceWorkerGlobalScope;
declare const __WB_MANIFEST: Array<{ url: string; revision: string | null }>;

cleanupOutdatedCaches();
precacheAndRoute(__WB_MANIFEST);

// Navigation fallback — serves the app shell for all portal routes
registerRoute(
  new NavigationRoute(
    new NetworkFirst({ cacheName: 'navigation', networkTimeoutSeconds: 3 }),
    { allowlist: [/^\/portal/, /^\/verify/] },
  ),
);

// API GET requests — stale-while-revalidate for dashboard data
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/') && self.location.origin === url.origin,
  new StaleWhileRevalidate({ cacheName: 'api-cache', plugins: [] }),
  'GET',
);

// Static assets — cache first
registerRoute(
  ({ request }) => ['style', 'script', 'image', 'font'].includes(request.destination),
  new CacheFirst({ cacheName: 'static-assets' }),
);

/**
 * Background Sync Queue for offline check-in uploads.
 * When the rancher submits a check-in while offline:
 *   1. The app stores the data in IndexedDB (offlineDb.ts)
 *   2. It registers a Background Sync event with this tag
 *   3. The browser fires the 'sync' event when connectivity is restored
 *   4. We read from IndexedDB and POST to /api/checkins
 */
const bgSyncQueue = new Queue('checkin-upload', {
  maxRetentionTime: 7 * 24 * 60, // retry for up to 7 days
  onSync: async ({ queue }) => {
    let entry: Awaited<ReturnType<typeof queue.shiftRequest>>;
    while ((entry = await queue.shiftRequest())) {
      try {
        const response = await fetch(entry.request.clone());
        if (!response.ok) {
          console.error('[SW] Check-in upload failed:', response.status);
          await queue.unshiftRequest(entry);
          break;
        }
        // Notify the client the upload succeeded
        const clients = await self.clients.matchAll();
        clients.forEach((client) =>
          client.postMessage({ type: 'CHECKIN_SYNC_SUCCESS', url: entry!.request.url }),
        );
      } catch (err) {
        console.error('[SW] Check-in sync error, will retry:', err);
        await queue.unshiftRequest(entry);
        break;
      }
    }
  },
});

// Intercept POST /api/checkins — if offline, queue for background sync
registerRoute(
  ({ url, request }) =>
    url.pathname === '/api/checkins' && request.method === 'POST' && self.location.origin === url.origin,
  async ({ request }) => {
    try {
      const response = await fetch(request.clone());
      return response;
    } catch {
      await bgSyncQueue.pushRequest({ request });
      return new Response(
        JSON.stringify({ queued: true, message: 'Check-in saved offline — will upload when connected' }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      );
    }
  },
  'POST',
);

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
