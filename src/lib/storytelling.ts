import {
  formatAlbumResourceText,
  formatGalleryAlbumDetails,
  formatOnThisDayResourceText,
  formatPersonResourceText,
  validateAlbumStoryResult,
  validateOnThisDayStoryResult,
  validatePersonStoryIndexResult,
  validateStorySearchInput,
  validateStorySearchResult,
  type AlbumStoryResult,
  type OnThisDayStoryResult,
  type PersonStoryIndexEntry,
  type PersonStoryIndexResult,
  type StoryMoment,
  type StorySearchResult,
  type StorySearchSchemaInput,
  type StorySearchSchemaOutput,
} from '../models/storytelling'
import type { Gallery, Item, Person } from '../types/common'
import config from '../models/config'
import getAlbum from './album'
import getAlbums from './albums'
import { getAllData } from './all'
import { filterSearchOnlyPersonCounts, isTagKeyword } from './domains/keywords'
import { buildPersonCountsFromItems } from './domains/persons'
import { formatFilterQuery } from './filter-query'
import getGalleries from './galleries'
import { buildAlbumPageHref, buildPersonGuiHref, buildTodayPageHref } from './monthDay'
import getPersons, { getPersonsData } from './persons'
import indexKeywords from './search'
import {
  buildStoryMoment,
  getItemDate,
  getMonthDay,
  getPersonNames,
  mapAlbumItemToCandidate,
  mapAllItemToCandidate,
  type StoryCandidate,
} from './storytelling-candidates'
import {
  compareDatesDescending,
  countValuesByFrequency,
  getVisitedPlaceFilter,
  scoreCandidate,
  storyRichness,
} from './storytelling-ranking'
import { buildVisitedRegionCountryIndex, formatVisitedYears } from './visited'
import { getTodayItems } from './today'

const DEFAULT_LIMIT = 8
const MAX_LIMIT = 25
const DEFAULT_GALLERY_RESOURCE_PAGE_SIZE = 25
const MAX_GALLERY_RESOURCE_PAGE_SIZE = 50

const clampLimit = (limit = DEFAULT_LIMIT) => Math.max(1, Math.min(limit, MAX_LIMIT))

function buildAlbumPeopleAndKeywordTags(
  items: Item[],
  places: string[],
  limit: number,
) {
  const itemPersonCounts = buildPersonCountsFromItems(items)
  const itemPersonNames = new Set(itemPersonCounts.map(person => person.name))
  const searchOnlyPersonCounts = filterSearchOnlyPersonCounts(countValuesByFrequency(
    items.flatMap((item) => item.search?.split(', ').map((token) => token.trim()).filter(Boolean) ?? []),
    items.length * 10,
  ), {
    knownPeople: itemPersonNames,
    reservedValues: places,
  })

  const personCounts = [...itemPersonCounts, ...searchOnlyPersonCounts]
    .sort((left, right) => right.count - left.count)
    .slice(0, limit)
  const people = personCounts.map(person => person.name)
  const { popularKeywords, keywordTags } = buildKeywordIndexes(items, limit)

  return {
    people,
    personCounts,
    popularKeywords,
    keywordTags,
  }
}

function buildKeywordIndexes(items: Pick<Item, 'search'>[], limit: number) {
  const indexedKeywords = indexKeywords(items).indexedKeywords

  return {
    popularKeywords: indexedKeywords.map(option => option.label).slice(0, limit),
    keywordTags: indexedKeywords
      .filter(option => isTagKeyword(option.value))
      .map(option => option.label)
      .slice(0, limit),
  }
}

function buildAlbumKeywordDetails(
  albums: Array<{ name: string, h1: string, h2: string, year: string, search: string | null }>,
  albumNames: Iterable<string>,
) {
  const detailsByAlbum = new Map(albums.map(album => [album.name, album]))

  return [...new Set(albumNames)].map((name) => {
    const album = detailsByAlbum.get(name)

    return {
      name,
      title: album?.h1 ?? name,
      subtitle: album?.h2 || null,
      year: album?.year || null,
      keywords: album?.search
        ?.split(',')
        .map(keyword => keyword.trim())
        .filter(Boolean) ?? [],
    }
  })
}

