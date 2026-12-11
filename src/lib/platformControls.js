import { useCallback, useEffect, useState } from 'react';
import { getAdminControls } from '@/lib/api';

/**
 * The platform's emergency state (GET /api/admin/controls) for the admin shell: the pause banner on every page
 * and the Controls count in the sidebar. The Controls page announces each change it makes, so the shell updates
 * without a reload; the shell also reads it again on every page change.
 */
export const CONTROLS_CHANGED = 'nvip:platform-controls-changed';

/** Tell the admin shell the controls changed; `state` is the body the backend answered with. */
export function announceControlsChanged(state) {
  window.dispatchEvent(new CustomEvent(CONTROLS_CHANGED, { detail: state }));
}

/** The controls state, or null until it has loaded (or when it could not be read: the shell then shows nothing). */
export function usePlatformControls(reloadKey) {
  const [state, setState] = useState(null);

  const load = useCallback(async () => {
    try {
      const response = await getAdminControls();
      if (response?.data) setState(response.data);
    } catch {
      // The banner is a convenience; the Controls page shows its own errors.
    }
  }, []);

  useEffect(() => { load(); }, [load, reloadKey]);

  useEffect(() => {
    const onChange = (event) => { if (event.detail) setState(event.detail); else load(); };
    window.addEventListener(CONTROLS_CHANGED, onChange);
    return () => window.removeEventListener(CONTROLS_CHANGED, onChange);
  }, [load]);

  return state;
}

/** Paused things that need a Super Admin's eye: the global pause and each paused tenant. */
export function pausedCount(state) {
  if (!state) return 0;
  return (state.global_pause?.paused ? 1 : 0) + (state.paused_tenants?.length || 0);
}
