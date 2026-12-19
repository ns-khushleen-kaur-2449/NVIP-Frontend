import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BrochureRequests from './BrochureRequests';
import * as api from '@/lib/api';

jest.mock('@/lib/api');
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const held = { id: 'r-1', status: 'awaiting_approval', lead_name: 'Aditi', product_name_spoken: 'the nexon',
  match_type: 'exact', matched_product: 'Nexon EV', brochure: 'nexon.pdf', email: 'aditi@gmail.com',
  can_approve: true, can_cancel: false, can_resend: false, created_at: '2030-01-06T06:30:00Z' };
const sent = { ...held, id: 'r-2', status: 'sent', match_type: 'fallback', matched_product: null, brochure: 'company.pdf',
  product_name_spoken: 'the electric one', can_approve: false, can_resend: true };

beforeEach(() => {
  jest.resetAllMocks();
  api.listBrochureRequests.mockResolvedValue({ data: [held, sent] });
});

it('lists what was asked, how it matched and what happened', async () => {
  render(<BrochureRequests canOperate />);
  const row = await screen.findByTestId('brochure-request-r-2');
  expect(within(row).getByText('Sent')).toBeInTheDocument();
  expect(row).toHaveTextContent('Asked for “the electric one” · company brochure · company.pdf');
  expect(within(screen.getByTestId('brochure-request-r-1')).getByText('Waiting for approval')).toBeInTheDocument();
});

it('approves a held request only with a reason', async () => {
  api.decideBrochureRequest.mockResolvedValue({ data: {} });
  render(<BrochureRequests canOperate />);
  const row = await screen.findByTestId('brochure-request-r-1');
  fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Approve and send' })).toBeDisabled();
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Lead is waiting' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve and send' }));
  await waitFor(() => expect(api.decideBrochureRequest).toHaveBeenCalledWith('r-1', 'approve', 'Lead is waiting', {}));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(within(screen.getByTestId('brochure-request-r-2')).getByRole('button', { name: 'Resend' })).toBeInTheDocument();
});

it('offers no actions to someone who cannot operate', async () => {
  render(<BrochureRequests canOperate={false} />);
  await screen.findByTestId('brochure-request-r-1');
  expect(screen.queryByRole('button', { name: /Approve|Reject|Cancel|Resend/ })).not.toBeInTheDocument();
});

