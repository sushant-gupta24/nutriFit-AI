import type { Food } from '../types/database'

export type SeasonalFood = Food & { seasonal_seasons: string[]; local_regions: string[] }

export function filterSeasonalFoods(foods: SeasonalFood[], season: string, region: string) {
  const normalizedRegion = region.trim().toLocaleLowerCase()
  if (!season || !normalizedRegion) return []
  return foods.filter(food => food.source !== 'ai_estimate'
    && food.seasonal_seasons.some(value => value.toLocaleLowerCase() === season.toLocaleLowerCase())
    && food.local_regions.some(value => value.toLocaleLowerCase() === normalizedRegion))
}

export const seasonalAvailabilityNotice = 'Season and region tags come from the food catalog. They do not confirm current local availability.'