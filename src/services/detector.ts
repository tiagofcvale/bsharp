export interface DetectedBarcode {
  rawValue: string;
  format?: string;
}

export interface BarcodeReaderInstance {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeReaderInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

const RETAIL_FORMATS = ['ean_13', 'ean_8', 'upc_a'] as const;

let wasmConfigured = false;

/**
 * Creates a barcode detector preferring the zero-overhead native OS `BarcodeDetector`
 * (available on Android Chrome) and lazily falling back to a locally bundled ZXing WASM
 * ponyfill so scanning works 100% offline across all browsers without external CDNs.
 */
export async function createRetailBarcodeReader(): Promise<BarcodeReaderInstance> {
  const NativeDetector = (
    globalThis as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }
  ).BarcodeDetector;

  if (typeof NativeDetector === 'function') {
    try {
      if (typeof NativeDetector.getSupportedFormats === 'function') {
        const supported = await NativeDetector.getSupportedFormats();
        if (supported.includes('ean_13') && supported.includes('ean_8')) {
          return new NativeDetector({ formats: [...RETAIL_FORMATS] });
        }
      } else {
        return new NativeDetector({ formats: [...RETAIL_FORMATS] });
      }
    } catch {
      // Fall through to bundled ZXing WASM ponyfill
    }
  }

  const [{ BarcodeDetector, setZXingModuleOverrides }, wasmUrlMod] =
    await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);

  if (!wasmConfigured) {
    const localWasmUrl = wasmUrlMod.default;
    setZXingModuleOverrides({
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? localWasmUrl : prefix + path,
    });
    wasmConfigured = true;
  }

  return new BarcodeDetector({ formats: [...RETAIL_FORMATS] });
}
