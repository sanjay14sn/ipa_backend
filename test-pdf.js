const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');
const fs = require('fs');

async function run() {
  const imageBytes = fs.readFileSync('/Users/sanjaynaveen/ipa/ipabackend/src/modules/competitions/application/assets/certificate-template.png');
  const pdfDoc = await PDFDocument.create();
  const image = await pdfDoc.embedPng(imageBytes);
  const { width, height } = image.scale(1);
  const page = pdfDoc.addPage([width, height]);
  page.drawImage(image, { x: 0, y: 0, width, height });
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const drawText = (text, xPct, yPct, size) => {
    const textWidth = font.widthOfTextAtSize(text, size);
    const x = (width * xPct) - (textWidth / 2);
    const y = height * yPct;
    page.drawText(text, { x, y, size, font, color: rgb(0.1, 0.1, 0.1) });
  };
  drawText('HIDDEN STUDENT THREE', 0.5, 0.595, 24); 
  drawText('RL2', 0.35, 0.485, 18); 
  drawText('Abacus', 0.60, 0.485, 18); 
  drawText('Chennai T-Nagar', 0.48, 0.27, 18); 
  drawText('2026', 0.08, 0.10, 16);
  fs.writeFileSync('test-out.pdf', await pdfDoc.save());
}
run().catch(console.error);
