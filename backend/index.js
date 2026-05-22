const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const AWS = require("aws-sdk");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const session = require("express-session");

// 🔴 REDIS
const { createClient } = require("redis");
const { RedisStore: SessionStore } = require("connect-redis");
const { RedisStore: RateLimitRedisStore } = require("rate-limit-redis");

// 🔐 SECURITY
const helmet = require("helmet");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

dotenv.config();

/*
========================================
🔥 GLOBAL ERROR HANDLERS
========================================
*/
process.on("uncaughtException", (err) => {
  console.error("🔥 UNCAUGHT EXCEPTION:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("🔥 UNHANDLED REJECTION:", err);
});

const app = express();
const PORT = process.env.SERVER_PORT || 5006;

/*
========================================
🔧 MIDDLEWARE
========================================
*/
app.use(express.json());
app.set("trust proxy", 1);

const FRONTEND_URL = process.env.FRONTEND_URL;
const isProduction = process.env.NODE_ENV === "production";
const allowedConnectSrc = ["'self'", FRONTEND_URL].filter(Boolean);

app.use(
  helmet({
    frameguard: {
      action: "deny",
    },
    noSniff: true,
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https:"],
        imgSrc: ["'self'", "data:", "https:"],
        fontSrc: ["'self'", "data:", "https:"],
        connectSrc: allowedConnectSrc,
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],

        // Only force upgrade in QAT/PROD.
        // This avoids localhost http issues during development.
        ...(isProduction ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  next();
});

app.use(
  cors({
    origin: [FRONTEND_URL],
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "x-device-id"],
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

const redisClient = createClient({
  socket: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT) || 6379,
  },
});

redisClient.on("error", (err) => {
  console.error("❌ Redis Error:", err);
});

async function startServer() {
  try {
    await redisClient.connect();
    console.log("✅ Redis connected");

    /*
    ========================================
    🧠 SESSION
    ========================================
    */
    const redisStore = new SessionStore({
      client: redisClient,
      prefix: "cmx:",
    });

    app.use(
      session({
        name: process.env.SESSION_NAME,
        store: redisStore,
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax", // OK now (same domain)
          maxAge: 1000 * 60 * 60 * 12,
        },
      }),
    );

    /*
    ========================================
    🔥 RATE LIMITERS
    ========================================
    */
    const otpLimiter = rateLimit({
      store: new RateLimitRedisStore({
        sendCommand: (...args) => redisClient.sendCommand(args),
        prefix: "otp:",
      }),
      windowMs: 10 * 60 * 1000, // 10 minutes
      max: 5,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) =>
        `${req.body?.emailAddress || "noemail"}_${ipKeyGenerator(req.ip)}`,
    });

    const generalLimiter = rateLimit({
      store: new RateLimitRedisStore({
        sendCommand: (...args) => redisClient.sendCommand(args),
        prefix: "general:",
      }),
      windowMs: 5 * 60 * 1000,
      max: 150,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => req.session?.user?.id || ipKeyGenerator(req.ip),
    });

    const uploadLimiter = rateLimit({
      store: new RateLimitRedisStore({
        sendCommand: (...args) => redisClient.sendCommand(args),
        prefix: "upload:",
      }),
      windowMs: 5 * 60 * 1000,
      max: 100,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        error:
          "Too many save or upload attempts. Please try again in a few minutes.",
      },
      keyGenerator: (req) => {
        if (req.session?.user?.id) {
          return `user:${req.session.user.id}`;
        }
        return `ip:${ipKeyGenerator(req.ip)}`;
      },
    });

    /*
    ========================================
    📦 ROUTES
    ========================================
    */

    app.use("/api/sendOTP", otpLimiter);

    // 🚫 CRITICAL: skip limiter for multipart
    app.use("/api", (req, res, next) => {
      const contentType = req.headers["content-type"] || "";

      // 📦 If multipart (form + upload)
      if (contentType.startsWith("multipart/form-data")) {
        return uploadLimiter(req, res, next); // ✅ NOT bypass
      }

      // 🔐 Everything else
      return generalLimiter(req, res, next);
    });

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
    🚀 START
    ========================================
    */
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error("❌ Failed to start server:", err);
    process.exit(1);
  }
}

startServer();
