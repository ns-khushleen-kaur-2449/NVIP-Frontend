import { Navigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { TopBar } from '@/components/layout/TopBar';
import { ExecSidebar } from '@/components/layout/ExecSidebar';
import { WorkspaceHeader } from '@/components/layout/WorkspaceHeader';

/** Full-screen placeholder while the session is being read. */
export function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-muted-foreground">Loading...</div>
    </div>
  );
}

/**
 * The signed-in check every shell shares: a loading screen while the session is read, /login without one, else
 * null (go ahead). A plain function, not a component, so a shell can run its own hooks before deciding.
 */
export function authGate({ user, token, loading }) {
  if (loading) return <LoadingScreen />;
  if (!user && !token) return <Navigate to="/login" replace />;
  return null;
}

/** The older executive pages: TopBar above, ExecSidebar beside the page. */
export function ExecAppShell({ children }) {
  const gate = authGate(useAuth());
  if (gate) return gate;

  return (
    <div className="app-shell">
      <TopBar />
      <div className="flex h-[calc(100vh-56px)] flex-col bg-background md:flex-row">
        <div className="shrink-0 p-3 max-md:pb-0">
          <ExecSidebar />
        </div>
        <div className="min-w-0 flex-1 overflow-auto">
          <div className="page-content">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The main workspace shell: <WorkspaceHeader /> above the page. Used by Voice Agent and Report Agent alike so
 * following a link between them does not swap the chrome out from under the user.
 */
export function SidebarShell({ children }) {
  const gate = authGate(useAuth());
  if (gate) return gate;

  return (
    <div className="app-shell bg-background">
      <WorkspaceHeader />
      <div className="page-content">
        {children}
      </div>
    </div>
  );
}
