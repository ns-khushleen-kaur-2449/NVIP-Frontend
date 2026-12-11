import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, FileText, Loader2, UserRound } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { listAdminTenants, listTenantAdmins } from '@/lib/api';

const LIMIT = 5;

/**
 * Ctrl K (⌘K) from any admin page: find a tenant, a Tenant Admin or a page and open it. Tenants and admins come from the
 * existing searches (/api/admin/tenants, /api/admin/tenant-admins), asked only after two characters and a short pause.
 * `pages` is the sidebar's own list, so nothing hidden from this Super Admin is offered.
 */
export default function JumpTo({ open, onOpenChange, pages = [] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState({ tenants: [], admins: [] });
  const [searching, setSearching] = useState(false);
  const latest = useRef(0);

  useEffect(() => { if (open) { setQuery(''); setFound({ tenants: [], admins: [] }); } }, [open]);

  useEffect(() => {
    const needle = query.trim();
    if (needle.length < 2) { setFound({ tenants: [], admins: [] }); setSearching(false); return undefined; }
    const asked = ++latest.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      const [tenants, admins] = await Promise.all([
        Promise.resolve().then(() => listAdminTenants({ q: needle, page: 1, page_size: LIMIT })).then((r) => r?.data?.tenants || []).catch(() => []),
        Promise.resolve().then(() => listTenantAdmins({ q: needle, page: 1, page_size: LIMIT })).then((r) => r?.data?.users || []).catch(() => []),
      ]);
      if (asked !== latest.current) return; // a newer search is on its way
      setFound({ tenants, admins });
      setSearching(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const go = (path) => { onOpenChange(false); navigate(path); };
  const needle = query.trim().toLowerCase();
  const matchingPages = pages.filter((page) => !needle || page.label.toLowerCase().includes(needle));
  const nothing = !searching && !matchingPages.length && !found.tenants.length && !found.admins.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-[560px]" data-testid="jump-to">
        <DialogTitle className="sr-only">Jump to</DialogTitle>
        <DialogDescription className="sr-only">Search tenants, Tenant Admins and pages.</DialogDescription>
        <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:text-muted-foreground">
          <CommandInput value={query} onValueChange={setQuery} placeholder="Search tenants, people and pages" aria-label="Search tenants, people and pages" />
          <CommandList className="max-h-[360px]">
            {searching && <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Searching…</div>}
            {nothing && <CommandEmpty>{needle.length < 2 ? 'Type a tenant, a person or a page.' : 'Nothing matches.'}</CommandEmpty>}
            {found.tenants.length > 0 && (
              <CommandGroup heading="Tenants">
                {found.tenants.map((tenant) => (
                  <CommandItem key={tenant.tenant_id} value={`tenant-${tenant.tenant_id}`} onSelect={() => go(`/admin/tenants/${tenant.tenant_id}`)}>
                    <Building2 className="w-4 h-4 mr-2 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1 truncate">{tenant.name}</span>
                    <span className="text-xs text-muted-foreground capitalize">{tenant.status} · {tenant.user_count ?? 0} users</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {found.admins.length > 0 && (
              <CommandGroup heading="People">
                {found.admins.map((admin) => (
                  <CommandItem key={admin.id} value={`admin-${admin.id}`}
                    onSelect={() => go(admin.tenant_id ? `/admin/tenants/${admin.tenant_id}?tab=people` : '/admin/tenants/admins')}>
                    <UserRound className="w-4 h-4 mr-2 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1 truncate">{admin.name} <span className="text-muted-foreground">· {admin.email}</span></span>
                    <span className="text-xs text-muted-foreground">{admin.tenant_name || 'Tenant Admin'}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {matchingPages.length > 0 && (
              <CommandGroup heading="Pages">
                {matchingPages.map((page) => (
                  <CommandItem key={page.path} value={`page-${page.path}`} onSelect={() => go(page.path)}>
                    <FileText className="w-4 h-4 mr-2 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{page.label}</span>
                    <span className="text-xs text-muted-foreground">{page.group}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">↑↓ to move · Enter to open · Esc to close</p>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
