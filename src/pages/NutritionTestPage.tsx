import { useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { calculateNutritionTargets, saveNutritionTargetsForProfile, validateNutritionFormData } from '../lib/nutritionService'
import { supabase } from '../lib/supabase'
import type { ActivityLevel, DietType, FitnessGoal, Gender, Profile } from '../types/database'

const goalOptions: { value: FitnessGoal; label: string }[] = [
  { value: 'weight_loss', label: 'Weight loss' },
  { value: 'weight_gain', label: 'Weight gain' },
  { value: 'muscle_gain', label: 'Muscle gain' },
  { value: 'maintain_weight', label: 'Maintain weight' },
  { value: 'general_fitness', label: 'General fitness' },
]

const activityOptions: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentary', label: 'Sedentary' },
  { value: 'lightly_active', label: 'Lightly active' },
  { value: 'moderately_active', label: 'Moderately active' },
  { value: 'very_active', label: 'Very active' },
  { value: 'extremely_active', label: 'Extremely active' },
]

const dietOptions: { value: DietType; label: string }[] = [
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'non_vegetarian', label: 'Non-vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'other', label: 'Other' },
]

const stepTitles = ['Your basics', 'Activity level', 'Fitness goal', 'Preferences', 'Review & calculate']

const initialForm = {
  age: '',
  gender: '' as Gender | '',
  height_cm: '',
  weight_kg: '',
  activity_level: '' as ActivityLevel | '',
  fitness_goal: '' as FitnessGoal | '',
  diet_type: '' as DietType | '',
  allergies: '',
  dietary_restrictions: '',
}

