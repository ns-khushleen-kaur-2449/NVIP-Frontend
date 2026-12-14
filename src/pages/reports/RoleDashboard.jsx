import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { allowedWidgets } from '@/components/dashboard/widgetRegistry';
import { errorText } from '@/components/admin/userBits';
import { getRoleDashboard } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import VoiceDashboard from '@/components/voice/VoiceDashboard';
import { canViewAssistants } from '@/lib/rbac';

/** The dashboard for the current role: only the widgets its permissions allow. */
export default function RoleDashboard() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getRoleDashboard().then((r) => setData(r.data.widgets || {})).catch((e) => setError(errorText(e, 'Failed to load the dashboard')));
  }, []);

  const widgets = data ? allowedWidgets(can, undefined, data) : [];

  return (
    <div className="space-y-6" data-testid="role-dashboard">
      {/* The header's active "Dashboard" tab and account menu already name the page and the user: title for screen
          readers only. */}
      <h1 className="sr-only">Dashboard</h1>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data && !error && <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>}
      {data && widgets.map((widget) => <div key={widget.id} data-testid={`widget-${widget.id}`}>{widget.render(data[widget.group])}</div>)}
      {/* Voice call stats: only for roles that may view assistants (the endpoint answers 403 otherwise). */}
      {canViewAssistants(user) && (
        <section aria-label="Voice agent activity" data-testid="voice-dashboard-section">
          <VoiceDashboard embedded onNavigate={(tab) => navigate(`/voice_agent?tab=${tab}`)} />
        </section>
      )}
    </div>
  );
}
