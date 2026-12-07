import { countdown } from '../src/utils/countdown';
import { classStatus } from '../src/utils/portalStatus';
import { matchesSelectSearch } from '../src/utils/selectSearch';
const now = Date.parse('2026-12-07T12:00:00Z');
for (const [deadline, expected] of [['2026-12-07T13:02:03Z', '01:02:03'], ['2026-12-06T13:00:00Z', '00:00:00'], ['2026-12-09T13:00:00Z', '2d 01:00:00'], ['2026-12-07T17:30:01+05:30', '00:00:01']]) {
  if (countdown(deadline, now) !== expected) throw new Error(`Incorrect countdown: ${deadline}`);
}
if (new Set(['completed','cancelled','scheduled'].map(status => classStatus(status).className)).size !== 3) throw new Error('Statuses need distinct colour classes');
if (classStatus('scheduled').label !== 'Upcoming') throw new Error('Scheduled classes should display Upcoming');
for (const query of ['singh', 'VERM000123', 'pardeep VERM', 'PARDEEP']) {
  if (!matchesSelectSearch('Pardeep Singh · VERM000123 · pardeeps01', query)) throw new Error('Student identifier search failed');
}
if (matchesSelectSearch('Pardeep Singh', 'Arjun')) throw new Error('Non-matching student must be excluded');
if (!matchesSelectSearch('École College', 'ecole')) throw new Error('Accent-insensitive search failed');
console.log('Countdown, status colour mapping and student search checks passed.');
