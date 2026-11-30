import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarPlus, LayoutDashboard, Loader2, PhoneCall } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { allowedWidgets } from '@/components/dashboard/widgetRegistry';
import { errorText } from '@/components/admin/userBits';
import { getRoleDashboard } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import VoiceDashboard from '@/components/voice/VoiceDashboard';
import { canViewAssistants, featureOn, roleLabel } from '@/lib/rbac';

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
  const newMode = featureOn(user, 'agent_instances');

  return (
    <div className="max-w-6xl mx-auto space-y-6" data-testid="role-dashboard">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2"><LayoutDashboard className="w-6 h-6 text-primary" /> Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">{user ? `${user.name} · ${roleLabel(user.role)}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Book a Demo: NVIP's AI Receptionist calls the Tenant Admin to choose and book a demo agent. */}
          {user?.role === 'tenant_admin' && (
            <Button asChild><Link to="/book-demo"><CalendarPlus className="w-4 h-4 mr-1" /> Book a Demo</Link></Button>
          )}
          <Button asChild variant="outline"><Link to={newMode ? '/voice-campaigns/new' : '/voice_agent'}><PhoneCall className="w-4 h-4 mr-1" /> {newMode ? 'New campaign' : 'Voice Agent'}</Link></Button>
        </div>
      </div>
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
