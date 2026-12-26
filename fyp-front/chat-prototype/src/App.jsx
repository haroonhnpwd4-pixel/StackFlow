import {
  ArrowDown,
  ArrowUpRight,
  Bell,
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FileText,
  Hash,
  Inbox,
  Link2,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  Smile,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'stackflow-chat-prototype-messages'

const people = [
  { id: 'maya', name: 'Maya Chen', role: 'Product designer', initials: 'MC', color: 'lilac', status: 'online' },
  { id: 'jordan', name: 'Jordan Lee', role: 'Frontend engineer', initials: 'JL', color: 'blue', status: 'online' },
  { id: 'sam', name: 'Sam Rivera', role: 'Product manager', initials: 'SR', color: 'peach', status: 'away' },
  { id: 'alex', name: 'Alex Morgan', role: 'Backend engineer', initials: 'AM', color: 'mint', status: 'online' },
  { id: 'taylor', name: 'Taylor Brooks', role: 'Researcher', initials: 'TB', color: 'rose', status: 'offline' },
]

const initialConversations = [
  { id: 'general', type: 'channel', name: 'general', group: 'Channels', description: 'The place for everything happening at StackFlow.', members: 24, unread: 0 },
  { id: 'product', type: 'channel', name: 'product-updates', group: 'Channels', description: 'Product news, launches, and things worth celebrating.', members: 12, unread: 3 },
  { id: 'design', type: 'channel', name: 'design-team', group: 'Channels', description: 'A little corner for the people who make it feel right.', members: 8, unread: 0 },
  { id: 'engineering', type: 'channel', name: 'engineering', group: 'Channels', description: 'Build notes, code questions, and engineering decisions.', members: 16, unread: 0 },
  { id: 'random', type: 'channel', name: 'random', group: 'Channels', description: 'The good stuff that does not fit anywhere else.', members: 21, unread: 0 },
  { id: 'maya', type: 'dm', name: 'Maya Chen', personId: 'maya', unread: 1 },
  { id: 'jordan', type: 'dm', name: 'Jordan Lee', personId: 'jordan', unread: 0 },
  { id: 'sam', type: 'dm', name: 'Sam Rivera', personId: 'sam', unread: 0 },
]

const initialMessages = {
  general: [
    { id: 'g1', author: 'sam', time: '9:12 AM', text: 'Morning, team! New week, fresh slate. What is everyone working on today?', reactions: [{ emoji: '☀️', count: 3 }, { emoji: '👋', count: 2 }] },
    { id: 'g2', author: 'jordan', time: '9:18 AM', text: 'Wrapping up the notification settings, then picking up the workspace switcher. Should have a preview ready by this afternoon.', reactions: [{ emoji: '🚀', count: 2 }] },
    { id: 'g3', author: 'maya', time: '9:24 AM', text: 'Love it. I have a first pass on the chat flows to share in #design-team in a bit.', reactions: [] },
    { id: 'g4', author: 'alex', time: '9:31 AM', text: 'API is ready for the workspace switcher. Jordan, I will send you the endpoint details after standup.', reactions: [{ emoji: '🙌', count: 1 }] },
  ],
  product: [
    { id: 'p1', author: 'maya', time: 'Yesterday', text: 'The new project overview is live in staging! It feels a lot calmer with the updated hierarchy. Would love a second pair of eyes before we ship.', reactions: [{ emoji: '✨', count: 4 }, { emoji: '👀', count: 2 }] },
    { id: 'p2', author: 'sam', time: 'Yesterday', text: 'Took a look — the progress summary is so much easier to scan now. I left a couple of tiny notes in the project board.', reactions: [{ emoji: '💛', count: 2 }] },
    { id: 'p3', author: 'jordan', time: '10:02 AM', text: 'The responsive pass is in. It is looking good down to tablet size.', reactions: [] },
  ],
  design: [
    { id: 'd1', author: 'maya', time: '10:14 AM', text: 'Sharing the updated message composer explorations. I kept the attachment actions tucked away until you need them, so the input can stay nice and quiet.', reactions: [{ emoji: '💜', count: 3 }, { emoji: '👀', count: 2 }] },
    { id: 'd2', author: 'taylor', time: '10:21 AM', text: 'The quieter composer feels much better. In the usability sessions, people were looking for the send action first — this makes that path really clear.', reactions: [{ emoji: '💯', count: 2 }] },
    { id: 'd3', author: 'maya', time: '10:27 AM', text: 'Exactly what I was hoping for! I have a prototype ready for anyone who wants to give it a spin.', reactions: [] },
    { id: 'd4', author: 'sam', time: '10:34 AM', text: 'This is great. Could we also explore what the empty state looks like for a brand-new channel?', reactions: [{ emoji: '👍', count: 1 }] },
  ],
  engineering: [
    { id: 'e1', author: 'alex', time: '9:46 AM', text: 'Quick heads-up: the staging API will be read-only for about 10 minutes while I run the migration. I will post again when it is back.', reactions: [{ emoji: '👍', count: 5 }] },
    { id: 'e2', author: 'jordan', time: '9:53 AM', text: 'Thanks for the heads-up. I will hold off on testing the workspace switcher until then.', reactions: [] },
  ],
  random: [
    { id: 'r1', author: 'taylor', time: 'Yesterday', text: 'A tiny reminder to take a screen break today. The sun is actually out ☀️', reactions: [{ emoji: '🌿', count: 6 }, { emoji: '☀️', count: 4 }] },
    { id: 'r2', author: 'sam', time: 'Yesterday', text: 'Taking my coffee for a walk immediately. Thank you for the permission slip 😄', reactions: [{ emoji: '☕', count: 3 }] },
  ],
  maya: [
    { id: 'm1', author: 'maya', time: '10:08 AM', text: 'Hey! I put together those composer explorations we talked about. Just shared them in #design-team — curious what you think.', reactions: [] },
    { id: 'm2', author: 'self', time: '10:10 AM', text: 'Just saw them. The simpler layout is such a nice improvement!', reactions: [{ emoji: '💛', count: 1 }] },
  ],
  jordan: [
    { id: 'j1', author: 'jordan', time: 'Yesterday', text: 'Hey, do you have the latest designs for the workspace switcher? Ready to start hooking it up.', reactions: [] },
    { id: 'j2', author: 'self', time: 'Yesterday', text: 'Yep! They are in the project files. I will drop the link in a sec.', reactions: [] },
  ],
  sam: [
    { id: 's1', author: 'sam', time: 'Yesterday', text: 'Can you take a look at the project overview when you have a moment? Your feedback would be great.', reactions: [] },
  ],
}

function readSavedMessages() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return saved ? { ...initialMessages, ...JSON.parse(saved) } : initialMessages
  } catch (error) {
    console.error('Could not load saved chat messages.', error)
    return initialMessages
  }
}

