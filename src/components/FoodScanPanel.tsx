import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, ScanLine } from 'lucide-react'
import type { CatalogFood, FoodTextCandidate } from '../lib/foodService'
import { mapRecognitionCandidates, validateFoodImage } from '../lib/foodRecognitionService'
import { supabase } from '../lib/supabase'

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Image could not be read.'))
    reader.onerror = () => reject(new Error('Image could not be read.'))
    reader.readAsDataURL(file)
  })
}

export function FoodScanPanel({ foods, onCandidates }: { foods: CatalogFood[]; onCandidates: (candidates: FoodTextCandidate[]) => void }) {
  const uploadRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  function chooseImage(nextFile: File | undefined) {
    setError('')
    setNotice('')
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
        return
      }
      const mapped = mapRecognitionCandidates(data?.items, foods)
      if (mapped.length === 0) setError('No food candidates were recognized. Try another image or add foods manually.')
      else {
        onCandidates(mapped)
        setNotice(`Detected ${mapped.length} candidate${mapped.length === 1 ? '' : 's'}. Review and confirm them in the shared food input list above.`)
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Food recognition failed. You can search and add foods manually.')
    } finally {
      setScanning(false)
    }
  }

  return <section className="food-panel food-scan-panel" id="scan-food">
    <div className="panel-heading"><span className="panel-icon"><ScanLine size={18}/></span><div><h2>Scan food</h2><p>Recognition is uncertain. Confirm the catalog match before logging.</p></div></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}
    <div className="scan-controls"><button type="button" className="button button-secondary" onClick={() => uploadRef.current?.click()}><ImagePlus size={16}/> Upload image</button><button type="button" className="button button-secondary" onClick={() => cameraRef.current?.click()}><Camera size={16}/> Use camera</button><input ref={uploadRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => chooseImage(event.target.files?.[0])}/><input ref={cameraRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => chooseImage(event.target.files?.[0])}/><button type="button" className="button button-primary" disabled={!file || scanning} onClick={() => void scanImage()}>{scanning ? 'Recognizing…' : 'Recognize food'}</button></div>
    {previewUrl && <div className="scan-preview"><img src={previewUrl} alt="Selected food to recognize"/><div><strong>{file?.name}</strong><small>{file ? `${(file.size / 1024).toFixed(0)} KB · ${file.type}` : ''}</small></div></div>}
    <p className="scan-disclaimer">Images may be misidentified. The image is sent to the authenticated recognition function for identification only; confirm the catalog match in the shared food input list before nutrition is processed.</p>
  </section>
}