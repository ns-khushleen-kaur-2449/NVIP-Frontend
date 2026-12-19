import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { updateProspect } from '@/lib/api';
import { detailLabel, leadDetailEntries } from '@/lib/leadDetails';
import EditLeadDialog, { changesFor, formFor } from './EditLeadDialog';

jest.mock('@/lib/api', () => ({ updateProspect: jest.fn(), getTitleInference: jest.fn().mockResolvedValue({ data: { seniority: null } }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

// A lead imported from a CSV: its extra columns were kept as details.
const ZOYA = {
  id: 'p-1', full_name: 'Zoya Mirza', email: 'zoya.mirza@example.com', phone: '+919000000030', source: 'Social Media',
  city: 'Delhi', state: 'Delhi', country: 'India',
  custom_fields: { vehicle_interested_in: 'Creta', fuel_type: 'Petrol', budget: 1200000, lead_owner: 'Ravi', legacy_stage: 'x' },
};

it('names a stored detail from its key', () => {
  expect(detailLabel('vehicle_interested_in')).toBe('Vehicle interested in');
  expect(detailLabel('budget_min')).toBe('Budget min');
});

it('lists every detail a lead has, and none of the internal keys', () => {
  expect(leadDetailEntries(ZOYA)).toEqual([
    { key: 'vehicle_interested_in', label: 'Vehicle interested in', value: 'Creta' },
    { key: 'fuel_type', label: 'Fuel type', value: 'Petrol' },
    { key: 'budget', label: 'Budget', value: '1200000' },
  ]);
});

it('shows the imported details and the location, and saves only what changed', async () => {
  updateProspect.mockResolvedValue({ data: {} });
  const onSaved = jest.fn();
  render(<EditLeadDialog open onOpenChange={jest.fn()} lead={ZOYA} onSaved={onSaved} />);
  expect(screen.getByLabelText('City')).toHaveValue('Delhi');
  expect(screen.getByLabelText('Country')).toHaveValue('India');
  expect(screen.getByLabelText('Vehicle interested in')).toHaveValue('Creta');
  expect(screen.getByLabelText('Fuel type')).toHaveValue('Petrol');
  expect(screen.getByLabelText('Budget')).toHaveValue('1200000');
  expect(screen.queryByLabelText('Legacy stage')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Fuel type'), { target: { value: 'Diesel' } });
  fireEvent.change(screen.getByLabelText('Budget'), { target: { value: '1500000' } });
  fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Gurugram' } });
  fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
  await waitFor(() => expect(updateProspect).toHaveBeenCalledWith('p-1', {
    city: 'Gurugram', custom_fields: { fuel_type: 'Diesel', budget: 1500000 },
  }));
});

it('still sends nothing for an Add Lead detail the lead never had, unless it is filled', () => {
  const before = formFor(ZOYA);
  expect(changesFor(before, { ...before })).toEqual({});
  expect(changesFor(before, { ...before, timeline: 'Next month' }).custom_fields).toEqual({ timeline: 'Next month' });
});

it('edits the department as a lead column; emptied, it is read from the job title again', async () => {
  updateProspect.mockResolvedValue({ data: {} });
  const lead = { ...ZOYA, job_title: 'Sales Manager', department: 'Sales' };
  render(<EditLeadDialog open onOpenChange={jest.fn()} lead={lead} onSaved={jest.fn()} />);
  expect(screen.getByLabelText('Department')).toHaveValue('Sales');
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'Finance' } });
  fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
  await waitFor(() => expect(updateProspect).toHaveBeenCalledWith('p-1', { department: 'Finance' }));

  const before = formFor(lead);
  expect(changesFor(before, { ...before, department: '' })).toEqual({ department: null });
});

it('sends "From job title" as no department, so the backend reads it from the title; a chosen one as is', async () => {
  updateProspect.mockResolvedValue({ data: {} });
  const lead = { ...ZOYA, job_title: 'Sales Manager', department: 'Finance' };
  const { unmount } = render(<EditLeadDialog open onOpenChange={jest.fn()} lead={lead} onSaved={jest.fn()} />);
  expect(screen.getByRole('option', { name: 'From job title' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
  await waitFor(() => expect(updateProspect).toHaveBeenLastCalledWith('p-1', { department: null }));
  unmount();

  render(<EditLeadDialog open onOpenChange={jest.fn()} lead={lead} onSaved={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'Marketing' } });
  fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
  await waitFor(() => expect(updateProspect).toHaveBeenLastCalledWith('p-1', { department: 'Marketing' }));
});

it('saves a chosen seniority without sending the job title', async () => {
  updateProspect.mockResolvedValue({ data: {} });
  const lead = { ...ZOYA, seniority: 'director', job_title: 'Sales Manager' };
  render(<EditLeadDialog open onOpenChange={jest.fn()} lead={lead} onSaved={jest.fn()} />);
  expect(screen.getByLabelText('Seniority')).toHaveValue('Director');
  expect(screen.getByLabelText('Job title')).toHaveValue('Sales Manager');
  fireEvent.change(screen.getByLabelText('Seniority'), { target: { value: 'VP' } });
  fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
  await waitFor(() => expect(updateProspect).toHaveBeenLastCalledWith('p-1', { seniority: 'VP' }));
});

it('shows an unknown seniority as Others without changing it on an unrelated edit', () => {
  const before = formFor({ ...ZOYA, seniority: 'Plant Head' });
  expect(before.seniority).toBe('Others');
  expect(changesFor(before, { ...before, city: 'Mumbai' })).toEqual({ city: 'Mumbai' });
});

it('lets a manual selection return to automatic inference', async () => {
  updateProspect.mockResolvedValue({ data: {} });
  const lead = { ...ZOYA, job_title: 'Sales Manager', seniority: 'VP', seniority_source: 'manual' };
  render(<EditLeadDialog open onOpenChange={jest.fn()} lead={lead} onSaved={jest.fn()} />);
  expect(screen.getByRole('option', { name: 'Automatic from job title' })).not.toBeDisabled();
  fireEvent.change(screen.getByLabelText('Seniority'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
  await waitFor(() => expect(updateProspect).toHaveBeenLastCalledWith('p-1', { seniority: null }));
});

it('keeps inferred seniority in automatic mode when the job title changes', () => {
  const before = formFor({ ...ZOYA, job_title: 'Sales Manager', seniority: 'Manager', seniority_source: 'job_title' });
  expect(before.seniority).toBe('');
  expect(changesFor(before, { ...before, job_title: 'Sales Director' })).toEqual({ job_title: 'Sales Director' });
});
