import { useState } from 'react'
import { Clock3, MapPin, Navigation, Store } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { readNearbyResponse, type NearbyShop } from '../lib/nearbyService'
import { supabase } from '../lib/supabase'

export function NearbyShopsPage() {
  const { user } = useAuth()
  const [shops, setShops] = useState<NearbyShop[]>([])
  const [mapImage, setMapImage] = useState<string | null>(null)
  const [radius, setRadius] = useState('5000')
  const [loading, setLoading] = useState(false)
  const [mapError, setMapError] = useState(false)
  const [error, setError] = useState('')
  const [searched, setSearched] = useState(false)

  function searchNearby() {
    setError('')
    setMapError(false)
    setSearched(true)
    const client = supabase
    if (!user || !client) return setError('Connect Supabase and sign in to search nearby shops.')
    if (!navigator.geolocation) return setError('Location access is not supported by this browser. You can still search using your Maps app.')
    setLoading(true)
    navigator.geolocation.getCurrentPosition(position => {
      void (async () => {
        try {
          const { data, error: invokeError } = await client.functions.invoke('nutrifit-assistant', {
            body: { task: 'nearby_shops', latitude: position.coords.latitude, longitude: position.coords.longitude, radius_m: Number(radius) },
          })
          const response = readNearbyResponse(data, invokeError)
          setShops(response.shops)
          setMapImage(response.mapImage)
          setError(response.error ?? '')
        } catch {
          setShops([])
          setMapImage(null)
          setError('Nearby shop search failed. Check your connection or Maps configuration and retry.')
        } finally {
          setLoading(false)
        }
      })()
    }, geoError => {
      setLoading(false)
      setError(geoError.code === geoError.PERMISSION_DENIED
        ? 'Location permission was denied. Allow location access to search near you.'
        : 'Your location could not be determined. Try again or search using your Maps app.')
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 })
  }

  return <div className="nearby-page">
    <header className="module-heading"><div><span className="eyebrow"><Store size={14}/> NEARBY SHOPS</span><h1>Find food shops nearby</h1><p>Locations, addresses, and opening hours come from Google Places when available.</p></div></header>
    <div className="alert alert-warning nearby-inventory-note">Shop locations do not include verified product inventory. Check directly with the shop for current stock.</div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <section className="nearby-controls"><label className="field-label">Search radius<select value={radius} onChange={event => setRadius(event.target.value)}><option value="1000">1 km</option><option value="3000">3 km</option><option value="5000">5 km</option><option value="10000">10 km</option></select></label><button type="button" className="button button-primary" disabled={loading} onClick={searchNearby}><Navigation size={15}/>{loading ? 'Searching…' : 'Use my location'}</button></section>
    {mapImage && !mapError && <div className="nearby-map"><img src={mapImage} alt="Map of nearby shops" onError={() => setMapError(true)}/></div>}
    {mapError && <div className="history-empty">The map preview did not load. Shop results are still listed below. <button type="button" className="text-button" onClick={searchNearby}>Retry map</button></div>}
    {searched && !loading && !error && shops.length === 0 && <div className="history-empty">No nearby shops were returned for this area and radius.</div>}
    {shops.length > 0 && <section className="nearby-results"><h2>Nearby results <span>{shops.length}</span></h2>{shops.map(shop => <article className="nearby-shop" key={shop.id}><div className="nearby-shop-icon"><Store size={18}/></div><div className="nearby-shop-info"><strong>{shop.name}</strong><small><MapPin size={12}/>{shop.address}</small><small><Navigation size={12}/>{shop.distance_m >= 1000 ? `${(shop.distance_m / 1000).toFixed(1)} km` : `${shop.distance_m} m`} away{shop.open_now == null ? '' : shop.open_now ? ' · Open now' : ' · Closed now'}</small>{shop.opening_hours && <details><summary><Clock3 size={12}/> Opening hours</summary><ul>{shop.opening_hours.map(day => <li key={day}>{day}</li>)}</ul></details>}</div>{shop.maps_url && <a href={shop.maps_url} target="_blank" rel="noreferrer">Open map</a>}</article>)}</section>}
    {!searched && <p className="history-empty">Your location is requested only when you start a search and is not saved to your profile.</p>}
  </div>
}
