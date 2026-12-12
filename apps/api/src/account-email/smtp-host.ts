import { resolve4 } from 'node:dns/promises'
import { domainToASCII } from 'node:url'
import { isPublicIpv4 } from '../infra/outbound-http.js'

function ipv4Parts(address: string): number[] | undefined {
  const parts = address.split('.').map(Number)
  return parts.length === 4 && parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255)
    ? parts
    : undefined
}

/** Historical SMTP name; the shared IPv4 public-address rule is authoritative. */
export function isPublicSmtpIpv4(address: string): boolean {
  return ipv4Parts(address) !== undefined && isPublicIpv4(address)
}

export function normalizeSmtpHostname(host: string): string {
  if (host !== host.trim() || host.length === 0 || /[:/@\\\s]/u.test(host) || host.includes('[') || host.includes(']'))
    throw new Error('ADMIN_EMAIL_SETTINGS_INVALID')
  const ascii = domainToASCII(host.replace(/\.$/, '')).toLowerCase()
  if (
    !ascii ||
    ascii.length > 253 ||
    ascii.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  ) {
    throw new Error('ADMIN_EMAIL_SETTINGS_INVALID')
  }
  return ascii
}

/** Resolve and pin public IPv4 before SMTP connects; private relays require an exact host:port allow entry. */
export async function resolveSmtpHost(
  host: string,
  port: number,
  options: {
    lookup?: (hostname: string) => Promise<string[]>
    allowedPrivateHosts?: string
  } = {},
): Promise<{ host: string; tlsServername: string }> {
  const hostname = normalizeSmtpHostname(host)
  const allowed = new Set(
    (options.allowedPrivateHosts ?? process.env.SMTP_ALLOWED_HOSTS ?? '')
      .split(',')
      .map(value => value.trim().toLowerCase())
      .filter(Boolean),
  )
  const privateAllowed = allowed.has(`${hostname}:${port}`)
  const addresses = await (options.lookup ?? (name => resolve4(name)))(hostname)
  if (
    addresses.length === 0 ||
    addresses.some(address => !ipv4Parts(address) || (!isPublicSmtpIpv4(address) && !privateAllowed))
  ) {
    throw new Error('ADMIN_EMAIL_SETTINGS_INVALID')
  }
  return { host: addresses[0]!, tlsServername: hostname }
}
