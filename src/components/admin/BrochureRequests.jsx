import { useCallback, useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Inbox, Loader2, RotateCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import ReasonDialog from '@/components/ops/ReasonDialog';
import { decideBrochureRequest, listBrochureRequests } from '@/lib/api';
import { errorList } from './brochureControls';

// brochure_requests.status (backend BrochureRequestStatus).
export const STATUS_LABELS = {
  queued: 'Sending', awaiting_approval: 'Waiting for approval', sent: 'Sent', duplicate: 'Already sent',
  email_not_confirmed: 'Email not confirmed', invalid_email: 'Invalid email', product_unclear: 'Asked which product',
  no_brochure: 'No brochure', no_sender: 'No mailbox', rejected: 'Not sent', failed: 'Failed', error: 'Error',
};
const MATCH_LABELS = { exact: 'exact', alias: 'alias', fuzzy: 'close spelling', fallback: 'company brochure', none: '—' };
const ACTIONS = {
  'confirm-send': { label: 'Confirm and send', title: 'Confirm the email and send the brochure',
    confirm: 'Confirm and send', flag: 'can_confirm_send' },
  approve: { label: 'Approve', title: 'Send this brochure', confirm: 'Approve and send', flag: 'can_approve' },
  reject: { label: 'Reject', title: "Don't send this brochure", confirm: 'Reject', flag: 'can_approve', danger: true },
  cancel: { label: 'Cancel', title: 'Stop this email before it goes', confirm: 'Cancel email', flag: 'can_cancel', danger: true },
  resend: { label: 'Resend', title: 'Send this brochure again now', confirm: 'Resend', flag: 'can_resend' },
  'edit-email': { label: 'Edit email', title: 'Change the address before it goes', confirm: 'Save email',
    flag: 'can_edit_email', typed: true },
  'resend-to': { label: 'Resend to another address', title: 'Send this brochure to another address',
    confirm: 'Send to this address', flag: 'can_resend_to', typed: true },
};
// The request's history (audit rows), as the backend names the actions.
const HISTORY_LABELS = {
  approve: 'Approved', reject: 'Rejected', cancel: 'Cancelled', resend: 'Resent', 'confirm_send': 'Confirmed and sent',
  'edit_email': 'Email changed', 'resend_to': 'Resent to another address', 'resent_as': 'Created by a resend',
};

/**
 * Brochures leads asked for on calls, newest first. Tenant Admins approve held ones,
 * reject, cancel or resend, each with a reason (kept in the audit log). Before it goes, the address can be edited;
 * a sent one can be resent to another address (a new, linked request). Each row lists its history.
 */
/** `agentType` (an agent workspace): only requests made on that agent's calls. */
export default function BrochureRequests({ canOperate, agentType = '' }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(null);
  const [newEmail, setNewEmail] = useState('');
  // Only for a request whose suggested address the lead never confirmed: which address to send to (none preselected).
  const [choice, setChoice] = useState('');
  // Edit email / Resend to another address: also store the new address as the lead's email on file.
  const [updateProspect, setUpdateProspect] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await listBrochureRequests(agentType ? { agent_type: agentType } : undefined);
      setRows(res?.data || []);
    } catch (e) {
      toast.error(errorList(e, 'Failed to load brochure requests')[0]);
    } finally {
      setLoading(false);
    }
  }, [agentType]);
  useEffect(() => { load(); }, [load]);

  const act = async (reason) => {
    try {
      const typed = newEmail.trim();
      let extra = acting.action === 'confirm-send' && typed ? { email: typed } : {};
      if (acting.action === 'confirm-send' && acting.row.suggestion_unconfirmed) {
        extra = { address_choice: choice, ...(choice === 'typed' ? { email: typed } : {}) };
      }
      if (ACTIONS[acting.action].typed) extra = { email: typed, update_prospect: updateProspect };
      await decideBrochureRequest(acting.row.id, acting.action, reason, extra);
      toast.success(`${ACTIONS[acting.action].label}: done`);
      await load();
      return true;
    } catch (e) {
      toast.error(errorList(e, 'That did not work')[0]);
      await load();
      return false;
    }
  };

  return (
    <section className="space-y-2" aria-labelledby="brochure-requests">
      <div className="flex items-center justify-between">
        <h3 id="brochure-requests" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
          <Inbox className="w-3.5 h-3.5" /> Brochure requests
        </h3>
        <Button size="sm" variant="ghost" onClick={load} aria-label="Refresh brochure requests"><RotateCw className="w-4 h-4" /></Button>
      </div>
      {loading ? (
        <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-primary" /></div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground border border-dashed border-border rounded-lg py-5 text-center">No brochure requests yet.</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border">
          {rows.map((r) => (
            <div key={r.id} id={`brochure-request-${r.id}`} data-testid={`brochure-request-${r.id}`}
              className={`p-3 flex items-start gap-3 text-xs${r.superseded ? ' opacity-50' : ''}`}>
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium" dir="auto">{r.lead_name || 'A lead'}</span>
                  <Badge variant="outline" className="text-[11px]">{STATUS_LABELS[r.status] || r.status}</Badge>
                  {r.needs_follow_up && (
                    <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-700 border-amber-500/25">Needs follow-up</Badge>
                  )}
                  {r.confirmation_missing && (
                    <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-700 border-amber-500/25"
                      title="Sent to an address the lead never clearly said yes to on the call.">Sent without a clear yes</Badge>
                  )}
                  {r.heard_failure && (
                    <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-700 border-amber-500/25"
                      title="The lead was told it could not be sent, but it was.">Lead was told it failed</Badge>
                  )}
                  {r.superseded && (
                    <Badge variant="outline" className="text-[11px] text-muted-foreground"
                      title="A later request on the same call is the one to follow up.">Superseded by a later request</Badge>
                  )}
                  <span className="text-muted-foreground">{r.created_at ? new Date(r.created_at).toLocaleString() : ''}</span>
                </div>
                <p dir="auto">
                  Asked for “{r.product_name_spoken}” · {MATCH_LABELS[r.match_type] || r.match_type}
                  {r.matched_product ? ` (${r.matched_product})` : ''}{r.brochure ? ` · ${r.brochure}` : ''}
                </p>
                {r.suggestion_unconfirmed ? (
                  <div className="text-muted-foreground space-y-0.5" data-testid={`addresses-${r.id}`}>
                    <p dir="auto">Lead said {r.email_given}</p>
                    <p dir="auto" className="flex items-center gap-1.5 flex-wrap">
                      Suggested {r.email}
                      <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-700 border-amber-500/25">
                        Not confirmed by the lead
                      </Badge>
                    </p>
                  </div>
                ) : r.email && (
                  <p className="text-muted-foreground flex items-center gap-1.5 flex-wrap" dir="auto">
                    To {r.email}
                    {r.email_confirmed_by === 'team' && (
                      <Badge variant="outline" className="text-[11px]" title="The team typed or changed this address.">
                        Confirmed by team
                      </Badge>
                    )}
                  </p>
                )}
                {r.resent_from_id && (
                  <p className="text-muted-foreground">
                    <a href={`#brochure-request-${r.resent_from_id}`} className="underline">Resent from an earlier request</a>
                  </p>
                )}
                {r.detail && <p className="text-muted-foreground">{r.detail}</p>}
                {r.decision_reason && <p className="text-muted-foreground">Reason: {r.decision_reason}</p>}
                {r.history?.length > 0 && (
                  <ul className="text-muted-foreground pt-1 space-y-0.5" data-testid={`history-${r.id}`} aria-label="History">
                    {r.history.map((h, i) => (
                      <li key={`${h.at}-${i}`} dir="auto">
                        {h.at ? new Date(h.at).toLocaleString() : ''} · {HISTORY_LABELS[h.action] || h.action}
                        {h.user_name ? ` by ${h.user_name}` : ''}
                        {h.new_email ? `: ${h.old_email || 'no address'} → ${h.new_email}` : ''}
                        {h.prospect_updated ? " (lead's email on file updated)" : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {canOperate && (
                <div className="flex items-center gap-1 shrink-0">
                  {Object.entries(ACTIONS).filter(([, a]) => r[a.flag]).map(([action, a]) => (
                    <Button key={action} size="sm" variant={action === 'approve' || action === 'confirm-send' ? 'default' : 'ghost'}
                      className={`h-7 px-2 ${a.danger ? 'text-red-600' : ''}`}
                      onClick={() => { setNewEmail(''); setChoice(''); setUpdateProspect(false); setActing({ action, row: r }); }}>
                      {a.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {acting && (
        <ReasonDialog open onOpenChange={(open) => !open && setActing(null)} title={ACTIONS[acting.action].title}
          changes={[`${acting.row.lead_name || 'The lead'}: ${acting.row.brochure || 'the brochure'}${
            acting.row.email && !acting.row.suggestion_unconfirmed ? ` to ${acting.row.email}` : ''}`]}
          confirmLabel={ACTIONS[acting.action].confirm} danger={ACTIONS[acting.action].danger}
          canConfirm={ACTIONS[acting.action].typed ? newEmail.trim() !== ''
            : (!(acting.action === 'confirm-send' && acting.row.suggestion_unconfirmed)
              || (choice !== '' && (choice !== 'typed' || newEmail.trim() !== '')))}
          onConfirm={async (reason) => { const ok = await act(reason); if (ok) setActing(null); return ok; }}>
          {acting.action === 'confirm-send' && acting.row.suggestion_unconfirmed && (
            <fieldset className="space-y-1.5 text-xs">
              <legend className="font-medium text-muted-foreground mb-1">
                The agent suggested an address the lead never confirmed. Send to:
              </legend>
              {[['given', `The address the lead gave: ${acting.row.email_given}`],
                ['suggested', `The suggestion: ${acting.row.email} (not confirmed by the lead)`],
                ['typed', 'Another address']].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2" dir="auto">
                  <input type="radio" name="address-choice" value={value} checked={choice === value}
                    onChange={() => setChoice(value)} />
                  {label}
                </label>
              ))}
              {choice === 'typed' && (
                <Input dir="auto" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} maxLength={320}
                  aria-label="Email to send to" className="mt-1" />
              )}
            </fieldset>
          )}
          {acting.action === 'confirm-send' && !acting.row.suggestion_unconfirmed && (
            <label className="block text-xs font-medium text-muted-foreground">
              Corrected email (leave empty to use {acting.row.email || 'the one on file'})
              <Input dir="auto" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} maxLength={320}
                aria-label="Corrected email" className="mt-1" />
            </label>
          )}
          {ACTIONS[acting.action].typed && (
            <div className="space-y-2 text-xs">
              <label className="block font-medium text-muted-foreground">
                {acting.action === 'edit-email' ? 'New email' : 'Send to'}
                <Input dir="auto" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} maxLength={320}
                  aria-label="New email" className="mt-1" />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={updateProspect} onChange={(e) => setUpdateProspect(e.target.checked)} />
                Also update this lead&apos;s email on file
              </label>
            </div>
          )}
        </ReasonDialog>
      )}
    </section>
  );
}
