import { useEffect, useState } from 'react';
import { RotateCcw, RotateCw, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, X, RefreshCw } from 'lucide-react';

interface ImageViewerModalProps {
  open: boolean;
  images: string[];
  initialIndex: number;
  rotations?: Record<number, number>;
  onRotatePersist?: (index: number, angle: number) => void;
  onClose: () => void;
}

export function ImageViewerModal({
  open,
  images,
  initialIndex,
  rotations,
  onRotatePersist,
  onClose,
}: ImageViewerModalProps) {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [localRotations, setLocalRotations] = useState<Record<number, number>>(rotations || {});

  useEffect(() => {
    setIndex(initialIndex);
    setZoom(1);
    setLocalRotations(rotations || {});
  }, [initialIndex, open, rotations]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) setIndex((i) => (i + 1) % images.length);
      if (e.key === 'ArrowLeft' && images.length > 1) setIndex((i) => (i - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, images.length, onClose]);

  if (!open || images.length === 0) return null;

  const angle = localRotations[index] || 0;

  const handleRotate = (delta: number) => {
    const nextAngle = ((angle + delta) % 360 + 360) % 360;
    setLocalRotations((prev) => ({ ...prev, [index]: nextAngle }));
    onRotatePersist?.(index, nextAngle);
  };

  return (
    <div
      className="modal-backdrop"
      style={{ background: 'rgba(10, 14, 12, 0.9)', padding: '1rem' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bildevisning"
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '1rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn"
          style={{ position: 'absolute', top: 0, right: 0 }}
          onClick={onClose}
          aria-label="Lukk bilde"
        >
          <X size={20} />
        </button>

        <div
          style={{
            flex: 1,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
          }}
        >
          {images.length > 1 && (
            <button
              type="button"
              className="icon-btn"
              style={{ marginRight: '0.75rem' }}
              onClick={() => {
                setZoom(1);
                setIndex((i) => (i - 1 + images.length) % images.length);
              }}
              aria-label="Forrige bilde"
            >
              <ChevronLeft size={20} />
            </button>
          )}

          <img
            src={images[index]}
            alt={`Oppskriftsbilde ${index + 1}`}
            style={{
              maxHeight: '76dvh',
              maxWidth: '82vw',
              borderRadius: '12px',
              transform: `scale(${zoom}) rotate(${angle}deg)`,
              transition: 'transform 0.18s ease',
              objectFit: 'contain',
            }}
          />

          {images.length > 1 && (
            <button
              type="button"
              className="icon-btn"
              style={{ marginLeft: '0.75rem' }}
              onClick={() => {
                setZoom(1);
                setIndex((i) => (i + 1) % images.length);
              }}
              aria-label="Neste bilde"
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>

        <div className="row" style={{ background: 'var(--surface)', padding: '0.45rem 0.75rem', borderRadius: '999px' }}>
          <button type="button" className="icon-btn" onClick={() => handleRotate(-90)} title="Roter venstre">
            <RotateCcw size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} title="Zoom ut">
            <ZoomOut size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setZoom(1)} title="Tilbakestill zoom">
            <RefreshCw size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} title="Zoom inn">
            <ZoomIn size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={() => handleRotate(90)} title="Roter høyre">
            <RotateCw size={16} />
          </button>
          {images.length > 1 && (
            <span style={{ fontSize: '0.85rem', padding: '0 0.4rem', color: 'var(--ink-secondary)' }}>
              {index + 1} / {images.length}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
