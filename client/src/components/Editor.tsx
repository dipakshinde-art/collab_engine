import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createEditor, Descendant, Transforms, Node, BaseEditor } from 'slate';
import { Slate, Editable, withReact, ReactEditor } from 'slate-react';
import { withHistory, HistoryEditor } from 'slate-history';

// ── Type declarations ────────────────────────────────────────────────────────

type CustomText = { text: string };
type ParagraphElement = { type: 'paragraph'; children: CustomText[] };

declare module 'slate' {
  interface CustomTypes {
    Editor: BaseEditor & ReactEditor & HistoryEditor;
    Element: ParagraphElement;
    Text: CustomText;
  }
}

export type OTOp = {
  type: 'insert' | 'delete';
  position: number;
  content?: string;
  length?: number;
};

interface EditorProps {
  initialContent: string;
  onOperation: (op: OTOp) => void;
  remoteOp: (OTOp & { _id: number }) | null;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const toSlateValue = (text: string): Descendant[] => [
  { type: 'paragraph', children: [{ text }] },
];

// ── Component ────────────────────────────────────────────────────────────────

export default function CollabEditor({ initialContent, onOperation, remoteOp }: EditorProps) {
  // Keep a stable ref to onOperation so the editor.apply override below
  // (created once in useMemo) can always call the latest version without
  // needing to be recreated.
  const onOperationRef = useRef(onOperation);
  useEffect(() => { onOperationRef.current = onOperation; }, [onOperation]);

  // True while we are programmatically applying a remote op.
  // Prevents the editor.apply interception from echoing it back to the server.
  const isRemote = useRef(false);

  const editor = useMemo(() => {
    const e = withHistory(withReact(createEditor()));

    // Intercept every operation at the apply level — fired exactly once per op,
    // not duplicated across re-renders or selection changes like onChange is.
    const { apply } = e;
    e.apply = (op) => {
      apply(op); // Let Slate apply the op to its own state first

      if (isRemote.current) return; // Don't echo remote ops back to server

      if (op.type === 'insert_text') {
        onOperationRef.current({ type: 'insert', position: op.offset, content: op.text });
      } else if (op.type === 'remove_text') {
        onOperationRef.current({ type: 'delete', position: op.offset, length: op.text.length });
      }
      // set_selection, split_node, etc. are intentionally ignored
    };

    return e;
  }, []); // Created once — the ref keeps onOperation current

  // Apply an incoming remote operation to the Slate document
  useEffect(() => {
    if (!remoteOp) return;

    isRemote.current = true;
    try {
      const docLen = Node.string(editor.children[0] ?? { text: '' }).length;

      if (remoteOp.type === 'insert' && remoteOp.content) {
        const pos = Math.min(remoteOp.position, docLen);
        Transforms.insertText(editor, remoteOp.content, {
          at: { path: [0, 0], offset: pos },
        });
      } else if (remoteOp.type === 'delete' && remoteOp.length) {
        const start = Math.min(remoteOp.position, docLen);
        const end = Math.min(remoteOp.position + remoteOp.length, docLen);
        if (start < end) {
          Transforms.delete(editor, {
            at: {
              anchor: { path: [0, 0], offset: start },
              focus: { path: [0, 0], offset: end },
            },
          });
        }
      }
    } catch {
      // Out-of-bounds on concurrent rapid edits — safe to skip
    } finally {
      isRemote.current = false;
    }
  }, [remoteOp, editor]);

  // Override Enter: insert '\n' instead of splitting into a new paragraph node.
  // This keeps the document as a single paragraph so op.offset === absolute position.
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      Transforms.insertText(editor, '\n');
    }
  }, [editor]);

  // Override paste: insert as plain text to avoid split_node operations.
  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (text) Transforms.insertText(editor, text);
  }, [editor]);

  return (
    <Slate editor={editor} initialValue={toSlateValue(initialContent)}>
      <Editable
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        placeholder="Start typing to collaborate in real time..."
        style={{
          minHeight: 600,
          padding: '48px 56px',
          fontSize: 16,
          lineHeight: 1.85,
          outline: 'none',
          fontFamily: 'Georgia, "Times New Roman", serif',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          color: '#1a1a2e',
        }}
      />
    </Slate>
  );
}
