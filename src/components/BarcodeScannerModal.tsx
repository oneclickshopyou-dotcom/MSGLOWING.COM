import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Camera } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (value: string) => void;
  title?: string;
}

export function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  title = 'Scan Waybill Barcode',
}: BarcodeScannerModalProps) {
  const containerId = 'ms-glowing-qr-reader';
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    let cancelled = false;

    const timer = setTimeout(() => {
      if (cancelled) return;
      try {
        const scanner = new Html5Qrcode(containerId);
        scannerRef.current = scanner;
        scanner
          .start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 250, height: 140 } },
            (decodedText) => {
              onScan(decodedText.trim());
              onClose();
            },
            () => {
              // Ignore per-frame decode misses
            }
          )
          .catch((err) => {
            if (!cancelled) {
              setErrorMsg(
                err instanceof Error
                  ? err.message
                  : 'Unable to access camera. Check browser camera permissions.'
              );
            }
          });
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Camera scanner failed to initialize.');
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) {
        scanner
          .stop()
          .then(() => scanner.clear())
          .catch(() => {
            // Already stopped
          });
      }
    };
  }, [open, onClose, onScan]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[140] bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl overflow-hidden border border-neutral-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <Camera className="w-4 h-4" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          {errorMsg ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
              {errorMsg}
            </div>
          ) : (
            <div
              id={containerId}
              className="w-full rounded-xl overflow-hidden bg-neutral-950 min-h-[240px]"
            />
          )}
          <p className="text-xs text-neutral-500 mt-3 text-center">
            Point your camera at the courier waybill barcode or QR code.
          </p>
        </div>
      </div>
    </div>
  );
}
