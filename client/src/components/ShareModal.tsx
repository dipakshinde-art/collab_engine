import { useState } from 'react';
import api from '../utils/api';

interface ShareModalProps {
  documentId: string;
  onClose: () => void;
}

export default function ShareModal({ documentId, onClose }: ShareModalProps) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setMessage(null);
    try {
      await api.post(`/api/documents/${documentId}/collaborators`, { email: email.trim() });
      setMessage({ text: 'Collaborator added! They can now open this document.', ok: true });
      setEmail('');
    } catch (err: any) {
      setMessage({ text: err.response?.data?.message || 'Failed to add collaborator.', ok: false });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 14, padding: 32, width: 420, boxShadow: '0 12px 40px rgba(0,0,0,0.22)' }}>
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>Share Document</h2>
        <p style={{ color: '#666', fontSize: 14, marginBottom: 24 }}>
          Enter a registered user's email to give them edit access.
        </p>

        <input
          type="email"
          placeholder="collaborator@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          autoFocus
          style={{
            display: 'block', width: '100%', padding: '10px 14px',
            border: '1.5px solid #ddd', borderRadius: 8, fontSize: 14,
            marginBottom: 12, outline: 'none',
          }}
        />

        {message && (
          <p style={{ fontSize: 13, marginBottom: 12, color: message.ok ? '#38A169' : '#E53E3E' }}>
            {message.text}
          </p>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={handleAdd}
            disabled={loading || !email.trim()}
            style={{
              flex: 1, padding: '10px', background: loading ? '#90CDF4' : '#3182CE',
              color: '#fff', border: 'none', borderRadius: 8, cursor: loading ? 'not-allowed' : 'pointer', fontSize: 14,
            }}
          >
            {loading ? 'Adding...' : 'Add Collaborator'}
          </button>
          <button
            onClick={onClose}
            style={{ padding: '10px 18px', background: '#f0f0f0', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
