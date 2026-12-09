import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, Prisma } from '../generated/prisma/client';
import { toLocalDate } from '../common/time';
import { expandSteps } from '../common/steps';
import { ShopsService } from '../shops/shops.service';
import { AppointmentRepository } from './repositories/appointment.repository';
import { AvailabilityService } from './availability.service';
import { BookAppointmentDto } from './dto/book-appointment.dto';
import { AppointmentResponse } from './dto/appointment.response';

const NOT_AVAILABLE = 'This time is not available';

/** The Postgres error code for an exclusion-constraint violation. */
const EXCLUSION_VIOLATION = '23P01';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly appointments: AppointmentRepository,
    private readonly availability: AvailabilityService,
    private readonly shops: ShopsService,
  ) {}

  async book(dto: BookAppointmentDto): Promise<AppointmentResponse> {
    const shop = await this.shops.getShop(dto.shopId);
    const service = await this.shops.getService(shop.id, dto.serviceId);
    const start = new Date(dto.start);
    const date = toLocalDate(start, shop.timezone);

    const staffId = dto.staffId ?? (await this.firstFreeStaffId(dto, date, start));
    const [staff] = await this.shops.getStaffWithHours(shop.id, staffId);
    const freeStarts = await this.availability.freeStarts(shop, staff, service, date, new Date());
    if (!freeStarts.some((free) => free.getTime() === start.getTime())) {
      throw new ConflictException(NOT_AVAILABLE);
    }

    const segments = expandSteps(start, service.steps);
    try {
      const appointment = await this.appointments.create(
        {
          shopId: shop.id,
          staffId: staff.id,
          serviceId: service.id,
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          startAt: start,
          endAt: segments[segments.length - 1].end,
        },
        segments,
      );
      return AppointmentResponse.from(appointment);
    } catch (error) {
      // Another request booked an overlapping busy step after the check above.
      if (hasErrorCode(error, EXCLUSION_VIOLATION)) {
        throw new ConflictException(NOT_AVAILABLE);
      }
      throw error;
    }
  }

  async cancel(id: string): Promise<AppointmentResponse> {
    const appointment = await this.appointments.findById(id);
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }
    if (appointment.status === AppointmentStatus.cancelled) {
      return AppointmentResponse.from(appointment);
    }
    return AppointmentResponse.from(await this.appointments.cancel(id));
  }

  private async firstFreeStaffId(dto: BookAppointmentDto, date: string, start: Date): Promise<string> {
    const [day] = await this.availability.getAvailability(dto.shopId, { serviceId: dto.serviceId, date, days: 1 });
    const slot = day.slots.find((s) => s.start === start.toISOString());
    if (!slot) {
      throw new ConflictException(NOT_AVAILABLE);
    }
    return slot.staffIds[0];
  }
}

/** True when Postgres rejected the statement with this error code (Prisma puts it in the driver adapter error). */
function hasErrorCode(error: unknown, code: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }
  const cause = (error.meta?.driverAdapterError as { cause?: { originalCode?: string } } | undefined)?.cause;
  return cause?.originalCode === code;
}
