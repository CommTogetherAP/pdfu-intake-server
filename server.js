const express  = require('express');
const multer   = require('multer');
const cors     = require('cors');
const path     = require('path');
const fs       = require('fs');
const { v4: uuidv4 } = require('uuid');
const { Pool } = require('pg');
const nodemailer = require('nodemailer');

const app  = express();
const PORT = process.env.PORT || 3737;

// ── PostgreSQL ────────────────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

// ── Email (Nodemailer) ────────────────────────────────────────────────────────
// Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS as Render env vars
// Works with Gmail App Password, Outlook, or any SMTP provider
const transporter = process.env.SMTP_HOST ? nodemailer.createTransport({
  host:   process.env.SMTP_HOST,
  port:   parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
}) : null;

async function sendNotificationEmail(submission) {
  if (!transporter) return;
  const fields = submission.fields;
  const fileList = Object.values(submission.files || {})
    .map(f => `• ${f.originalName}`).join('\n') || 'None';

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="background:#0d1b4b;color:white;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;">📥 New PDFU Intake Submission</h2>
        <p style="margin:4px 0 0;opacity:0.8;font-size:0.9rem;">${new Date(submission.submittedAt).toLocaleString('en-AU', {timeZone:'Australia/Sydney'})}</p>
      </div>
      <div style="background:#f8f9fa;padding:20px 24px;border:1px solid #e0e0e0;border-top:none;border-radius:0 0 8px 8px;">
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:8px 0;font-weight:700;color:#0d1b4b;width:160px;">Name</td><td style="padding:8px 0;">${fields.f_name || '—'}</td></tr>
          <tr style="background:#fff;"><td style="padding:8px 6px;font-weight:700;color:#0d1b4b;">Business</td><td style="padding:8px 6px;">${fields.f_biz || '—'}</td></tr>
          <tr><td style="padding:8px 0;font-weight:700;color:#0d1b4b;">Role</td><td style="padding:8px 0;">${fields.f_role || '—'}</td></tr>
          <tr style="background:#fff;"><td style="padding:8px 6px;font-weight:700;color:#0d1b4b;">Industry</td><td style="padding:8px 6px;">${fields.f_industry || '—'}</td></tr>
          <tr><td style="padding:8px 0;font-weight:700;color:#0d1b4b;">Email</td><td style="padding:8px 0;">${fields.f_email || '—'}</td></tr>
          <tr style="background:#fff;"><td style="padding:8px 6px;font-weight:700;color:#0d1b4b;">Website</td><td style="padding:8px 6px;">${fields.f_web ? `<a href="${fields.f_web}">${fields.f_web}</a>` : '—'}</td></tr>
          <tr><td style="padding:8px 0;font-weight:700;color:#0d1b4b;">Files Uploaded</td><td style="padding:8px 0;">${Object.keys(submission.files || {}).length} file(s)</td></tr>
        </table>
        ${fields.f_creds ? `<div style="margin-top:12px;padding:12px;background:#fff;border-left:3px solid #0d1b4b;"><strong>Credentials:</strong><br>${fields.f_creds}</div>` : ''}
        <div style="margin-top:16px;text-align:center;">
          <a href="https://pdfu-intake-server.onrender.com/api/submission/${submission.id}" 
             style="background:#0d1b4b;color:white;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:700;display:inline-block;">
            View Full Submission
          </a>
        </div>
        <p style="margin-top:16px;font-size:0.8rem;color:#888;">Open the PDFU Planner → click 📥 Submissions → Load to import this into your project.</p>
      </div>
    </div>`;

  try {
    await transporter.sendMail({
      from: `"PDFU Intake" <${process.env.SMTP_USER}>`,
      to:   process.env.NOTIFY_EMAIL || 'anthony@podcastsdoneforyou.com.au',
      subject: `📥 New Intake: ${fields.f_name || 'Unknown'} — ${fields.f_biz || 'Unknown'}`,
      html,
    });
    console.log(`[EMAIL] Notification sent for submission ${submission.id}`);
  } catch(e) {
    console.error('[EMAIL] Failed to send notification:', e.message);
  }
}

async function sendClientConfirmationEmail(submission) {
  if (!transporter) return;
  const fields = submission.fields;
  if (!fields.f_email) return;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="background:#0d1b4b;color:white;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;">✅ We've received your information!</h2>
      </div>
      <div style="background:#f8f9fa;padding:20px 24px;border:1px solid #e0e0e0;border-top:none;border-radius:0 0 8px 8px;">
        <p>Hi ${fields.f_name || 'there'},</p>
        <p>Thank you for completing the pre-session intake form. We've received all your information and will review it before our session.</p>
        <p>Here's a summary of what you submitted:</p>
        <ul>
          <li><strong>Name:</strong> ${fields.f_name || '—'}</li>
          <li><strong>Business:</strong> ${fields.f_biz || '—'}</li>
          <li><strong>Role:</strong> ${fields.f_role || '—'}</li>
          ${Object.keys(submission.files || {}).length > 0 ? `<li><strong>Files uploaded:</strong> ${Object.keys(submission.files).length} document(s)</li>` : ''}
        </ul>
        <p>If you need to update anything or have questions, please reply to this email.</p>
        <p>Looking forward to our session!</p>
        <p style="margin-top:20px;">Best regards,<br><strong>Podcasts Done For You</strong><br><a href="https://podcastsdoneforyou.com.au">podcastsdoneforyou.com.au</a></p>
      </div>
    </div>`;

  try {
    await transporter.sendMail({
      from: `"Podcasts Done For You" <${process.env.SMTP_USER}>`,
      to:   fields.f_email,
      subject: `✅ We've received your podcast intake form`,
      html,
    });
    console.log(`[EMAIL] Confirmation sent to ${fields.f_email}`);
  } catch(e) {
    console.error('[EMAIL] Failed to send confirmation:', e.message);
  }
}

