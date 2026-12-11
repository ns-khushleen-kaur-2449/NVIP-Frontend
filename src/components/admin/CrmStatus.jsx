import { useEffect, useState } from 'react';
import StatusBadge from '@/components/ops/StatusBadge';
import { getIntegrationStatus } from '@/lib/api';

/**
 * Each tenant's CRM connection (GET /api/admin/integrations), status only: a tenant's own Tenant Admin connects and
 * manages it in their Settings. Shown on the Tenants list and each tenant's page (it replaced the CRM integrations page).
 */
const TONES = { CONNECTED: 'good', ACTION_REQUIRED: 'bad' };
const label = (status) => (status ? status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ') : 'Not connected');

/** {tenant_id: {connection_status, last_successful_sync_at}}; null until loaded, {} when it could not be read. */
export function useCrmStatus() {
  const [byTenant, setByTenant] = useState(null);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => getIntegrationStatus())
      .then((r) => {
        if (cancelled) return;
        setByTenant(Object.fromEntries((r?.data?.tenants || []).map((row) => [row.tenant_id, row])));
      })
      .catch(() => { if (!cancelled) setByTenant({}); });
    return () => { cancelled = true; };
  }, []);
  return byTenant;
}

export function CrmBadge({ row }) {
  const status = row?.connection_status;
  return <StatusBadge label={label(status)} tone={TONES[status] || 'neutral'}
    title={row?.last_successful_sync_at ? `Last sync ${new Date(row.last_successful_sync_at).toLocaleString()}` : undefined} />;
}
