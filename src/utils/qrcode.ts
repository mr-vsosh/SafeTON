import QRCodeLib from 'qrcode';

export interface QRCodeOptions {
  width?: number;
  margin?: number;
  darkColor?: string;
  lightColor?: string;
}

const DEFAULT_OPTIONS: Required<QRCodeOptions> = {
  width: 200,
  margin: 2,
  darkColor: '#000000',
  lightColor: '#FFFFFF',
};

export const generateQRCode = async (
  text: string,
  options: QRCodeOptions = {}
): Promise<string> => {
  if (!text) {
    throw new Error('Text is required for QR code generation');
  }

  const config = { ...DEFAULT_OPTIONS, ...options };

  try {
    return await QRCodeLib.toDataURL(text, {
      width: config.width,
      margin: config.margin,
      color: {
        dark: config.darkColor,
        light: config.lightColor,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    throw new Error(`Failed to generate QR code: ${message}`);
  }
};


