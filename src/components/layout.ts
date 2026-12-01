// Deterministic auto-layout of a Design into diagram primitives.
// Columns: [customer locations] [AWS] [Azure] [GCP]; inside each provider column, one box per region.
// Inside a region box: customer networks lane (left) and Atlas lane (right, grouped by project).

import type { AtlasProject, Cluster, CustomerSite, Design, Provider, RegionConfig, Selection } from '../model/types';
import { PROVIDERS, REGIONS, regionInfo } from '../model/catalog';
import { priorities, replicaGroups } from '../model/defaults';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type GlyphKind = 'P' | 'E' | 'R' | 'A' | 'S';
export interface Glyph {
  x: number;
  y: number;
  kind: GlyphKind;
}

export interface ClusterBlock {
  key: string;
  cluster: Cluster;
  projectId: string;
  color: string;
  box: Box;
  title: string;
  sub: string;
  badge?: string;
  glyphs: Glyph[];
}

export interface Chip {
  key: string;
  box: Box;
  label: string;
  kind: 'stream' | 'federation' | 'ipaccess';
  select: Selection;
}

export interface EndpointPill {
  key: string;
  box: Box;
  label: string;
  kind: 'pe' | 'peering' | 'public';
}

export interface ProjectBlock {
  key: string;
  project: AtlasProject;
  box: Box;
  clusters: ClusterBlock[];
  chips: Chip[];
  pills: EndpointPill[];
}

export interface RegionBox {
  key: string;
  provider: Provider;
  region: string;
  title: string;
  sub: string;
  box: Box;
  laneSplit?: number; // x where Atlas lane starts
}

export interface SiteBox {
  site: CustomerSite;
  box: Box;
}

export interface Column {
  key: string;
  title: string;
  color: string;
  soft: string;
  box: Box;
}

export interface Edge {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  kind: 'pe' | 'peering' | 'public' | 'sitelink' | 'replication';
  label: string;
  color: string;
  select?: Selection;
  bend?: 'right' | 'left' | 'auto';
}

export interface Layout {
  width: number;
  height: number;
  header: Box;
  columns: Column[];
  regions: RegionBox[];
  sites: SiteBox[];
  projects: ProjectBlock[];
  edges: Edge[];
  legendY: number;
}

export const CLUSTER_COLORS = ['#00A35C', '#016BF8', '#B45AF2', '#E07B00', '#DB3030', '#00A3B4', '#946F3F', '#C2185B', '#5C6C75'];

const PAD = 28;
const COL_GAP = 48;
const HEADER_H = 64;
const COL_HEAD = 36;
const REG_PAD = 12;
const REG_HEAD = 30;
const CUST_LANE = 196;
const ATLAS_LANE = 340;
const LANE_GAP = 84;
const SITE_W = CUST_LANE;
const GLYPH = 16;
const GLYPH_GAP = 5;
const LEFT_COL_W = 210;

const geoOrder = ['North America', 'South America', 'Europe', 'Middle East', 'Africa', 'Asia Pacific'];

function siteHeight(s: CustomerSite) {
  return 52 + (s.workloads ? 15 : 0);
}

