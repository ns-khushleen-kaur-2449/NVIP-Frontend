import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/AuthContext';
import { getAgentInstance, getProspects, getVoiceCampaigns, initiateCall, listAvailableAgentTypes } from '@/lib/api';
import { canConfigureAgents, canCreateCampaigns } from '@/lib/rbac';
import { REFUSALS } from '@/lib/campaignRefusals';

/**
 * One manual call, always placed by the shared Outbound SDR.
 */
export default function SingleCallPage() {
  const { user } = useAuth();
  const [readiness, setReadiness] = useState(null);
  const [prospects, setProspects] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  // ?phone= and ?name= prefill the form ("Call again" from an agent's Overview), with the original call's choice:
  // ?prospect_id= (its lead, the phone locked) or ?leadless=1 (it was a deliberate call without a lead).
  const [searchParams] = useSearchParams();
  const [prospectId, setProspectId] = useState(() => searchParams.get('prospect_id') || '');
  const [name, setName] = useState(() => searchParams.get('name') || '');
  const [phone, setPhone] = useState(() => searchParams.get('phone') || '');
  // A call without a lead is always a ticked choice, never set by the page (Call again only keeps the original one).
  const [leadless, setLeadless] = useState(() => !searchParams.get('prospect_id') && searchParams.get('leadless') === '1');
  const [purposeMode, setPurposeMode] = useState('default');
  const [campaignId, setCampaignId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [busy, setBusy] = useState(false);
  const [callError, setCallError] = useState(null);

  useEffect(() => {
    Promise.allSettled([getProspects({ limit: 1000 }), getVoiceCampaigns()]).then(([p, c]) => {
      if (p.status === 'fulfilled') setProspects(p.value.data?.prospects || []);
      if (c.status === 'fulfilled') setCampaigns(c.value.data?.campaigns || c.value.data || []);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const types = (await listAvailableAgentTypes()).data || [];
        const outbound = types.find((row) => (row.agent_type || row.key) === 'sdr_outbound' || row.key === 'sdr');
        if (!outbound?.usable) { if (!cancelled) setReadiness({ ok: false, reason: 'not_in_plan' }); return; }
        if (canConfigureAgents(user)) {
          let published = false;
          try { published = (await getAgentInstance('sdr_outbound')).data?.published_version != null; } catch { published = false; }
          if (!published) { if (!cancelled) setReadiness({ ok: false, reason: 'not_published' }); return; }
        }
        if (!cancelled) setReadiness({ ok: true });
      } catch {
        if (!cancelled) setReadiness({ ok: false, reason: 'unknown' });
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  const ready = Boolean(readiness?.ok);
  // A chosen campaign or a typed purpose must be filled before calling.
  const purposeReady = purposeMode === 'campaign' ? Boolean(campaignId)
    : purposeMode === 'custom' ? Boolean(purpose.trim()) : true;
  // Exactly one: a selected lead, or "Call without a lead" ticked.
  const leadReady = Boolean(prospectId) || leadless;
  const unlink = () => { setProspectId(''); setLeadless(false); };

  const submit = async (event) => {
    event.preventDefault();
    if (!phone.trim() || !name.trim() || !ready || !purposeReady || !leadReady) return;
    setBusy(true);
    setCallError(null);
    try {
      const res = await initiateCall({ phone_number: phone.trim(), user_name: name.trim(),
        prospect_id: prospectId || undefined,
        leadless: prospectId ? undefined : true,
        campaign_id: purposeMode === 'campaign' ? campaignId : undefined,
        purpose: purposeMode === 'custom' ? purpose.trim() : undefined });
      toast.success('Call started. It will appear in Call logs.');
      // A callback the lead asked for is still scheduled for this number: never a block, only a heads-up.
      const pending = res?.data?.pending_callback;
      if (pending?.scheduled_at) {
        const when = new Date(pending.scheduled_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
        toast.warning(`This number has a callback the lead asked for, due ${when}. It is still scheduled.`);
      }
    } catch (error) {
      const response = error.response?.data || {};
      const detail = response.detail;
      const code = response.code || (detail && typeof detail === 'object' ? detail.code : null);
      const refusal = REFUSALS[code];
      const fix = refusal?.fix(user);
      const message = response.message || (typeof detail === 'string' ? detail : null) || 'Could not start the call.';
      setCallError({ title: refusal?.title || null, message, fix });
      toast.error(refusal?.title || message);
    } finally { setBusy(false); }
  };

  if (!canCreateCampaigns(user)) return <p className="rounded-xl border p-5">You don't have access to place calls.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><h1 className="text-2xl font-bold">Single call</h1><p className="mt-1 text-sm text-muted-foreground">Place one call with your Outbound SDR agent.</p></div>
      <form className="space-y-5 rounded-2xl border bg-card p-6" onSubmit={submit}>
        {callError && <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {callError.title && <p className="font-semibold">{callError.title}</p>}
          <p>{callError.message}</p>
          {callError.fix?.to ? <Link className="mt-1 inline-block font-semibold underline" to={callError.fix.to}>{callError.fix.label}</Link>
            : callError.fix?.label && <p className="mt-1">{callError.fix.label}</p>}
        </div>}
        <label className="block space-y-1 text-sm font-medium">Prospect
          <select className="w-full rounded-md border bg-background px-3 py-2" value={prospectId} onChange={(e) => {
            const row = prospects.find((item) => String(item.prospect_id || item.id) === e.target.value);
            setProspectId(e.target.value); setLeadless(false);
            if (e.target.value) { setName(row?.full_name || row?.name || ''); setPhone(row?.phone || row?.phone_number || ''); }
          }}><option value="">Enter details manually</option>{prospects.map((row) => <option key={row.prospect_id || row.id} value={row.prospect_id || row.id}>{row.full_name || row.name || row.phone}</option>)}</select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {/* The name is this call's greeting only: editing it keeps the lead and never changes the lead's record. */}
          <label className="space-y-1 text-sm font-medium">Name<Input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="space-y-1 text-sm font-medium">Phone number
            <Input required type="tel" value={phone} disabled={Boolean(prospectId)} onChange={(e) => setPhone(e.target.value)} />
          </label>
        </div>
        {prospectId ? (
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>The phone number is the lead's. The name above is used only to greet them on this call.</span>
            <Button type="button" variant="outline" size="sm" onClick={unlink}>Unlink lead</Button>
          </div>
        ) : (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <p>No lead linked: this call won't use or update any lead's history.</p>
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={leadless} onChange={(e) => setLeadless(e.target.checked)} /> Call without a lead
            </label>
          </div>
        )}
        <fieldset className="space-y-3"><legend className="text-sm font-semibold">Call purpose</legend>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="purpose" checked={purposeMode === 'default'} onChange={() => setPurposeMode('default')} /> Use the agent's default call reason</label>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="purpose" checked={purposeMode === 'campaign'} onChange={() => setPurposeMode('campaign')} /> Use an existing campaign's pitch</label>
          {purposeMode === 'campaign' && <select aria-label="Campaign" className="w-full rounded-md border bg-background px-3 py-2" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}><option value="">Choose a campaign</option>{campaigns.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>}
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="purpose" checked={purposeMode === 'custom'} onChange={() => setPurposeMode('custom')} /> Use a short purpose</label>
          {purposeMode === 'custom' && <Input aria-label="Short purpose" maxLength={300} placeholder="One sentence: why the agent is calling" value={purpose} onChange={(e) => setPurpose(e.target.value)} />}
          {purposeMode === 'default' && <p className="text-xs text-muted-foreground">The agent says its default call reason (Agent identity → Default call reason).</p>}
          {purposeMode === 'campaign' && <p className="text-xs text-muted-foreground">The call uses this campaign's pitch and purpose but isn't counted as one of its calls.</p>}
        </fieldset>
        <div className="flex items-center justify-between gap-4"><Button type="submit" disabled={busy || !ready || !purposeReady || !leadReady}>{busy ? 'Starting call…' : 'Call with Outbound SDR'}</Button><Link className="text-sm underline" to="/call-logs">View call logs</Link></div>
        {readiness && !readiness.ok && (
          <p role="status" className="text-sm text-muted-foreground">
            {readiness.reason === 'not_published'
              ? <>Publish your Outbound SDR agent first. <Link className="underline" to="/agents/sdr_outbound">Set up Outbound SDR</Link></>
              : readiness.reason === 'not_in_plan' ? "Outbound SDR isn't in your plan. Ask your Tenant Admin."
                : "Calling couldn't be checked right now. Refresh to try again."}
          </p>
        )}
      </form>
    </div>
  );
}
