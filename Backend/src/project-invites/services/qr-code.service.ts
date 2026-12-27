import { Injectable } from '@nestjs/common';
import QRCode from 'qrcode';

@Injectable()
export class QrCodeService {
  async generatePngBuffer(content: string): Promise<Buffer> {
    return QRCode.toBuffer(content, {
      type: 'png',
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#031427',
        light: '#FFFFFF',
      },
    });
  }

  async generatePngDataUrl(content: string): Promise<string> {
    return QRCode.toDataURL(content, {
      type: 'image/png',
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#031427',
        light: '#FFFFFF',
      },
    });
  }
}
