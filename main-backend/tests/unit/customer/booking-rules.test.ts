import { bookingDays, bookingsClash, fitsBookingHours, isTooFarAhead } from '../../../src/services/booking-rules.js';

const timezone = 'Asia/Colombo';

// Monday 28 December 2026, in Sri Lankan time (+05:30).
const visit = (start: string, end: string, date = '2026-12-28') => ({
  startsAt: new Date(`${date}T${start}:00+05:30`),
  endsAt: new Date(`${date}T${end}:00+05:30`),
});

describe('bookingsClash', () => {
  const existing = visit('19:00', '20:30');

  it.each([
    ['the same time', '19:00', '20:30', true],
    ['starting before and ending during it', '18:30', '20:00', true],
    ['starting during it', '20:00', '21:30', true],
    ['completely inside it', '19:15', '20:00', true],
    ['completely around it', '18:00', '21:30', true],
    ['ending as it starts, so there is no time to clean', '17:30', '19:00', true],
    ['starting one minute before cleaning ends', '20:44', '22:14', true],
    ['ending exactly 15 minutes before it', '17:15', '18:45', false],
    ['starting exactly 15 minutes after it', '20:45', '22:15', false],
  ])('%s', (_name, start, end, expected) => {
    const booking = visit(start, end);

    expect(bookingsClash(booking, existing)).toBe(expected);
    // The answer must not depend on which booking came first.
    expect(bookingsClash(existing, booking)).toBe(expected);
  });

  it('allows the same time on another day', () => {
    expect(bookingsClash(visit('19:00', '20:30', '2026-12-29'), existing)).toBe(false);
  });
});

describe('fitsBookingHours', () => {
  // Monday: 11 AM to 3 PM, then 6 PM to midnight. No other day is open.
  const bookingHours = [
    { weekday: 1, startMinute: 11 * 60, endMinute: 15 * 60 },
    { weekday: 1, startMinute: 18 * 60, endMinute: 24 * 60 },
  ];

  it.each([
    ['starts as we open', '11:00', '12:30', true],
    ['ends as we close', '13:30', '15:00', true],
    ['starts before we open', '10:30', '12:00', false],
    ['ends after we close', '14:00', '15:30', false],
    ['falls in the afternoon break', '15:30', '17:00', false],
  ])('%s', (_name, start, end, expected) => {
    expect(fitsBookingHours(visit(start, end), bookingHours, timezone)).toBe(expected);
  });

  it('allows a visit that ends at midnight', () => {
    const lateVisit = {
      startsAt: new Date('2026-12-28T22:30:00+05:30'),
      endsAt: new Date('2026-12-29T00:00:00+05:30'),
    };
    expect(fitsBookingHours(lateVisit, bookingHours, timezone)).toBe(true);
  });

  it('refuses a day we are closed', () => {
    expect(fitsBookingHours(visit('12:00', '13:30', '2026-12-29'), bookingHours, timezone)).toBe(false);
  });
});

describe('isTooFarAhead', () => {
  // Monday 28 December at 8 PM, so the last day is Monday 11 January.
  const now = new Date('2026-12-28T20:00:00+05:30');

  it.each([
    ['later today', '2026-12-28T21:00:00+05:30', false],
    ['late on the last day', '2027-01-11T23:45:00+05:30', false],
    ['just after midnight the next day', '2027-01-12T00:00:00+05:30', true],
  ])('%s', (_name, startsAt, expected) => {
    expect(isTooFarAhead(new Date(startsAt), now, timezone)).toBe(expected);
  });
});

describe('bookingDays', () => {
  // Open on Mondays only, from 6 PM to 10 PM.
  const bookingHours = [{ weekday: 1, startMinute: 18 * 60, endMinute: 22 * 60 }];
  const daysFrom = (now: string) => bookingDays(new Date(now), 120, bookingHours, timezone);

  it('lists every 15 minutes, up to two hours before closing', () => {
    const [monday] = daysFrom('2026-12-28T09:00:00+05:30');

    expect(monday.date).toBe('2026-12-28');
    expect(monday.times).toHaveLength(9);
    expect(monday.times[0]).toBe(new Date('2026-12-28T18:00:00+05:30').toISOString());
    expect(monday.times[8]).toBe(new Date('2026-12-28T20:00:00+05:30').toISOString());
  });

  it('includes the same day two weeks later, but nothing after it', () => {
    const dates = daysFrom('2026-12-28T09:00:00+05:30').map((day) => day.date);
    expect(dates).toEqual(['2026-12-28', '2027-01-04', '2027-01-11']);
  });

  it('leaves out times that have passed, including the one that is now', () => {
    const [monday] = daysFrom('2026-12-28T19:45:00+05:30');
    expect(monday.times).toEqual([new Date('2026-12-28T20:00:00+05:30').toISOString()]);
  });

  it('lists nothing when no booking hours are set', () => {
    expect(bookingDays(new Date(), 120, [], timezone)).toEqual([]);
  });
});
