# Real-Time Collaborative Sync Engine

A Google Docs–style collaborative text editor where multiple users can edit
the same document at once and always converge to the same final state —
built **without** any pre-built CRDT library. Conflict resolution is
implemented from scratch using Operational Transformation (OT).

## Features
- 🔄 Real-time multi-user editing with sub-second sync (Socket.IO)
- 🧠 Hand-rolled Operational Transformation engine (insert/delete transform + apply)
- 📡 Offline edits merge correctly on reconnect — no data loss or duplication
- 🕘 Full edit history with revert-to-any-point-in-time (like Git for docs)
- ✅ Formal convergence tests — same edits applied in different orders,
  proven to produce identical results
- 🔐 JWT auth (register/login)
- 👥 Live presence indicators (cursor position, who's online) *(stretch goal)*

## Tech Stack
**Frontend:** React + TypeScript, Slate.js/TipTap, Zustand, Socket.IO-client
**Backend:** Node.js, Express, Socket.IO, JWT auth, bcrypt
**Database:** MongoDB (Mongoose) — documents, operations log, presence (TTL)

## Architecture
Client → Client OT engine → Socket.IO → Server OT engine (authoritative) →
MongoDB (snapshot + full operation log) → broadcast to all connected clients.

## How OT Convergence Works
Every edit is an operation `{ type, position, content/length, revision }`.
When two clients edit concurrently, the server transforms one operation
against the other so both sides apply changes in a way that produces an
identical final document, regardless of order.

## Getting Started
\`\`\`bash
git clone https://github.com/<your-username>/<repo-name>.git
cd <repo-name>

# server
cd server && npm install
cp .env.example .env   # add MONGO_URI, JWT_SECRET
npm run dev

# client (new terminal)
cd client && npm install
npm run dev
\`\`\`

## Running Tests
\`\`\`bash
cd server
npm test   # includes OT transform + convergence proof tests
\`\`\`

## Project Status
🚧 In progress — core OT engine and real-time sync implemented.
Stretch goals (structured docs, presence UI) in progress.

## License
MIT