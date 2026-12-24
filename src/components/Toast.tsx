import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export function Toast({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const toneClasses =
    toast.tone === 'success'
      ? 'bg-neutral-900 text-white border-neutral-800'
      : toast.tone === 'error'
        ? 'bg-rose-700 text-white border-rose-600'
        : 'bg-neutral-800 text-white border-neutral-700';

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'error'
        ? AlertCircle
        : Info;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[150] px-4 w-full max-w-sm pointer-events-none">
      <div
        role="status"
        className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium ${toneClasses}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="flex-1 leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="opacity-70 hover:opacity-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
