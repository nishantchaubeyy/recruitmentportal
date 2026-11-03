const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');

const LOGO_PATH = path.join(__dirname, '..', 'assets', 'dypiu-logo.png');
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'To be confirmed');

/** One-page offer letter. offer: { designation, salary, joiningDate, respondBy, terms, issuedAt }, candidate: { name }, ref. */
function generateOfferLetterPdf({ offer, candidateName, applicationNumber, position, department }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: 60, right: 60 } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // The logo (382x149) already carries the crest and wordmark, so the text sits to its right, clear of it.
    const logoHeight = 54;
    const logoWidth = Math.round(logoHeight * (382 / 149));
    if (fs.existsSync(LOGO_PATH)) {
      try { doc.image(LOGO_PATH, 60, 36, { height: logoHeight }); } catch { /* logo is optional */ }
    }
    const textX = 60 + logoWidth + 18;
    doc.fillColor('#153D30').font('Helvetica-Bold').fontSize(15).text('D Y Patil International University', textX, 50, { width: 535 - textX });
    doc.fillColor('#64748b').font('Helvetica').fontSize(9).text('Akurdi, Pune, Maharashtra  |  www.dypiu.ac.in', textX, 72, { width: 535 - textX });
    doc.moveTo(60, 104).lineTo(535, 104).strokeColor('#078052').lineWidth(1.5).stroke();

    doc.fillColor('#1e293b').font('Helvetica').fontSize(10);
    doc.text(`Ref: ${applicationNumber}/OFFER`, 60, 122);
    doc.text(`Date: ${fmt(offer.issuedAt || new Date())}`, 60, 122, { align: 'right', width: 475 });

    doc.font('Helvetica-Bold').fontSize(12).text('OFFER OF APPOINTMENT', 60, 154, { align: 'center', width: 475 });

    doc.font('Helvetica').fontSize(11).moveDown(1.5);
    doc.text(`Dear ${candidateName},`);
    doc.moveDown(0.8);
    doc.text(
      `With reference to your application and the subsequent interview, we are pleased to offer you the position of ${offer.designation}`
      + `${department ? ` in ${department}` : ''} at D Y Patil International University, Pune.`,
      { align: 'justify' }
    );
    doc.moveDown(0.8);

    const rows = [
      ['Position applied for', position],
      ['Designation offered', offer.designation],
      ['Pay / emoluments', offer.salary || 'As per university norms'],
      ['Proposed date of joining', fmt(offer.joiningDate)],
      ['Please respond by', fmt(offer.respondBy)]
    ];
    let y = doc.y;
    for (const [k, v] of rows) {
      doc.font('Helvetica-Bold').fontSize(10.5).text(k, 70, y, { width: 170 });
      doc.font('Helvetica').text(String(v), 245, y, { width: 290 });
      y = Math.max(doc.y, y + 18) + 4;
    }
    doc.y = y + 6;
    doc.x = 60;

    if (offer.terms) {
      doc.font('Helvetica-Bold').fontSize(10.5).text('Terms and conditions', 60);
      doc.font('Helvetica').fontSize(10).text(offer.terms, { align: 'justify', width: 475 });
      doc.moveDown(0.8);
    }

    doc.font('Helvetica').fontSize(10.5).text(
      'This offer is subject to satisfactory verification of your original documents, certificates and references. '
      + 'Please sign in to the recruitment portal to accept or decline this offer by the date mentioned above.',
      60, doc.y, { align: 'justify', width: 475 }
    );
    doc.moveDown(2.5);
    doc.font('Helvetica-Bold').text('Registrar', 60);
    doc.font('Helvetica').text('D Y Patil International University, Pune');

    doc.end();
  });
}

module.exports = { generateOfferLetterPdf };
