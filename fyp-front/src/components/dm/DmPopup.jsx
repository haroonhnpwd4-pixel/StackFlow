import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Download,
  FileText,
  Forward,
  Hash,
  MessageCircle,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  RotateCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import {
  addChannelMember,
  createChannel,
  deleteChannelMessage,
  deleteChannel,
  editChannelMessage,
  listChannelMembers,
  listChannelMessages,
  listChannels,
  sendChannelMessage,
} from '../../api/channels.js'
import {
  createDmThread,
  deleteDmMessage,
  deleteDmThread,
  downloadDmAttachment,
  editDmMessage,
  listDmMessages,
  listDmThreads,
  listDmUsers,
  sendDmAttachment,
  sendDmMessage,
} from '../../api/dm.js'
import { useAuth } from '../../context/useAuth.js'
import ToastMessage from '../common/ToastMessage.jsx'

const POLL_INTERVAL_MS = 8000

function formatDuration(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(safeSeconds / 60)
  const remaining = safeSeconds % 60
  return `${minutes}:${String(remaining).padStart(2, '0')}`
}

function getVoiceMimeType() {
  if (!window.MediaRecorder?.isTypeSupported) return ''
  return [
    'audio/webm;codecs=opus',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ].find((type) => window.MediaRecorder.isTypeSupported(type)) || ''
}

