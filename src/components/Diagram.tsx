import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Design, Selection } from '../model/types';
import { buildLayout, type Edge, type GlyphKind } from './layout';
import { nodeKindColors, providerInfo } from '../model/catalog';
// Inlined as data URIs so SVG/PNG exports stay self-contained.
import leafUri from '../assets/mongodb-leaf.png?inline';
import logoUri from '../assets/mongodb-logo.png?inline';

const LOGO_RATIO = 1200 / 307; // width / height of mongodb-logo.png
const LEAF_RATIO = 128 / 274; // width / height of mongodb-leaf.png

export interface DiagramHandle {
  exportSvg: () => string;
  exportPng: () => Promise<Blob | null>;
  fit: () => void;
}

interface Props {
  design: Design;
  selection: Selection;
  onSelect: (s: Selection) => void;
}

const FONT = "'Euclid Circular A', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif";

function edgePath(e: Edge): string {
  const { from: a, to: b } = e;
  if (e.bend === 'left') {
    const dx = 30 + Math.min(60, Math.abs(b.y - a.y) * 0.1);
    const x = Math.min(a.x, b.x) - dx;
    return `M${a.x},${a.y} C${x},${a.y} ${x},${b.y} ${b.x},${b.y}`;
  }
  if (e.bend === 'right') {
    const dx = 46 + Math.min(80, Math.abs(b.y - a.y) * 0.12);
    const x = Math.max(a.x, b.x) + dx;
    return `M${a.x},${a.y} C${x},${a.y} ${x},${b.y} ${b.x},${b.y}`;
  }
  const dx = Math.max(40, Math.abs(b.x - a.x) * 0.45);
  const s = b.x >= a.x ? 1 : -1;
  return `M${a.x},${a.y} C${a.x + dx * s},${a.y} ${b.x - dx * s},${b.y} ${b.x},${b.y}`;
}

function Glyph({ x, y, kind }: { x: number; y: number; kind: GlyphKind }) {
  const s = 16;
  const cx = x + s / 2;
  const cy = y + s / 2;
  const txt = (t: string, fill = '#fff') => (
    <text x={cx} y={cy + 3.5} fontSize={9} fontWeight={700} textAnchor="middle" fill={fill} fontFamily={FONT}>
      {t}
    </text>
  );
  switch (kind) {
    case 'P':
      return (
        <g>
          <circle cx={cx} cy={cy} r={s / 2} fill={nodeKindColors.primary} stroke="#00684A" strokeWidth={1.5} />
          {txt('P', '#001E2B')}
        </g>
      );
    case 'E':
      return (
        <g>
          <circle cx={cx} cy={cy} r={s / 2} fill={nodeKindColors.electable} />
          {txt('E')}
        </g>
      );
    case 'R':
      return (
        <g>
          <rect x={x} y={y} width={s} height={s} rx={3} fill={nodeKindColors.readOnly} />
          {txt('R')}
        </g>
      );
    case 'A':
      return (
        <g>
          <polygon points={`${cx},${y - 1} ${x + s + 1},${cy} ${cx},${y + s + 1} ${x - 1},${cy}`} fill={nodeKindColors.analytics} />
          {txt('A')}
        </g>
      );
    case 'S': {
      const r = s / 2 + 0.5;
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i;
        return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      }).join(' ');
      return (
        <g>
          <polygon points={pts} fill={nodeKindColors.search} />
          {txt('S')}
        </g>
      );
    }
  }
}

const isSel = (a: Selection, b: Selection) => JSON.stringify(a) === JSON.stringify(b);

