const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const AWS = require("aws-sdk");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const session = require("express-session");

dotenv.config();

const app = express();
const PORT = process.env.SERVER_PORT || 5006;

/*
========================================
🔧 MIDDLEWARE
========================================
*/
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3002",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "x-device-id"],
  }),
);

app.use(
  session({
    name: process.env.SESSION_NAME || "cmx_qa_session",
    secret: process.env.SESSION_SECRET || "super_secret_key",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false, // ⚠️ true only in HTTPS
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 12, // 12 hours
    },
  }),
);

/*
========================================
☁️ AWS CONFIG (GLOBAL)
========================================
*/
AWS.config.update({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
});

const s3 = new AWS.S3();
const BUCKET_NAME = "cmxdrqarecordings";

/*
========================================
📁 UPLOAD SETUP (GLOBAL)
========================================
*/
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const timestamp = Date.now();
    const safeName = file.originalname.replace(/\s+/g, "_");
    cb(null, `${timestamp}_${safeName}`);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/jpg",
      "video/mp4",
      "video/webm",
      "audio/mpeg",
      "audio/wav",
      "audio/mp3",
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file type"), false);
    }
  },
});

/*
========================================
🌐 GLOBAL HELPERS
========================================
*/
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3002";

const extractEmails = (s = "") =>
  s
    .split(/\s*;\s*/g)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = x.match(/<([^>]+)>/);
      return m ? m[1] : x;
    });

/*
========================================
🌍 MAKE GLOBAL (IMPORTANT)
========================================
*/
app.locals.s3 = s3;
app.locals.upload = upload;
app.locals.BUCKET_NAME = BUCKET_NAME;
app.locals.extractEmails = extractEmails;
app.locals.FRONTEND_URL = FRONTEND_URL;

/*
========================================
🏠 ROOT CHECK
========================================
*/
app.get("/", (req, res) => {
  res.send("QA Portal DR Backend Running");
});

/*
========================================
🔐 AUTH
========================================
*/
app.use("/api", require("./services/authOtpAPI"));

/*
========================================
📡 API ROUTES
========================================
*/
app.use("/api", require("./services/qaLookupAPI"));
app.use("/api", require("./services/employeeAPI"));
app.use("/api", require("./services/qaFormsAPI"));
app.use("/api", require("./services/qaAuditAPI"));
app.use("/api", require("./services/trainingAPI"));
app.use("/api", require("./services/registrationAPI"));

/*
========================================
👤 ADMIN
========================================
*/
app.use("/api/admin", require("./services/useradminAPI"));

/*
========================================
❌ GLOBAL ERROR HANDLER
========================================
*/
app.use((err, req, res, next) => {
  console.error("❌ Global Error:", err);

  if (err.message === "Unsupported file type") {
    return res.status(400).json({ error: "Unsupported file type" });
  }

  if (err.name === "MulterError") {
    return res.status(400).json({ error: err.message });
  }

  return res.status(500).json({
    error: "Something went wrong",
    details: err.message,
  });
});

/*
========================================
🚀 START SERVER
========================================
*/
app.listen(PORT, () => {
  console.log(`🚀 QA Portal DR Backend running on port ${PORT}`);
});