function DmAttachment({ message, threadId }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const isVoice = message.voice_duration_seconds !== null
  const isImage = message.attachment_type?.startsWith('image/')
  const isVideo = message.attachment_type?.startsWith('video/')

  useEffect(() => {
    let cancelled = false
    let objectUrl = ''

    const loadAttachment = async () => {
      try {
        const blob = await downloadDmAttachment(threadId, message.id)
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch {
        if (!cancelled) setFailed(true)
      }
    }

    loadAttachment()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [message.id, threadId])

  if (failed) {
    return <span className="dm-attachment-error">Attachment unavailable</span>
  }

  if (!url) {
    return <span className="dm-attachment-loading">Loading attachment…</span>
  }

  if (isVoice) {
    return (
      <div className="dm-voice-message">
        <audio controls preload="metadata" src={url}>
          Your browser does not support voice playback.
        </audio>
        <span>{formatDuration(message.voice_duration_seconds)}</span>
      </div>
    )
  }

  if (isImage) {
    return (
      <a
        className="dm-image-attachment"
        download={message.attachment_name}
        href={url}
        rel="noopener"
      >
        <img alt={message.attachment_name} src={url} />
      </a>
    )
  }

  if (isVideo) {
    return (
      <video className="dm-video-attachment" controls preload="metadata" src={url}>
        Your browser does not support video playback.
      </video>
    )
  }

  return (
    <a
      className="dm-file-attachment"
      download={message.attachment_name}
      href={url}
      rel="noopener"
    >
      <FileText size={18} />
      <span>
        <strong>{message.attachment_name}</strong>
        <small>{message.attachment_size ? `${Math.ceil(message.attachment_size / 1024)} KB` : 'File'}</small>
      </span>
      <Download size={16} />
    </a>
  )
}

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const today = new Date()
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date)
  if (sameDay) return time
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

function getErrorMessage(error, fallback) {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string' && detail) return detail
  if (Array.isArray(detail) && detail.length > 0 && typeof detail[0]?.msg === 'string') {
    return detail[0].msg
  }
  if (error?.code === 'ERR_NETWORK') {
    return 'Cannot reach the backend. Make sure FastAPI is running on localhost:8000.'
  }
  return fallback
}

function DmPopup({
  open,
  onClose,
  onUnreadCountChange,
}) {
  const { user } = useAuth()
  const [threads, setThreads] = useState([])
  const [channels, setChannels] = useState([])
  const [users, setUsers] = useState([])
  const [mentionUsers, setMentionUsers] = useState([])
  const [channelMembers, setChannelMembers] = useState([])
  const [selectedThreadId, setSelectedThreadId] = useState(null)
  const [selectedChannelId, setSelectedChannelId] = useState(null)
  const [mode, setMode] = useState('dm')
  const [messages, setMessages] = useState([])
  const [channelMessages, setChannelMessages] = useState([])
  const [channelName, setChannelName] = useState('')
  const [search, setSearch] = useState('')
  const [content, setContent] = useState('')
  const [replyingTo, setReplyingTo] = useState(null)
  const [forwardingMessage, setForwardingMessage] = useState(null)
  const [editingMessageId, setEditingMessageId] = useState('')
  const [editingMessageContent, setEditingMessageContent] = useState('')
  const [selectedMessageIds, setSelectedMessageIds] = useState([])
  const [deleteMenuOpen, setDeleteMenuOpen] = useState(false)
  const [deleteWarning, setDeleteWarning] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [searching, setSearching] = useState(false)
  const [mentionQuery, setMentionQuery] = useState(null)
  const [mentionStart, setMentionStart] = useState(0)
  const [showChannelMembers, setShowChannelMembers] = useState(false)
  const [addingMemberId, setAddingMemberId] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const fileInputRef = useRef(null)
  const audioContextRef = useRef(null)
  const knownThreadMessagesRef = useRef(new Map())
  const knownChannelMessagesRef = useRef(new Map())
  const unreadThreadIdsRef = useRef(new Set())
  const unreadChannelIdsRef = useRef(new Set())
  const mediaRecorderRef = useRef(null)
  const recordingChunksRef = useRef([])
  const recordingStartedAtRef = useRef(0)
  const recordingTimerRef = useRef(null)
  const streamRef = useRef(null)

  const activeThread = threads.find((thread) => thread.id === selectedThreadId) || null
  const activeChannel = channels.find((channel) => channel.id === selectedChannelId) || null
  const activeThreadId = activeThread?.id
  const activeChannelId = activeChannel?.id
  const otherName = activeThread ? activeThread.other_user_name : ''
  const chatName = mode === 'channels' ? activeChannel?.name : otherName

  const updateUnreadCount = useCallback(() => {
    const count = unreadThreadIdsRef.current.size + unreadChannelIdsRef.current.size
    onUnreadCountChange?.(count)
  }, [onUnreadCountChange])

  const playNotificationSound = () => {
    const context = audioContextRef.current
    if (!context) return

    const play = () => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(740, context.currentTime)
      gain.gain.setValueAtTime(0.0001, context.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.45, context.currentTime + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.32)
    }

    if (context.state === 'suspended') {
      context.resume().then(play).catch(() => undefined)
    } else {
      play()
    }
  }

  const loadThreads = async (showToast = false) => {
    try {
      const data = await listDmThreads()
      setThreads(data)
      if (showToast) {
        setNotice('Direct messages loaded.')
      }
    } catch (err) {
      if (showToast) {
        setError(getErrorMessage(err, 'Could not load your conversations.'))
      }
    }
  }

  useEffect(() => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    const unlockAudio = () => {
      if (!AudioContextClass) return
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextClass()
      }
      if (audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume().catch(() => undefined)
      }
    }

    window.addEventListener('pointerdown', unlockAudio, true)
    window.addEventListener('keydown', unlockAudio, true)

    return () => {
      window.removeEventListener('pointerdown', unlockAudio, true)
      window.removeEventListener('keydown', unlockAudio, true)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const refreshThreads = async () => {
      if (cancelled) return
      try {
        const data = await listDmThreads()
        if (cancelled) return
        data.forEach((thread) => {
          const previous = knownThreadMessagesRef.current.get(thread.id)
          if (
            previous &&
            previous.last_message_at !== thread.last_message_at &&
            thread.last_message_sender_id !== user?.id
          ) {
            playNotificationSound()
            unreadThreadIdsRef.current.add(thread.id)
          }
          knownThreadMessagesRef.current.set(thread.id, {
            last_message_at: thread.last_message_at,
          })
        })
        setThreads(data)
        updateUnreadCount()
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load your conversations.'))
        }
      }
    }

    refreshThreads()

    const interval = window.setInterval(refreshThreads, POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [user?.id, updateUnreadCount])

  useEffect(() => {
    if (!open) return undefined

    setMessages([])
    setChannelMessages([])
    setSelectedThreadId(null)
    setSelectedChannelId(null)
    unreadThreadIdsRef.current.clear()
    unreadChannelIdsRef.current.clear()
    onUnreadCountChange?.(0)
    setError('')
    setNotice('')
    setContent('')
    setMentionQuery(null)
    setSelectedMessageIds([])
    setDeleteMenuOpen(false)
    setDeleteWarning(null)
    setDeleteWarning(null)

    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 50)

    return () => window.clearTimeout(timer)
  }, [open, onUnreadCountChange])

  useEffect(() => {
    if (!open) return undefined

    let cancelled = false
    listDmUsers('', true, 1000)
      .then((data) => {
        if (!cancelled) setMentionUsers(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load registered users.'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    let cancelled = false

    const refreshChannels = async () => {
      if (cancelled) return
      try {
        const data = await listChannels()
        if (cancelled) return
        data.forEach((channel) => {
          const previous = knownChannelMessagesRef.current.get(channel.id)
          if (
            previous &&
            previous.last_message_at !== channel.last_message_at &&
            channel.last_message_sender_id !== user?.id
          ) {
            playNotificationSound()
            unreadChannelIdsRef.current.add(channel.id)
          }
          knownChannelMessagesRef.current.set(channel.id, {
            last_message_at: channel.last_message_at,
          })
        })
        setChannels(data)
        updateUnreadCount()
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load channels.'))
        }
      }
    }

    refreshChannels()
    const interval = window.setInterval(refreshChannels, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [user?.id, updateUnreadCount])

  useEffect(() => {
    if (!activeThreadId) {
      setMessages([])
      return undefined
    }

    let cancelled = false

    const refreshMessages = async () => {
      if (cancelled) return
      try {
        const data = await listDmMessages(activeThreadId)
        if (cancelled) return
        setMessages(data)
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load messages.'))
        }
      }
    }

    refreshMessages()

    const interval = window.setInterval(refreshMessages, POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeThreadId, user?.id])

  useEffect(() => {
    if (!activeChannelId) {
      setChannelMessages([])
      setChannelMembers([])
      return undefined
    }

    let cancelled = false
    const refreshChannelMessages = async () => {
      if (cancelled) return
      try {
        const data = await listChannelMessages(activeChannelId)
        if (!cancelled) setChannelMessages(data)
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load channel messages.'))
        }
      }
    }

    refreshChannelMessages()
    const interval = window.setInterval(refreshChannelMessages, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeChannelId])

  useEffect(() => {
    if (!activeChannelId || mode !== 'channels') {
      setChannelMembers([])
      return undefined
    }

    let cancelled = false
    listChannelMembers(activeChannelId)
      .then((data) => {
        if (!cancelled) setChannelMembers(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load channel members.'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [activeChannelId, mode])

  useEffect(() => () => {
    window.clearInterval(recordingTimerRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => {
    const element = listRef.current
    if (element) {
      element.scrollTop = element.scrollHeight
    }
  }, [messages, channelMessages])

  useEffect(() => {
    if (!search.trim()) {
      setUsers([])
      setSearching(false)
      return undefined
    }

    const query = search.trim().replace(/^@/, '').trim()
    let cancelled = false
    setSearching(true)

    const timer = window.setTimeout(async () => {
      try {
        const data = await listDmUsers(query)
        if (!cancelled) {
          setUsers(data)
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not search users.'))
        }
      } finally {
        if (!cancelled) {
          setSearching(false)
        }
      }
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [search])

  const openThread = (threadId) => {
    setSelectedThreadId(threadId)
    setSelectedChannelId(null)
    setMode('dm')
    unreadThreadIdsRef.current.delete(threadId)
    updateUnreadCount()
    setContent('')
    setMentionQuery(null)
    setSelectedMessageIds([])
    setDeleteMenuOpen(false)
    setDeleteWarning(null)
    setDeleteWarning(null)
    setError('')
  }

  const openChannel = (channelId) => {
    setSelectedChannelId(channelId)
    setSelectedThreadId(null)
    setMode('channels')
    unreadChannelIdsRef.current.delete(channelId)
    updateUnreadCount()
    setContent('')
    setMentionQuery(null)
    setSelectedMessageIds([])
    setDeleteMenuOpen(false)
    setDeleteWarning(null)
    setShowChannelMembers(false)
    setError('')
  }

  const updateMentionQuery = (value, cursor) => {
    const beforeCursor = value.slice(0, cursor)
    const match = beforeCursor.match(/(?:^|\s)@([^@]*)$/)

    if (!match) {
      setMentionQuery(null)
      return
    }

    setMentionQuery(match[1])
    setMentionStart(cursor - match[1].length - 1)
  }

  const insertMention = (name) => {
    const cursor = inputRef.current?.selectionStart ?? content.length
    const before = content.slice(0, mentionStart)
    const after = content.slice(cursor)
    const insertion = `@${name} `
    const nextContent = `${before}${insertion}${after}`
    setContent(nextContent)
    setMentionQuery(null)

    window.requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(
        before.length + insertion.length,
        before.length + insertion.length,
      )
    })
  }

  const handleAddChannelMember = async (userId) => {
    if (!activeChannel) return

    setAddingMemberId(userId)
    setError('')
    try {
      const member = await addChannelMember(activeChannel.id, userId)
      setChannelMembers((current) =>
        [...current.filter((item) => item.id !== member.id), member]
          .sort((a, b) => a.name.localeCompare(b.name)),
      )
    } catch (err) {
      setError(getErrorMessage(err, 'Could not add channel member.'))
    } finally {
      setAddingMemberId('')
    }
  }

  const createNewChannel = async (event) => {
    event.preventDefault()
    const name = channelName.trim()
    if (!name) return

    setLoading(true)
    setError('')
    try {
      const channel = await createChannel(name)
      setChannels((current) => [
        ...current.filter((candidate) => candidate.id !== channel.id),
        channel,
      ])
      setChannelName('')
      openChannel(channel.id)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create the channel.'))
    } finally {
      setLoading(false)
    }
  }

  const removeChat = async (threadId) => {
    if (!window.confirm('Delete this direct chat? This cannot be undone.')) return
    setLoading(true)
    setError('')
    try {
      await deleteDmThread(threadId)
      unreadThreadIdsRef.current.delete(threadId)
      updateUnreadCount()
      setThreads((current) => current.filter((thread) => thread.id !== threadId))
      if (selectedThreadId === threadId) {
        setSelectedThreadId(null)
        setMessages([])
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete the chat.'))
    } finally {
      setLoading(false)
    }
  }

  const removeChannel = async (channelId) => {
    if (!window.confirm('Delete this channel? This cannot be undone.')) return
    setLoading(true)
    setError('')
    try {
      await deleteChannel(channelId)
      unreadChannelIdsRef.current.delete(channelId)
      updateUnreadCount()
      setChannels((current) => current.filter((channel) => channel.id !== channelId))
      if (selectedChannelId === channelId) {
        setSelectedChannelId(null)
        setChannelMessages([])
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete the channel.'))
    } finally {
      setLoading(false)
    }
  }

  const startConversation = async (userId) => {
    setError('')
    setLoading(true)
    try {
      const thread = await createDmThread(userId)
      setThreads((current) => {
        if (current.some((candidate) => candidate.id === thread.id)) return current

        const selectedUser = users.find((candidate) => candidate.id === userId)
        return [
          ...current,
          {
            id: thread.id,
            other_user_id: userId,
            other_user_name: selectedUser?.name || '',
            other_user_email: selectedUser?.email || '',
            last_message: null,
            last_message_at: null,
          },
        ]
      })
      setSelectedThreadId(thread.id)
      setUsers([])
      setSearch('')
      setLoading(false)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not start the conversation.'))
      setLoading(false)
    }
  }

  const loadOlder = async () => {
    if (!activeThread || loadingOlder || messages.length === 0) return
    const oldest = messages[0]
    setLoadingOlder(true)
    try {
      const data = await listDmMessages(activeThread.id, oldest.id)
      setMessages((current) => {
        const merged = [...data, ...current]
        const seen = new Set()
        return merged.filter((message) => {
          if (seen.has(message.id)) return false
          seen.add(message.id)
          return true
        })
      })
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load older messages.'))
    } finally {
      setLoadingOlder(false)
    }
  }

  const submitMessage = async (event) => {
    event.preventDefault()
    if (!activeThread && !activeChannel) return

    const text = content.trim()
    if (!text) return

    setSending(true)
    setError('')
    try {
      const message =
        mode === 'channels'
          ? await sendChannelMessage(
              activeChannel.id,
              text,
              replyingTo?.id,
            )
          : await sendDmMessage(
              activeThread.id,
              text,
              replyingTo?.id,
            )
      if (mode === 'channels') {
        setChannelMessages((current) => [...current, message])
        setChannels((current) =>
          current.map((channel) =>
            channel.id === activeChannel.id
              ? {
                  ...channel,
                  last_message: message.content,
                  last_message_at: message.created_at,
                  last_message_sender_id: message.sender_id,
                }
              : channel,
          ),
        )
      } else {
        setMessages((current) => [...current, message])
        setThreads((current) =>
          current.map((thread) =>
            thread.id === activeThread.id
              ? {
                  ...thread,
                  last_message: message.content,
                  last_message_at: message.created_at,
                }
              : thread,
          ),
        )
      }
      setContent('')
      setReplyingTo(null)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the message.'))
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }

  }

  const handleEditMessage = async (message) => {
    const nextContent = editingMessageContent.trim()
    if (!nextContent) return

    setSending(true)
    setError('')
    try {
      const updated =
        mode === 'channels'
          ? await editChannelMessage(activeChannel.id, message.id, nextContent)
          : await editDmMessage(activeThread.id, message.id, nextContent)
      if (mode === 'channels') {
        setChannelMessages((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        )
      } else {
        setMessages((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        )
      }
      setEditingMessageId('')
      setEditingMessageContent('')
      setSelectedMessageIds([])
      setDeleteWarning(null)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not edit the message.'))
    } finally {
      setSending(false)
    }
  }

  const handleDeleteMessage = async (message, forEveryone) => {
    setSending(true)
    setError('')
    try {
      if (mode === 'channels') {
        await deleteChannelMessage(activeChannel.id, message.id, forEveryone)
      } else {
        await deleteDmMessage(activeThread.id, message.id, forEveryone)
      }

      if (forEveryone) {
        const deletedMessage = {
          ...message,
          content: 'This message was deleted',
          deleted_for_everyone_at: new Date().toISOString(),
        }
        if (mode === 'channels') {
          setChannelMessages((current) =>
            current.map((item) => (item.id === message.id ? deletedMessage : item)),
          )
        } else {
          setMessages((current) =>
            current.map((item) => (item.id === message.id ? deletedMessage : item)),
          )
        }
      } else if (mode === 'channels') {
        setChannelMessages((current) => current.filter((item) => item.id !== message.id))
      } else {
        setMessages((current) => current.filter((item) => item.id !== message.id))
      }
      setSelectedMessageIds([])
      setDeleteMenuOpen(false)
      setDeleteWarning(null)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete the message.'))
    } finally {
      setSending(false)
    }
  }

  const handleForwardMessage = async (targetMode, targetId) => {
    if (!forwardingMessage) return

    setSending(true)
    setError('')
    try {
      const forwarded =
        targetMode === 'channels'
          ? await sendChannelMessage(
              targetId,
              forwardingMessage.content,
              null,
              forwardingMessage.id,
            )
          : await sendDmMessage(
              targetId,
              forwardingMessage.content,
              null,
              forwardingMessage.id,
            )

      if (targetMode === mode && targetId === activeChannel?.id) {
        setChannelMessages((current) => [...current, forwarded])
      } else if (targetMode === mode && targetId === activeThread?.id) {
        setMessages((current) => [...current, forwarded])
      }
      setForwardingMessage(null)
      setSelectedMessageIds([])
      setDeleteWarning(null)
      setNotice('Message forwarded.')
    } catch (err) {
      setError(getErrorMessage(err, 'Could not forward the message.'))
    } finally {
      setSending(false)
    }
  }

  const appendMessage = (message) => {
    setMessages((current) => [...current, message])
    setThreads((current) =>
      current.map((thread) =>
        thread.id === activeThread.id
          ? {
              ...thread,
              last_message: message.content,
              last_message_at: message.created_at,
            }
          : thread,
      ),
    )
  }

  const sendAttachment = async (file, kind = 'attachment', durationSeconds) => {
    if (!activeThread || sending) return
    setSending(true)
    setError('')
    try {
      const message = await sendDmAttachment(
        activeThread.id,
        file,
        kind,
        durationSeconds,
      )
      appendMessage(message)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the attachment.'))
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  const startVoiceRecording = async () => {
    if (isRecording || sending) return
    setError('')

    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Voice recording is not supported in this browser.')
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = getVoiceMimeType()
      const recorder = mimeType
        ? new window.MediaRecorder(stream, { mimeType })
        : new window.MediaRecorder(stream)

      streamRef.current = stream
      mediaRecorderRef.current = recorder
      recordingChunksRef.current = []
      recordingStartedAtRef.current = Date.now()

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordingChunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        })
        const extension = recorder.mimeType?.includes('ogg')
          ? 'ogg'
          : recorder.mimeType?.includes('mp4')
            ? 'm4a'
            : 'webm'
        const file = new File([blob], `voice-message.${extension}`, {
          type: blob.type,
        })
        const duration = Math.max(
          1,
          Math.round((Date.now() - recordingStartedAtRef.current) / 1000),
        )
        void sendAttachment(file, 'voice', duration)
      }

      recorder.start()
      setIsRecording(true)
      setRecordingSeconds(0)
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(
          Math.floor((Date.now() - recordingStartedAtRef.current) / 1000),
        )
      }, 500)
    } catch (err) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setError(
        err?.message === 'Voice recording is not supported in this browser.'
          ? err.message
          : 'Microphone access was denied or unavailable.',
      )
    }
  }

  const stopVoiceRecording = () => {
    window.clearInterval(recordingTimerRef.current)
    recordingTimerRef.current = null
    setIsRecording(false)
    setRecordingSeconds(0)

    if (mediaRecorderRef.current?.state !== 'inactive') {
      mediaRecorderRef.current?.stop()
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  if (!open) return null

  const initial = (name) => (name || '?').charAt(0).toUpperCase()
  const displayMessages = mode === 'channels' ? channelMessages : messages
  const selectedMessages = displayMessages.filter((message) =>
    selectedMessageIds.includes(message.id),
  )
  const selectedMessage = selectedMessages.length === 1 ? selectedMessages[0] : null
  const normalizedMentionQuery = (mentionQuery || '').trim().toLowerCase()
  const mentionMatches =
    mentionQuery === null
      ? []
      : mentionUsers.filter((item) =>
          item.name.toLowerCase().includes(normalizedMentionQuery),
        )
  const channelMemberIds = new Set(channelMembers.map((item) => item.id))

  return (
    <div aria-label="Direct messages" className="dm-popup" role="dialog">
      {error && <ToastMessage variant="danger" onClose={() => setError('')}>{error}</ToastMessage>}
      {notice && <ToastMessage variant="success" onClose={() => setNotice('')}>{notice}</ToastMessage>}
      <div className="dm-popup-header">
        <div className="dm-popup-title">
          <MessageCircle size={18} />
          <div>
            <strong>Direct Messages</strong>
            <span>Start a chat with anyone signed up to StackFlow</span>
          </div>
        </div>
        <button
          aria-label="Close direct messages"
          className="dm-icon-button"
          onClick={onClose}
          type="button"
        >
          <X size={18} />
        </button>
      </div>

      <div
        className="dm-popup-body"
        data-thread-selected={Boolean(activeThread || activeChannel)}
      >
        <aside className="dm-sidebar">
          <div className="dm-sidebar-heading">
            <span>{mode === 'dm' ? 'Direct messages' : 'Channels'}</span>
            <button
              aria-label="Refresh conversations"
              className="dm-icon-button dm-small-icon"
              onClick={() => {
                if (mode === 'dm') void loadThreads(true)
                else {
                  listChannels()
                    .then(setChannels)
                    .catch((err) =>
                      setError(getErrorMessage(err, 'Could not load channels.')),
                    )
                }
              }}
              type="button"
            >
              <RotateCw size={14} />
            </button>
          </div>

          <div className="dm-mode-tabs">
            <button
              className={mode === 'dm' ? 'is-active' : ''}
              onClick={() => {
                setMode('dm')
                setSelectedChannelId(null)
                setChannelMessages([])
                setMentionQuery(null)
                setSelectedMessageIds([])
                setDeleteMenuOpen(false)
                setDeleteWarning(null)
              }}
              type="button"
            >
              <MessageCircle size={15} /> Direct
            </button>
            <button
              className={mode === 'channels' ? 'is-active' : ''}
              onClick={() => {
                setMode('channels')
                setSelectedThreadId(null)
                setMessages([])
                setMentionQuery(null)
                setSelectedMessageIds([])
                setDeleteMenuOpen(false)
              }}
              type="button"
            >
              <Hash size={15} /> Channels
            </button>
          </div>

          <div className="dm-conversation-list">
            {mode === 'dm' ? (
              <>
                {threads.length === 0 && (
                  <p className="dm-empty-hint">No conversations yet.</p>
                )}
                {threads.map((thread) => (
                  <div
                    className={`dm-conversation-row ${thread.id === selectedThreadId ? 'is-active' : ''}`}
                    key={thread.id}
                  >
                    <button
                      className="dm-conversation"
                      onClick={() => openThread(thread.id)}
                      type="button"
                    >
                      {thread.other_user_profile_picture ? (
                        <img
                          alt=""
                          className="dm-avatar dm-avatar-image"
                          src={thread.other_user_profile_picture}
                        />
                      ) : (
                        <span className="dm-avatar">{initial(thread.other_user_name)}</span>
                      )}
                      <span className="dm-conversation-meta">
                        <strong>{thread.other_user_name}</strong>
                        <span className="dm-conversation-preview">
                          {thread.last_message || 'Start the conversation'}
                        </span>
                      </span>
                      <span className="dm-conversation-time">
                        {formatDate(thread.last_message_at)}
                      </span>
                    </button>
                    <button
                      aria-label={`Delete chat with ${thread.other_user_name}`}
                      className="dm-delete-button"
                      disabled={loading}
                      onClick={() => removeChat(thread.id)}
                      type="button"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </>
            ) : (
              <>
                {channels.length === 0 && (
                  <p className="dm-empty-hint">No channels yet. Create one below.</p>
                )}
                {channels.map((channel) => (
                  <div
                    className={`dm-conversation-row ${channel.id === selectedChannelId ? 'is-active' : ''}`}
                    key={channel.id}
                  >
                    <button
                      className="dm-conversation"
                      onClick={() => openChannel(channel.id)}
                      type="button"
                    >
                      <span className="dm-channel-avatar"><Hash size={17} /></span>
                      <span className="dm-conversation-meta">
                        <strong>{channel.name}</strong>
                        <span className="dm-conversation-preview">
                          {channel.last_message || 'Start the channel'}
                        </span>
                      </span>
                    </button>
                    {channel.created_by === user?.id && (
                      <button
                        aria-label={`Delete ${channel.name} channel`}
                        className="dm-delete-button"
                        disabled={loading}
                        onClick={() => removeChannel(channel.id)}
                        type="button"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>

          {mode === 'dm' ? (
            <div className="dm-new-chat">
              <div className="dm-new-chat-heading">
                <span>New chat</span>
                <Search size={16} />
              </div>
              <input
                aria-label="Search StackFlow users by name or email"
                className="dm-search-input"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name or email"
                value={search}
              />

              {search.trim() && (
                <div className="dm-user-results">
                  {searching && <span className="dm-search-status">Searching…</span>}
                  {!searching && users.length === 0 && (
                    <span className="dm-search-status">No StackFlow users matched that search.</span>
                  )}
                  {!searching &&
                    users.map((user) => (
                      <button
                        className="dm-user-result"
                        disabled={loading}
                        key={user.id}
                        onClick={() => startConversation(user.id)}
                        type="button"
                      >
                        {user.profile_picture ? (
                          <img
                            alt=""
                            className="dm-avatar dm-avatar-image"
                            src={user.profile_picture}
                          />
                        ) : (
                          <span className="dm-avatar">{initial(user.name)}</span>
                        )}
                        <span className="dm-user-result-meta">
                          <strong>{user.name}</strong>
                          <span>{user.email}</span>
                        </span>
                        <span className="dm-start-hint">Start chat</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <form className="dm-new-chat" onSubmit={createNewChannel}>
              <div className="dm-new-chat-heading">
                <span>New channel</span>
                <Plus size={16} />
              </div>
              <input
                aria-label="Channel name"
                className="dm-search-input"
                maxLength={80}
                onChange={(event) => setChannelName(event.target.value)}
                placeholder="e.g. project-team"
                value={channelName}
              />
            </form>
          )}
        </aside>

        <section className="dm-chat">
          {!activeThread && !activeChannel ? (
            <div className="dm-chat-empty">
              <MessageCircle size={34} />
              <h2>Select a conversation</h2>
              <p>Pick a chat from the list or search for a StackFlow user to begin.</p>
            </div>
          ) : (
            <>
              <div className="dm-chat-header">
                <button
                  aria-label="Back to conversations"
                  className="dm-icon-button dm-back-button"
                  onClick={() => {
                    setSelectedThreadId(null)
                    setSelectedChannelId(null)
                    setContent('')
                    setMentionQuery(null)
                    setSelectedMessageIds([])
                    setDeleteMenuOpen(false)
                  }}
                  type="button"
                >
                  <ArrowLeft size={18} />
                </button>
                <span className="dm-avatar">
                  {mode === 'channels' ? <Hash size={18} /> : initial(chatName)}
                </span>
                <div className="dm-chat-header-meta">
                  <strong>{chatName}</strong>
                  {mode === 'channels' ? (
                    <button
                      className="dm-member-toggle"
                      onClick={() => setShowChannelMembers((current) => !current)}
                      type="button"
                    >
                      {channelMembers.length} channel members
                    </button>
                  ) : (
                    <span>Signed up on StackFlow</span>
                  )}
                </div>
                {mode === 'channels' && showChannelMembers && (
                  <div className="dm-member-panel">
                    <strong>Channel members</strong>
                    {channelMembers.map((member) => (
                      <span className="dm-member-row" key={member.id}>
                        {member.profile_picture ? (
                          <img
                            alt=""
                            className="dm-avatar dm-avatar-image"
                            src={member.profile_picture}
                          />
                        ) : (
                          <span className="dm-avatar">{initial(member.name)}</span>
                        )}
                        <span>{member.name}</span>
                      </span>
                    ))}
                    <>
                      <strong className="dm-member-add-heading">Add registered user</strong>
                      {mentionUsers
                        .filter((item) => !channelMemberIds.has(item.id))
                        .map((item) => (
                          <button
                            className="dm-member-add"
                            disabled={addingMemberId === item.id}
                            key={item.id}
                            onClick={() => handleAddChannelMember(item.id)}
                            type="button"
                          >
                            {item.profile_picture ? (
                              <img
                                alt=""
                                className="dm-avatar dm-avatar-image"
                                src={item.profile_picture}
                              />
                            ) : (
                              <span className="dm-avatar">{initial(item.name)}</span>
                            )}
                            <span>{item.name}</span>
                            <Plus size={14} />
                          </button>
                        ))}
                      {mentionUsers.filter((item) => !channelMemberIds.has(item.id)).length === 0 && (
                        <span className="dm-member-empty">No other registered users available.</span>
                      )}
                    </>
                  </div>
                )}
              </div>

              <div className="dm-message-list" ref={listRef}>
                {mode === 'dm' && displayMessages.length > 0 && (
                  <button
                    className="dm-load-older"
                    disabled={loadingOlder}
                    onClick={loadOlder}
                    type="button"
                  >
                    {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
                  </button>
                )}
                {displayMessages.length === 0 && !loadingOlder && (
                  <div className="dm-chat-empty dm-chat-empty-compact">
                    <p>No messages yet. Say hello!</p>
                  </div>
                )}
                {displayMessages.map((message) => {
                  const mine = message.sender_id === user?.id
                  const deleted = Boolean(message.deleted_for_everyone_at)
                  return (
                    <div
                      className={`dm-message ${mine ? 'dm-message-mine' : ''} ${
                        selectedMessageIds.includes(message.id) ? 'is-selected' : ''
                      }`}
                      key={message.id}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        setSelectedMessageIds((current) =>
                          current.includes(message.id)
                            ? current.filter((id) => id !== message.id)
                            : [...current, message.id],
                        )
                        setDeleteMenuOpen(false)
                      }}
                    >
                      <div className="dm-message-bubble">
                        {mode === 'channels' && (
                          <span className="dm-channel-sender">{message.sender_name}</span>
                        )}
                        {message.reply_to_content && (
                          <div className="dm-reply-preview">
                            <strong>{message.reply_to_sender_name}</strong>
                            <span>{message.reply_to_content}</span>
                          </div>
                        )}
                        {message.forwarded_from_id && (
                          <span className="dm-forwarded-label">Forwarded message</span>
                        )}
                        {editingMessageId === message.id ? (
                          <div className="dm-message-edit">
                            <input
                              autoFocus
                              className="dm-input"
                              maxLength={4000}
                              onChange={(event) => setEditingMessageContent(event.target.value)}
                              value={editingMessageContent}
                            />
                            <button
                              disabled={sending}
                              onClick={() => handleEditMessage(message)}
                              type="button"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => {
                                setEditingMessageId('')
                                setEditingMessageContent('')
                              }}
                              type="button"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <p>{deleted ? 'This message was deleted' : message.content}</p>
                        )}
                        {mode === 'dm' && message.attachment_name && (
                          <DmAttachment message={message} threadId={activeThread.id} />
                        )}
                        <span className="dm-message-time">{formatDate(message.created_at)}</span>
                        {message.edited_at && !deleted && (
                          <span className="dm-edited-label">Edited</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="dm-composer-wrap">
                {selectedMessages.length > 0 && (
                  <div className="dm-selected-message-actions">
                    <span>
                      Selected: <strong>{selectedMessages.length}</strong>
                    </span>
                    {selectedMessage && (
                      <>
                        <button
                          onClick={() => {
                            setReplyingTo(selectedMessage)
                            setForwardingMessage(null)
                            setDeleteMenuOpen(false)
                            setSelectedMessageIds([])
                            setDeleteWarning(null)
                            inputRef.current?.focus()
                          }}
                          type="button"
                        >
                          <Reply size={15} /> Reply
                        </button>
                        <button
                          onClick={() => {
                            setForwardingMessage(selectedMessage)
                            setReplyingTo(null)
                            setDeleteMenuOpen(false)
                          }}
                          type="button"
                        >
                          <Forward size={15} /> Forward
                        </button>
                      </>
                    )}
                    {selectedMessage?.sender_id === user?.id && (
                      <button
                        onClick={() => {
                          setEditingMessageId(selectedMessage.id)
                          setEditingMessageContent(selectedMessage.content)
                          setDeleteMenuOpen(false)
                        }}
                        type="button"
                      >
                        <Pencil size={15} /> Edit
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setDeleteMenuOpen((current) => !current)
                        setDeleteWarning(null)
                      }}
                      type="button"
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                    <button
                      aria-label="Clear selected message"
                      onClick={() => {
                        setSelectedMessageIds([])
                        setDeleteMenuOpen(false)
                        setDeleteWarning(null)
                      }}
                      type="button"
                    >
                      <X size={15} />
                    </button>
                    {deleteMenuOpen && (
                      <div className="dm-delete-options">
                        <button
                          onClick={() => {
                            setDeleteWarning({
                              forEveryone: false,
                              count: selectedMessages.length,
                            })
                            setDeleteMenuOpen(false)
                          }}
                          type="button"
                        >
                          Delete for you
                        </button>
                        {selectedMessages.every(
                          (message) => message.sender_id === user?.id,
                        ) && (
                          <button
                            onClick={() => {
                              setDeleteWarning({
                                forEveryone: true,
                                count: selectedMessages.length,
                              })
                              setDeleteMenuOpen(false)
                            }}
                            type="button"
                          >
                            Delete for everyone
                          </button>
                        )}
                      </div>
                    )}
                    {deleteWarning && (
                      <div className="dm-delete-warning" role="alert">
                        <div>
                          <strong>
                            {deleteWarning.forEveryone
                              ? 'Delete for everyone?'
                              : 'Delete for you?'}
                          </strong>
                          <span>
                            {deleteWarning.forEveryone
                              ? 'This removes the selected message(s) for every participant.'
                              : 'This removes the selected message(s) only from your chat.'}
                          </span>
                        </div>
                        <button
                          onClick={() => setDeleteWarning(null)}
                          type="button"
                        >
                          Cancel
                        </button>
                        <button
                          className="dm-delete-warning-confirm"
                          disabled={sending}
                          onClick={() =>
                            Promise.all(
                              selectedMessages.map((message) =>
                                handleDeleteMessage(
                                  message,
                                  deleteWarning.forEveryone,
                                ),
                              ),
                            )
                          }
                          type="button"
                        >
                          Delete {deleteWarning.count > 1 ? `${deleteWarning.count} messages` : 'message'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {replyingTo && (
                  <div className="dm-replying-bar">
                    <span>
                      Replying to <strong>{replyingTo.sender_name}</strong>
                    </span>
                    <button
                      aria-label="Cancel reply"
                      onClick={() => setReplyingTo(null)}
                      type="button"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
                {forwardingMessage && (
                  <div className="dm-forward-targets">
                    <strong>Forward to</strong>
                    {threads.map((thread) => (
                      <button
                        key={thread.id}
                        onClick={() => handleForwardMessage('dm', thread.id)}
                        type="button"
                      >
                        DM · {thread.other_user_name}
                      </button>
                    ))}
                    {channels.map((channel) => (
                      <button
                        key={channel.id}
                        onClick={() => handleForwardMessage('channels', channel.id)}
                        type="button"
                      >
                        Channel · {channel.name}
                      </button>
                    ))}
                    <button
                      aria-label="Cancel forward"
                      onClick={() => setForwardingMessage(null)}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                {mentionQuery !== null && (
                  <div className="dm-mention-menu">
                    {mentionMatches.length === 0 ? (
                      <span className="dm-mention-empty">No registered users matched.</span>
                    ) : (
                      mentionMatches.map((item) => (
                        <button
                          key={item.id}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => insertMention(item.name)}
                          type="button"
                        >
                          {item.profile_picture ? (
                            <img
                              alt=""
                              className="dm-avatar dm-avatar-image"
                              src={item.profile_picture}
                            />
                          ) : (
                            <span className="dm-avatar">{initial(item.name)}</span>
                          )}
                          <span>
                            <strong>{item.name}</strong>
                            <small>{item.email}</small>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                <form className="dm-composer" onSubmit={submitMessage}>
                {mode === 'dm' && (
                  <>
                    <input
                      accept=".pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.gif,.webp,.zip,.mp3,.m4a,.wav,.ogg,.webm,.mp4"
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void sendAttachment(file)
                        event.target.value = ''
                      }}
                      ref={fileInputRef}
                      type="file"
                    />
                    <button
                      aria-label="Attach a file"
                      className="dm-composer-button"
                      disabled={sending || isRecording}
                      onClick={() => fileInputRef.current?.click()}
                      type="button"
                    >
                      <Paperclip size={18} />
                    </button>
                  </>
                )}
                {isRecording ? (
                  <div className="dm-recording-status">
                    <span className="dm-recording-dot" />
                    Recording {formatDuration(recordingSeconds)}
                  </div>
                ) : null}
                <input
                  aria-label="Message"
                  className="dm-input"
                  onChange={(event) => {
                    setContent(event.target.value)
                    updateMentionQuery(event.target.value, event.target.selectionStart)
                  }}
                  placeholder="Message…"
                  ref={inputRef}
                  value={content}
                />
                {mode === 'dm' && (
                  <button
                    aria-label={isRecording ? 'Stop and send voice message' : 'Record voice message'}
                    className={`dm-composer-button ${isRecording ? 'is-recording' : ''}`}
                    disabled={sending}
                    onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                    type="button"
                  >
                    {isRecording ? <Square size={16} /> : <Mic size={18} />}
                  </button>
                )}
                <button
                  aria-label="Send message"
                  className="dm-send-button"
                  disabled={sending || content.trim() === ''}
                  type="submit"
                >
                  <Send size={18} />
                </button>
                </form>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

export default DmPopup