export function NutritionTestPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(initialForm)
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const currentTitle = stepTitles[step]
  const stepProgress = ((step + 1) / stepTitles.length) * 100

  const reviewData = useMemo(() => ({
    age: form.age ? `${form.age} years` : 'Not set',
    gender: form.gender || 'Not set',
    height_cm: form.height_cm ? `${form.height_cm} cm` : 'Not set',
    weight_kg: form.weight_kg ? `${form.weight_kg} kg` : 'Not set',
    activity_level: form.activity_level ? activityOptions.find(option => option.value === form.activity_level)?.label : 'Not set',
    fitness_goal: form.fitness_goal ? goalOptions.find(option => option.value === form.fitness_goal)?.label : 'Not set',
    diet_type: form.diet_type ? dietOptions.find(option => option.value === form.diet_type)?.label : 'Not set',
    allergies: form.allergies || 'None entered',
    dietary_restrictions: form.dietary_restrictions || 'None entered',
  }), [form])

  function updateField<K extends keyof typeof initialForm>(key: K, value: (typeof initialForm)[K]) {
    setForm(current => ({ ...current, [key]: value }))
    setError('')
  }

  function nextStep() {
    const validations = [
      () => {
        const age = Number(form.age)
        const height = Number(form.height_cm)
        const weight = Number(form.weight_kg)
        if (!form.gender) return 'Please select a gender.'
        if (!Number.isFinite(age) || age < 13 || age > 120) return 'Age must be between 13 and 120 years.'
        if (!Number.isFinite(height) || height < 90 || height > 250) return 'Height must be between 90 and 250 cm.'
        if (!Number.isFinite(weight) || weight < 25 || weight > 350) return 'Weight must be between 25 and 350 kg.'
        return ''
      },
      () => (!form.activity_level ? 'Please choose your activity level.' : ''),
      () => (!form.fitness_goal ? 'Please choose a fitness goal.' : ''),
      () => (!form.diet_type ? 'Please choose your diet type.' : ''),
      () => '',
    ]

    const message = validations[step]?.()
    if (message) {
      setError(message)
      return
    }

    setStep(current => Math.min(current + 1, stepTitles.length - 1))
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!user || !supabase) {
      setError('Configure Supabase to save your nutrition targets.')
      return
    }

    const normalized = validateNutritionFormData({
      age: Number(form.age),
      gender: form.gender as Gender | undefined,
      height_cm: Number(form.height_cm),
      weight_kg: Number(form.weight_kg),
      activity_level: form.activity_level as ActivityLevel,
      fitness_goal: form.fitness_goal as FitnessGoal,
      diet_type: form.diet_type as DietType,
      allergies: form.allergies.split(',').map(item => item.trim()).filter(Boolean),
      dietary_restrictions: form.dietary_restrictions.split(',').map(item => item.trim()).filter(Boolean),
    })

    if (!normalized.valid || !normalized.normalized) {
      setError(normalized.errors[0])
      return
    }

    setSaving(true)
    try {
      const target = calculateNutritionTargets(normalized.normalized)
      const profile: Partial<Profile> = {
        id: user.id,
        full_name: user.user_metadata?.full_name ?? user.email?.split('@')[0] ?? 'User',
        age: normalized.normalized.age,
        gender: normalized.normalized.gender,
        height_cm: normalized.normalized.height_cm,
        weight_kg: normalized.normalized.weight_kg,
        activity_level: normalized.normalized.activity_level,
        fitness_goal: normalized.normalized.fitness_goal,
        diet_type: normalized.normalized.diet_type ?? null,
        allergies: normalized.normalized.allergies,
        dietary_restrictions: normalized.normalized.dietary_restrictions,
        updated_at: new Date().toISOString(),
      }

      const { error: profileError } = await supabase.from('profiles').upsert({
        id: user.id,
        full_name: profile.full_name,
        age: profile.age,
        gender: profile.gender,
        height_cm: profile.height_cm,
        weight_kg: profile.weight_kg,
        activity_level: profile.activity_level,
        fitness_goal: profile.fitness_goal,
        diet_type: profile.diet_type,
        allergies: profile.allergies ?? [],
        dietary_restrictions: profile.dietary_restrictions ?? [],
        updated_at: new Date().toISOString(),
      })
      if (profileError) throw new Error(profileError.message || 'We could not save your profile details.')

      await saveNutritionTargetsForProfile(supabase, user.id, profile, target)
      const { error: authError } = await supabase.auth.updateUser({ data: { nutrition_test_complete: true } })
      if (authError) throw new Error(authError.message || 'Your profile was saved, but setup could not be marked complete.')
      navigate('/app/dashboard', { replace: true })
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'We could not save your nutrition targets right now.')
    } finally {
      setSaving(false)
    }
  }

  const isFinalStep = step === stepTitles.length - 1

  return (
    <div className="nutrition-page">
      <div className="nutrition-shell">
        <div className="nutrition-header">
          <Link className="back-link" to="/app/dashboard"><ArrowLeft size={15} /> Dashboard</Link>
          <div className="progress-block">
            <span className="eyebrow">NUTRITION TEST</span>
            <div className="progress-track"><span style={{ width: `${stepProgress}%` }} /></div>
            <small>{step + 1} / {stepTitles.length}</small>
          </div>
        </div>

        <div className="nutrition-card">
          <div className="nutrition-intro">
            <div className="nutrition-icon"><Sparkles size={22} /></div>
            <div>
              <h1>{currentTitle}</h1>
              <p>Estimates are based on established formulas and your profile details.</p>
            </div>
          </div>

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <form onSubmit={onSubmit} className="nutrition-form" noValidate>
            {step === 0 && (
              <div className="nutrition-grid two-col">
                <label className="field-label">Age <input type="number" min="13" max="120" step="1" value={form.age} onChange={event => updateField('age', event.target.value)} placeholder="e.g. 30" /></label>
                <label className="field-label">Gender<select value={form.gender} onChange={event => updateField('gender', event.target.value as Gender | '')}><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
                <label className="field-label">Height <span className="optional-hint">cm</span><input type="number" min="90" max="250" step="0.1" value={form.height_cm} onChange={event => updateField('height_cm', event.target.value)} placeholder="e.g. 170" /></label>
                <label className="field-label">Weight <span className="optional-hint">kg</span><input type="number" min="25" max="350" step="0.1" value={form.weight_kg} onChange={event => updateField('weight_kg', event.target.value)} placeholder="e.g. 65" /></label>
              </div>
            )}

            {step === 1 && (
              <div className="nutrition-grid single-col">
                <label className="field-label">Activity level<select value={form.activity_level} onChange={event => updateField('activity_level', event.target.value as ActivityLevel | '')}><option value="">Choose your level</option>{activityOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              </div>
            )}

            {step === 2 && (
              <div className="nutrition-grid single-col">
                <label className="field-label">Fitness goal<select value={form.fitness_goal} onChange={event => updateField('fitness_goal', event.target.value as FitnessGoal | '')}><option value="">Choose your goal</option>{goalOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              </div>
            )}

            {step === 3 && (
              <div className="nutrition-grid single-col">
                <label className="field-label">Diet type<select value={form.diet_type} onChange={event => updateField('diet_type', event.target.value as DietType | '')}><option value="">Choose your diet</option>{dietOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                <label className="field-label">Allergies <input value={form.allergies} onChange={event => updateField('allergies', event.target.value)} placeholder="Peanuts, shellfish" /></label>
                <label className="field-label">Dietary restrictions <input value={form.dietary_restrictions} onChange={event => updateField('dietary_restrictions', event.target.value)} placeholder="Gluten-free, low sodium" /></label>
              </div>
            )}

            {step === 4 && (
              <div className="review-panel">
                <div className="review-grid">
                  <div><span>Age</span><strong>{reviewData.age}</strong></div>
                  <div><span>Gender</span><strong>{reviewData.gender}</strong></div>
                  <div><span>Height</span><strong>{reviewData.height_cm}</strong></div>
                  <div><span>Weight</span><strong>{reviewData.weight_kg}</strong></div>
                  <div><span>Activity</span><strong>{reviewData.activity_level}</strong></div>
                  <div><span>Goal</span><strong>{reviewData.fitness_goal}</strong></div>
                  <div><span>Diet</span><strong>{reviewData.diet_type}</strong></div>
                  <div><span>Allergies</span><strong>{reviewData.allergies}</strong></div>
                  <div><span>Restrictions</span><strong>{reviewData.dietary_restrictions}</strong></div>
                </div>
              </div>
            )}

            <div className="nutrition-actions">
              {step > 0 && (
                <button type="button" className="button button-secondary" onClick={() => setStep(current => Math.max(current - 1, 0))}>Back</button>
              )}

              {isFinalStep ? (
                <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Calculate results'}</button>
              ) : (
                <button type="button" className="button button-primary" onClick={nextStep}>Next <ArrowRight size={15} /></button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
