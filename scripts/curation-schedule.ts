import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { runScan, scanStatus } from '../src/lib/curation/engine'
import { nextScanTime, scheduleScans, validateScheduleRoot } from '../src/lib/curation/schedule'

const { values } = parseArgs({ options: { root: { type: 'string' }, minute: { type: 'string' } } })
const minute = Number(values.minute ?? 15)
nextScanTime(Date.now(), minute)
const controller = new AbortController()
const stop = () => {
  console.log('Stopping scheduler after the current scan finishes.')
  controller.abort()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
try {
  const root = await validateScheduleRoot(resolve(values.root ?? process.cwd()))
  console.log(`Curation scheduler running in Node.js; hourly at minute ${minute}. Press Ctrl+C to stop.`)
  await scheduleScans(async () => {
    console.log(JSON.stringify(await runScan(root, 'scheduled')))
    const status = await scanStatus(root)
    if (status.state === 'incomplete' || status.state === 'failed') console.error(status.errors.join('\n'))
  }, { minute, signal: controller.signal, onError: error => console.error('Scheduled scan failed:', error) })
} finally {
  process.off('SIGINT', stop)
  process.off('SIGTERM', stop)
}
