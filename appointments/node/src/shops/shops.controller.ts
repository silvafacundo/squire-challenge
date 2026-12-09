import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ShopsService } from './shops.service';
import { ServiceWithSteps, ShopWithCatalog } from './shops.types';
import { ReplaceStepsDto } from './dto/replace-steps.dto';

@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  @Get()
  list(): Promise<ShopWithCatalog[]> {
    return this.shops.listWithCatalog();
  }

  @Put(':shopId/services/:serviceId/steps')
  replaceSteps(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('serviceId', ParseUUIDPipe) serviceId: string,
    @Body() dto: ReplaceStepsDto,
  ): Promise<ServiceWithSteps> {
    return this.shops.replaceSteps(shopId, serviceId, dto.steps);
  }
}