async function getGalleryCandidates(gallery: Gallery): Promise<StoryCandidate[]> {
  const { items } = await getAllData({ gallery })
  return items.map(mapAllItemToCandidate)
}

type GalleryInventory = {
  defaultGallery: Gallery
  galleries: Gallery[]
  summaries: Array<{ gallery: Gallery; albumCount: number }>
}

export function getStorytellingDefaultGallery(galleries: readonly Gallery[]) {
  return galleries.find(gallery => gallery !== config.defaultGallery) ?? config.defaultGallery
}

async function getGalleryInventory(): Promise<GalleryInventory> {
  const { galleries } = await getGalleries()
  const summaries = await Promise.all(galleries.map(async (gallery) => {
    const { albums } = (await getAlbums(gallery))[gallery]
    return { gallery, albumCount: albums.length }
  }))

  return {
    defaultGallery: getStorytellingDefaultGallery(galleries),
    galleries,
    summaries,
  }
}

function buildGalleryInventoryLines({ defaultGallery, galleries, summaries }: GalleryInventory) {
  const nonDefaultGalleries = galleries.filter(gallery => gallery !== defaultGallery)
  const displayedDefaultGallery = galleries.includes(defaultGallery)
    ? defaultGallery
    : `${defaultGallery} (not currently available)`

  return [
    `Default gallery: ${displayedDefaultGallery}`,
    `Non-default galleries: ${nonDefaultGalleries.join(', ') || 'none'}`,
    'Gallery album counts:',
    ...summaries.map(({ gallery, albumCount }) => (
      `- ${gallery}${gallery === defaultGallery ? ' (default)' : ''}: ${albumCount} album(s)`
    )),
  ]
}

export async function buildGalleriesDetailsText() {
  const galleryInventory = await getGalleryInventory()

  return [
    'Available galleries',
    ...buildGalleryInventoryLines(galleryInventory),
  ].join('\n')
}

export async function buildGalleryDetailsText(gallery: Gallery) {
  const albumNames = await getAlbums(gallery)
  const { albums } = albumNames[gallery]
  const albumDetails = buildAlbumKeywordDetails(albums, albums.map(album => album.name))

  return [
    `# Gallery: ${gallery}`,
    '',
    '## Overview',
    `- Albums: ${albums.length}`,
    '',
    '## Albums',
    ...albumDetails.flatMap(formatGalleryAlbumDetails),
  ].join('\n')
}

function formatCompactGalleryAlbumLine(album: {
  name: string
  title: string
  year: string | null
  keywords: string[]
}) {
  return [
    `- ${album.name}`,
    `title=${album.title || 'unknown'}`,
    `year=${album.year || 'unknown'}`,
    `keywords=${album.keywords.join(', ') || 'none'}`,
  ].join(' | ')
}

export async function buildGalleryInventoryText(
  gallery: Gallery,
  {
    page = 1,
    limit = DEFAULT_GALLERY_RESOURCE_PAGE_SIZE,
  }: {
    page?: number
    limit?: number
  } = {},
) {
  const albumNames = await getAlbums(gallery)
  const { albums } = albumNames[gallery]
  const normalizedLimit = Math.max(1, Math.min(limit, MAX_GALLERY_RESOURCE_PAGE_SIZE))
  const totalPages = Math.max(1, Math.ceil(albums.length / normalizedLimit))
  const normalizedPage = Math.max(1, Math.min(page, totalPages))
  const startIndex = (normalizedPage - 1) * normalizedLimit
  const displayedAlbums = albums.slice(startIndex, startIndex + normalizedLimit)
  const albumDetails = buildAlbumKeywordDetails(displayedAlbums, displayedAlbums.map(album => album.name))
  const pageUri = `history://gallery/${encodeURIComponent(gallery)}`

  return [
    `# Gallery: ${gallery}`,
    '',
    '## Overview',
    `- Albums: ${albums.length}`,
    `- Page: ${normalizedPage} of ${totalPages}`,
    `- Showing albums ${displayedAlbums.length === 0 ? 0 : startIndex + 1}-${startIndex + displayedAlbums.length}`,
    '- Use exact album names from this page with get_album_story or get_album_media.',
    '',
    '## Albums',
    ...albumDetails.map(formatCompactGalleryAlbumLine),
    '',
    '## Pagination',
    normalizedPage > 1 ? `- Previous page: ${pageUri}?page=${normalizedPage - 1}&limit=${normalizedLimit}` : null,
    normalizedPage < totalPages ? `- Next page: ${pageUri}?page=${normalizedPage + 1}&limit=${normalizedLimit}` : null,
    `- Read a specific page: ${pageUri}?page=N&limit=${normalizedLimit}`,
  ].filter((line): line is string => line !== null).join('\n')
}