// ── DB Init ───────────────────────────────────────────────────────────────────
async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS submissions (
        id           TEXT PRIMARY KEY,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        status       TEXT NOT NULL DEFAULT 'new',
        fields       JSONB NOT NULL DEFAULT '{}',
        files        JSONB NOT NULL DEFAULT '{}',
        notes        TEXT NOT NULL DEFAULT ''
      );
    `);
    console.log('[DB] Tables ready');
  } finally {
    client.release();
  }
}

// ── Directories ───────────────────────────────────────────────────────────────
const UPLOADS_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ── CORS ──────────────────────────────────────────────────────────────────────
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.options('*', cors());

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/files', express.static(UPLOADS_DIR));
app.use(express.static(path.join(__dirname, 'public')));

// ── Admin password middleware (optional) ──────────────────────────────────────
function adminAuth(req, res, next) {
  const adminPass = process.env.ADMIN_PASSWORD;
  if (!adminPass) return next(); // no password set = open
  const auth = req.headers['x-admin-password'] || req.query.password;
  if (auth === adminPass) return next();
  res.status(401).json({ error: 'Unauthorized' });
}

// ── Multer ────────────────────────────────────────────────────────────────────
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/submit') {
    req.submissionId = uuidv4();
  }
  next();
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOADS_DIR, req.submissionId || 'unknown');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only PDF, PNG, and JPG files are allowed.'));
  }
});

// ── POST /submit ──────────────────────────────────────────────────────────────
app.post('/submit', (req, res) => {
  const subId = req.submissionId;

  upload.fields([
    { name: 'voice_doc_1', maxCount: 1 },
    { name: 'voice_doc_2', maxCount: 1 },
    { name: 'voice_doc_3', maxCount: 1 },
    { name: 'logo_file',   maxCount: 1 },
    { name: 'style_guide', maxCount: 1 },
  ])(req, res, async (err) => {
    if (err) {
      console.error('Upload error:', err.message);
      return res.status(400).json({ error: err.message });
    }

    const body  = req.body;
    const files = req.files || {};

    const filesMeta = {};
    ['voice_doc_1','voice_doc_2','voice_doc_3','logo_file','style_guide'].forEach(field => {
      if (files[field] && files[field][0]) {
        const f = files[field][0];
        filesMeta[field] = {
          originalName: f.originalname,
          filename:     f.filename,
          size:         f.size,
          mimetype:     f.mimetype,
          url:          `/files/${subId}/${f.filename}`
        };
      }
    });

    const fields = {
      f_name:              body.f_name              || '',
      f_biz:               body.f_biz               || '',
      f_role:              body.f_role              || '',
      f_industry:          body.f_industry          || '',
      f_web:               body.f_web               || '',
      f_email:             body.f_email             || '',
      f_creds:             body.f_creds             || '',
      f_linkedin_personal: body.f_linkedin_personal || '',
      f_linkedin_biz:      body.f_linkedin_biz      || '',
      f_facebook_personal: body.f_facebook_personal || '',
      f_facebook_biz:      body.f_facebook_biz      || '',
      f_instagram:         body.f_instagram         || '',
      f_reddit:            body.f_reddit            || '',
      f_twitter:           body.f_twitter           || '',
      f_tiktok:            body.f_tiktok            || '',
      f_gmb:               body.f_gmb               || '',
    };

    try {
      await pool.query(
        `INSERT INTO submissions (id, submitted_at, status, fields, files, notes)
         VALUES ($1, NOW(), 'new', $2, $3, $4)`,
        [subId, JSON.stringify(fields), JSON.stringify(filesMeta), body.notes || '']
      );

      const submission = { id: subId, submittedAt: new Date().toISOString(), status: 'new', fields, files: filesMeta };
      console.log(`[${new Date().toISOString()}] New submission: ${subId} — ${fields.f_name} / ${fields.f_biz}`);

      // Send emails (non-blocking)
      sendNotificationEmail(submission).catch(console.error);
      sendClientConfirmationEmail(submission).catch(console.error);

      res.json({ success: true, id: subId, message: 'Thank you! Your information has been received.' });
    } catch(e) {
      console.error('DB error:', e.message);
      res.status(500).json({ error: 'Failed to save submission.' });
    }
  });
});

// ── GET /api/submissions ──────────────────────────────────────────────────────
app.get('/api/submissions', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, submitted_at, status,
              fields->>'f_name'  AS name,
              fields->>'f_biz'   AS business,
              fields->>'f_email' AS email,
              (SELECT count(*) FROM jsonb_object_keys(files))::int AS file_count
       FROM submissions
       ORDER BY submitted_at DESC`
    );
    const submissions = result.rows.map(r => ({
      id:          r.id,
      submittedAt: r.submitted_at,
      status:      r.status,
      name:        r.name,
      business:    r.business,
      email:       r.email,
      fileCount:   r.file_count,
    }));
    res.json({ submissions });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/submission/:id ───────────────────────────────────────────────────
