import { useZoom, type ViewportStore } from '../canvas/viewportStore';
import { icons } from './icons';

interface Props {
  store: ViewportStore;
  onFit: () => void;
}

export function ZoomControls({ store, onFit }: Props) {
  const zoom = useZoom(store);
  return (
    <div className="zoom-controls" role="group" aria-label="Zoom">
      <button
        type="button"
        className="icon-btn"
        onClick={() => store.zoomAtCenter(1 / 1.25)}
        aria-label="Zoom out"
        title="Zoom out (−)"
      >
        {icons.minus}
      </button>
      <button
        type="button"
        className="zoom-readout"
        onClick={() => store.resetZoom()}
        title="Reset to 100% (0)"
        aria-label={`Zoom ${Math.round(zoom * 100)} percent. Reset to 100 percent`}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        className="icon-btn"
        onClick={() => store.zoomAtCenter(1.25)}
        aria-label="Zoom in"
        title="Zoom in (+)"
      >
        {icons.plus}
      </button>
      <span className="zoom-sep" aria-hidden="true" />
      <button
        type="button"
        className="icon-btn"
        onClick={onFit}
        aria-label="Fit board to screen"
        title="Fit to screen (1)"
      >
        {icons.fit}
      </button>
    </div>
  );
}
