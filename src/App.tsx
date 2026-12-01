import { useEffect, useMemo, useRef, useState } from 'react';
import type { Design, Finding, Selection, Severity } from './model/types';
import { useDesignStore } from './model/store';
import { validate } from './model/validate';
import { toTerraform } from './model/terraform';
import { billOfMaterials, toMarkdown } from './model/report';
import { TEMPLATES } from './model/templates';
import { normalizeDesign } from './model/normalize';
import agentPrompt from '../docs/agent-prompt.md?raw';
import mongodbLogo from './assets/mongodb-logo.png';
import { newCluster, newProject, newSite, nodeTotals } from './model/defaults';
import { providerInfo, regionInfo } from './model/catalog';
import { Diagram, type DiagramHandle } from './components/Diagram';
import { ClusterEditor } from './components/ClusterEditor';
import { DesignEditor, NetworkingEditor, OrgEditor, ProjectEditor, SecurityEditor, ServicesEditor, SiteEditor, SiteLinkEditor } from './components/Editors';

type Tab = 'diagram' | 'findings' | 'bom' | 'terraform' | 'report' | 'json';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'design';

function download(name: string, data: Blob | string, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const sevIcon: Record<Severity, string> = { error: '⛔', warning: '⚠️', info: 'ℹ️', ok: '✅' };

export default function App() {
  const { design, update, replace, undo, redo, canUndo, canRedo } = useDesignStore();
  const [selection, setSelection] = useState<Selection>({ kind: 'design' });
  const [tab, setTab] = useState<Tab>('diagram');
  const [menu, setMenu] = useState<'' | 'templates' | 'export' | 'open'>('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const diagramRef = useRef<DiagramHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const findings = useMemo(() => validate(design), [design]);
  const counts = useMemo(() => {
    const c = { error: 0, warning: 0, info: 0, ok: 0 } as Record<Severity, number>;
    findings.forEach((f) => c[f.severity]++);
    return c;
  }, [findings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  useEffect(() => {
    const close = () => setMenu('');
    if (menu) window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu]);

  const base = slug(`${design.meta.customer}-${design.meta.title}`);

  const doExport = async (kind: string) => {
    setMenu('');
    if (kind === 'svg' || kind === 'png') {
      if (tab !== 'diagram') {
        setTab('diagram');
        await new Promise((r) => setTimeout(r, 120));
      }
      if (kind === 'svg') download(`${base}.svg`, diagramRef.current?.exportSvg() ?? '', 'image/svg+xml');
      else {
        const b = await diagramRef.current?.exportPng();
        if (b) download(`${base}.png`, b);
      }
    }
    if (kind === 'json') download(`${base}.atlas.json`, JSON.stringify(design, null, 2), 'application/json');
    if (kind === 'tf') download(`${base}.tf`, toTerraform(design));
    if (kind === 'md') download(`${base}.md`, toMarkdown(design, findings), 'text/markdown');
  };

  const importText = (text: string): boolean => {
    try {
      // Tolerate agent output wrapped in prose or ```json fences.
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start < 0 || end <= start) throw new Error('No JSON object found');
      const { design: d, notes } = normalizeDesign(JSON.parse(text.slice(start, end + 1)));
      replace(d);
      setSelection({ kind: 'design' });
      setTab('diagram');
      if (notes.length) alert(`Imported with ${notes.length} note(s):\n\n- ${notes.join('\n- ')}\n\nCheck the Design review tab too.`);
      return true;
    } catch (e) {
      alert(`Import failed: ${(e as Error).message}`);
      return false;
    }
  };

  const onImport = (file: File) => {
    file.text().then(importText);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src={mongodbLogo} alt="MongoDB" height={20} />
          <span className="brand-sep" />
          <span>Atlas Architect</span>
        </div>
        <div className="doc-title">
          <input value={design.meta.customer} onChange={(e) => update((d) => void (d.meta.customer = e.target.value))} className="title-input customer" />
          <span className="sep">/</span>
          <input value={design.meta.title} onChange={(e) => update((d) => void (d.meta.title = e.target.value))} className="title-input" />
        </div>
        <div className="top-actions">
          <button className="tb" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
            ↶
          </button>
          <button className="tb" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
            ↷
          </button>
          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button className="tb" onClick={() => setMenu(menu === 'templates' ? '' : 'templates')}>
              New from template ▾
            </button>
            {menu === 'templates' && (
              <div className="menu">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      if (!confirm('Replace the current design? (Export JSON first to keep it. Undo also works.)')) return;
                      replace(t.build());
                      setSelection({ kind: 'design' });
                      setMenu('');
                      setTab('diagram');
                    }}
                  >
                    <b>{t.name}</b>
                    <span>{t.description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button className="tb" onClick={() => setMenu(menu === 'open' ? '' : 'open')}>
              Open ▾
            </button>
            {menu === 'open' && (
              <div className="menu">
                <button onClick={() => (setMenu(''), fileRef.current?.click())}>
                  <b>Open design file…</b>
                  <span>.json exported from this tool or produced by an agent</span>
                </button>
                <button onClick={() => (setMenu(''), setPasteText(''), setPasteOpen(true))}>
                  <b>Paste JSON from agent…</b>
                  <span>Paste the agent's answer; fences and extra text are ignored</span>
                </button>
                <button
                  onClick={() => {
                    setMenu('');
                    navigator.clipboard.writeText(agentPrompt).then(() => alert('Agent prompt copied. Paste it into your agent and replace <<PASTE CUSTOMER NOTES HERE>> with the customer info.'));
                  }}
                >
                  <b>Copy agent prompt template</b>
                  <span>Instructions + schema + example for turning customer notes into a design</span>
                </button>
                <button onClick={() => (setMenu(''), download('atlas-architect-agent-prompt.md', agentPrompt, 'text/markdown'))}>
                  <b>Download agent prompt template</b>
                  <span>Same, as a .md file</span>
                </button>
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.txt,.md"
            hidden
            onChange={(e) => {
              if (e.target.files?.[0]) onImport(e.target.files[0]);
              e.target.value = '';
            }}
          />
          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button className="tb tb-primary" onClick={() => setMenu(menu === 'export' ? '' : 'export')}>
              Export ▾
            </button>
            {menu === 'export' && (
              <div className="menu menu-right">
                <button onClick={() => doExport('png')}>
                  <b>Diagram · PNG</b>
                  <span>High-res image for slides</span>
                </button>
                <button onClick={() => doExport('svg')}>
                  <b>Diagram · SVG</b>
                  <span>Vector, editable in Lucid/Draw.io/Figma</span>
                </button>
                <button onClick={() => doExport('md')}>
                  <b>Design document · Markdown</b>
                  <span>Requirements, topology, BOM, open items</span>
                </button>
                <button onClick={() => doExport('tf')}>
                  <b>Terraform scaffold</b>
                  <span>mongodbatlas provider 2.x</span>
                </button>
                <button onClick={() => doExport('json')}>
                  <b>Design file · JSON</b>
                  <span>Save / share / re-open later</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {pasteOpen && (
        <div className="modal-backdrop" onClick={() => setPasteOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Paste design JSON</h3>
            <p className="muted">Paste the agent's output. This replaces the current design (undo still works).</p>
            <textarea autoFocus value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder='{ "version": 1, "meta": { ... }, "sites": [...], "projects": [...] }' />
            <div className="modal-actions">
              <button className="btn" onClick={() => setPasteOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={!pasteText.trim()} onClick={() => importText(pasteText) && setPasteOpen(false)}>
                Import
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="main">
        <Navigator design={design} selection={selection} onSelect={setSelection} update={update} />

        <div className="center">
          <nav className="tabs">
            <button className={tab === 'diagram' ? 'on' : ''} onClick={() => setTab('diagram')}>
              Diagram
            </button>
            <button className={tab === 'findings' ? 'on' : ''} onClick={() => setTab('findings')}>
              Design review
              {counts.error > 0 && <span className="count c-err">{counts.error}</span>}
              {counts.warning > 0 && <span className="count c-warn">{counts.warning}</span>}
            </button>
            <button className={tab === 'bom' ? 'on' : ''} onClick={() => setTab('bom')}>
              Bill of materials
            </button>
            <button className={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>
              Design doc
            </button>
            <button className={tab === 'terraform' ? 'on' : ''} onClick={() => setTab('terraform')}>
              Terraform
            </button>
            <button className={tab === 'json' ? 'on' : ''} onClick={() => setTab('json')}>
              JSON
            </button>
          </nav>
          <div className="tab-body">
            {tab === 'diagram' && <Diagram ref={diagramRef} design={design} selection={selection} onSelect={setSelection} />}
            {tab === 'findings' && <FindingsPanel findings={findings} onSelect={setSelection} />}
            {tab === 'bom' && <BomPanel design={design} />}
            {tab === 'report' && <CodePanel text={toMarkdown(design, findings)} filename={`${base}.md`} />}
            {tab === 'terraform' && <CodePanel text={toTerraform(design)} filename={`${base}.tf`} />}
            {tab === 'json' && <CodePanel text={JSON.stringify(design, null, 2)} filename={`${base}.atlas.json`} />}
          </div>
        </div>

        <aside className="inspector">
          <Inspector design={design} selection={selection} update={update} onSelect={setSelection} />
          <SelectionFindings findings={findings} selection={selection} />
        </aside>
      </div>
    </div>
  );
}

function sameTarget(a: Selection | undefined, b: Selection) {
  if (!a) return false;
  if (b.kind === 'project') return 'projectId' in a ? a.projectId === b.id : a.kind === 'project' && a.id === b.id;
  return JSON.stringify(a) === JSON.stringify(b);
}

function SelectionFindings({ findings, selection }: { findings: Finding[]; selection: Selection }) {
  const mine = findings.filter((f) => sameTarget(f.target, selection));
  if (!mine.length) return null;
  return (
    <div className="sel-findings">
      <h4>Review for this item</h4>
      {mine.map((f) => (
        <div key={f.id} className={`finding sev-${f.severity}`}>
          <span className="sev">{sevIcon[f.severity]}</span>
          <div>
            <b>{f.title}</b>
            <p>{f.detail}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Inspector({ design, selection, update, onSelect }: { design: Design; selection: Selection; update: ReturnType<typeof useDesignStore>['update']; onSelect: (s: Selection) => void }) {
  switch (selection.kind) {
    case 'design':
      return <DesignEditor design={design} update={update} />;
    case 'org':
      return <OrgEditor design={design} update={update} />;
    case 'site':
      return <SiteEditor design={design} update={update} id={selection.id} onSelect={onSelect} />;
    case 'siteLink':
      return <SiteLinkEditor design={design} update={update} id={selection.id} onSelect={onSelect} />;
    case 'project':
      return <ProjectEditor design={design} update={update} id={selection.id} onSelect={onSelect} />;
    case 'cluster':
      return <ClusterEditor design={design} update={update} projectId={selection.projectId} clusterId={selection.id} onDeleted={() => onSelect({ kind: 'project', id: selection.projectId })} />;
    case 'networking':
      return <NetworkingEditor design={design} update={update} id={selection.projectId} />;
    case 'security':
      return <SecurityEditor design={design} update={update} id={selection.projectId} />;
    case 'services':
      return <ServicesEditor design={design} update={update} id={selection.projectId} />;
  }
}

function Navigator({ design, selection, onSelect, update }: { design: Design; selection: Selection; onSelect: (s: Selection) => void; update: ReturnType<typeof useDesignStore>['update'] }) {
  const on = (s: Selection) => (JSON.stringify(s) === JSON.stringify(selection) ? 'on' : '');
  const item = (s: Selection, label: React.ReactNode, cls = '') => (
    <li className={`${on(s)} ${cls}`} onClick={() => onSelect(s)}>
      {label}
    </li>
  );
  return (
    <aside className="nav">
      <ul>
        {item({ kind: 'design' }, <>📋 Requirements & overview</>)}
        {item({ kind: 'org' }, <>🏢 Organization</>)}
      </ul>

      <div className="nav-head">
        <span>Customer networks</span>
        <span className="nav-add">
          <button
            title="Add cloud VPC/VNet"
            onClick={() => {
              const s = newSite(`App network ${design.sites.length + 1}`);
              update((d) => void d.sites.push(s));
              onSelect({ kind: 'site', id: s.id });
            }}
          >
            + Cloud
          </button>
          <button
            title="Add on-prem data center"
            onClick={() => {
              const s = newSite(`Data center ${design.sites.length + 1}`, { kind: 'ON_PREM', provider: undefined, region: undefined, cidr: '172.16.0.0/16' });
              update((d) => void d.sites.push(s));
              onSelect({ kind: 'site', id: s.id });
            }}
          >
            + On-prem
          </button>
        </span>
      </div>
      <ul>
        {design.sites.map((s) =>
          item(
            { kind: 'site', id: s.id },
            <>
              <span className="dot" style={{ background: s.provider ? providerInfo(s.provider).color : '#5C6C75' }} />
              {s.name}
              <span className="muted small"> {s.provider ? regionInfo(s.provider, s.region)?.native : s.kind === 'ON_PREM' ? 'on-prem' : s.kind.toLowerCase()}</span>
            </>,
          ),
        )}
        {design.sites.length === 0 && <li className="empty">No customer networks</li>}
      </ul>

      <div className="nav-head">
        <span>Atlas projects</span>
        <span className="nav-add">
          <button
            onClick={() => {
              const p = newProject(design.projects.length ? `Project ${design.projects.length + 1}` : 'Production', { environment: design.projects.length ? 'STAGING' : 'PROD' });
              p.clusters.push(newCluster('Cluster0'));
              update((d) => void d.projects.push(p));
              onSelect({ kind: 'project', id: p.id });
            }}
          >
            + Project
          </button>
        </span>
      </div>
      <ul>
        {design.projects.map((p) => (
          <li key={p.id} className="group">
            <div className={`group-head ${on({ kind: 'project', id: p.id })}`} onClick={() => onSelect({ kind: 'project', id: p.id })}>
              📁 {p.name} <span className={`env env-${p.environment}`}>{p.environment}</span>
            </div>
            <ul>
              {p.clusters.map((c) =>
                item(
                  { kind: 'cluster', projectId: p.id, id: c.id },
                  <>
                    🍃 {c.name} <span className="muted small">{c.clusterClass === 'DEDICATED' ? c.tier : c.clusterClass} · {nodeTotals(c).data}n</span>
                  </>,
                ),
              )}
              <li
                className="add"
                onClick={() => {
                  const c = newCluster(`Cluster${p.clusters.length}`);
                  update((d) => void d.projects.find((x) => x.id === p.id)!.clusters.push(c));
                  onSelect({ kind: 'cluster', projectId: p.id, id: c.id });
                }}
              >
                + cluster
              </li>
              {item({ kind: 'networking', projectId: p.id }, <>🔌 Networking <span className="muted small">{p.connections.length} conn</span></>)}
              {item({ kind: 'security', projectId: p.id }, <>🛡️ Security</>)}
              {item({ kind: 'services', projectId: p.id }, <>⚡ Streams & Federation</>)}
            </ul>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function FindingsPanel({ findings, onSelect }: { findings: Finding[]; onSelect: (s: Selection) => void }) {
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const shown = findings.filter((f) => filter === 'all' || f.severity === filter);
  const cats = [...new Set(shown.map((f) => f.category))];
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>Design review</h3>
        <div className="filters">
          {(['all', 'error', 'warning', 'info', 'ok'] as const).map((s) => (
            <button key={s} className={filter === s ? 'on' : ''} onClick={() => setFilter(s)}>
              {s === 'all' ? 'All' : `${sevIcon[s]} ${s}`} ({s === 'all' ? findings.length : findings.filter((f) => f.severity === s).length})
            </button>
          ))}
        </div>
      </div>
      <p className="muted">Automated checks against Atlas limits and best practices. Errors = will not deploy as designed; warnings = resilience/security risk; info = discussion points with the customer.</p>
      {cats.map((cat) => (
        <div key={cat} className="finding-group">
          <h4>{cat}</h4>
          {shown
            .filter((f) => f.category === cat)
            .map((f) => (
              <div key={f.id} className={`finding sev-${f.severity} ${f.target ? 'clickable' : ''}`} onClick={() => f.target && onSelect(f.target)}>
                <span className="sev">{sevIcon[f.severity]}</span>
                <div>
                  <b>{f.title}</b>
                  <p>{f.detail}</p>
                </div>
              </div>
            ))}
        </div>
      ))}
      {shown.length === 0 && <p className="muted">Nothing here. 🎉</p>}
    </div>
  );
}

function BomPanel({ design }: { design: Design }) {
  const rows = billOfMaterials(design);
  const total = rows.reduce((a, r) => ({ count: a.count + r.count, vcpu: a.vcpu + r.vcpu, ram: a.ram + r.ramGb, disk: a.disk + r.storageGb }), { count: 0, vcpu: 0, ram: 0, disk: 0 });
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>Bill of materials</h3>
      </div>
      <p className="muted">Node inventory per cluster/region. vCPU/RAM are approximate (AWS reference specs). Use the Atlas pricing calculator for cost.</p>
      <table className="bom">
        <thead>
          <tr>
            <th>Project</th>
            <th>Cluster</th>
            <th>Role</th>
            <th>Tier</th>
            <th className="n">Nodes</th>
            <th className="n">vCPU</th>
            <th className="n">RAM GB</th>
            <th className="n">Disk GB</th>
            <th>Where</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{r.project}</td>
              <td>{r.cluster}</td>
              <td>{r.role}</td>
              <td>
                <code>{r.tier}</code>
              </td>
              <td className="n">{r.count}</td>
              <td className="n">{r.vcpu || '—'}</td>
              <td className="n">{r.ramGb || '—'}</td>
              <td className="n">{r.storageGb || '—'}</td>
              <td className="small">{r.where}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4}>Total</td>
            <td className="n">{total.count}</td>
            <td className="n">{total.vcpu}</td>
            <td className="n">{total.ram}</td>
            <td className="n">{total.disk}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CodePanel({ text, filename }: { text: string; filename: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="panel code-panel">
      <div className="panel-head">
        <h3>{filename}</h3>
        <div className="filters">
          <button
            onClick={() => {
              navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? 'Copied ✓' : 'Copy'}
          </button>
          <button onClick={() => download(filename, text)}>Download</button>
        </div>
      </div>
      <pre>{text}</pre>
    </div>
  );
}
