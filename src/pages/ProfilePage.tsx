import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, Save, UserRound } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { supabase } from '../lib/supabase'
import type { ActivityLevel, DietType, FitnessGoal, Gender, Profile } from '../types/database'

const goalOptions: { value: FitnessGoal; label: string }[] = [{ value: 'weight_loss', label: 'Weight loss' }, { value: 'weight_gain', label: 'Weight gain' }, { value: 'muscle_gain', label: 'Muscle gain' }, { value: 'maintain_weight', label: 'Maintain weight' }, { value: 'general_fitness', label: 'General fitness' }]
const dietOptions: { value: DietType; label: string }[] = [{ value: 'vegetarian', label: 'Vegetarian' }, { value: 'non_vegetarian', label: 'Non-vegetarian' }, { value: 'vegan', label: 'Vegan' }, { value: 'other', label: 'Other' }]
const activityOptions: { value: ActivityLevel; label: string }[] = [{ value: 'sedentary', label: 'Sedentary' }, { value: 'lightly_active', label: 'Lightly active' }, { value: 'moderately_active', label: 'Moderately active' }, { value: 'very_active', label: 'Very active' }, { value: 'extremely_active', label: 'Extremely active' }]
const splitList = (value: string) => value.split(',').map(item => item.trim()).filter(Boolean)

