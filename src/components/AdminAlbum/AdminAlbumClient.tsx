'use client'

import Button from '@mui/joy/Button'
import Input from '@mui/joy/Input'
import Option from '@mui/joy/Option'
import Select from '@mui/joy/Select'
import Stack from '@mui/joy/Stack'
import { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'

import type { SearchResult } from '../../../app/api/admin/search/route'
import { type GalleryAlbumsBody } from '../../lib/albums'
import { type Gallery } from '../../lib/galleries'
import { appendPhotoDescription } from '../../models/classifier'
import type { GalleryAlbum, RawXmlAlbum, RawXmlItem } from '../../types/common'
import Fields from './Fields'
import Photo from './Photo'
import Thumbs from './Thumbs'
import { thumbTrackWidth } from '../ThumbImg'
import { useEditCountPill } from './useEditCountPill'
import CurationReview from '../Curation/Review'
import { exactItem } from '../../lib/curation/review'

export type XmlItemState = RawXmlItem | null

type AdminAlbumClientProps = {
  galleries: Gallery[];
  galleryAlbum: GalleryAlbumsBody;
  gallery: Gallery;
  initialAlbum?: GalleryAlbum['name'];
  review?: { finding: string, returnTo?: string, itemId?: string, filename?: string };
}

const fetcher = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error('Unable to load album')
  const data = await response.json()
  return { ...data, revision: response.headers.get('X-Album-Revision') ?? undefined }
}

