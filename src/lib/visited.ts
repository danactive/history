import type { Gallery, Item } from '../types/common'
import { resolvePhotoDate } from '../utils/person-age'
import getAlbum from './album'
import getAlbums from './albums'
export {
  filterItemsByVisitedPlace,
} from './domains/visited'
import { buildVisitedDataFromItems, buildVisitedRegionCountryIndex } from './visited-core'

export {
  buildVisitedDataFromItems,
  buildVisitedKeywordOptions,
  buildVisitedRegionCountryIndex,
  formatVisitedPlace,
  formatVisitedYears,
  getVisitedPlace,
  isSearchableVisitedRegion,
  matchesVisitedPlace,
} from './visited-core'
export type { CountryVisit, RegionVisit, VisitedPlace, VisitedRegionCountryIndex } from './visited-core'

export function buildVisitedPageData(items: Pick<Item, 'city' | 'filename' | 'photoDate'>[], today: Date) {
  const end = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))
  const start = new Date(end)
  start.setUTCFullYear(end.getUTCFullYear() - 10)
  // Clamp a leap-day anniversary to February 28.
  if (start.getUTCMonth() !== end.getUTCMonth()) start.setUTCDate(0)
  const from = start.toISOString().slice(0, 10)
  const through = end.toISOString().slice(0, 10)
  const recentItems = items.filter(item => {
    const date = resolvePhotoDate(item).slice(0, 10)
    if (date < from || date > through || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
    const parsed = new Date(date)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)
  })

  // Older photos can disambiguate a recent location such as “Toronto, ON”.
  const index = buildVisitedRegionCountryIndex(items)
  return {
    countries: buildVisitedDataFromItems(items, index),
    recent: buildVisitedDataFromItems(recentItems, index)
      // The archive also uses the country field for photos taken in transit.
      .filter(({ country }) => !/^(aeroplane|airplane|ship)$/i.test(country))
      .sort((a, b) => a.country.localeCompare(b.country)),
    start,
    end,
  }
}

export async function getVisitedData(gallery: Gallery, today: Date) {
  const { [gallery]: { albums } } = await getAlbums(gallery)
  const albumItems = await Promise.all(albums.map(async (album) => {
    const { album: { items } } = await getAlbum(gallery, album.name)
    return items
  }))

  return buildVisitedPageData(albumItems.flat(), today)
}
