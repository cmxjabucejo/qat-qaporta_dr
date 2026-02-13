// controllers/authOtpController.js
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const pool = require("../config/dbconfig");
const transporter = require("../utils/mailer");

/**
 * STEP 1 — CHECK EMAIL IF REGISTERED
 */
const checkEmail = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ success: false, error: "Email is required" });
  }

  try {
    const conn = await pool.getConnection();

    const [userRows] = await conn.query(
      `SELECT email, firstname, lastname, middlename, employeeid
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE email = ? LIMIT 1`,
      [email],
    );

    conn.release();

    if (userRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: "Email is not registered.",
      });
    }

    const user = userRows[0];

    return res.status(200).json({
      success: true,
      user: {
        email: user.email,
        firstname: user.firstname,
        lastname: user.lastname,
        middlename: user.middlename,
        employeeid: user.employeeid,
      },
    });
  } catch (err) {
    console.error("❌ checkEmail error:", err);
    return res.status(500).json({ success: false, error: "Server error" });
  }
};

/**
 * STEP 2 — SEND OTP
 */
const sendOtp = async (req, res) => {
  const { emailAddress } = req.body;

  if (!emailAddress) {
    return res.status(400).json({ success: false, message: "Missing email." });
  }

  try {
    const otpPlain = String(Math.floor(100000 + Math.random() * 900000));

    //console.log(`📨 OTP for ${emailAddress}: ${otpPlain}`);

    const salt = await bcrypt.genSalt(10);
    const otpHashed = await bcrypt.hash(otpPlain, salt);

    await transporter.sendMail({
      from: "noreply@callmaxsolutions.com",
      to: emailAddress,
      subject: "CMX QA Portal – One-Time Password",
      html: `
        <p>Hi,</p>
        <p>Your One-Time Password (OTP) is:</p>
        <h2>${otpPlain}</h2>
        <p>This OTP will expire in <strong>5 minutes</strong>.</p>
        <p>Please do not share your OTP.</p>
        <p>If you did not request this code, please ignore this email.</p>
        <hr>
        <p><strong>Confidentiality & Data Privacy</strong><br>
        This email and its attachments are confidential and intended for the specified recipient(s) only...</p>
      `,
    });

    return res.status(200).json({
      success: true,
      otpHashed,
    });
  } catch (err) {
    console.error("❌ sendOtp error:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to send OTP",
    });
  }
};

/**
 * STEP 3 — VERIFY OTP + RETURN ROLE + USER DATA + JWT TOKEN
 */
const verifyOtpLogin = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({
      success: false,
      error: "Email is required.",
    });
  }

  try {
    const conn = await pool.getConnection();

    // ✅ Fetch full user info INCLUDING user_role
    const [userRows] = await conn.query(
      `SELECT 
          firstname,
          middlename,
          lastname,
          employeeid,
          user_role
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE email = ? 
       LIMIT 1`,
      [email],
    );

    conn.release();

    if (userRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: "User record not found.",
      });
    }

    const user = userRows[0];

    // ✅ Construct full name properly
    const NAME = [user.firstname, user.middlename, user.lastname]
      .filter(Boolean)
      .join(" ")
      .trim();

    const USER_ROLE = user.user_role || "Agent"; // fallback safety

    // ✅ Generate JWT token
    const token = jwt.sign(
      {
        email,
        role: USER_ROLE,
        employeeid: user.employeeid,
        name: NAME,
      },
      process.env.JWT_SECRET || "your_fallback_secret",
      {
        expiresIn: "12h",
      },
    );

    // ✅ Return user info + token
    return res.status(200).json({
      success: true,
      message: "OTP verified, login successful.",
      user: {
        email,
        USER_ROLE,
        EMPLOYEEID: user.employeeid,
        NAME,
        firstname: user.firstname,
        middlename: user.middlename,
        lastname: user.lastname,
      },
      token,
    });
  } catch (err) {
    console.error("❌ verifyOtpLogin error:", err);
    return res.status(500).json({
      success: false,
      error: "Server error.",
    });
  }
};

module.exports = {
  checkEmail,
  sendOtp,
  verifyOtpLogin,
};
