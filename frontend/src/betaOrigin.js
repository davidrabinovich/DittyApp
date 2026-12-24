export function betaOrigin(value) {
  const match = /^(?:http:\/\/)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::5192)?\/?$/.exec(value?.trim() ?? '')
  if (!match) throw new Error('Set the beta server to the Windows PC’s private IPv4 address on port 5192.')
  const [a, b, c, d] = match.slice(1).map(Number)
  const privateAddress = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  if (!privateAddress || Math.max(a, b, c, d) > 255) {
    throw new Error('The beta server must use a private Wi-Fi address.')
  }
  return `http://${a}.${b}.${c}.${d}:5192`
}
