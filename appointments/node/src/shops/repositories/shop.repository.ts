import { Injectable } from '@nestjs/common';
import { Shop, TimeOff } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Step, totalDuration } from '../../common/steps';
import { ServiceWithSteps, ShopWithCatalog, StaffWithHours, STEPS_IN_ORDER } from '../shops.types';

@Injectable()
export class ShopRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAllWithCatalog(): Promise<ShopWithCatalog[]> {
    return this.prisma.shop.findMany({
      orderBy: { name: 'asc' },
      include: {
        staff: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
        services: {
          select: { id: true, name: true, durationMin: true, priceCents: true, steps: STEPS_IN_ORDER },
          orderBy: { name: 'asc' },
        },
      },
    });
  }

  findShop(shopId: string): Promise<Shop | null> {
    return this.prisma.shop.findUnique({ where: { id: shopId } });
  }

  findService(shopId: string, serviceId: string): Promise<ServiceWithSteps | null> {
    return this.prisma.service.findFirst({ where: { id: serviceId, shopId }, include: { steps: STEPS_IN_ORDER } });
  }

  /** Replaces all steps of a service and sets its duration to the sum of the steps, in one transaction. */
  replaceSteps(serviceId: string, steps: Step[]): Promise<ServiceWithSteps> {
    return this.prisma.service.update({
      where: { id: serviceId },
      data: {
        durationMin: totalDuration(steps),
        steps: {
          deleteMany: {},
          create: steps.map((step, position) => ({ position, kind: step.kind, durationMin: step.durationMin })),
        },
      },
      include: { steps: STEPS_IN_ORDER },
    });
  }

  /** All staff of the shop, or only `staffId` when it is given. */
  findStaffWithHours(shopId: string, staffId?: string): Promise<StaffWithHours[]> {
    return this.prisma.staff.findMany({
      where: { shopId, ...(staffId && { id: staffId }) },
      include: { workingHours: true },
      orderBy: { name: 'asc' },
    });
  }

  findTimeOff(staffIds: string[], from: Date, to: Date): Promise<TimeOff[]> {
    return this.prisma.timeOff.findMany({
      where: { staffId: { in: staffIds }, startAt: { lt: to }, endAt: { gt: from } },
      orderBy: { startAt: 'asc' },
    });
  }
}
