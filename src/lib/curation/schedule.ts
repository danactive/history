import fs from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { constants } from 'node:fs'
import { inventory } from './sources'

export function nextScanTime(now: number, minute = 15) {
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) throw new Error('Minute must be between 0 and 59')
  const next = new Date(now)
  next.setMinutes(minute, 0, 0)
  if (next.getTime() <= now) next.setHours(next.getHours() + 1)
  return next.getTime()
}

export async function validateScheduleRoot(root: string) {
  root = resolve(root)
  const sources = await inventory(root)
  if (sources.errors.length) throw new Error(sources.errors.join('\n'))
  const directory = join(root, '.history', 'curation')
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  await fs.access(directory, constants.W_OK)
  return root
}

function waitUntil(time: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) { resolve(); return }
    const finish = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, Math.max(0, time - Date.now()))
    signal.addEventListener('abort', finish, { once: true })
  })
}

/** Run once on startup, then hourly; delayed timers never replay a backlog. */
export async function scheduleScans(scan: () => Promise<unknown>, options: {
  signal: AbortSignal;
  minute?: number;
  onError: (error: unknown) => void;
}) {
  const { signal, minute = 15, onError } = options
  nextScanTime(Date.now(), minute)
  while (!signal.aborted) {
    try { await scan() } catch (error) { onError(error) }
    if (signal.aborted) break
    // Calculate from completion so long scans and sleep cannot accumulate jobs.
    await waitUntil(nextScanTime(Date.now(), minute), signal)
  }
}
