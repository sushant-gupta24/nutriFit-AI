import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, Plus, ScanLine, Trash2 } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { createFoodLogPayload, type CatalogFood } from '../lib/foodService'
import { mapRecognitionCandidates, updateRecognitionCandidate, validateFoodImage, validateRecognitionConfirmation, type FoodRecognitionCandidate } from '../lib/foodRecognitionService'
import { supabase } from '../lib/supabase'
import type { MealType } from '../types/database'

const meals: { value: MealType; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'snack', label: 'Snack' },
  { value: 'dinner', label: 'Dinner' },
]

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Image could not be read.'))
    reader.onerror = () => reject(new Error('Image could not be read.'))
    reader.readAsDataURL(file)
  })
}

export function FoodScanPanel({ foods, onSaved }: { foods: CatalogFood[]; onSaved: () => Promise<void> }) {
  const { user } = useAuth()
  const uploadRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [candidates, setCandidates] = useState<FoodRecognitionCandidate[]>([])
  const [meal, setMeal] = useState<MealType>('lunch')
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const selectableFoods = useMemo(() => foods.filter(food => (food.nutritionOptions?.length ?? 0) > 0), [foods])

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  function chooseImage(nextFile: File | undefined) {
    setError('')
    setNotice('')
    setCandidates([])
    const validation = validateFoodImage(nextFile)
    if (validation) {
      setFile(null)
      setPreviewUrl('')
      setError(validation)
      return
    }
    setFile(nextFile ?? null)
    setPreviewUrl(nextFile ? URL.createObjectURL(nextFile) : '')
  }

  async function scanImage() {
    if (!file) return setError('Choose or capture an image first.')
    if (!supabase) return setError('Connect Supabase and deploy the nutrifit-assistant function to enable food recognition.')
    setScanning(true)
    setError('')
    setNotice('')
    try {
      const imageDataUrl = await readImage(file)
      const { data, error: invokeError } = await supabase.functions.invoke('nutrifit-assistant', {
        body: { task: 'recognize_image', image_data_url: imageDataUrl },
      })
      if (invokeError || data?.error) {
        setError(typeof data?.error === 'string' ? data.error : 'Food recognition failed. You can search and add foods manually.')
        setCandidates([])
        return
      }
      const mapped = mapRecognitionCandidates(data?.items, foods)
      setCandidates(mapped)
      if (mapped.length === 0) setError('No food candidates were recognized. Try another image or add foods manually.')
      else setNotice('Review every detected item, serving, and quantity. Nothing is logged until you confirm below.')
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Food recognition failed. You can search and add foods manually.')
      setCandidates([])
    } finally {
      setScanning(false)
    }
  }

  function chooseCatalogFood(candidateId: string, foodId: string) {
    const food = foods.find(item => item.id === foodId)
    const defaultNutrition = food?.nutritionOptions?.find(option => option.is_default)
      ?? (food?.nutritionOptions?.length === 1 ? food.nutritionOptions[0] : null)
    setCandidates(current => updateRecognitionCandidate(current, candidateId, {
      foodId: food?.id ?? null,
      foodName: food?.name ?? '',
      nutritionId: defaultNutrition?.id ?? '',
    }))
  }

  function addAnotherFood() {
    setCandidates(current => [...current, {
      id: `manual-${Date.now()}`,
      foodId: null,
      foodName: '',
      confidence: null,
      quantity: 1,
      unit: 'servings',
      nutritionId: '',
    }])
  }

  async function confirmAndSave() {
    if (!supabase || !user) return setError('Connect Supabase before saving food logs.')
    const validation = validateRecognitionConfirmation(candidates)
    if (validation) return setError(validation)
    setSaving(true)
    setError('')
    const payload = candidates.map(candidate => createFoodLogPayload({
      userId: user.id,
      foodId: candidate.foodId!,
      nutritionId: candidate.nutritionId,
      meal,
      quantity: candidate.quantity,
    }))
    const { error: saveError } = await supabase.from('food_logs').insert(payload)
    setSaving(false)
    if (saveError) return setError(saveError.message || 'Confirmed foods could not be saved.')
    setNotice(`Added ${payload.length} confirmed food${payload.length === 1 ? '' : 's'} to your log.`)
    setCandidates([])
    setFile(null)
    setPreviewUrl('')
    if (uploadRef.current) uploadRef.current.value = ''
    if (cameraRef.current) cameraRef.current.value = ''
    await onSaved()
  }

  return <section className="food-panel food-scan-panel" id="scan-food">
    <div className="panel-heading"><span className="panel-icon"><ScanLine size={18}/></span><div><h2>Scan food</h2><p>Recognition is uncertain. Confirm the catalog match before logging.</p></div></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}
    <div className="scan-controls"><button type="button" className="button button-secondary" onClick={() => uploadRef.current?.click()}><ImagePlus size={16}/> Upload image</button><button type="button" className="button button-secondary" onClick={() => cameraRef.current?.click()}><Camera size={16}/> Use camera</button><input ref={uploadRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => chooseImage(event.target.files?.[0])}/><input ref={cameraRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => chooseImage(event.target.files?.[0])}/><button type="button" className="button button-primary" disabled={!file || scanning} onClick={() => void scanImage()}>{scanning ? 'Recognizing…' : 'Recognize food'}</button></div>
    {previewUrl && <div className="scan-preview"><img src={previewUrl} alt="Selected food to recognize"/><div><strong>{file?.name}</strong><small>{file ? `${(file.size / 1024).toFixed(0)} KB · ${file.type}` : ''}</small></div></div>}
    {candidates.length > 0 && <div className="scan-confirmation"><div className="scan-confirmation-heading"><div><h3>Confirm detected foods</h3><p>Model confidence describes recognition only, not nutrition accuracy.</p></div><label className="field-label">Meal<select value={meal} onChange={event => setMeal(event.target.value as MealType)}>{meals.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label></div>
      {candidates.map(candidate => {
        const food = foods.find(item => item.id === candidate.foodId)
        return <article className="scan-candidate" key={candidate.id}><div className="scan-candidate-main"><label className="field-label">Detected food<select value={candidate.foodId ?? ''} onChange={event => chooseCatalogFood(candidate.id, event.target.value)}><option value="">Choose a catalog food</option>{selectableFoods.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label className="field-label">Quantity<input type="number" min="0.1" max="100" step="0.1" value={candidate.quantity} onChange={event => setCandidates(current => updateRecognitionCandidate(current, candidate.id, { quantity: Number(event.target.value) }))}/></label><label className="field-label">Serving<select value={candidate.nutritionId} onChange={event => setCandidates(current => updateRecognitionCandidate(current, candidate.id, { nutritionId: event.target.value }))} disabled={!food}><option value="">Choose a serving</option>{(food?.nutritionOptions ?? []).map(option => <option value={option.id} key={option.id}>{option.serving_size}</option>)}</select></label><button type="button" className="icon-button danger-icon" aria-label={`Delete ${candidate.foodName || 'detected food'}`} onClick={() => setCandidates(current => current.filter(item => item.id !== candidate.id))}><Trash2 size={16}/></button></div><div className="scan-candidate-meta"><span>{candidate.confidence == null ? 'Confidence unavailable' : `${Math.round(candidate.confidence * 100)}% recognition confidence`}</span><span>{candidate.unit ? `Detected unit: ${candidate.unit}` : ''}</span><span>{food?.nutrition ? `Database serving: ${food.nutrition.serving_size}; ${food.nutrition.calories} kcal` : 'Nutrition not verified until a serving is selected'}</span></div></article>
      })}
      <div className="food-form-actions"><button type="button" className="button button-secondary" onClick={addAnotherFood}><Plus size={15}/> Add another food</button><button type="button" className="button button-primary" disabled={saving} onClick={() => void confirmAndSave()}><Check size={15}/>{saving ? 'Saving…' : `Confirm and log ${candidates.length} item${candidates.length === 1 ? '' : 's'}`}</button></div>
    </div>}
    <p className="scan-disclaimer">Images may be misidentified. Verify the food and serving yourself. Nutrition is calculated from the selected food database record, never from the image model.</p>
  </section>
}