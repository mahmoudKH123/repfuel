import { describe, expect, it } from 'vitest'
import { b64url, encrypt, okSubscription, unb64url, vapidAuth } from './webpush.js'

const enc = new TextEncoder()

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** The phone's side (RFC 8291): decrypts a body made by encrypt(). */
async function decrypt(body, ua, auth) {
  const salt = body.slice(0, 16)
  const idlen = body[20]
  const asPublic = body.slice(21, 21 + idlen)
  const sealed = body.slice(21 + idlen)
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey))
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256))
  const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic])
  const ikm = await hkdf(auth, shared, info, 32)
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, sealed))
  expect(plain[plain.length - 1]).toBe(2)
  return new TextDecoder().decode(plain.slice(0, -1))
}

describe('web push', () => {
  it('encrypts so the phone can read it', async () => {
    const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const auth = crypto.getRandomValues(new Uint8Array(16))
    const p256dh = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)))
    const msg = JSON.stringify({ title: 'Rest over', body: 'Go: Bench Press · set 3 of 4' })
    const body = await encrypt(msg, p256dh, b64url(auth))
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096)
    expect(body[20]).toBe(65)
    expect(await decrypt(body, ua, auth)).toBe(msg)
  })

  it('signs a VAPID token the push service can check', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
    const pub = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
    const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
    const header = await vapidAuth('https://web.push.apple.com/abc', pub, d, 'https://example.com/')
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)
    expect(k).toBe(pub)
    const [h, c, s] = token.split('.')
    const claims = JSON.parse(new TextDecoder().decode(unb64url(c)))
    expect(claims.aud).toBe('https://web.push.apple.com')
    expect(claims.sub).toBe('https://example.com/')
    expect(claims.exp).toBeGreaterThan(Date.now() / 1000)
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, unb64url(s), enc.encode(`${h}.${c}`))).toBe(true)
  })

  it('only posts to real push services', () => {
    const keys = { p256dh: 'x', auth: 'y' }
    expect(okSubscription({ endpoint: 'https://web.push.apple.com/QH', keys })).toBe(true)
    expect(okSubscription({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys })).toBe(true)
    expect(okSubscription({ endpoint: 'https://evil.example.com/web.push.apple.com', keys })).toBe(false)
    expect(okSubscription({ endpoint: 'http://web.push.apple.com/QH', keys })).toBe(false)
    expect(okSubscription({ endpoint: 'https://web.push.apple.com/QH' })).toBe(false)
  })
})
