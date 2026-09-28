import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Activity, Apple, Bot, ChevronDown, ClipboardList, History, House, Menu, ShoppingBasket, Store, UserRound, Utensils, X, LogOut, Droplets } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { Brand } from './Brand'

const navigation = [
  { label: 'Dashboard', path: '/app/dashboard', icon: House },
  { label: 'Nutrition Test', path: '/app/nutrition-test', icon: ClipboardList },
  { label: 'Food', path: '/app/food', icon: Apple },
  { label: 'My Kitchen', path: '/app/kitchen', icon: Utensils },
  { label: 'Exercise', path: '/app/exercise', icon: Activity },
  { label: 'History', path: '/app/history', icon: History },
  { label: 'Water', path: '/app/water', icon: Droplets },
  { label: 'Seasonal Food', path: '/app/seasonal', icon: Apple },
  { label: 'Grocery', path: '/app/grocery', icon: ShoppingBasket },
  { label: 'AI Assistant', path: '/app/assistant', icon: Bot },
  { label: 'Nearby Shops', path: '/app/shops', icon: Store },
]

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const [profileMenu, setProfileMenu] = useState(false)
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Your account'

  async function logout() {
    try { await signOut(); navigate('/', { replace: true }) } catch { navigate('/login') }
  }

  return <div className="app-shell"><aside className={`sidebar ${open ? 'sidebar-open' : ''}`}><div className="sidebar-head"><NavLink to="/app/dashboard" onClick={() => setOpen(false)}><Brand /></NavLink><button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setOpen(false)}><X /></button></div><div className="nav-label">WORKSPACE</div><nav className="side-nav" aria-label="Main navigation">{navigation.map(({ label, path, icon: Icon }) => <NavLink key={path} to={path} onClick={() => setOpen(false)} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}><Icon size={18} strokeWidth={1.9} /><span>{label}</span>{label === 'AI Assistant' && <span className="nav-badge">Soon</span>}</NavLink>)}</nav><div className="sidebar-bottom"><div className="hydration-card"><div className="hydration-icon"><Droplets size={18} /></div><div><strong>Stay hydrated</strong><span>A little water goes a long way</span></div></div><button className="profile-nav" onClick={() => navigate('/app/profile')}><span className="avatar"><UserRound size={17} /></span><span className="profile-nav-copy"><strong>{displayName}</strong><small>Personal profile</small></span><ChevronDown size={16} /></button></div></aside>{open && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}<section className="app-content"><header className="topbar"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu /></button><div className="breadcrumb"><span>NutriFit</span><span className="breadcrumb-dot">/</span><strong>Wellness space</strong></div><div className="topbar-right"><span className="status-dot" /> Your personal wellness space<div className="account-menu-wrap"><button className="avatar top-avatar" aria-label="Account menu" onClick={() => setProfileMenu(!profileMenu)}><UserRound size={17} /></button>{profileMenu && <div className="account-menu"><NavLink to="/app/profile" onClick={() => setProfileMenu(false)}><UserRound size={15} /> Profile</NavLink><button onClick={logout}><LogOut size={15} /> Sign out</button></div>}</div></div></header><main className="page-content"><Outlet /></main></section></div>
}
