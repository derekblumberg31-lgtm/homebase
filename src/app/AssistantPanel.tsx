import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { AssistantChat } from '../features/assistant/AssistantChat';
import { X } from '../ui/Icons';
import { useDialogFocus } from '../ui/overlays';

export function AssistantPanel({ nudge, leaving, onClose }: { nudge?: { text: string; href: string; label: string }; leaving: boolean; onClose: () => void }) {
  const ref = useDialogFocus(onClose, false);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const { pathname } = useLocation();
  const first = useRef(pathname);

  // Following a link from an answer closes the panel.
  useEffect(() => {
    if (pathname !== first.current) closeRef.current();
  }, [pathname]);

  return createPortal(
    <div ref={ref} className={`assistant-panel ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="assistant-panel-head">
        <h2 id={titleId}>Ask Homie</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <AssistantChat compact nudge={nudge} onNavigate={onClose} />
    </div>,
    document.body,
  );
}