export function buildLayout(d: Design, opts: { replication: boolean }): Layout {
  const clusterColor = new Map<string, string>();
  let ci = 0;
  for (const p of d.projects) for (const c of p.clusters) clusterColor.set(c.id, CLUSTER_COLORS[ci++ % CLUSTER_COLORS.length]);

  // ---------- collect regions per provider
  const regionSet = new Map<Provider, Set<string>>();
  const addRegion = (p: Provider | undefined, r: string | undefined) => {
    if (!p || !r) return;
    if (!regionSet.has(p)) regionSet.set(p, new Set());
    regionSet.get(p)!.add(r);
  };
  for (const p of d.projects) {
    for (const c of p.clusters) for (const g of replicaGroups(c)) for (const r of g.regions) addRegion(r.provider, r.region);
    for (const cn of p.connections) if (cn.type !== 'PUBLIC') addRegion(cn.provider, cn.region);
    for (const s of p.streams) addRegion(s.provider, s.region);
    for (const f of p.federation) addRegion(f.provider, f.region);
  }
  for (const s of d.sites) if (s.kind === 'CLOUD_NETWORK') addRegion(s.provider, s.region);

  const sortRegions = (p: Provider, rs: Set<string>) =>
    [...rs].sort((a, b) => {
      const ia = regionInfo(p, a);
      const ib = regionInfo(p, b);
      const ga = geoOrder.indexOf(ia?.geo ?? '');
      const gb = geoOrder.indexOf(ib?.geo ?? '');
      if (ga !== gb) return ga - gb;
      return REGIONS.findIndex((x) => x.provider === p && x.atlas === a) - REGIONS.findIndex((x) => x.provider === p && x.atlas === b);
    });

  const layout: Layout = {
    width: 0,
    height: 0,
    header: { x: PAD, y: PAD, w: 0, h: HEADER_H },
    columns: [],
    regions: [],
    sites: [],
    projects: [],
    edges: [],
    legendY: 0,
  };

  const siteBoxes = new Map<string, Box>();
  const pillByConn = new Map<string, Box>();
  const blocksByCluster = new Map<string, ClusterBlock[]>();
  const firstProjectBlock = new Map<string, ProjectBlock>();

  let x = PAD;
  const top = PAD + HEADER_H + 20;
  let maxBottom = top;

  // ---------- left column: on-prem / SaaS / users
  const offCloud = d.sites.filter((s) => s.kind !== 'CLOUD_NETWORK');
  if (offCloud.length) {
    let y = top + COL_HEAD + 10;
    for (const s of offCloud) {
      const box = { x: x + 7, y, w: LEFT_COL_W - 14, h: siteHeight(s) };
      layout.sites.push({ site: s, box });
      siteBoxes.set(s.id, box);
      y += box.h + 12;
    }
    const col = { key: 'customer', title: 'Customer locations', color: '#3D4F58', soft: '#F5F6F7', box: { x, y: top, w: LEFT_COL_W, h: y - top } };
    layout.columns.push(col);
    maxBottom = Math.max(maxBottom, y);
    x += LEFT_COL_W + COL_GAP + 30;
  }

  // ---------- provider columns
  for (const prov of PROVIDERS) {
    const rs = regionSet.get(prov.id);
    if (!rs || rs.size === 0) continue;
    const provHasSites = d.sites.some((s) => s.kind === 'CLOUD_NETWORK' && s.provider === prov.id);
    const custW = provHasSites ? CUST_LANE : 0;
    const regionW = REG_PAD * 2 + custW + (provHasSites ? LANE_GAP : 0) + ATLAS_LANE;
    const ordered = sortRegions(prov.id, rs);
    // Many regions across geographies -> one sub-column per geography (keeps global designs readable).
    const geoGroups: string[][] = [];
    if (ordered.length > 4) {
      for (const r of ordered) {
        const g = regionInfo(prov.id, r)?.geo ?? '';
        const last = geoGroups[geoGroups.length - 1];
        if (last && (regionInfo(prov.id, last[0])?.geo ?? '') === g) last.push(r);
        else geoGroups.push([r]);
      }
    } else geoGroups.push(ordered);
    const SUB_GAP = 16;
    const colW = geoGroups.length * regionW + (geoGroups.length - 1) * SUB_GAP + 24;
    let colBottom = top;

    for (let gi = 0; gi < geoGroups.length; gi++) {
    let y = top + COL_HEAD + 6;
    for (const region of geoGroups[gi]) {
      const info = regionInfo(prov.id, region);
      const rx = x + 12 + gi * (regionW + SUB_GAP);
      const ry = y;
      const contentTop = ry + REG_HEAD;

      // customer lane
      let cy = contentTop;
      const sitesHere = d.sites.filter((s) => s.kind === 'CLOUD_NETWORK' && s.provider === prov.id && s.region === region);
      for (const s of sitesHere) {
        const box = { x: rx + REG_PAD, y: cy, w: SITE_W, h: siteHeight(s) };
        layout.sites.push({ site: s, box });
        siteBoxes.set(s.id, box);
        cy += box.h + 10;
      }

      // atlas lane
      const ax = rx + REG_PAD + custW + (provHasSites ? LANE_GAP : 0);
      let ay = contentTop;
      for (const p of d.projects) {
        const clustersHere: { c: Cluster; rcs: { rc: RegionConfig; zone?: string; preferred: boolean; shards: number }[] }[] = [];
        for (const c of p.clusters) {
          const rcs: { rc: RegionConfig; zone?: string; preferred: boolean; shards: number }[] = [];
          for (const g of replicaGroups(c)) {
            const pr = priorities(g.regions);
            const maxP = Math.max(...g.regions.map((r) => pr.get(r.id) ?? 0));
            for (const rc of g.regions)
              if (rc.provider === prov.id && rc.region === region)
                rcs.push({ rc, zone: c.type === 'GEOSHARDED' ? g.label : undefined, preferred: (pr.get(rc.id) ?? 0) === maxP && maxP > 0, shards: g.shards });
          }
          if (rcs.length) clustersHere.push({ c, rcs });
        }
        const conns = p.connections.filter((cn) => cn.type !== 'PUBLIC' && cn.provider === prov.id && cn.region === region);
        const streams = p.streams.filter((s) => s.provider === prov.id && s.region === region);
        const feds = p.federation.filter((f) => f.provider === prov.id && f.region === region);
        if (!clustersHere.length && !conns.length && !streams.length && !feds.length) continue;

        const pb: ProjectBlock = { key: `${p.id}|${prov.id}:${region}`, project: p, box: { x: ax, y: ay, w: ATLAS_LANE, h: 0 }, clusters: [], chips: [], pills: [] };
        let by = ay + 24;
        const innerX = ax + 10;
        const innerW = ATLAS_LANE - 20;
        for (const { c, rcs } of clustersHere) {
          for (const { rc, zone, preferred, shards } of rcs) {
            const kinds: GlyphKind[] = [];
            for (let i = 0; i < rc.electable; i++) kinds.push(preferred && i === 0 ? 'P' : 'E');
            for (let i = 0; i < rc.readOnly; i++) kinds.push('R');
            for (let i = 0; i < rc.analytics; i++) kinds.push('A');
            if (c.search.mode === 'DEDICATED') for (let i = 0; i < rc.searchNodes; i++) kinds.push('S');
            const perRow = Math.max(1, Math.floor((innerW - 16 + GLYPH_GAP) / (GLYPH + GLYPH_GAP)));
            const rows = Math.max(1, Math.ceil(kinds.length / perRow));
            const h = 40 + rows * (GLYPH + GLYPH_GAP) + 4;
            const box = { x: innerX, y: by, w: innerW, h };
            const glyphs = kinds.map((k, i) => ({
              kind: k,
              x: innerX + 12 + (i % perRow) * (GLYPH + GLYPH_GAP),
              y: by + 40 + Math.floor(i / perRow) * (GLYPH + GLYPH_GAP),
            }));
            const tierLbl = c.clusterClass === 'DEDICATED' ? c.tier + (c.analyticsTier && rc.analytics ? ` · A:${c.analyticsTier}` : '') : c.clusterClass;
            const typeLbl = c.type === 'REPLICASET' ? 'Replica set' : c.type === 'SHARDED' ? 'Sharded' : 'Global';
            const block: ClusterBlock = {
              key: `${c.id}|${rc.id}`,
              cluster: c,
              projectId: p.id,
              color: clusterColor.get(c.id)!,
              box,
              title: c.name,
              sub: `${typeLbl} · ${tierLbl}${zone ? ` · zone ${zone}` : ''}${c.search.vectorSearch ? ' · Vector' : ''}`,
              badge: c.type !== 'REPLICASET' ? `×${shards} shard${shards > 1 ? 's' : ''}` : undefined,
              glyphs,
            };
            pb.clusters.push(block);
            const repKey = `${c.id}|${zone ?? ''}`; // zones of a global cluster replicate independently
            if (!blocksByCluster.has(repKey)) blocksByCluster.set(repKey, []);
            blocksByCluster.get(repKey)!.push(block);
            by += h + 8;
          }
        }
        for (const s of streams) {
          pb.chips.push({ key: s.id, box: { x: innerX, y: by, w: innerW, h: 22 }, label: `Stream Processing · ${s.name} (${s.tier})`, kind: 'stream', select: { kind: 'services', projectId: p.id } });
          by += 28;
        }
        for (const f of feds) {
          pb.chips.push({ key: f.id, box: { x: innerX, y: by, w: innerW, h: 22 }, label: `Data Federation · ${f.name}`, kind: 'federation', select: { kind: 'services', projectId: p.id } });
          by += 28;
        }
        if (!firstProjectBlock.has(p.id) && p.ipAccessList.length) {
          pb.chips.push({ key: `${p.id}-ip`, box: { x: innerX, y: by, w: innerW, h: 22 }, label: `IP access list · ${p.ipAccessList.length} entr${p.ipAccessList.length === 1 ? 'y' : 'ies'}`, kind: 'ipaccess', select: { kind: 'networking', projectId: p.id } });
          by += 28;
        }
        // endpoint pills on the left edge
        let py = ay + 26;
        for (const cn of conns) {
          const box = { x: ax - 68, y: py, w: 60, h: 18 };
          pb.pills.push({ key: cn.id, box, label: cn.type === 'PEERING' ? 'Peering' : 'PE', kind: cn.type === 'PEERING' ? 'peering' : 'pe' });
          pillByConn.set(cn.id, box);
          py += 24;
        }
        pb.box.h = Math.max(by - ay + 2, py - ay + 4, 44);
        layout.projects.push(pb);
        if (!firstProjectBlock.has(p.id)) firstProjectBlock.set(p.id, pb);
        ay += pb.box.h + 10;
      }

      const innerH = Math.max(cy - contentTop, ay - contentTop, 40);
      const box = { x: rx, y: ry, w: regionW, h: REG_HEAD + innerH + REG_PAD - 8 };
      layout.regions.push({
        key: `${prov.id}:${region}`,
        provider: prov.id,
        region,
        title: info ? info.native : region,
        sub: info ? `${info.label} · ${region}` : region,
        box,
        laneSplit: undefined,
      });
      y += box.h + 14;
    }
    colBottom = Math.max(colBottom, y);
    }
    const geoTitle = geoGroups.length > 1 ? ` · ${geoGroups.map((g) => regionInfo(prov.id, g[0])?.geo).join('  |  ')}` : '';
    layout.columns.push({ key: prov.id, title: prov.label + geoTitle, color: prov.color, soft: prov.soft, box: { x, y: top, w: colW, h: colBottom - top + 4 } });
    maxBottom = Math.max(maxBottom, colBottom + 4);
    x += colW + COL_GAP;
  }

  // ---------- edges: connections
  for (const p of d.projects) {
    for (const cn of p.connections) {
      const sb = siteBoxes.get(cn.siteId);
      if (!sb) continue;
      if (cn.type === 'PUBLIC') {
        const pb = firstProjectBlock.get(p.id);
        if (!pb) continue;
        layout.edges.push({
          id: cn.id,
          from: { x: sb.x + sb.w, y: sb.y + sb.h / 2 },
          to: { x: pb.box.x, y: pb.box.y + 12 },
          kind: 'public',
          label: 'Public / TLS',
          color: '#DB3030',
          select: { kind: 'networking', projectId: p.id },
        });
        continue;
      }
      const pill = pillByConn.get(cn.id);
      if (!pill) continue;
      const fromRight = sb.x + sb.w < pill.x;
      layout.edges.push({
        id: cn.id,
        from: { x: fromRight ? sb.x + sb.w : sb.x, y: sb.y + Math.min(sb.h / 2, 26) },
        to: { x: pill.x, y: pill.y + pill.h / 2 },
        kind: cn.type === 'PEERING' ? 'peering' : 'pe',
        label: '',
        color: cn.type === 'PEERING' ? '#946F3F' : '#016BF8',
        select: { kind: 'networking', projectId: p.id },
      });
    }
  }
  // site links
  for (const l of d.siteLinks) {
    const a = siteBoxes.get(l.from);
    const b = siteBoxes.get(l.to);
    if (!a || !b) continue;
    const ltr = a.x + a.w <= b.x;
    const rtl = b.x + b.w <= a.x;
    const from = ltr ? { x: a.x + a.w, y: a.y + a.h / 2 } : rtl ? { x: a.x, y: a.y + a.h / 2 } : { x: a.x, y: a.y + a.h / 2 };
    const to = ltr ? { x: b.x, y: b.y + b.h / 2 } : rtl ? { x: b.x + b.w, y: b.y + b.h / 2 } : { x: b.x, y: b.y + b.h / 2 };
    layout.edges.push({
      id: l.id,
      from,
      to,
      kind: 'sitelink',
      label: l.type.replace(/_/g, ' '),
      color: '#5C6C75',
      select: { kind: 'siteLink', id: l.id },
      bend: !ltr && !rtl ? 'left' : 'auto',
    });
  }
  // replication
  if (opts.replication) {
    for (const [cid, blocks] of blocksByCluster) {
      for (let i = 1; i < blocks.length; i++) {
        const a = blocks[i - 1].box;
        const b = blocks[i].box;
        const sameCol = Math.abs(a.x - b.x) < 5;
        layout.edges.push({
          id: `rep-${cid}-${i}`.replace(/\|/g, '-'),
          from: { x: a.x + a.w, y: a.y + 14 },
          to: sameCol ? { x: b.x + b.w, y: b.y + 14 } : { x: b.x, y: b.y + 14 },
          kind: 'replication',
          label: '',
          color: blocks[i].color,
          bend: sameCol ? 'right' : 'auto',
        });
      }
    }
  }

  const contentW = Math.max(x - COL_GAP + PAD, 1140);
  layout.header.w = contentW - PAD * 2;
  layout.legendY = maxBottom + 16;
  layout.width = contentW;
  layout.height = maxBottom + 16 + 60;
  return layout;
}
