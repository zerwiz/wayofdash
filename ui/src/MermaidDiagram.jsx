import { useEffect, useId, useRef } from 'react';
import mermaid from 'mermaid';
import { TransformWrapper, TransformComponent, useControls } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, RotateCcw, Scan } from 'lucide-react';

/** react-zoom-pan-pinch: allow deep zoom-in on large / fine-grained diagrams (toolbar + wheel + pinch). */
const DIAGRAM_MIN_SCALE = 0.08;
const DIAGRAM_MAX_SCALE = 64;

const btnClass =
  'p-2 rounded-lg text-slate-600 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-colors dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:border-slate-600';

function DiagramZoomToolbar() {
  const { zoomIn, zoomOut, resetTransform, centerView } = useControls();

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button type="button" onClick={() => zoomOut(0.2, 200)} className={btnClass} title="Zoom out" aria-label="Zoom out">
        <ZoomOut size={18} strokeWidth={2.25} />
      </button>
      <button type="button" onClick={() => zoomIn(0.35, 200)} className={btnClass} title="Zoom in" aria-label="Zoom in">
        <ZoomIn size={18} strokeWidth={2.25} />
      </button>
      <button type="button" onClick={() => centerView(1, 200)} className={btnClass} title="Center" aria-label="Center view">
        <Scan size={18} strokeWidth={2.25} />
      </button>
      <button type="button" onClick={() => resetTransform(200)} className={btnClass} title="Reset pan & zoom" aria-label="Reset pan and zoom">
        <RotateCcw size={18} strokeWidth={2.25} />
      </button>
    </div>
  );
}

/**
 * Content size for zoom: DOM layout + SVG user-space bounds (huge flowcharts often need getBBox()).
 */
function measureDiagramSize(content, svg) {
  let cw = Math.max(content.scrollWidth, content.offsetWidth, 1);
  let ch = Math.max(content.scrollHeight, content.offsetHeight, 1);
  try {
    const box = svg.getBBox();
    if (Number.isFinite(box.width) && Number.isFinite(box.height) && box.width > 2 && box.height > 2) {
      cw = Math.max(cw, box.width);
      ch = Math.max(ch, box.height);
    }
  } catch {
    /* ignore */
  }
  return { cw, ch };
}

/**
 * After layout, pick a scale well above "fit entire graph" so huge Mermaid SVGs
 * very large Mermaid SVGs open readable — not a full-map hairline.
 */
function applyReadableInitialZoom(api) {
  const inst = api?.instance;
  if (!inst?.wrapperComponent || !inst?.contentComponent) return;
  const wrapper = inst.wrapperComponent;
  const content = inst.contentComponent;
  const svg = content.querySelector('svg');
  if (!svg) return;

  const ww = wrapper.clientWidth;
  const wh = wrapper.clientHeight;
  if (ww < 16 || wh < 16) return;

  const { cw, ch } = measureDiagramSize(content, svg);
  const fit = Math.min(ww / cw, wh / ch);

  let startScale;
  if (fit >= 1) {
    startScale = Math.min(DIAGRAM_MAX_SCALE, Math.max(1, Math.min(fit * 0.92, 2.25)));
  } else {
    const boost = fit < 0.03 ? 120 : fit < 0.08 ? 80 : fit < 0.18 ? 52 : 32;
    let s = fit * boost;
    const floor = fit < 0.05 ? 5 : fit < 0.15 ? 3.5 : 2.5;
    s = Math.max(floor, s);
    startScale = Math.min(DIAGRAM_MAX_SCALE, s);
    if (startScale < DIAGRAM_MIN_SCALE) startScale = DIAGRAM_MIN_SCALE;
  }

  api.centerView(startScale, 0);
}

