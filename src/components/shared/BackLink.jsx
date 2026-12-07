import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { homePath } from '@/lib/rbac';
import { cn } from '@/lib/utils';

/**
 * "Back" for pages reached from the account menu (Billing, Book a Demo, Settings). Returns to the previous in-app page;
 * when there is none (opened directly, a refresh, or back from Stripe) it goes to the user's home (Agents).
 * React Router numbers its history entries in `history.state.idx`: 0 is the first page of this visit.
 */
export default function BackLink({ className }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const goBack = () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(homePath(user));
  };
  return (
    <button type="button" onClick={goBack} data-testid="page-back"
      className={cn('inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground', className)}>
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
    </button>
  );
}
