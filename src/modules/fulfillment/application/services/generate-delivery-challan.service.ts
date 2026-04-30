import { Injectable } from '@nestjs/common';

@Injectable()
export class GenerateDeliveryChallanService {
  async execute(orderId: number) {
    return `generated/delivery-challan-order-${orderId}.pdf`;
  }
}
