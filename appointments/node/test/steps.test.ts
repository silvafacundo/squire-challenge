import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { expandSteps, fits, Step, stepsProblem, totalDuration } from '../src/common/steps';

const at = (hhmm: string) => new Date(`2026-12-10T${hhmm}:00.000Z`);
const span = (from: string, to: string) => ({ start: at(from), end: at(to) });
const busy = (durationMin: number): Step => ({ kind: 'busy', durationMin });
const free = (durationMin: number): Step => ({ kind: 'free', durationMin });

// Color: 30 busy, 45 free, 15 busy.
const COLOR = [busy(30), free(45), busy(15)];
const WORKING = span('09:00', '17:00');

describe('expandSteps', () => {
  it('places the steps back to back', () => {
    assert.deepEqual(expandSteps(at('10:00'), COLOR), [
      { kind: 'busy', ...span('10:00', '10:30') },
      { kind: 'free', ...span('10:30', '11:15') },
      { kind: 'busy', ...span('11:15', '11:30') },
    ]);
    assert.equal(totalDuration(COLOR), 90);
  });
});

describe('stepsProblem', () => {
  it('accepts valid steps', () => {
    assert.equal(stepsProblem(COLOR), null);
    assert.equal(stepsProblem([busy(30)]), null);
  });

  it('rejects empty steps, bad durations, and free steps at the edges', () => {
    assert.match(stepsProblem([])!, /at least one step/);
    assert.match(stepsProblem([busy(0)])!, /at least 1 minute/);
    assert.match(stepsProblem([free(10), busy(10)])!, /first and the last/);
    assert.match(stepsProblem([busy(10), free(10)])!, /first and the last/);
  });
});

describe('fits', () => {
  const check = (start: string, steps: Step[], bookedBusy = [] as ReturnType<typeof span>[], timeOff = [] as ReturnType<typeof span>[]) =>
    fits({ segments: expandSteps(at(start), steps), working: WORKING, bookedBusy, timeOff });

  it('lets a short service use the free step of a booked appointment', () => {
    // A color at 10:00 is busy 10:00-10:30 and 11:15-11:30.
    const booked = [span('10:00', '10:30'), span('11:15', '11:30')];
    assert.equal(check('10:30', [busy(30)], booked), true);
    assert.equal(check('10:45', [busy(30)], booked), true);
    assert.equal(check('11:00', [busy(30)], booked), false);
  });

  it('lets a free step overlap a busy step of a booked appointment', () => {
    // A haircut is booked 10:30-11:00. A color at 10:00 has its free step there.
    assert.equal(check('10:00', COLOR, [span('10:30', '11:00')]), true);
  });

  it('rejects a busy step on a busy step', () => {
    assert.equal(check('10:00', COLOR, [span('10:15', '10:45')]), false);
    assert.equal(check('10:00', COLOR, [span('11:20', '11:40')]), false);
  });

  it('accepts touching intervals', () => {
    assert.equal(check('10:00', [busy(30)], [span('09:30', '10:00'), span('10:30', '11:00')]), true);
  });

  it('rejects time off anywhere in the full span, the free step included', () => {
    assert.equal(check('10:00', COLOR, [], [span('10:45', '11:00')]), false);
    assert.equal(check('10:00', COLOR, [], [span('11:30', '12:00')]), true);
  });

  it('rejects a span outside the working hours', () => {
    assert.equal(check('08:45', [busy(30)]), false);
    assert.equal(check('15:45', COLOR), false);
    assert.equal(check('15:30', COLOR), true);
  });
});
