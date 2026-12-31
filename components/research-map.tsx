'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeftIcon, XIcon } from '@phosphor-icons/react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './research-map.css';

import { getBusinessNicheLabel } from '@/lib/business-category';
import { displayCompanyName } from '@/lib/display-name';
import { canSeparate, clusterPoints, hasLocation, type Located } from '@/lib/map-points';
import { tileAttribution, tileUrl, type MapTheme } from '@/lib/map-tiles';
import type { ExternalBusiness } from '@/lib/osm';
import { springs } from './motion-primitives';
import { Button, buttonClass, Card, EmptyState } from './ui';

const MAX_ZOOM = 19;
/** A single company, or a very tight cluster, still opens with its surroundings in sight. */
const OPENING_ZOOM = 16;
const PADDING: L.PointTuple = [48, 48];

type Point = Located & { business: ExternalBusiness; label: string; niche: string };
/** What was tapped: one company, or several that no zoom can pull apart. */
type Selection = { ids: string[]; chosen: string | null };

export type ResearchMapProps<Item extends ExternalBusiness> = {
  apiKey: string;
  businesses: Item[];
  /** Where this unit is, when the company shows up more than once. */
  units: Map<string, string>;
  /** The same card as the list, with the same actions. */
  renderCard: (business: Item) => ReactNode;
  /** Which company has its card open. */
  onOpen: (osmId: string | null) => void;
  onShowList: () => void;
};

