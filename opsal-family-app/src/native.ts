import { NOTIFICATION_CHANNELS } from '../shared/notifications.ts'

type CapWindow = Window & {
  Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }
}

function isNativeAndroid(): boolean {
  const cap = (window as CapWindow).Capacitor
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android')
}

export async function registerNativePush(owner: 'bruce' | 'summer'): Promise<void> {
  if (!isNativeAndroid()) return
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications')
    const permission = await PushNotifications.requestPermissions()
    if (permission.receive !== 'granted') return
    for (const channel of Object.values(NOTIFICATION_CHANNELS)) {
      await PushNotifications.createChannel({
        id: channel.id,
        name: channel.name,
        description: channel.description,
        importance: channel.importance === 'high' ? 5 : channel.importance === 'low' ? 2 : 3,
        visibility: 0,
        vibration: channel.vibration,
      })
    }
    await PushNotifications.register()
    PushNotifications.addListener('registration', (token) => {
      void fetch('/api/devices', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner,
          platform: 'android',
          pushToken: token.value,
          enabledChannels: Object.keys(NOTIFICATION_CHANNELS),
        }),
      })
    })
    PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
      const link = String(event.notification.data?.deepLink ?? '')
      if (link.startsWith('opsalfamily://')) {
        window.location.hash = link.replace('opsalfamily://', '')
      }
    })
  } catch {
    // Web and missing native plugins should no-op.
  }
}

export function readDeepLink(): string {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash) return hash
  const url = new URL(window.location.href)
  return url.searchParams.get('deepLink') ?? ''
}
