import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { AuthFrame } from '../components/AuthFrame'
import { useAuth } from '../auth/useAuth'
import { supabase } from '../lib/supabase'

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset'

export function AuthPage({ mode }: { mode: AuthMode }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { configured } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const title = mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : mode === 'reset' ? 'Choose a new password' : 'Welcome back'
  const subtitle = mode === 'signup' ? 'A more personal wellness journey starts here.' : mode === 'forgot' ? 'We’ll email you a secure link to get back into your account.' : mode === 'reset' ? 'Choose a new password for your NutriFit account.' : 'Sign in to continue your wellness journey.'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(''); setMessage('')
    if (!supabase) { setError('Authentication is not connected yet. Add your Supabase URL and anon key to the environment, then restart the app.'); return }
    setBusy(true)
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: fullName.trim() }, emailRedirectTo: `${window.location.origin}/login` } })
        if (authError) throw authError
        if (data.session) navigate('/app/profile?setup=1', { replace: true })
        else setMessage('Account created. Check your email to confirm your address, then log in to set up your profile.')
      } else if (mode === 'login') {
        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (authError) throw authError
        const { data: existingProfile, error: profileError } = await supabase.from('profiles')
          .select('id, age, gender, height_cm, weight_kg, activity_level, fitness_goal')
          .eq('id', authData.user.id)
          .maybeSingle()
        if (profileError) throw new Error('You are signed in, but your profile could not be checked. Please retry or contact support.')
        const destination = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
        const hasProfile = Boolean(existingProfile?.id && existingProfile.age != null && existingProfile.gender
          && existingProfile.height_cm != null && existingProfile.weight_kg != null
          && existingProfile.activity_level && existingProfile.fitness_goal)
        navigate(destination || (hasProfile ? '/app/dashboard' : '/app/profile?setup=1'), { replace: true })
      } else if (mode === 'forgot') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
        if (authError) throw authError
        setMessage('If an account exists for that email, a password reset link is on its way.')
      } else {
        const { error: authError } = await supabase.auth.updateUser({ password })
        if (authError) throw authError
        setMessage('Your password has been updated. You can now sign in with your new password.')
        setPassword('')
      }
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'
      setError(text.includes('Invalid login credentials') ? 'Email or password is incorrect. Please try again.' : text.includes('User already registered') ? 'An account with this email already exists. Try logging in.' : text)
    } finally { setBusy(false) }
  }

  return <AuthFrame title={title} subtitle={subtitle}>{!configured && <div className="alert alert-warning" role="status">Supabase is not configured. Add the environment variables to enable authentication.</div>}{error && <div className="alert alert-error" role="alert">{error}</div>}{message && <div className="alert alert-success" role="status">{message}</div>}<form className="auth-form" onSubmit={handleSubmit}>{mode === 'signup' && <label className="field-label">Full name<div className="input-wrap"><input autoComplete="name" required maxLength={100} value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Your name" /></div></label>}{mode !== 'reset' && <label className="field-label">Email address<div className="input-wrap"><Mail size={17}/><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" /></div></label>}{mode !== 'forgot' && <label className="field-label">{mode === 'reset' ? 'New password' : 'Password'}<div className="input-wrap"><LockKeyhole size={17}/><input type={visible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={8} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/><button className="input-action" type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={()=>setVisible(!visible)}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>}{mode === 'login' && <div className="form-extra"><span>Welcome back</span><Link to="/forgot-password">Forgot password?</Link></div>}<button disabled={busy} className="button button-primary auth-submit" type="submit">{busy ? <><span className="spinner spinner-small"/> Please wait…</> : <>{mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : mode === 'reset' ? 'Update password' : 'Log in'} <ArrowRight size={17}/></>}</button></form>{mode === 'login' && <p className="auth-switch">New to NutriFit? <Link to="/signup">Create an account</Link></p>}{mode === 'signup' && <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>}{mode === 'forgot' && <p className="auth-switch"><Link to="/login">Back to login</Link></p>}{mode === 'reset' && <p className="auth-switch"><Link to="/login">Back to login</Link></p>}</AuthFrame>
}
