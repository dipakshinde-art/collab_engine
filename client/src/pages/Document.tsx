import { useState, useCallback, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import useDocument from '../hooks/useDocument';
import CollabEditor, { OTOp } from '../components/Editor';
import ShareModal from '../components/ShareModal';
import HistorySidebar from '../components/HistorySidebar';

export default function Document() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { content, contentKey, status, remoteOp, connectedUsers, sendOperation } = useDocument(id!);

  const [showShare, setShowShare] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [title, setTitle] = useState('Untitled Document');
  const [savingTitle, setSavingTitle] = useState(false);
  const { logout: authLogout } = useAuth();

  const logout = async () => {
    await authLogout();
    navigate('/login');
  };

  // Fetch document title from REST API
  useEffect(() => {
    if (!id) return;
    api.get(`/api/documents/${id}`)
      .then(({ data }) => setTitle(data.title))
      .catch(() => {});
  }, [id]);

  const handleTitleBlur = async () => {
    if (!title.trim()) return;
    setSavingTitle(true);
    try {
      await api.patch(`/api/documents/${id}`, { title });
    } catch {
      // non-critical
    } finally {
      setSavingTitle(false);
    }
  };

  const handleOperation = useCallback((op: OTOp) => {
    sendOperation(op);
  }, [sendOperation]);

  // ── Loading / error screens ──────────────────────────────────────────────

  if (status === 'loading') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#f7f7f8' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 40, height: 40, border: '3px solid #3182CE', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 16px' }} />
          <p style={{ color: '#666' }}>Connecting to document...</p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#f7f7f8' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#E53E3E', marginBottom: 16 }}>Could not load document.</p>
          <button onClick={() => navigate('/')} style={{ padding: '10px 20px', background: '#3182CE', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── Main editor view ─────────────────────────────────────────────────────

  return (
    <div style={{ minHeight: '100vh', background: '#f7f7f8', display: 'flex', flexDirection: 'column' }}>

      {/* ── Top bar ── */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 10,
        background: '#fff', borderBottom: '1px solid #eee',
        padding: '0 24px', height: 56,
        display: 'flex', alignItems: 'center', gap: 16,
        flexShrink: 0,
      }}>
        {/* Logo */}
        <span
          onClick={() => navigate('/')}
          style={{ cursor: 'pointer', color: '#3182CE', fontWeight: 700, fontSize: 17, whiteSpace: 'nowrap' }}
        >
          CollaboDoc
        </span>

        <span style={{ color: '#ddd' }}>|</span>

        {/* Inline title editor */}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={handleTitleBlur}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          style={{
            flex: 1, border: 'none', outline: 'none', fontSize: 15,
            fontWeight: 500, background: 'transparent', color: '#1a1a2e',
            minWidth: 0,
          }}
        />

        {savingTitle && <span style={{ fontSize: 12, color: '#999', whiteSpace: 'nowrap' }}>Saving...</span>}

        {/* Connected user avatars */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {connectedUsers.map((u) => (
            <div
              key={u.userId}
              title={`${u.displayName} is editing`}
              style={{
                width: 30, height: 30, borderRadius: '50%',
                background: u.color, color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 700, flexShrink: 0,
                border: '2px solid #fff', boxShadow: '0 1px 4px rgba(0,0,0,0.15)',
              }}
            >
              {u.displayName[0].toUpperCase()}
            </div>
          ))}
        </div>

        {/* History button */}
        <button
          onClick={() => setShowHistory((v) => !v)}
          style={{
            padding: '7px 16px',
            background: showHistory ? '#1a56db' : '#eff6ff',
            color: showHistory ? '#fff' : '#1d4ed8',
            border: '1px solid #bfdbfe',
            borderRadius: 7, cursor: 'pointer', fontSize: 13,
            fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0,
          }}
        >
          History
        </button>

        {/* Share button */}
        <button
          onClick={() => setShowShare(true)}
          style={{
            padding: '7px 16px', background: '#3182CE', color: '#fff',
            border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13,
            fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0,
          }}
        >
          Share
        </button>

        {/* Log out */}
        <button
          onClick={logout}
          style={{
            padding: '7px 14px', background: 'none', border: '1px solid #e5e7eb',
            borderRadius: 7, cursor: 'pointer', fontSize: 13,
            color: '#6b7280', whiteSpace: 'nowrap', flexShrink: 0,
          }}
        >
          Log out
        </button>
      </div>

      {/* ── Body: editor + optional history sidebar ── */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* Editor column */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '40px 24px 80px' }}>
          <div style={{ maxWidth: 860, margin: '0 auto' }}>
            <div style={{
              background: '#fff', borderRadius: 12,
              boxShadow: '0 2px 20px rgba(0,0,0,0.07)',
              minHeight: 700,
            }}>
              {/* key changes whenever the document is reverted or initially loaded,
                  forcing CollabEditor to remount with the correct initialContent */}
              <CollabEditor
                key={`${id}-${contentKey}`}
                initialContent={content}
                onOperation={handleOperation}
                remoteOp={remoteOp}
              />
            </div>

            <p style={{ textAlign: 'center', marginTop: 16, fontSize: 12, color: '#bbb' }}>
              All changes save automatically · {connectedUsers.length > 0
                ? `${connectedUsers.length} other${connectedUsers.length > 1 ? 's' : ''} editing`
                : 'Only you are editing'}
            </p>
          </div>
        </div>

        {/* History sidebar */}
        {showHistory && (
          <HistorySidebar
            documentId={id!}
            onClose={() => setShowHistory(false)}
          />
        )}
      </div>

      {/* ── Share modal ── */}
      {showShare && (
        <ShareModal documentId={id!} onClose={() => setShowShare(false)} />
      )}
    </div>
  );
}