export function ProfilePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const onboarding = params.get('setup') === '1'
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [form, setForm] = useState({ full_name: '', age: '', gender: '' as Gender | '', height_cm: '', weight_kg: '', activity_level: '' as ActivityLevel | '', fitness_goal: '' as FitnessGoal | '', diet_type: '' as DietType | '', allergies: '', dietary_restrictions: '', exercise_restrictions: '', pregnancy_profile: false })

  useEffect(() => {
    let active = true
    async function loadProfile() {
      if (!supabase || !user) { setLoading(false); setError('Supabase is not connected. Configure it to save your profile.'); return }
      const { data, error: loadError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
      if (!active) return
      if (loadError) setError('We couldn’t load your profile. Please try again.')
      if (data) {
        const current = data as Profile
        setProfile(current)
        setForm({ full_name: current.full_name ?? '', age: current.age?.toString() ?? '', gender: current.gender ?? '', height_cm: current.height_cm?.toString() ?? '', weight_kg: current.weight_kg?.toString() ?? '', activity_level: current.activity_level ?? '', fitness_goal: current.fitness_goal ?? '', diet_type: current.diet_type ?? '', allergies: current.allergies?.join(', ') ?? '', dietary_restrictions: current.dietary_restrictions?.join(', ') ?? '', exercise_restrictions: current.exercise_restrictions?.join(', ') ?? '', pregnancy_profile: current.pregnancy_profile ?? false })
      } else setForm(current => ({ ...current, full_name: user.user_metadata?.full_name ?? '' }))
      setLoading(false)
    }
    void loadProfile()
    return () => { active = false }
  }, [user])

  function set<K extends keyof typeof form>(key: K, value: typeof form[K]) { setForm(current => ({ ...current, [key]: value })); setSaved(false) }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setSaved(false)
    if (!user || !supabase) { setError('Connect Supabase before saving your profile.'); return }
    const age = Number(form.age), height = Number(form.height_cm), weight = Number(form.weight_kg)
    if (!form.full_name.trim()) { setError('Please enter your full name.'); return }
    if (!Number.isInteger(age) || age < 13 || age > 120) { setError('Age must be between 13 and 120 years.'); return }
    if (!Number.isFinite(height) || height < 90 || height > 250) { setError('Height must be between 90 and 250 cm.'); return }
    if (!Number.isFinite(weight) || weight < 25 || weight > 350) { setError('Weight must be between 25 and 350 kg.'); return }
    if (!form.gender || !form.activity_level || !form.fitness_goal || !form.diet_type) { setError('Please complete each selection before saving.'); return }
    setSaving(true)
    const payload = { id: user.id, full_name: form.full_name.trim(), age, gender: form.gender, height_cm: height, weight_kg: weight, activity_level: form.activity_level, fitness_goal: form.fitness_goal, diet_type: form.diet_type, allergies: splitList(form.allergies), dietary_restrictions: splitList(form.dietary_restrictions), exercise_restrictions: splitList(form.exercise_restrictions), pregnancy_profile: form.pregnancy_profile, updated_at: new Date().toISOString() }
    const { data, error: saveError } = await supabase.from('profiles').upsert(payload).select().single()
    if (saveError) setError(saveError.message.includes('profiles') ? 'The profile database is not ready yet. Run the Supabase schema in supabase/schema.sql.' : 'We couldn’t save your profile. Please check your connection and try again.')
    else {
      setProfile(data as Profile)
      setSaved(true)
      if (onboarding) {
        await supabase.auth.updateUser({ data: { profile_complete: true } })
        navigate('/app/dashboard', { replace: true })
      }
    }
    setSaving(false)
  }

  if (loading) return <div className="screen-state"><span className="spinner"/><p>Loading your profile…</p></div>
  return <div className="profile-page"><div className="profile-title-row"><div>{!onboarding && <Link className="back-link" to="/app/dashboard"><ArrowLeft size={15}/> Dashboard</Link>}<span className="eyebrow">{onboarding ? 'YOUR PERSONAL STARTING POINT' : 'ACCOUNT SETTINGS'}</span><h1>{onboarding ? 'Let’s get to know you' : 'Your profile'}</h1><p>{onboarding ? 'A few details help us shape a more personal experience.' : 'Your goals and preferences, all in one place.'}</p></div><div className="profile-progress"><div className="progress-icon"><UserRound size={18}/></div><div><strong>{profile ? 'Profile details' : 'Profile setup'}</strong><small>{profile ? 'Keep your details up to date' : 'A quick first step'}</small></div><span className="progress-check">{profile ? <Check size={15}/> : '1/1'}</span></div></div>{error && <div className="alert alert-error" role="alert">{error}</div>}{saved && <div className="alert alert-success" role="status">Your profile changes have been saved.</div>}
    <form className="profile-form" onSubmit={save} noValidate><section className="form-section"><div className="form-section-heading"><span className="form-section-number">01</span><div><h2>About you</h2><p>Share a few basics to personalize your experience.</p></div></div><div className="form-grid"><label className="field-label span-two">Full name<input required maxLength={100} autoComplete="name" value={form.full_name} onChange={e=>set('full_name', e.target.value)} placeholder="Your full name"/></label><label className="field-label">Age <span className="optional-hint">13–120 years</span><input type="number" min="13" max="120" step="1" required value={form.age} onChange={e=>set('age',e.target.value)} placeholder="e.g. 24"/></label><label className="field-label">Gender<select required value={form.gender} onChange={e=>set('gender',e.target.value as Gender | '')}><option value="">Select an option</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option></select></label><label className="field-label">Height <span className="optional-hint">cm</span><input type="number" min="90" max="250" step="0.1" required value={form.height_cm} onChange={e=>set('height_cm',e.target.value)} placeholder="e.g. 168"/></label><label className="field-label">Weight <span className="optional-hint">kg</span><input type="number" min="25" max="350" step="0.1" required value={form.weight_kg} onChange={e=>set('weight_kg',e.target.value)} placeholder="e.g. 64"/></label></div></section>
    <section className="form-section"><div className="form-section-heading"><span className="form-section-number">02</span><div><h2>Your wellness goals</h2><p>There’s no wrong answer. You can update this anytime.</p></div></div><div className="form-grid"><label className="field-label">Fitness goal<select required value={form.fitness_goal} onChange={e=>set('fitness_goal',e.target.value as FitnessGoal | '')}><option value="">Choose your focus</option>{goalOptions.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="field-label">Activity level<select required value={form.activity_level} onChange={e=>set('activity_level',e.target.value as ActivityLevel | '')}><option value="">Choose your activity</option>{activityOptions.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="field-label">Diet type<select required value={form.diet_type} onChange={e=>set('diet_type',e.target.value as DietType | '')}><option value="">Choose your diet</option>{dietOptions.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label></div></section>
    <section className="form-section"><div className="form-section-heading"><span className="form-section-number">03</span><div><h2>Food preferences</h2><p>Optional details help us make future recommendations more relevant.</p></div></div><div className="form-grid"><label className="field-label">Allergies <span className="optional-hint">Optional · comma-separated</span><input value={form.allergies} onChange={e=>set('allergies',e.target.value)} placeholder="e.g. peanuts, shellfish"/></label><label className="field-label">Dietary restrictions <span className="optional-hint">Optional · comma-separated</span><input value={form.dietary_restrictions} onChange={e=>set('dietary_restrictions',e.target.value)} placeholder="e.g. gluten-free, low sodium"/></label></div></section><section className="form-section"><div className="form-section-heading"><span className="form-section-number">04</span><div><h2>Exercise safety</h2><p>These details only filter activity suggestions; they are not a medical assessment.</p></div></div><div className="form-grid"><label className="field-label span-two">Movements or areas to avoid <span className="optional-hint">Optional · comma-separated</span><input value={form.exercise_restrictions} onChange={e=>set('exercise_restrictions',e.target.value)} placeholder="e.g. knee, wrist, overhead movements"/></label><label className="check-field"><input type="checkbox" checked={form.pregnancy_profile} onChange={e=>set('pregnancy_profile',e.target.checked)}/><span>Use pregnancy-aware exercise filtering</span></label></div></section><div className="form-footer"><span>Your profile is private and only visible to you.</span><button disabled={saving} className="button button-primary" type="submit">{saving ? <><span className="spinner spinner-small"/> Saving…</> : <><Save size={16}/> {onboarding ? 'Save and continue' : 'Save changes'}</>}</button></div></form></div>
}
