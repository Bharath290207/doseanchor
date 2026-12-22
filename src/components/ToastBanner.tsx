import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastBannerProps {
  toast: ToastItem | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  const toneStyles: Record<ToastTone, string> = {
    success: 'bg-[#102A43] text-white border-[#102A43]',
    info: 'bg-white text-[#102A43] border-slate-200 shadow-lg',
    warning: 'bg-amber-50 text-amber-950 border-amber-200 shadow-lg',
  };

  const Icon =
    toast.tone === 'success' ? CheckCircle2 : toast.tone === 'warning' ? AlertTriangle : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 z-50 flex justify-center lg:justify-end pointer-events-none"
    >
      <div
        className={`pointer-events-auto animate-sheet-up flex items-center gap-3 px-4 py-3 rounded-xl border max-w-md w-full lg:w-auto text-sm font-medium ${toneStyles[toast.tone]}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="flex-1">{toast.message}</span>
        <button
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 opacity-70 hover:opacity-100 transition-opacity shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
