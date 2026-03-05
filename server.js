const express = require('express');
const multer  = require('multer');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
const { v4: uuidv4 } = require('uuid');

const app  = express();
const PORT = process.env.PORT || 3737;

// ── Directories ──────────────────────────────────────────────────────────────
const DATA_DIR    = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
[DATA_DIR, UPLOADS_DIR].forEach(d => fs.mkdirSync(d, { recursive: true }));

// ── CORS — allow the planner and any origin (public intake form) ─────────────
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.options('*', cors());

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files (for Anthony to download)
app.use('/files', express.static(UPLOADS_DIR));

// Serve the intake form and admin page as static files
app.use(express.static(path.join(__dirname, 'public')));

// ── Multer (file uploads) ────────────────────────────────────────────────────
// Assign submissionId before multer runs
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/submit') {
    req.submissionId = uuidv4();
  }
  next();
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const subId = req.submissionId || 'unknown';
    const dir = path.join(UPLOADS_DIR, subId);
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

// ── POST /submit ─────────────────────────────────────────────────────────────
app.post('/submit', (req, res) => {
  const subId = req.submissionId;

  upload.fields([
    { name: 'voice_doc_1', maxCount: 1 },
    { name: 'voice_doc_2', maxCount: 1 },
    { name: 'voice_doc_3', maxCount: 1 },
    { name: 'logo_file',   maxCount: 1 },
    { name: 'style_guide', maxCount: 1 },
  ])(req, res, (err) => {
    if (err) {
      console.error('Upload error:', err.message);
      return res.status(400).json({ error: err.message });
    }

    const body = req.body;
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

    const submission = {
      id:          subId,
      submittedAt: new Date().toISOString(),
      status:      'new',
      fields: {
        f_name:               body.f_name               || '',
        f_biz:                body.f_biz                || '',
        f_role:               body.f_role               || '',
        f_industry:           body.f_industry           || '',
        f_web:                body.f_web                || '',
        f_email:              body.f_email              || '',
        f_creds:              body.f_creds              || '',
        f_linkedin_personal:  body.f_linkedin_personal  || '',
        f_linkedin_biz:       body.f_linkedin_biz       || '',
        f_facebook_personal:  body.f_facebook_personal  || '',
        f_facebook_biz:       body.f_facebook_biz       || '',
        f_instagram:          body.f_instagram          || '',
        f_reddit:             body.f_reddit             || '',
        f_twitter:            body.f_twitter            || '',
        f_tiktok:             body.f_tiktok             || '',
        f_gmb:                body.f_gmb                || '',
      },
      files: filesMeta,
      notes: body.notes || ''
    };

    const filePath = path.join(DATA_DIR, `${subId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(submission, null, 2));

    console.log(`[${new Date().toISOString()}] New submission: ${subId} — ${submission.fields.f_name} / ${submission.fields.f_biz}`);

    res.json({ success: true, id: subId, message: 'Thank you! Your information has been received.' });
  });
});

// ── GET /api/submissions ─────────────────────────────────────────────────────
app.get('/api/submissions', (req, res) => {
  try {
    const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
    const submissions = files.map(f => {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
        return {
          id:          data.id,
          submittedAt: data.submittedAt,
          status:      data.status,
          name:        data.fields.f_name,
          business:    data.fields.f_biz,
          email:       data.fields.f_email,
          fileCount:   Object.keys(data.files || {}).length
        };
      } catch(e) { return null; }
    }).filter(Boolean);
    submissions.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
    res.json({ submissions });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/submission/:id ──────────────────────────────────────────────────
app.get('/api/submission/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    res.json(data);
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── PATCH /api/submission/:id/status ────────────────────────────────────────
app.patch('/api/submission/:id/status', (req, res) => {
  const filePath = path.join(DATA_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    data.status = req.body.status || data.status;
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    res.json({ success: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── DELETE /api/submission/:id ───────────────────────────────────────────────
app.delete('/api/submission/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  try {
    fs.unlinkSync(filePath);
    const uploadDir = path.join(UPLOADS_DIR, req.params.id);
    if (fs.existsSync(uploadDir)) fs.rmSync(uploadDir, { recursive: true });
    res.json({ success: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log(`PDFU Intake Server running on port ${PORT}`);
});