function Avatar({ personId, size = 'normal', showStatus = false }) {
  const person = people.find((item) => item.id === personId) || {
    name: 'You',
    initials: 'YO',
    color: 'navy',
    status: 'online',
  }

  return (
    <span
      className={`avatar avatar--${person.color} avatar--${size}`}
      aria-label={person.name}
      title={person.name}
    >
      {person.initials}
      {showStatus && <span className={`avatar__status avatar__status--${person.status}`} />}
    </span>
  )
}

function App() {
  const [conversations, setConversations] = useState(initialConversations)
  const [activeId, setActiveId] = useState('design')
  const [activeTab, setActiveTab] = useState('Channels')
  const [messagesByConversation, setMessagesByConversation] = useState(readSavedMessages)
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [modal, setModal] = useState('')
  const [newChannelName, setNewChannelName] = useState('')
  const [newChannelDescription, setNewChannelDescription] = useState('')
  const [showDetails, setShowDetails] = useState(true)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [storageWarning, setStorageWarning] = useState(false)
  const [showScrollButton, setShowScrollButton] = useState(false)
  const [attachmentName, setAttachmentName] = useState('')
  const fileInputRef = useRef(null)
  const messageListRef = useRef(null)
  const searchInputRef = useRef(null)
  const activeConversation = conversations.find((item) => item.id === activeId)
  const activeMessages = messagesByConversation[activeId] || []
  const activePerson = people.find((person) => person.id === activeConversation?.personId)

  const visibleConversations = useMemo(() => {
    const searchValue = search.trim().toLowerCase()
    return conversations.filter((conversation) => {
      const matchesTab =
        activeTab === 'Channels'
          ? conversation.type === 'channel'
          : conversation.type === 'dm'
      const matchesSearch =
        !searchValue ||
        conversation.name.toLowerCase().includes(searchValue) ||
        (conversation.type === 'channel' &&
          (conversation.description || '').toLowerCase().includes(searchValue))
      return matchesTab && matchesSearch
    })
  }, [activeTab, conversations, search])

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messagesByConversation))
      setStorageWarning(false)
    } catch (error) {
      console.error('Could not save chat messages.', error)
      setStorageWarning(true)
    }
  }, [messagesByConversation])

  useEffect(() => {
    const list = messageListRef.current
    if (list) list.scrollTop = list.scrollHeight
    setShowScrollButton(false)
  }, [activeId, activeMessages.length])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
      if (event.key === 'Escape') {
        setModal('')
        setMobileSidebarOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleSend = (event) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text && !attachmentName) return

    const message = {
      id: `message-${Date.now()}`,
      author: 'self',
      time: new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date()),
      text: text || `Shared ${attachmentName}`,
      attachment: attachmentName || undefined,
      reactions: [],
    }

    setMessagesByConversation((current) => ({
      ...current,
      [activeId]: [...(current[activeId] || []), message],
    }))
    setDraft('')
    setAttachmentName('')
  }

  const handleReaction = (messageId, emoji) => {
    setMessagesByConversation((current) => ({
      ...current,
      [activeId]: (current[activeId] || []).map((message) => {
        if (message.id !== messageId) return message
        const existing = message.reactions.find((reaction) => reaction.emoji === emoji)
        return {
          ...message,
          reactions: existing
            ? message.reactions.map((reaction) =>
                reaction.emoji === emoji
                  ? { ...reaction, count: reaction.count + 1, reacted: true }
                  : reaction,
              )
            : [...message.reactions, { emoji, count: 1, reacted: true }],
        }
      }),
    }))
  }

  const handleCreateChannel = (event) => {
    event.preventDefault()
    const name = newChannelName.trim().toLowerCase().replace(/\s+/g, '-')
    if (!name) return
    const id = `channel-${Date.now()}`
    setConversations((current) => [
      ...current,
      {
        id,
        type: 'channel',
        name,
        group: 'Channels',
        description: newChannelDescription.trim() || 'A new space for the team.',
        members: 1,
        unread: 0,
      },
    ])
    setMessagesByConversation((current) => ({ ...current, [id]: [] }))
    setActiveTab('Channels')
    setActiveId(id)
    setNewChannelName('')
    setNewChannelDescription('')
    setModal('')
  }

  const handleUpdateChannel = (event) => {
    event.preventDefault()
    const name = newChannelName.trim().toLowerCase().replace(/\s+/g, '-')
    if (!name || !activeConversation) return
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === activeConversation.id
          ? {
              ...conversation,
              name,
              description: newChannelDescription.trim() || 'A new space for the team.',
            }
          : conversation,
      ),
    )
    setNewChannelName('')
    setNewChannelDescription('')
    setModal('')
  }

  const handleStartDm = (person) => {
    let dm = conversations.find(
      (conversation) =>
        conversation.type === 'dm' && conversation.personId === person.id,
    )
    if (!dm) {
      dm = {
        id: person.id,
        type: 'dm',
        name: person.name,
        personId: person.id,
        unread: 0,
      }
      setConversations((current) => [...current, dm])
      setMessagesByConversation((current) => ({ ...current, [dm.id]: [] }))
    }
    setActiveTab('Direct messages')
    setActiveId(dm.id)
    setSearch('')
    setModal('')
  }

  const handleMessageScroll = () => {
    const list = messageListRef.current
    if (!list) return
    setShowScrollButton(
      list.scrollHeight - list.scrollTop - list.clientHeight > 160,
    )
  }

  const channelGroups = [...new Set(visibleConversations.map((item) => item.group).filter(Boolean))]

  return (
    <main className="app-shell">
      <aside className="workspace-rail" aria-label="Workspace navigation">
        <button className="workspace-logo" aria-label="StackFlow home">
          <span className="logo-mark"><span /><span /><span /></span>
        </button>
        <div className="rail-divider" />
        <button className="rail-item rail-item--active" aria-label="Messages" title="Messages">
          <MessageCircle size={19} />
          <span className="rail-indicator" />
        </button>
        <button className="rail-item" aria-label="Inbox" title="Inbox">
          <Inbox size={19} />
          <span className="rail-badge">3</span>
        </button>
        <button className="rail-item" aria-label="Projects" title="Projects">
          <Zap size={19} />
        </button>
        <button className="rail-item" aria-label="Calendar" title="Calendar">
          <CalendarDays size={19} />
        </button>
        <button
          className="rail-item mobile-menu-toggle"
          onClick={() => setMobileSidebarOpen((current) => !current)}
          aria-label={mobileSidebarOpen ? 'Close chat navigation' : 'Open chat navigation'}
          aria-expanded={mobileSidebarOpen}
          title={mobileSidebarOpen ? 'Close chat navigation' : 'Open chat navigation'}
        >
          <Menu size={19} />
        </button>
        <div className="rail-spacer" />
        <button className="rail-item" aria-label="Help" title="Help">
          <CircleHelp size={19} />
        </button>
        <button className="rail-profile" aria-label="Your profile">
          <Avatar personId="self" size="small" showStatus />
        </button>
      </aside>

      <aside
        className={`conversation-sidebar ${mobileSidebarOpen ? 'is-mobile-open' : ''}`}
        aria-label="Chat navigation"
      >
        <div className="workspace-switcher">
          <div className="workspace-avatar">S</div>
          <div className="workspace-info">
            <strong>StackFlow</strong>
            <span>Product workspace</span>
          </div>
          <ChevronDown size={16} className="workspace-chevron" />
        </div>

        <div className="search-box" role="search" onClick={() => searchInputRef.current?.focus()}>
          <Search size={15} />
          <input
            id="conversation-search"
            ref={searchInputRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search anything"
            aria-label="Search channels and conversations"
          />
          <kbd>⌘ K</kbd>
        </div>

        <nav className="sidebar-nav" aria-label="Conversation type">
          <button
            className={`sidebar-nav__item ${activeTab === 'Channels' ? 'is-selected' : ''}`}
            onClick={() => setActiveTab('Channels')}
          >
            <Hash size={16} />
            <span>Channels</span>
            <span className="nav-count">5</span>
          </button>
          <button
            className={`sidebar-nav__item ${activeTab === 'Direct messages' ? 'is-selected' : ''}`}
            onClick={() => setActiveTab('Direct messages')}
          >
            <MessageCircle size={16} />
            <span>Direct messages</span>
            <span className="nav-count">3</span>
          </button>
        </nav>

        <div className="conversation-list-heading">
          <span>{activeTab}</span>
          {activeTab === 'Channels' ? (
            <button
              className="icon-button icon-button--small"
              onClick={() => {
                setNewChannelName('')
                setNewChannelDescription('')
                setModal('channel')
              }}
              aria-label="Create a channel"
              title="Create a channel"
            >
              <Plus size={16} />
            </button>
          ) : (
            <button className="icon-button icon-button--small" onClick={() => setModal('dm')} aria-label="Start a direct message" title="Start a direct message">
              <MessageSquarePlus size={16} />
            </button>
          )}
        </div>

        <div className="conversation-list">
          {activeTab === 'Channels' ? (
            channelGroups.length ? channelGroups.map((group) => (
              <section className="conversation-group" key={group}>
                <button className="group-heading">
                  <ChevronDown size={13} />
                  <span>{group}</span>
                </button>
                {visibleConversations.filter((item) => item.group === group).map((conversation) => (
                  <button
                    key={conversation.id}
                    className={`conversation-item ${activeId === conversation.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setActiveId(conversation.id)
                      setMobileSidebarOpen(false)
                    }}
                  >
                    <Hash size={15} className="conversation-item__hash" />
                    <span className="conversation-item__name">{conversation.name}</span>
                    {conversation.unread > 0 && <span className="unread-count">{conversation.unread}</span>}
                  </button>
                ))}
              </section>
            )) : <div className="empty-list">No channels match your search.</div>
          ) : (
            <section className="conversation-group">
              {visibleConversations.map((conversation) => (
                <button
                  key={conversation.id}
                  className={`dm-item ${activeId === conversation.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setActiveId(conversation.id)
                    setMobileSidebarOpen(false)
                  }}
                >
                  <Avatar personId={conversation.personId} size="small" showStatus />
                  <span className="dm-item__name">{conversation.name}</span>
                  {conversation.unread > 0 && <span className="unread-dot" />}
                </button>
              ))}
              {!visibleConversations.length && <div className="empty-list">No conversations match your search.</div>}
            </section>
          )}
        </div>

        <button className="invite-card" onClick={() => setModal('dm')}>
          <span className="invite-card__icon"><Users size={16} /></span>
          <span><strong>Better together</strong><small>Bring your team into the loop</small></span>
          <ArrowUpRight size={14} />
        </button>
      </aside>

      {mobileSidebarOpen && (
        <button
          className="mobile-sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close chat navigation"
        />
      )}

      <section className="chat-panel" aria-label="Chat conversation">
        {activeConversation ? (
          <>
            <header className="chat-header">
              <div className="chat-header__title">
                {activeConversation.type === 'channel' ? (
                  <span className="header-hash"><Hash size={18} /></span>
                ) : (
                  <Avatar personId={activeConversation.personId} size="small" showStatus />
                )}
                <div>
                  <h1>{activeConversation.type === 'channel' ? activeConversation.name : activeConversation.name}</h1>
                  <p>
                    {activeConversation.type === 'channel'
                      ? <><span className="online-dot" /> {activeConversation.members} members <span className="header-dot">·</span> {activeConversation.description}</>
                      : <><span className={`online-dot ${activePerson?.status === 'away' ? 'online-dot--away' : ''}`} /> {activePerson?.status === 'online' ? 'Active now' : activePerson?.status === 'away' ? 'Away' : 'Last seen recently'}</>}
                  </p>
                </div>
              </div>
              <div className="chat-header__actions">
                <div className="header-avatars" aria-label="Online team members">
                  <Avatar personId="maya" size="tiny" />
                  <Avatar personId="jordan" size="tiny" />
                  <Avatar personId="sam" size="tiny" />
                  <span className="header-avatars__count">+5</span>
                </div>
                <button className="icon-button header-action" aria-label="Start a call" title="Start a call">
                  <Video size={17} />
                </button>
                <button className={`icon-button header-action ${showDetails ? 'is-on' : ''}`} onClick={() => setShowDetails((current) => !current)} aria-label="Toggle conversation details" title="Conversation details">
                  <Menu size={18} />
                </button>
                <button className="icon-button header-action more-button" aria-label="More conversation options" title="More options">
                  <MoreHorizontal size={19} />
                </button>
              </div>
            </header>

            <div className="pinned-banner">
              <span className="pinned-banner__icon"><Bookmark size={13} fill="currentColor" /></span>
              <strong>Design critique</strong>
              <span className="pinned-banner__text">Thursday, 2:30 PM · Bring your latest work</span>
              <button aria-label="View pinned message"><ChevronRight size={15} /></button>
            </div>

            <div className="message-list" ref={messageListRef} onScroll={handleMessageScroll} aria-live="polite">
              {activeMessages.map((message, index) => {
                const person = people.find((item) => item.id === message.author)
                const previous = activeMessages[index - 1]
                const compact = previous && previous.author === message.author && previous.time === message.time
                const isNewDay =
                  index === 0 ||
                  (message.time === 'Yesterday') !== (previous?.time === 'Yesterday')
                return (
                  <Fragment key={message.id}>
                  {isNewDay && (
                    <div className="history-divider">
                      <span />
                      <button>{message.time === 'Yesterday' ? 'Yesterday' : 'Today'} <ChevronDown size={12} /></button>
                      <span />
                    </div>
                  )}
                  <article className={`message ${message.author === 'self' ? 'message--self' : ''} ${compact ? 'message--compact' : ''}`}>
                    {compact ? <span className="message__gutter-time">{message.time}</span> : (
                      <Avatar personId={message.author} />
                    )}
                    <div className="message__content">
                      {!compact && (
                        <div className="message__meta">
                          <strong>{message.author === 'self' ? 'You' : person?.name || 'Teammate'}</strong>
                          {message.author === 'self' && <span className="you-badge">you</span>}
                          <time>{message.time}</time>
                        </div>
                      )}
                      <p>{message.text}</p>
                      {message.attachment && (
                        <div className="message-attachment">
                          <span className="attachment-icon"><FileText size={17} /></span>
                          <span><strong>{message.attachment}</strong><small>Shared file</small></span>
                          <button aria-label="Open attachment"><ArrowDown size={15} /></button>
                        </div>
                      )}
                      {message.reactions.length > 0 && (
                        <div className="reactions">
                          {message.reactions.map((reaction) => (
                            <button
                              key={reaction.emoji}
                              className={`reaction ${reaction.reacted ? 'is-reacted' : ''}`}
                              onClick={() => handleReaction(message.id, reaction.emoji)}
                              aria-label={`React with ${reaction.emoji}`}
                            >
                              <span>{reaction.emoji}</span>{reaction.count}
                            </button>
                          ))}
                          <button className="add-reaction" onClick={() => handleReaction(message.id, '🙌')} aria-label="Add a reaction"><Smile size={14} /></button>
                        </div>
                      )}
                    </div>
                    <div className="message__hover-actions" aria-label="Message actions">
                      <button onClick={() => handleReaction(message.id, '👍')} aria-label="React with thumbs up">👍</button>
                      <button onClick={() => handleReaction(message.id, '💛')} aria-label="React with heart">💛</button>
                      <button aria-label="Reply to message"><MessageCircle size={14} /></button>
                      <button aria-label="More message actions"><MoreHorizontal size={16} /></button>
                    </div>
                  </article>
                  </Fragment>
                )
              })}
              {activeMessages.length === 0 && (
                <div className="empty-conversation">
                  <span className="empty-conversation__icon"><MessageCircle size={20} /></span>
                  <h2>This is the beginning</h2>
                  <p>Start the conversation with a note, an idea, or a simple hello.</p>
                </div>
              )}
            </div>

            {showScrollButton && (
              <button className="scroll-to-bottom" onClick={() => messageListRef.current?.scrollTo({ top: messageListRef.current.scrollHeight, behavior: 'smooth' })}>
                <ArrowDown size={15} /> New messages
              </button>
            )}

            {storageWarning && (
              <p className="storage-warning" role="status">Messages could not be saved in this browser. They will be lost when you close this tab.</p>
            )}

            <div className="composer-wrap">
              <form className="composer" onSubmit={handleSend}>
                {attachmentName && (
                  <div className="composer-attachment">
                    <FileText size={14} /> {attachmentName}
                    <button type="button" onClick={() => setAttachmentName('')} aria-label="Remove attachment"><X size={14} /></button>
                  </div>
                )}
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      handleSend(event)
                    }
                  }}
                  placeholder={`Message ${activeConversation.type === 'channel' ? `#${activeConversation.name}` : activeConversation.name}`}
                  aria-label="Write a message"
                  rows={1}
                />
                <div className="composer__toolbar">
                  <div className="composer__tools">
                    <input
                      className="visually-hidden"
                      ref={fileInputRef}
                      type="file"
                      onChange={(event) => {
                        setAttachmentName(event.target.files?.[0]?.name || '')
                        event.target.value = ''
                      }}
                      aria-label="Choose an attachment"
                    />
                    <button type="button" className="composer-tool composer-tool--add" onClick={() => fileInputRef.current?.click()} aria-label="Attach a file" title="Attach a file"><Plus size={17} /></button>
                    <span className="composer-divider" />
                    <button type="button" className="composer-tool" onClick={() => setDraft((value) => `${value}${value ? ' ' : ''}😊`)} aria-label="Add an emoji" title="Add an emoji"><Smile size={17} /></button>
                    <button type="button" className="composer-tool" onClick={() => setDraft((value) => `${value}${value ? ' ' : ''}@`)} aria-label="Mention a teammate" title="Mention a teammate">@</button>
                    <button type="button" className="composer-tool composer-tool--link" onClick={() => setDraft((value) => `${value}${value ? ' ' : ''}https://`)} aria-label="Add a link" title="Add a link"><Link2 size={16} /></button>
                  </div>
                  <div className="composer__send">
                    <span>Shift + Enter for a new line</span>
                    <button type="submit" className="send-button" disabled={!draft.trim() && !attachmentName} aria-label="Send message" title="Send message">
                      <Send size={15} />
                    </button>
                  </div>
                </div>
              </form>
              <p className="composer-hint"><strong>Tip:</strong> Use <kbd>@</kbd> to mention someone or <kbd>#</kbd> to link a channel</p>
            </div>
          </>
        ) : (
          <div className="empty-conversation"><h2>Pick a conversation</h2></div>
        )}
      </section>

      {showDetails && activeConversation && (
        <aside className="details-sidebar" aria-label="Conversation details">
          <div className="details-header">
            <strong>Details</strong>
            <button className="icon-button icon-button--small" onClick={() => setShowDetails(false)} aria-label="Close details"><X size={16} /></button>
          </div>
          <div className="details-about">
            <div className={`details-cover ${activeConversation.type === 'dm' ? 'details-cover--dm' : ''}`}>
              {activeConversation.type === 'channel' ? <Hash size={24} /> : <Avatar personId={activeConversation.personId} size="large" showStatus />}
            </div>
            <h2>{activeConversation.type === 'channel' ? `# ${activeConversation.name}` : activeConversation.name}</h2>
            <p>{activeConversation.type === 'channel' ? activeConversation.description : activePerson?.role}</p>
            {activeConversation.type === 'channel' && (
              <button
                className="edit-topic"
                onClick={() => {
                  setNewChannelName(activeConversation.name)
                  setNewChannelDescription(activeConversation.description)
                  setModal('edit-channel')
                }}
              >
                Edit channel details
              </button>
            )}
          </div>
          {activeConversation.type === 'channel' ? (
            <>
              <div className="details-section">
                <button className="details-section__heading"><span>Members</span><span>{activeConversation.members} <ChevronRight size={14} /></span></button>
                <div className="member-stack">
                  {people.slice(0, 4).map((person) => <Avatar key={person.id} personId={person.id} size="small" showStatus />)}
                  <button className="member-add" onClick={() => setModal('dm')} aria-label="Add a member"><Plus size={15} /></button>
                </div>
                <button className="text-link" onClick={() => setModal('dm')}>View all members</button>
              </div>
              <div className="details-section">
                <button className="details-section__heading"><span>Pinned messages</span><span>1 <ChevronRight size={14} /></span></button>
                <button className="pinned-item">
                  <span className="pinned-item__icon"><Bookmark size={14} /></span>
                  <span><strong>Design critique</strong><small>Thursday, 2:30 PM · Maya Chen</small></span>
                </button>
              </div>
              <div className="details-section">
                <button className="details-section__heading"><span>Shared files</span><span>2 <ChevronRight size={14} /></span></button>
                <div className="shared-file"><span className="file-icon file-icon--figma">F</span><span><strong>Composer explorations</strong><small>Today · Maya Chen</small></span></div>
                <div className="shared-file"><span className="file-icon file-icon--pdf">PDF</span><span><strong>Research notes.pdf</strong><small>Yesterday · Taylor Brooks</small></span></div>
              </div>
            </>
          ) : (
            <>
              <div className="details-section details-section--dm">
                <span className="details-section__label">ABOUT</span>
                <div className="detail-row"><span>Role</span><strong>{activePerson?.role}</strong></div>
                <div className="detail-row"><span>Time zone</span><strong>San Francisco, CA</strong></div>
              </div>
              <div className="details-section">
                <button className="details-section__heading"><span>Shared files</span><span>0 <ChevronRight size={14} /></span></button>
                <p className="no-shared-files">Files shared in this chat will show up here.</p>
              </div>
            </>
          )}
          <button className="details-notifications"><Bell size={15} /><span>Notifications</span><span className="notification-state">On</span></button>
        </aside>
      )}

      {modal && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setModal('')}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal__header">
              <div>
                <span className="modal__eyebrow">{modal === 'dm' ? 'YOUR TEAM' : 'YOUR WORKSPACE'}</span>
                <h2 id="modal-title">{modal === 'dm' ? 'Start a conversation' : modal === 'edit-channel' ? 'Edit channel details' : 'Create a channel'}</h2>
              </div>
              <button className="icon-button" onClick={() => setModal('')} aria-label="Close dialog"><X size={18} /></button>
            </div>
            {modal !== 'dm' ? (
              <form className="modal-form" onSubmit={modal === 'edit-channel' ? handleUpdateChannel : handleCreateChannel}>
                <label htmlFor="channel-name">Channel name</label>
                <div className="modal-input modal-input--channel"><Hash size={16} /><input id="channel-name" value={newChannelName} onChange={(event) => setNewChannelName(event.target.value)} placeholder="e.g. launch-planning" autoFocus required /></div>
                <label htmlFor="channel-description">Description <span>Optional</span></label>
                <textarea id="channel-description" value={newChannelDescription} onChange={(event) => setNewChannelDescription(event.target.value)} placeholder="What is this channel for?" rows={3} />
                <p className="modal-note"><span className="online-dot" /> Everyone in StackFlow can find and join this channel.</p>
                <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setModal('')}>Cancel</button><button className="button-primary" type="submit">{modal === 'edit-channel' ? 'Save changes' : 'Create channel'}</button></div>
              </form>
            ) : (
              <div className="people-picker">
                <p>Choose a teammate to start a direct message.</p>
                {people.map((person) => (
                  <button className="people-picker__person" key={person.id} onClick={() => handleStartDm(person)}>
                    <Avatar personId={person.id} size="normal" showStatus />
                    <span><strong>{person.name}</strong><small>{person.role}</small></span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  )
}

export default App
