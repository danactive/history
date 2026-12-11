import React, { createRef } from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ImageGalleryRef } from 'react-image-gallery'

// Stub next/image SSR to avoid image optimization in tests
vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const imgProps = props as React.ImgHTMLAttributes<HTMLImageElement>
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...imgProps} alt={typeof imgProps.alt === 'string' ? imgProps.alt : ''} />
  },
}))

import type { Item } from '../../../types/common.d'
import type { ClusteredMarkers } from '../../../lib/generate-clusters'
import type { SelectionCoordinator } from '../../../hooks/useSelectionCoordinator'
import SplitViewer, { getGalleryWindowStart } from '../index'

function createItem(index: number): Item {
  return {
    id: String(index),
    caption: `Photo ${index}`,
    filename: `photo-${index}.jpg`,
    photoDate: null,
    city: 'Test City',
    location: null,
    description: null,
    search: null,
    persons: null,
    title: `Photo ${index}`,
    coordinates: null,
    coordinateAccuracy: null,
    thumbPath: `/thumb-${index}.jpg`,
    photoPath: `/photo-${index}.jpg`,
    mediaPath: `/photo-${index}.jpg`,
    videoPaths: null,
    reference: null,
  }
}

describe('SplitViewer rendering', () => {
  it('renders an empty result set without repeatedly updating its gallery window', () => {
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: 0,
    }
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item: null, index: -1, revision: 0, origin: 'filter', cameraIntent: 'preserve' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }

    const { container, getByRole } = render(
      <SplitViewer
        clusteredMarkers={clustered}
        items={[]}
        refImageGallery={null}
        memoryIndex={0}
        selectionCoordinator={selectionCoordinator}
      />,
    )

    expect(container.querySelector('.image-gallery')).toBeTruthy()
    expect(getByRole('button', { name: 'Open map fullscreen' })).toHaveAttribute('title', 'Full map')
    expect(getByRole('separator', { name: 'Resize map' })).toHaveAttribute('aria-valuenow', '300')
  })

  it('keeps the gallery as the presentation surface when its parent hides the map', () => {
    const item = createItem(0)
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: 1,
    }
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item, index: 0, revision: 0, origin: 'gallery', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }

    const { container, queryByRole } = render(
      <SplitViewer
        clusteredMarkers={clustered}
        items={[item]}
        refImageGallery={null}
        memoryIndex={0}
        mapVisible={false}
        selectionCoordinator={selectionCoordinator}
      />,
    )

    expect(container.querySelector('[class*="mapHidden"]')).toBeTruthy()
    expect(queryByRole('separator', { name: 'Resize map' })).toBeNull()
  })

  it('toggles native map fullscreen from the matching bracket button', async () => {
    const item = createItem(0)
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: 1,
    }
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item, index: 0, revision: 0, origin: 'gallery', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }
    const originalFullscreenElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement')
    const originalExitFullscreen = Object.getOwnPropertyDescriptor(document, 'exitFullscreen')
    const originalRequestFullscreen = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'requestFullscreen')
    const setFullscreenElement = (element: Element | null) => {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: element,
      })
    }
    const requestFullscreen = vi.fn(function requestFullscreen(this: HTMLElement) {
      setFullscreenElement(this)
      document.dispatchEvent(new Event('fullscreenchange'))
      return Promise.resolve()
    })
    const exitFullscreen = vi.fn(() => {
      setFullscreenElement(null)
      document.dispatchEvent(new Event('fullscreenchange'))
      return Promise.resolve()
    })

    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    })
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    })

    try {
      const { getByRole } = render(
        <SplitViewer
          clusteredMarkers={clustered}
          items={[item]}
          refImageGallery={null}
          memoryIndex={0}
          selectionCoordinator={selectionCoordinator}
        />,
      )

      await act(async () => {
        fireEvent.click(getByRole('button', { name: 'Open map fullscreen' }))
      })
      expect(requestFullscreen).toHaveBeenCalledOnce()
      expect(getByRole('button', { name: 'Exit map fullscreen' })).toHaveAttribute('title', 'Exit full map')

      await act(async () => {
        fireEvent.click(getByRole('button', { name: 'Exit map fullscreen' }))
      })
      expect(exitFullscreen).toHaveBeenCalledOnce()
      expect(getByRole('button', { name: 'Open map fullscreen' })).toHaveAttribute('title', 'Full map')
    } finally {
      if (originalFullscreenElement) {
        Object.defineProperty(document, 'fullscreenElement', originalFullscreenElement)
      } else {
        Reflect.deleteProperty(document, 'fullscreenElement')
      }
      if (originalExitFullscreen) {
        Object.defineProperty(document, 'exitFullscreen', originalExitFullscreen)
      } else {
        Reflect.deleteProperty(document, 'exitFullscreen')
      }
      if (originalRequestFullscreen) {
        Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', originalRequestFullscreen)
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen')
      }
    }
  })

  it('resizes the map rail with keyboard controls', () => {
    const item = createItem(0)
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: 1,
    }
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item, index: 0, revision: 0, origin: 'gallery', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }

    const { getByRole } = render(
      <SplitViewer
        clusteredMarkers={clustered}
        items={[item]}
        refImageGallery={null}
        memoryIndex={0}
        selectionCoordinator={selectionCoordinator}
      />,
    )

    const resizeMap = getByRole('separator', { name: 'Resize map' })
    fireEvent.keyDown(resizeMap, { key: 'ArrowLeft' })

    expect(resizeMap).toHaveAttribute('aria-valuenow', '324')
  })

  it('clamps the map width when the split container shrinks', () => {
    const item = createItem(0)
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: 1,
    }
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item, index: 0, revision: 0, origin: 'gallery', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }
    const originalResizeObserver = globalThis.ResizeObserver
    let observerCallback: ResizeObserverCallback | null = null

    class MockResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback
      }

      observe() {}

      unobserve() {}

      disconnect() {}
    }

    vi.stubGlobal('ResizeObserver', MockResizeObserver as unknown as typeof ResizeObserver)

    try {
      const { container, getByRole } = render(
        <SplitViewer
          clusteredMarkers={clustered}
          items={[item]}
          refImageGallery={null}
          memoryIndex={0}
          selectionCoordinator={selectionCoordinator}
        />,
      )

      const split = container.querySelector('section[class*="split"]') as HTMLElement | null
      expect(split).not.toBeNull()

      let splitWidth = 900
      Object.defineProperty(split, 'clientWidth', {
        configurable: true,
        get: () => splitWidth,
      })

      const resizeMap = getByRole('separator', { name: 'Resize map' })
      for (let index = 0; index < 20; index += 1) {
        fireEvent.keyDown(resizeMap, { key: 'ArrowLeft' })
      }

      expect(resizeMap).toHaveAttribute('aria-valuenow', '580')
      expect(resizeMap).toHaveAttribute('aria-valuemax', '580')

      splitWidth = 500
      act(() => {
        observerCallback?.([] as ResizeObserverEntry[], {} as ResizeObserver)
      })

      expect(resizeMap).toHaveAttribute('aria-valuenow', '240')
      expect(resizeMap).toHaveAttribute('aria-valuemax', '240')
    } finally {
      if (originalResizeObserver) {
        vi.stubGlobal('ResizeObserver', originalResizeObserver)
      } else {
        vi.unstubAllGlobals()
      }
    }
  })

  it('renders without injecting a dynamic background style tag', () => {
    const items: Item[] = [
      {
        id: '1',
        caption: 'Test',
        filename: 'test-photo.jpg',
        photoDate: null,
        city: 'Test City',
        location: null,
        description: null,
        search: null,
        persons: null,
        title: 'Test',
        coordinates: null,
        coordinateAccuracy: null,
        thumbPath: '/test/fixtures/resizable/originals/2016-07-12.jpg',
        photoPath: '/test/fixtures/resizable/originals/2016-07-12.jpg',
        mediaPath: '/test/fixtures/resizable/originals/2016-07-12.jpg',
        videoPaths: null,
        reference: null,
      },
    ]

    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: 0,
    }
    const onToggleMapFilterMock = vi.fn()
    const onMapBoundsChangeMock = vi.fn()
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item: items[0], index: 0, revision: 0, origin: 'filter', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }

    const { container } = render(
      <SplitViewer
        clusteredMarkers={clustered}
        items={items}
        refImageGallery={null}
        memoryIndex={0}
        selectionCoordinator={selectionCoordinator}
        mapFilterEnabled={false}
        onToggleMapFilter={onToggleMapFilterMock}
        onMapBoundsChange={onMapBoundsChangeMock}
      />,
    )

    expect(container.querySelector('.image-gallery')).toBeTruthy()
    expect(container.querySelector('style')).toBeNull()
  })

  it('bounds a large gallery while preserving global selection indices', () => {
    const items = Array.from({ length: 100 }, (_, index) => createItem(index))
    const refImageGallery = createRef<ImageGalleryRef>()
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item: items[50], index: 50, revision: 0, origin: 'filter', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: items.length,
    }

    const { container } = render(
      <SplitViewer
        clusteredMarkers={clustered}
        items={items}
        refImageGallery={refImageGallery}
        memoryIndex={50}
        selectionCoordinator={selectionCoordinator}
      />,
    )

    expect(getGalleryWindowStart(items.length, 50)).toBe(35)
    expect(container.querySelectorAll('.image-gallery-slide')).toHaveLength(33)

    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(selectionCoordinator.selectIndex).toHaveBeenCalledWith(51, {
      origin: 'gallery',
      syncGallery: false,
    })

    act(() => refImageGallery.current?.slideToIndex(90))
    expect(refImageGallery.current?.getCurrentIndex()).toBe(90)
    expect(container.querySelectorAll('.image-gallery-slide').length).toBeLessThanOrEqual(33)
  })

  it('keeps fullscreen open across gallery window changes until explicitly closed', () => {
    vi.useFakeTimers()
    try {
      const items = Array.from({ length: 100 }, (_, index) => createItem(index))
      const refImageGallery = createRef<ImageGalleryRef>()
      let selectedIndex = 50
      const selectionCoordinator: SelectionCoordinator = {
        getSnapshot: () => ({ item: items[selectedIndex], index: selectedIndex, revision: 0, origin: 'gallery', cameraIntent: 'follow' }),
        subscribe: () => () => {},
        selectIndex: vi.fn((index) => { selectedIndex = index }),
        selectId: vi.fn(),
      }
      const renderViewer = () => (
        <SplitViewer
          clusteredMarkers={{ labels: {}, itemFrequency: {}, itemCount: items.length }}
          items={items}
          refImageGallery={refImageGallery}
          memoryIndex={selectedIndex}
          selectionCoordinator={selectionCoordinator}
        />
      )
      const { container, getByRole, rerender, unmount } = render(renderViewer())
      const gallery = container.querySelector('.image-gallery')
      act(() => refImageGallery.current?.fullScreen())

      for (let step = 0; step < 35; step += 1) {
        fireEvent.click(getByRole('button', { name: 'Next Slide' }))
        rerender(renderViewer())
        act(() => vi.advanceTimersByTime(300))
        expect(container.querySelector('.image-gallery')).toBe(gallery)
        expect(container.querySelector('.image-gallery-content.fullscreen')).toBeTruthy()
        expect(container.querySelectorAll('.image-gallery-slide').length).toBeLessThanOrEqual(33)
      }
      expect(selectedIndex).toBe(85)

      act(() => refImageGallery.current?.slideToIndex(99))
      selectedIndex = 99
      rerender(renderViewer())
      fireEvent.click(getByRole('button', { name: 'Next Slide' }))
      rerender(renderViewer())
      expect(selectedIndex).toBe(0)
      expect(container.querySelector('.image-gallery')).toBe(gallery)
      expect(container.querySelector('.image-gallery-content.fullscreen')).toBeTruthy()

      act(() => refImageGallery.current?.exitFullScreen())
      expect(container.querySelector('.image-gallery-content.fullscreen')).toBeNull()
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('wraps carousel navigation at both ends', () => {
    const items = Array.from({ length: 100 }, (_, index) => createItem(index))
    const selectionCoordinator: SelectionCoordinator = {
      getSnapshot: () => ({ item: items[99], index: 99, revision: 0, origin: 'filter', cameraIntent: 'follow' }),
      subscribe: () => () => {},
      selectIndex: vi.fn(),
      selectId: vi.fn(),
    }
    const clustered: ClusteredMarkers = {
      labels: {},
      itemFrequency: {},
      itemCount: items.length,
    }

    const renderViewer = (memoryIndex: number) => (
      <SplitViewer
        clusteredMarkers={clustered}
        items={items}
        refImageGallery={null}
        memoryIndex={memoryIndex}
        selectionCoordinator={selectionCoordinator}
      />
    )
    const { getByRole, rerender } = render(renderViewer(99))

    fireEvent.click(getByRole('button', { name: 'Next Slide' }))
    rerender(renderViewer(0))
    fireEvent.click(getByRole('button', { name: 'Previous Slide' }))

    expect(selectionCoordinator.selectIndex).toHaveBeenNthCalledWith(1, 0, {
      origin: 'gallery',
      syncGallery: false,
    })
    expect(selectionCoordinator.selectIndex).toHaveBeenNthCalledWith(2, 99, {
      origin: 'gallery',
      syncGallery: false,
    })
  })
})
