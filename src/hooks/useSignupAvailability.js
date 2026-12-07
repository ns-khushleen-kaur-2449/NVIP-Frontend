import { useCallback } from 'react';
import { supabaseConfigured } from '@/lib/supabaseAuth';

/**
 * Whether companies can sign themselves up: this build has a Supabase project to create identities in. The backend
 * finishes sign-up at `POST /api/auth/supabase/register`; it has no separate switch to ask about.
 * → `{ status: 'open' | 'closed', retry }`.
 */
export default function useSignupAvailability() {
  const retry = useCallback(() => {}, []);
  return { status: supabaseConfigured() ? 'open' : 'closed', retry };
}
