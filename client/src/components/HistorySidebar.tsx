import { useEffect, useState } from 'react';
import api from '../utils/api';

interface HistoryEntry {
  _id: string;
  revision: number;
  type: 'insert' | 'delete';
  content?: string;
  length?: number;
  position: number;
  timestamp: string;
  userId?: { displayName: string };
}

interface Props {
  documentId: string;
  onClose: () => void;
}

const timeAgo = (iso: string): string => {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const describeOp = (entry: HistoryEntry): string => {
  if (entry.type === 'insert' && entry.content) {
    const text = entry.content.replace(/\n/g, '↵');
    // Show up to 80 chars so full sentences are readable
    const preview = text.length > 80 ? text.slice(0, 80) + '…' : text;
    return `typed "${preview}"`;
  }
  if (entry.type === 'delete' && entry.length) {
    return `deleted ${entry.length} char${entry.length > 1 ? 's' : ''}`;
  }
  return 'edited';
};

export default function HistorySidebar({ documentId, onClose }: Props) {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api.get(`/api/documents/${documentId}/history?limit=80`)
      .then(({ data }) => {
        setHistory(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => {
        setError('Failed to load history');
        setLoading(false);
      });
  }, [documentId]);

  const handleRevert = async (entry: HistoryEntry) => {
    setRevertingId(entry._id);
    setConfirmId(null);
    setError('');
    try {
      await api.post(`/api/documents/${documentId}/revert`, { targetRevision: entry.revision });
      // Server broadcasts 'document-reverted' via socket — editor remounts automatically
      onClose();
    } catch (err: any) {
      setError(err.message || 'Revert failed');
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <aside style={styles.sidebar}>
      {/* Header */}
      <div style={styles.header}>
        <span style={styles.headerTitle}>Version History</span>
        <button onClick={onClose} style={styles.closeBtn} title="Close">✕</button>
      </div>

      {error && <p style={styles.error}>{error}</p>}

      {loading ? (
        <p style={styles.empty}>Loading history…</p>
      ) : history.length === 0 ? (
        <p style={styles.empty}>No operations recorded yet.</p>
      ) : (
        <ul style={styles.list}>
          {history.map((entry) => (
            <li key={entry._id} style={styles.item}>
              <div style={styles.itemTop}>
                <span style={styles.badge}>Rev {entry.revision}</span>
                <span style={styles.meta}>
                  {entry.userId?.displayName ?? 'Unknown'} · {timeAgo(entry.timestamp)}
                </span>
              </div>
              <div style={styles.desc}>{describeOp(entry)}</div>

              {confirmId === entry._id ? (
                <div style={styles.confirmRow}>
                  <span style={styles.confirmText}>Revert to this version?</span>
                  <button
                    onClick={() => handleRevert(entry)}
                    disabled={!!revertingId}
                    style={styles.confirmYes}
                  >
                    {revertingId === entry._id ? 'Reverting…' : 'Yes, revert'}
                  </button>
                  <button onClick={() => setConfirmId(null)} style={styles.confirmNo}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmId(entry._id)}
                  style={styles.revertBtn}
                  disabled={!!revertingId}
                >
                  Revert to here
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    width: 300,
    minWidth: 300,
    borderLeft: '1px solid #e5e7eb',
    background: '#fafafa',
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
    height: '100%',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 16px',
    borderBottom: '1px solid #e5e7eb',
    background: '#fff',
    position: 'sticky',
    top: 0,
  },
  headerTitle: {
    fontWeight: 600,
    fontSize: 14,
    color: '#111827',
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#6b7280',
    fontSize: 16,
    lineHeight: 1,
    padding: 4,
  },
  list: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
  },
  item: {
    padding: '12px 16px',
    borderBottom: '1px solid #f3f4f6',
    background: '#fff',
  },
  itemTop: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  badge: {
    background: '#eff6ff',
    color: '#1d4ed8',
    borderRadius: 4,
    padding: '1px 6px',
    fontSize: 11,
    fontWeight: 600,
  },
  meta: {
    color: '#9ca3af',
    fontSize: 11,
  },
  desc: {
    fontSize: 13,
    color: '#374151',
    marginBottom: 8,
    wordBreak: 'break-word',
    lineHeight: 1.5,
    fontStyle: 'italic',
  },
  revertBtn: {
    fontSize: 12,
    color: '#6b7280',
    background: 'none',
    border: '1px solid #d1d5db',
    borderRadius: 4,
    padding: '3px 10px',
    cursor: 'pointer',
  },
  confirmRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  confirmText: {
    fontSize: 12,
    color: '#374151',
  },
  confirmYes: {
    fontSize: 12,
    background: '#dc2626',
    color: '#fff',
    border: 'none',
    borderRadius: 4,
    padding: '3px 10px',
    cursor: 'pointer',
  },
  confirmNo: {
    fontSize: 12,
    background: 'none',
    border: '1px solid #d1d5db',
    borderRadius: 4,
    padding: '3px 10px',
    cursor: 'pointer',
    color: '#6b7280',
  },
  empty: {
    color: '#9ca3af',
    textAlign: 'center',
    marginTop: 40,
    fontSize: 13,
  },
  error: {
    color: '#dc2626',
    padding: '8px 16px',
    fontSize: 13,
  },
};
