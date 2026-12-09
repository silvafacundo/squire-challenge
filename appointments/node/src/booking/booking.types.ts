import { Prisma } from '../generated/prisma/client';
import { LocalDate } from '../common/time';
import { AppointmentResponse } from './dto/appointment.response';

export const SEGMENTS_IN_ORDER = {
  select: { kind: true, startAt: true, endAt: true },
  orderBy: { startAt: 'asc' },
} as const satisfies Prisma.Appointment$segmentsArgs;

export type AppointmentWithSegments = Prisma.AppointmentGetPayload<{ include: { segments: typeof SEGMENTS_IN_ORDER } }>;

export type AppointmentWithService = Prisma.AppointmentGetPayload<{
  include: { service: { select: { name: true } }; segments: typeof SEGMENTS_IN_ORDER };
}>;

export interface Slot {
  start: string;
  staffIds: string[];
}

export interface DayAvailability {
  date: LocalDate;
  slots: Slot[];
}

export interface ScheduleInterval {
  start: string;
  end: string;
}

export interface StaffSchedule {
  id: string;
  name: string;
  workingHours: ScheduleInterval | null;
  timeOff: (ScheduleInterval & { reason: string | null })[];
  appointments: (AppointmentResponse & { serviceName: string })[];
}

export interface ScheduleDay {
  date: LocalDate;
  timezone: string;
  staff: StaffSchedule[];
}
