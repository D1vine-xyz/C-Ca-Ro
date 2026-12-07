export function WifiLink({ href }: { href: string }) {
  return <a className="bar-link bar-wifi" href={href}>
    <span className="wifi-icon" aria-hidden="true" />
    Chơi qua Wi-Fi
  </a>
}
