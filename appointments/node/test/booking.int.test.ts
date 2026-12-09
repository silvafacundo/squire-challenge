// Integration tests against the database in DATABASE_URL. Each run creates its own shop and deletes it at the end.
// The tests build the services with `new`, because tsx does not emit the decorator metadata that Nest DI needs.
import 'dotenv/config';
import { strict as assert } from 'node:assert';
import { after, before, describe, it } from 'node:test';
import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShopRepository } from '../src/shops/repositories/shop.repository';
import { ShopsService } from '../src/shops/shops.service';
import { AppointmentRepository } from '../src/booking/repositories/appointment.repository';
import { AvailabilityService } from '../src/booking/availability.service';
import { AppointmentsService } from '../src/booking/appointments.service';
import { addDays, toLocalDate, wallClockToUtc } from '../src/common/time';

const TIMEZONE = 'America/New_York';
const prisma = new PrismaService();
const shops = new ShopsService(new ShopRepository(prisma));
const appointmentRepository = new AppointmentRepository(prisma);
const availability = new AvailabilityService(shops, appointmentRepository);
const appointments = new AppointmentsService(appointmentRepository, availability, shops);

// Two days from now, so that no slot is in the past.
const date = addDays(toLocalDate(new Date(), TIMEZONE), 2);
const at = (time: string) => wallClockToUtc(date, time, TIMEZONE);

let shopId: string;
let staffId: string;
let colorId: string;
let haircutId: string;

function book(serviceId: string, time: string) {
  return appointments.book({ shopId, serviceId, staffId, start: at(time).toISOString(), customerName: 'Test', customerPhone: '+15550100' });
}

async function freeTimes(serviceId: string): Promise<string[]> {
  const [day] = await availability.getAvailability(shopId, { serviceId, date, days: 1, staffId });
  return day.slots.map((slot) => slot.start);
}

before(async () => {
  const shop = await prisma.shop.create({ data: { name: 'Steps test shop', timezone: TIMEZONE } });
  shopId = shop.id;
  const staff = await prisma.staff.create({
    data: {
      shopId,
      name: 'Tester',
      workingHours: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '09:00', endTime: '17:00' })) },
      timeOff: { create: { startAt: at('13:00'), endAt: at('13:30'), reason: 'Lunch' } },
    },
  });
  staffId = staff.id;
  const color = await prisma.service.create({ data: { shopId, name: 'Color', durationMin: 1, priceCents: 1 } });
  const haircut = await prisma.service.create({ data: { shopId, name: 'Haircut', durationMin: 1, priceCents: 1 } });
  colorId = color.id;
  haircutId = haircut.id;
  await shops.replaceSteps(shopId, colorId, [
    { kind: 'busy', durationMin: 30 },
    { kind: 'free', durationMin: 45 },
    { kind: 'busy', durationMin: 15 },
  ]);
  await shops.replaceSteps(shopId, haircutId, [{ kind: 'busy', durationMin: 30 }]);
});

after(async () => {
  await prisma.appointment.deleteMany({ where: { shopId } });
  await prisma.timeOff.deleteMany({ where: { staffId } });
  await prisma.workingHours.deleteMany({ where: { staffId } });
  await prisma.staff.deleteMany({ where: { shopId } });
  await prisma.service.deleteMany({ where: { shopId } });
  await prisma.shop.delete({ where: { id: shopId } });
  await prisma.$disconnect();
});

describe('booking with service steps', () => {
  it('stores the steps and the total duration of a service', async () => {
    const color = await shops.getService(shopId, colorId);
    assert.equal(color.durationMin, 90);
    assert.deepEqual(color.steps.map((step) => step.kind), ['busy', 'free', 'busy']);
  });

  it('books a short service inside the free step of a booked appointment', async () => {
    const color = await book(colorId, '10:00');
    assert.equal(color.end, at('11:30').toISOString());
    assert.deepEqual(color.segments.map((segment) => segment.kind), ['busy', 'free', 'busy']);

    const times = await freeTimes(haircutId);
    assert.ok(times.includes(at('10:30').toISOString()));
    assert.ok(times.includes(at('10:45').toISOString()));
    assert.ok(!times.includes(at('10:15').toISOString()));
    assert.ok(!times.includes(at('11:00').toISOString()));

    await book(haircutId, '10:30');
    await assert.rejects(book(haircutId, '10:45'), ConflictException);
  });

  it('does not let the full span of a service overlap time off', async () => {
    const times = await freeTimes(colorId);
    // A color at 12:00 has its free step over lunch (13:00 to 13:30).
    assert.ok(!times.includes(at('12:00').toISOString()));
    assert.ok(times.includes(at('13:30').toISOString()));
  });

  it('accepts only one of many bookings for the same time at the same moment', async () => {
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => book(haircutId, '15:00')));
    const booked = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    assert.equal(booked.length, 1);
    for (const result of rejected) {
      assert.ok(result.reason instanceof ConflictException, `Expected a conflict, got ${result.reason}`);
    }
  });

  it('returns a conflict when another booking wins after the availability check', async () => {
    // This availability check always says yes, so the second insert reaches the database constraint.
    const alwaysFree = { freeStarts: async () => [at('16:30')] } as unknown as AvailabilityService;
    const racing = new AppointmentsService(appointmentRepository, alwaysFree, shops);
    const dto = { shopId, serviceId: haircutId, staffId, start: at('16:30').toISOString(), customerName: 'Test', customerPhone: '+1' };
    await racing.book(dto);
    await assert.rejects(racing.book(dto), ConflictException);
  });

  it('rejects overlapping busy segments in the database, without the availability check', async () => {
    const segment = { kind: 'busy' as const, start: at('16:00'), end: at('16:30') };
    const data = { shopId, staffId, serviceId: haircutId, customerName: 'Test', customerPhone: '+1', startAt: segment.start, endAt: segment.end };
    await appointmentRepository.create(data, [segment]);
    await assert.rejects(appointmentRepository.create(data, [segment]), /23P01|appointment_segments_no_busy_overlap/);
  });

  it('frees the time when an appointment is cancelled', async () => {
    const haircut = await book(haircutId, '14:00');
    assert.ok(!(await freeTimes(haircutId)).includes(at('14:00').toISOString()));

    const cancelled = await appointments.cancel(haircut.id);
    assert.equal(cancelled.status, 'cancelled');
    assert.deepEqual(cancelled.segments, []);
    assert.ok((await freeTimes(haircutId)).includes(at('14:00').toISOString()));
  });

  it('keeps the segments of booked appointments when the service steps change', async () => {
    await shops.replaceSteps(shopId, colorId, [{ kind: 'busy', durationMin: 60 }]);
    const segments = await prisma.appointmentSegment.findMany({
      where: { appointment: { shopId, serviceId: colorId } },
      orderBy: { startAt: 'asc' },
    });
    assert.deepEqual(segments.map((segment) => segment.kind), ['busy', 'free', 'busy']);
  });
});
