import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { betaOrigin } from './betaOrigin.js'

export const onPhone = Capacitor.getPlatform() === 'ios'
export const betaServerKey = 'ditty.beta-server'

function phoneRequest(path, options = {}) {
  return CapacitorHttp.request({
    method: options.method ?? 'GET',
    url: betaOrigin(localStorage.getItem(betaServerKey)) + path,
    data: options.data,
    headers: options.headers,
    responseType: options.responseType,
    connectTimeout: 5000,
    readTimeout: 45000,
  })
}

export async function requestJson(path, { body, signal } = {}) {
  const headers = body && { 'Content-Type': 'application/json' }
  const method = body ? 'POST' : 'GET'
  if (onPhone) {
    const result = await phoneRequest(path, { method, data: body, headers, responseType: 'text' })
    if (result.status === 400) throw new Error(result.data)
    if (result.status !== 200) throw new Error('The singing engine could not complete the request.')
    return typeof result.data === 'string' ? JSON.parse(result.data) : result.data
  }
  const result = await fetch(path, { method, headers, body: body && JSON.stringify(body), signal })
  if (result.status === 400) throw new Error(await result.text())
  if (!result.ok) throw new Error('The singing engine could not complete the request.')
  return result.json()
}

export async function previewSource(song) {
  const path = '/api/preview/' + encodeURIComponent(song)
  if (!onPhone) return path
  const response = await phoneRequest(path, { responseType: 'arraybuffer' })
  if (response.status !== 200) throw new Error('Could not load this tune.')
  return 'data:audio/wav;base64,' + response.data
}

export async function shareVideo(blob, extension) {
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const path = `davids-ditty-${Date.now()}.${extension}`
  const { uri } = await Filesystem.writeFile({ path, data, directory: Directory.Cache })
  try {
    await Share.share({ files: [uri] })
  } finally {
    await Filesystem.deleteFile({ path, directory: Directory.Cache })
  }
}
