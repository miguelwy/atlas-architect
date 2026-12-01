import type { Draft } from 'immer';
import type { Cluster, Design, Provider, RegionConfig } from '../model/types';
import { MONGO_VERSIONS, PROVIDERS, READ_PREFERENCES, SEARCH_TIERS, TIERS, WRITE_CONCERNS, regionsFor, tierInfo } from '../model/catalog';
import { allRegions, clusterKind, newRegion, newZone, nodeTotals, priorities, resilience } from '../model/defaults';
import type { Update } from '../model/store';
import { Btn, Field, Grid, Note, Section, Select, Stepper, Text, Toggle, Num } from './ui';

const tierOptions = (providers: Provider[]) =>
  TIERS.filter((t) => providers.every((p) => t.providers.includes(p))).map((t) => ({
    value: t.id,
    label: `${t.id} — ${t.vcpu} vCPU / ${t.ramGb} GB${t.burstable ? ' (burstable)' : ''}${t.family === 'NVME' ? ` · ${t.defaultStorageGb} GB NVMe` : ''}`,
    group: t.family === 'GENERAL' ? 'General' : t.family === 'LOW_CPU' ? 'Low-CPU (R)' : 'Local NVMe SSD',
  }));

export function RegionPicker({ provider, region, onChange }: { provider: Provider; region: string; onChange: (p: Provider, r: string) => void }) {
  return (
    <span className="region-picker">
      <Select<Provider>
        value={provider}
        onChange={(p) => onChange(p, regionsFor(p)[0].atlas)}
        options={PROVIDERS.map((p) => ({ value: p.id, label: p.label }))}
      />
      <Select
        value={region}
        onChange={(r) => onChange(provider, r)}
        options={regionsFor(provider).map((r) => ({ value: r.atlas, label: `${r.native} · ${r.label}`, group: r.geo }))}
      />
    </span>
  );
}

function RegionTable({
  regions,
  mutate,
  searchDedicated,
  title,
}: {
  regions: RegionConfig[];
  mutate: (fn: (rs: Draft<RegionConfig>[]) => void) => void;
  searchDedicated: boolean;
  title?: string;
}) {
  const pr = priorities(regions);
  const res = resilience(regions);
  const multiProv = new Set(regions.filter((r) => r.electable > 0).map((r) => r.provider)).size > 1;
  return (
    <div className="region-table">
      {title && <div className="region-table-title">{title}</div>}
      {regions.map((r, i) => (
        <div key={r.id} className="rg-row">
          <div className="rg-top">
            <span className={`prio ${pr.get(r.id) === 7 ? 'prio-top' : ''}`} title="Election priority (order = priority)">
              {pr.get(r.id) || '—'}
            </span>
            <RegionPicker
              provider={r.provider}
              region={r.region}
              onChange={(p, reg) =>
                mutate((rs) => {
                  rs[i].provider = p;
                  rs[i].region = reg;
                })
              }
            />
            <span className="row-actions">
              <button title="Raise priority" disabled={i === 0} onClick={() => mutate((rs) => void rs.splice(i - 1, 0, rs.splice(i, 1)[0]))}>
                ↑
              </button>
              <button title="Lower priority" disabled={i === regions.length - 1} onClick={() => mutate((rs) => void rs.splice(i + 1, 0, rs.splice(i, 1)[0]))}>
                ↓
              </button>
              <button title="Remove region" disabled={regions.length <= 1} onClick={() => mutate((rs) => void rs.splice(i, 1))}>
                ✕
              </button>
            </span>
          </div>
          <div className="rg-counts">
            <label title="Electable nodes: vote, can become primary">
              <span className="k k-e">Electable</span>
              <Stepper value={r.electable} max={7} onChange={(v) => mutate((rs) => void (rs[i].electable = v))} />
            </label>
            <label title="Read-only nodes: no vote, local low-latency reads">
              <span className="k k-r">Read-only</span>
              <Stepper value={r.readOnly} max={50} onChange={(v) => mutate((rs) => void (rs[i].readOnly = v))} />
            </label>
            <label title="Analytics nodes: isolated BI / analytics reads">
              <span className="k k-a">Analytics</span>
              <Stepper value={r.analytics} max={50} onChange={(v) => mutate((rs) => void (rs[i].analytics = v))} />
            </label>
            {searchDedicated && (
              <label title="Dedicated Search Nodes in this region">
                <span className="k k-s">Search</span>
                <Stepper value={r.searchNodes} max={32} onChange={(v) => mutate((rs) => void (rs[i].searchNodes = v))} />
              </label>
            )}
          </div>
        </div>
      ))}
      <div className="region-table-foot">
        <Btn
          small
          onClick={() =>
            mutate((rs) => {
              const last = rs[rs.length - 1];
              const prov = last?.provider ?? 'AWS';
              const used = new Set(rs.filter((x) => x.provider === prov).map((x) => x.region));
              const next = regionsFor(prov).find((x) => !used.has(x.atlas))?.atlas ?? regionsFor(prov)[0].atlas;
              rs.push(newRegion(prov, next, 0));
            })
          }
        >
          + Add region
        </Btn>
        <span className="res-badges">
          <span className={`badge ${[3, 5, 7].includes(res.electable) ? 'b-ok' : 'b-err'}`}>
            {res.electable} electable · majority {res.majority}
          </span>
          <span className={`badge ${res.survivesRegion ? 'b-ok' : 'b-muted'}`}>{res.survivesRegion ? '✓ region outage' : '✗ region outage'}</span>
          {multiProv && <span className={`badge ${res.survivesProvider ? 'b-ok' : 'b-warn'}`}>{res.survivesProvider ? '✓ cloud outage' : '✗ cloud outage'}</span>}
        </span>
      </div>
    </div>
  );
}