async function getScopedCandidates(input: StorySearchSchemaOutput): Promise<StoryCandidate[]> {
  const { gallery, album } = input
  if (gallery && album) {
    const { album: { items } } = await getAlbum(gallery, album)
    const regionCountryIndex = buildVisitedRegionCountryIndex(items)
    return items.map(item => mapAlbumItemToCandidate(gallery, album, item, regionCountryIndex))
  }

  const galleries = gallery
    ? [gallery]
    : (await getGalleries()).galleries

  const visitedFilter = getVisitedPlaceFilter(input)
  const groups = await Promise.all(galleries.map(async (gallery) => {
    if (visitedFilter) {
      const query = formatFilterQuery(visitedFilter.region
        ? {
            type: 'and',
            children: [
              { type: 'term', kind: 'country', value: visitedFilter.country },
              { type: 'term', kind: 'region', value: visitedFilter.region },
            ],
          }
        : { type: 'term', kind: 'country', value: visitedFilter.country })
      const { items } = await getAllData({ gallery, query })
      return items.map(mapAllItemToCandidate)
    }

    return getGalleryCandidates(gallery)
  }))
  return groups.flat()
}

export async function searchStoryMoments(input: StorySearchSchemaInput): Promise<StorySearchResult> {
  const validatedInput = validateStorySearchInput(input)
  const limit = clampLimit(validatedInput.limit)
  const candidates = await getScopedCandidates(validatedInput)
  const matches = candidates
    .map(candidate => scoreCandidate(candidate, validatedInput))
    .filter((candidate): candidate is StoryMoment => candidate !== null)
    .sort((left, right) => right.score - left.score || compareDatesDescending(left.date, right.date))
    .slice(0, limit)

  const candiCount = candidates.length
  const summary = matches.length > 0
    ? `Found ${matches.length} story candidate${matches.length === 1 ? '' : 's'} from ${candiCount} scanned item${candiCount === 1 ? '' : 's'}.`
    : `No story candidates matched across ${candiCount} scanned item${candiCount === 1 ? '' : 's'}.`

  return validateStorySearchResult({
    summary,
    filtersApplied: {
      query: input.query ?? null,
      gallery: validatedInput.gallery ?? null,
      album: validatedInput.album ?? null,
      person: validatedInput.person ?? null,
      city: validatedInput.city ?? null,
      country: validatedInput.country ?? null,
      region: validatedInput.region ?? null,
      year: validatedInput.year ?? null,
      limit,
    },
    totalCandidates: candidates.length,
    matches,
  })
}

