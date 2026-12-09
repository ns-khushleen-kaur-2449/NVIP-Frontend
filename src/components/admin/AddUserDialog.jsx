import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { authRegister, getUserSeats, listTenants } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import { ROLES } from '@/lib/rbac';
import { generateTemporaryPassword } from '@/lib/passwords';
import { errorText, EMAIL_IN_USE, EmailInUse } from '@/components/admin/userBits';

const fieldClass = 'mt-1';

/**
 * Add a Tenant Admin (the only role anyone creates; there is no role picker).
 * - Super Admin: must pick the tenant (in the app a Super Admin is sent to /admin/tenant-users instead).
 * - Tenant Admin: adds another Tenant Admin to their own tenant.
 * The password is temporary: the new user must change it at first login.
 */
export default function AddUserDialog({ open, onOpenChange, onCreated }) {
  const { user: actor } = useAuth();
  const [form, setForm] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [seats, setSeats] = useState(null);

  const isSuperAdmin = actor?.role === ROLES.SUPER_ADMIN;

  useEffect(() => {
    if (!open) return;
    setForm({ name: '', email: '', password: generateTemporaryPassword(), tenant_id: '' });
    setError(null);
    setCreated(null);
    Promise.resolve(getUserSeats()).then((r) => setSeats(r?.data || null)).catch(() => setSeats(null));
    if (isSuperAdmin) {
      listTenants().then((r) => setTenants((r.data.tenants || []).filter((t) => t.status === 'active'))).catch(() => setTenants([]));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!form) return null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const needsTenant = isSuperAdmin;
  const seat = seats?.tenant_admin;  // GET /api/users/seats: {tenant_admin: {used, limit, full}}

  const save = async () => {
    const problems = [];
    if (!form.name.trim()) problems.push('Name is required');
    if (!form.email.trim()) problems.push('Email is required');
    if (needsTenant && !form.tenant_id) problems.push('Choose a tenant');
    if (problems.length) { setError(problems.join('. ')); return; }
    const body = { name: form.name.trim(), email: form.email.trim(), password: form.password };
    if (needsTenant) body.tenant_id = form.tenant_id;
    setSaving(true);
    setError(null);
    try {
      const response = await authRegister(body);
      setCreated({ email: response.data.user.email, password: form.password });
      onCreated?.(response.data.user);
    } catch (e) {
      setError(errorText(e, 'Could not create the user'));
    } finally {
      setSaving(false);
    }
  };

  const copy = (text) => navigator.clipboard?.writeText(text).then(() => toast.success('Copied'));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>They sign in with a temporary password and must choose their own at first login.</DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="space-y-3" data-testid="user-created">
            <p className="text-sm">Created <span className="font-medium">{created.email}</span>. Share this temporary password with them securely:</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded bg-muted px-3 py-2 text-sm">{created.password}</code>
              <Button variant="outline" size="icon" onClick={() => copy(created.password)} aria-label="Copy password"><Copy className="w-4 h-4" /></Button>
            </div>
            <DialogFooter><Button onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-muted-foreground">Name
              <Input value={form.name} onChange={(e) => set({ name: e.target.value })} className={fieldClass} />
            </label>
            <label className="block text-xs font-medium text-muted-foreground">Email
              <Input type="email" aria-invalid={error === EMAIL_IN_USE} aria-describedby={error === EMAIL_IN_USE ? 'add-user-email-error' : undefined} value={form.email} onChange={(e) => set({ email: e.target.value })} className={fieldClass} />
            </label>
            <EmailInUse error={error} id="add-user-email-error" />
            <label className="block text-xs font-medium text-muted-foreground">Temporary password
              <div className="flex gap-2 mt-1">
                <Input value={form.password} onChange={(e) => set({ password: e.target.value })} />
                <Button type="button" variant="outline" size="icon" aria-label="Generate password"
                  onClick={() => set({ password: generateTemporaryPassword() })}><RefreshCw className="w-4 h-4" /></Button>
              </div>
            </label>
            <div>
            <p className="text-sm text-muted-foreground">This user will be created as a Tenant Admin.</p>
            {seat && (
              <p className={`text-xs ${seat.full ? 'text-destructive' : 'text-muted-foreground'}`} data-testid="seat-count">
                Tenant Admin seats: {seat.used} used{seat.limit === null ? '' : ` of ${seat.limit}`}
                {seat.full ? '. No free seats: contact the platform administrator.' : ''}
              </p>
            )}
            </div>
            {needsTenant && (
              <div>
                <span className="text-xs font-medium text-muted-foreground">Tenant</span>
                <Select value={form.tenant_id} onValueChange={(tenant_id) => set({ tenant_id })}>
                  <SelectTrigger className={fieldClass} aria-label="Tenant" data-testid="tenant-select"><SelectValue placeholder="Choose a tenant" /></SelectTrigger>
                  <SelectContent>
                    {tenants.map((t) => <SelectItem key={t.tenant_id} value={t.tenant_id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            {error && error !== EMAIL_IN_USE && <p className="text-xs text-red-600" role="alert">{error}</p>}
            <DialogFooter>
              <Button onClick={save} disabled={saving || Boolean(seat?.full)} className="bg-primary text-primary-foreground">
                {saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" />} Create user
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
