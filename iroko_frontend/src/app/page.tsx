'use client'

import { useState, useEffect, useCallback } from 'react'
import { predict, getPredictions, getStats, recordOutcome } from '@/lib/api'
import type { PredictionResult, LoggedPrediction, Stats, PredictionInput } from '@/lib/api'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer
} from 'recharts'

// ── Colours ────────────────────────────────────────────────────────────────
const GREEN = '#1DB954'
const AMBER = '#F5A623'
const RED   = '#E74C3C'
const MUTED = '#8892A4'

const riskColor = (tier: string) =>
  tier === 'HIGH' ? RED : tier === 'MEDIUM' ? AMBER : GREEN

// ── Sidebar ────────────────────────────────────────────────────────────────
function Sidebar({ active, onNav }: { active: string; onNav: (v: string) => void }) {
  const items = [
    { id: 'dashboard', label: 'Overview', icon: '⬡' },
    { id: 'predict',   label: 'Predict',  icon: '◈' },
    { id: 'history',   label: 'History',  icon: '◷' },
  ]
  return (
    <aside style={{
      width: 220, minHeight: '100vh', background: '#0F1623',
      borderRight: '1px solid #1E2A42', display: 'flex',
      flexDirection: 'column', padding: '0 12px', flexShrink: 0,
    }}>
      <div style={{ padding: '28px 12px 24px' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, color: GREEN, letterSpacing: '-0.5px' }}>
          IrokoTV
        </div>
        <div style={{ fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', marginTop: 2 }}>
          Churn Prediction System
        </div>
      </div>
      <nav style={{ flex: 1 }}>
        {items.map(it => (
          <button key={it.id} onClick={() => onNav(it.id)}
            className={`nav-item${active === it.id ? ' active' : ''}`}
            style={{ border: 'none', width: '100%', textAlign: 'left', marginBottom: 2 }}>
            <span style={{ fontSize: 16, width: 20 }}>{it.icon}</span>
            {it.label}
          </button>
        ))}
      </nav>
      <div style={{
        margin: '0 0 24px', padding: '12px',
        background: 'rgba(29,185,84,0.06)', border: '1px solid rgba(29,185,84,0.15)', borderRadius: 8,
      }}>
        <div style={{ fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Active Model</div>
        <div style={{ fontSize: 12, color: GREEN, fontWeight: 600, marginTop: 4 }}>RF+XGB Ensemble</div>
        <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>v1 · Soft Voting</div>
      </div>
    </aside>
  )
}

// ── KPI Card ───────────────────────────────────────────────────────────────
function KpiCard({ label, value, sub, accent, delay = 0 }: {
  label: string; value: string | number; sub?: string; accent?: string; delay?: number
}) {
  return (
    <div className={`card fade-up fade-up-${delay + 1}`} style={{ padding: '20px 24px' }}>
      <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, marginTop: 8, color: accent || '#E8EDF5', lineHeight: 1 }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 12, color: MUTED, marginTop: 6 }}>{sub}</div>}
    </div>
  )
}

// ── Churn Ring ─────────────────────────────────────────────────────────────
function ChurnRing({ prob, tier }: { prob: number; tier: string }) {
  const r = 70
  const circ = 2 * Math.PI * r
  const color = riskColor(tier)
  return (
    <svg width={180} height={180} style={{ display: 'block', margin: '0 auto' }}>
      <circle cx={90} cy={90} r={r} fill="none" stroke="#1E2A42" strokeWidth={10} />
      <circle cx={90} cy={90} r={r} fill="none" stroke={color} strokeWidth={10}
        strokeLinecap="round" strokeDasharray={circ}
        strokeDashoffset={circ * (1 - prob)}
        transform="rotate(-90 90 90)" className="churn-ring"
        style={{ filter: `drop-shadow(0 0 8px ${color}88)` }} />
      <text x={90} y={84} textAnchor="middle" fill={color}
        style={{ fontFamily: 'var(--font-display)', fontSize: 28 }}>
        {Math.round(prob * 100)}%
      </text>
      <text x={90} y={104} textAnchor="middle" fill={MUTED} style={{ fontSize: 11 }}>
        churn probability
      </text>
    </svg>
  )
}

