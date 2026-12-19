import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getTitleInference } from '@/lib/api';
import SenioritySelect from './SenioritySelect';
jest.mock('@/lib/api', () => ({ getTitleInference: jest.fn() }));
beforeEach(() => jest.resetAllMocks());

it('previews a recognized title using backend inference', async () => {
  getTitleInference.mockResolvedValue({ data: { seniority: 'Director' } });
  render(<SenioritySelect value="" jobTitle="Regional Sales Director" onChange={jest.fn()} />);
  expect(await screen.findByText('Detected: Director')).toBeInTheDocument();
  expect(getTitleInference).toHaveBeenCalledWith('Regional Sales Director');
});

it('leaves unmatched seniority unset and permits a manual override', async () => {
  getTitleInference.mockResolvedValue({ data: { seniority: null } });
  const onChange = jest.fn();
  render(<SenioritySelect value="" jobTitle="Plant Head" onChange={onChange} />);
  expect(await screen.findByText('Seniority not set: no matching level in this job title.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Seniority'), { target: { value: 'Manager' } });
  expect(onChange).toHaveBeenCalledWith('Manager');
});

it('ignores a stale detection response after the title changes', async () => {
  let resolveFirst;
  getTitleInference.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ data: { seniority: 'Manager' } });
  const { rerender } = render(<SenioritySelect value="" jobTitle="Sales Director" onChange={jest.fn()} />);
  await waitFor(() => expect(getTitleInference).toHaveBeenCalledWith('Sales Director'));
  rerender(<SenioritySelect value="" jobTitle="Sales Manager" onChange={jest.fn()} />);
  expect(await screen.findByText('Detected: Manager')).toBeInTheDocument();
  await act(async () => resolveFirst({ data: { seniority: 'Director' } }));
  expect(screen.queryByText('Detected: Director')).not.toBeInTheDocument();
});

it('shows a manual seniority as selected even without a job title', () => {
  render(<SenioritySelect value="VP" jobTitle="" onChange={jest.fn()} />);
  expect(screen.getByText('Using selected seniority: VP')).toBeInTheDocument();
  expect(screen.queryByText(/Seniority not set/)).not.toBeInTheDocument();
});
