import { createHash } from 'node:crypto'
import { describe, expect, test, vi } from 'vitest'

import {
  historyMediaStorageBudgetBytes,
  preparePrivateMedia,
  type PreparedPrivateMediaAsset,
  type PrivateMediaObjectMetadata,
  type PrivateMediaOperationLedger,
} from '../private-media-preparation'
import {
  createPrivateMediaEntry,
  createPrivateMediaIdentity,
  privateMediaSchemaVersion,
  type PrivateMediaManifest,
} from '../private-media'

const digest = createHash('sha256').update(new Uint8Array([1, 2, 3])).digest('hex')
const asset: PreparedPrivateMediaAsset = {
  gallery: 'demo',
  filename: '2024-07-12-lake.heic',
  variant: 'photo',
  bytes: 3,
  content: new Uint8Array([1, 2, 3]),
  sha256: digest,
}

function createStore() {
  const objects = new Map<string, PrivateMediaObjectMetadata>()
  let puts = 0
  return {
    store: {
      head: async (key: string) => objects.get(key) ?? null,
      put: async ({ key, content, sha256 }: { key: string; content: Uint8Array; sha256: string }) => {
        puts++
        objects.set(key, { bytes: content.byteLength, sha256 })
      },
    },
    get puts() { return puts },
  }
}

describe('private media preparation', () => {
  test('uploads and verifies changed derivatives before returning the manifest', async () => {
    const fake = createStore()
    const progress: string[] = []
    const first = await preparePrivateMedia({
      assets: [asset],
      store: fake.store,
      idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
      now: new Date('2026-09-06T00:00:00.000Z'),
      onProgress: event => progress.push(`${event.phase}:${event.current}/${event.total}`),
    })

    expect(first.uploadedObjectKeys).toEqual([`media/8a2RgRY6H1QvlIlB3x9O4Q/${digest}.jpg`])
    expect(first.manifest.entries[0]?.filename).toBe('2024-07-12-lake.heic')
    expect(fake.puts).toBe(1)
    expect(progress).toEqual(['checking:1/1', 'uploading:1/1', 'verifying:1/1'])

    const second = await preparePrivateMedia({
      assets: [asset],
      previousManifest: first.manifest,
      ledger: first.nextLedger,
      store: fake.store,
      idFactory: () => 'not-used-because-the-id-is-stable',
      now: new Date('2026-09-06T01:00:00.000Z'),
    })
    expect(second.uploadedObjectKeys).toEqual([])
    expect(second.manifest).toEqual(first.manifest)
    expect(fake.puts).toBe(1)
  })

  test('fails before remote mutation when the storage budget would be exceeded', async () => {
    const fake = createStore()
    const existing = createPrivateMediaEntry(
      createPrivateMediaIdentity('demo', '2024-07-11-existing.jpg', 'photo'),
      {
        id: '8a2RgRY6H1QvlIlB3x9O4Q',
        version: 'c'.repeat(64),
        sha256: 'c'.repeat(64),
        bytes: historyMediaStorageBudgetBytes,
      },
    )
    const previousManifest: PrivateMediaManifest = {
      schemaVersion: privateMediaSchemaVersion,
      generatedAt: '2026-09-06T00:00:00.000Z',
      entries: [existing],
    }

    await expect(preparePrivateMedia({
      assets: [asset],
      previousManifest,
      store: fake.store,
      idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
    })).rejects.toThrow('storage budget exceeded')
    expect(fake.puts).toBe(0)
  })

  test('resumes the same object keys after an interrupted initial preparation', async () => {
    const initialId = '8a2RgRY6H1QvlIlB3x9O4Q'
    const journal: { manifest: PrivateMediaManifest | null } = { manifest: null }
    const uploadedObjects = new Map<string, PrivateMediaObjectMetadata>()
    let verificationTimedOut = false
    const interruptedStore = {
      head: async (key: string) => {
        expect(journal.manifest).not.toBeNull()
        if (verificationTimedOut) throw new Error('R2 read timed out')
        return uploadedObjects.get(key) ?? null
      },
      put: async ({ key, content, sha256 }: { key: string; content: Uint8Array; sha256: string }) => {
        uploadedObjects.set(key, { bytes: content.byteLength, sha256 })
        verificationTimedOut = true
      },
    }

    await expect(preparePrivateMedia({
      assets: [asset],
      store: interruptedStore,
      idFactory: () => initialId,
      onPlan: manifest => { journal.manifest = manifest },
    })).rejects.toThrow('R2 read timed out')

    expect(journal.manifest?.entries[0]?.id).toBe(initialId)

    let putsAfterRetry = 0
    const resumed = await preparePrivateMedia({
      assets: [asset],
      resumeManifest: journal.manifest,
      store: {
        head: async key => uploadedObjects.get(key) ?? null,
        put: async () => { putsAfterRetry++ },
      },
      idFactory: () => 'this-id-must-not-be-used',
    })

    expect(resumed.manifest.entries[0]?.id).toBe(initialId)
    expect(resumed.uploadedObjectKeys).toEqual([])
    expect(putsAfterRetry).toBe(0)
  })

  test('does not persist a resume plan during a dry run', async () => {
    const fake = createStore()
    let plansWritten = 0

    await preparePrivateMedia({
      assets: [asset],
      store: fake.store,
      idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
      dryRun: true,
      onPlan: () => { plansWritten++ },
    })

    expect(plansWritten).toBe(0)
    expect(fake.puts).toBe(0)
  })


})

