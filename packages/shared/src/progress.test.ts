import { requestProgress, roomRequestProgress } from './progress';

const states = (steps: Array<{ key: string; state: string }>) =>
  steps.map((step) => `${step.key}:${step.state}`);

describe('request progress', () => {
  it('shows a sent order as waiting for Karam', () => {
    const steps = requestProgress('SUBMITTED');
    expect(steps[0]).toEqual({ key: 'sent', label: 'Sent, waiting for Karam', state: 'current' });
    expect(steps.slice(1).every((step) => step.state === 'todo')).toBe(true);
  });

  it('marks earlier steps done and the current one current', () => {
    expect(states(requestProgress('DISPATCHED'))).toEqual([
      'sent:done',
      'accepted:done',
      'kitchen:done',
      'dispatched:current',
      'delivered:todo',
      'invoiced:todo',
    ]);
  });

  it('finishes an invoiced order with every step done', () => {
    expect(requestProgress('INVOICED').every((step) => step.state === 'done')).toBe(true);
  });

  it('stops a rejected or cancelled order at that step', () => {
    expect(states(requestProgress('REJECTED'))).toEqual(['sent:done', 'rejected:stopped']);
    expect(states(requestProgress('CANCELLED'))).toEqual(['sent:done', 'cancelled:stopped']);
  });

  it('starts a draft before sending', () => {
    expect(requestProgress('DRAFT')[0]).toMatchObject({ key: 'draft', state: 'current' });
  });
});

describe('room request progress', () => {
  it('waits for Karam, then is accepted, then has guests in', () => {
    expect(states(roomRequestProgress('SUBMITTED', false))).toEqual([
      'sent:current',
      'accepted:todo',
      'staying:todo',
    ]);
    expect(states(roomRequestProgress('ACCEPTED', false))).toEqual([
      'sent:done',
      'accepted:current',
      'staying:todo',
    ]);
    expect(states(roomRequestProgress('ACCEPTED', true))).toEqual([
      'sent:done',
      'accepted:done',
      'staying:current',
    ]);
  });

  it('stops at a rejection', () => {
    expect(states(roomRequestProgress('REJECTED', false))).toEqual([
      'sent:done',
      'rejected:stopped',
    ]);
  });
});
