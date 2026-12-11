import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  KeyRound, Loader2, LogOut, MonitorSmartphone, Plus, RefreshCw, ShieldCheck, ShieldOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ReasonDialog from '@/components/ops/ReasonDialog';
import StatusBadge from '@/components/ops/StatusBadge';
import { RecoveryCodes } from '@/components/auth/MfaParts';
import { useAuth } from '@/lib/AuthContext';
import { generateTemporaryPassword } from '@/lib/passwords';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import {
  createPlatformUser, getMfaStatus, listOwnSessions, listPlatformUsers, listUserSessions, regenerateRecoveryCodes,
  resetUserMfa, revokeSession, updatePlatformUserStatus,
} from '@/lib/api';

const PAGE_SIZE = 25;
const when = (value) => (value ? new Date(value).toLocaleString() : '—');
const errorText = (e, fallback) => (typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : fallback);
// A cancelled step-up leaves the request refused: say so instead of a generic failure.
const refusedText = (e, fallback) => (e?.response?.headers?.['x-auth-required-action'] === 'step_up_required'
  ? 'Not done: the code check was cancelled or expired.' : errorText(e, fallback));
const isActive = (account) => (account?.status || '').toLowerCase() === 'active';

/** "Chrome on macOS"-style label from a user agent, else the raw (shortened) string. */
function device(userAgent) {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Chrome\//.test(userAgent) ? 'Chrome' : /Firefox\//.test(userAgent)
    ? 'Firefox' : /Safari\//.test(userAgent) ? 'Safari' : null;
  const os = /Windows/.test(userAgent) ? 'Windows' : /Mac OS X/.test(userAgent) ? 'macOS' : /Android/.test(userAgent)
    ? 'Android' : /iPhone|iPad/.test(userAgent) ? 'iOS' : /Linux/.test(userAgent) ? 'Linux' : null;
  return browser && os ? `${browser} on ${os}` : userAgent.slice(0, 60);
}

