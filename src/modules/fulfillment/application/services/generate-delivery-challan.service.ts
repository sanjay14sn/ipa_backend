import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import puppeteer from 'puppeteer';
import { format } from 'date-fns';
import { resolveProjectRoot } from '@infra/paths/project-root';
import { OrderRecord } from '@order-management/infrastructure/persistence/order.model';
import { OrderLineRecord } from '@order-management/infrastructure/persistence/order-line.model';
import { OrderPaymentStatus, OrderType } from '@shared/enums/domain.enums';

function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}

@Injectable()
export class GenerateDeliveryChallanService {
  private readonly templatePath: string;
  private readonly outputDir: string;

  constructor() {
    const root = resolveProjectRoot();
    this.templatePath = path.join(root, 'uploads', 'dc.html');
    this.outputDir = path.join(root, 'uploads', 'delivery-challans');
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  async execute(
    orderId: number,
    verifiedBy?: string,
    carrier?: string,
  ): Promise<string> {
    const order = await OrderRecord.findByPk(orderId, {
      include: [
        { association: 'franchise' },
        {
          association: 'items',
          include: [
            { association: 'inventoryItem' },
            { association: 'student' },
          ],
        },
        { association: 'dispatchItems', required: false },
      ],
    });

    if (!order) {
      throw new Error(`Order ${orderId} not found for challan generation`);
    }

    const franchise = order.franchise!;
    const franchiseAddress = [
      franchise.address,
      franchise.city,
      franchise.state,
      franchise.pincode,
    ]
      .filter(Boolean)
      .join(', ');

    let items: Array<{
      serialNo: number;
      itemCode: string;
      itemName: string;
      orderQty: number;
      orderFor: string;
      status: string;
    }>;

    if (
      order.orderType === OrderType.CERTIFICATE_DISPATCH ||
      order.orderType === OrderType.ID_CARD_DISPATCH
    ) {
      const dispatchRows = ((order as any).dispatchItems ?? []) as Array<{
        itemType: string;
        studentId: number;
        studentName: string;
        rollNo: string;
        levelId: number | null;
        progressionId: number | null;
      }>;
      items = dispatchRows.map((item, idx) => {
        const isCert = item.itemType === 'CERTIFICATE';
        return {
          serialNo: idx + 1,
          itemCode: isCert
            ? `CERT/${item.progressionId ?? ''}`
            : `IDCARD/${item.studentId}`,
          itemName: isCert
            ? `Certificate – ${item.studentName} (Level ${item.levelId ?? '—'})`
            : `ID Card – ${item.studentName}`,
          orderQty: 1,
          orderFor: `${item.studentName} (${item.rollNo})`,
          status: 'Pending',
        };
      });
    } else {
      // Consolidate items by inventoryItemId, summing quantities
      const itemsMap = new Map<
        number,
        { itemCode: string; itemName: string; orderQty: number; orderFor: string }
      >();
      for (const line of (order.items ?? []) as OrderLineRecord[]) {
        const inv = line.inventoryItem!;
        const existing = itemsMap.get(line.inventoryItemId);
        if (existing) {
          existing.orderQty += line.quantity;
        } else {
          itemsMap.set(line.inventoryItemId, {
            itemCode: `IPA/ITM/${String(line.inventoryItemId).padStart(5, '0')}/11-12`,
            itemName: inv.name,
            orderQty: line.quantity,
            orderFor: line.studentId ? 'Student' : 'Instructor',
          });
        }
      }

      items = Array.from(itemsMap.values()).map((item, idx) => ({
        serialNo: idx + 1,
        ...item,
        status: 'Pending',
      }));
    }

    const totalAmount = Number(order.totalAmount ?? 0);
    const paymentMode =
      order.paymentStatus === OrderPaymentStatus.FREE ? 'Free' : 'Cash';

    const html = this.buildHtml({
      franchiseName: franchise.name,
      franchiseAddress,
      franchiseCode: `IPA/AN/ITM/OIL/${franchise.id}/884`,
      materialReqNo: order.referenceId,
      materialReqDate: format((order as any).createdAt ?? new Date(), 'dd/MM/yyyy'),
      personName: verifiedBy ?? 'Admin',
      courierName: carrier ?? '',
      items,
      royalty: 0,
      materialCost: totalAmount,
      registrationKitFee: 0,
      others: 0,
      total: totalAmount,
      paymentMode,
      narration: order.notes ?? '',
    });

    const filename = `${orderId}-${Date.now()}.pdf`;
    const filePath = path.join(this.outputDir, filename);

    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      await page.pdf({
        path: filePath,
        format: 'A4',
        printBackground: true,
        margin: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' },
      });
    } finally {
      await browser.close();
    }

    return `delivery-challans/${filename}`;
  }

