import { useEffect, useRef } from 'react';

const FOCUSABLE = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// Sheets can stack (a room, then review on top). Only the top one owns Escape.
const openSheets = [];

/**
 * A bottom sheet on phones and a side panel on wide screens.
 * Handles Escape, focus trapping, focus restore and background scroll.
 */
export function Sheet({ labelledBy, onClose, children }) {
  const panel = useRef(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const node = panel.current;
    const token = Symbol('sheet');
    openSheets.push(token);

    const first = node?.querySelector('[data-autofocus]') ?? node?.querySelector(FOCUSABLE);
    first?.focus({ preventScroll: true });

    function onKeyDown(event) {
      if (openSheets[openSheets.length - 1] !== token) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = Array.from(node.querySelectorAll(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      const index = openSheets.indexOf(token);
      if (index !== -1) openSheets.splice(index, 1);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="sheet-layer">
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={panel}>
        <div className="sheet-grip" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