export async function buildAlbumStory(gallery: Gallery, album: string, limit = DEFAULT_LIMIT): Promise<AlbumStoryResult> {
  const maxItems = clampLimit(limit)
  const [{ album: albumData }, galleryAlbums] = await Promise.all([
    getAlbum(gallery, album),
    getAlbums(gallery),
  ])

  const albumMeta = galleryAlbums[gallery].albums.find(candidate => candidate.name === album)
  const regionCountryIndex = buildVisitedRegionCountryIndex(albumData.items)
  const candidates = albumData.items.map(item => mapAlbumItemToCandidate(gallery, album, item, regionCountryIndex))
  const highlights = candidates
    .map(candidate => buildStoryMoment(candidate, storyRichness(candidate), ['selected for narrative richness']))
    .sort((left, right) => right.score - left.score || compareDatesDescending(left.date, right.date))
    .slice(0, maxItems)

  const placeCounts = countValuesByFrequency(candidates.map(item => item.city).filter(Boolean), maxItems)
  const places = placeCounts.map(place => place.name)
  const { people, personCounts, popularKeywords, keywordTags } = buildAlbumPeopleAndKeywordTags(
    albumData.items,
    places,
    maxItems,
  )
  const title = albumMeta?.h1 ?? album
  const subtitle = albumMeta?.h2 ?? ''
  const year = albumMeta?.year ?? null
  const summaryParts = [
    `Album ${title}`,
    subtitle ? `set in ${subtitle}` : null,
    year ? `covers ${year}` : null,
    `contains ${albumData.items.length} item${albumData.items.length === 1 ? '' : 's'}`,
  ].filter(Boolean)

  return validateAlbumStoryResult({
    summary: `${summaryParts.join(', ')}.`,
    gallery,
    album,
    title,
    subtitle,
    year,
    itemCount: albumData.items.length,
    places,
    placeCounts,
    people,
    personCounts,
    popularKeywords,
    keywordTags,
    galleryKeywords: buildAlbumKeywordDetails(
      galleryAlbums[gallery].albums,
      galleryAlbums[gallery].albums.map(candidate => candidate.name),
    ),
    highlights,
  })
}

export async function buildAlbumDetails(gallery: Gallery, album: string, limit = DEFAULT_LIMIT) {
  const story = await buildAlbumStory(gallery, album, limit)
  const href = buildAlbumPageHref(gallery, album)

  return {
    story,
    href,
    text: formatAlbumResourceText(story, href),
  }
}

export async function buildAlbumDetailsText(gallery: Gallery, album: string, limit = DEFAULT_LIMIT) {
  const { text } = await buildAlbumDetails(gallery, album, limit)
  return text
}

function resolvePersonEntry(output: PersonStoryIndexResult, name: string) {
  const normalizedName = name.trim().toLowerCase()
  const exactMatch = output.people.find((candidate) => candidate.name === name)
  if (exactMatch) {
    return exactMatch
  }

  const caseInsensitiveMatch = output.people.find((candidate) => candidate.name.toLowerCase() === normalizedName)
  if (caseInsensitiveMatch) {
    return caseInsensitiveMatch
  }

  const partialMatches = output.people.filter((candidate) => candidate.name.toLowerCase().includes(normalizedName))
  if (partialMatches.length === 1) {
    return partialMatches[0] ?? null
  }

  return null
}

function getSearchTokenMatches(search: string | null | undefined, name: string) {
  if (!search) return []

  const normalizedName = name.trim().toLowerCase()
  return search
    .split(', ')
    .map(token => token.trim())
    .filter(token => token.length > 0 && token.toLowerCase() === normalizedName)
}

type SearchOnlyPersonInput = Pick<StoryMoment, 'search' | 'date' | 'album'>

function resolveSearchOnlyPersonEntryFromItems(items: SearchOnlyPersonInput[], name: string): PersonStoryIndexEntry | null {
  const aggregate = new Map<string, PersonStoryIndexEntry>()

  items.forEach((item) => {
    const date = item.date
    const album = item.album ?? null
    getSearchTokenMatches(item.search, name).forEach((matchedName) => {
      const current = aggregate.get(matchedName)
      if (!current) {
        aggregate.set(matchedName, {
          name: matchedName,
          dateOfBirth: null,
          appearances: 1,
          firstSeen: date,
          lastSeen: date,
          albums: album ? [album] : [],
        })
        return
      }

      current.appearances += 1
      current.firstSeen = current.firstSeen === null || (date !== null && date < current.firstSeen)
        ? date
        : current.firstSeen
      current.lastSeen = current.lastSeen === null || (date !== null && date > current.lastSeen)
        ? date
        : current.lastSeen
      if (album && !current.albums.includes(album)) {
        current.albums.push(album)
      }
    })
  })

  return aggregate.get(name) ?? [...aggregate.values()][0] ?? null
}

async function resolveSearchOnlyPersonEntry(gallery: Gallery, name: string): Promise<PersonStoryIndexEntry | null> {
  const { items } = await getAllData({ gallery })
  return resolveSearchOnlyPersonEntryFromItems(items.map((item) => ({
    search: item.search,
    date: getItemDate(item),
    album: item.album ?? null,
  })), name)
}

