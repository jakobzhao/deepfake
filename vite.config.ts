import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const examplesDir = path.resolve(__dirname, 'public/examples')
const manifestPath = path.join(examplesDir, 'manifest.json')

async function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function readManifest() {
  try {
    const raw = await fs.readFile(manifestPath, 'utf8')
    return JSON.parse(raw) as unknown[]
  } catch {
    return []
  }
}

async function writeManifest(records: unknown[]) {
  await fs.mkdir(examplesDir, { recursive: true })
  await fs.writeFile(manifestPath, JSON.stringify(records, null, 2))
}

export default defineConfig({
  base: "/deepfake/",
  plugins: [
    {
      name: 'deepfake-local-examples-api',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith('/api/examples')) return next()

          try {
            if (req.method === 'GET' && req.url === '/api/examples') {
              const records = await readManifest()
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify(records))
              return
            }

            if (req.method === 'POST' && req.url === '/api/examples') {
              const record = JSON.parse(await readBody(req)) as {
                id: string
                imageDataUrl: string
                [key: string]: unknown
              }
              if (!/^[a-zA-Z0-9_-]+$/.test(record.id)) {
                res.statusCode = 400
                res.end('invalid id')
                return
              }

              const match = record.imageDataUrl.match(/^data:image\/png;base64,(.+)$/)
              if (!match) {
                res.statusCode = 400
                res.end('expected png data url')
                return
              }

              await fs.mkdir(examplesDir, { recursive: true })
              await fs.writeFile(path.join(examplesDir, `${record.id}.png`), Buffer.from(match[1], 'base64'))

              const saved = {
                ...record,
                imageDataUrl: undefined,
                imageUrl: `/deepfake/examples/${record.id}.png`,
              }
              const records = (await readManifest()).filter((item) => {
                return typeof item === 'object' && item !== null && (item as { id?: string }).id !== record.id
              })
              await writeManifest([saved, ...records])
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify(saved))
              return
            }

            if (req.method === 'DELETE' && req.url.startsWith('/api/examples/')) {
              const id = decodeURIComponent(req.url.slice('/api/examples/'.length))
              if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
                res.statusCode = 400
                res.end('invalid id')
                return
              }
              const records = (await readManifest()).filter((item) => {
                return typeof item === 'object' && item !== null && (item as { id?: string }).id !== id
              })
              await writeManifest(records)
              await fs.rm(path.join(examplesDir, `${id}.png`), { force: true })
              res.statusCode = 204
              res.end()
              return
            }

            res.statusCode = 404
            res.end('not found')
          } catch (err) {
            server.config.logger.error(String(err))
            res.statusCode = 500
            res.end('examples api failed')
          }
        })
      },
    },
    react(),
    tailwindcss(),
  ],
})
