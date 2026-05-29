const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const nodemailer = require("nodemailer");

const OTP_EXPIRY_MINUTES = 3;
const MAX_VERIFY_ATTEMPTS = 5;
const GENERIC_AUTH_MESSAGE = "Invalid credentials or authentication request.";
const IFVALID_AUTH_MESSAGE = "If the request is valid, an OTP will be sent.";

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  return forwarded ? forwarded.split(",")[0].trim() : req.ip;
}

const transporter = nodemailer.createTransport({
  host: "email-smtp.us-east-1.amazonaws.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

function getUserAgent(req) {
  return req.headers["user-agent"] || "unknown";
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

router.post("/register", async (req, res) => {
  const { email, firstname, lastname, phone_num } = req.body;

  if (!email || !firstname || !lastname || !phone_num) {
    return res
      .status(400)
      .json({ success: false, message: "Missing required fields." });
  }

  const connection = await db.getConnection();
  try {
    const [existing] = await connection.query(
      `SELECT email FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr WHERE email = ?`,
      [email],
    );

    if (existing.length > 0) {
      connection.release(); // ✅ RELEASE BEFORE RETURN
      return res.status(200).json({
        success: true,
        message: IFVALID_AUTH_MESSAGE,
      });
    }

    // ✅ Registration will continue via OTP → don't insert anything yet
    connection.release(); // ✅ STILL RELEASE after successful check

    return res.status(202).json({
      success: true,
      message: IFVALID_AUTH_MESSAGE,
    });
  } catch (err) {
    console.error("❌ Error in /api/register:", err);
    connection.release(); // ✅ Ensure release here too
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

router.post("/sendOTP-register", async (req, res) => {
  const { emailAddress, firstname } = req.body;
  const firstName = firstname || "User";
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!emailAddress) {
    return res.status(400).json({
      success: false,
      message: "Email is required.",
    });
  }

  try {
    // ✅ CHECK IF USER ALREADY EXISTS
    const [existing] = await db.execute(
      `SELECT email FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr WHERE email = ? LIMIT 1`,
      [emailAddress],
    );

    if (existing.length > 0) {
      const fakeChallengeId = crypto.randomUUID();
      const fakeExpires = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60000);

      await writeAuditLog({
        email: emailAddress,
        eventType: "SEND_OTP_REGISTER",
        status: "DENIED",
        ipAddress: ip,
        userAgent: ua,
        details: "Email already registered",
      });

      return res.status(200).json({
        success: true,
        message: IFVALID_AUTH_MESSAGE,
        challengeId: fakeChallengeId,
        expiresAt: fakeExpires,
      });
    }

    await db.execute(
      `UPDATE 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       SET status = 'expired'
       WHERE email = ? AND status = 'pending'`,
      [emailAddress],
    );

    // ✅ reuse OTP logic (same as your sendOTP)
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await bcrypt.hash(otp, 10);
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60000);

    await db.execute(
      `INSERT INTO 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       (challenge_id, email, otp_hash, status, attempt_count, max_attempts, requested_ip, requested_user_agent, expires_at)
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

    return res.json({
      success: true,
      challengeId,
      expiresAt,
    });
  } catch (err) {
    console.error("SEND OTP REGISTER error:", err);

    return res.status(500).json({
      success: false,
      message: "Failed to send OTP.",
    });
  }
});

router.post("/verifyOTP-register", async (req, res) => {
  const {
    challengeId,
    otp,
    firstname,
    lastname,
    phone_num,
    middlename = "",
  } = req.body;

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
      `SELECT * FROM 0006_cmx_auth_handler_qaportal_dr.auth_otp_challenges_qaportal_dr
       WHERE challenge_id = ? LIMIT 1`,
      [challengeId],
    );

    if (!rows.length) {
      return res.status(400).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    const c = rows[0];

    // ✅ check OTP validity
    if (c.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    if (new Date() > new Date(c.expires_at)) {
      return res.status(400).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    const match = await bcrypt.compare(String(otp).trim(), c.otp_hash);

    if (!match) {
      return res.status(401).json({
        success: false,
        message: GENERIC_AUTH_MESSAGE,
      });
    }

    // ✅ INSERT USER
    const id = crypto.randomUUID();

    await db.execute(
      `INSERT INTO 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
      (id, email, phone_num, firstname, middlename, lastname, created_datetime, employeestatus)
      VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)`,
      [id, c.email, phone_num, firstname, middlename, lastname, "Regular"],
    );

    // ✅ GET USER BACK
    const [userRows] = await db.execute(
      `SELECT * FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr WHERE email = ? LIMIT 1`,
      [c.email],
    );

    const sessionUser = buildUser(userRows[0]);

    // ✅ CREATE SESSION (same as login)
    return req.session.regenerate((err) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: "Session error",
        });
      }

      req.session.user = sessionUser;
      req.session.authenticated = true;

      req.session.save(() => {
        return res.json({
          success: true,
          user: sessionUser,
        });
      });
    });
  } catch (err) {
    console.error("VERIFY REGISTER OTP error:", err);
    return res.status(500).json({
      success: false,
      message: "Registration failed.",
    });
  }
});

module.exports = router;