export default function AdminAlbumClient(
  { galleries, galleryAlbum, gallery, initialAlbum, review }: AdminAlbumClientProps,
) {
  const selectedInitialAlbum = galleryAlbum[gallery]?.albums.find(candidate => candidate.name === initialAlbum) ?? null
  const [currentGallery, setCurrentGallery] = useState<Gallery>(gallery)
  const [album, setAlbum] = useState<GalleryAlbum | null>(selectedInitialAlbum)
  const [item, setItem] = useState<XmlItemState>(null)
  const [currentIndex, setCurrentIndex] = useState<number>(-1)
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set())
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [isSearching, setIsSearching] = useState(false)
  const thumbsContainerRef = useRef<HTMLDivElement>(null)
  const {
    EditCountPill,
    handleItemUpdate: handleItemUpdateOriginal,
    handleXmlGenerated,
    getItemWithEdits,
    clearEdits,
    applyEditsToItems,
  } = useEditCountPill()
  const { data, error } = useSWR<RawXmlAlbum & { revision?: string }>(
    album?.name ? `/api/admin/xml/${currentGallery}/${album?.name}${review ? '?curation=1' : ''}` : null,
    fetcher, review ? { revalidateOnFocus: false, revalidateOnReconnect: false } : undefined,
  )
  const [revision, setRevision] = useState<string>()
  const [reviewNotice, setReviewNotice] = useState('')
  const selectedReviewRef = useRef('')
  useEffect(() => { setRevision(data?.revision) }, [data])

  useEffect(() => {
    setCurrentGallery(gallery)
    setAlbum(selectedInitialAlbum)
    setItem(null)
    setCurrentIndex(-1)
    setSelectedIndices(new Set())
  }, [gallery, selectedInitialAlbum])

  const items = data?.album?.item
    ? (Array.isArray(data.album.item) ? data.album.item : [data.album.item])
    : []

  useEffect(() => {
    if (!review || !data || currentGallery !== gallery || album?.name !== initialAlbum) return
    const key = `${review.finding}/${data.revision}`
    if (selectedReviewRef.current === key) return
    selectedReviewRef.current = key
    setSelectedIndices(new Set())
    if (!review.itemId && !review.filename) return
    const values = data.album.item ? (Array.isArray(data.album.item) ? data.album.item : [data.album.item]) : []
    const target = exactItem(values, review.itemId, review.filename)
    setCurrentIndex(target?.index ?? -1)
    setItem(target?.item ?? null)
    setSelectedIndices(new Set(target ? [target.index] : []))
    setReviewNotice(target ? '' : 'The requested photo is missing or ambiguous. No replacement photo was selected.')
  }, [review, data, currentGallery, gallery, album?.name, initialAlbum])

  const countFields = (item: RawXmlItem | null) => {
    if (!item) return 0
    let count = 0
    for (const [key, value] of Object.entries(item)) {
      if (key !== '$' && key !== 'filename' && value) {
        count++
      }
    }
    return count
  }

  const handleItemUpdateWrapper = (updatedItem: RawXmlItem) => {
    // If multiple items are selected, apply the update to all of them
    // preserving their specific ID and filename (each keeps its own filename)
    if (selectedIndices.size > 1) {
      const activeOriginalFilename = item?.filename
      const activeOriginalValue = Array.isArray(activeOriginalFilename)
        ? activeOriginalFilename[0]
        : activeOriginalFilename
      const activeUpdatedValue = Array.isArray(updatedItem.filename)
        ? updatedItem.filename[0]
        : updatedItem.filename

      selectedIndices.forEach(index => {
        const targetItem = items[index]
        if (!targetItem) return
        const targetFilename = targetItem.filename
        let newFilename = targetFilename

        if (activeOriginalValue && activeUpdatedValue && activeOriginalValue !== activeUpdatedValue) {
          const originalLower = activeOriginalValue.toLowerCase()
          const updatedLower = activeUpdatedValue.toLowerCase()
          const isJpgToMp4 = originalLower.endsWith('.jpg') && updatedLower.endsWith('.mp4')
          const isMp4ToJpg = originalLower.endsWith('.mp4') && updatedLower.endsWith('.jpg')

          if (isJpgToMp4 || isMp4ToJpg) {
            const targetValue = Array.isArray(targetFilename) ? targetFilename[0] : targetFilename
            const swapped = isJpgToMp4
              ? targetValue?.replace(/\.jpg$/i, '.mp4')
              : targetValue?.replace(/\.mp4$/i, '.jpg')
            newFilename = Array.isArray(targetFilename) ? [swapped] : swapped
          }
        }

        const newItem = {
          ...updatedItem,
          $: targetItem.$,
          filename: newFilename,
        }

        handleItemUpdateOriginal(newItem)
      })
    } else {
      handleItemUpdateOriginal(updatedItem)
    }
  }

  const handleClassifierDescription = (descriptionValue: string, referenceName: string) => {
    const currentItem = getItemWithEdits(item) ?? item
    if (!currentItem) return
    handleItemUpdateWrapper({
      ...currentItem,
      photo_desc: appendPhotoDescription(currentItem.photo_desc, descriptionValue),
      ref: { name: referenceName, source: 'wikipedia' },
    })
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey) {
        return
      }

      // Don't trigger if user is typing in an input/textarea
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      if (currentIndex < 0 || items.length === 0) {
        return
      }

      const columns = Math.max(
        1,
        Math.floor((thumbsContainerRef.current?.clientWidth ?? thumbTrackWidth) / thumbTrackWidth),
      )
      let delta = 0

      if (e.key === 'ArrowLeft') {
        delta = -1
      } else if (e.key === 'ArrowUp') {
        delta = -columns
      } else if (e.key === 'ArrowRight') {
        delta = 1
      } else if (e.key === 'ArrowDown') {
        delta = columns
      }

      if (delta !== 0) {
        e.preventDefault()
        const newIndex = Math.max(0, Math.min(items.length - 1, currentIndex + delta))
        if (newIndex !== currentIndex) {
          // Reset selection on navigation
          setSelectedIndices(new Set([newIndex]))
          setCurrentIndex(newIndex)
          setItem(items[newIndex])
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [currentIndex, items])

  const handleItemSelect = (_selectedItem: RawXmlItem, index: number, isShift: boolean = false) => {
    let newSelectedIndices = new Set<number>()

    if (isShift && currentIndex !== -1) {
      // Range selection
      const start = Math.min(currentIndex, index)
      const end = Math.max(currentIndex, index)
      // Keep existing selection if needed? Standard behavior usually anchors to last click.
      // But let's assume standard shift-click behavior: select range from anchor to current.
      // We don't track anchor separately loop, so we assume currentIndex is anchor.

      // If we want to ADD to selection with CMD/Ctrl, we'd need that too, but user asked for Shift.
      // For simplicity, just range select.
      for (let i = start; i <= end; i++) {
        newSelectedIndices.add(i)
      }
    } else {
      newSelectedIndices.add(index)
    }

    setSelectedIndices(newSelectedIndices)
    setCurrentIndex(index)

    // Find the item with most fields among selected
    let bestItem = items[index]
    let maxFields = -1

    newSelectedIndices.forEach(idx => {
      const candidate = items[idx]
      // Use the edited version if available to count fields?
      // User said "Select the photo's XML value which has the most fields"
      // Likely refers to current state.
      const itemToCheck = getItemWithEdits(candidate) || candidate
      const fields = countFields(itemToCheck)
      if (fields > maxFields) {
        maxFields = fields
        bestItem = candidate
      }
    })

    setItem(bestItem)
  }

  const handleAlbumChange = (
    _event: React.SyntheticEvent | null,
    newValue: string | null,
  ) => {
    const selectedAlbum = galleryAlbum[currentGallery].albums.find(a => a.name === newValue)
    if (selectedAlbum) {
      setAlbum(selectedAlbum)
      // Clear edits when album changes
      clearEdits()
      setCurrentIndex(-1)
      setItem(null)
      setSelectedIndices(new Set())
    }
  }

  const handleGalleryChange = (
    _event: React.SyntheticEvent | null,
    newValue: string | null,
  ) => {
    const selectedGallery = galleries.find(candidate => candidate === newValue)
    if (selectedGallery) {
      setCurrentGallery(selectedGallery)
      setAlbum(null)
      // Clear edits when gallery changes
      clearEdits()
      setItem(null)
      setCurrentIndex(-1)
      setSelectedIndices(new Set())
    }
  }

  const handleSearch = async () => {
    if (!searchQuery.trim()) return

    setIsSearching(true)
    try {
      const response = await fetch(`/api/admin/search?query=${encodeURIComponent(searchQuery)}`)
      const data: { results: SearchResult[] } = await response.json()

      if (data.results && data.results.length > 0) {
        // Load the first result automatically
        const firstResult = data.results[0]
        setCurrentGallery(firstResult.gallery)

        const selectedAlbum = galleryAlbum[firstResult.gallery].albums.find(a => a.name === firstResult.album)
        if (selectedAlbum) {
          setAlbum(selectedAlbum)
          setCurrentIndex(firstResult.index)
          setSelectedIndices(new Set([firstResult.index]))
        }
      } else {
        alert('No matching files found')
      }
    } catch (error) {
      console.error('Search failed:', error)
      alert('Search failed')
    } finally {
      setIsSearching(false)
    }
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSearch()
    }
  }

  // Update the item when currentIndex changes and items are available
  useEffect(() => {
    if (items.length > 0 && currentIndex >= 0 && currentIndex < items.length) {
      setItem(items[currentIndex])
    }
  }, [currentIndex, items])

  return (
    <form style={{ display: 'flex', flexDirection: 'column', height: '100dvh', overflow: 'hidden' }}>
      {review && <CurationReview finding={review.finding} returnTo={review.returnTo} gallery={currentGallery}
        album={album?.name ?? ''} items={items} revision={revision} getEdited={getItemWithEdits}
        onAccept={updated => {
          handleItemUpdateOriginal(updated)
          const target = exactItem(items, updated.$.id, Array.isArray(updated.filename) ? updated.filename[0] : updated.filename)
          if (target) { setCurrentIndex(target.index); setItem(items[target.index]); setSelectedIndices(new Set([target.index])) }
        }} />}
      {reviewNotice && <p role="alert">{reviewNotice}</p>}
      <EditCountPill />
      <Stack
        direction="row"
        spacing={2}
        sx={{
          alignItems: 'center',
          marginBottom: 2,
          flexShrink: 0,
        }}
      >
        <label htmlFor="search-filename">Search Filename</label>
        <Input
          id="search-filename"
          placeholder="Enter filename..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          sx={{ flexGrow: 1 }}
        />
        <Button onClick={handleSearch} disabled={isSearching} variant="solid">
          {isSearching ? 'Searching...' : 'Search'}
        </Button>

        <label htmlFor="select-gallery-label" id="select-gallery">Gallery</label>
        <Select
          value={currentGallery}
          onChange={handleGalleryChange}
          slotProps={{
            button: {
              id: 'select-gallery-label',
              'aria-labelledby': 'select-gallery select-gallery-label',
            },
          }}
          variant='solid'
        >
          <Option value="">Select a Gallery</Option>
          {galleries.map(gallery => <Option key={gallery} value={gallery}>{gallery}</Option>)}
        </Select>

        <label htmlFor="select-album-label" id="select-album">Album</label>
        <Select
          value={album?.name ?? ''}
          onChange={handleAlbumChange}
          slotProps={{
            button: {
              id: 'select-album-label',
              'aria-labelledby': 'select-album select-album-label',
            },
          }}
          variant='solid'
        >
          <Option value="">Select a Album</Option>
          {galleryAlbum[currentGallery].albums.map(album => <Option key={album.name} value={album.name}>{album.name}</Option>)}
        </Select>
      </Stack>
      {error && <div>{JSON.stringify(error)}</div>}
      {!error && data ? (
        <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start', flex: 1, minHeight: 0, pb: 2 }}>
          <Stack ref={thumbsContainerRef} sx={{ flex: 1, minWidth: 0, maxHeight: '100%', overflowY: 'auto' }}>
            <Thumbs
              xmlAlbum={data}
              gallery={currentGallery}
              setItem={handleItemSelect}
              currentIndex={currentIndex}
              selectedIndices={selectedIndices}
            />
          </Stack>
          {item && (
            <Stack
              sx={{
                alignSelf: 'flex-start',
                width: '36rem',
                flexShrink: 0,
                maxHeight: '100%',
                overflowY: 'auto',
                overflowX: 'hidden',
                overscrollBehavior: 'contain',
                scrollbarGutter: 'stable',
              }}
            >
              <Fields
                gallery={currentGallery}
                album={album?.name ?? ''}
                xmlAlbum={data}
                item={getItemWithEdits(item)}
                onItemUpdate={handleItemUpdateWrapper}
                onXmlGenerated={handleXmlGenerated}
                applyEditsToItems={applyEditsToItems}
                curationReview={Boolean(review)}
                curationRevision={revision}
                onRevisionSaved={setRevision}
              >
                <Photo
                  item={getItemWithEdits(item) ?? item}
                  gallery={currentGallery}
                  size="small"
                  onAddDescription={handleClassifierDescription}
                />
              </Fields>
            </Stack>
          )}
        </Stack>
      ) : (
        <div>Select an album</div>
      )}
    </form>
  )
}
