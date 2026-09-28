import { Link } from 'react-router-dom'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { Brand } from './Brand'

export function AuthFrame({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return <main className="auth-page"><Link to="/" className="auth-back"><ArrowLeft size={17} /> Back to home</Link><section className="auth-card"><div className="auth-brand"><Brand /></div><div className="auth-intro"><span className="eyebrow"><Sparkles size={14} /> YOUR HEALTH, MADE PERSONAL</span><h1>{title}</h1><p>{subtitle}</p></div>{children}<p className="auth-legal">Your health journey is personal. Your data stays protected.</p></section><div className="auth-decoration"><span>Small steps.<br />Stronger habits.</span></div></main>
}
