import { useEffect, useState } from 'react';
import { Settings as SettingsIcon, Save, ChevronRight } from 'lucide-react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { visibleNavItems } from '@/lib/adminNav';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CalendarConnections from '@/components/CalendarConnections';
import SchedulingSetup from '@/components/admin/SchedulingSetup';
import OperationsSettings from '@/components/ops/OperationsSettings';
import LeadScoringSettings from '@/components/ops/LeadScoringSettings';
import TenantTimezoneSettings from '@/components/ops/TenantTimezoneSettings';
import ZohoIntegration from '@/components/integrations/ZohoIntegration';
import BackLink from '@/components/shared/BackLink';
import { useAuth } from '@/lib/AuthContext';
import { canUseAdmin, canViewOperations, featureEnabled } from '@/lib/rbac';
import { getSettings, updateSettings } from '@/lib/api';

// One tab per area, each only for the roles that use it; the open tab is ?tab= so links can point at one
// (the calendar connect flow comes back to /settings/calendar). Brochure requests are in the Inbox.
// Platform tools are not a tenant setting: they live in the Super Admin area (/admin/tools).
export const SETTINGS_TABS = [
  { value: 'general', label: 'General', show: () => true },
  { value: 'calendar', label: 'Calendar', show: () => true },
  { value: 'scheduling', label: 'Meeting scheduling', show: ({ hasRole, user }) => featureEnabled(user, 'appointment_booking') && hasRole('tenant_admin') },
  { value: 'rules', label: 'Calling rules', show: ({ user }) => canViewOperations(user) },
  { value: 'scoring', label: 'Lead scoring', show: ({ user }) => canViewOperations(user) && featureEnabled(user, 'lead_scoring') },
  { value: 'integrations', label: 'Integrations', show: ({ hasRole, user }) => hasRole('tenant_admin') && featureEnabled(user, 'crm_zoho') },
];

export default function SettingsPage() {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const { hasRole, user } = useAuth();
  const adminItems = visibleNavItems(user);
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const tabs = SETTINGS_TABS.filter((t) => t.show({ hasRole, user }));
  const asked = params.get('tab') || (pathname.startsWith('/settings/calendar') ? 'calendar' : 'general');
  const tab = tabs.some((t) => t.value === asked) ? asked : 'general';
  const openTab = (value) => {
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next, { replace: true });
  };

  useEffect(() => { getSettings().then((r) => setSettings(r.data)).catch(() => {}); }, []);

  const save = async () => {
    setSaving(true);
    try {
      const r = await updateSettings({
        stale_lead_days: Number(settings.stale_lead_days),
        engagement_tone: settings.engagement_tone,
        default_sequence_days: Number(settings.default_sequence_days),
        preferred_language: settings.preferred_language,
      });
      setSettings(r.data);
      toast.success('Settings saved');
    } catch (e) {
      toast.error('Failed to save settings');
    }
    setSaving(false);
  };

  // Old links to Settings → Tools.
  if (asked === 'tools' && canUseAdmin(user)) return <Navigate to="/admin/tools" replace />;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-border pb-5">
        <BackLink className="mb-3" />
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <SettingsIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-semibold leading-tight">Settings</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Manage your account configurations and third-party integrations.
            </p>
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={openTab}>
        <TabsList className="h-auto flex-wrap justify-start gap-1 rounded-xl border border-border bg-muted/40 p-1">
          {tabs.map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="general" className="space-y-6 mt-4">
          {adminItems.length > 0 && (
            <Card className="card-base p-5 space-y-4" data-testid="settings-admin">
              <div>
                <h2 className="text-base font-semibold">Administration</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Manage the people in your organisation.</p>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {adminItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.path} to={item.path} className="group flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/50">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1 font-medium">{item.label}</span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </Card>
          )}

          {/* The organisation's default timezone: Tenant Admins only. */}
          {hasRole('tenant_admin') && <TenantTimezoneSettings />}

          {settings && (
            <Card className="card-base p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold">Lead engagement defaults</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">How long leads stay fresh, how long follow-ups run, and the tone used.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="text-xs text-muted-foreground">Stale after (days)</label>
                  <Input type="number" value={settings.stale_lead_days} onChange={(e) => setSettings({ ...settings, stale_lead_days: e.target.value })} className="mt-1 bg-[hsl(var(--surface-2))] border-border" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Default sequence length (days)</label>
                  <Input type="number" value={settings.default_sequence_days} onChange={(e) => setSettings({ ...settings, default_sequence_days: e.target.value })} className="mt-1 bg-[hsl(var(--surface-2))] border-border" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Engagement tone</label>
                  <Select value={settings.engagement_tone} onValueChange={(v) => setSettings({ ...settings, engagement_tone: v })}>
                    <SelectTrigger className="mt-1 bg-[hsl(var(--surface-2))] border-border"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="professional">Professional</SelectItem>
                      <SelectItem value="friendly">Friendly</SelectItem>
                      <SelectItem value="direct">Direct</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex justify-end border-t border-border pt-4">
                <Button onClick={save} disabled={saving} className="bg-primary text-primary-foreground">
                  <Save className="w-4 h-4 mr-1" /> {saving ? 'Saving…' : 'Save settings'}
                </Button>
              </div>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="calendar" className="mt-4">
          <CalendarConnections />
        </TabsContent>

        {/* Meeting types and executives for the appointment tools: Tenant Admins view and edit. */}
        {hasRole('tenant_admin') && (
          <TabsContent value="scheduling" className="mt-4">
            <SchedulingSetup canEdit={hasRole('tenant_admin')} />
          </TabsContent>
        )}

        {/* Contact rules, appointment rules and the outer calling bound (OperationsSettings checks the role). */}
        <TabsContent value="rules" className="mt-4">
          <OperationsSettings />
        </TabsContent>

        {/* Which lead score parameters are used: Tenant Admins view and edit (LeadScoringSettings checks the role). */}
        <TabsContent value="scoring" className="mt-4">
          <LeadScoringSettings />
        </TabsContent>

        {hasRole('tenant_admin') && (
          <TabsContent value="integrations" className="mt-4">
            <ZohoIntegration />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
