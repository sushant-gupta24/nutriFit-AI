import { useCallback, useEffect, useMemo, useState } from 'react'
import { MapPin, Sprout } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { filterSeasonalFoods, seasonalAvailabilityNotice, type SeasonalFood } from '../lib/seasonalService'
import { supabase } from '../lib/supabase'

const seasons = ['spring', 'summer', 'autumn', 'winter']

export function SeasonalPage() {
  const { user } = useAuth()
  const [foods, setFoods] = useState<SeasonalFood[]>([])
  const [region, setRegion] = useState('')
  const [season, setSeason] = useState('')
  const [loading, setLoading] = useState(Boolean(supabase))
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase to browse seasonal food catalog tags.')

  const load = useCallback(async () => {
    if (!supabase || !user) return
    const { data, error: loadError } = await supabase.from('foods').select('id, name, brand, source, category, seasonal_seasons, local_regions, is_vegetarian, is_vegan, allergens, allergen_data_complete, created_at').order('name')
    if (loadError) setError('Seasonal food catalog could not be loaded.')
    else setFoods((data ?? []) as SeasonalFood[])
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load, user])

  const results = useMemo(() => filterSeasonalFoods(foods, season, region), [foods, season, region])
  return <div className="seasonal-page">
    <header className="module-heading"><div><span className="eyebrow"><Sprout size={14}/> SEASONAL FOOD</span><h1>Browse by season and region</h1><p>Results require explicit season and region tags in the food catalog.</p></div></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <div className="seasonal-notice"><MapPin size={16}/><p>{seasonalAvailabilityNotice} Tags are curated catalog metadata, not a live market feed.</p></div>
    <section className="seasonal-controls"><label className="field-label">Season<select value={season} onChange={event => setSeason(event.target.value)}><option value="">Choose season</option>{seasons.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label><label className="field-label">Region<input value={region} onChange={event => setRegion(event.target.value)} placeholder="Enter a catalog region" maxLength={100}/></label></section>
    {loading ? <div className="screen-state"><span className="spinner"/><p>Loading seasonal food tags…</p></div> : !season || !region.trim() ? <p className="history-empty">Select a season and enter a region to see matching catalog entries.</p> : results.length === 0 ? <p className="history-empty">No foods are tagged for this season and region. No availability is inferred.</p> : <div className="seasonal-food-list">{results.map(food => <article key={food.id} className="seasonal-food-row"><div><strong>{food.name}</strong><small>{food.category ?? 'Category not set'} · {food.source}</small></div><div>{food.seasonal_seasons.map(item => <span key={item} className="seasonal-tag">{item}</span>)}{food.local_regions.map(item => <span key={item} className="seasonal-tag region">{item}</span>)}</div></article>)}</div>}
  </div>
}