// ── Risk Badge ─────────────────────────────────────────────────────────────
function RiskBadge({ tier }: { tier: string }) {
  return (
    <span className={`badge-${tier.toLowerCase()}`}
      style={{ padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
      {tier} RISK
    </span>
  )
}

// ── Prob Bar ───────────────────────────────────────────────────────────────
function ProbBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: MUTED }}>{label}</span>
        <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color }}>{(value * 100).toFixed(1)}%</span>
      </div>
      <div style={{ height: 6, background: '#1E2A42', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${value * 100}%`, background: color, borderRadius: 3,
          transition: 'width 0.8s cubic-bezier(0.34,1.56,0.64,1)',
        }} />
      </div>
    </div>
  )
}

// ── Field wrapper ──────────────────────────────────────────────────────────
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{
        display: 'block', fontSize: 11, color: MUTED, marginBottom: 6,
        textTransform: 'uppercase', letterSpacing: '0.08em'
      }}>{label}</label>
      {children}
    </div>
  )
}

// ── Section header ─────────────────────────────────────────────────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10, color: GREEN, textTransform: 'uppercase',
      letterSpacing: '0.15em', marginBottom: 16, fontWeight: 600,
    }}>{children}</div>
  )
}

// ── Default form values ────────────────────────────────────────────────────
const defaultForm: PredictionInput = {
  age: 34,
  gender: 'Female',
  tenure: 24,
  usage_frequency: 18,
  support_calls: 1,       // was 1 — fine
  payment_delay: 3,       // was 5 — fine  
  subscription_type: 'Premium',   // was Basic — this matters
  contract_length: 'Annual',
  total_spend: 600,
  last_interaction: 7,    // was 20 — lower is better
}

// ── Predict View ───────────────────────────────────────────────────────────
function PredictView() {
  const [form, setForm]       = useState<PredictionInput>(defaultForm)
  const [loading, setLoading] = useState(false)
  const [result, setResult]   = useState<PredictionResult | null>(null)
  const [error, setError]     = useState('')

  const set = (k: keyof PredictionInput, v: string | number) =>
    setForm(f => ({ ...f, [k]: v }))

  const submit = async () => {
    setLoading(true); setError(''); setResult(null)
    try {
      const r = await predict(form)
      setResult(r)
    } catch (e: any) {
      setError(e.message || 'Could not reach the Flask API. Make sure it is running on port 5000.')
    } finally { setLoading(false) }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 400px', gap: 24, alignItems: 'start' }}>

      {/* ── Form ── */}
      <div className="card fade-up" style={{ padding: 28 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, marginBottom: 6 }}>
          Subscriber Profile
        </div>
        <div style={{ fontSize: 13, color: MUTED, marginBottom: 28 }}>
          Enter the subscriber&#39;s details to generate a churn risk prediction.
        </div>

        {/* Demographics */}
        <SectionLabel>Demographics</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
          <Field label="Age">
            <input className="field" type="number" min={18} max={80} value={form.age}
              onChange={e => set('age', +e.target.value)} />
          </Field>
          <Field label="Gender">
            <select className="field" value={form.gender} onChange={e => set('gender', e.target.value)}>
              {['Male', 'Female'].map(v => <option key={v}>{v}</option>)}
            </select>
          </Field>
        </div>

        {/* Subscription */}
        <SectionLabel>Subscription</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 24 }}>
          <Field label="Plan Tier">
            <select className="field" value={form.subscription_type}
              onChange={e => set('subscription_type', e.target.value)}>
              {['Basic', 'Standard', 'Premium'].map(v => <option key={v}>{v}</option>)}
            </select>
          </Field>
          <Field label="Contract Length">
            <select className="field" value={form.contract_length}
              onChange={e => set('contract_length', e.target.value)}>
              {['Annual', 'Monthly', 'Quarterly'].map(v => <option key={v}>{v}</option>)}
            </select>
          </Field>
          <Field label="Total Spend ($)">
            <input className="field" type="number" min={0} step="0.01" value={form.total_spend}
              onChange={e => set('total_spend', +e.target.value)} />
          </Field>
        </div>

        {/* Engagement */}
        <SectionLabel>Engagement</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
          <Field label="Tenure (months)">
            <input className="field" type="number" min={1} value={form.tenure}
              onChange={e => set('tenure', +e.target.value)} />
          </Field>
          <Field label="Usage Frequency (sessions/month)">
            <input className="field" type="number" min={0} value={form.usage_frequency}
              onChange={e => set('usage_frequency', +e.target.value)} />
          </Field>
          <Field label="Last Interaction (days ago)">
            <input className="field" type="number" min={0} value={form.last_interaction}
              onChange={e => set('last_interaction', +e.target.value)} />
          </Field>
          <Field label="Support Calls">
            <input className="field" type="number" min={0} value={form.support_calls}
              onChange={e => set('support_calls', +e.target.value)} />
          </Field>
        </div>

        {/* Billing */}
        <SectionLabel>Billing</SectionLabel>
        <div style={{ marginBottom: 28 }}>
          <Field label="Payment Delay (days)">
            <input className="field" type="number" min={0} value={form.payment_delay}
              onChange={e => set('payment_delay', +e.target.value)} />
          </Field>
        </div>

        {error && (
          <div style={{
            background: 'rgba(231,76,60,0.1)', border: '1px solid rgba(231,76,60,0.3)',
            borderRadius: 8, padding: '12px 16px', marginBottom: 16, color: RED, fontSize: 13,
          }}>{error}</div>
        )}

        <button className="btn-primary" onClick={submit} disabled={loading}>
          {loading ? 'Analysing subscriber…' : 'Generate Churn Prediction →'}
        </button>
      </div>

      {/* ── Result Panel ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {!result ? (
          <div className="card" style={{ padding: 40, textAlign: 'center', border: '1px dashed #1E2A42' }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>◈</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, marginBottom: 8 }}>
              No prediction yet
            </div>
            <div style={{ fontSize: 13, color: MUTED }}>
              Fill in the subscriber profile and click Generate to see the churn risk analysis.
            </div>
          </div>
        ) : (
          <>
            <div className="card fade-up" style={{ padding: '28px 24px', textAlign: 'center' }}>
              <ChurnRing prob={result.churn_prob} tier={result.risk_tier} />
              <div style={{ marginTop: 16 }}><RiskBadge tier={result.risk_tier} /></div>
              <div style={{ fontSize: 13, color: MUTED, marginTop: 12 }}>{result.description}</div>
            </div>

            <div className="card fade-up" style={{ padding: 20 }}>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Class Probabilities
              </div>
              <ProbBar label="Churn"  value={result.churn_prob}  color={riskColor(result.risk_tier)} />
              <ProbBar label="Retain" value={result.retain_prob} color={GREEN} />
            </div>

            <div className="card fade-up" style={{ padding: 20 }}>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Retention Actions
              </div>
              {result.recommendations.map((rec, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'flex-start' }}>
                  <span style={{ color: GREEN, fontSize: 14, marginTop: 1, flexShrink: 0 }}>→</span>
                  <span style={{ fontSize: 13, color: '#C8D0DC', lineHeight: 1.5 }}>{rec}</span>
                </div>
              ))}
            </div>

            <div className="card fade-up" style={{ padding: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[
                  ['Prediction ID', `#${result.prediction_id}`],
                  ['Customer ID',   `#${result.customer_id}`],
                  ['Model',         result.model_version],
                  ['Scored at',     new Date(result.predicted_at).toLocaleTimeString()],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div style={{ fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{k}</div>
                    <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', marginTop: 2 }}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Dashboard Overview ─────────────────────────────────────────────────────
function DashboardView() {
  const [stats, setStats]     = useState<Stats | null>(null)
  const [recent, setRecent]   = useState<LoggedPrediction[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([getStats(), getPredictions(10)])
      setStats(s)
      setRecent(p.predictions)
    } catch { /* API not running yet */ }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const pieData = stats ? [
    { name: 'High Risk',   value: stats.high_risk,   color: RED   },
    { name: 'Medium Risk', value: stats.medium_risk, color: AMBER },
    { name: 'Low Risk',    value: stats.low_risk,    color: GREEN },
  ] : []

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
        <KpiCard delay={0} label="Total Predictions"
          value={loading ? '—' : (stats?.total_predictions ?? 0)} sub="All time" />
        <KpiCard delay={1} label="High Risk"
          value={loading ? '—' : (stats?.high_risk ?? 0)}
          sub="≥ 70% churn probability" accent={RED} />
        <KpiCard delay={2} label="Avg Churn Prob"
          value={loading ? '—' : `${((stats?.avg_churn_prob ?? 0) * 100).toFixed(1)}%`}
          sub="Across all predictions" accent={AMBER} />
        <KpiCard delay={3} label="Avg Retention"
          value={loading ? '—' : `${((stats?.avg_retention_rate ?? 0) * 100).toFixed(1)}%`}
          sub="Across all predictions" accent={GREEN} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 16, marginBottom: 24 }}>
        <div className="card fade-up fade-up-3" style={{ padding: 24 }}>
          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 20 }}>Risk Distribution</div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={pieData} barSize={48}>
              <XAxis dataKey="name" tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#141C2E', border: '1px solid #1E2A42', borderRadius: 8, fontSize: 12 }}
                cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {pieData.map((entry, i) => <Cell key={i} fill={entry.color} fillOpacity={0.85} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card fade-up fade-up-4" style={{ padding: 24 }}>
          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 16 }}>Risk Breakdown</div>
          {stats && stats.total_predictions > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={65}
                    dataKey="value" stroke="none">
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: '#141C2E', border: '1px solid #1E2A42', borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                {pieData.map(d => (
                  <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: d.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 11, color: MUTED, flex: 1 }}>{d.name}</span>
                    <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}>{d.value}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div style={{ textAlign: 'center', color: MUTED, fontSize: 13, paddingTop: 40 }}>
              No predictions yet.
            </div>
          )}
        </div>
      </div>

      <div className="card fade-up fade-up-5" style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 500 }}>Recent Predictions</div>
          <button onClick={load} style={{ fontSize: 11, color: GREEN, background: 'none', border: 'none', cursor: 'pointer' }}>
            ↻ Refresh
          </button>
        </div>
        {recent.length === 0 ? (
          <div style={{ textAlign: 'center', color: MUTED, fontSize: 13, padding: '32px 0' }}>
            No predictions logged yet. Go to Predict to run your first analysis.
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th><th>Gender</th><th>Age</th><th>Plan</th>
                <th>Tenure</th><th>Last Interaction</th>
                <th>Churn %</th><th>Retain %</th><th>Risk</th>
              </tr>
            </thead>
            <tbody>
              {recent.map(p => (
                <tr key={p.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', color: MUTED }}>#{p.id}</td>
                  <td>{p.gender}</td>
                  <td>{p.age}</td>
                  <td>{p.subscription_type}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{p.tenure}mo</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{p.last_interaction}d</td>
                  <td style={{ fontFamily: 'var(--font-mono)', color: riskColor(p.risk_tier) }}>
                    {(p.churn_probability * 100).toFixed(1)}%
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', color: GREEN }}>
                    {(p.retention_rate * 100).toFixed(1)}%
                  </td>
                  <td><RiskBadge tier={p.risk_tier} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── History View ───────────────────────────────────────────────────────────
function HistoryView() {
  const [rows, setRows]       = useState<LoggedPrediction[]>([])
  const [filter, setFilter]   = useState('')
  const [recording, setRec]   = useState<number | null>(null)
  const [outcome, setOutcome] = useState({ churned: '1', type: 'none', notes: '' })

  const load = useCallback(async () => {
    try {
      const { predictions } = await getPredictions(100, filter || undefined)
      setRows(predictions)
    } catch {}
  }, [filter])

  useEffect(() => { load() }, [load])

  const saveOutcome = async (id: number) => {
    await recordOutcome(id, +outcome.churned, outcome.type, outcome.notes)
    setRec(null)
    load()
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {['', 'HIGH', 'MEDIUM', 'LOW'].map(tier => (
          <button key={tier} onClick={() => setFilter(tier)} style={{
            padding: '7px 16px', borderRadius: 6, fontSize: 12, cursor: 'pointer',
            fontFamily: 'var(--font-body)', fontWeight: 500,
            background: filter === tier ? GREEN : 'transparent',
            color: filter === tier ? '#000' : MUTED,
            border: `1px solid ${filter === tier ? GREEN : '#1E2A42'}`,
            transition: 'all 0.15s',
          }}>{tier || 'All'}</button>
        ))}
        <button onClick={load} style={{ marginLeft: 'auto', fontSize: 11, color: GREEN, background: 'none', border: 'none', cursor: 'pointer' }}>
          ↻ Refresh
        </button>
      </div>

      <div className="card" style={{ padding: 24 }}>
        <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 20 }}>Prediction History</div>
        {rows.length === 0 ? (
          <div style={{ textAlign: 'center', color: MUTED, fontSize: 13, padding: '32px 0' }}>No records found.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th><th>Plan</th><th>Contract</th>
                <th>Tenure</th><th>Usage</th><th>Support</th><th>Delay</th>
                <th>Churn %</th><th>Risk</th><th>Predicted</th><th>Outcome</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(p => (
                <>
                  <tr key={p.id}>
                    <td style={{ fontFamily: 'var(--font-mono)', color: MUTED }}>#{p.id}</td>
                    <td>{p.subscription_type}</td>
                    <td>{p.contract_length}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{p.tenure}mo</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{p.usage_frequency}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{p.support_calls}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{p.payment_delay}d</td>
                    <td style={{ fontFamily: 'var(--font-mono)', color: riskColor(p.risk_tier) }}>
                      {(p.churn_probability * 100).toFixed(1)}%
                    </td>
                    <td><RiskBadge tier={p.risk_tier} /></td>
                    <td style={{ fontSize: 11, color: MUTED }}>
                      {new Date(p.predicted_at).toLocaleDateString()}
                    </td>
                    <td style={{ fontSize: 11 }}>
                      {p.actual_outcome === null
                        ? <span style={{ color: MUTED }}>Pending</span>
                        : p.actual_outcome === 1
                          ? <span style={{ color: RED }}>Churned</span>
                          : <span style={{ color: GREEN }}>Retained</span>}
                    </td>
                    <td>
                      {p.actual_outcome === null && (
                        <button onClick={() => setRec(recording === p.id ? null : p.id)}
                          style={{
                            fontSize: 11, color: GREEN, background: 'none',
                            border: '1px solid rgba(29,185,84,0.3)', borderRadius: 4,
                            padding: '3px 8px', cursor: 'pointer',
                          }}>Record</button>
                      )}
                    </td>
                  </tr>
                  {recording === p.id && (
                    <tr key={`rec-${p.id}`}>
                      <td colSpan={12} style={{ padding: '16px 12px', background: 'rgba(29,185,84,0.04)' }}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                          <Field label="Did they churn?">
                            <select className="field" style={{ width: 140 }}
                              value={outcome.churned} onChange={e => setOutcome(o => ({ ...o, churned: e.target.value }))}>
                              <option value="1">Yes — Churned</option>
                              <option value="0">No — Retained</option>
                            </select>
                          </Field>
                          <Field label="Intervention Used">
                            <select className="field" style={{ width: 160 }}
                              value={outcome.type} onChange={e => setOutcome(o => ({ ...o, type: e.target.value }))}>
                              {['none', 'discount', 'recommendation', 'direct_contact', 'loyalty_offer'].map(v => <option key={v}>{v}</option>)}
                            </select>
                          </Field>
                          <Field label="Notes (optional)">
                            <input className="field" style={{ width: 220 }} placeholder="Any relevant context…"
                              value={outcome.notes} onChange={e => setOutcome(o => ({ ...o, notes: e.target.value }))} />
                          </Field>
                          <button onClick={() => saveOutcome(p.id)} style={{
                            background: GREEN, color: '#000', border: 'none', borderRadius: 6,
                            padding: '10px 20px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                          }}>Save Outcome</button>
                          <button onClick={() => setRec(null)} style={{
                            background: 'none', border: '1px solid #1E2A42', color: MUTED,
                            borderRadius: 6, padding: '10px 16px', fontSize: 12, cursor: 'pointer',
                          }}>Cancel</button>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Root Page ──────────────────────────────────────────────────────────────
export default function Page() {
  const [view, setView] = useState('dashboard')

  const titles: Record<string, { title: string; sub: string }> = {
    dashboard: { title: 'Overview',          sub: 'System-wide churn prediction summary and recent activity.' },
    predict:   { title: 'Predict Churn',     sub: 'Enter a subscriber profile to generate a real-time churn risk score.' },
    history:   { title: 'Prediction History', sub: 'All logged predictions. Record actual outcomes to validate model accuracy.' },
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <Sidebar active={view} onNav={setView} />
      <main style={{ flex: 1, padding: '32px 36px', overflowX: 'hidden' }}>
        <div style={{ marginBottom: 32 }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 400, letterSpacing: '-0.5px' }}>
            {titles[view].title}
          </h1>
          <p style={{ fontSize: 13, color: MUTED, marginTop: 4 }}>{titles[view].sub}</p>
        </div>
        {view === 'dashboard' && <DashboardView />}
        {view === 'predict'   && <PredictView />}
        {view === 'history'   && <HistoryView />}
      </main>
    </div>
  )
}
