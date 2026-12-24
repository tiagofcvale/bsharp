import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Camera, Keyboard, ScanBarcode, X } from 'lucide-react';
import {
  createRetailBarcodeReader,
  isValidRetailBarcode,
  normalizeBarcode,
  type BarcodeReaderInstance,
} from '@/services';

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
  subtitle = 'Point your camera at an EAN-13 or EAN-8 barcode, or enter it below.',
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
      setManualError('Enter a valid 8 to 14-digit barcode (e.g., EAN-13 or EAN-8).');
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-honey)] text-[#0F0F12]">
              <ScanBarcode className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">{title}</h2>
              <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition hover:opacity-90"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Camera Viewfinder */}
        <div className="relative mt-4 aspect-video w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#0F0F12]">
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
              <div className="relative h-28 w-64 rounded-xl border-2 border-[var(--brand-honey)]/90 shadow-[0_0_0_9999px_rgba(15,15,18,0.38)]">
                <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-[var(--brand-honey)] opacity-85" />
              </div>
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-[#FAF8F5]">
              <Camera className="h-7 w-7 animate-pulse text-[var(--brand-honey)]" />
              <span className="text-xs font-medium">Starting camera…</span>
            </div>
          )}

          {(cameraState === 'denied' || cameraState === 'unavailable') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-[#FAF8F5]">
              <AlertCircle className="h-7 w-7 text-[var(--brand-honey)]" />
              <p className="text-xs font-medium">
                {cameraState === 'denied'
                  ? 'Camera permission was blocked. Use manual barcode entry below.'
                  : 'Camera is unavailable on this device. Enter the barcode manually below.'}
              </p>
            </div>
          )}
        </div>

        {/* Manual Barcode Fallback (US-05) */}
        <form onSubmit={handleManualSubmit} className="mt-4">
          <label
            htmlFor="manual-barcode-input"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]"
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            Manual Barcode Fallback (EAN-13 / EAN-8)
          </label>
          <div className="flex gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="e.g. 5601234567890"
              value={manualCode}
              onChange={(e) => {
                setManualCode(e.target.value);
                if (manualError) setManualError(null);
              }}
              className="h-12 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:border-[var(--brand-honey)] focus:outline-none"
            />
            <button
              type="submit"
              className="h-12 rounded-xl bg-[var(--brand-honey)] px-5 text-sm font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
            >
              Look Up
            </button>
          </div>
          {manualError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--status-critical)]">
              {manualError}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
