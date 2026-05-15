import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { CreateOrderDto } from '../application/dto/create-order.dto';
import { PreviewInvoiceDto } from '../application/dto/preview-invoice.dto';
import { CreateCustomOrderDto } from '../application/dto/create-custom-order.dto';
import { CreateOrderService } from '../application/services/create-order.service';
import { OrderPricingService } from '../application/services/order-pricing.service';
import { OrderQueryService } from '../application/services/order-query.service';
import { CancelOrderService } from '../application/services/cancel-order.service';

class PreviewCIInvoiceDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  instructorIds: number[];
}

class CreateCIOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  instructorIds: number[];

  @IsOptional()
  @IsString()
  notes?: string;
}

class AvailableItemsDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds: number[];
}

@Controller('order')
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class OrderManagementFranchiseeAuthController {
  constructor(
    private readonly createOrder: CreateOrderService,
    private readonly pricing: OrderPricingService,
    private readonly queries: OrderQueryService,
    private readonly cancelOrder: CancelOrderService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.queries.listForFranchise(user.franchiseId, {
      page,
      limit,
      search,
      status,
    });
  }

  @Get('student-history/:studentId')
  studentHistory(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param('studentId', ParseIntPipe) studentId: number,
  ) {
    return this.queries.findStudentOrderHistory(studentId, user.franchiseId);
  }

  @Get(':id')
  detail(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.queries.findForFranchise(id, user.franchiseId);
  }

  @Post('available-items')
  availableItems(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: AvailableItemsDto,
  ) {
    return this.queries.listAvailableItemsForStudents(dto.studentIds, user.franchiseId);
  }

  @Post('custom/preview-invoice')
  previewCustomInvoice(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateCustomOrderDto,
  ) {
    return this.pricing.previewCustomOrder(
      { studentIds: dto.studentIds, customItems: dto.customItems },
      user.franchiseId,
    );
  }

  @Post('custom')
  createCustomOrder(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateCustomOrderDto,
  ) {
    return this.createOrder.executeCustom(dto, user.franchiseId, user.sub);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.cancelOrder.executeForFranchisee(id, user.sub, user.franchiseId);
  }

  @Post()
  create(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateOrderDto,
  ) {
    return this.createOrder.executeUnified(dto, user.franchiseId, user.sub);
  }

  @Post('ci/preview-invoice')
  previewCIInvoice(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: PreviewCIInvoiceDto,
  ) {
    return this.pricing.previewForInstructors(dto.instructorIds, user.franchiseId);
  }

  @Post('ci')
  createCIOrder(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateCIOrderDto,
  ) {
    return this.createOrder.executeForInstructors(dto, user.franchiseId, user.sub);
  }
}
