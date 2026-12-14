import { useEffect } from 'react';

export function Toast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(onDismiss, 4200);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div className="toast-layer" aria-live="polite" aria-atomic="true">
      {toast && (
        <div className={`toast is-${toast.tone}`} key={toast.id}>
          <p>{toast.message}</p>
          <button type="button" onClick={onDismiss} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
