export type NearbyShop = {
  id: string
  name: string
  address: string
  latitude: number
  longitude: number
  distance_m: number
  opening_hours: string[] | null
  open_now: boolean | null
  maps_url: string | null
}

export function readNearbyResponse(data: unknown, error: unknown) {
  if (error || !data || typeof data !== 'object') {
    return { shops: [] as NearbyShop[], mapImage: null, inventoryAvailable: false, error: 'Nearby shop search is unavailable. Check location permission, Maps configuration, or try again later.' }
  }
  const result = data as { places?: unknown; map_image?: unknown; inventory_available?: unknown; error?: unknown }
  if (typeof result.error === 'string') return { shops: [] as NearbyShop[], mapImage: null, inventoryAvailable: false, error: result.error }
  const shops = Array.isArray(result.places) ? result.places.filter((item): item is NearbyShop => {
    if (!item || typeof item !== 'object') return false
    const shop = item as Partial<NearbyShop>
    return typeof shop.id === 'string' && typeof shop.name === 'string'
      && typeof shop.latitude === 'number' && typeof shop.longitude === 'number'
      && typeof shop.distance_m === 'number'
  }) : []
  return {
    shops,
    mapImage: typeof result.map_image === 'string' && result.map_image.startsWith('data:image/') ? result.map_image : null,
    inventoryAvailable: result.inventory_available === true,
    error: null,
  }
}