function buildPersonAlbumDetails(
  albums: string[],
  galleryAlbums: Array<{ name: string, h1: string, h2: string, year: string, search: string | null }>,
  items: Array<Pick<Item, 'search'> & { album?: string }>,
) {
  return buildAlbumKeywordDetails(galleryAlbums, albums).map((album) => ({
    ...album,
    popularKeywords: buildKeywordIndexes(
      items.filter(item => item.album === album.name),
      DEFAULT_LIMIT,
    ).popularKeywords,
  }))
}

async function getResolvedPersonResource(gallery: Gallery, name: string) {
  const [{ people, allPeopleItems }, galleryAlbums] = await Promise.all([
    getPeopleStoryData(gallery),
    getAlbums(gallery),
  ])
  const output = buildPeopleStoryIndex(gallery, people, allPeopleItems)
  const person = resolvePersonEntry(output, name) ?? await resolveSearchOnlyPersonEntry(gallery, name)
  if (!person) {
    throw new ReferenceError(`No person named ${name} was found in gallery ${gallery}`)
  }

  const albums = buildPersonAlbumDetails(person.albums, galleryAlbums[gallery].albums, allPeopleItems.items)
  const href = buildPersonGuiHref(gallery, person.name)

  return {
    person,
    albums,
    href,
    text: formatPersonResourceText(person, gallery, albums, href),
  }
}

export async function buildPersonDetailsText(gallery: Gallery, name: string) {
  const { text } = await getResolvedPersonResource(gallery, name)
  return text
}

export async function resolvePersonResource(gallery: Gallery, name: string) {
  return getResolvedPersonResource(gallery, name)
}

export { buildAlbumPeopleAndKeywordTags, resolveSearchOnlyPersonEntryFromItems }

export async function buildDateDetails(gallery: Gallery, monthDay?: string, maxDisplayEntries = DEFAULT_LIMIT) {
  const output = await getOnThisDayStory(gallery, monthDay)
  const displayLimit = clampLimit(maxDisplayEntries)
  const resourceSummary = output.totalMatches > 0
    ? `Found ${output.totalMatches} on-this-day match${output.totalMatches === 1 ? '' : 'es'} for ${output.monthDay}.`
    : `No on-this-day matches for ${output.monthDay}.`

  const [{ items, indexedKeywords, locationOptions, personCounts, yearOptions, tagOptions }, galleryAlbums] = await Promise.all([
    getTodayItems(gallery, output.monthDay),
    getAlbums(gallery),
  ])
  const years = formatVisitedYears(yearOptions
    .map(option => option.value)
    .filter(value => /^\d{4}$/.test(value))
    .slice(0, displayLimit))
  const keywordTags = tagOptions
    .slice(0, displayLimit)
    .map(option => option.label)
  const popularKeywords = indexedKeywords
    .slice(0, displayLimit)
    .map(option => option.label)

  const story = {
    summary: resourceSummary,
    monthDay: output.monthDay,
    totalMatches: output.totalMatches,
    matches: output.matches,
  }
  const context = {
    years,
    locations: locationOptions.slice(0, displayLimit).map(option => option.label),
    persons: personCounts.slice(0, displayLimit),
    popularKeywords,
    keywordTags,
    galleryKeywords: buildAlbumKeywordDetails(
      galleryAlbums[gallery].albums,
      items.flatMap(item => item.album ? [item.album] : []),
    ),
  }
  const href = buildTodayPageHref(gallery, output.monthDay)

  return {
    story,
    context,
    href,
    text: formatOnThisDayResourceText(story, href, context),
  }
}

export async function buildDateDetailsText(gallery: Gallery, monthDay?: string, maxDisplayEntries = DEFAULT_LIMIT) {
  const { text } = await buildDateDetails(gallery, monthDay, maxDisplayEntries)
  return text
}

export async function getPeopleStoryIndex(gallery: Gallery): Promise<PersonStoryIndexResult> {
  const { people, allPeopleItems } = await getPeopleStoryData(gallery)
  return buildPeopleStoryIndex(gallery, people, allPeopleItems)
}

