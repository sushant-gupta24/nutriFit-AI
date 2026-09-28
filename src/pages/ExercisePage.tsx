import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowLeft, Clock3, Dumbbell, Search, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { exerciseCategories, filterExercises, getSafeVideoUrl, isDirectVideoFile, recommendExercises, type ExerciseProfile } from '../lib/exerciseService'
import { supabase } from '../lib/supabase'
import type { Exercise, ExerciseVideo } from '../types/database'

const emptyProfile: ExerciseProfile = {
  age: null,
  fitness_goal: null,
  activity_level: null,
  pregnancy_profile: false,
  exercise_restrictions: [],
}

export function ExercisePage() {
  const { exerciseId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [videos, setVideos] = useState<ExerciseVideo[]>([])
  const [profile, setProfile] = useState<ExerciseProfile>(emptyProfile)
  const [query, setQuery] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [availableMinutes, setAvailableMinutes] = useState('20')
  const [expandedWhy, setExpandedWhy] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase and apply the exercise schema to browse exercises.')

  const loadData = useCallback(async () => {
    if (!supabase || !user) return
    setLoading(true)
    setError('')
    const [exerciseResult, videoResult, profileResult] = await Promise.all([
      supabase.from('exercises').select('*').order('name'),
      supabase.from('exercise_videos').select('*'),
      supabase.from('profiles').select('age, fitness_goal, activity_level, pregnancy_profile, exercise_restrictions').eq('id', user.id).maybeSingle(),
    ])
    if (exerciseResult.error || videoResult.error) {
      setError('Exercise catalog could not be loaded. Apply the updated Supabase schema and check catalog read access.')
      setLoading(false)
      return
    }
    setExercises((exerciseResult.data ?? []) as Exercise[])
    setVideos((videoResult.data ?? []) as ExerciseVideo[])
    const storedProfile = profileResult.data as Partial<ExerciseProfile> | null
    setProfile({
      age: storedProfile?.age ?? null,
      fitness_goal: storedProfile?.fitness_goal ?? null,
      activity_level: storedProfile?.activity_level ?? null,
      pregnancy_profile: storedProfile?.pregnancy_profile ?? false,
      exercise_restrictions: storedProfile?.exercise_restrictions ?? [],
    })
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void loadData() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadData, user])

  const category = searchParams.get('category') ?? ''
  const selectedExercise = exercises.find(exercise => exercise.id === exerciseId) ?? null
  const videosByExercise = useMemo(() => {
    const grouped = new Map<string, ExerciseVideo[]>()
    for (const video of videos) grouped.set(video.exercise_id, [...(grouped.get(video.exercise_id) ?? []), video])
    return grouped
  }, [videos])
  const visibleExercises = useMemo(() => filterExercises(exercises, { search: query, category, difficulty }), [exercises, query, category, difficulty])
  const minutes = Number(availableMinutes)
  const recommendations = useMemo(() => recommendExercises({
    exercises,
    profile,
    availableMinutes: minutes,
    preferredCategory: category || undefined,
  }), [exercises, profile, minutes, category])

  function chooseCategory(nextCategory: string) {
    const next = new URLSearchParams(searchParams)
    if (nextCategory) next.set('category', nextCategory)
    else next.delete('category')
    setSearchParams(next)
  }

  if (exerciseId && selectedExercise) {
    return <ExerciseDetail exercise={selectedExercise} videos={videosByExercise.get(selectedExercise.id) ?? []} onBack={`/app/exercise${category ? `?category=${encodeURIComponent(category)}` : ''}`} />
  }

  if (exerciseId && !loading && !selectedExercise) {
    return <section className="exercise-page"><Link to="/app/exercise" className="back-link"><ArrowLeft size={15} /> All exercises</Link><div className="alert alert-warning">This exercise is not available in the catalog.</div></section>
  }

  return <div className="exercise-page">
    <header className="module-heading"><div><span className="eyebrow"><Activity size={14} /> MOVEMENT LIBRARY</span><h1>Move at your pace</h1><p>Browse practical activities with clear difficulty, time, and safety details.</p></div></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <section className="exercise-recommendations"><div className="exercise-section-title"><div><span className="eyebrow"><Sparkles size={13} /> FOR YOUR PROFILE</span><h2>Suggested movement</h2></div><label className="time-filter"><Clock3 size={15} /><span className="sr-only">Available minutes</span><input type="number" min="1" max="240" value={availableMinutes} onChange={event => setAvailableMinutes(event.target.value)} aria-label="Available minutes"/><span>min</span></label></div>
      {profile.exercise_restrictions.length > 0 && <div className="exercise-safety-note"><ShieldCheck size={15} /><span>Filtering for your stated restrictions: {profile.exercise_restrictions.join(', ')}. Unmatched restriction terms return no suggestions.</span></div>}
      {profile.pregnancy_profile && <div className="exercise-safety-note"><ShieldCheck size={15} /><span>Pregnancy-aware mode is active. Suggestions require an explicit catalog safety flag; check suitability with your qualified clinician.</span></div>}
      {recommendations.length === 0 ? <p className="exercise-empty">No catalog activities match your current time and safety filters. Adjust the time window or review your profile restrictions.</p> : <div className="exercise-recommendation-list">{recommendations.map(({ exercise, why }) => <article className="exercise-recommendation" key={exercise.id}><div><strong>{exercise.name}</strong><small>{exercise.category} · {exercise.difficulty} · {exercise.duration_minutes} min</small></div><button type="button" className="text-button" onClick={() => setExpandedWhy(expandedWhy === exercise.id ? null : exercise.id)}>{expandedWhy === exercise.id ? 'Hide why' : 'Why?'}</button>{expandedWhy === exercise.id && <p>{why} Suggestions are rule-based, not medical advice or machine learning.</p>}</article>)}</div>}
    </section>

    <section className="exercise-library"><div className="exercise-section-title"><div><span className="eyebrow">EXERCISE DATABASE</span><h2>{category || 'All activities'}</h2></div><span className="exercise-count">{visibleExercises.length} activities</span></div>
      <div className="exercise-filters"><label className="food-search exercise-search"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search exercises or target areas"/></label><label className="field-label"><span className="sr-only">Filter by difficulty</span><select aria-label="Filter by difficulty" value={difficulty} onChange={event => setDifficulty(event.target.value)}><option value="">All levels</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label></div>
      <div className="exercise-category-tabs" role="group" aria-label="Exercise categories"><button type="button" className={!category ? 'selected' : ''} onClick={() => chooseCategory('')}>All</button>{exerciseCategories.map(item => <button type="button" key={item} className={category === item ? 'selected' : ''} onClick={() => chooseCategory(category === item ? '' : item)}>{item}</button>)}</div>
      {loading ? <div className="screen-state"><span className="spinner"/><p>Loading exercise library…</p></div> : visibleExercises.length === 0 ? <p className="exercise-empty">No exercises match these filters. The demo catalog is added by the updated schema.</p> : <div className="exercise-card-grid">{visibleExercises.map(exercise => <article className="exercise-card" key={exercise.id}><div className={`exercise-card-mark ${exercise.category?.toLocaleLowerCase() ?? ''}`}><Activity size={19}/></div><div className="exercise-card-top"><span>{exercise.category ?? 'Movement'}</span><span>{exercise.difficulty ?? 'Level not set'}</span></div><h3>{exercise.name}</h3><p>{exercise.description ?? 'Description not available.'}</p><div className="exercise-card-meta"><span><Clock3 size={13}/>{exercise.duration_minutes ? `${exercise.duration_minutes} min` : 'Time varies'}</span><span><Dumbbell size={13}/>{exercise.target_areas.join(', ') || 'Whole body'}</span></div><Link className="text-link" to={`/app/exercise/${exercise.id}`}>View details <ArrowLeft className="exercise-forward" size={14}/></Link></article>)}</div>}
    </section>
  </div>
}

function ExerciseDetail({ exercise, videos, onBack }: { exercise: Exercise; videos: ExerciseVideo[]; onBack: string }) {
  return <div className="exercise-detail-page">
    <Link to={onBack} className="back-link"><ArrowLeft size={15}/> Exercise library</Link>
    <header className="module-heading"><div><span className="eyebrow"><Dumbbell size={14}/> {exercise.category ?? 'MOVEMENT'}</span><h1>{exercise.name}</h1><p>{exercise.description}</p></div></header>
    <div className="exercise-detail-layout"><section className="exercise-demo-panel"><h2>Demonstration</h2>{videos.length > 0 ? <DemoVideo video={videos[0]}/> : <div className="video-unavailable"><TriangleAlert size={19}/><strong>No licensed demo video is attached</strong><p>Follow the written setup and safety notes. Approved video URLs can be added through the exercise catalog.</p></div>}</section><section className="exercise-detail-panel"><div className="exercise-detail-stats"><div><span>Difficulty</span><strong>{exercise.difficulty ?? 'Not set'}</strong></div><div><span>Target area</span><strong>{exercise.target_areas.join(', ') || 'Not specified'}</strong></div><div><span>Time</span><strong>{exercise.duration_minutes ? `${exercise.duration_minutes} minutes` : 'Not specified'}</strong></div><div><span>Rest</span><strong>{exercise.rest_seconds == null ? 'Not specified' : `${exercise.rest_seconds} seconds`}</strong></div><div><span>Sets</span><strong>{exercise.sets ?? 'Time-based'}</strong></div><div><span>Repetitions</span><strong>{exercise.repetitions ?? 'Duration-based'}</strong></div></div><div className="exercise-safety-block"><ShieldCheck size={16}/><div><strong>Safety notes</strong><p>{exercise.safety_notes || 'No safety notes are available. Use your judgment and stop if uncomfortable.'}</p></div></div><p className="exercise-disclaimer">This activity information is general and does not diagnose or treat medical conditions. Check with a qualified professional if you have health concerns.</p></section></div>
  </div>
}

function DemoVideo({ video }: { video: ExerciseVideo }) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const safeUrl = getSafeVideoUrl(video.video_url)
  if (!safeUrl || failed) return <div className="video-unavailable"><TriangleAlert size={19}/><strong>Demo video unavailable</strong><p>This video could not be loaded. Use the written exercise description and safety notes.</p>{safeUrl && <button type="button" className="text-button" onClick={() => { setFailed(false); setAttempt(value => value + 1) }}>Retry video</button>}</div>
  return <div className="exercise-video-frame" key={attempt}>{isDirectVideoFile(safeUrl)
    ? <video controls playsInline preload="metadata" src={safeUrl} onError={() => setFailed(true)} aria-label={video.title} />
    : <iframe src={safeUrl} title={video.title} onError={() => setFailed(true)} referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allow="fullscreen; picture-in-picture" />}</div>
}