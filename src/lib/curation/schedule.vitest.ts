// @vitest-environment node
import fs from 'node:fs/promises'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { afterEach, expect, test, vi } from 'vitest'
import { nextScanTime, scheduleScans, validateScheduleRoot } from './schedule'
import { curationFixture, fixtureGallery, fixtureItem } from './fixtures'
import { runScan, scanStatus } from './engine'
import { generatedGalleries } from '../../types/generated'

afterEach(() => vi.useRealTimers())

test('validates the configured minute and schedules the next hourly slot', () => {
  const now = new Date(2026, 9, 10, 10, 20).getTime()
  expect(nextScanTime(now)).toBe(new Date(2026, 9, 10, 11, 15).getTime())
  expect(nextScanTime(now, 30)).toBe(new Date(2026, 9, 10, 10, 30).getTime())
  expect(nextScanTime(new Date(2026, 9, 10, 23, 30).getTime(), 30))
    .toBe(new Date(2026, 9, 11, 0, 30).getTime())
  for (const minute of [-1, 60, 1.5, NaN]) expect(() => nextScanTime(now, minute)).toThrow()
})

test('runs immediately and hourly, then stops without leaving a timer', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 10, 10, 20))
  const controller = new AbortController()
  const scan = vi.fn().mockResolvedValue(undefined)
  const running = scheduleScans(scan, { signal: controller.signal, minute: 30, onError: vi.fn() })
  await vi.advanceTimersByTimeAsync(0)
  expect(scan).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(10 * 60000)
  expect(scan).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(60 * 60000)
  expect(scan).toHaveBeenCalledTimes(3)
  controller.abort()
  await running
  expect(vi.getTimerCount()).toBe(0)
})

test('coalesces delayed timers into one scan and never overlaps a long scan', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 10, 10, 20))
  const controller = new AbortController()
  let finishScan!: () => void
  const scan = vi.fn().mockResolvedValueOnce(undefined).mockImplementationOnce(() => new Promise<void>(resolve => { finishScan = resolve }))
  const running = scheduleScans(scan, { signal: controller.signal, onError: vi.fn() })
  await vi.advanceTimersByTimeAsync(0)
  // Advancing the wall clock without executing timers simulates a suspended process.
  vi.setSystemTime(new Date(2026, 9, 11, 10, 20))
  await vi.advanceTimersToNextTimerAsync()
  expect(scan).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(3 * 3600000)
  expect(scan).toHaveBeenCalledTimes(2)
  controller.abort()
  finishScan()
  await running
  expect(vi.getTimerCount()).toBe(0)
})

test('reports scan failures and retries at the next scheduled time', async () => {
  vi.useFakeTimers()
  const controller = new AbortController()
  const error = new Error('Temporary source failure')
  const onError = vi.fn()
  const scan = vi.fn().mockRejectedValueOnce(error).mockImplementationOnce(async () => controller.abort())
  const running = scheduleScans(scan, { signal: controller.signal, onError })
  await vi.advanceTimersByTimeAsync(0)
  expect(onError).toHaveBeenCalledWith(error)
  await vi.advanceTimersToNextTimerAsync()
  await running
  expect(scan).toHaveBeenCalledTimes(2)
})

test('validates fixture setup and performs full then incremental scans on restart without changing XML', async () => {
  const root = await curationFixture()
  try {
    await expect(validateScheduleRoot(root)).rejects.toThrow()
    for (const gallery of generatedGalleries) await fixtureGallery(root, gallery, { sample: fixtureItem('1') })
    expect(await validateScheduleRoot(root)).toBe(root)
    const source = join(root, 'public/galleries', generatedGalleries[0], 'sample.xml')
    const before = await fs.readFile(source, 'utf8')
    for (const mode of ['full', 'incremental']) {
      const controller = new AbortController()
      await scheduleScans(async () => {
        await runScan(root, 'scheduled')
        controller.abort()
      }, { signal: controller.signal, onError: error => { throw error } })
      expect(await scanStatus(root)).toMatchObject({ state: 'complete', mode })
    }
    expect(await fs.readFile(source, 'utf8')).toBe(before)
    expect((await fs.readdir(join(root, '.history/curation'))).some(name => name.endsWith('.plist'))).toBe(false)
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('the standalone Node.js command runs a fixture scan and exits on SIGTERM', async () => {
  const root = await curationFixture()
  try {
    for (const gallery of generatedGalleries) await fixtureGallery(root, gallery, { sample: fixtureItem('1') })
    const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/curation-schedule.ts', '--root', root], {
      cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    let errors = ''
    const timeout = setTimeout(() => child.kill('SIGKILL'), 8000)
    try {
      child.stdout.on('data', (data) => {
        output += String(data)
        if (String(data).includes('"runId"')) child.kill('SIGTERM')
      })
      child.stderr.on('data', data => { errors += String(data) })
      const code = await new Promise<number | null>((resolve, reject) => {
        child.once('error', reject)
        child.once('exit', resolve)
      })
      expect(errors).toBe('')
      expect(code).toBe(0)
      expect(output).toContain('Stopping scheduler after the current scan finishes.')
      expect(await scanStatus(root)).toMatchObject({ state: 'complete', mode: 'full' })
    } finally { clearTimeout(timeout) }
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}, 10000)
