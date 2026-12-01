import { useState, type ReactNode } from 'react';

export function Section({ title, children, defaultOpen = true, right }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`section ${open ? 'open' : ''}`}>
      <header onClick={() => setOpen(!open)}>
        <span className="caret">{open ? '▾' : '▸'}</span>
        <h4>{title}</h4>
        {right && (
          <span className="section-right" onClick={(e) => e.stopPropagation()}>
            {right}
          </span>
        )}
      </header>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>
      <span className="field-label">
        {label}
        {hint && (
          <span className="hint" title={hint}>
            ⓘ
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

export function Text({ value, onChange, placeholder, multiline }: { value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  return multiline ? (
    <textarea value={value} placeholder={placeholder} rows={3} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  );
}

export function Num({ value, onChange, min, max, step, nullable }: { value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; nullable?: boolean }) {
  return (
    <input
      type="number"
      value={value ?? ''}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') return onChange(nullable ? null : (min ?? 0));
        let n = Number(raw);
        if (Number.isNaN(n)) return;
        if (min !== undefined) n = Math.max(min, n);
        if (max !== undefined) n = Math.min(max, n);
        onChange(n);
      }}
    />
  );
}

export function Select<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: (T | { value: T; label: string; group?: string })[] }) {
  const norm = options.map((o) => (typeof o === 'string' ? { value: o, label: o, group: undefined as string | undefined } : o));
  const groups = [...new Set(norm.map((o) => o.group))];
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {groups.length > 1
        ? groups.map((g) => (
            <optgroup key={g ?? '_'} label={g ?? ''}>
              {norm
                .filter((o) => o.group === g)
                .map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
            </optgroup>
          ))
        : norm.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
    </select>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="toggle" title={hint}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
      <span>{label}</span>
      {hint && <span className="hint">ⓘ</span>}
    </label>
  );
}

export function Stepper({ value, onChange, min = 0, max = 50 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <span className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>
        −
      </button>
      <span>{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>
        +
      </button>
    </span>
  );
}

export function Btn({ children, onClick, kind = 'default', title, small }: { children: ReactNode; onClick: () => void; kind?: 'default' | 'primary' | 'danger' | 'ghost'; title?: string; small?: boolean }) {
  return (
    <button type="button" className={`btn btn-${kind} ${small ? 'btn-sm' : ''}`} onClick={onClick} title={title}>
      {children}
    </button>
  );
}

export function Grid({ children, cols = 2 }: { children: ReactNode; cols?: number }) {
  return <div className={`grid grid-${cols}`}>{children}</div>;
}

export function Note({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'warn' }) {
  return <div className={`note note-${kind}`}>{children}</div>;
}
