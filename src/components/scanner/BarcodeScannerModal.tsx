import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Search, X } from 'lucide-react';
import {
  createRetailBarcodeReader,
  isValidRetailBarcode,
  normalizeBarcode,
  type BarcodeReaderInstance,
} from '@/services';
import { BeeLoader, BorderBeam } from '@/components/ui';

export interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
  title?: string;
  subtitle?: string;
  createReader?: () => Promise<BarcodeReaderInstance>;
}

type CameraState = 'starting' | 'scanning' | 'unavailable' | 'denied';

export function BarcodeScannerModal(props: BarcodeScannerModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <BarcodeScannerDialog {...props} />;
}

function BarcodeScannerDialog({
  onClose,
  onDetected,
  title = 'Scan Product Barcode',
  subtitle = 'Aponta a câmara para o código EAN ou escreve abaixo.',
  createReader = createRetailBarcodeReader,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectedRef = useRef(onDetected);

  const [cameraState, setCameraState] = useState<CameraState>('starting');
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    let mediaStream: MediaStream | null = null;
    let scanTimer: ReturnType<typeof setTimeout> | null = null;

    const stopHardware = () => {
      if (scanTimer !== null) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      if (mediaStream) {
        for (const track of mediaStream.getTracks()) {
          track.stop();
        }
        mediaStream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startCameraAndScan = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setCameraState('unavailable');
        }
        return;
      }

      try {
        const [stream, reader] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          }),
          createReader(),
        ]);

        if (cancelled) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        mediaStream = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => undefined);
        }

        setCameraState('scanning');

        const pollFrame = async () => {
          if (cancelled) return;
          const activeVideo = videoRef.current;

          if (activeVideo && activeVideo.readyState >= 2) {
            try {
              const results = await reader.detect(activeVideo);
              if (!cancelled && results.length > 0) {
                const candidate = normalizeBarcode(results[0].rawValue ?? '');
                if (isValidRetailBarcode(candidate)) {
                  if (typeof navigator.vibrate === 'function') {
                    navigator.vibrate(35);
                  }
                  stopHardware();
                  onDetectedRef.current(candidate);
                  return;
                }
              }
            } catch {
              // Ignore transient frame decode errors and continue scanning
            }
          }

          if (!cancelled) {
            scanTimer = setTimeout(pollFrame, 180);
          }
        };

        scanTimer = setTimeout(pollFrame, 200);
      } catch (err) {
        if (cancelled) return;
        const isDenied =
          err instanceof DOMException &&
          (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        setCameraState(isDenied ? 'denied' : 'unavailable');
      }
    };

    void startCameraAndScan();

    return () => {
      cancelled = true;
      stopHardware();
    };
  }, [createReader]);

  const handleManualSubmit = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeBarcode(manualCode);
    if (!isValidRetailBarcode(normalized)) {
      setManualError('Enter a valid 8 to 14-digit barcode.');
      return;
    }
    setManualError(null);
    onDetected(normalized);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl border border-neutral-800 bg-[#121215] p-5 text-neutral-100 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">{title}</h2>
            <p className="mt-0.5 text-xs text-neutral-400">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-neutral-400 transition hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        {/* Focused Dark Camera Viewfinder with Stylized Amber Corners & BorderBeam */}
        <div className="relative mt-4 aspect-video w-full overflow-hidden rounded-2xl bg-[#09090B] ring-1 ring-neutral-800">
          <BorderBeam
            active={cameraState === 'scanning'}
            borderWidth={1.5}
            duration={4}
            className="z-10"
          />
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${
              cameraState === 'scanning' ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {cameraState === 'scanning' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="relative h-28 w-64">
                {/* 4 Stylized Amber Viewfinder Corners */}
                <span className="absolute top-0 left-0 h-5 w-5 rounded-tl-md border-t-2 border-l-2 border-[#F59E0B]" />
                <span className="absolute top-0 right-0 h-5 w-5 rounded-tr-md border-t-2 border-r-2 border-[#F59E0B]" />
                <span className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-md border-b-2 border-l-2 border-[#F59E0B]" />
                <span className="absolute right-0 bottom-0 h-5 w-5 rounded-br-md border-r-2 border-b-2 border-[#F59E0B]" />
                {/* Subtle Amber Scan Line */}
                <div className="absolute inset-x-4 top-1/2 h-px -translate-y-1/2 bg-[#F59E0B]/70" />
              </div>
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-neutral-200">
              <BeeLoader label="A iniciar câmara…" className="text-neutral-200" />
            </div>
          )}

          {(cameraState === 'denied' || cameraState === 'unavailable') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-neutral-300">
              <AlertCircle className="h-6 w-6 text-[#F59E0B]" aria-hidden="true" />
              <p className="text-xs leading-relaxed">
                {cameraState === 'denied'
                  ? 'Camera permission was blocked. Enter the barcode below.'
                  : 'Camera is unavailable on this device. Enter the barcode below.'}
              </p>
            </div>
          )}
        </div>

        {/* Simplified Manual Fallback */}
        <form onSubmit={handleManualSubmit} className="mt-4">
          <label
            htmlFor="manual-barcode-input"
            className="mb-1.5 block text-xs font-medium text-neutral-400"
          >
            Código EAN
          </label>
          <div className="flex gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="5601234567890"
              value={manualCode}
              onChange={(e) => {
                setManualCode(e.target.value);
                if (manualError) setManualError(null);
              }}
              className="h-10 flex-1 rounded-xl border border-neutral-800 bg-[#1A1A1F] px-3.5 font-mono text-sm tabular-nums text-white placeholder:text-neutral-500 focus:border-[#F59E0B] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#F59E0B] px-4 text-xs font-bold text-[#111111] transition hover:bg-[#FBBF24]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Pesquisar
            </button>
          </div>
          {manualError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-red-400">
              {manualError}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