function currentTheme(): MapTheme {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === 'light') return 'light';
  return chosen === 'auto' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export default function ResearchMap<Item extends ExternalBusiness>({ apiKey, businesses, units, renderCard, onOpen, onShowList }: ResearchMapProps<Item>) {
  const frame = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const draw = useRef<() => void>(() => {});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);

  const points: Point[] = businesses.filter(hasLocation).map((business) => {
    const name = displayCompanyName(business.name);
    const unit = units.get(business.osmId);
    return { business, latitude: business.latitude, longitude: business.longitude, label: unit ? `${name} - ${unit}` : name, niche: getBusinessNicheLabel(business.category) };
  });
  const missing = businesses.length - points.length;
  const hasPoints = points.length > 0;
  // Redraw only when what is on the map changes, not when a card saves something.
  const drawn = points.map((point) => `${point.business.osmId}|${point.latitude}|${point.longitude}|${point.label}`).join('\n');

  draw.current = () => {
    const current = map.current;
    const layer = markers.current;
    if (!current || !layer) return;
    const focused = document.activeElement;
    const lostFocus = focused instanceof HTMLElement && focused.classList.contains('research-marker');
    layer.clearLayers();
    elements.current.clear();

    for (const cluster of clusterPoints(points, current.getZoom())) {
      const [first] = cluster.items;
      const count = cluster.items.length;
      const separable = count > 1 && canSeparate(cluster.items, MAX_ZOOM);
      const label = count === 1 ? `${first.label}, ${first.niche}`
        : separable ? `${count} empresas nesta área. Aproximar` : `${count} empresas no mesmo ponto. Ver nomes`;
      const marker = L.marker([cluster.latitude, cluster.longitude], {
        title: count === 1 ? first.label : `${count} empresas`,
        icon: L.divIcon({ className: 'research-marker', iconSize: [44, 44], html: count === 1 ? '<span class="research-dot"></span>' : `<span class="research-group">${count}</span>` })
      });
      const activate = () => {
        if (separable && current.getZoom() < MAX_ZOOM) {
          const bounds = L.latLngBounds(cluster.items.map((item) => [item.latitude, item.longitude]));
          const zoom = Math.min(MAX_ZOOM, Math.max(current.getZoom() + 1, current.getBoundsZoom(bounds, false, L.point(PADDING).multiplyBy(2))));
          current.setView(bounds.getCenter(), zoom);
          return;
        }
        const ids = cluster.items.map((item) => item.business.osmId);
        setSelection({ ids, chosen: ids.length === 1 ? ids[0] : null });
      };
      marker.on('click', activate);
      marker.addTo(layer);
      const element = marker.getElement();
      if (!element) continue;
      element.setAttribute('aria-label', label);
      // Leaflet's markers take focus but do not turn Enter or Space into a tap.
      element.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        activate();
      });
      for (const item of cluster.items) elements.current.set(item.business.osmId, element);
    }
    // Zooming from the keyboard replaces the markers: the keyboard stays on the map.
    if (lostFocus) container.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const created = L.map(element, {
      zoomControl: false, maxZoom: MAX_ZOOM,
      // The wheel scrolls the page until the person uses the map.
      scrollWheelZoom: false,
      zoomAnimation: !still, fadeAnimation: !still, markerZoomAnimation: !still, inertia: !still
    });
    map.current = created;
    L.control.zoom({ zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(created);
    created.attributionControl.setPrefix(false);

    const layer = L.tileLayer(tileUrl(apiKey, currentTheme(), L.Browser.retina), {
      attribution: tileAttribution, maxZoom: MAX_ZOOM,
      // The provider only needs to know which site is asking, never which page.
      referrerPolicy: 'origin'
    });
    tiles.current = layer;
    let errors = 0;
    layer.on('loading', () => { errors = 0; });
    layer.on('tileerror', () => { errors += 1; setTilesFailed(true); });
    layer.on('load', () => setTilesFailed(errors > 0));

    markers.current = L.layerGroup();
    created.fitBounds(L.latLngBounds(points.map((point) => [point.latitude, point.longitude])), { padding: PADDING, maxZoom: OPENING_ZOOM, animate: false });
    layer.addTo(created);
    markers.current.addTo(created);
    created.on('zoomend', () => draw.current());
    draw.current();
    // The whole map in sight, clear of the bars that float over the page.
    frame.current?.scrollIntoView({ block: 'nearest' });

    const system = matchMedia('(prefers-color-scheme: light)');
    const restyle = () => layer.setUrl(tileUrl(apiKey, currentTheme(), L.Browser.retina));
    system.addEventListener('change', restyle);
    const resized = new ResizeObserver(() => created.invalidateSize());
    resized.observe(element);
    const useWheel = () => created.scrollWheelZoom.enable();
    const leaveWheel = () => created.scrollWheelZoom.disable();
    element.addEventListener('pointerdown', useWheel);
    element.addEventListener('pointerleave', leaveWheel);

    return () => {
      system.removeEventListener('change', restyle);
      resized.disconnect();
      element.removeEventListener('pointerdown', useWheel);
      element.removeEventListener('pointerleave', leaveWheel);
      created.remove();
      map.current = null;
    };
    // The map opens framing the results it was opened with; later changes only redraw the points.
  }, [apiKey, hasPoints]);

  useEffect(() => { draw.current(); }, [drawn]);

  const listed = selection ? points.filter((point) => selection.ids.includes(point.business.osmId)) : [];
  const chosen = listed.find((point) => point.business.osmId === selection?.chosen) ?? (listed.length === 1 ? listed[0] : null);
  const open = listed.length > 0;
  const chosenId = chosen?.business.osmId ?? null;

  useEffect(() => { onOpen(chosenId); return () => onOpen(null); }, [chosenId]);
  useEffect(() => {
    if (!open) return;
    frame.current?.scrollIntoView({ block: 'nearest' });
    panel.current?.focus({ preventScroll: true });
  }, [open, chosenId]);

  // Wherever the focus went (a button in the card can disappear), Escape still closes it.
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  });

  function close() {
    const id = selection?.ids[0];
    setSelection(null);
    if (id) elements.current.get(id)?.focus({ preventScroll: true });
  }

  return <div className="space-y-2">
    {missing ? <div className="flex flex-wrap items-center gap-x-2 px-1">
      <p className="text-body text-ink-3">{missing === 1 ? '1 empresa sem localização continua' : `${missing.toLocaleString('pt-BR')} empresas sem localização continuam`} na lista.</p>
      <Button variant="quiet" onClick={onShowList}>Ver na lista</Button>
    </div> : null}

    {hasPoints ? <div ref={frame} className="research-map relative isolate h-[62dvh] max-h-[44rem] min-h-80 scroll-mb-24 scroll-mt-20 overflow-clip rounded-card bg-surface-2 md:scroll-mb-4">
      <div ref={container} role="region" aria-label="Mapa das empresas. Use as setas para mover e as teclas mais e menos para aproximar. A lista traz as mesmas empresas." className="absolute inset-0" />

      {tilesFailed ? <div role="status" className="material-sheet absolute left-14 right-2 top-2 z-[1001] flex flex-wrap items-center justify-between gap-x-2 rounded-card px-3 py-1.5 shadow-float md:right-auto md:max-w-sm">
        <p className="text-caption text-ink">Não foi possível carregar as imagens do mapa. Os pontos e a lista continuam funcionando.</p>
        <button type="button" onClick={() => { tiles.current?.redraw(); }} className={buttonClass('quiet', '-ml-4')}>Tentar de novo</button>
      </div> : null}

      {/* On a phone the card covers part of the map: dimming it reads as a sheet on top, not as two things colliding. */}
      {open ? <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-12 top-0 z-[1001] bg-scrim md:hidden" /> : null}

      <AnimatePresence>
        {open ? <motion.div
          ref={panel}
          tabIndex={-1}
          role="group"
          aria-label={chosen ? chosen.label : `${listed.length} empresas no mesmo ponto`}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={springs.ui}
          // Above the attribution, which stays readable. On a phone it takes what it needs of the rest,
          // so the card's actions are there without scrolling.
          className="ui-quiet-focus absolute inset-x-2 bottom-12 z-[1002] flex max-h-[calc(100%-3.5rem)] flex-col overflow-clip rounded-card bg-surface-1 shadow-float md:bottom-auto md:left-auto md:top-2 md:max-h-[calc(100%-3rem)] md:w-[24rem]"
        >
          <div className="flex items-center gap-1 pl-4 pr-1 pt-1">
            {chosen && listed.length > 1 ? <button type="button" onClick={() => setSelection({ ids: selection!.ids, chosen: null })} aria-label="Voltar aos nomes" className="-ml-3 flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink desk:size-9"><ArrowLeftIcon size={18} weight="bold" aria-hidden="true" /></button> : null}
            <p className="min-w-0 flex-1 text-caption font-semibold text-ink-3">{chosen ? `Nicho: ${chosen.niche}` : `${listed.length} empresas neste ponto`}</p>
            <button type="button" onClick={close} aria-label="Fechar" className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink desk:size-9"><XIcon size={18} weight="bold" aria-hidden="true" /></button>
          </div>
          <div className="research-map-card min-h-0 overflow-y-auto overscroll-contain">
            {chosen ? <div key={chosen.business.osmId}>{renderCard(chosen.business as Item)}</div> : <ul className="px-4 pb-2">
              {listed.map((point) => <li key={point.business.osmId} className="border-t border-line first:border-t-0">
                <button type="button" onClick={() => setSelection({ ids: selection!.ids, chosen: point.business.osmId })} className="flex min-h-14 w-full flex-col justify-center py-2 text-left">
                  <span className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{point.label}</span>
                  <span className="text-caption text-ink-3">{point.niche}</span>
                </button>
              </li>)}
            </ul>}
          </div>
        </motion.div> : null}
      </AnimatePresence>
    </div> : <Card><EmptyState title="Nenhuma empresa desta busca tem localização" description="Todas continuam na lista." action={<Button variant="primary" onClick={onShowList}>Ver na lista</Button>} /></Card>}
  </div>;
}
