# PDFU Intake Server

Pre-session intake form server for the Podcasts Done For You Podcast Planner.

## What it does
- Hosts a client-facing intake form (no login required)
- Receives form submissions + file uploads
- Provides an admin panel for Anthony to view and load submissions into the Planner
- REST API consumed by the Podcast Planner PWA

## Endpoints
- `GET /` — Client intake form
- `GET /admin.html` — Admin panel
- `POST /submit` — Submit form data + files
- `GET /api/submissions` — List all submissions
- `GET /api/submission/:id` — Get full submission
- `PATCH /api/submission/:id/status` — Update status
- `DELETE /api/submission/:id` — Delete submission
- `GET /health` — Health check

## Deploy to Render
1. Fork/push this repo to GitHub
2. Create new Web Service on render.com
3. Connect the repo, set build command: `npm install`, start command: `npm start`
4. Deploy — free tier works fine

## Local development
```bash
npm install
npm start
# Server runs on http://localhost:3737
```