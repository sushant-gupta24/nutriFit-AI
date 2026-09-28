import { useCallback, useEffect, useState } from 'react'
import { Check, Droplets, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { calculateWaterProgress, validateWaterAmount, type WaterLog } from '../lib/waterService'
import { supabase } from '../lib/supabase'
import type { NutritionTargets } from '../lib/nutritionService'

function getTodayRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  const historyStart = new Date(start)
  historyStart.setDate(historyStart.getDate() - 29)
  return { start, end, historyStart }
}

export function WaterPage() {
  const { user } = useAuth()
  const [logs, setLogs] = useState<WaterLog[]>([])
  const [targetMl, setTargetMl] = useState<number | null>(null)
  const [amount, setAmount] = useState('250')
  const [editId, setEditId] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [loading, setLoading] = useState(Boolean(supabase))
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase to track water.')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!supabase || !user) return
    const { end, historyStart } = getTodayRange()
    const [logsResult, targetResult] = await Promise.all([
      supabase.from('water_logs').select('id, amount_ml, logged_at').gte('logged_at', historyStart.toISOString()).lt('logged_at', end.toISOString()).order('logged_at', { ascending: false }),
      supabase.from('user_preferences').select('preference_value').eq('user_id', user.id).eq('preference_key', 'nutrition_targets').maybeSingle(),
    ])
    if (logsResult.error) setError('Water history could not be loaded.')
    else setLogs((logsResult.data ?? []) as WaterLog[])
    const target = targetResult.data?.preference_value as NutritionTargets | null
    setTargetMl(target?.water_ml ?? null)
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load, user])

  const { start: todayStart, end: todayEnd } = getTodayRange()
  const todaysLogs = logs.filter(log => new Date(log.logged_at) >= todayStart && new Date(log.logged_at) < todayEnd)
  const olderLogs = logs.filter(log => new Date(log.logged_at) < todayStart)
  const progress = calculateWaterProgress(todaysLogs, targetMl)

  async function addWater(value: number) {
    if (!supabase || !user) return setError('Connect Supabase to save water logs.')
    const validation = validateWaterAmount(value)
    if (validation) return setError(validation)
    setSaving(true)
    setError('')
    const { error: insertError } = await supabase.from('water_logs').insert({ user_id: user.id, amount_ml: value })
    setSaving(false)
    if (insertError) return setError(insertError.message || 'Water entry could not be saved.')
    await load()
  }

  async function saveEdit(id: string) {
    if (!supabase) return
    const value = Number(editAmount)
    const validation = validateWaterAmount(value)
    if (validation) return setError(validation)
    setSaving(true)
    const { error: updateError } = await supabase.from('water_logs').update({ amount_ml: value }).eq('id', id)
    setSaving(false)
    if (updateError) return setError(updateError.message || 'Water entry could not be updated.')
    setEditId('')
    setEditAmount('')
    await load()
  }

  async function remove(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('water_logs').delete().eq('id', id)
    if (deleteError) setError(deleteError.message || 'Water entry could not be removed.')
    else setLogs(current => current.filter(item => item.id !== id))
  }

  return <div className="water-page">
    <header className="module-heading"><div><span className="eyebrow"><Droplets size={14}/> HYDRATION</span><h1>Water tracking</h1><p>Daily progress and history from your saved water entries.</p></div></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <section className="water-summary"><div className="water-summary-head"><span className="water-big-icon"><Droplets size={21}/></span><div><span className="eyebrow">TODAY</span><strong>{progress.consumedMl} / {progress.targetMl ?? '—'} ml</strong><small>{progress.targetMl == null ? 'Complete the nutrition test to set a daily target.' : `${progress.remainingMl} ml remaining`}</small></div></div><div className="water-progress-track"><span style={{ width: `${progress.progressPercent ?? 0}%` }}/></div><p>{progress.progressPercent == null ? 'No saved water target' : `${Math.round(progress.progressPercent)}% of your estimated target`}</p><div className="water-add-controls"><button type="button" className="button button-secondary" onClick={() => void addWater(250)} disabled={saving}>+250 ml</button><button type="button" className="button button-secondary" onClick={() => void addWater(500)} disabled={saving}>+500 ml</button><form onSubmit={event => { event.preventDefault(); void addWater(Number(amount)) }}><label className="sr-only" htmlFor="water-amount">Amount in milliliters</label><input id="water-amount" type="number" min="1" max="10000" step="1" value={amount} onChange={event => setAmount(event.target.value)}/><span>ml</span><button type="submit" className="button button-primary" disabled={saving}><Plus size={15}/> Add water</button></form></div></section>
    <section className="water-history"><div className="section-heading"><div><span className="eyebrow">TODAY</span><h2>Water entries</h2></div><span className="log-count">{todaysLogs.length} entries</span></div>{loading ? <div className="screen-state"><span className="spinner"/><p>Loading water history…</p></div> : todaysLogs.length === 0 ? <div className="empty-log"><Droplets size={22}/><p>No water entries recorded today.</p></div> : <div className="water-entry-list">{todaysLogs.map(log => <WaterEntry key={log.id} log={log} editId={editId} editAmount={editAmount} saving={saving} setEditAmount={setEditAmount} setEdit={(id, value) => { setEditId(id); setEditAmount(value) }} onSave={saveEdit} onRemove={remove}/>)}</div>}</section>
    <section className="water-history water-older-history"><div className="section-heading"><div><span className="eyebrow">LAST 30 DAYS</span><h2>Water history</h2></div><span className="log-count">{olderLogs.length} entries</span></div>{loading ? null : olderLogs.length === 0 ? <p className="history-empty">No earlier water entries recorded.</p> : <div className="water-entry-list">{olderLogs.map(log => <WaterEntry key={log.id} log={log} editId={editId} editAmount={editAmount} saving={saving} setEditAmount={setEditAmount} setEdit={(id, value) => { setEditId(id); setEditAmount(value) }} onSave={saveEdit} onRemove={remove} showDate/>)}</div>}</section>
  </div>
}

function WaterEntry({ log, editId, editAmount, saving, setEditAmount, setEdit, onSave, onRemove, showDate = false }: { log: WaterLog; editId: string; editAmount: string; saving: boolean; setEditAmount: (value: string) => void; setEdit: (id: string, amount: string) => void; onSave: (id: string) => Promise<void>; onRemove: (id: string) => Promise<void>; showDate?: boolean }) {
  return <article className="water-entry" key={log.id}>{editId === log.id ? <><input aria-label="Water amount in milliliters" type="number" min="1" max="10000" step="1" value={editAmount} onChange={event => setEditAmount(event.target.value)}/><span>ml</span><button type="button" className="icon-button" aria-label="Save water amount" disabled={saving} onClick={() => void onSave(log.id)}><Check size={15}/></button></> : <><div><strong>{log.amount_ml} ml</strong><small>{showDate ? new Date(log.logged_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : new Date(log.logged_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div><div className="food-log-actions"><button type="button" className="icon-button" aria-label="Edit water amount" onClick={() => setEdit(log.id, String(log.amount_ml))}><Pencil size={15}/></button><button type="button" className="icon-button danger-icon" aria-label="Delete water entry" onClick={() => void onRemove(log.id)}><Trash2 size={15}/></button></div></>}</article>
}