# Canvas LMS — Remote MCP Server

A Remote MCP server that connects **Claude / Cowork** to your Canvas LMS instance.
Once deployed, you can ask Claude things like:

- "What assignments are due this week?"
- "Show me my grades in Biology 101"
- "Summarize the latest announcements in my courses"
- "List all modules in course 12345"

---

## Tools Exposed

| Tool | Description |
|---|---|
| `list_courses` | List all active courses |
| `get_course` | Full details for a course (syllabus, teachers, etc.) |
| `list_modules` | All modules + items for a course |
| `list_assignments` | All assignments sorted by due date |
| `get_assignment` | Full assignment details + rubric |
| `get_my_grades` | Your current grade & score in a course |
| `list_announcements` | Recent announcements |
| `list_discussions` | Discussion topics |
| `get_discussion` | A discussion thread with replies |
| `get_upcoming_due_dates` | Upcoming events and to-dos across all courses |

---

## Prerequisites

- Node.js 18+
- A Canvas LMS account with API access
- A [Render](https://render.com) or [Railway](https://railway.app) account (free tier works)

---

## Step 1 — Get Your Canvas API Token

1. Log into Canvas
2. Go to **Account → Settings**
3. Scroll to **Approved Integrations** → click **+ New Access Token**
4. Give it a name (e.g., `Claude MCP`) and click **Generate Token**
5. Copy the token — you won't see it again

---

## Step 2 — Deploy to Render

### Option A: One-click via render.yaml (recommended)

1. Push this project to a GitHub repository
2. Go to [https://dashboard.render.com](https://dashboard.render.com) → **New Web Service**
3. Connect your GitHub repo
4. Render will detect `render.yaml` automatically
5. In **Environment Variables**, set:
   - `CANVAS_BASE_URL` → your Canvas URL (e.g. `https://school.instructure.com`)
   - `CANVAS_API_TOKEN` → the token from Step 1
   - `MCP_SECRET` → Render auto-generates this; **copy its value** for Step 3
6. Click **Deploy**
7. Once live, your server URL will be something like:
   `https://canvas-lms-mcp.onrender.com`

### Option B: Deploy to Railway

1. Install Railway CLI: `npm i -g @railway/cli`
2. `railway login && railway init`
3. Set environment variables in the Railway dashboard
4. `railway up`

---

## Step 3 — Connect to Claude / Cowork

1. Open **Claude desktop app**
2. Go to **Settings → Connectors** (or **Plugins → Add Custom MCP**)
3. Choose **Remote MCP** and enter:
   - **SSE URL**: `https://canvas-lms-mcp.onrender.com/sse`
   - **Auth Header**: `Authorization: Bearer <your MCP_SECRET value>`
4. Save — Claude will now have access to all Canvas tools!

---

## Local Development

```bash
# 1. Clone and install
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your CANVAS_BASE_URL and CANVAS_API_TOKEN

# 3. Start the server
npm run dev
# → Listening on http://localhost:3000

# 4. Test health check
curl http://localhost:3000/health
```

To test locally with Claude, use a tunneling tool like [ngrok](https://ngrok.com):
```bash
ngrok http 3000
# Use the https:// URL ngrok gives you as your SSE URL
```

---

## Security Notes

- Always set `MCP_SECRET` in production — it prevents unauthorized access to your Canvas data
- The Canvas API token is stored as a server-side environment variable and never exposed to clients
- Use HTTPS (Render provides this automatically)
- Canvas tokens can be revoked at any time from **Account → Settings → Approved Integrations**

---

## Troubleshooting

| Issue | Fix |
|---|---|
| `401 Unauthorized` from Canvas | Check your `CANVAS_API_TOKEN` is correct and not expired |
| `401 Unauthorized` from MCP server | Ensure `MCP_SECRET` in Claude matches the one in Render |
| Server sleeps after inactivity | Upgrade Render plan from **Free** to **Starter** ($7/mo) for always-on |
| Course not found | Use `list_courses` first to find the correct course ID |