app.get('/api/submission/:id', adminAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM submissions WHERE id = $1', [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const r = result.rows[0];
    res.json({
      id:          r.id,
      submittedAt: r.submitted_at,
      status:      r.status,
      fields:      r.fields,
      files:       r.files,
      notes:       r.notes,
    });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── PATCH /api/submission/:id/status ─────────────────────────────────────────
app.patch('/api/submission/:id/status', adminAuth, async (req, res) => {
  try {
    await pool.query(
      'UPDATE submissions SET status = $1 WHERE id = $2',
      [req.body.status, req.params.id]
    );
    res.json({ success: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── DELETE /api/submission/:id ────────────────────────────────────────────────
app.delete('/api/submission/:id', adminAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM submissions WHERE id = $1', [req.params.id]);
    const uploadDir = path.join(UPLOADS_DIR, req.params.id);
    if (fs.existsSync(uploadDir)) fs.rmSync(uploadDir, { recursive: true });
    res.json({ success: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
  } catch(e) {
    res.json({ status: 'ok', db: 'disconnected', error: e.message, timestamp: new Date().toISOString() });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────
initDB().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PDFU Intake Server running on port ${PORT}`);
    console.log(`Email notifications: ${transporter ? 'enabled' : 'disabled (set SMTP env vars)'}`);
  });
}).catch(err => {
  console.error('Failed to init DB:', err);
  process.exit(1);
});