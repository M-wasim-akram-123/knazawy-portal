import type { RequestStatus } from './enums';
import type { RoomRequestStatus } from './rooms';

/**
 * Where a request stands, as steps both sides read the same way: the airline sees "Sent, waiting
 * for Karam" and Karam sees the same line. A rejected or cancelled request stops at that step.
 */

export type ProgressState = 'done' | 'current' | 'todo' | 'stopped';

export interface ProgressStep {
  key: string;
  /** English label; screens translate it. */
  label: string;
  state: ProgressState;
}

const MEAL_STEPS: Array<[string, string, RequestStatus[]]> = [
  ['sent', 'Sent to Karam', ['SUBMITTED']],
  ['accepted', 'Accepted', ['ACCEPTED']],
  ['kitchen', 'In the kitchen', ['IN_PRODUCTION']],
  ['dispatched', 'On the way', ['DISPATCHED']],
  ['delivered', 'Delivered', ['DELIVERED']],
  ['invoiced', 'Invoiced', ['INVOICED']],
];

export function requestProgress(status: RequestStatus): ProgressStep[] {
  if (status === 'DRAFT') {
    return [
      { key: 'draft', label: 'Draft, not sent yet', state: 'current' },
      ...MEAL_STEPS.map(([key, label]) => ({ key, label, state: 'todo' as const })),
    ];
  }
  if (status === 'REJECTED' || status === 'CANCELLED') {
    return [
      { key: 'sent', label: 'Sent to Karam', state: 'done' },
      {
        key: status === 'REJECTED' ? 'rejected' : 'cancelled',
        label: status === 'REJECTED' ? 'Rejected' : 'Cancelled',
        state: 'stopped',
      },
    ];
  }
  const at = MEAL_STEPS.findIndex(([, , statuses]) => statuses.includes(status));
  return MEAL_STEPS.map(([key, label], index) => ({
    key,
    label: index === 0 && at === 0 ? 'Sent, waiting for Karam' : label,
    state:
      index < at
        ? 'done'
        : index === at
          ? index === MEAL_STEPS.length - 1
            ? 'done'
            : 'current'
          : 'todo',
  }));
}

export function roomRequestProgress(
  status: RoomRequestStatus,
  guestsCheckedIn: boolean,
): ProgressStep[] {
  if (status === 'DRAFT') {
    return [
      { key: 'draft', label: 'Draft, not sent yet', state: 'current' },
      { key: 'sent', label: 'Sent to Karam', state: 'todo' },
      { key: 'accepted', label: 'Accepted', state: 'todo' },
      { key: 'staying', label: 'Guests checked in', state: 'todo' },
    ];
  }
  if (status === 'REJECTED' || status === 'CANCELLED') {
    return [
      { key: 'sent', label: 'Sent to Karam', state: 'done' },
      {
        key: status === 'REJECTED' ? 'rejected' : 'cancelled',
        label: status === 'REJECTED' ? 'Rejected' : 'Cancelled',
        state: 'stopped',
      },
    ];
  }
  if (status === 'SUBMITTED') {
    return [
      { key: 'sent', label: 'Sent, waiting for Karam', state: 'current' },
      { key: 'accepted', label: 'Accepted', state: 'todo' },
      { key: 'staying', label: 'Guests checked in', state: 'todo' },
    ];
  }
  return [
    { key: 'sent', label: 'Sent to Karam', state: 'done' },
    { key: 'accepted', label: 'Accepted', state: guestsCheckedIn ? 'done' : 'current' },
    { key: 'staying', label: 'Guests checked in', state: guestsCheckedIn ? 'current' : 'todo' },
  ];
}
