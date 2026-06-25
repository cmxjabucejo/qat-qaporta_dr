const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { s3, BUCKET_NAME } = require("./utils/s3");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const session = require("express-session");

// 🔴 REDIS
const { createClient } = require("redis");
const { RedisStore: SessionStore } = require("connect-redis");
const { RedisStore: RateLimitRedisStore } = require("rate-limit-redis");

const { doubleCsrf } = require("csrf-csrf");
const cookieParser = require("cookie-parser");

// 🔐 SECURITY
const helmet = require("helmet");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { upload } = require("./utils/upload");

dotenv.config();

const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => process.env.SESSION_SECRET,
  // required in csrf-csrf v4
  getSessionIdentifier: (req) => req.sessionID,
  cookieName: "__Host-csrf-token",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
    path: "/",
  },
  size: 64,
  ignoredMethods: ["GET", "HEAD", "OPTIONS"],
});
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
app.use(express.urlencoded({ extended: true }));
app.set("trust proxy", 1);
app.use(cookieParser());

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
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "x-device-id",
      "X-CSRF-Token",
    ],
  }),
);

/*
========================================
☁️ AWS CONFIG (GLOBAL)
========================================
*/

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
        rolling: true,
        unset: "destroy",
        cookie: {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
          maxAge: 1000 * 60 * 60 * 12,
          path: "/",
        },
      }),
    );

    app.get("/api/csrf-token", (req, res) => {
      const csrfToken = generateCsrfToken(req, res);
      res.json({ csrfToken });
    });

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
        `${req.path}_${req.body?.emailAddress || "noemail"}_${ipKeyGenerator(req.ip)}`,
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
    app.use("/api/verifyOTP", otpLimiter);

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
    app.use("/api", require("./services/registrationAPI"));
    /*
========================================
📡 API ROUTES
========================================
*/
    app.use(doubleCsrfProtection);
    app.use("/api", require("./services/qaLookupAPI"));
    app.use("/api", require("./services/employeeAPI"));
    app.use("/api", require("./services/qaFormsAPI"));
    app.use("/api", require("./services/qaAuditAPI"));
    app.use("/api", require("./services/trainingAPI"));

    /*
========================================
👤 ADMIN
========================================
*/
    app.use("/api", require("./services/useradminAPI"));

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