test('reserves failed attempts durably before any R2 request and blocks exhausted retries', async () => {
  let ledger: PrivateMediaOperationLedger = { billingPeriod: '2026-12', classA: 899_999, classB: 0 }
  let requests = 0
  const run = () => preparePrivateMedia({
    assets: [asset], ledger, now: new Date('2026-12-11'),
    idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
    onPlan: (_manifest, reservation) => { ledger = reservation.ledger },
    store: {
      head: async () => { requests++; expect(ledger.classA).toBe(900_000); throw new Error('timeout') },
      put: async () => undefined,
    },
  })
  await expect(run()).rejects.toThrow('timeout')
  await expect(run()).rejects.toThrow('operation budget exceeded')
  expect(requests).toBe(1)
  expect(ledger.classB).toBe(2)
})

test('retains old and interrupted versions in storage projections across runs', async () => {
  const fake = createStore()
  const run = (sha256: string, inventory: { objectKey: string; bytes: number }[] = []) => preparePrivateMedia({
    assets: [{ ...asset, bytes: 4 * 1024 ** 3, sha256 }],
    inventory, store: fake.store, dryRun: true,
    idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
  })
  const first = await run('a'.repeat(64))
  const second = await run('b'.repeat(64), first.nextInventory)
  expect(second.projectedPeakBytes).toBe(8 * 1024 ** 3)
  await expect(run('c'.repeat(64), second.nextInventory)).rejects.toThrow('storage budget exceeded')
  expect(fake.puts).toBe(0)
})

test('includes resume-only objects even when the desired content has changed', async () => {
  const fake = createStore()
  const resume = await preparePrivateMedia({
    assets: [{ ...asset, bytes: historyMediaStorageBudgetBytes }],
    store: fake.store, dryRun: true, idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
  })
  await expect(preparePrivateMedia({
    assets: [{ ...asset, sha256: 'b'.repeat(64) }], resumeManifest: resume.manifest,
    store: fake.store, idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
  })).rejects.toThrow('storage budget exceeded')
})

test('does not contact R2 if persistence of the reservation fails', async () => {
  const head = vi.fn()
  await expect(preparePrivateMedia({
    assets: [asset], store: { head, put: vi.fn() }, idFactory: () => '8a2RgRY6H1QvlIlB3x9O4Q',
    onPlan: async () => { throw new Error('disk full') },
  })).rejects.toThrow('disk full')
  expect(head).not.toHaveBeenCalled()
})
