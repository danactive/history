// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { collectDisplayDerivatives } from './prepare-media'

test('prepares JPEG posters for video items without reading video bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'history-posters-'))
  const originalDirectory = process.cwd()
  const files = {
    'public/galleries/demo/gallery.xml': '<gallery><album><album_name>sample</album_name></album></gallery>',
    'public/galleries/demo/sample.xml': '<album><item><type>video</type><filename>2012-fireplace.mp4</filename></item></album>',
    'public/galleries/demo/media/photos/2012/2012-fireplace.jpg': 'photo poster',
    'public/galleries/demo/media/thumbs/2012/2012-fireplace.jpg': 'thumb poster',
  }
  try {
    for (const [filename, content] of Object.entries(files)) {
      await mkdir(dirname(join(root, filename)), { recursive: true })
      await writeFile(join(root, filename), content)
    }
    process.chdir(root)
    const assets = await collectDisplayDerivatives()
    expect(assets.map(({ filename, variant }) => ({ filename, variant }))).toEqual([
      { filename: '2012-fireplace.mp4', variant: 'photo' },
      { filename: '2012-fireplace.mp4', variant: 'thumb' },
    ])
    expect(assets.map(asset => asset.bytes)).toEqual([12, 12])
  } finally {
    process.chdir(originalDirectory)
    await rm(root, { recursive: true, force: true })
  }
})