const PRESETS: { label: string; build: (p: Provider, base: string) => RegionConfig[] }[] = [
  { label: '3 nodes · 1 region', build: (p, b) => [newRegion(p, b, 3)] },
  {
    label: '2-2-1 · 3 regions',
    build: (p, b) => {
      const others = regionsFor(p).filter((r) => r.atlas !== b && r.geo === regionsFor(p).find((x) => x.atlas === b)?.geo);
      return [newRegion(p, b, 2), newRegion(p, others[0]?.atlas ?? b, 2), newRegion(p, others[1]?.atlas ?? b, 1)];
    },
  },
  {
    label: '1-1-1 · 3 regions',
    build: (p, b) => {
      const others = regionsFor(p).filter((r) => r.atlas !== b && r.geo === regionsFor(p).find((x) => x.atlas === b)?.geo);
      return [newRegion(p, b, 1), newRegion(p, others[0]?.atlas ?? b, 1), newRegion(p, others[1]?.atlas ?? b, 1)];
    },
  },
  {
    label: '3 + DR read-only',
    build: (p, b) => {
      const others = regionsFor(p).filter((r) => r.atlas !== b && r.geo === regionsFor(p).find((x) => x.atlas === b)?.geo);
      return [newRegion(p, b, 3), newRegion(p, others[0]?.atlas ?? b, 0, 2)];
    },
  },
  { label: 'Multi-cloud 2-2-1', build: () => [newRegion('AWS', 'US_EAST_1', 2), newRegion('AZURE', 'US_EAST_2', 2), newRegion('GCP', 'US_EAST_4', 1)] },
];

