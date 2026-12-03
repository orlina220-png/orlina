'use client';

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { AlertTriangle, Trash2, Info, CheckCircle2, X } from 'lucide-react';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  type?: 'danger' | 'warning' | 'info' | 'success';
  isAlert?: boolean;
}

interface DialogState extends ConfirmOptions {
  isOpen: boolean;
  resolve?: (value: boolean) => void;
}

interface ConfirmContextType {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  alert: (options: ConfirmOptions | string) => Promise<void>;
}

const ConfirmDialogContext = createContext<ConfirmContextType | null>(null);

export function useConfirm() {
  const context = useContext(ConfirmDialogContext);
  if (!context) {
    throw new Error('useConfirm must be used within a ConfirmDialogProvider');
  }
  return context;
}

export function ConfirmDialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<DialogState>({
    isOpen: false,
    message: '',
  });

  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback((options: ConfirmOptions | string): Promise<boolean> => {
    return new Promise((resolve) => {
      const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
      setDialog({
        isOpen: true,
        title: opts.title || 'Confirm Action',
        message: opts.message,
        confirmText: opts.confirmText || 'Confirm',
        cancelText: opts.cancelText || 'Cancel',
        type: opts.type || 'danger',
        isAlert: false,
        resolve,
      });
    });
  }, []);

  const alert = useCallback((options: ConfirmOptions | string): Promise<void> => {
    return new Promise((resolve) => {
      const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
      setDialog({
        isOpen: true,
        title: opts.title || 'Notification',
        message: opts.message,
        confirmText: opts.confirmText || 'OK',
        cancelText: '',
        type: opts.type || 'info',
        isAlert: true,
        resolve: () => resolve(),
      });
    });
  }, []);

  const handleClose = useCallback((result: boolean) => {
    setDialog((prev) => {
      if (prev.resolve) {
        prev.resolve(result);
      }
      return { ...prev, isOpen: false, resolve: undefined };
    });
  }, []);

  // Keyboard navigation & body scroll lock
  useEffect(() => {
    if (!dialog.isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus cancel button by default for safety on destructive actions
    setTimeout(() => {
      if (dialog.isAlert) {
        confirmButtonRef.current?.focus();
      } else {
        cancelButtonRef.current?.focus();
      }
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dialog.isOpen, dialog.isAlert, handleClose]);

  return (
    <ConfirmDialogContext.Provider value={{ confirm, alert }}>
      {children}

      {dialog.isOpen && (
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="luxury-dialog-title"
        >
          {/* Elegant Backdrop with Blur */}
          <div
            className="fixed inset-0 bg-[#2D121C]/65 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
            onClick={() => handleClose(false)}
          />

          {/* Luxury Boutique Modal Card */}
          <div className="relative w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 border border-[#E9D9DE] shadow-2xl overflow-hidden z-10 animate-in zoom-in-95 duration-200 font-sans">
            
            {/* Top decorative accent */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#A56A78] via-[#532735] to-[#A56A78]" />

            {/* Close Button */}
            <button
              type="button"
              onClick={() => handleClose(false)}
              className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center text-center">
              {/* Luxury Icon Badge */}
              <div className="mb-4">
                {dialog.type === 'danger' && (
                  <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shadow-sm">
                    <Trash2 className="w-7 h-7" strokeWidth={1.8} />
                  </div>
                )}
                {dialog.type === 'warning' && (
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm">
                    <AlertTriangle className="w-7 h-7" strokeWidth={1.8} />
                  </div>
                )}
                {dialog.type === 'info' && (
                  <div className="w-14 h-14 rounded-2xl bg-[#532735]/10 border border-[#532735]/20 flex items-center justify-center text-[#532735] shadow-sm">
                    <Info className="w-7 h-7" strokeWidth={1.8} />
                  </div>
                )}
                {dialog.type === 'success' && (
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-sm">
                    <CheckCircle2 className="w-7 h-7" strokeWidth={1.8} />
                  </div>
                )}
              </div>

              {/* Eyebrow */}
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#A56A78] mb-1">
                ORLINA BOUTIQUE
              </span>

              {/* Title */}
              <h3
                id="luxury-dialog-title"
                className="font-serif text-xl sm:text-2xl font-bold text-[#532735] mb-2 leading-tight"
              >
                {dialog.title}
              </h3>

              {/* Message */}
              <p className="text-xs sm:text-sm text-gray-600 leading-relaxed max-w-sm mb-6 whitespace-pre-line">
                {dialog.message}
              </p>

              {/* Action Buttons */}
              <div className={`w-full flex gap-3 ${dialog.isAlert ? 'justify-center' : 'justify-end'}`}>
                {!dialog.isAlert && (
                  <button
                    ref={cancelButtonRef}
                    type="button"
                    onClick={() => handleClose(false)}
                    className="flex-1 py-3 px-5 rounded-full border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold shadow-sm transition-all active:scale-[0.98]"
                  >
                    {dialog.cancelText}
                  </button>
                )}

                <button
                  ref={confirmButtonRef}
                  type="button"
                  onClick={() => handleClose(true)}
                  className={`flex-1 py-3 px-6 rounded-full text-xs font-bold text-white shadow-md transition-all active:scale-[0.98] ${
                    dialog.type === 'danger'
                      ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/20'
                      : dialog.type === 'warning'
                      ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/20'
                      : 'bg-[#532735] hover:bg-[#A56A78] shadow-[#532735]/20'
                  }`}
                >
                  {dialog.confirmText}
                </button>
              </div>

            </div>

          </div>
        </div>
      )}
    </ConfirmDialogContext.Provider>
  );
}