function SessionList({ sessions, onRevoke, busyId }) {
  if (!sessions.length) return <p className="text-sm text-muted-foreground">No active sessions.</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Sessions">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2.5">
          <MonitorSmartphone className="hidden sm:block w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">
              {device(s.user_agent)} {s.current && <Badge variant="secondary" className="ml-1 text-[10px]">This session</Badge>}
            </p>
            <p className="text-xs text-muted-foreground">
              {s.ip_address || 'Unknown address'} · signed in {when(s.created_at)} · last active {when(s.last_seen_at)} · ends {when(s.expires_at)}
            </p>
          </div>
          <Button variant="outline" size="sm" disabled={busyId === s.id} onClick={() => onRevoke(s)}>
            {busyId === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4 mr-1.5" />}
            {s.current ? 'Sign out' : 'Revoke'}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Your own two-factor status, recovery codes and sign-in sessions. */
function YourAccount() {
  const { logout } = useAuth();
  const [mfa, setMfa] = useState(null);
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState(null);
  const [codes, setCodes] = useState(null);
  const [regenerating, setRegenerating] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [status, own] = await Promise.all([getMfaStatus(), listOwnSessions()]);
      setMfa(status.data);
      setSessions(own.data.sessions);
      setError(null);
    } catch (e) {
      setError(errorText(e, 'Could not load your security settings'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const regenerate = async () => {
    if (!window.confirm('Make new recovery codes? Your current ones stop working.')) return;
    setRegenerating(true);
    try {
      setCodes((await regenerateRecoveryCodes()).data.recovery_codes);
      load();
    } catch (e) {
      toast.error(refusedText(e, 'Could not make new recovery codes'));
    } finally {
      setRegenerating(false);
    }
  };

  const revokeOwn = async (session) => {
    if (session.current) {
      if (window.confirm('Sign out of this session?')) logout();
      return;
    }
    setBusyId(session.id);
    try {
      await revokeSession(session.id);
      toast.success('Session signed out');
      load();
    } catch (e) {
      toast.error(errorText(e, 'Could not sign that session out'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="your-account" className="space-y-3">
      <h2 id="your-account" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Your account</h2>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="card-base p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4" /> Two-factor authentication</h3>
              {mfa ? (
                <>
                  <p className="text-sm text-muted-foreground mt-1">
                    {mfa.enrolled ? `On since ${when(mfa.enrolled_at)}.` : 'Not set up.'} {mfa.enrolled
                      && `${mfa.recovery_codes_left} recovery ${mfa.recovery_codes_left === 1 ? 'code' : 'codes'} left.`}
                  </p>
                  {!mfa.required && (
                    <p className="text-sm text-amber-700 dark:text-amber-300 mt-1" role="note">
                      Switched off on this server (SUPER_ADMIN_MFA_REQUIRED=false): Super Admins sign in with their password
                      only, and sensitive actions don't ask for a code.
                    </p>
                  )}
                </>
              ) : <Loader2 className="w-4 h-4 animate-spin mt-2" />}
            </div>
            {mfa?.enrolled && (
              <Button variant="outline" size="sm" onClick={regenerate} disabled={regenerating}>
                {regenerating ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1.5" />}
                New recovery codes
              </Button>
            )}
          </div>
          {mfa?.enrolled && mfa.recovery_codes_left <= 2 && (
            <p className="text-xs text-amber-700 dark:text-amber-300">You're running low on recovery codes; make new ones.</p>
          )}
        </Card>
        <Card className="card-base p-5 space-y-3">
          <h3 className="font-semibold">Your sessions</h3>
          <p className="text-xs text-muted-foreground">A signed-out session stops working on its next request.</p>
          {sessions ? <SessionList sessions={sessions} onRevoke={revokeOwn} busyId={busyId} />
            : <Loader2 className="w-4 h-4 animate-spin" />}
        </Card>
      </div>
      <Dialog open={Boolean(codes)} onOpenChange={(open) => { if (!open) setCodes(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Your new recovery codes</DialogTitle>
            <DialogDescription>Your old codes no longer work.</DialogDescription>
          </DialogHeader>
          {codes && <RecoveryCodes codes={codes} doneLabel="Done" onDone={() => setCodes(null)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

const blankForm = () => ({ name: '', email: '', temporary_password: generateTemporaryPassword(), reason: '' });

/**
 * /admin/super-admins: your own two-factor and sessions on top, the Super Admin team below. Adding, disabling,
 * another admin's sessions and a two-factor reset all need a reason (and, where the backend asks, a fresh code),
 * and are recorded in the audit log. Replaces the separate Platform users and Security pages.
 */
export default function SuperAdminsPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [createdPassword, setCreatedPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirming, setConfirming] = useState(null);  // disable / enable awaiting a reason
  const [opened, setOpened] = useState(null);  // { admin, sessions }: another Super Admin's sessions
  const [revoking, setRevoking] = useState(null);  // one of those sessions awaiting a reason
  const [resetting, setResetting] = useState(null);  // a Super Admin whose 2FA reset awaits a reason

  // The server is asked once typing pauses; only the newest request's reply is shown.
  const search = useDebouncedValue(query.trim());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const asked = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const response = await listPlatformUsers({ page, page_size: PAGE_SIZE, q: search || undefined, status: status || undefined });
      if (asked === latest.current) setData(response.data);
    } catch (e) {
      if (asked === latest.current) setError(errorText(e, 'Could not load the Super Admins'));
    } finally {
      if (asked === latest.current) setLoading(false);
    }
  }, [page, search, status]);
  useEffect(() => { load(); }, [load]);

  const create = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      await createPlatformUser(form);
      setCreatedPassword(form.temporary_password);
      toast.success('Super Admin account created');
      await load();
    } catch (e) {
      setFormError(errorText(e, 'Could not create the Super Admin'));
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (reason) => {
    const next = isActive(confirming) ? 'inactive' : 'active';
    try {
      await updatePlatformUserStatus(confirming.id, next, reason);
      toast.success(next === 'inactive' ? 'Super Admin disabled' : 'Super Admin enabled');
      setConfirming(null);
      await load();
      return true;
    } catch (e) {
      toast.error(refusedText(e, 'Could not update the account'));
      return false;
    }
  };

  const openSessions = async (admin) => {
    try {
      setOpened({ admin, sessions: (await listUserSessions(admin.id)).data.sessions });
    } catch (e) {
      toast.error(errorText(e, 'Could not load sessions'));
    }
  };

  const revokeOther = async (reason) => {
    try {
      await revokeSession(revoking.id, reason);
      toast.success('Session signed out');
      if (opened) openSessions(opened.admin);
      return true;
    } catch (e) {
      toast.error(refusedText(e, 'Could not sign that session out'));
      return false;
    }
  };

  const resetMfa = async (reason) => {
    try {
      await resetUserMfa(resetting.id, reason);
      toast.success(`Two-factor authentication removed for ${resetting.name}; they set it up at their next sign-in`);
      setOpened(null);
      load();
      return true;
    } catch (e) {
      toast.error(refusedText(e, 'Could not reset two-factor authentication'));
      return false;
    }
  };

  const pages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));
  const rows = data?.users || [];

  return (
    <div className="max-w-6xl mx-auto space-y-6" data-testid="super-admins-page">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2"><ShieldCheck className="w-6 h-6 text-primary" /> Super Admins</h1>
          <p className="text-sm text-muted-foreground mt-1">Your own sign-in security, and the people who run the platform.</p>
        </div>
        <Button onClick={() => { setForm(blankForm()); setCreatedPassword(''); setFormError(''); setCreating(true); }}>
          <Plus className="w-4 h-4 mr-1" /> Add Super Admin
        </Button>
      </div>

      <YourAccount />

      <section aria-labelledby="team" className="space-y-3">
        <h2 id="team" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Team</h2>
        <Card className="card-base p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input aria-label="Search Super Admins" placeholder="Search name or email" value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }} className="max-w-sm" />
            <div role="group" aria-label="Account status" className="flex gap-1.5">
              {[['', 'All'], ['active', 'Active'], ['inactive', 'Inactive']].map(([value, label]) => (
                <Button key={label} type="button" size="sm" className="rounded-full" aria-pressed={status === value}
                  variant={status === value ? 'default' : 'outline'} onClick={() => { setStatus(value); setPage(1); }}>{label}</Button>
              ))}
            </div>
            <Button variant="outline" size="sm" className="ml-auto" onClick={load} disabled={loading}>
              <RefreshCw className={`w-4 h-4 mr-1 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {loading && !data ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" /></div>
            : rows.length === 0 ? (!loading && <p className="py-8 text-center text-sm text-muted-foreground">No Super Admins found.</p>) : (
              <div className="rounded-lg border border-border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead>2FA</TableHead>
                      <TableHead>Last login</TableHead><TableHead>Created</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((account) => {
                      const self = account.id === user?.id;
                      return (
                        <TableRow key={account.id} data-testid={`super-admin-row-${account.id}`}>
                          <TableCell>
                            <p className="font-medium">{account.name}{self && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}</p>
                            <p className="text-xs text-muted-foreground">{account.email}</p>
                          </TableCell>
                          <TableCell><StatusBadge label={isActive(account) ? 'Active' : 'Inactive'} tone={isActive(account) ? 'good' : 'neutral'} /></TableCell>
                          <TableCell><StatusBadge label={account.mfa_status === 'enrolled' ? 'On' : 'Not set up'} tone={account.mfa_status === 'enrolled' ? 'good' : 'warn'} /></TableCell>
                          <TableCell className="text-sm">{account.last_login_at ? when(account.last_login_at) : 'Never'}</TableCell>
                          <TableCell className="text-sm">{account.created_at ? new Date(account.created_at).toLocaleDateString() : '—'}</TableCell>
                          <TableCell className="text-right">
                            {/* Your own sessions and 2FA are managed under "Your account" above. */}
                            {!self && (
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <Button variant="ghost" size="sm" onClick={() => openSessions(account)}>Sessions</Button>
                                <Button variant="ghost" size="sm" disabled={account.mfa_status !== 'enrolled'} onClick={() => setResetting(account)}>
                                  <ShieldOff className="w-4 h-4 mr-1" /> Reset 2FA
                                </Button>
                                <Button variant="outline" size="sm" disabled={loading} onClick={() => setConfirming(account)}>
                                  {isActive(account) ? 'Disable' : 'Enable'}
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          <div className="flex justify-between items-center text-sm text-muted-foreground">
            <span>{data ? `${data.total} account${data.total === 1 ? '' : 's'}` : ''}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((v) => v - 1)}>Previous</Button>
              <span>Page {page} of {pages}</span>
              <Button size="sm" variant="outline" disabled={page >= pages || loading} onClick={() => setPage((v) => v + 1)}>Next</Button>
            </div>
          </div>
          <p className="border-t pt-3 text-xs text-muted-foreground">
            Disabling an account blocks its sessions at their next request. Signing out someone's session (a lost laptop) or
            resetting their two-factor (a lost phone) needs a reason and a fresh code from you. You can't reset your own.
          </p>
        </Card>
      </section>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{createdPassword ? 'Super Admin created' : 'Add Super Admin'}</DialogTitle>
            <DialogDescription>{createdPassword
              ? 'Share the temporary password securely. They must change it at first login.'
              : 'The new account must change its temporary password at first login.'}</DialogDescription>
          </DialogHeader>
          {createdPassword ? (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Temporary password (shown only now)</p>
              <code className="block rounded bg-muted p-3 break-all">{createdPassword}</code>
              <DialogFooter><Button onClick={() => setCreating(false)}>Done</Button></DialogFooter>
            </div>
          ) : (
            <form onSubmit={create} className="space-y-3">
              <label className="block text-sm">Name<Input required maxLength={255} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label className="block text-sm">Email<Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
              <label className="block text-sm">Temporary password<Input required type="password" value={form.temporary_password} onChange={(e) => setForm({ ...form, temporary_password: e.target.value })} /></label>
              <label className="block text-sm">Reason<Input required minLength={3} maxLength={2000} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
              {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
              <DialogFooter><Button type="submit" disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create account</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(opened)} onOpenChange={(open) => { if (!open) setOpened(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{opened?.admin.name}'s sessions</DialogTitle>
            <DialogDescription>Revoking one needs a reason and a code from you.</DialogDescription>
          </DialogHeader>
          {opened && <SessionList sessions={opened.sessions} onRevoke={setRevoking} busyId={null} />}
        </DialogContent>
      </Dialog>

      <ReasonDialog open={Boolean(confirming)} onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming ? `${isActive(confirming) ? 'Disable' : 'Enable'} ${confirming.name}?` : ''}
        description={isActive(confirming)
          ? 'Their sessions stop working at their next request. The last active Super Admin cannot be disabled.'
          : 'They will be able to sign in again.'}
        confirmLabel={isActive(confirming) ? 'Disable account' : 'Enable account'} danger={isActive(confirming)}
        reasonPlaceholder="Why is this account changing status?" onConfirm={changeStatus} />
      <ReasonDialog open={Boolean(revoking)} onOpenChange={(open) => { if (!open) setRevoking(null); }}
        title="Sign out this session" description={`${opened?.admin.name || 'This Super Admin'} is signed out of it at once.`}
        confirmLabel="Sign out session" danger onConfirm={revokeOther} />
      <ReasonDialog open={Boolean(resetting)} onOpenChange={(open) => { if (!open) setResetting(null); }}
        title={`Reset two-factor authentication for ${resetting?.name || ''}`}
        description="Their authenticator and recovery codes stop working and every session is signed out. They set it up again at their next sign-in."
        confirmLabel="Reset 2FA" danger onConfirm={resetMfa} />
    </div>
  );
}