  private buildHtml(data: {
    franchiseName: string;
    franchiseAddress: string;
    franchiseCode: string;
    materialReqNo: string;
    materialReqDate: string;
    personName: string;
    courierName: string;
    items: Array<{
      serialNo: number;
      itemCode: string;
      itemName: string;
      orderQty: number;
      orderFor: string;
      status: string;
    }>;
    royalty: number;
    materialCost: number;
    registrationKitFee: number;
    others: number;
    total: number;
    paymentMode: string;
    narration: string;
  }): string {
    if (!fs.existsSync(this.templatePath)) {
      throw new Error(`DC template not found at: ${this.templatePath}`);
    }

    let html = fs.readFileSync(this.templatePath, 'utf-8');

    html = html.replace('{{FRANCHISE_NAME}}', escapeHtml(data.franchiseName));
    html = html.replace(
      '{{FRANCHISE_ADDRESS}}',
      escapeHtml(data.franchiseAddress),
    );
    html = html.replace('{{CENTRE_CODE}}', escapeHtml(data.franchiseCode));
    html = html.replace('{{RENEWAL_STATUS}}', 'Yes');
    html = html.replace('{{ISSUE_NO}}', '');
    html = html.replace('{{DATE}}', escapeHtml(data.materialReqDate));
    html = html.replace('{{YOUR_REF}}', escapeHtml(data.materialReqNo));
    html = html.replace('{{MODE_OF_DELIVERY}}', 'Courier/Travels/Direct');
    html = html.replace('{{PERSON_NAME}}', escapeHtml(data.personName));
    html = html.replace('{{COURIER_NAME}}', escapeHtml(data.courierName));

    const itemRows = data.items
      .map(
        (item) =>
          `<tr>
            <td style="text-align: center;">${item.serialNo}</td>
            <td>${escapeHtml(item.itemCode)}</td>
            <td>${escapeHtml(item.itemName)}</td>
            <td style="text-align: center;">${item.orderQty.toFixed(2)}</td>
            <td>${escapeHtml(item.orderFor)}</td>
            <td>${escapeHtml(item.status)}</td>
          </tr>`,
      )
      .join('');

    html = html.replace(
      /(<th[^>]*>Item Code<\/th>[\s\S]*?<tbody>)[\s\S]*?(<\/tbody>)/,
      `$1${itemRows}$2`,
    );

    html = html.replace('{{ROYALTY}}', data.royalty.toFixed(2));
    html = html.replace('{{MATERIAL_COST}}', data.materialCost.toFixed(2));
    html = html.replace(
      '{{REG_KIT_FEE}}',
      data.registrationKitFee.toFixed(2),
    );
    html = html.replace('{{OTHERS}}', data.others.toFixed(2));
    html = html.replace('{{TOTAL}}', data.total.toFixed(2));
    html = html.replace('{{PAYMENT_MODE}}', escapeHtml(data.paymentMode));
    html = html.replace('{{NARRATION}}', escapeHtml(data.narration));

    return html;
  }
}
