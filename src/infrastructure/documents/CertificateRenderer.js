const path = require('node:path');
const { PDFDocument } = require('pdfkit');

class CertificateRenderer {
  constructor({ publicWebUrl }) {
    this.publicWebUrl = publicWebUrl;
  }

  render(certificate) {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4', layout: 'landscape', margin: 40,
        info: { Title: `Сертификат ${certificate.number}`, Author: 'ПрофКурс', CreationDate: new Date(certificate.issuedAt) },
      });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('error', reject);
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.font(path.join(__dirname, 'fonts', 'NotoSerif-Regular.ttf'));
      const width = doc.page.width;
      doc.rect(0, 0, width, doc.page.height).fill('#f5f3ea');
      doc.lineWidth(2).rect(24, 24, width - 48, doc.page.height - 48).stroke('#184d3c');
      const centered = (text, y, size, height) => {
        text = String(text).replace(/\s+/gu, ' ').trim();
        doc.fontSize(size);
        while (doc.heightOfString(text, { width: width - 140 }) > height && size > 10) doc.fontSize(--size);
        doc.fillColor('#173d30').text(text, 70, y, { width: width - 140, align: 'center' });
      };
      centered('ПРОФКУРС', 55, 16, 25);
      centered('СЕРТИФИКАТ', 95, 34, 55);
      centered('об успешном прохождении учебной программы', 151, 14, 30);
      centered(certificate.studentName || 'Слушатель (сертификат старого формата)', 205, 26, 72);
      centered(certificate.courseTitle || 'Учебная программа', 294, 22, 76);
      centered(`Объём программы: ${certificate.durationHours ?? 'не указан'} ч.`, 388, 13, 30);
      centered(`№ ${certificate.number}  ·  ${new Date(certificate.issuedAt).toLocaleDateString('ru-RU', { timeZone: 'UTC' })}`, 425, 12, 30);
      if (this.publicWebUrl) {
        const url = `${this.publicWebUrl.replace(/\/$/, '')}/certificates/verify/${certificate.number}`;
        doc.fontSize(10).fillColor('#184d3c').text('Проверить запись в реестре платформы', 70, 467,
          { width: width - 140, align: 'center', link: url, underline: true });
      }
      centered('Учебный проект. Не является документом государственного образца.', 520, 9, 20);
      doc.end();
    });
  }
}

module.exports = CertificateRenderer;
