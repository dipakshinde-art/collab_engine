import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';

interface Doc {
  _id: string;
  title: string;
  updatedAt: string;
  owner: { _id: string; displayName: string };
}

export default function Home() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const navigate = useNavigate();

  const { user, logout: authLogout } = useAuth();

  useEffect(() => {
    api.get('/api/documents').then(({ data }) => setDocs(data));
  }, []);

  const logout = async () => {
    await authLogout();
    navigate('/login');
  };

  const createDoc = async () => {
    const { data } = await api.post('/api/documents', { title: 'Untitled Document' });
    navigate(`/doc/${data._id}`);
  };

  const deleteDoc = async (id: string) => {
    setDeletingId(id);
    setConfirmId(null);
    try {
      await api.delete(`/api/documents/${id}`);
      setDocs((prev) => prev.filter((d) => d._id !== id));
    } catch {
      alert('Failed to delete document.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f7f7f8' }}>

      {/* Top bar */}
      <div style={{
        background: '#fff', borderBottom: '1px solid #eee',
        padding: '0 32px', height: 56,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <span style={{ fontWeight: 700, fontSize: 18, color: '#3182CE' }}>CollaboDoc</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 14, color: '#4b5563' }}>👤 {user?.displayName ?? ''}</span>
          <button
            onClick={logout}
            style={{ padding: '6px 16px', background: 'none', border: '1px solid #e5e7eb', borderRadius: 7, cursor: 'pointer', fontSize: 13, color: '#6b7280', fontWeight: 500 }}
          >
            Log out
          </button>
        </div>
      </div>

      {/* Document list */}
      <div style={{ maxWidth: 720, margin: '40px auto', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, color: '#111827' }}>My Documents</h1>
          <button
            onClick={createDoc}
            style={{ padding: '10px 20px', background: '#3182CE', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}
          >
            + New Document
          </button>
        </div>

        {docs.length === 0 && (
          <p style={{ color: '#999' }}>No documents yet. Create one to get started.</p>
        )}

        {docs.map((doc) => {
          const isOwner = doc.owner?._id === user?._id;

          return (
            <div
              key={doc._id}
              style={{
                padding: '16px 20px', background: '#fff', borderRadius: 10,
                marginBottom: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
                display: 'flex', alignItems: 'center', gap: 12,
              }}
            >
              {/* Clickable title area */}
              <div
                onClick={() => navigate(`/doc/${doc._id}`)}
                style={{ flex: 1, cursor: 'pointer', minWidth: 0 }}
              >
                <div style={{ fontWeight: 500, fontSize: 15, color: '#1a1a2e', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {doc.title}
                </div>
                <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 3 }}>
                  {isOwner ? 'Owner' : `Shared by ${doc.owner?.displayName ?? 'someone'}`}
                  {' · '}
                  {new Date(doc.updatedAt).toLocaleDateString()}
                </div>
              </div>

              {/* Delete — owner only, two-step confirm */}
              {isOwner && (
                confirmId === doc._id ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                    <span style={{ fontSize: 12, color: '#374151' }}>Delete?</span>
                    <button
                      onClick={() => deleteDoc(doc._id)}
                      disabled={deletingId === doc._id}
                      style={{ padding: '4px 12px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
                    >
                      {deletingId === doc._id ? '…' : 'Yes'}
                    </button>
                    <button
                      onClick={() => setConfirmId(null)}
                      style={{ padding: '4px 10px', background: 'none', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer', fontSize: 12, color: '#6b7280' }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={(e) => { e.stopPropagation(); setConfirmId(doc._id); }}
                    title="Delete document"
                    style={{ padding: '5px 10px', background: 'none', border: '1px solid #fca5a5', borderRadius: 6, cursor: 'pointer', color: '#dc2626', fontSize: 18, lineHeight: 1, flexShrink: 0 }}
                  >
                    🗑
                  </button>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
