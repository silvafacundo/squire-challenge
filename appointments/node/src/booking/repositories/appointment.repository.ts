import { Injectable } from '@nestjs/common';
import { AppointmentStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Interval } from '../../common/time';
import { Segment } from '../../common/steps';
import { AppointmentWithSegments, AppointmentWithService, SEGMENTS_IN_ORDER } from '../booking.types';

@Injectable()
export class AppointmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates the appointment and its segments in one statement, so both are saved or neither is. */
  create(data: Prisma.AppointmentUncheckedCreateInput, segments: Segment[]): Promise<AppointmentWithSegments> {
    return this.prisma.appointment.create({
      data: {
        ...data,
        segments: {
          create: segments.map((segment) => ({
            staffId: data.staffId,
            kind: segment.kind,
            startAt: segment.start,
            endAt: segment.end,
          })),
        },
      },
      include: { segments: SEGMENTS_IN_ORDER },
    });
  }

  findById(id: string): Promise<AppointmentWithSegments | null> {
    return this.prisma.appointment.findUnique({ where: { id }, include: { segments: SEGMENTS_IN_ORDER } });
  }

  /** Sets the status to cancelled and deletes the segments, so the time is free again. */
  async cancel(id: string): Promise<AppointmentWithSegments> {
    const [, appointment] = await this.prisma.$transaction([
      this.prisma.appointmentSegment.deleteMany({ where: { appointmentId: id } }),
      this.prisma.appointment.update({
        where: { id },
        data: { status: AppointmentStatus.cancelled },
        include: { segments: SEGMENTS_IN_ORDER },
      }),
    ]);
    return appointment;
  }

  /** Busy segments of these staff members that overlap [from, to). Only booked appointments have segments. */
  async findBusyOverlapping(staffIds: string[], from: Date, to: Date): Promise<Interval[]> {
    const rows = await this.prisma.appointmentSegment.findMany({
      where: { staffId: { in: staffIds }, kind: 'busy', startAt: { lt: to }, endAt: { gt: from } },
      select: { startAt: true, endAt: true },
    });
    return rows.map((row) => ({ start: row.startAt, end: row.endAt }));
  }

  /** Appointments in any status that overlap [from, to), with the service name and the segments. */
  findWithServiceOverlapping(staffIds: string[], from: Date, to: Date): Promise<AppointmentWithService[]> {
    return this.prisma.appointment.findMany({
      where: { staffId: { in: staffIds }, startAt: { lt: to }, endAt: { gt: from } },
      include: { service: { select: { name: true } }, segments: SEGMENTS_IN_ORDER },
      orderBy: { startAt: 'asc' },
    });
  }
}