export default function MermaidDiagram({ definition, isDark = false }) {
  const containerRef = useRef(null);
  const transformRef = useRef(null);
  const reactId = useId().replace(/:/g, '');
  const serial = useRef(0);
  const zoomPassRef = useRef(0);
  const zoomRetryRef = useRef(null);
  const text = typeof definition === 'string' ? definition.trim() : '';

  useEffect(() => {
    const el = containerRef.current;

    if (!el) return;

    mermaid.initialize({
      startOnLoad: false,
      theme: isDark ? 'dark' : 'neutral',
      securityLevel: 'loose',
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      flowchart: { htmlLabels: true, curve: 'basis' },
      /* Default maxTextSize is 50_000; large mindmaps (e.g. deep Fibonacci trees) exceed it. */
      maxTextSize: 2_000_000,
      /* Default maxEdges is 500; fibonacci-architecture.mmd and similar exceed it (secure global only). */
      maxEdges: 50_000,
    });

    if (!text) {
      el.innerHTML =
        '<p class="text-slate-400 dark:text-slate-500 text-sm">No diagram definition.</p>';
      return;
    }

    const renderId = `mmd-${reactId}-${++serial.current}`;
    let cancelled = false;

    el.innerHTML =
      '<p class="text-slate-400 dark:text-slate-500 text-sm py-6 text-center">Rendering diagram…</p>';

    mermaid
      .render(renderId, text)
      .then(({ svg, bindFunctions }) => {
        if (cancelled || containerRef.current !== el) return;
        el.innerHTML = svg;
        bindFunctions?.(el);

        const pass = ++zoomPassRef.current;
        const runZoom = () => {
          if (cancelled || pass !== zoomPassRef.current) return;
          applyReadableInitialZoom(transformRef.current);
        };
        requestAnimationFrame(() => {
          requestAnimationFrame(runZoom);
        });
        if (zoomRetryRef.current) window.clearTimeout(zoomRetryRef.current);
        zoomRetryRef.current = window.setTimeout(() => {
          zoomRetryRef.current = null;
          if (cancelled || pass !== zoomPassRef.current) return;
          applyReadableInitialZoom(transformRef.current);
        }, 120);
      })
      .catch((err) => {
        if (cancelled || containerRef.current !== el) return;
        const msg = err?.message || String(err);
        const safe = msg.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        el.innerHTML = `<pre class="text-red-700 dark:text-red-300 text-xs whitespace-pre-wrap p-4 bg-red-50 dark:bg-red-950/50 rounded-xl border border-red-100 dark:border-red-900 font-mono">${safe}</pre>`;
      });

    return () => {
      cancelled = true;
      if (zoomRetryRef.current) {
        window.clearTimeout(zoomRetryRef.current);
        zoomRetryRef.current = null;
      }
    };
  }, [text, reactId, isDark]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden shadow-inner dark:border-slate-700 dark:bg-slate-900/50">
      <TransformWrapper
        ref={transformRef}
        key={`${isDark ? 'd' : 'l'}-${text || 'empty'}`}
        initialScale={1}
        minScale={DIAGRAM_MIN_SCALE}
        maxScale={DIAGRAM_MAX_SCALE}
        limitToBounds={false}
        centerOnInit={false}
        /* smooth wheel zoom multiplies step × |deltaY| — huge jumps on trackpads */
        smooth={false}
        wheel={{ step: 0.055 }}
        panning={{ allowLeftClickPan: true, velocityDisabled: false }}
        pinch={{ step: 5, disabled: false }}
        doubleClick={{ disabled: true }}
      >
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 shrink-0 dark:border-slate-700 dark:bg-slate-900">
            <p className="pl-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Pan:</span> drag ·{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">Zoom:</span> scroll or pinch
            </p>
            <DiagramZoomToolbar />
          </div>
          <TransformComponent
            wrapperClass="!w-full min-h-[min(70vh,560px)] max-h-[80vh] cursor-grab active:cursor-grabbing select-none touch-none bg-slate-100/80 dark:bg-slate-950/80"
            contentClass="!flex justify-center items-center p-10"
          >
            <div
              ref={containerRef}
              className="mermaid-host inline-block [&_svg]:block [&_svg]:h-auto [&_svg]:w-auto [&_svg]:max-w-none"
            />
          </TransformComponent>
        </div>
      </TransformWrapper>
    </div>
  );
}
