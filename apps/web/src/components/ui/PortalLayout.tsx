import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useOfflineSync } from '../../hooks/useOfflineSync';

const nav = [
  { to: '/portal/dashboard', label: 'Dashboard' },
  { to: '/portal/soil/sites', label: 'Soil' },
  { to: '/portal/lots/list', label: 'Lots' },
  { to: '/portal/animals/list', label: 'Animals' },
  { to: '/portal/nutrient-data/history', label: 'Nutrients' },
  { to: '/portal/certification/status', label: 'Certification' },
];

export default function PortalLayout() {
  const { pendingCount, isOnline } = useOfflineSync();
  const navigate = useNavigate();

  function handleLogout() {
    localStorage.removeItem('eversoil_token');
    navigate('/portal/login');
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <span className="font-semibold text-green-800 text-sm tracking-tight">EverSoil</span>
            <nav className="hidden md:flex gap-1">
              {nav.map(({ to, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `px-3 py-1.5 rounded-md text-sm transition-colors ${isActive ? 'bg-green-50 text-green-800 font-medium' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'}`
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            {!isOnline && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">Offline</span>
            )}
            {pendingCount > 0 && isOnline && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">
                {pendingCount} syncing
              </span>
            )}
            <button onClick={handleLogout} className="text-xs text-gray-400 hover:text-gray-600">Sign out</button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
