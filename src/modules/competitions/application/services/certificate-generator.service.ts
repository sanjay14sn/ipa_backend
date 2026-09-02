import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as fs from 'fs';
import * as path from 'path';

export interface CertificateData {
  studentName: string;
  levelName: string;
  programName: string;
  franchiseName: string;
  year: string;
}

@Injectable()
export class CertificateGeneratorService {
  private readonly logger = new Logger(CertificateGeneratorService.name);

  async generatePdf(data: CertificateData): Promise<Uint8Array> {
    try {
      const templatePath = path.join(
        process.cwd(),
        'src',
        'modules',
        'competitions',
        'application',
        'assets',
        'certificate-template.png',
      );
      
      if (!fs.existsSync(templatePath)) {
        this.logger.error(`Certificate template not found at ${templatePath}`);
        throw new InternalServerErrorException('Certificate template missing');
      }

      const imageBytes = fs.readFileSync(templatePath);
      const pdfDoc = await PDFDocument.create();
      
      const image = await pdfDoc.embedPng(imageBytes);
      const { width, height } = image.scale(1);

      const page = pdfDoc.addPage([width, height]);
      
      page.drawImage(image, {
        x: 0,
        y: 0,
        width,
        height,
      });

      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      
      // Helper to draw text centered at a specific X percentage and Y percentage
      // y-axis in pdf-lib goes from bottom (0) to top (height)
      const drawText = (text: string, xPct: number, yPct: number, size: number) => {
        const textWidth = font.widthOfTextAtSize(text, size);
        const x = (width * xPct) - (textWidth / 2);
        const y = height * yPct;
        page.drawText(text, { x, y, size, font, color: rgb(0.1, 0.1, 0.1) });
      };

      // Estimated positions based on the template structure
      drawText(data.studentName.toUpperCase(), 0.5, 0.595, 24); 
      
      drawText(data.levelName, 0.35, 0.485, 18); 
      drawText(data.programName, 0.60, 0.485, 18); 
      
      drawText(data.franchiseName, 0.48, 0.27, 18); 
      
      drawText(data.year, 0.08, 0.10, 16);

      return await pdfDoc.save();
    } catch (error) {
      this.logger.error('Failed to generate PDF certificate', error);
      throw new InternalServerErrorException('Failed to generate PDF certificate');
    }
  }
}
