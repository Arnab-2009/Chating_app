# PulseChat — Full-Stack Real-Time Cross-Platform Messaging App

A complete, WhatsApp-inspired real-time messaging application built with **React + Vite + Tailwind CSS + Capacitor** on the frontend and **Node.js + Express + Socket.IO + Prisma (SQLite / PostgreSQL-ready)** on the backend.

---

## Features

- **Authentication & User Profiles**
  - Sign up and sign in with **username, email, or phone number** (JWT persistent sessions).
  - Editable profile: display name, custom **About** status, profile photo upload or initials avatar color picker.
  - Searchable user directory to start new 1-on-1 chats + **Group Chat** creation & member management.
- **Real-Time 1-on-1 & Group Messaging**
  - Low-latency bidirectional messaging over **Socket.IO** (`join_room`, `send_message`, `receive_message`, `typing`, `message_read`, `user_status`).
  - Real-time message status ticks: **Sent** (single grey check), **Delivered** (double grey checks), and **Read** (double blue checks).
  - Automatic offline message persistence and delivery-status sync on reconnect.
  - Live **"typing..."** indicators and **"online / last seen"** presence tracking.
- **Media & Rich Interactions**
  - Built-in emoji picker, image/file attachments with pre-send preview modal, image lightbox viewer, and downloadable file cards.
  - Reply-to-message quoting (with scroll-to-original), timestamps, and **Delete for me / Delete for everyone**.
- **Responsive Multi-Device UI (Web + PWA + Capacitor)**
  - **Desktop:** Split-screen layout with searchable sidebar, unread badge counters, and active conversation pane.
  - **Mobile:** Single-screen navigation with smooth back-button transitions (including Android hardware back button via `@capacitor/app`).
  - **Light & Dark Mode** toggle persisted locally.

---

## Project Structure

```text
Chat_App/
├── package.json              # Root scripts to run server + client together
├── server/
│   ├── .env.example          # Backend environment template
│   ├── prisma/
│   │   └── schema.prisma     # SQLite schema (ready to switch to PostgreSQL)
│   ├── src/
│   │   ├── app.js            # Express + Socket.IO app factory
│   │   ├── index.js          # Server entry point
│   │   ├── config/env.js     # Environment loader
│   │   ├── lib/              # Prisma client & DTO serializers
│   │   ├── middleware/       # JWT auth & Multer file upload
│   │   ├── routes/           # auth, users, conversations, messages, upload
│   │   └── socket/           # Socket.IO room, receipt, presence & typing handlers
│   └── tests/
│       └── realtime.test.js  # End-to-end API + Socket.IO integration tests
└── client/
    ├── .env.example          # Frontend environment template
    ├── capacitor.config.json # Capacitor config for Android & iOS
    ├── public/               # PWA manifest, icon & service worker
    └── src/
        ├── App.jsx           # Main shell, Socket.IO lifecycle & responsive routing
        ├── context/          # AuthContext & ThemeContext
        ├── lib/              # API client, Socket.IO client & formatters
        └── components/       # AuthScreen, Sidebar, ChatWindow, Modals, EmojiPicker
```

---

## Quick Start (Local Development)

### 1. Prerequisites
- **Node.js 20+** and **npm 9+**

### 2. Configure Environment Variables
Copy the environment templates if you want to customize secrets or ports (defaults are already ready for local dev):

```bash
# Server
cp server/.env.example server/.env

# Client (optional for web dev; Vite proxies /api, /uploads, and /socket.io automatically)
cp client/.env.example client/.env
```

### 3. Install Dependencies & Initialize SQLite Database
From the repository root:

```bash
npm run setup
```

*(This installs root, `/server`, and `/client` dependencies, generates the Prisma Client, and pushes the SQLite schema to `server/dev.db`.)*

### 4. Run Backend and Frontend with a Single Command

```bash
npm run dev
```

- **Frontend Web App:** http://localhost:5173
- **Backend API & Socket.IO:** http://localhost:4000

Open two browser windows (or a normal + incognito window), register two accounts, and start chatting in real time!

---

## Running Tests

Run the automated backend & real-time Socket.IO integration test suite:

```bash
npm test
```

---

## Switching to PostgreSQL / Supabase

The project includes a pre-built PostgreSQL / Supabase schema ([schema.postgresql.prisma](server/prisma/schema.postgresql.prisma)) with both `DATABASE_URL` and `DIRECT_URL` support for Supabase connection pooling:

1. Switch the active Prisma schema to PostgreSQL:
   ```bash
   npm --prefix server run db:use:postgres
   ```
   *(You can switch back to local SQLite anytime with `npm --prefix server run db:use:sqlite`.)*
2. Set `DATABASE_URL` and `DIRECT_URL` in `server/.env` (or your cloud host's environment variables):
   ```env
   DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"
   DIRECT_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres"
   ```
3. Generate the Prisma Client and push the schema:
   ```bash
   npm --prefix server run prisma:generate
   npm --prefix server run prisma:push
   ```

---

## Deploying Online (Supabase + Render/Railway + Vercel)

Ready-to-use deployment configs are included:
- **Render Blueprint:** `render.yaml` (provisions `pulsechat-server` + managed PostgreSQL, or point `DATABASE_URL` / `DIRECT_URL` to Supabase)
- **Railway Config:** `server/railway.json`
- **Vercel Config:** `client/vercel.json` (Vite SPA rewrites)

1. **Database (Supabase or Render Postgres):** Create a project and copy its Postgres connection string(s).
2. **Backend (Render or Railway):**
   - Root directory: `server`
   - Build command: `npm install && npm run db:use:postgres && npx prisma generate && npx prisma db push`
   - Start command: `npm start`
   - Env vars: `NODE_ENV=production`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CLIENT_ORIGINS=https://your-app.vercel.app,https://*.vercel.app,capacitor://localhost,http://localhost`
3. **Frontend (Vercel):**
   - Root directory: `client`
   - Framework preset: `Vite`
   - Env vars: `VITE_API_URL=https://your-backend-url.onrender.com` and `VITE_SOCKET_URL=https://your-backend-url.onrender.com`

---

## Packaging for Android & iOS (Capacitor)

1. Set `VITE_API_URL` and `VITE_SOCKET_URL` in `client/.env` to your reachable backend server URL (for example, `http://10.0.2.2:4000` for Android Emulator or your deployed `https://...` domain).
2. Add the native platform(s) inside `/client`:
   ```bash
   cd client
   npm run cap:add:android   # Requires Android Studio / SDK
   npm run cap:add:ios       # Requires macOS + Xcode
   ```
3. Build the React bundle and sync to native projects:
   ```bash
   npm run cap:sync
   ```
4. Open in Android Studio or Xcode to run on a device or export Play Store / App Store builds:
   ```bash
   npm run cap:android
   npm run cap:ios
   ```
