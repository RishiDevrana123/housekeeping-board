import { randomUUID } from 'node:crypto';
import { addDays, isoDate } from './dates.js';

export const STAFF = [
  { id: 'maria', name: 'Maria Santos', initials: 'MS' },
  { id: 'aisha', name: 'Aisha Khan', initials: 'AK' },
  { id: 'deepa', name: 'Deepa Nair', initials: 'DN' },
  { id: 'luca', name: 'Luca Bianchi', initials: 'LB' },
];

export const staffNames = STAFF.map((s) => s.name);

const id = (prefix) => `${prefix}_${randomUUID().slice(0, 8)}`;

/**
 * Ten believable rooms. Dates are relative to the day the board is first
 * created, so the demo always has someone arriving today.
 */
export function createSeed() {
  const today = isoDate();
  const created = new Date().toISOString();

  const room = (number, floor, type, status, extra = {}) => ({
    id: number,
    number,
    floor,
    type,
    status,
    guest: null,
    notes: [],
    noServiceOn: null,
    expectedArrival: null,
    lastEventAt: null,
    updatedAt: created,
    ...extra,
  });

  const guest = (name, arrival, departure, party, checkedOutAt = null) => ({
    name,
    arrival,
    departure,
    party,
    checkedOutAt,
  });

  // Realistic, already-in-the-past checkout times, whatever hour the server boots.
  const minutesAgo = (n) => {
    const at = new Date(Date.now() - n * 60_000);
    const earliest = new Date(`${today}T00:05:00`);
    return (at < earliest ? earliest : at).toISOString();
  };

  const rooms = [
    room('101', 1, 'King · garden view', 'occupied', {
      guest: guest('Aarav Mehta', addDays(today, -2), today, 2),
      notes: [{ id: id('n'), text: 'Late checkout requested by phone.', at: created, source: 'staff' }],
    }),
    room('102', 1, 'Twin · courtyard', 'ready', {
      // Arriving today: this room sorts first in its group.
      expectedArrival: today,
    }),
    room('103', 1, 'Queen · courtyard', 'dirty', {
      guest: guest('Sofia Rossi', addDays(today, -3), today, 1, minutesAgo(170)),
      notes: [],
    }),
    room('104', 2, 'King · balcony', 'occupied', {
      guest: guest('Daniel Okafor', today, addDays(today, 3), 2),
    }),
    room('105', 2, 'Twin · city view', 'dirty', {
      guest: guest('Hannah Weber', addDays(today, -4), today, 1, minutesAgo(100)),
    }),
    room('106', 2, 'Queen · city view', 'ready'),
    room('201', 3, 'Suite · terrace', 'occupied', {
      guest: guest('Priya Nair', addDays(today, -1), addDays(today, 2), 3),
      notes: [{ id: id('n'), text: 'Crib set up in the bedroom.', at: created, source: 'staff' }],
    }),
    room('202', 3, 'King · terrace', 'occupied', {
      guest: guest('Marco Bianchi', addDays(today, -1), addDays(today, 4), 2),
      noServiceOn: today,
      notes: [
        {
          id: id('n'),
          text: 'Guest asked to skip housekeeping today.',
          at: created,
          source: 'guest_request',
        },
      ],
    }),
    room('203', 3, 'Queen · garden view', 'ready'),
    room('204', 3, 'Twin · garden view', 'dirty', {
      guest: guest('Yuki Tanaka', addDays(today, -2), today, 2, minutesAgo(215)),
      expectedArrival: today,
    }),
  ];

  const tasks = [
    {
      id: id('t'),
      roomId: '103',
      kind: 'cleaning',
      title: 'Departure clean',
      status: 'open',
      assignee: 'Maria Santos',
      priority: 'normal',
      source: 'checkout',
      createdAt: created,
      completedAt: null,
    },
    {
      id: id('t'),
      roomId: '105',
      kind: 'cleaning',
      title: 'Departure clean',
      status: 'open',
      assignee: null,
      priority: 'normal',
      source: 'checkout',
      createdAt: created,
      completedAt: null,
    },
    {
      id: id('t'),
      roomId: '202',
      kind: 'request',
      title: 'Extra pillows',
      status: 'open',
      assignee: 'Aisha Khan',
      priority: 'normal',
      source: 'guest_request',
      createdAt: created,
      completedAt: null,
    },
    {
      id: id('t'),
      roomId: '204',
      kind: 'cleaning',
      title: 'Departure clean',
      status: 'open',
      assignee: 'Deepa Nair',
      priority: 'normal',
      source: 'checkout',
      createdAt: created,
      completedAt: null,
    },
  ];

  return {
    version: 1,
    seededAt: created,
    staff: STAFF,
    rooms,
    tasks,
    requests: [],
    events: [],
  };
}