async function getPeopleStoryData(gallery: Gallery) {
  const [people, allPeopleItems] = await Promise.all([
    getPersons(gallery),
    getPersonsData({ gallery }),
  ])

  return { people, allPeopleItems }
}

function buildPeopleStoryIndex(
  gallery: Gallery,
  people: Person[],
  allPeopleItems: Awaited<ReturnType<typeof getPersonsData>>,
): PersonStoryIndexResult {
  const peopleByName = new Map<string, Person>(people.map(person => [person.full, person]))
  const aggregate = new Map<string, PersonStoryIndexEntry>()

  allPeopleItems.items.forEach((item) => {
    const date = getItemDate(item)
    const album = item.album ?? null
    getPersonNames(item).forEach((name) => {
      const current = aggregate.get(name)
      if (!current) {
        aggregate.set(name, {
          name,
          dateOfBirth: peopleByName.get(name)?.dob ?? null,
          appearances: 1,
          firstSeen: date,
          lastSeen: date,
          albums: album ? [album] : [],
        })
        return
      }

      current.appearances += 1
      current.firstSeen = current.firstSeen === null || (date !== null && date < current.firstSeen)
        ? date
        : current.firstSeen
      current.lastSeen = current.lastSeen === null || (date !== null && date > current.lastSeen)
        ? date
        : current.lastSeen
      if (album && !current.albums.includes(album)) {
        current.albums.push(album)
      }
    })
  })

  const indexedPeople = [...aggregate.values()]
    .sort((left, right) => right.appearances - left.appearances || left.name.localeCompare(right.name))

  return validatePersonStoryIndexResult({
    summary: `Indexed ${indexedPeople.length} person${indexedPeople.length === 1 ? '' : 's'} for gallery ${gallery}.`,
    gallery,
    people: indexedPeople,
  })
}

export async function buildPeopleInventoryText(gallery: Gallery) {
  const output = await getPeopleStoryIndex(gallery)

  return [
    `Person inventory for gallery ${gallery}`,
    `People: ${output.people.length}`,
    ...output.people.map(person => `- ${person.name} (${person.appearances} appearance${person.appearances === 1 ? '' : 's'})`),
  ].join('\n')
}

export async function getOnThisDayStory(gallery: Gallery, monthDay?: string, limit = DEFAULT_LIMIT): Promise<OnThisDayStoryResult> {
  const targetMonthDay = monthDay ?? new Date().toLocaleString('en-CA').substring(5, 10)
  const maxItems = clampLimit(limit)
  const { items } = await getAllData({ gallery })

  const allMatches = items
    .filter(item => getMonthDay(item) === targetMonthDay)
    .map(item => {
      const candidate = mapAllItemToCandidate(item)
      return buildStoryMoment(candidate, storyRichness(candidate), [`matches month-day: ${targetMonthDay}`])
    })
    .sort((left, right) => compareDatesDescending(left.date, right.date))
  const totalMatches = allMatches.length
  const matches = allMatches
    .slice(0, maxItems)
  const limitSuffix = totalMatches > maxItems
    ? ` Limited to ${matches.length}.`
    : ''

  const summary = totalMatches > 0
    ? `Found ${totalMatches} on-this-day match${totalMatches === 1 ? '' : 'es'} for ${targetMonthDay}.${limitSuffix}`
    : `No on-this-day matches for ${targetMonthDay}.`

  return validateOnThisDayStoryResult({
    summary,
    gallery,
    monthDay: targetMonthDay,
    totalMatches,
    matches,
  })
}

export async function buildStorytellingOverview() {
  const galleryInventory = await getGalleryInventory()

  return [
    'History storytelling MCP server',
    'Read-only tools for finding people, places, albums, and narrative moments in a local photo/video archive.',
    'Gallery inventory:',
    ...buildGalleryInventoryLines(galleryInventory),
    'Recommended flow: search_story_moments -> get_album_story -> story-from-history prompt.',
  ].join('\n')
}

export type {
  AlbumStoryResult,
  OnThisDayStoryResult,
  PersonStoryIndexResult,
  StoryMoment,
  StorySearchResult,
  StorySearchSchemaInput,
}
