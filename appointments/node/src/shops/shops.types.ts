import { Prisma } from '../generated/prisma/client';

export type StaffWithHours = Prisma.StaffGetPayload<{ include: { workingHours: true } }>;

export const STEPS_IN_ORDER = {
  select: { kind: true, durationMin: true },
  orderBy: { position: 'asc' },
} as const satisfies Prisma.Service$stepsArgs;

export type ServiceWithSteps = Prisma.ServiceGetPayload<{ include: { steps: typeof STEPS_IN_ORDER } }>;

export type ShopWithCatalog = Prisma.ShopGetPayload<{
  include: {
    staff: { select: { id: true; name: true } };
    services: { select: { id: true; name: true; durationMin: true; priceCents: true; steps: typeof STEPS_IN_ORDER } };
  };
}>;
