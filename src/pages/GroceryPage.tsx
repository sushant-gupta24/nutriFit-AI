import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, Pencil, Plus, ShoppingBasket, Trash2 } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { buildGroceryReview, selectGroceryDrafts, validateGroceryItem, type GroceryDraft } from '../lib/groceryService'
import { supabase } from '../lib/supabase'

type GroceryRow = { id: string; name: string; quantity: string | null; is_purchased: boolean; created_at: string }
type SuggestedIngredients = { mealName: string; ingredients: { name: string; quantity: string }[] }

export function GroceryPage() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [items, setItems] = useState<GroceryRow[]>([])
  const [pantryNames, setPantryNames] = useState<string[]>([])
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [editing, setEditing] = useState<GroceryRow | null>(null)
  const [review, setReview] = useState<GroceryDraft[]>([])
  const [reviewTitle, setReviewTitle] = useState('')
  const [loading, setLoading] = useState(Boolean(supabase))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(supabase ? '' : 'Connect Supabase to manage your grocery list.')

  const load = useCallback(async () => {
    if (!supabase || !user) return
    const [listResult, pantryResult] = await Promise.all([
      supabase.from('grocery_items').select('*').order('is_purchased').order('created_at', { ascending: false }),
      supabase.from('kitchen_items').select('name, quantity'),
    ])
    if (listResult.error) setError('Grocery list could not be loaded.')
    else setItems((listResult.data ?? []) as GroceryRow[])
    if (!pantryResult.error) setPantryNames(((pantryResult.data ?? []) as { name: string; quantity: number | null }[]).filter(item => item.quantity == null || item.quantity > 0).map(item => item.name))
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (!supabase || !user) return
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load, user])

  useEffect(() => {
    const suggested = location.state as SuggestedIngredients | null
    if (!suggested?.ingredients?.length) return
    const timer = window.setTimeout(() => {
      setReviewTitle(suggested.mealName)
      setReview(buildGroceryReview(suggested.ingredients, pantryNames))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [location.state, pantryNames])

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !user) return
    const validation = validateGroceryItem(name, quantity)
    if (validation) return setError(validation)
    setSaving(true)
    const result = editing
      ? await supabase.from('grocery_items').update({ name: name.trim(), quantity: quantity.trim() || null }).eq('id', editing.id)
      : await supabase.from('grocery_items').insert({ user_id: user.id, name: name.trim(), quantity: quantity.trim() || null })
    setSaving(false)
    if (result.error) return setError(result.error.message || 'Grocery item could not be saved.')
    setName('')
    setQuantity('')
    setEditing(null)
    await load()
  }

  async function togglePurchased(item: GroceryRow) {
    if (!supabase) return
    const { error: updateError } = await supabase.from('grocery_items').update({ is_purchased: !item.is_purchased }).eq('id', item.id)
    if (updateError) setError(updateError.message || 'Purchase state could not be updated.')
    else setItems(current => current.map(row => row.id === item.id ? { ...row, is_purchased: !row.is_purchased } : row))
  }

  async function deleteItem(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('grocery_items').delete().eq('id', id)
    if (deleteError) setError(deleteError.message || 'Grocery item could not be deleted.')
    else setItems(current => current.filter(item => item.id !== id))
  }

  async function addReviewedItems() {
    if (!supabase || !user) return
    const selected = selectGroceryDrafts(review)
    if (!selected.length) return setError('Select at least one ingredient that is not already in My Kitchen.')
    setSaving(true)
    const { error: insertError } = await supabase.from('grocery_items').insert(selected.map(item => ({ user_id: user.id, name: item.name, quantity: item.quantity })))
    setSaving(false)
    if (insertError) return setError(insertError.message || 'Recommended grocery items could not be added.')
    setReview([])
    setReviewTitle('')
    navigate(location.pathname, { replace: true, state: null })
    await load()
  }

  const pending = items.filter(item => !item.is_purchased)
  const purchased = items.filter(item => item.is_purchased)

  return <div className="grocery-page">
    <header className="module-heading"><div><span className="eyebrow"><ShoppingBasket size={14}/> GROCERY LIST</span><h1>Plan your next shop</h1><p>Keep quantities editable and tick items off as you shop.</p></div></header>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <section className="grocery-layout"><div className="grocery-panel"><div className="panel-heading"><span className="panel-icon"><Plus size={18}/></span><div><h2>{editing ? 'Edit item' : 'Add an item'}</h2><p>Add an item and an optional quantity.</p></div></div><form className="grocery-add-form" onSubmit={saveItem}><label className="field-label">Item<input maxLength={200} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. apples"/></label><label className="field-label">Quantity<input maxLength={100} value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="e.g. 6 pieces"/></label><button className="button button-primary" type="submit" disabled={saving}><Plus size={15}/>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add item'}</button>{editing && <button className="button button-secondary" type="button" onClick={() => { setEditing(null); setName(''); setQuantity('') }}>Cancel</button>}</form>
      {review.length > 0 && <div className="grocery-review"><div><h3>Review ingredients for {reviewTitle}</h3><p>Items already in My Kitchen are excluded from the add action unless you select an unavailable item.</p></div>{review.map((draft, index) => <label className={`grocery-review-row ${draft.available ? 'available' : ''}`} key={`${draft.name}-${index}`}><input type="checkbox" checked={draft.selected} disabled={draft.available} onChange={event => setReview(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, selected: event.target.checked } : row))}/><span><strong>{draft.name}</strong><small>{draft.available ? 'Already listed in My Kitchen' : draft.quantity || 'Quantity not set'}</small></span></label>)}<button type="button" className="button button-primary" disabled={saving} onClick={() => void addReviewedItems()}><Check size={15}/> Add selected to list</button></div>}
    </div><div className="grocery-panel grocery-list-panel">{loading ? <div className="screen-state"><span className="spinner"/><p>Loading grocery list…</p></div> : <><div className="grocery-list-section"><h2>To buy <span>{pending.length}</span></h2>{pending.length === 0 ? <p className="empty-state">Nothing on your list right now.</p> : pending.map(item => <GroceryItem key={item.id} item={item} onToggle={togglePurchased} onEdit={row => { setEditing(row); setName(row.name); setQuantity(row.quantity ?? '') }} onDelete={deleteItem}/>)}</div><div className="grocery-list-section"><h2>Purchased <span>{purchased.length}</span></h2>{purchased.length === 0 ? <p className="empty-state">Purchased items will appear here.</p> : purchased.map(item => <GroceryItem key={item.id} item={item} onToggle={togglePurchased} onEdit={row => { setEditing(row); setName(row.name); setQuantity(row.quantity ?? '') }} onDelete={deleteItem}/>)}</div></>}</div></section>
  </div>
}

function GroceryItem({ item, onToggle, onEdit, onDelete }: { item: GroceryRow; onToggle: (item: GroceryRow) => void; onEdit: (item: GroceryRow) => void; onDelete: (id: string) => void }) {
  return <article className={`grocery-item ${item.is_purchased ? 'purchased' : ''}`}><label><input type="checkbox" checked={item.is_purchased} onChange={() => void onToggle(item)} aria-label={`${item.is_purchased ? 'Unmark' : 'Mark'} ${item.name} purchased`}/><span><strong>{item.name}</strong><small>{item.quantity || 'Quantity not set'}</small></span></label><div><button type="button" className="icon-button" aria-label={`Edit ${item.name}`} onClick={() => onEdit(item)}><Pencil size={14}/></button><button type="button" className="icon-button danger-icon" aria-label={`Delete ${item.name}`} onClick={() => onDelete(item.id)}><Trash2 size={14}/></button></div></article>
}