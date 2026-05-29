const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const { requireAuth } = require("../middleware/authMiddleware");

require("dotenv").config();

/*
========================================
⚙️ CONFIG
========================================
*/
const OTP_EXPIRY_MINUTES = 3;
const MAX_VERIFY_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const SESSION_COOKIE_NAME = process.env.SESSION_NAME || "cmx_qa_dr_session";
const GENERIC_AUTH_MESSAGE = "Invalid credentials or authentication request.";
const IFVALID_AUTH_MESSAGE = "If the request is valid, an OTP will be sent.";

/*
========================================
📧 EMAIL CONFIG
========================================
*/
const transporter = nodemailer.createTransport({
  host: "email-smtp.us-east-1.amazonaws.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

/*
========================================
🌐 REQUEST HELPERS
========================================
*/
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  return forwarded ? forwarded.split(",")[0].trim() : req.ip;
}

function getUserAgent(req) {
  return req.headers["user-agent"] || "unknown";
}

function generateFingerprint(req) {
  const ip = getClientIp(req) || "";
  const ua = getUserAgent(req) || "";
  const deviceId = req.headers["x-device-id"] || "unknown";

  return crypto
    .createHash("sha256")
    .update(`${ip}|${ua}|${deviceId}`)
    .digest("hex");
}

function buildUser(user) {
  const fullName = [user.firstname, user.middlename, user.lastname]
    .filter(Boolean)
    .join(" ")
    .trim();

  return {
    empId: user.employeeid,
    userid: user.email,
    userEmail: user.email,
    firstName: user.firstname,
    lastName: user.lastname,
    fullName,
    userLevel: user.user_role || "Agent",
    userStatus: user.employeestatus || "Active",
  };
}

/*
========================================
📝 AUDIT LOG
========================================
*/
async function writeAuditLog({
  email,
  eventType,
  status,
  ipAddress,
  userAgent,
  details,
}) {
  try {
    await db.execute(
      `INSERT INTO 0006_cmx_auth_handler_qaportal_dr.auth_audit_log_qaportal_dr
       (email, event_type, status, ip_address, user_agent, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        email || "UNKNOWN", // ✅ FIX HERE
        eventType,
        status,
        ipAddress,
        userAgent,
        details || "",
      ],
    );
  } catch (err) {
    console.error("Audit log error:", err.message);
  }
}

/*
========================================
📧 NEW DEVICE ALERT
========================================
*/
async function sendNewDeviceAlert({ toEmail, name, ip, userAgent }) {
  const now = new Date().toLocaleString();

  await transporter.sendMail({
    to: toEmail,
    from: "Callmax Solutions - Security Alert <noreply@callmaxsolutions.com>",
    subject: "⚠️ New QA Portal DR Login Detected",
    html: `
      <p>Hi ${name || "User"},</p>
      <p>We detected a login to your <strong>QA Portal DR</strong> account from a <strong>new device</strong>.</p>
      <p><strong>Details:</strong></p>
      <ul>
        <li><strong>IP Address:</strong> ${ip}</li>
        <li><strong>Device/Browser:</strong> ${userAgent}</li>
        <li><strong>Time:</strong> ${now}</li>
      </ul>
      <p>If this was <strong>not you</strong>, please report it to dream-devops@callmaxsolutions.com.</p>
      <br/>
      <p>— Callmax DREAM-DEVOPS Team</p>
    `,
  });
}

/*
========================================
👤 USER ACCESS
========================================
*/
router.get("/userAccess", requireAuth, async (req, res) => {
  const email = req.query.userid;

  if (!email) {
    return res.status(400).json({
      success: false,
      error: "Missing email parameter.",
    });
  }

  try {
    const [rows] = await db.execute(
      `SELECT 
        employeeid,
        email,
        firstname,
        middlename,
        lastname,
        user_role,
        employeestatus
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE email = ?
       LIMIT 1`,
      [email],
    );

    if (!rows.length) {
      return res.status(200).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    return res.status(200).json({
      success: true,
      user: buildUser(rows[0]),
    });
  } catch (error) {
    console.error("❌ Error fetching user access:", error);

    return res.status(500).json({
      success: false,
      error: "Database error",
      details: error.message,
    });
  }
});

/*
========================================
✅ CHECK EMAIL
========================================
*/

router.post("/check-email", async (req, res) => {
  const { email } = req.body;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!email) {
    return res.status(400).json({
      success: false,
      error: "Email is required",
    });
  }

  try {
    const [rows] = await db.execute(
      `SELECT 
        employeeid,
        email,
        firstname,
        middlename,
        lastname,
        user_role,
        employeestatus
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE email = ?
       LIMIT 1`,
      [email],
    );

    const allowedStatuses = ["Regular", "Probationary", "Maternity"];

    if (!rows.length || !allowedStatuses.includes(rows[0].employeestatus)) {
      await writeAuditLog({
        email,
        eventType: "CHECK_EMAIL",
        status: "DENIED",
        ipAddress: ip,
        userAgent: ua,
        details: `Access denied. Status: ${rows[0]?.employeestatus || "NOT_FOUND"}`,
      });

      return res.status(200).json({
        success: false,
        error: "Invalid credentials",
      });
    }

    await writeAuditLog({
      email,
      eventType: "CHECK_EMAIL",
      status: "SUCCESS",
      ipAddress: ip,
      userAgent: ua,
    });

    return res.json({
      success: true,
    });
  } catch (err) {
    console.error("Email check DB error:", err);

    await writeAuditLog({
      email,
      eventType: "CHECK_EMAIL",
      status: "ERROR",
      ipAddress: ip,
      userAgent: ua,
      details: err.message,
    });

    return res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

/*
========================================
🔐 SEND OTP
========================================
*/
router.post("/sendOTP", async (req, res) => {
  const { emailAddress } = req.body;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!emailAddress) {
    return res.status(400).json({
      success: false,
      message: "Email is required.",
    });
  }

  try {
    const [userRows] = await db.execute(
      `SELECT email, firstname, employeestatus
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE email = ?
       LIMIT 1`,
      [emailAddress],
    );

    const allowedStatuses = ["Regular", "Probationary", "Maternity"];
    const status = userRows[0]?.employeestatus?.trim();

    if (!userRows.length || !allowedStatuses.includes(status)) {
      const fakeChallengeId = crypto.randomUUID();
      const fakeExpires = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60000);

      await writeAuditLog({
        email: emailAddress,
        eventType: "SEND_OTP",
        status: "DENIED",
        ipAddress: ip,
        userAgent: ua,
        details: `Access denied. Status: ${status || "NOT_FOUND"}`,
      });

      return res.status(200).json({
        success: true,
        message: IFVALID_AUTH_MESSAGE,
        challengeId: fakeChallengeId,
        expiresAt: fakeExpires,
      });
    }

    const firstName = userRows[0].firstname || "User";

    const [recentRows] = await db.execute(
      `SELECT created_at
       FROM 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       WHERE email = ?
       ORDER BY created_at DESC
       LIMIT 1`,
      [emailAddress],
    );

    if (recentRows.length) {
      const lastCreated = new Date(recentRows[0].created_at).getTime();
      const now = Date.now();

      const diffSeconds = Math.floor((now - lastCreated) / 1000);

      // 🔥 GUARD AGAINST BAD DATA
      if (diffSeconds >= 0 && diffSeconds < RESEND_COOLDOWN_SECONDS) {
        return res.status(429).json({
          success: false,
          message: `Please wait ${
            RESEND_COOLDOWN_SECONDS - diffSeconds
          } seconds before requesting a new OTP.`,
        });
      }
    }

    await db.execute(
      `UPDATE 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       SET status = 'expired'
       WHERE email = ? AND status = 'pending'`,
      [emailAddress],
    );

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await bcrypt.hash(otp, 10);
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60000);

    await db.execute(
      `INSERT INTO 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       (
         challenge_id,
         email,
         otp_hash,
         status,
         attempt_count,
         max_attempts,
         requested_ip,
         requested_user_agent,
         expires_at
       )
       VALUES (?, ?, ?, 'pending', 0, ?, ?, ?, ?)`,
      [
        challengeId,
        emailAddress,
        otpHash,
        MAX_VERIFY_ATTEMPTS,
        ip,
        ua,
        expiresAt,
      ],
    );

    await transporter.sendMail({
      to: emailAddress,
      from: "Callmax Solutions <noreply@callmaxsolutions.com>",
      subject: "QA Portal DR – One-Time Password",
      html: `
        <div style="font-family: Arial, sans-serif; background:#f4f6f8; padding:20px;">
          <div style="max-width:520px; margin:auto; background:#ffffff; border-radius:8px; overflow:hidden;">
            <div style="background:#162950; color:#ffffff; padding:14px; text-align:center; font-weight:bold;">
              QA Portal DR
            </div>
            <div style="padding:25px; text-align:center; color:#333;">
              <p style="text-align:left;">Hi ${firstName},</p>
              <p>Use the code below to complete your sign-in:</p>
              <div style="font-size:32px; letter-spacing:6px; font-weight:bold; margin:20px 0;">
                ${otp}
              </div>
              <p style="font-size:14px;">
                This code will expire in <strong>${OTP_EXPIRY_MINUTES} minutes</strong>.
              </p>
              <p style="font-size:13px; color:#777; margin-top:15px;">
                If you did not request this code, report it to
                <a href="mailto:dream-devops@callmaxsolutions.com"> dream-devops@callmaxsolutions.com</a>.
              </p>
            </div>
            <div style="padding:18px; background:#fafafa; font-size:12px; text-align:center;">
              <strong>Powered by Callmax DREAM-DevOps</strong><br/>
              Callmax Solutions International Inc
            </div>
          </div>
        </div>
      `,
    });

    await writeAuditLog({
      email: emailAddress,
      eventType: "SEND_OTP",
      status: "SUCCESS",
      ipAddress: ip,
      userAgent: ua,
    });

    return res.json({
      success: true,
      message: IFVALID_AUTH_MESSAGE,
      challengeId,
      expiresAt,
    });
  } catch (err) {
    console.error("SEND OTP error:", err);

    await writeAuditLog({
      email: emailAddress,
      eventType: "SEND_OTP",
      status: "ERROR",
      ipAddress: ip,
      userAgent: ua,
      details: err.message,
    });

    return res.status(500).json({
      success: false,
      message: "Failed to send OTP.",
    });
  }
});

/*
========================================
🔓 VERIFY OTP
========================================
*/
router.post("/verifyOTP", async (req, res) => {
  const { challengeId, otp } = req.body;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!challengeId || !otp) {
    return res.status(400).json({
      success: false,
      message: "Missing OTP or session.",
    });
  }

  try {
    const [rows] = await db.execute(
      `SELECT *
       FROM 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       WHERE challenge_id = ?
       LIMIT 1`,
      [challengeId],
    );

    if (!rows.length) {
      return res.status(400).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    const c = rows[0];

    if (c.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    if (new Date() > new Date(c.expires_at)) {
      await db.execute(
        `UPDATE 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
         SET status = 'expired'
         WHERE challenge_id = ?`,
        [challengeId],
      );

      await writeAuditLog({
        email: c.email,
        eventType: "VERIFY_OTP",
        status: "EXPIRED",
        ipAddress: ip,
        userAgent: ua,
        details: "OTP expired",
      });

      return res.status(400).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    if (c.attempt_count >= c.max_attempts) {
      await writeAuditLog({
        email: c.email,
        eventType: "VERIFY_OTP",
        status: "LOCKED",
        ipAddress: ip,
        userAgent: ua,
        details: "Maximum attempts reached",
      });

      return res.status(429).json({
        success: false,
        message: "Too many attempts. Request new OTP.",
      });
    }

    const match = await bcrypt.compare(String(otp).trim(), c.otp_hash);

    if (!match) {
      const newCount = c.attempt_count + 1;

      await db.execute(
        `UPDATE 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
         SET attempt_count = ?, status = ?
         WHERE challenge_id = ?`,
        [
          newCount,
          newCount >= c.max_attempts ? "locked" : "pending",
          challengeId,
        ],
      );

      await writeAuditLog({
        email: c.email,
        eventType: "VERIFY_OTP",
        status: "FAILED",
        ipAddress: ip,
        userAgent: ua,
        details: `Invalid OTP attempt ${newCount}`,
      });

      return res.status(newCount >= c.max_attempts ? 429 : 401).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    await db.execute(
      `UPDATE 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       SET status = 'verified',
           verified_ip = ?,
           verified_user_agent = ?,
           verified_at = NOW()
       WHERE challenge_id = ?`,
      [ip, ua, challengeId],
    );

    const [userRows] = await db.execute(
      `SELECT *
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE email = ?
       LIMIT 1`,
      [c.email],
    );

    const allowedStatuses = ["Regular", "Probationary", "Maternity"];
    const status = userRows[0]?.employeestatus?.trim();

    if (!userRows.length || !allowedStatuses.includes(status)) {
      await writeAuditLog({
        email: c.email,
        eventType: "VERIFY_OTP",
        status: "DENIED",
        ipAddress: ip,
        userAgent: ua,
        details: `Access denied. Status: ${status || "NOT_FOUND"}`,
      });

      return res.status(403).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    const sessionUser = buildUser(userRows[0]);

    const fingerprint = generateFingerprint(req);

    const [devices] = await db.execute(
      `SELECT id
       FROM 0006_cmx_auth_handler_qaportal_dr.auth_user_devices
       WHERE user_email = ? AND fingerprint = ?
       LIMIT 1`,
      [c.email, fingerprint],
    );

    if (!devices.length) {
      await db.execute(
        `INSERT INTO 0006_cmx_auth_handler_qaportal_dr.auth_user_devices
         (user_email, fingerprint, ip_address, user_agent, is_trusted)
         VALUES (?, ?, ?, ?, ?)`,
        [c.email, fingerprint, ip, ua, 0],
      );

      await writeAuditLog({
        email: c.email,
        eventType: "NEW_DEVICE",
        status: "WARNING",
        ipAddress: ip,
        userAgent: ua,
        details: "New device detected",
      });

      await sendNewDeviceAlert({
        toEmail: c.email,
        name: userRows[0].firstname,
        ip,
        userAgent: ua,
      });
    } else {
      await db.execute(
        `UPDATE 0006_cmx_auth_handler_qaportal_dr.auth_user_devices
         SET last_used = NOW(),
             ip_address = ?,
             user_agent = ?
         WHERE id = ?`,
        [ip, ua, devices[0].id],
      );
    }

    return req.session.regenerate((err) => {
      if (err) {
        console.error("Session regenerate error:", err);

        return res.status(500).json({
          success: false,
          message: "Session error",
        });
      }

      req.session.user = sessionUser;
      req.session.authenticated = true;

      req.session.save(async (err) => {
        if (err) {
          console.error("Session save error:", err);

          await writeAuditLog({
            email: c.email,
            eventType: "VERIFY_OTP",
            status: "ERROR",
            ipAddress: ip,
            userAgent: ua,
            details: "Session save failed",
          });

          return res.status(500).json({
            success: false,
            message: "Session could not be saved",
          });
        }

        await writeAuditLog({
          email: c.email,
          eventType: "VERIFY_OTP",
          status: "SUCCESS",
          ipAddress: ip,
          userAgent: ua,
          details: "OTP verified and session created",
        });

        return res.json({
          success: true,
          user: sessionUser,
        });
      });
    });
  } catch (err) {
    console.error("VERIFY OTP error:", err);

    await writeAuditLog({
      email: null,
      eventType: "VERIFY_OTP",
      status: "ERROR",
      ipAddress: ip,
      userAgent: ua,
      details: err.message,
    });

    return res.status(500).json({
      success: false,
      message: "OTP verification failed.",
    });
  }
});

/*
========================================
📦 SESSION CHECK
========================================
*/
router.get("/session", (req, res) => {
  if (!req.session || !req.session.user || !req.session.authenticated) {
    return res.status(401).json({
      success: false,
      message: "No active session",
    });
  }

  return res.json({
    success: true,
    user: req.session.user,
  });
});

/*
========================================
🔓 LOGOUT
========================================
*/
router.post("/logout", async (req, res) => {
  const email = req.session?.user?.userEmail || null;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  req.session.destroy(async (err) => {
    if (err) {
      console.error("Logout error:", err);

      return res.status(500).json({
        success: false,
        message: "Logout failed",
      });
    }

    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
    });

    await writeAuditLog({
      email,
      eventType: "LOGOUT",
      status: "SUCCESS",
      ipAddress: ip,
      userAgent: ua,
      details: "User logged out",
    });

    return res.json({
      success: true,
      message: "Logged out successfully",
    });
  });
});

module.exports = router;
