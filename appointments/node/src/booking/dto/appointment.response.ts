import { StepKind } from '../../common/steps';
import { AppointmentWithSegments } from '../booking.types';

export interface SegmentResponse {
  kind: StepKind;
  start: string;
  end: string;
}

export class AppointmentResponse {
  id: string;
  shopId: string;
  staffId: string;
  serviceId: string;
  customerName: string;
  customerPhone: string;
  start: string;
  end: string;
  status: string;
  /** The busy and free steps, with real times. Empty for a cancelled appointment. */
  segments: SegmentResponse[];

  static from(appointment: AppointmentWithSegments): AppointmentResponse {
    return {
      id: appointment.id,
      shopId: appointment.shopId,
      staffId: appointment.staffId,
      serviceId: appointment.serviceId,
      customerName: appointment.customerName,
      customerPhone: appointment.customerPhone,
      start: appointment.startAt.toISOString(),
      end: appointment.endAt.toISOString(),
      status: appointment.status,
      segments: appointment.segments.map((segment) => ({
        kind: segment.kind,
        start: segment.startAt.toISOString(),
        end: segment.endAt.toISOString(),
      })),
    };
  }
}