export const Diagram = forwardRef<DiagramHandle, Props>(function Diagram({ design, selection, onSelect }, ref) {
  const [showReplication, setShowReplication] = useState(true);
  const layout = useMemo(() => buildLayout(design, { replication: showReplication }), [design, showReplication]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const fit = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const { clientWidth: w, clientHeight: h } = el;
    const k = Math.min(1.4, Math.max(0.2, Math.min((w - 24) / layout.width, (h - 24) / layout.height)));
    setView({ k, x: (w - layout.width * k) / 2, y: Math.max(12, (h - layout.height * k) / 2) });
  }, [layout.width, layout.height]);

  const lastSize = useRef('');
  useEffect(() => {
    const key = `${Math.round(layout.width / 40)}x${Math.round(layout.height / 40)}`;
    if (key !== lastSize.current) {
      lastSize.current = key;
      fit();
    }
  }, [layout.width, layout.height, fit]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      setView((v) => {
        const k = Math.min(3, Math.max(0.15, v.k * Math.exp(-ev.deltaY * 0.0015)));
        return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const serialize = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return '';
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(layout.width));
    clone.setAttribute('height', String(layout.height));
    clone.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    clone.removeAttribute('style');
    const root = clone.querySelector('#viewport');
    root?.removeAttribute('transform');
    clone.querySelectorAll('[data-sel="1"]').forEach((n) => n.removeAttribute('data-sel'));
    clone.querySelectorAll('.sel-ring').forEach((n) => n.remove());
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  }, [layout.width, layout.height]);

  useImperativeHandle(
    ref,
    () => ({
      exportSvg: serialize,
      fit,
      exportPng: () =>
        new Promise((resolve) => {
          const src = serialize();
          const img = new Image();
          const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }));
          img.onload = () => {
            const scale = 2;
            const canvas = document.createElement('canvas');
            canvas.width = layout.width * scale;
            canvas.height = layout.height * scale;
            const ctx = canvas.getContext('2d')!;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.scale(scale, scale);
            ctx.drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            canvas.toBlob((b) => resolve(b), 'image/png');
          };
          img.onerror = () => resolve(null);
          img.src = url;
        }),
    }),
    [serialize, fit, layout.width, layout.height],
  );

  const click = (s: Selection) => (ev: React.MouseEvent) => {
    ev.stopPropagation();
    if (drag.current?.moved) return;
    onSelect(s);
  };

  const L = layout;
  const empty = L.columns.length === 0;

  return (
    <div className="diagram-wrap">
      <div className="diagram-toolbar">
        <button onClick={() => setView((v) => ({ ...v, k: Math.min(3, v.k * 1.2) }))} title="Zoom in">＋</button>
        <button onClick={() => setView((v) => ({ ...v, k: Math.max(0.15, v.k / 1.2) }))} title="Zoom out">－</button>
        <button onClick={fit} title="Fit to screen">Fit</button>
        <span className="zoom-label">{Math.round(view.k * 100)}%</span>
        <label className="chk">
          <input type="checkbox" checked={showReplication} onChange={(e) => setShowReplication(e.target.checked)} /> Replication links
        </label>
      </div>
      <div
        ref={wrapRef}
        className="diagram-canvas"
        onMouseDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
        }}
        onMouseMove={(e) => {
          const d = drag.current;
          if (!d || e.buttons !== 1) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
          setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
        }}
        onMouseUp={() => setTimeout(() => (drag.current = null), 0)}
        onMouseLeave={() => (drag.current = null)}
      >
        {empty && (
          <div className="diagram-empty">
            <h3>Nothing to draw yet</h3>
            <p>Add an Atlas project with a cluster, or a customer network, from the left panel — or start from a template.</p>
          </div>
        )}
        <svg ref={svgRef} width="100%" height="100%" style={{ display: 'block' }} fontFamily={FONT}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
            </marker>
            <marker id="arrow-pe" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#016BF8" />
            </marker>
            <marker id="arrow-peer" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#946F3F" />
            </marker>
            <marker id="arrow-pub" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#DB3030" />
            </marker>
          </defs>
          <g id="viewport" transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {!empty && <rect x={0} y={0} width={L.width} height={L.height} fill="#ffffff" />}
            {/* header */}
            {!empty && (
              <g onClick={click({ kind: 'design' })} style={{ cursor: 'pointer' }}>
                <rect x={L.header.x} y={L.header.y} width={L.header.w} height={L.header.h} rx={10} fill="#001E2B" />
                <image href={leafUri} x={L.header.x + 22} y={L.header.y + 12} height={40} width={40 * LEAF_RATIO} />
                <text x={L.header.x + 58} y={L.header.y + 28} fill="#fff" fontSize={18} fontWeight={700}>
                  {design.meta.title}
                </text>
                <text x={L.header.x + 58} y={L.header.y + 48} fill="#B8C4C2" fontSize={12}>
                  {design.meta.customer} · {design.meta.status.replace('_', ' ').toLowerCase()} · Atlas org: {design.org.name}
                  {design.org.federatedAuthSso ? ` · SSO: ${design.org.idp}` : ''}
                </text>
                <image href={logoUri} x={L.header.x + L.header.w - 18 - 48 - 22 * LOGO_RATIO} y={L.header.y + 20} height={22} width={22 * LOGO_RATIO} />
                <text x={L.header.x + L.header.w - 18} y={L.header.y + 38} fill="#fff" fontSize={16} fontWeight={600} textAnchor="end">
                  Atlas
                </text>
              </g>
            )}

            {/* columns */}
            {L.columns.map((c) => (
              <g key={c.key}>
                <rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} rx={14} fill={c.soft} stroke={c.color} strokeOpacity={0.35} strokeWidth={1.5} />
                <rect x={c.box.x} y={c.box.y} width={c.box.w} height={30} rx={14} fill={c.color} />
                <rect x={c.box.x} y={c.box.y + 16} width={c.box.w} height={14} fill={c.color} />
                <text x={c.box.x + 16} y={c.box.y + 20} fill="#fff" fontSize={13} fontWeight={700}>
                  {c.title}
                </text>
              </g>
            ))}

            {/* regions */}
            {L.regions.map((r) => {
              const col = providerInfo(r.provider).color;
              return (
                <g key={r.key}>
                  <rect x={r.box.x} y={r.box.y} width={r.box.w} height={r.box.h} rx={10} fill="#fff" stroke={col} strokeOpacity={0.5} strokeDasharray="5 4" />
                  <text x={r.box.x + 12} y={r.box.y + 19} fontSize={12.5} fontWeight={700} fill="#001E2B">
                    {r.title}
                  </text>
                  <text x={r.box.x + 14 + r.title.length * 7.3} y={r.box.y + 19} fontSize={11} fill="#5C6C75">
                    {r.sub}
                  </text>
                  {r.laneSplit !== undefined && (
                    <line x1={r.laneSplit} y1={r.box.y + 28} x2={r.laneSplit} y2={r.box.y + r.box.h - 8} stroke="#E8EDEB" strokeWidth={1} />
                  )}
                </g>
              );
            })}

            {/* project blocks */}
            {L.projects.map((pb) => {
              const sel: Selection = { kind: 'project', id: pb.project.id };
              return (
                <g key={pb.key}>
                  <rect
                    x={pb.box.x}
                    y={pb.box.y}
                    width={pb.box.w}
                    height={pb.box.h}
                    rx={8}
                    fill="#F9FBFA"
                    stroke={isSel(selection, sel) ? '#00ED64' : '#00684A'}
                    strokeWidth={isSel(selection, sel) ? 2.5 : 1}
                    onClick={click(sel)}
                    style={{ cursor: 'pointer' }}
                  />
                  <g onClick={click(sel)} style={{ cursor: 'pointer' }}>
                    <image href={leafUri} x={pb.box.x + 11} y={pb.box.y + 4} height={15} width={15 * LEAF_RATIO} />
                    <text x={pb.box.x + 26} y={pb.box.y + 16} fontSize={11} fontWeight={700} fill="#00684A">
                      Atlas project · {pb.project.name}
                    </text>
                    <text x={pb.box.x + pb.box.w - 10} y={pb.box.y + 16} fontSize={10} fill="#5C6C75" textAnchor="end">
                      {pb.project.environment}
                      {pb.project.security.encryptionAtRestCmk ? ' · CMK' : ''}
                      {pb.project.security.auditing ? ' · Audit' : ''}
                    </text>
                  </g>
                  {pb.clusters.map((cb) => {
                    const csel: Selection = { kind: 'cluster', projectId: cb.projectId, id: cb.cluster.id };
                    const on = isSel(selection, csel);
                    return (
                      <g key={cb.key} onClick={click(csel)} style={{ cursor: 'pointer' }}>
                        <rect x={cb.box.x} y={cb.box.y} width={cb.box.w} height={cb.box.h} rx={6} fill="#fff" stroke={on ? '#00ED64' : '#C1C7C6'} strokeWidth={on ? 2.5 : 1} />
                        <rect x={cb.box.x} y={cb.box.y} width={5} height={cb.box.h} rx={2} fill={cb.color} />
                        <text x={cb.box.x + 12} y={cb.box.y + 16} fontSize={12} fontWeight={700} fill="#001E2B">
                          {cb.title}
                        </text>
                        <text x={cb.box.x + 12} y={cb.box.y + 31} fontSize={10.5} fill="#5C6C75">
                          {cb.sub}
                        </text>
                        {cb.badge && (
                          <g>
                            <rect x={cb.box.x + cb.box.w - 70} y={cb.box.y + 6} width={62} height={16} rx={8} fill={cb.color} />
                            <text x={cb.box.x + cb.box.w - 39} y={cb.box.y + 17.5} fontSize={10} fontWeight={700} fill="#fff" textAnchor="middle">
                              {cb.badge}
                            </text>
                          </g>
                        )}
                        {cb.glyphs.map((g, i) => (
                          <Glyph key={i} {...g} />
                        ))}
                      </g>
                    );
                  })}
                  {pb.chips.map((ch) => (
                    <g key={ch.key} onClick={click(ch.select)} style={{ cursor: 'pointer' }}>
                      <rect
                        x={ch.box.x}
                        y={ch.box.y}
                        width={ch.box.w}
                        height={ch.box.h}
                        rx={11}
                        fill={ch.kind === 'stream' ? '#F6EEFE' : ch.kind === 'federation' ? '#E8F7F9' : '#FFF0EF'}
                        stroke={ch.kind === 'stream' ? nodeKindColors.stream : ch.kind === 'federation' ? '#00A3B4' : '#DB3030'}
                      />
                      <text x={ch.box.x + 12} y={ch.box.y + 15} fontSize={10.5} fontWeight={600} fill="#001E2B">
                        {ch.kind === 'stream' ? '⇶ ' : ch.kind === 'federation' ? '⛁ ' : '⊕ '}
                        {ch.label}
                      </text>
                    </g>
                  ))}
                </g>
              );
            })}

            {/* sites */}
            {L.sites.map(({ site, box }) => {
              const sel: Selection = { kind: 'site', id: site.id };
              const on = isSel(selection, sel);
              const fill = site.kind === 'ON_PREM' ? '#F1F3F4' : site.kind === 'SAAS' ? '#FEF7E3' : site.kind === 'USERS' ? '#EEF4FF' : '#fff';
              const icon = site.kind === 'ON_PREM' ? '▦' : site.kind === 'SAAS' ? '☁' : site.kind === 'USERS' ? '☺' : '⬡';
              const kindLbl =
                site.kind === 'CLOUD_NETWORK'
                  ? site.provider === 'AWS'
                    ? 'VPC'
                    : site.provider === 'AZURE'
                      ? 'VNet'
                      : 'VPC network'
                  : site.kind === 'ON_PREM'
                    ? 'Data center'
                    : site.kind === 'SAAS'
                      ? 'SaaS / 3rd party'
                      : 'End users';
              return (
                <g key={site.id} onClick={click(sel)} style={{ cursor: 'pointer' }}>
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={7} fill={fill} stroke={on ? '#00ED64' : '#889397'} strokeWidth={on ? 2.5 : 1} />
                  <text x={box.x + 10} y={box.y + 17} fontSize={12} fontWeight={700} fill="#001E2B">
                    {icon} {site.name.length > 26 ? site.name.slice(0, 25) + '…' : site.name}
                  </text>
                  <text x={box.x + 10} y={box.y + 32} fontSize={10.5} fill="#5C6C75">
                    {kindLbl}
                    {site.cidr ? ` · ${site.cidr}` : ''}
                  </text>
                  {site.accountRef && (
                    <text x={box.x + 10} y={box.y + 45} fontSize={10} fill="#889397">
                      {site.accountRef.length > 30 ? site.accountRef.slice(0, 29) + '…' : site.accountRef}
                    </text>
                  )}
                  {site.workloads && (
                    <text x={box.x + 10} y={box.y + (site.accountRef ? 59 : 46)} fontSize={10} fill="#3D4F58" fontStyle="italic">
                      {site.workloads.length > 32 ? site.workloads.slice(0, 31) + '…' : site.workloads}
                    </text>
                  )}
                </g>
              );
            })}

            {/* edges */}
            {L.edges.map((e) => {
              const d = edgePath(e);
              const dash = e.kind === 'sitelink' ? '6 4' : e.kind === 'replication' ? '2 4' : e.kind === 'public' ? '4 3' : undefined;
              const marker = e.kind === 'pe' ? 'url(#arrow-pe)' : e.kind === 'peering' ? 'url(#arrow-peer)' : e.kind === 'public' ? 'url(#arrow-pub)' : undefined;
              const mid = { x: (e.from.x + e.to.x) / 2, y: (e.from.y + e.to.y) / 2 };
              if (e.bend === 'right') mid.x = Math.max(e.from.x, e.to.x) + 40;
              if (e.bend === 'left') mid.x = Math.max(Math.min(e.from.x, e.to.x) - 22, e.label.length * 3.1 + 10);
              return (
                <g key={e.id} onClick={e.select ? click(e.select) : undefined} style={{ cursor: e.select ? 'pointer' : 'default' }}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
                  <path
                    d={d}
                    fill="none"
                    stroke={e.color}
                    strokeWidth={e.kind === 'replication' ? 2 : 1.8}
                    strokeOpacity={e.kind === 'replication' ? 0.7 : 1}
                    strokeDasharray={dash}
                    markerEnd={marker}
                    strokeLinecap="round"
                  />
                  {e.label && (
                    <g>
                      <rect x={mid.x - e.label.length * 3.1 - 6} y={mid.y - 9} width={e.label.length * 6.2 + 12} height={16} rx={8} fill="#fff" stroke={e.color} strokeWidth={0.8} />
                      <text x={mid.x} y={mid.y + 3} fontSize={9.5} fontWeight={600} fill={e.color} textAnchor="middle">
                        {e.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* endpoint pills (drawn over edges) */}
            {L.projects.flatMap((pb) =>
              pb.pills.map((p) => (
                <g key={p.key} onClick={click({ kind: 'networking', projectId: pb.project.id })} style={{ cursor: 'pointer' }}>
                  <rect x={p.box.x} y={p.box.y} width={p.box.w} height={p.box.h} rx={9} fill={p.kind === 'pe' ? '#016BF8' : '#946F3F'} />
                  <text x={p.box.x + p.box.w / 2} y={p.box.y + 12.5} fontSize={9.5} fontWeight={700} fill="#fff" textAnchor="middle">
                    {p.kind === 'pe' ? '🔒 ' : '⇄ '}
                    {p.label}
                  </text>
                </g>
              )),
            )}

            {/* legend */}
            {!empty && (
              <g transform={`translate(28,${L.legendY})`} fontSize={10.5} fill="#3D4F58">
                <Glyph x={0} y={0} kind="P" />
                <text x={22} y={12}>Primary (preferred region)</text>
                <Glyph x={170} y={0} kind="E" />
                <text x={192} y={12}>Electable</text>
                <Glyph x={262} y={0} kind="R" />
                <text x={284} y={12}>Read-only</text>
                <Glyph x={356} y={0} kind="A" />
                <text x={378} y={12}>Analytics</text>
                <Glyph x={448} y={0} kind="S" />
                <text x={470} y={12}>Search node</text>
                <line x1={556} y1={8} x2={596} y2={8} stroke="#016BF8" strokeWidth={2} />
                <text x={602} y={12}>Private endpoint</text>
                <line x1={700} y1={8} x2={740} y2={8} stroke="#946F3F" strokeWidth={2} />
                <text x={746} y={12}>Peering</text>
                <line x1={800} y1={8} x2={840} y2={8} stroke="#5C6C75" strokeWidth={2} strokeDasharray="6 4" />
                <text x={846} y={12}>Customer interconnect</text>
                <line x1={980} y1={8} x2={1020} y2={8} stroke="#00A35C" strokeWidth={2} strokeDasharray="2 4" />
                <text x={1026} y={12}>Replication</text>
                <text x={0} y={36} fill="#889397" fontSize={9.5}>
                  Nodes shown per replica set / per shard. Sharded clusters repeat this shape for every shard (badge). Generated with Atlas Architect.
                </text>
              </g>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
});
