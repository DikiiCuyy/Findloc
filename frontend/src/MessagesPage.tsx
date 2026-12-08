import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, MessageCircle, Send, Store } from 'lucide-react';
import { api, getSessionUser, mediaUrl } from './api';
import { PageShell } from './components';

interface Conversation {
  id: number;
  umkmId: number;
  businessName: string;
  businessPhoto: string | null;
  customerName: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

interface ChatMessage {
  id: number;
  senderId: number;
  body: string;
  readAt: string | null;
  createdAt: string;
}

const timeText = (value: string | null) => value
  ? new Date(value).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  : '';

export default function MessagesPage() {
  const user = getSessionUser();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [messageError, setMessageError] = useState('');
  const messageEndRef = useRef<HTMLDivElement>(null);

  const conversationIdValue = Number(searchParams.get('conversation'));
  const conversationId = Number.isSafeInteger(conversationIdValue) && conversationIdValue > 0
    ? conversationIdValue
    : null;
  const businessId = searchParams.get('businessId');

  const loadConversations = useCallback(async () => {
    try {
      const rows = await api<Conversation[]>('/chat/conversations');
      setConversations(rows);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Daftar percakapan tidak dapat dimuat.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
    const timer = window.setInterval(() => { void loadConversations(); }, 12000);
    return () => window.clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => {
    if (!businessId) return;
    if (user?.role !== 'user' || !/^\d+$/.test(businessId) || Number(businessId) < 1) {
      setError('Hanya pelanggan yang dapat memulai percakapan dengan usaha.');
      setSearchParams({}, { replace: true });
      return;
    }

    let active = true;
    setStarting(true);
    api<{ id: number }>('/chat/conversations', {
      method: 'POST',
      body: JSON.stringify({ umkmId: Number(businessId) }),
    }).then(async ({ id }) => {
      if (!active) return;
      setStarting(false);
      setSearchParams({ conversation: String(id) }, { replace: true });
      await loadConversations();
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Percakapan tidak dapat dimulai.');
    }).finally(() => {
      if (active) setStarting(false);
    });
    return () => { active = false; };
  }, [businessId, loadConversations, setSearchParams, user?.role]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setMessageError('');
      return;
    }

    let active = true;
    let firstLoad = true;
    let refreshing = false;
    const refreshMessages = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const rows = await api<ChatMessage[]>(`/chat/conversations/${conversationId}/messages`);
        if (!active) return;
        setMessages(rows);
        setMessageError('');
        await api(`/chat/conversations/${conversationId}/read`, { method: 'PATCH' });
        void loadConversations();
      } catch (cause) {
        if (active) setMessageError(cause instanceof Error ? cause.message : 'Pesan tidak dapat dimuat.');
      } finally {
        if (active && firstLoad) {
          setLoadingMessages(false);
          firstLoad = false;
        }
        refreshing = false;
      }
    };

    setLoadingMessages(true);
    setMessages([]);
    void refreshMessages();
    const timer = window.setInterval(() => { void refreshMessages(); }, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [conversationId, loadConversations]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const selectedConversation = conversations.find((conversation) => conversation.id === conversationId);
  const otherName = selectedConversation
    ? user?.role === 'owner' ? selectedConversation.customerName : selectedConversation.businessName
    : '';

  const openConversation = (id: number) => {
    setSearchParams({ conversation: String(id) });
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !conversationId || sending) return;
    setSending(true);
    setMessageError('');
    try {
      const created = await api<ChatMessage>(`/chat/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      setMessages((current) => [...current, created]);
      setDraft('');
      await loadConversations();
    } catch (cause) {
      setMessageError(cause instanceof Error ? cause.message : 'Pesan gagal dikirim.');
    } finally {
      setSending(false);
    }
  };

  if (!user) return <Navigate to="/auth" replace />;
  if (user.role === 'admin') return <Navigate to="/workspace" replace />;

  return (
    <PageShell>
      <main className="page-wrap messages-page">
        <Link to="/workspace" className="back-link"><ArrowLeft size={16} /> Kembali ke ruang kerja</Link>
        <div className="messages-heading">
          <div><span className="eyebrow">RUANG OBROLAN FINDLOC</span><h1>Pesan <em>lokal.</em></h1><p>Tanyakan produk atau layanan langsung kepada mitra usaha.</p></div>
          <span className="messages-secure"><MessageCircle size={16} /> Percakapan pribadi</span>
        </div>

        {error && <div className="messages-error" role="alert">{error}</div>}
        <section className={`chat-layout${conversationId || starting ? ' chat-layout-open' : ''}`}>
          <aside className="chat-sidebar">
            <div className="chat-sidebar-heading"><div><span className="eyebrow">INBOX</span><h2>Percakapan</h2></div><span>{conversations.length}</span></div>
            {loadingList && !conversations.length
              ? <div className="chat-list-state">Memuat percakapan...</div>
              : conversations.length
                ? <div className="chat-conversation-list">{conversations.map((conversation) => {
                  const name = user?.role === 'owner' ? conversation.customerName : conversation.businessName;
                  return (
                    <button
                      type="button"
                      key={conversation.id}
                      className={`chat-conversation${conversation.id === conversationId ? ' active' : ''}`}
                      aria-pressed={conversation.id === conversationId}
                      onClick={() => openConversation(conversation.id)}
                    >
                      {conversation.businessPhoto
                        ? <img src={mediaUrl(conversation.businessPhoto)} alt="" />
                        : <span className="chat-avatar"><Store size={17} /></span>}
                      <span className="chat-conversation-copy"><b>{name}</b><small>{conversation.lastMessage || 'Mulai percakapan dengan mitra.'}</small></span>
                      <span className="chat-conversation-meta">{conversation.lastMessageAt && <time>{timeText(conversation.lastMessageAt)}</time>}{Number(conversation.unreadCount) > 0 && <i>{Number(conversation.unreadCount)}</i>}</span>
                    </button>
                  );
                })}</div>
                : <div className="chat-list-empty"><MessageCircle size={23} /><b>Belum ada percakapan</b><span>{user?.role === 'owner' ? 'Pesan pelanggan akan tampil di sini.' : 'Buka halaman usaha lalu pilih “Hubungi usaha” untuk memulai.'}</span><Link to="/">Jelajahi usaha <ArrowRight size={14} /></Link></div>}
          </aside>

          <section className="chat-thread">
            {starting ? <div className="chat-thread-empty"><span className="spinner" />Menyiapkan percakapan...</div>
              : selectedConversation ? <>
                <header className="chat-thread-header">
                  <button type="button" className="chat-mobile-back" onClick={() => setSearchParams({})} aria-label="Kembali ke daftar pesan"><ArrowLeft size={18} /></button>
                  <span className="chat-avatar">{user?.role === 'owner' ? <MessageCircle size={17} /> : <Store size={17} />}</span>
                  <div><b>{otherName}</b><small>{user?.role === 'owner' ? selectedConversation.businessName : 'Mitra usaha Findloc'}</small></div>
                  {user?.role === 'owner' && <Link to={`/umkm/${selectedConversation.umkmId}`} className="chat-business-link">Lihat usaha <ArrowRight size={14} /></Link>}
                </header>
                <div className="chat-messages">
                  {loadingMessages && !messages.length
                    ? <div className="chat-thread-empty">Memuat pesan...</div>
                    : messages.length
                      ? messages.map((message) => {
                        const own = message.senderId === user?.userId;
                        return <article key={message.id} className={`chat-bubble${own ? ' own' : ''}`}><p>{message.body}</p><time>{timeText(message.createdAt)}</time></article>;
                      })
                      : <div className="chat-thread-empty"><MessageCircle size={27} /><b>Mulai percakapan</b><span>Kirim pesan pertama untuk menghubungi {otherName}.</span></div>}
                  <div ref={messageEndRef} />
                </div>
                {messageError && <div className="chat-message-error" role="alert">{messageError}</div>}
                <form className="chat-composer" onSubmit={sendMessage}>
                  <textarea value={draft} maxLength={2000} rows={1} placeholder="Tulis pesan..." onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }} />
                  <small>{draft.length}/2000 · Enter untuk kirim</small>
                  <button className="button button-dark" type="submit" disabled={!draft.trim() || sending} aria-label="Kirim pesan">{sending ? <span className="spinner" /> : <Send size={17} />}<span>Kirim</span></button>
                </form>
              </> : <div className="chat-thread-empty">{messageError && <p className="chat-message-error" role="alert">{messageError}</p>}<MessageCircle size={31} /><b>Pilih percakapan</b><span>Pilih pesan dari daftar, atau hubungi usaha melalui halaman detail UMKM.</span></div>}
          </section>
        </section>
      </main>
    </PageShell>
  );
}