it('confirms and sends an unconfirmed request, with a corrected email', async () => {
  const unconfirmed = { ...held, id: 'r-3', status: 'email_not_confirmed', needs_follow_up: true, can_confirm_send: true,
    can_approve: false, brochure: null, product_name_spoken: 'Tata Punch EV' };
  api.listBrochureRequests.mockResolvedValue({ data: [unconfirmed] });
  api.decideBrochureRequest.mockResolvedValue({ data: {} });
  render(<BrochureRequests canOperate />);
  const row = await screen.findByTestId('brochure-request-r-3');
  expect(within(row).getByText('Needs follow-up')).toBeInTheDocument();
  fireEvent.click(within(row).getByRole('button', { name: 'Confirm and send' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Corrected email'), { target: { value: 'aditi.new@gmail.com' } });
  fireEvent.change(within(dialog).getAllByRole('textbox').find((t) => t.tagName === 'TEXTAREA'), { target: { value: 'Called back' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm and send' }));
  await waitFor(() => expect(api.decideBrochureRequest).toHaveBeenCalledWith('r-3', 'confirm-send', 'Called back',
    { email: 'aditi.new@gmail.com' }));
});

it('greys a request a later one on the same call superseded, and offers it no action', async () => {
  const earlier = { ...held, id: 'r-5', status: 'email_not_confirmed', superseded: true, needs_follow_up: false,
    can_confirm_send: false, can_approve: false };
  const latest = { ...earlier, id: 'r-6', superseded: false, needs_follow_up: true, can_confirm_send: true };
  api.listBrochureRequests.mockResolvedValue({ data: [latest, earlier] });
  render(<BrochureRequests canOperate />);
  const old = await screen.findByTestId('brochure-request-r-5');
  expect(old).toHaveClass('opacity-50');
  expect(within(old).getByText('Superseded by a later request')).toBeInTheDocument();
  expect(within(old).queryByRole('button', { name: 'Confirm and send' })).not.toBeInTheDocument();
  const current = screen.getByTestId('brochure-request-r-6');
  expect(current).not.toHaveClass('opacity-50');
  expect(within(current).getByText('Needs follow-up')).toBeInTheDocument();
});

it('marks a send the end-of-call check flagged, and nothing else', async () => {
  const unclear = { ...sent, id: 'r-7', confirmation_missing: true, heard_failure: false };
  const failedHeard = { ...sent, id: 'r-8', confirmation_missing: false, heard_failure: true };
  api.listBrochureRequests.mockResolvedValue({ data: [unclear, failedHeard, held] });
  render(<BrochureRequests canOperate />);
  expect(within(await screen.findByTestId('brochure-request-r-7')).getByText('Sent without a clear yes')).toBeInTheDocument();
  expect(within(screen.getByTestId('brochure-request-r-8')).getByText('Lead was told it failed')).toBeInTheDocument();
  const plain = screen.getByTestId('brochure-request-r-1');
  expect(within(plain).queryByText('Sent without a clear yes')).not.toBeInTheDocument();
  expect(within(plain).queryByText('Lead was told it failed')).not.toBeInTheDocument();
});

describe('a suggestion the lead never confirmed', () => {
  const suggested = { ...held, id: 'r-4', status: 'email_not_confirmed', needs_follow_up: true, can_confirm_send: true,
    can_approve: false, brochure: null, email: 'aditi@gmail.com', email_given: 'aditi@gmial.com',
    suggestion_unconfirmed: true };

  const openConfirm = async () => {
    api.listBrochureRequests.mockResolvedValue({ data: [suggested] });
    api.decideBrochureRequest.mockResolvedValue({ data: {} });
    render(<BrochureRequests canOperate />);
    const row = await screen.findByTestId('brochure-request-r-4');
    fireEvent.click(within(row).getByRole('button', { name: 'Confirm and send' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getAllByRole('textbox').find((t) => t.tagName === 'TEXTAREA'), { target: { value: 'Called back' } });
    return { row, dialog };
  };

  it('shows both addresses and marks the suggestion', async () => {
    api.listBrochureRequests.mockResolvedValue({ data: [suggested] });
    render(<BrochureRequests canOperate />);
    const addresses = await screen.findByTestId('addresses-r-4');
    expect(addresses).toHaveTextContent('Lead said aditi@gmial.com');
    expect(addresses).toHaveTextContent('Suggested aditi@gmail.com');
    expect(within(addresses).getByText('Not confirmed by the lead')).toBeInTheDocument();
  });

  it('preselects nothing and cannot confirm until an address is chosen', async () => {
    const { dialog } = await openConfirm();
    within(dialog).getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());
    expect(within(dialog).queryByLabelText('Corrected email')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm and send' })).toBeDisabled();
    fireEvent.click(within(dialog).getByLabelText('The address the lead gave: aditi@gmial.com'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm and send' }));
    await waitFor(() => expect(api.decideBrochureRequest).toHaveBeenCalledWith('r-4', 'confirm-send', 'Called back',
      { address_choice: 'given' }));
  });

  it('needs an address typed for "another address"', async () => {
    const { dialog } = await openConfirm();
    fireEvent.click(within(dialog).getByLabelText('Another address'));
    expect(within(dialog).getByRole('button', { name: 'Confirm and send' })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Email to send to'), { target: { value: 'aditi.new@example.com' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm and send' }));
    await waitFor(() => expect(api.decideBrochureRequest).toHaveBeenCalledWith('r-4', 'confirm-send', 'Called back',
      { address_choice: 'typed', email: 'aditi.new@example.com' }));
  });
});

describe('editing the address and resending to another one', () => {
  const editable = { ...held, id: 'r-5', can_edit_email: true, can_approve: true };
  const sentOnce = { ...sent, id: 'r-6', can_resend_to: true, email_confirmed_by: 'lead' };
  const resent = { ...sent, id: 'r-7', can_resend: false, email: 'aditi@work.org', email_confirmed_by: 'team',
    resent_from_id: 'r-6',
    history: [{ action: 'resent_as', at: '2030-01-06T07:00:00Z', user_name: 'Priya', old_email: 'aditi@gmail.com',
      new_email: 'aditi@work.org', prospect_updated: true }] };

  const open = async (rowId, button) => {
    render(<BrochureRequests canOperate />);
    const row = await screen.findByTestId(`brochure-request-${rowId}`);
    fireEvent.click(within(row).getByRole('button', { name: button }));
    return screen.findByRole('dialog');
  };
  const fill = (dialog, email, reason) => {
    fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: email } });
    fireEvent.change(within(dialog).getAllByRole('textbox').find((t) => t.tagName === 'TEXTAREA'), { target: { value: reason } });
  };

  it('shows each button only with its flag', async () => {
    api.listBrochureRequests.mockResolvedValue({ data: [editable, sentOnce, { ...held, id: 'r-8' }] });
    render(<BrochureRequests canOperate />);
    const edit = await screen.findByTestId('brochure-request-r-5');
    expect(within(edit).getByRole('button', { name: 'Edit email' })).toBeInTheDocument();
    expect(within(edit).queryByRole('button', { name: 'Resend to another address' })).not.toBeInTheDocument();
    const once = screen.getByTestId('brochure-request-r-6');
    expect(within(once).getByRole('button', { name: 'Resend to another address' })).toBeInTheDocument();
    expect(within(once).queryByRole('button', { name: 'Edit email' })).not.toBeInTheDocument();
    const neither = screen.getByTestId('brochure-request-r-8');
    expect(within(neither).queryByRole('button', { name: /Edit email|Resend to another address/ })).not.toBeInTheDocument();
  });

  it('edits the email with a reason, not updating the lead unless ticked', async () => {
    api.listBrochureRequests.mockResolvedValue({ data: [editable] });
    api.decideBrochureRequest.mockResolvedValue({ data: {} });
    const dialog = await open('r-5', 'Edit email');
    expect(within(dialog).getByRole('button', { name: 'Save email' })).toBeDisabled();
    fill(dialog, 'aditi@work.org', 'Lead emailed us');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save email' }));
    await waitFor(() => expect(api.decideBrochureRequest).toHaveBeenCalledWith('r-5', 'edit-email', 'Lead emailed us',
      { email: 'aditi@work.org', update_prospect: false }));
  });

  it('resends to another address and can update the lead on file', async () => {
    api.listBrochureRequests.mockResolvedValue({ data: [sentOnce] });
    api.decideBrochureRequest.mockResolvedValue({ data: {} });
    const dialog = await open('r-6', 'Resend to another address');
    fill(dialog, 'aditi@work.org', 'Wants it at work');
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send to this address' }));
    await waitFor(() => expect(api.decideBrochureRequest).toHaveBeenCalledWith('r-6', 'resend-to', 'Wants it at work',
      { email: 'aditi@work.org', update_prospect: true }));
  });

  it('shows who confirmed it, the link to the original and the history', async () => {
    api.listBrochureRequests.mockResolvedValue({ data: [sentOnce, resent] });
    render(<BrochureRequests canOperate />);
    const row = await screen.findByTestId('brochure-request-r-7');
    expect(within(row).getByText('Confirmed by team')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Resent from an earlier request' })).toHaveAttribute('href', '#brochure-request-r-6');
    const history = within(row).getByTestId('history-r-7');
    expect(history).toHaveTextContent("Created by a resend by Priya: aditi@gmail.com → aditi@work.org (lead's email on file updated)");
    expect(within(screen.getByTestId('brochure-request-r-6')).queryByText('Confirmed by team')).not.toBeInTheDocument();
  });
});
