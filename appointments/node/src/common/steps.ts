import { addMinutes, Interval, overlaps } from './time';

export type StepKind = 'busy' | 'free';

export interface Step {
  kind: StepKind;
  durationMin: number;
}

export interface Segment extends Interval {
  kind: StepKind;
}

/** The segments of a service that starts at `start`: one segment per step, back to back. */
export function expandSteps(start: Date, steps: Step[]): Segment[] {
  const segments: Segment[] = [];
  let cursor = start;
  for (const step of steps) {
    const end = addMinutes(cursor, step.durationMin);
    segments.push({ kind: step.kind, start: cursor, end });
    cursor = end;
  }
  return segments;
}

export function totalDuration(steps: Step[]): number {
  return steps.reduce((sum, step) => sum + step.durationMin, 0);
}

/** The reason the steps are not valid, or null when they are valid. */
export function stepsProblem(steps: Step[]): string | null {
  if (steps.length === 0) {
    return 'A service needs at least one step';
  }
  if (steps.some((step) => !Number.isInteger(step.durationMin) || step.durationMin <= 0)) {
    return 'Each step needs a duration of at least 1 minute';
  }
  if (steps[0].kind !== 'busy' || steps[steps.length - 1].kind !== 'busy') {
    return 'The first and the last step must be busy';
  }
  return null;
}

export interface FitInput {
  /** The candidate segments, from expandSteps. */
  segments: Segment[];
  working: Interval;
  /** Busy segments of appointments that are already booked. They block only busy candidate segments. */
  bookedBusy: Interval[];
  /** Time off. It blocks the full span of the candidate, free segments included. */
  timeOff: Interval[];
}

/** True when the candidate fits: the staff member works the full span, and nothing blocks it. */
export function fits({ segments, working, bookedBusy, timeOff }: FitInput): boolean {
  const span = { start: segments[0].start, end: segments[segments.length - 1].end };
  if (span.start < working.start || span.end > working.end) {
    return false;
  }
  if (timeOff.some((interval) => overlaps(span, interval))) {
    return false;
  }
  return segments
    .filter((segment) => segment.kind === 'busy')
    .every((segment) => !bookedBusy.some((interval) => overlaps(segment, interval)));
}
