import { useEffect, useRef, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { io } from 'socket.io-client'
import type { ManagerOptions, Socket, SocketOptions } from 'socket.io-client'
import { applyCommand, replay } from '@caro/game-core'
import type { GameState } from '@caro/game-core'
import { networkStatsSchema, onlineAckSchema, onlineSyncSchema } from '@caro/shared-types/online'
import type { NetworkStats, OnlineCommand, OnlineSync, RoomSnapshot, ToClientEvents, ToServerEvents } from '@caro/shared-types/online'
import { loadIdentity, nativeApp } from './mobile-server'

type Link = Socket<ToClientEvents, ToServerEvents>
type Status = 'connecting' | 'connected' | 'reconnecting' | 'unavailable'
const timeout = 3000
interface State { sync: OnlineSync; received: number; game: GameState | null }

const errors: Record<string, string> = {
  'invalid-input': 'Thông tin chưa hợp lệ.', capacity: 'Máy chủ đã đủ chỗ.',
  'room-missing': 'Không tìm thấy phòng.', 'bad-password': 'Mật khẩu phòng chưa đúng.',
  'room-full': 'Phòng đã đủ hai người.', 'host-offline': 'Chủ phòng đang mất kết nối.',
  'spectators-disabled': 'Phòng này không mở cho khán giả.', 'spectators-full': 'Đã đủ khán giả.',
  'rematch-unavailable': 'Lời mời tái đấu không còn hiệu lực.',
  'rating-pending': 'Đang lưu điểm ván trước. Hãy thử lại sau vài giây.',
  'already-in-room': 'Hãy rời phòng hiện tại trước.', 'queue-unavailable': 'Hàng đợi đang gián đoạn.',
  'not-in-room': 'Bạn đã chuyển phòng.', 'resign-required': 'Ván đã bắt đầu. Hãy xác nhận đầu hàng nếu muốn rời phòng.',
  'wrong-turn': 'Chưa đến lượt bạn.', 'sequence-gap': 'Đã đồng bộ lại. Hãy thử lại nước đi.',
  'stale-position': 'Bàn cờ vừa thay đổi. Hãy chọn lại nước đi.',
  occupied: 'Ô này đã có quân.', 'out-of-bounds': 'Ô này không thuộc bàn cờ.',
  paused: 'Ván đang chờ kết nối lại.', waiting: 'Chờ người thứ hai vào phòng.', finished: 'Ván đã kết thúc.',
  'guess-spectator': 'Chỉ khán giả được dự đoán.', 'guess-locked': 'Bạn đã đoán cho lượt này.',
  'guess-no-placement': 'Hãy chờ lượt đặt quân.',
  'chat-rate': 'Chờ một giây giữa hai tin nhắn.', 'rate-limit': 'Thao tác quá nhanh. Hãy thử lại.',
  busy: 'Máy chủ đang xử lý thao tác trước.',
}

function project(room: RoomSnapshot | null, previous: State | null): GameState | null {
  if (!room) return null
  const old = previous?.sync.room
  const count = old?.record.commands.length ?? 0
  if (old?.roomId !== room.roomId || old.record.startedAt !== room.record.startedAt
      || !previous?.game || count > room.record.commands.length) return replay(room.record)
  let game = previous.game
  for (const command of room.record.commands.slice(count)) {
    const next = applyCommand(game, command)
    if (!next.ok) throw new Error('Snapshot and move history diverged')
    game = next.state
  }
  return game
}

export function useOnline(origin: string | null, onSessionExpired: () => void) {
  const [state, setState] = useState<State | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [stats, setStats] = useState<(NetworkStats & { rtt: number; transport: string }) | null>(null)
  const [turnVersion, setTurnVersion] = useState(0)
  const [socialVersion, setSocialVersion] = useState(0)
  const [retry, setRetry] = useState(0)
  const snapshot = useRef<State | null>(null)
  const link = useRef<Link | null>(null)
  const pending = useRef(false)
  const synchronized = useRef(false)
  const requestSync = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (nativeApp && !origin) {
      setStatus('unavailable')
      return
    }
    const controller = new AbortController()
    let activeLink: Link | null = null
    let foreground = true
    let bootstrapping = true
    let resyncing = false
    let refreshQueued = false
    let syncVersion = 0
    synchronized.current = false
    setStatus('connecting')

    function refresh(): void {
      if (controller.signal.aborted || !foreground || !navigator.onLine) return
      if (resyncing) { refreshQueued = true; return }
      const socket = activeLink
      if (!socket) {
        if (!bootstrapping) setRetry(value => value + 1)
        return
      }
      synchronized.current = false
      setStatus('reconnecting')
      if (!socket.connected) {
        socket.connect()
        return
      }
      resyncing = true
      const before = syncVersion
      void socket.timeout(timeout).emitWithAck('caro:resync').then(() => {
        if (syncVersion === before) throw new Error('No current snapshot received')
      }).catch(() => {
        if (!controller.signal.aborted && foreground && socket.connected) socket.disconnect().connect()
      }).finally(() => {
        resyncing = false
        if (refreshQueued) {
          refreshQueued = false
          refresh()
        }
      })
    }

    function offline(): void {
      synchronized.current = false
      setStatus('reconnecting')
    }

    let receivedAppState = false
    function setAppActive(isActive: boolean): void {
      if (controller.signal.aborted || foreground === isActive) return
      foreground = isActive
      if (isActive) refresh()
      else offline()
    }

    const activity = nativeApp ? CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      receivedAppState = true
      setAppActive(isActive)
    }) : undefined
    if (activity) {
      void activity.then(async () => {
        const { isActive } = await CapacitorApp.getState()
        if (!receivedAppState) setAppActive(isActive)
      }).catch(() => { /* The socket still reconnects on transport changes. */ })
    }
    requestSync.current = refresh
    window.addEventListener('online', refresh)
    window.addEventListener('offline', offline)

    async function connect(): Promise<void> {
      try {
        const sessionToken = await loadIdentity('session', origin)
        if (controller.signal.aborted) return
        if (nativeApp && !sessionToken) { onSessionExpired(); return }
        const options: Partial<ManagerOptions & SocketOptions> = {
          auth: sessionToken ? { sessionToken } : {}, autoConnect: false, timeout: 5500,
          reconnectionDelay: 350, reconnectionDelayMax: 2500, randomizationFactor: .25,
          path: '/socket.io/',
          ...(nativeApp ? { transports: ['websocket'] } : {}),
        }
        const socket: Link = origin ? io(origin, options) : io(options)
        activeLink = link.current = socket
        socket.on('caro:turn-duel', () => setTurnVersion(n => n + 1))
        socket.on('caro:social', () => setSocialVersion(n => n + 1))
        socket.on('caro:sync', (input) => {
          const parsed = onlineSyncSchema.safeParse(input)
          if (!parsed.success) { setNotice('Không đọc được trạng thái máy chủ.'); return }
          const sync = parsed.data
          const old = snapshot.current?.sync.room
          if (old && sync.room?.roomId === old.roomId && sync.room.revision < old.revision) return
          try {
            const next = { sync, received: performance.now(), game: project(sync.room, snapshot.current) }
            snapshot.current = next
            syncVersion += 1
            setState(next)
            if (foreground && navigator.onLine) {
              synchronized.current = true
              setStatus('connected')
              setNotice(message => message === 'Không kết nối được máy chủ online.'
                || message === 'Máy chủ chưa nhận kết nối.'
                || message === 'Chưa nhận được phản hồi. Trạng thái sẽ cập nhật khi kết nối lại.' ? '' : message)
            }
          } catch { setNotice('Không khôi phục được biên bản ván.'); }
        })
        socket.on('disconnect', reason => {
          synchronized.current = false
          if (reason === 'io server disconnect') onSessionExpired()
          else setStatus('reconnecting')
        })
        socket.on('connect_error', (error) => {
          if (error.message === 'invalid-session') onSessionExpired()
          else if (!socket.active) {
            setStatus('unavailable')
            setNotice('Máy chủ chưa nhận kết nối.')
          } else setStatus('reconnecting')
        })
        socket.connect()
      } catch {
        if (!controller.signal.aborted) {
          setStatus('unavailable')
          setNotice('Không kết nối được máy chủ online.')
        }
      } finally { bootstrapping = false }
    }
    void connect()
    return () => {
      controller.abort()
      synchronized.current = false
      requestSync.current = null
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', offline)
      if (activity) {
        void activity.then(handle => handle.remove()).catch(() => {})
      }
      if (link.current === activeLink) link.current = null
      activeLink?.removeAllListeners()
      activeLink?.disconnect()
    }
  }, [origin, retry, onSessionExpired])

  useEffect(() => {
    setStats(null)
    const socket = link.current
    if (status !== 'connected' || !socket) return
    let stopped = false
    async function measure(current: Link): Promise<void> {
      if (!current.connected || document.hidden) return
      const start = performance.now()
      try {
        const result = networkStatsSchema.parse(await current.timeout(timeout).emitWithAck('caro:ping'))
        if (!stopped && current.connected) {
          const transport = current.io.engine.transport.name === 'websocket' ? 'WebSocket' : 'HTTP long polling'
          setStats({ ...result, transport, rtt: Math.round(performance.now() - start) })
        }
      } catch { if (!stopped) setStats(null) }
    }
    void measure(socket)
    const timer = window.setInterval(() => void measure(socket), 5000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [status, origin, retry])

  async function send(command: OnlineCommand): Promise<boolean> {
    const socket = link.current
    if (!socket?.connected || !synchronized.current || pending.current) return false
    pending.current = true
    setBusy(true)
    setNotice('')
    try {
      const response = onlineAckSchema.parse(await socket.timeout(timeout).emitWithAck('caro:command', command))
      if (!response.ok) setNotice(errors[response.error] ?? 'Máy chủ không thực hiện được thao tác này.')
      return response.ok
    } catch {
      if (socket === link.current) {
        // The command may have succeeded. Recover the authoritative snapshot without sending it twice.
        setNotice('Chưa nhận được phản hồi. Trạng thái sẽ cập nhật khi kết nối lại.')
        if (socket.connected) requestSync.current?.()
      }
      return false
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return { state, status, turnVersion, socialVersion, stats: status === 'connected' ? stats : null, busy, notice, send, tell: setNotice, retry: () => setRetry((value) => value + 1) }
}
