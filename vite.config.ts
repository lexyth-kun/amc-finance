import {partnerView,partnerWrite,type Snapshot} from './src/lib/sharing.ts'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vite'

interface UserRow {
  id: string
  email: string
  name: string
  password_hash: string
  salt: string
  partner_code: string
  shared_vault_id: string
  created_at: string
}

interface SessionRow {
  id: string
  user_id: string
  token_hash: string
  device_name: string
  user_agent: string
  created_at: string
  last_seen_at: string
}

interface VaultRow {
  id: string
  owner_user_id: string
  data_json: string
  version: number
  updated_at: string
  updated_by: string
}

interface LocalDB {
  users: UserRow[]
  sessions: SessionRow[]
  vaults: VaultRow[]
}

function amcLocalAccountDbPlugin(): Plugin {
  const dbDir = path.resolve(process.cwd(), '.data')
  const dbFile = path.join(dbDir, 'amc-accounts-db.json')

  const loadDb = (): LocalDB => {
    try {
      if (fs.existsSync(dbFile)) {
        return JSON.parse(fs.readFileSync(dbFile, 'utf-8')) as LocalDB
      }
    } catch {
      // reset if corrupted
    }
    return { users: [], sessions: [], vaults: [] }
  }

  const saveDb = (db: LocalDB) => {
    fs.mkdirSync(dbDir, { recursive: true })
    fs.writeFileSync(dbFile, JSON.stringify(db, null, 2), 'utf-8')
  }

  const sha256Hex = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
  const hashPassword = (pw: string, saltHex: string) =>
    crypto.pbkdf2Sync(pw, Buffer.from(saltHex, 'hex'), 100_000, 32, 'sha256').toString('hex')
  const makePartnerCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const bytes = crypto.randomBytes(6)
    let out = 'AMC-'
    for (let i = 0; i < 6; i++) out += chars[bytes[i] % chars.length]
    return out
  }
  const publicUser = (u: UserRow) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    partnerCode: u.partner_code,
    sharedVaultId: u.shared_vault_id,
    isPartnerLinked: u.shared_vault_id !== u.id,
    createdAt: u.created_at,
  })

  const readBody = (req: IncomingMessage): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () => {
        try {
          const raw = Buffer.concat(chunks).toString('utf-8')
          resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {})
        } catch (e) {
          reject(e)
        }
      })
      req.on('error', reject)
    })

  const sendJson = (res: ServerResponse, data: unknown, status = 200) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(data))
  }

  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = req.url ?? ''
    if (!rawUrl.startsWith('/api/')) return next()
    const pathname = rawUrl.split('?')[0].replace(/\/+$/, '')
    const method = req.method ?? 'GET'

    if (method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    if (pathname === '/api/health') {
      sendJson(res, { ok: true, configured: true, driver: 'local-server' })
      return
    }

    try {
      const db = loadDb()

      if (pathname === '/api/auth/register' && method === 'POST') {
        const body = await readBody(req)
        const email = String(body.email ?? '').trim().toLowerCase()
        const password = String(body.password ?? '')
        const name = String(body.name ?? '').trim() || email.split('@')[0] || 'Pengguna AMC'
        if (!email || !email.includes('@')) return sendJson(res, { error: 'Masukkan alamat email yang valid.' }, 400)
        if (password.length < 6) return sendJson(res, { error: 'Password minimal 6 karakter.' }, 400)
        if (db.users.some((u) => u.email === email)) {
          return sendJson(res, { error: 'Email ini sudah terdaftar. Silakan masuk (Login).' }, 409)
        }

        const now = new Date().toISOString()
        const userId = 'usr_' + crypto.randomBytes(10).toString('hex')
        const salt = crypto.randomBytes(16).toString('hex')
        const user: UserRow = {
          id: userId,
          email,
          name,
          password_hash: hashPassword(password, salt),
          salt,
          partner_code: makePartnerCode(),
          shared_vault_id: userId,
          created_at: now,
        }
        const vault: VaultRow = {
          id: userId,
          owner_user_id: userId,
          data_json: JSON.stringify(body.initialData ?? {}),
          version: 1,
          updated_at: now,
          updated_by: name,
        }
        const rawToken = 'amc_' + crypto.randomBytes(24).toString('hex')
        const session: SessionRow = {
          id: 'ses_' + crypto.randomBytes(8).toString('hex'),
          user_id: userId,
          token_hash: sha256Hex(rawToken),
          device_name: String(body.deviceName ?? 'Browser Web').slice(0, 80),
          user_agent: String(req.headers['user-agent'] ?? '').slice(0, 160),
          created_at: now,
          last_seen_at: now,
        }
        db.users.push(user)
        db.vaults.push(vault)
        db.sessions.push(session)
        saveDb(db)

        return sendJson(res, {
          token: rawToken,
          sessionId: session.id,
          driver: 'local-server',
          user: publicUser(user),
          vault: {
            id: vault.id,
            version: vault.version,
            updatedAt: vault.updated_at,
            updatedBy: vault.updated_by,
            data: JSON.parse(vault.data_json),
          },
        })
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readBody(req)
        const email = String(body.email ?? '').trim().toLowerCase()
        const password = String(body.password ?? '')
        const user = db.users.find((u) => u.email === email)
        if (!user || hashPassword(password, user.salt) !== user.password_hash) {
          return sendJson(res, { error: 'Email atau password salah.' }, 401)
        }

        const now = new Date().toISOString()
        const rawToken = 'amc_' + crypto.randomBytes(24).toString('hex')
        const session: SessionRow = {
          id: 'ses_' + crypto.randomBytes(8).toString('hex'),
          user_id: user.id,
          token_hash: sha256Hex(rawToken),
          device_name: String(body.deviceName ?? 'Browser Web').slice(0, 80),
          user_agent: String(req.headers['user-agent'] ?? '').slice(0, 160),
          created_at: now,
          last_seen_at: now,
        }
        db.sessions.push(session)

        let vault = db.vaults.find((v) => v.id === user.shared_vault_id)
        if (!vault) {
          vault = {
            id: user.shared_vault_id,
            owner_user_id: user.id,
            data_json: '{}',
            version: 1,
            updated_at: now,
            updated_by: user.name,
          }
          db.vaults.push(vault)
        }
        saveDb(db)

        return sendJson(res, {
          token: rawToken,
          sessionId: session.id,
          driver: 'local-server',
          user: publicUser(user),
          vault: {
            id: vault.id,
            version: vault.version,
            updatedAt: vault.updated_at,
            updatedBy: vault.updated_by,
            data: vault.id===user.id ? JSON.parse(vault.data_json) : partnerView(JSON.parse(vault.data_json)),
          },
        })
      }

      // Auth middleware
      const authHeader = String(req.headers.authorization ?? '')
      const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
      const th = rawToken ? sha256Hex(rawToken) : ''
      const sess = th ? db.sessions.find((s) => s.token_hash === th) : undefined
      const user = sess ? db.users.find((u) => u.id === sess.user_id) : undefined
      if (!sess || !user) {
        return sendJson(res, { error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' }, 401)
      }
      sess.last_seen_at = new Date().toISOString()

      if (pathname === '/api/auth/logout' && method === 'POST') {
        db.sessions = db.sessions.filter((s) => s.id !== sess.id)
        saveDb(db)
        return sendJson(res, { ok: true })
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        saveDb(db)
        const vault = db.vaults.find((v) => v.id === user.shared_vault_id)
        return sendJson(res, {
          driver: 'local-server',
          sessionId: sess.id,
          user: publicUser(user),
          vaultMeta: vault
            ? { id: vault.id, version: vault.version, updatedAt: vault.updated_at, updatedBy: vault.updated_by }
            : null,
        })
      }

      if (pathname === '/api/sync' && method === 'GET') {
        saveDb(db)
        const vault = db.vaults.find((v) => v.id === user.shared_vault_id)
        return sendJson(res, {
          vault: vault
            ? {
                id: vault.id,
                version: vault.version,
                updatedAt: vault.updated_at,
                updatedBy: vault.updated_by,
                data: vault.id===user.id ? JSON.parse(vault.data_json) : partnerView(JSON.parse(vault.data_json)),
              }
            : { id: user.shared_vault_id, version: 0, updatedAt: new Date().toISOString(), updatedBy: user.name, data: {} },
        })
      }

      if (pathname === '/api/sync' && method === 'PUT') {
        const body = await readBody(req)
        if (!body.data || typeof body.data !== 'object') {
          return sendJson(res, { error: 'Payload data sinkronisasi tidak valid.' }, 400)
        }
        const now = new Date().toISOString()
        let vault = db.vaults.find((v) => v.id === user.shared_vault_id)
        if (!vault) {
          vault = {
            id: user.shared_vault_id,
            owner_user_id: user.id,
            data_json: JSON.stringify(body.data),
            version: 1,
            updated_at: now,
            updated_by: user.name,
          }
          db.vaults.push(vault)
        } else {
          const before=JSON.parse(vault.data_json) as Snapshot
          const incoming=body.data as Snapshot
          const linked=user.id!==vault.id
          if ((body.vaultId && body.vaultId!==vault.id)||linked!==(incoming.space?.id==='shared'))return sendJson(res,{error:'Ruang berubah. Masuk kembali.'},426)
          if (body.baseVersion!==vault.version) return sendJson(res,{vault:{id:vault.id,version:vault.version,data:linked?partnerView(before):before}},409)
          vault.data_json = JSON.stringify(linked?partnerWrite(before,incoming):{...incoming,sharedPersonal:before.sharedPersonal,partnerCursor:before.partnerCursor})
          vault.version += 1
          vault.updated_at = now
          vault.updated_by = user.name
        }
        saveDb(db)
        return sendJson(res, {
          ok: true,
          vaultMeta: {
            id: vault.id,
            version: vault.version,
            updatedAt: vault.updated_at,
            updatedBy: vault.updated_by,
          },
        })
      }

      if (pathname === '/api/sessions' && method === 'GET') {
        saveDb(db)
        const all = db.sessions
          .filter((s) => s.user_id === user.id)
          .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))
        return sendJson(res, {
          sessions: all.map((s) => ({
            id: s.id,
            deviceName: s.device_name,
            userAgent: s.user_agent,
            createdAt: s.created_at,
            lastSeenAt: s.last_seen_at,
            current: s.id === sess.id,
          })),
        })
      }

      if (pathname.startsWith('/api/sessions/') && method === 'DELETE') {
        const targetId = pathname.slice('/api/sessions/'.length)
        db.sessions = db.sessions.filter((s) => !(s.id === targetId && s.user_id === user.id))
        saveDb(db)
        return sendJson(res, { ok: true })
      }

      if (pathname === '/api/partner/join' && method === 'POST') {
        const body = await readBody(req)
        const code = String(body.partnerCode ?? '').trim().toUpperCase()
        const partner = db.users.find((u) => u.partner_code === code)
        if (!partner) return sendJson(res, { error: 'Kode Pasangan tidak ditemukan.' }, 404)
        if (partner.id === user.id) return sendJson(res, { error: 'Tidak dapat menghubungkan ke kode akun sendiri.' }, 400)
        if(partner.id!==partner.shared_vault_id)return sendJson(res,{error:'Gunakan kode pemilik ruang.'},400)
        const current=db.vaults.find(v=>v.id===partner.id)
        if(current){
          const data=JSON.parse(current.data_json) as Snapshot
          if(!data.spaces?.some(b=>b.id==='shared')){
            current.data_json=JSON.stringify(partnerWrite(data,{}))
            current.version++
          }
        }
        user.shared_vault_id = partner.shared_vault_id
        saveDb(db)
        const vault = db.vaults.find((v) => v.id === partner.shared_vault_id)
        return sendJson(res, {
          ok: true,
          partnerName: partner.name,
          user: publicUser(user),
          vault: vault
            ? {
                id: vault.id,
                version: vault.version,
                updatedAt: vault.updated_at,
                updatedBy: vault.updated_by,
                data: vault.id===user.id ? JSON.parse(vault.data_json) : partnerView(JSON.parse(vault.data_json)),
              }
            : null,
        })
      }

      if (pathname === '/api/partner/leave' && method === 'POST') {
        user.shared_vault_id = user.id
        saveDb(db)
        const vault = db.vaults.find((v) => v.id === user.id)
        return sendJson(res, {
          ok: true,
          user: publicUser(user),
          vault: vault
            ? {
                id: vault.id,
                version: vault.version,
                updatedAt: vault.updated_at,
                updatedBy: vault.updated_by,
                data: vault.id===user.id ? JSON.parse(vault.data_json) : partnerView(JSON.parse(vault.data_json)),
              }
            : null,
        })
      }

      return sendJson(res, { error: 'Endpoint tidak ditemukan.' }, 404)
    } catch (e) {
      return sendJson(res, { error: e instanceof Error ? e.message : 'Server error' }, 500)
    }
  }

  return {
    name: 'amc-local-account-db',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next)
      })
    },
  }
}

export default defineConfig({
  optimizeDeps: {
    include: ['tesseract.js'],
  },
  plugins: [
    amcLocalAccountDbPlugin(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'mascot-head.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
      manifest: {
        name: 'AMC — Money Manager',
        short_name: 'AMC',
        description: 'Kartu, tagihan, anggaran, dan kekayaan bersih dalam satu aplikasi.',
        theme_color: '#38bdf8',
        background_color: '#f3faff',
        display: 'standalone',
        start_url: '/overview',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico}', 'bank-logos/*.webp'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /\/card-art\/.*\.webp(\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'amc-official-cards-v2',
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /\/bank-logos\/.*\.webp(\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'amc-bank-logos-v1',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /\/api\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
})
