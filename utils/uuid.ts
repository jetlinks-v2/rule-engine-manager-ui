/** 局域网 HTTP 页面无法使用 crypto.randomUUID，getRandomValues 仍可生成 UUID v4。 */
export function createUuid(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40 // UUID v4
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // 标准 UUID 变体
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
