import { lazy, Suspense, useSyncExternalStore } from 'react';
import { AuthProvider, NoSession } from './backend/Auth.jsx';
import { useAuth } from './backend/authContext.js';
import { Boundary, AppTrouble } from './backend/ui.jsx';
import FilLoading from './components/FilLoading.jsx';
import { ADDRESS } from './backend/address.js';
import ConnectAgent, { connectRoute } from './backend/ConnectAgent.jsx';

const Workspace = lazy(() => import('./backend/Workspace.jsx'));

// A screen opened or moved on in the studio says so with ADDRESS (address.js).
const subscribe = (cb) => {
  for (const e of ['hashchange', 'popstate', ADDRESS])
    window.addEventListener(e, cb);
  return () => {
    for (const e of ['hashchange', 'popstate', ADDRESS])
      window.removeEventListener(e, cb);
  };
};

function Router() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const { user, loading, error } = useAuth();
  if (loading) return <FilLoading />;
  if (!user) return <NoSession error={error} />;
  // An app asking to connect over MCP (server/mcpAuth.js).
  const connect = connectRoute(hash);
  if (connect) return <ConnectAgent request={connect} />;
  return <Workspace route={hash.replace('#', '') || 'studio'} />;
}

export default function App() {
  // Windows keep their own failures (ui.jsx); anything else that fails to
  // draw shows Reload here rather than a blank page.
  return (
    <Boundary name="the app" fallback={(error) => <AppTrouble error={error} />}>
      <AuthProvider>
        <Suspense fallback={<FilLoading />}>
          <Router />
        </Suspense>
      </AuthProvider>
    </Boundary>
  );
}
