import { useMemo, useState } from 'react';
import { renderArtSvg, type NewBoardObject } from '@collabspace/shared';
import {
  ASSETS,
  CATEGORIES,
  LICENSE_NOTE,
  PALETTES,
  loadFavourites,
  loadRecents,
  pushRecent,
  searchAssets,
  toggleFavourite,
  type Asset,
  type AssetCategory,
} from '../assets/library';

type Tab = AssetCategory | 'all' | 'favourites' | 'recent';

interface Props {
  /** Adds the built objects to the board; returns a message when it could not. */
  onInsert: (objects: NewBoardObject[]) => { ok: boolean; message?: string };
  onClose: () => void;
}

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'recent', label: 'Recent' },
  ...CATEGORIES,
];

const DEFAULT_ACCENT = '#6d5ef0';

function Preview({ asset, objects }: { asset: Asset; objects: NewBoardObject[] }) {
  const pad = 10;
  const w = asset.width + pad * 2;
  const h = asset.height + pad * 2;
  const art = objects.length === 1 && objects[0]?.type === 'image' ? objects[0] : null;
  if (art) {
    const svg = renderArtSvg(art.src, 160, 100, `p-${asset.id}`);
    if (svg) {
      return (
        <img
          className="asset-thumb"
          alt=""
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
        />
      );
    }
  }
  return (
    <svg
      className="asset-thumb"
      viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {objects.map((o, i) => {
        if (o.type === 'rectangle')
          return (
            <rect
              key={i}
              x={o.x}
              y={o.y}
              width={o.width}
              height={o.height}
              rx={o.radius ?? 0}
              fill={o.fill}
              stroke={o.stroke}
              strokeWidth={o.strokeWidth}
            />
          );
        if (o.type === 'ellipse')
          return (
            <ellipse
              key={i}
              cx={o.x + o.width / 2}
              cy={o.y + o.height / 2}
              rx={o.width / 2}
              ry={o.height / 2}
              fill={o.fill}
              stroke={o.stroke}
              strokeWidth={o.strokeWidth}
            />
          );
        if (o.type === 'line' || o.type === 'arrow')
          return (
            <line
              key={i}
              x1={o.x}
              y1={o.y}
              x2={o.x + o.dx}
              y2={o.y + o.dy}
              stroke={o.stroke}
              strokeWidth={o.strokeWidth}
              strokeLinecap="round"
            />
          );
        if (o.type === 'text')
          return (
            <text
              key={i}
              x={o.x + o.width / 2}
              y={o.y + o.height / 2}
              fontSize={o.fontSize}
              fill={o.color}
              textAnchor="middle"
              dominantBaseline="central"
              fontWeight={600}
            >
              {o.text}
            </text>
          );
        return null;
      })}
    </svg>
  );
}

/**
 * The asset library: search, categories, favourites, recents, preview and one-click insertion.
 * Favourites and recents live in this browser only (localStorage, optional).
 */
export function AssetLibrary({ onInsert, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [paletteId, setPaletteId] = useState('original');
  const [accent, setAccent] = useState<string>(DEFAULT_ACCENT);
  const [favs, setFavs] = useState(loadFavourites);
  const [recents, setRecents] = useState(loadRecents);
  const [message, setMessage] = useState<string | null>(null);

  const palette = PALETTES.find((p) => p.id === paletteId) ?? PALETTES[0]!;
  const results = useMemo(
    () => searchAssets(query, tab, favs, recents),
    [query, tab, favs, recents],
  );
  const accents = useMemo(() => {
    const list = [DEFAULT_ACCENT, '#e11d48', '#f59e0b', '#16a34a', '#0ea5e9', '#1f2937'];
    return list;
  }, []);

  const insert = (asset: Asset) => {
    const res = onInsert(asset.build({ palette, accent }));
    setMessage(res.ok ? null : (res.message ?? 'That could not be added.'));
    if (res.ok) setRecents((r) => pushRecent(r, asset.id));
  };

  return (
    <aside className="assets" aria-label="Asset library">
      <div className="assets-head">
        <strong>Assets</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close assets">
          ×
        </button>
      </div>
      <input
        type="search"
        className="assets-search"
        placeholder="Search assets"
        aria-label="Search assets"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="assets-tabs" role="tablist" aria-label="Asset categories">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className="assets-tab"
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="assets-opts">
        <label>
          Palette
          <select
            aria-label="Asset palette"
            value={paletteId}
            onChange={(e) => setPaletteId(e.target.value)}
          >
            {PALETTES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <div className="assets-accents" role="group" aria-label="Accent colour">
          {accents.map((c) => (
            <button
              key={c}
              type="button"
              className="assets-accent"
              style={{ background: c }}
              aria-label={`Accent ${c}`}
              aria-pressed={accent === c}
              onClick={() => setAccent(c)}
            />
          ))}
        </div>
      </div>
      {message && (
        <p className="assets-msg" role="alert">
          {message}
        </p>
      )}
      <ul className="assets-grid">
        {results.map((a) => {
          const objects = a.build({ palette, accent });
          const fav = favs.includes(a.id);
          return (
            <li key={a.id} className="asset">
              <button
                type="button"
                className="asset-add"
                onClick={() => insert(a)}
                aria-label={`Add ${a.name}`}
                title={`Add ${a.name}`}
              >
                <Preview asset={a} objects={objects} />
                <span className="asset-name">{a.name}</span>
              </button>
              <button
                type="button"
                className="asset-fav"
                aria-pressed={fav}
                aria-label={`${fav ? 'Unfavourite' : 'Favourite'} ${a.name}`}
                onClick={() => setFavs((f) => toggleFavourite(f, a.id))}
              >
                {fav ? '★' : '☆'}
              </button>
            </li>
          );
        })}
      </ul>
      {results.length === 0 && (
        <p className="assets-empty">
          {tab === 'favourites'
            ? 'Star an asset to keep it here.'
            : tab === 'recent'
              ? 'Assets you add appear here.'
              : `No assets match “${query}”.`}
        </p>
      )}
      <p className="assets-note">
        {LICENSE_NOTE} {ASSETS.length} assets.
      </p>
    </aside>
  );
}
