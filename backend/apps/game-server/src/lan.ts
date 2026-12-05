import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'

function ipv4Number(address: string): number {
  return address.split('.').reduce((number, octet) => (number << 8) | Number(octet), 0)
}

function privateAddress(address: string): boolean {
  if (!isIPv4(address)) return false
  const value = ipv4Number(address)
  return (value >>> 24) === 10 || (value >>> 20) === 0xac1 || (value >>> 16) === 0xc0a8
}

export function lanInterface(preferred?: string) {
  const adapters = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    (addresses ?? []).filter(entry => entry.family === 'IPv4' && !entry.internal && privateAddress(entry.address))
      .map(entry => ({name, address: entry.address, netmask: entry.netmask})))
  const selected = preferred ? adapters.find(entry => entry.address === preferred)
    : adapters.find(entry => /wi-?fi|wireless|wlan/i.test(entry.name)) ?? adapters[0]
  if (!selected) throw new Error('Không tìm được IPv4 nội bộ. Hãy kết nối Wi-Fi hoặc đặt CARO_LAN_IP.')
  const mask = ipv4Number(selected.netmask)
  const subnet = ipv4Number(selected.address) & mask
  return {
    address: selected.address,
    allowsPeer: (address: string) => isIPv4(address) && (ipv4Number(address) & mask) === subnet,
  }
}
