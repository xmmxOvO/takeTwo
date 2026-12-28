// 仅使用运营者本地提供的授权音频。服务放在 HTTPS 反向代理后。
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { createReadStream, createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const run = promisify(execFile)
const { LICENSED_MUX_TOKEN: token, AUDIO_DIR: root } = process.env
if (!root || !token || token.length < 32) throw Error('Set AUDIO_DIR and LICENSED_MUX_TOKEN')
createServer(async (req, res) => {
  const seconds = req.url === '/4' ? 4 : req.url === '/15' ? 15 : 0
  if (!seconds || req.method !== 'POST' || req.headers.authorization !== 'Bearer ' + token) {
    res.writeHead(403).end()
    return
  }
  const dir = await mkdtemp(join(tmpdir(), 'duet-'))
  try {
    const input = join(dir, 'video.mp4'),
      audio = join(root, seconds + '.m4a'),
      out = join(dir, 'out.mp4')
    const { stdout } = await run(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audio],
      { timeout: 5000 },
    )
    if (!(Math.abs(Number(stdout) - seconds) < 0.12)) throw Error()
    let size = 0
    await pipeline(
      req,
      async function* (source) {
        for await (const chunk of source) {
          size += chunk.length
          if (size > 104857600) throw Error()
          yield chunk
        }
      },
      createWriteStream(input),
    )
    await run(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-y',
        '-protocol_whitelist',
        'file',
        '-f',
        'mov',
        '-i',
        input,
        '-i',
        audio,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-t',
        String(seconds),
        '-movflags',
        '+faststart',
        out,
      ],
      { timeout: 45000 },
    )
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': (await stat(out)).size })
    await pipeline(createReadStream(out), res)
  } catch {
    if (!res.headersSent) res.writeHead(422).end()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}).listen(Number(process.env.PORT || 9088), '127.0.0.1')