export function ClusterEditor({ design, update, projectId, clusterId, onDeleted }: { design: Design; update: Update; projectId: string; clusterId: string; onDeleted: () => void }) {
  const p = design.projects.find((x) => x.id === projectId);
  const c = p?.clusters.find((x) => x.id === clusterId);
  if (!p || !c) return <Note>Cluster not found.</Note>;

  const mut = (fn: (c: Draft<Cluster>) => void) =>
    update((d) => {
      const cc = d.projects.find((x) => x.id === projectId)?.clusters.find((x) => x.id === clusterId);
      if (cc) fn(cc);
    });

  const providers = [...new Set(allRegions(c).map((r) => r.provider))];
  const t = tierInfo(c.tier);
  const totals = nodeTotals(c);
  const dedicated = c.clusterClass === 'DEDICATED';
  const searchDedicated = c.search.mode === 'DEDICATED';

  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Cluster · {p.name}</div>
          <h3>{c.name}</h3>
          <div className="muted">{clusterKind(c)}</div>
        </div>
        <Btn
          kind="danger"
          small
          onClick={() => {
            if (!confirm(`Delete cluster ${c.name}?`)) return;
            update((d) => {
              const pp = d.projects.find((x) => x.id === projectId)!;
              pp.clusters = pp.clusters.filter((x) => x.id !== clusterId);
            });
            onDeleted();
          }}
        >
          Delete
        </Btn>
      </div>

      <div className="stat-row">
        <div className="stat">
          <b>{totals.data}</b>
          <span>data nodes</span>
        </div>
        <div className="stat">
          <b>{totals.shards}</b>
          <span>{c.type === 'REPLICASET' ? 'replica set' : 'shards'}</span>
        </div>
        {dedicated && t && (
          <div className="stat">
            <b>{t.vcpu * totals.data}</b>
            <span>vCPU total</span>
          </div>
        )}
        {dedicated && t && (
          <div className="stat">
            <b>{t.ramGb * totals.data}</b>
            <span>GB RAM total</span>
          </div>
        )}
        {totals.search > 0 && (
          <div className="stat">
            <b>{totals.search}</b>
            <span>search nodes</span>
          </div>
        )}
      </div>

      <Section title="Basics">
        <Grid>
          <Field label="Cluster name">
            <Text value={c.name} onChange={(v) => mut((x) => void (x.name = v))} />
          </Field>
          <Field label="Class">
            <Select
              value={c.clusterClass}
              onChange={(v) =>
                mut((x) => {
                  x.clusterClass = v;
                  if (v !== 'DEDICATED') {
                    x.type = 'REPLICASET';
                    x.regions = [newRegion(x.regions[0]?.provider ?? 'AWS', x.regions[0]?.region ?? 'US_EAST_1', 3)];
                  }
                })
              }
              options={[
                { value: 'DEDICATED', label: 'Dedicated (M10+)' },
                { value: 'FLEX', label: 'Flex (dev/test, low traffic)' },
                { value: 'FREE', label: 'Free (M0)' },
              ]}
            />
          </Field>
          {dedicated && (
            <Field label="Cluster type">
              <Select
                value={c.type}
                onChange={(v) =>
                  mut((x) => {
                    x.type = v;
                    if (v === 'GEOSHARDED' && x.zones.length === 0) {
                      x.zones = [
                        newZone('Zone 1', x.regions.length ? x.regions.map((r) => ({ ...r })) : [newRegion('AWS', 'US_EAST_1', 3)]),
                        newZone('Zone 2', [newRegion('AWS', 'EU_WEST_1', 3)]),
                      ];
                    }
                    if (v !== 'REPLICASET' && (tierInfo(x.tier)?.ramGb ?? 0) < 8) x.tier = 'M30';
                  })
                }
                options={[
                  { value: 'REPLICASET', label: 'Replica set' },
                  { value: 'SHARDED', label: 'Sharded cluster' },
                  { value: 'GEOSHARDED', label: 'Global cluster (zones)' },
                ]}
              />
            </Field>
          )}
          <Field label="MongoDB version">
            <Select value={c.mongoVersion} onChange={(v) => mut((x) => void (x.mongoVersion = v))} options={MONGO_VERSIONS} />
          </Field>
          <Field label="Workload / purpose" wide>
            <Text value={c.workload} onChange={(v) => mut((x) => void (x.workload = v))} placeholder="e.g. Orders OLTP, 20k ops/s, 2 TB" />
          </Field>
        </Grid>
      </Section>

      {dedicated && (
        <Section title="Hardware & storage">
          <Grid>
            <Field label="Cluster tier" hint="Specs approximate (AWS). Low-CPU (R) tiers: more RAM per vCPU. NVMe: local SSD, fixed size, highest IOPS.">
              <Select value={c.tier} onChange={(v) => mut((x) => void ((x.tier = v), tierInfo(v)?.family === 'NVME' && (x.storageGb = tierInfo(v)!.defaultStorageGb)))} options={tierOptions(providers)} />
            </Field>
            <Field label="Analytics node tier" hint="Analytics nodes can run a different (often larger/smaller) tier than electable nodes.">
              <Select value={c.analyticsTier} onChange={(v) => mut((x) => void (x.analyticsTier = v))} options={[{ value: '', label: 'Same as cluster tier' }, ...tierOptions(providers)]} />
            </Field>
            {t?.family !== 'NVME' && (
              <Field label="Storage per node (GB)" hint={t ? `Default ${t.defaultStorageGb} GB, max ${t.maxStorageGb} GB` : ''}>
                <Num value={c.storageGb} min={10} max={14000} onChange={(v) => mut((x) => void (x.storageGb = v ?? 10))} />
              </Field>
            )}
            {providers.length === 1 && providers[0] === 'AWS' && t?.family !== 'NVME' && (
              <Field label="AWS volume">
                <Select
                  value={c.volumeType}
                  onChange={(v) => mut((x) => void (x.volumeType = v))}
                  options={[
                    { value: 'STANDARD', label: 'Standard (gp3)' },
                    { value: 'PROVISIONED', label: 'Provisioned IOPS (io2)' },
                  ]}
                />
              </Field>
            )}
            {c.volumeType === 'PROVISIONED' && (
              <Field label="Provisioned IOPS">
                <Num value={c.provisionedIops} min={100} max={64000} step={100} onChange={(v) => mut((x) => void (x.provisionedIops = v ?? 3000))} />
              </Field>
            )}
            {c.type === 'SHARDED' && (
              <Field label="Number of shards">
                <Num value={c.numShards} min={1} max={100} onChange={(v) => mut((x) => void (x.numShards = v ?? 1))} />
              </Field>
            )}
          </Grid>
          {t?.family !== 'NVME' && (
            <>
              <div className="subhead">Auto-scaling</div>
              <Grid>
                <Toggle checked={c.autoScaling.compute} onChange={(v) => mut((x) => void (x.autoScaling.compute = v))} label="Compute auto-scaling" />
                <Toggle checked={c.autoScaling.storage} onChange={(v) => mut((x) => void (x.autoScaling.storage = v))} label="Storage auto-scaling" />
                {c.autoScaling.compute && (
                  <>
                    <Toggle checked={c.autoScaling.computeScaleDown} onChange={(v) => mut((x) => void (x.autoScaling.computeScaleDown = v))} label="Allow scale down" />
                    <Toggle checked={c.autoScaling.analyticsCompute} onChange={(v) => mut((x) => void (x.autoScaling.analyticsCompute = v))} label="Analytics nodes scale independently" />
                    <Field label="Min tier">
                      <Select value={c.autoScaling.minTier} onChange={(v) => mut((x) => void (x.autoScaling.minTier = v))} options={tierOptions(providers)} />
                    </Field>
                    <Field label="Max tier">
                      <Select value={c.autoScaling.maxTier} onChange={(v) => mut((x) => void (x.autoScaling.maxTier = v))} options={tierOptions(providers)} />
                    </Field>
                  </>
                )}
              </Grid>
            </>
          )}
        </Section>
      )}

      <Section title={c.type === 'GEOSHARDED' ? 'Zones & regions' : 'Regions & nodes'}>
        {c.type !== 'GEOSHARDED' && dedicated && (
          <div className="presets">
            <span className="muted">Presets:</span>
            {PRESETS.map((pr) => (
              <button key={pr.label} className="chip-btn" onClick={() => mut((x) => void (x.regions = pr.build(x.regions[0]?.provider ?? 'AWS', x.regions[0]?.region ?? 'US_EAST_1')))}>
                {pr.label}
              </button>
            ))}
          </div>
        )}
        {c.type !== 'GEOSHARDED' &&
          (dedicated ? (
            <RegionTable regions={c.regions} searchDedicated={searchDedicated} mutate={(fn) => mut((x) => fn(x.regions))} title={c.type === 'SHARDED' ? `Per-shard topology (repeated ×${c.numShards})` : undefined} />
          ) : (
            <Field label="Region">
              <RegionPicker provider={c.regions[0].provider} region={c.regions[0].region} onChange={(pv, rg) => mut((x) => void (x.regions = [newRegion(pv, rg, 3)]))} />
            </Field>
          ))}
        {c.type === 'GEOSHARDED' && (
          <>
            <Grid>
              <Toggle
                checked={c.features.globalWritesManagedShardKeys}
                onChange={(v) => mut((x) => void (x.features.globalWritesManagedShardKeys = v))}
                label="Atlas-managed sharding (location field)"
                hint="Atlas-managed: shard key {location, ...}, zones mapped by country. Self-managed: you define shard keys and zone ranges."
              />
            </Grid>
            {c.zones.map((z, zi) => (
              <div key={z.id} className="zone-card">
                <div className="zone-head">
                  <input className="zone-name" value={z.name} onChange={(e) => mut((x) => void (x.zones[zi].name = e.target.value))} />
                  <span className="muted">shards</span>
                  <Stepper value={z.shards} min={1} max={50} onChange={(v) => mut((x) => void (x.zones[zi].shards = v))} />
                  <button className="icon-btn" title="Remove zone" disabled={c.zones.length <= 1} onClick={() => mut((x) => void x.zones.splice(zi, 1))}>
                    ✕
                  </button>
                </div>
                <Field label="Locations mapped to this zone" wide>
                  <Text value={z.locations} onChange={(v) => mut((x) => void (x.zones[zi].locations = v))} placeholder="e.g. US, CA, MX" />
                </Field>
                <RegionTable regions={z.regions} searchDedicated={searchDedicated} mutate={(fn) => mut((x) => fn(x.zones[zi].regions))} />
              </div>
            ))}
            <Btn small onClick={() => mut((x) => void x.zones.push(newZone(`Zone ${x.zones.length + 1}`, [newRegion('AWS', 'AP_SOUTHEAST_1', 3)])))}>
              + Add zone
            </Btn>
          </>
        )}
      </Section>

      {dedicated && (
        <Section title="Search & Vector Search" defaultOpen={c.search.mode !== 'NONE'}>
          <Grid>
            <Field label="Search architecture" hint="Coupled: mongot runs on data nodes. Dedicated: separate Search Nodes for workload isolation and independent scaling.">
              <Select
                value={c.search.mode}
                onChange={(v) =>
                  mut((x) => {
                    x.search.mode = v;
                    if (v === 'DEDICATED') for (const r of allRegions(x)) if (r.electable > 0 && r.searchNodes === 0) r.searchNodes = 2;
                  })
                }
                options={[
                  { value: 'NONE', label: 'Not used' },
                  { value: 'COUPLED', label: 'Coupled (on data nodes)' },
                  { value: 'DEDICATED', label: 'Dedicated Search Nodes' },
                ]}
              />
            </Field>
            {searchDedicated && (
              <Field label="Search node tier">
                <Select value={c.search.tier} onChange={(v) => mut((x) => void (x.search.tier = v))} options={SEARCH_TIERS} />
              </Field>
            )}
            <Toggle checked={c.search.vectorSearch} onChange={(v) => mut((x) => void (x.search.vectorSearch = v))} label="Atlas Vector Search (RAG / semantic)" />
          </Grid>
          {searchDedicated && <Note>Set search node counts per region in the region table above (min 2 per region for HA).</Note>}
        </Section>
      )}

      <Section title="Backup & DR" defaultOpen={false}>
        <Grid>
          <Toggle checked={c.backup.enabled} onChange={(v) => mut((x) => void (x.backup.enabled = v))} label="Cloud Backup" />
          {c.backup.enabled && dedicated && (
            <Toggle checked={c.backup.continuous} onChange={(v) => mut((x) => void (x.backup.continuous = v))} label="Continuous backup (point-in-time)" />
          )}
          {c.backup.continuous && (
            <Field label="PIT restore window (days)">
              <Num value={c.backup.pitWindowDays} min={1} max={35} onChange={(v) => mut((x) => void (x.backup.pitWindowDays = v ?? 7))} />
            </Field>
          )}
        </Grid>
        {c.backup.enabled && dedicated && (
          <>
            <div className="subhead">Retention</div>
            <Grid cols={3}>
              <Field label="Hourly (days)">
                <Num value={c.backup.hourlyRetentionDays} min={0} onChange={(v) => mut((x) => void (x.backup.hourlyRetentionDays = v ?? 0))} />
              </Field>
              <Field label="Daily (days)">
                <Num value={c.backup.dailyRetentionDays} min={0} onChange={(v) => mut((x) => void (x.backup.dailyRetentionDays = v ?? 0))} />
              </Field>
              <Field label="Weekly (weeks)">
                <Num value={c.backup.weeklyRetentionWeeks} min={0} onChange={(v) => mut((x) => void (x.backup.weeklyRetentionWeeks = v ?? 0))} />
              </Field>
              <Field label="Monthly (months)">
                <Num value={c.backup.monthlyRetentionMonths} min={0} onChange={(v) => mut((x) => void (x.backup.monthlyRetentionMonths = v ?? 0))} />
              </Field>
              <Field label="Yearly (years)">
                <Num value={c.backup.yearlyRetentionYears} min={0} onChange={(v) => mut((x) => void (x.backup.yearlyRetentionYears = v ?? 0))} />
              </Field>
            </Grid>
            <div className="subhead">Multi-region snapshot distribution</div>
            {c.backup.copyRegions.map((cr, i) => {
              const [pv, rg] = cr.split(':') as [Provider, string];
              return (
                <div key={i} className="inline-row">
                  <RegionPicker provider={pv} region={rg} onChange={(np, nr) => mut((x) => void (x.backup.copyRegions[i] = `${np}:${nr}`))} />
                  <button className="icon-btn" onClick={() => mut((x) => void x.backup.copyRegions.splice(i, 1))}>
                    ✕
                  </button>
                </div>
              );
            })}
            <Btn small onClick={() => mut((x) => void x.backup.copyRegions.push(`${x.regions[0]?.provider ?? 'AWS'}:${regionsFor(x.regions[0]?.provider ?? 'AWS')[1].atlas}`))}>
              + Copy snapshots to region
            </Btn>
          </>
        )}
      </Section>

      <Section title="App behaviour & data features" defaultOpen={false}>
        <Grid>
          <Field label="Read preference">
            <Select value={c.readPreference} onChange={(v) => mut((x) => void (x.readPreference = v))} options={READ_PREFERENCES} />
          </Field>
          <Field label="Write concern">
            <Select value={c.writeConcern} onChange={(v) => mut((x) => void (x.writeConcern = v))} options={WRITE_CONCERNS} />
          </Field>
        </Grid>
        <Grid>
          <Toggle checked={c.features.terminationProtection} onChange={(v) => mut((x) => void (x.features.terminationProtection = v))} label="Termination protection" />
          <Toggle checked={c.features.onlineArchive} onChange={(v) => mut((x) => void (x.features.onlineArchive = v))} label="Online Archive" hint="Age-out cold data to cloud object storage, queryable via federation." />
          <Toggle checked={c.features.dataFederation} onChange={(v) => mut((x) => void (x.features.dataFederation = v))} label="Queried via Data Federation" />
          <Toggle checked={c.features.triggers} onChange={(v) => mut((x) => void (x.features.triggers = v))} label="Atlas Triggers" />
          <Toggle checked={c.features.csfle} onChange={(v) => mut((x) => void (x.features.csfle = v))} label="Client-Side Field Level Encryption" />
          <Toggle checked={c.features.queryableEncryption} onChange={(v) => mut((x) => void (x.features.queryableEncryption = v))} label="Queryable Encryption" />
          <Toggle checked={c.features.timeSeries} onChange={(v) => mut((x) => void (x.features.timeSeries = v))} label="Time series collections" />
          <Toggle checked={c.features.changeStreamsHeavy} onChange={(v) => mut((x) => void (x.features.changeStreamsHeavy = v))} label="Heavy change streams / CDC" />
        </Grid>
        <Field label="Notes" wide>
          <Text multiline value={c.notes} onChange={(v) => mut((x) => void (x.notes = v))} />
        </Field>
      </Section>
    </div>
  );
}
