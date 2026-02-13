const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const dotenv = require("dotenv");
const nodemailer = require("nodemailer");
const bcrypt = require("bcrypt"); // Use bcrypt in the backend
const AWS = require("aws-sdk");
const multer = require("multer"); // for recordings
const path = require("path");
const fs = require("fs");
const db = require("./config/dbconfig"); // Use the connection pool from dbconfig.js
const { v4: uuidv4 } = require("uuid");
const jwt = require("jsonwebtoken");
dotenv.config();

const transporter = nodemailer.createTransport({
  host: "email-smtp.us-east-1.amazonaws.com", // SES SMTP endpoint
  port: 587, // Use 587 for TLS
  secure: false, // true for 465, false for other ports
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// Import routes
// const authRouter = require("./routes/authRoute");
// const userRouter = require("./routes/userRoute");
const authOtpRoute = require("./routes/authOtpRoute");

const app = express();
const PORT = process.env.SERVER_PORT || 5006;

// Middleware
app.use(bodyParser.json());
// ✅ Enable CORS for frontend at http://localhost:3004

app.use(
  cors({
    // origin: "https://qaportal.cmxdr.com", // Allow frontend
    origin: "http://localhost:3000", // Allow frontend
    methods: "GET,POST,PUT,DELETE",
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// AWS Setup
AWS.config.update({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
});

const s3 = new AWS.S3();
const BUCKET_NAME = "cmxdrqarecordings"; // ⚠️ replace this with your actual bucket

//for uploading of recordings
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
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

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

// turn "Name <a@b.com>; b@c.com" → ["a@b.com","b@c.com"]
const extractEmails = (s = "") =>
  s
    .split(/\s*;\s*/g)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = x.match(/<([^>]+)>/);
      return m ? m[1] : x;
    });

// Root route
app.get("/", (req, res) => res.send("Server is running"));
// app.use("/auth", authRouter);
// app.use("/users", userRouter);
app.use("/auth", authOtpRoute);

// Fetch Accounts Data
//Accoount List
app.get("/api/accountList", async (req, res) => {
  const query = `
    SELECT ACCOUNTCODE, ACCOUNT, LOB, TASK
    FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
    WHERE SITE= 'DR'
    AND ID IN (
      SELECT MAX(ID) 
      FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
      WHERE SITE= 'DR'
      GROUP BY ACCOUNTCODE
    )`;

  try {
    const [result] = await db.query(query);

    res.json(result);
  } catch (error) {
    console.error("Error fetching account list:", error);
    res.status(500).json({ error: "Database error" });
  }
});

//LOB List
app.get("/api/lobList", async (req, res) => {
  const { account } = req.query; // Get the selected ACCOUNT from query params

  const query = `
    SELECT DISTINCT LOB
    FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
    WHERE ACCOUNT = ?
      AND SITE= 'DR'
      AND ID IN (
        SELECT MAX(ID)
        FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
        WHERE SITE= 'DR'
        GROUP BY ACCOUNTCODE
      )
    ORDER BY LOB;`;

  try {
    const [result] = await db.query(query, [account]);

    // if (result.length > 0) {
    //   console.log(`Fetched ${result.length} LOBs for ACCOUNT ${account}:`, result);
    // } else {
    //   console.log(`No LOBs found for ACCOUNT ${account}.`);
    // }

    res.json(result);
  } catch (error) {
    console.error("Error fetching LOB list:", error);
    res.status(500).json({ error: "Database error" });
  }
});

//Task List
app.get("/api/taskList", async (req, res) => {
  const { account, lob } = req.query;

  const query = `
    SELECT DISTINCT TASK
    FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
    WHERE ACCOUNT = ? AND LOB = ? AND SITE = 'DR'
      AND ID IN (
        SELECT MAX(ID)
        FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
        WHERE SITE= 'DR'
        GROUP BY ACCOUNTCODE
      )
    ORDER BY TASK;`;

  try {
    const [result] = await db.query(query, [account, lob]);

    // if (result.length > 0) {
    //   console.log(`Fetched ${result.length} Tasks for ACCOUNT ${account} and LOB ${lob}:`, result);
    // } else {
    //   console.log(`No Tasks found for ACCOUNT ${account} and LOB ${lob}.`);
    // }

    res.json(result);
  } catch (error) {
    console.error("Error fetching Task list:", error);
    res.status(500).json({ error: "Database error" });
  }
});

app.get("/api/accountCode", async (req, res) => {
  const { account, lob, task } = req.query;

  const query = `
    SELECT ACCOUNTCODE
    FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
    WHERE ACCOUNT = ? AND LOB = ? AND TASK = ? AND SITE= 'DR'
      AND ID IN (
        SELECT MAX(ID)
        FROM 1000_cmx_appdata_client_database.db_cmx_client_roster
        WHERE SITE = 'DR'
        GROUP BY ACCOUNTCODE
      );`;

  try {
    const [result] = await db.query(query, [account, lob, task]);

    if (result.length > 0) {
      // console.log(`Fetched ACCOUNTCODE for ACCOUNT: ${account}, LOB: ${lob}, TASK: ${task}:`, result);
      res.json(result[0]); // Return the first matching record
    } else {
      // console.log(`No ACCOUNTCODE found for ACCOUNT: ${account}, LOB: ${lob}, TASK: ${task}.`);
      res.status(404).json({ error: "ACCOUNTCODE not found" });
    }
  } catch (error) {
    console.error("Error fetching ACCOUNTCODE:", error);
    res.status(500).json({ error: "Database error" });
  }
});

//generateOTPPWReset
app.post("/pwResetOTP", async (req, res) => {
  try {
    const { emailAddress, otp, requestedDateTime, expiryDateTime } = req.body;

    // if (!emailAddress || !otp || !requestedDateTime || !expiryDateTime) {
    //   return res.status(400).json({ message: 'Missing required fields.' });
    // }

    // Send OTP email
    await transporter.sendMail({
      from: "noreply@callmaxsolutions.com",
      to: emailAddress,
      subject: "Password Reset - CMX Client Management Portal",
      html: `
        <p>Hi,</p>
        <p>Your One-Time Password (OTP) for resetting your password is:</p>
        <h2>${otp}</h2>
        <p>This OTP will expire in 5 minutes.</p>
        <p>If you did not request a password reset, please contact "sdtsupport@callmaxsolutions.com".</p>
        <hr>
        <p><strong>Confidentiality & Data Privacy</strong><br>
        This email and its attachments are confidential and intended for the specified recipient(s) only. Unauthorized review, use, disclosure, or distribution is prohibited. If you received this email in error, please notify the sender and delete the email and its attachments.<br>
        Opinions expressed are the sender's own and may not reflect those of Callmax Solutions International Inc. We accept no liability for damages resulting from this email. Your data privacy is important to us.</p>
      `,
    });

    res.status(200).json({ success: true, message: "OTP sent successfully." });
  } catch (error) {
    console.error("Error in /pwResetOTP:", error);
    res.status(500).json({
      message: "An error occurred while processing the request.",
      error: error.message,
    });
  }
});

// app.get("/api/appUsers", async (req, res) => {
//   const query = `
//     SELECT FROM z_webapp_central_auth.db_cmx_dr_employee_access;
//   `;

//   try {
//     const [result] = await db.query(query);
//     res.json(result);
//   } catch (error) {
//     console.error("❌ Error fetching app users:", error);
//     res.status(500).json({ error: "Database error" });
//   }
// });

app.get("/api/userAccess", async (req, res) => {
  const email = req.query.userid;

  if (!email) {
    return res.status(400).json({
      success: false,
      error: "Missing email parameter.",
    });
  }

  const query = `
    SELECT 
      employeeid,
      email,
      firstname,
      middlename,
      lastname,
      user_role,
      employeestatus
    FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
    WHERE email = ?
    LIMIT 1;
  `;

  try {
    const [result] = await db.query(query, [email]);

    if (result.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const user = result[0];

    // ✅ Construct Full Name Properly
    const NAME = [user.firstname, user.middlename, user.lastname]
      .filter(Boolean)
      .join(" ")
      .trim();

    return res.status(200).json({
      success: true,
      EMPLOYEEID: user.employeeid,
      EMAIL: user.email,
      NAME,
      USER_ROLE: user.user_role || "Agent",
      STATUS: user.employeestatus || "Active",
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

// POST /api/admin/add-employee
app.post("/api/admin/add-employee", async (req, res) => {
  const {
    email,
    phone_num,
    firstname,
    middlename,
    lastname,
    employeeid,
    l1_manager_name,
    supervisorid,
    account,
    lob,
    position,
    employeestatus,
    hiredate,
    user_role,
  } = req.body;

  // ✅ Validate required fields
  if (!email || !firstname || !lastname || !employeeid || !user_role) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const insertUserQuery = `
    INSERT INTO 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
      (id, email, phone_num, firstname, middlename, lastname, employeeid, l1_manager_name, supervisorid, account, lob, position, employeestatus, hiredate, user_role, created_datetime)
    VALUES
      (UUID(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
  `;

  try {
    // 🔍 Check for duplicate email first
    const [existing] = await db.query(
      `SELECT email FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr WHERE email = ?`,
      [email],
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        error: "Email already exists",
      });
    }

    // ✅ Insert employee
    await db.query(insertUserQuery, [
      email.trim(),
      phone_num || null,
      firstname.trim(),
      middlename || null,
      lastname.trim(),
      employeeid.trim(),
      l1_manager_name || null,
      supervisorid || null,
      account || null,
      lob || null,
      position || null,
      employeestatus || null,
      hiredate || null,
      user_role.trim(),
    ]);

    res
      .status(201)
      .json({ success: true, message: "Employee added successfully" });
  } catch (err) {
    const errorCode = err?.code || "UNKNOWN";

    if (errorCode === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        error: "Duplicate email detected.",
      });
    }

    console.error("❌ Server error inserting employee:", err);

    return res.status(500).json({
      success: false,
      error: "Server error during employee insert.",
    });
  }
});

app.put("/api/admin/update-employee", async (req, res) => {
  const {
    original_email,
    employeeid,
    email,
    phone_num,
    firstname,
    middlename,
    lastname,
    l1_manager_name,
    supervisorid,
    account,
    lob,
    position,
    employeestatus,
    hiredate,
    user_role,
  } = req.body;

  if (!original_email) {
    return res.status(400).json({
      success: false,
      error: "Missing original email",
    });
  }

  if (!employeeid || !firstname || !lastname || !user_role) {
    return res.status(400).json({
      success: false,
      error: "Missing required fields",
    });
  }

  try {
    // 🔍 Check if email is being changed and already exists
    if (email && email !== original_email) {
      const [existingEmail] = await db.query(
        `SELECT email 
         FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
         WHERE email = ?`,
        [email],
      );

      if (existingEmail.length > 0) {
        return res.status(409).json({
          success: false,
          error: "Email already exists",
        });
      }
    }

    // 🔍 Check duplicate employee ID (if changed)
    const [existingEmpId] = await db.query(
      `SELECT employeeid, email
       FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
       WHERE employeeid = ? AND email != ?`,
      [employeeid, original_email],
    );

    if (existingEmpId.length > 0) {
      return res.status(409).json({
        success: false,
        error: "Employee ID already exists",
      });
    }

    // ✅ Update employee record
    const updateQuery = `
      UPDATE 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
      SET
        email = ?,
        employeeid = ?,
        phone_num = ?,
        firstname = ?,
        middlename = ?,
        lastname = ?,
        l1_manager_name = ?,
        supervisorid = ?,
        account = ?,
        lob = ?,
        position = ?,
        employeestatus = ?,
        hiredate = ?,
        user_role = ?
      WHERE email = ?
    `;

    const [result] = await db.query(updateQuery, [
      email || original_email,
      employeeid.trim(),
      phone_num || null,
      firstname.trim(),
      middlename || null,
      lastname.trim(),
      l1_manager_name || null,
      supervisorid || null,
      account || null,
      lob || null,
      position || null,
      employeestatus || null,
      hiredate || null,
      user_role.trim(),
      original_email,
    ]);

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        error: "Employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employee updated successfully",
    });
  } catch (error) {
    console.error("❌ Failed to update employee:", error);

    return res.status(500).json({
      success: false,
      error: "Database update failed",
    });
  }
});

// Example: Express route to fetch all users
app.get("/api/admin/list-employees", async (req, res) => {
  const query = `
    SELECT 
      id, email, phone_num, firstname, middlename, lastname, 
      employeeid, l1_manager_name, supervisorid, account, lob, position, 
      employeestatus, hiredate, user_role, created_datetime
    FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
    ORDER BY created_datetime DESC;
  `;

  try {
    const [rows] = await db.query(query);

    // ✅ Add this log:
    console.log("✅ Retrieved employee list:", rows.length);

    res.status(200).json(rows);
  } catch (error) {
    console.error("❌ Failed to fetch employee list:", error);
    res.status(500).json({ error: "Database error" });
  }
});

// ✅ GET /api/employees - Active Agents from Employee Roster
app.get("/api/employees", async (req, res) => {
  const query = `
    SELECT 
      CMID AS employeeId,
      FullName AS employee_name,
      JobTitle AS position,
      Account AS account,
      Task AS lob,
      SupervisorName AS supervisorName,
      SupervisorEmail AS supervisorId, -- using email as ID fallback
      CallmaxEmail AS email,
      EmploymentStatus,
      Status,
      Location
    FROM 0001_cmx_appdata_employeeroster.db_cmxdr_employee_roster
    WHERE EmploymentStatus = 'Active'
      AND JobTitle LIKE '%Cust. Support Specialist%'
  `;

  try {
    const [rows] = await db.query(query);
    res.json(rows);
  } catch (error) {
    console.error("❌ Error fetching employees:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ✅ GET /api/supervisors - All supervisors based on unique l1_manager_name + supervisorid
app.get("/api/supervisors", async (req, res) => {
  const query = `
    SELECT DISTINCT
      l1_manager_name AS employee_name,
      supervisorid AS employeeId
    FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
    WHERE l1_manager_name IS NOT NULL
      AND l1_manager_name <> ''
      AND supervisorid IS NOT NULL
      AND supervisorid <> ''
    ORDER BY l1_manager_name ASC;
  `;

  try {
    const [rows] = await db.query(query);
    res.json(rows);
  } catch (error) {
    console.error("❌ Error fetching supervisors:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ✅ REPLACEMENT for the old component-based save endpoints (C01–C10 and ZTP)
app.post("/api/qa_forms_table", async (req, res) => {
  try {
    const connection = await db.getConnection();
    const data = req.body;

    if (!data.QA_FORM_NAME) {
      return res.status(400).json({ error: "Missing QA_FORM_NAME." });
    }

    const columns = Object.keys(data)
      .map((col) => `\`${col}\``)
      .join(", ");
    const placeholders = Object.keys(data)
      .map(() => "?")
      .join(", ");
    const values = Object.values(data);

    const sql = `
      INSERT INTO 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_table
      (${columns})
      VALUES (${placeholders})
    `;

    await connection.execute(sql, values);
    res.status(200).json({ message: "QA Form saved to db_qa_forms_table." });
  } catch (err) {
    console.error("❌ Error saving QA form:", err);
    res.status(500).json({ error: "Insert failed", details: err.message });
  }
});

// QA Form Designer
// Designer
app.post("/api/qa_forms_list", async (req, res) => {
  let connection;

  try {
    connection = await db.getConnection();

    const {
      QA_FORM_NAME,
      ACCOUNT,
      LOB,
      TASK,
      CREATED_DATE,
      CREATED_BY,
      STATUS,
      EMAIL_RECEIPIENT,
      GREEN_MIN,
      YELLOW_MIN,
      RED_MAX,
    } = req.body;

    // ✅ Basic payload validation
    if (!QA_FORM_NAME || !CREATED_BY || !CREATED_DATE || !STATUS) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields.",
      });
    }

    // ✅ Step 1: Lookup user in new App Users table
    const normalizeName = (name) =>
      name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();

    const normalizedInput = normalizeName(CREATED_BY);
    const nameParts = normalizedInput.split(" ").filter(Boolean);

    if (nameParts.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Invalid CREATED_BY name.",
      });
    }

    // Build dynamic WHERE clause against concatenated name
    const whereClause = nameParts
      .map(
        () => `LOWER(CONCAT_WS(' ', firstname, middlename, lastname)) LIKE ?`,
      )
      .join(" AND ");

    const values = nameParts.map((part) => `%${part}%`);

    const [userRows] = await connection.query(
      `
      SELECT id, firstname, middlename, lastname, account, lob
      FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
      WHERE ${whereClause}
      LIMIT 1
      `,
      values,
    );

    if (userRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: `User "${CREATED_BY}" not found in QA Portal App Users database.`,
      });
    }

    console.log("🔍 Checking CREATED_BY:", `"${CREATED_BY}"`);

    const user = userRows[0];

    const matchedFullName = [user.firstname, user.middlename, user.lastname]
      .filter(Boolean)
      .join(" ");

    console.log("🔍 Matched User:", matchedFullName);

    // ✅ Step 2: Insert QA Form
    const sql = `
      INSERT INTO 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_list
        (QA_FORM_NAME, ACCOUNT, LOB, TASK, CREATED_DATE, CREATED_BY, STATUS, SITE,
         EMAIL_RECEIPIENT, GREEN_MIN, YELLOW_MIN, RED_MAX)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await connection.execute(sql, [
      QA_FORM_NAME.trim(),
      ACCOUNT || user.account || null,
      LOB || user.lob || null,
      TASK || null,
      CREATED_DATE,
      matchedFullName,
      STATUS,
      "DR", // Since this is the DR users table
      EMAIL_RECEIPIENT || null,
      GREEN_MIN ?? null,
      YELLOW_MIN ?? null,
      RED_MAX ?? null,
    ]);

    console.log("✅ QA Form inserted with values:");
    console.table({
      QA_FORM_NAME: QA_FORM_NAME.trim(),
      ACCOUNT: ACCOUNT || user.account || null,
      LOB: LOB || user.lob || null,
      TASK: TASK || null,
      CREATED_DATE,
      CREATED_BY: matchedFullName,
      STATUS,
      SITE: "DR",
      EMAIL_RECEIPIENT: EMAIL_RECEIPIENT || null,
      GREEN_MIN: GREEN_MIN ?? null,
      YELLOW_MIN: YELLOW_MIN ?? null,
      RED_MAX: RED_MAX ?? null,
    });

    return res.status(201).json({
      success: true,
      message: "QA Form created successfully.",
      site: "DR",
      matchedName: matchedFullName,
    });
  } catch (err) {
    console.error("❌ Failed to insert QA form:", err);

    return res.status(500).json({
      success: false,
      error: "Server error while creating QA form.",
    });
  } finally {
    if (connection) connection.release();
  }
});

// Query: list view should NOT join to forms_table to avoid duplicates
app.get("/api/qa_form_list", async (req, res) => {
  try {
    const site = req.query.site ?? "DR";
    const status = req.query.status;

    const sqlQuery = `
      SELECT
        fl.ID,
        fl.QA_FORM_NAME,
        fl.ACCOUNT,
        fl.LOB,
        fl.TASK,
        fl.CREATED_DATE,
        fl.CREATED_BY,
        fl.STATUS,
        fl.SITE,
        COALESCE(fl.EMAIL_RECEIPIENT, '') AS EMAIL_RECEIPIENT,
        fl.GREEN_MIN,
        fl.YELLOW_MIN,
        fl.RED_MAX
      FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_list AS fl
      WHERE fl.SITE = ?
      ORDER BY fl.CREATED_DATE DESC, fl.QA_FORM_NAME ASC
    `;

    const [rows] = await db.query(sqlQuery, [site, status]);

    // optional debug
    console.log(`[qa_form_list] rows:`, rows.length);
    if (rows[0]) {
      console.log(`[qa_form_list] sample:`, {
        EMAIL_RECEIPIENT: rows[0].EMAIL_RECEIPIENT,
        GREEN_MIN: rows[0].GREEN_MIN,
        YELLOW_MIN: rows[0].YELLOW_MIN,
        RED_MAX: rows[0].RED_MAX,
      });
    }

    res.status(200).json(rows);
  } catch (error) {
    console.error("❌ Error fetching QA form list:", error);
    res.status(500).json({ message: "Database error", error });
  }
});

app.get("/api/qa_form_by_name/:qaFormName", async (req, res) => {
  const formName = decodeURIComponent(req.params.qaFormName);

  try {
    const sqlQuery = `
      SELECT 
        fl.QA_FORM_NAME,
        fl.ACCOUNT,
        fl.LOB,
        fl.TASK,
        fl.CREATED_DATE,
        fl.CREATED_BY,
        fl.STATUS,
        COALESCE(fl.EMAIL_RECEIPIENT, '') AS EMAIL_RECEIPIENT,  -- ✅ include recipients
        fl.GREEN_MIN, fl.YELLOW_MIN, fl.RED_MAX,           -- NEW
        ft.*
      FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_list AS fl
      LEFT JOIN 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_table AS ft 
        ON ft.QA_FORM_NAME = fl.QA_FORM_NAME
      WHERE fl.QA_FORM_NAME = ?
      LIMIT 1
    `;

    const [rows] = await db.query(sqlQuery, [formName]);

    if (rows.length === 0) {
      return res.status(404).json({ message: "Form not found" });
    }

    // Build header + details
    const r = rows[0];
    const formHeader = {
      QA_FORM_NAME: r.QA_FORM_NAME,
      ACCOUNT: r.ACCOUNT,
      LOB: r.LOB,
      TASK: r.TASK,
      CREATED_DATE: r.CREATED_DATE,
      CREATED_BY: r.CREATED_BY,
      STATUS: r.STATUS,
      EMAIL_RECEIPIENT: r.EMAIL_RECEIPIENT, // ✅ pass it out
      GREEN_MIN: r.GREEN_MIN,
      YELLOW_MIN: r.YELLOW_MIN,
      RED_MAX: r.RED_MAX,
    };

    const formDetails = {};
    Object.keys(r).forEach((key) => {
      if (!(key in formHeader)) {
        formDetails[key] = r[key];
      }
    });

    res.status(200).json({ header: formHeader, details: formDetails });
  } catch (error) {
    console.error("❌ Error fetching form by name:", error);
    res.status(500).json({ message: "Database error", error });
  }
});

app.get("/api/audit_by_id/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query(
      `SELECT * FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits WHERE ID = ?`,
      [id],
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Audit not found" });
    }

    res.status(200).json(rows[0]);
  } catch (error) {
    console.error("❌ Error fetching audit:", error);
    res.status(500).json({ message: "Database error", error });
  }
});

//Disabled/Enable QA Form
app.put("/api/qa_form_list/:qaFormName/status", async (req, res) => {
  const { qaFormName } = req.params;
  const { status } = req.body;

  if (!["Active", "Disabled"].includes(status)) {
    return res.status(400).json({ message: "Invalid status value" });
  }

  try {
    const [result] = await db.query(
      `UPDATE 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_list SET STATUS = ? WHERE QA_FORM_NAME = ?`,
      [status, qaFormName],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Form not found" });
    }

    // console.log(`✅ QA Form "${qaFormName}" updated to STATUS: ${status}`);
    res.status(200).json({ message: "Form status updated" });
  } catch (error) {
    console.error("❌ Error updating status:", error);
    res.status(500).json({ message: "Server error", error });
  }
});

//julius- new endpoint for updating recipientlist
app.put("/api/qa_form_list/updateFormReceipients", async (req, res) => {
  const { QA_FORM_NAME, EMAIL_RECEIPIENT } = req.body;

  if (!QA_FORM_NAME && !ID) {
    return res.status(400).json({ message: "Incomplete Form Details" });
  }

  try {
    const [result] = await db.query(
      `UPDATE 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_list SET EMAIL_RECEIPIENT = ? WHERE QA_FORM_NAME = ?;`,
      [EMAIL_RECEIPIENT, QA_FORM_NAME],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Form not found" });
    }

    console.log(`✅ QA Form "${QA_FORM_NAME}" receipients updated`);
    res.status(200).json({ message: "Form status updated" });
  } catch (error) {
    console.error("❌ Error updating status:", error);
    res.status(500).json({ message: "Server error", error });
  }
});
//julius-end

app.post("/api/save_qa_audit", upload.single("media"), async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction(); // START TRANSACTION
    const data = req.body;

    // 🔼 Upload to S3 if media file exists
    if (req.file) {
      const file = req.file;
      const timestamp = Date.now();
      const uniqueKey = `qa-audits/${timestamp}-${file.originalname}`;

      const s3Params = {
        Bucket: BUCKET_NAME,
        Key: uniqueKey,
        Body: fs.createReadStream(file.path),
        ContentType: file.mimetype,
        ACL: "private",
      };

      try {
        await s3.upload(s3Params).promise();
        console.log(`✅ Media uploaded to S3: ${uniqueKey}`);
      } catch (uploadError) {
        console.error(
          `❌ Failed to upload media to S3: ${uploadError.message}`,
        );
        return res.status(500).json({
          error: "Failed to upload media to AWS S3.",
          details: uploadError.message,
        });
      } finally {
        try {
          fs.unlinkSync(file.path);
          console.log(`🧹 Temp file cleaned up: ${file.path}`);
        } catch (cleanupErr) {
          console.warn(
            `⚠️ Failed to clean up temp file: ${file.path}`,
            cleanupErr.message,
          );
        }
      }

      // ✅ Add media info to `data` AFTER cleanup
      data.MEDIA_S3_KEY = uniqueKey;
      data.MEDIA_FILE_NAME = file.originalname;
      data.MEDIA_FILE_TYPE = file.mimetype;
      data.MEDIA_S3_URL = `https://${BUCKET_NAME}.s3.amazonaws.com/${uniqueKey}`;
    }

    // Validate required fields
    if (!data.QA_FORM_NAME || !data.AGENT_ID) {
      return res.status(400).send({ error: "Missing required fields." });
    }

    // ✅ Get Agent details from Employee Roster
    let agentEmail = null;

    if (data.AGENT_ID) {
      const [agentRows] = await connection.query(
        `
    SELECT 
      FullName,
      CallmaxEmail
    FROM 0001_cmx_appdata_employeeroster.db_cmxdr_employee_roster
    WHERE CMID = ?
    LIMIT 1
    `,
        [data.AGENT_ID],
      );

      if (agentRows.length > 0) {
        data.AGENT_NAME = agentRows[0].FullName; // Override frontend value (safer)
        agentEmail = agentRows[0].CallmaxEmail || null;
      } else {
        console.warn(`⚠️ Agent not found in employee roster: ${data.AGENT_ID}`);
        data.AGENT_NAME = null;
      }
    }

    // ✅ NEW: Supervisor email lookup (from 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr)
    if (data.SUPERVISOR_ID) {
      const [supRows] = await connection.query(
        `SELECT email FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr WHERE employeeid = ? LIMIT 1`,
        [data.SUPERVISOR_ID],
      );
      data.SUPERVISOR_EMAIL = supRows[0]?.email || null;
      console.log(`📧 Supervisor email: ${data.SUPERVISOR_EMAIL}`);
    } else {
      data.SUPERVISOR_EMAIL = null;
    }

    // Sanitize PTS_DEDUCTIBLE values to ensure they are valid numbers or null before inserting
    for (const key in data) {
      if (key.endsWith("_PTS_DEDUCTIBLE")) {
        const val = data[key];
        const num = parseFloat(val);
        data[key] = isNaN(num) ? null : num;
      }
    }

    // 🔥 Hard‑coded SITE
    data.SITE = "DR";

    // NOW prepare columns and values for INSERT in DB
    const columns = Object.keys(data)
      .map((c) => `\`${c}\``)
      .join(", ");
    const placeholders = Object.keys(data)
      .map(() => "?")
      .join(", ");
    const values = Object.values(data);

    const sql = `
      INSERT INTO 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits
      (${columns})
      VALUES (${placeholders})
    `;

    console.log("📝 Inserting audit:", {
      form: data.QA_FORM_NAME,
      agentId: data.AGENT_ID,
      supervisorId: data.SUPERVISOR_ID,
      supervisorEmail: data.SUPERVISOR_EMAIL,
      evaluator: data.EVALUATOR_NAME,
    });

    const [result] = await connection.execute(sql, values);
    const auditId = result.insertId;
    const auditUrl = `${FRONTEND_URL}/qa/audits/${auditId}?forceLogin=1`;
    console.log(`✅ Audit saved to db_cmx_qa_audits. ID = ${auditId}`);

    // 🔹 Fetch Form Recipients
    const [formRows] = await connection.query(
      `SELECT COALESCE(EMAIL_RECEIPIENT,'') AS EMAIL_RECEIPIENT
     FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_forms_list
    WHERE QA_FORM_NAME = ?
    LIMIT 1`,
      [data.QA_FORM_NAME],
    );

    const rawRecipients = formRows[0]?.EMAIL_RECEIPIENT || "";

    const parsedHeaderRecipients = rawRecipients
      .split(/\s*;\s*/g)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const m = x.match(/^\s*(.+?)\s*<([^>]+)>\s*$/); // "Name <email>"
        return m ? { name: m[1], email: m[2] } : { name: null, email: x };
      });

    // 🔹 Deduplicate Email Recipients
    const headerMap = new Map();

    for (const r of parsedHeaderRecipients) {
      const key = (r.email || "").trim().toLowerCase();
      if (key && !headerMap.has(key)) headerMap.set(key, r);
    }
    const headerRecipients = Array.from(headerMap.values());

    // 🔹 Lookup Names for Recipients (FROM APP USERS TABLE)
    let namesByEmail = new Map();

    if (headerRecipients.length) {
      const emailsLower = headerRecipients
        .map((r) => (r.email || "").trim().toLowerCase())
        .filter(Boolean);

      if (emailsLower.length) {
        const placeholders = emailsLower.map(() => "?").join(",");

        const [nameRows] = await connection.query(
          `
      SELECT 
        LOWER(email) AS email,
        CONCAT_WS(' ', firstname, middlename, lastname) AS full_name
      FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr
      WHERE LOWER(email) IN (${placeholders})
      `,
          emailsLower,
        );

        nameRows.forEach((row) => {
          namesByEmail.set(row.email, row.full_name);
        });
      }
    }

    let notifiedRecipients = 0;
    let notifiedAgent = 0;

    const scoreNum = Number(data.QA_SCORE);
    const scoreStr = Number.isFinite(scoreNum)
      ? `${scoreNum.toFixed(2)}%`
      : (data.QA_SCORE ?? "");

    // 🔹 Email Sending
    // fallback name from local-part (john.smith -> "John Smith")
    const deriveName = (email) => {
      const local = (email || "").split("@")[0] || "";
      return (
        local
          .replace(/[._\-]+/g, " ")
          .replace(/\b[a-z]/g, (c) => c.toUpperCase())
          .trim() || "there"
      );
    };

    const sendMail = async ({ email, name, isAgent }) => {
      const emailLower = (email || "").toLowerCase();
      const directoryName = namesByEmail.get(emailLower) || null;

      // Recipients: prefer given name → directory name → derived from email
      // Agent: always prefer AGENT_NAME
      const displayName = isAgent
        ? data.AGENT_NAME || directoryName || deriveName(email)
        : name || directoryName || deriveName(email);

      const scoreNum = Number(data.QA_SCORE);
      const scoreStr = Number.isFinite(scoreNum)
        ? `${scoreNum.toFixed(2)}%`
        : (data.QA_SCORE ?? "");

      // ---------- Recipient (unchanged style) ----------
      const recipientHtml = `
    <div style="font-family: Arial, sans-serif; font-size:14px; color:#333; line-height:1.5;">
      <p style="margin:0 0 10px;">Greetings ${displayName},</p>
      <div style="display:inline-block;background:#6f2dbd;color:#fff;padding:10px 22px;border-radius:12px;font-weight:700;margin:8px 0 16px;min-width:320px;text-align:center;box-shadow:0 2px 0 rgba(0,0,0,0.15);">
        Quality <span style="opacity:0.95">[Evaluation]</span>
      </div>
      <p style="margin:0 0 10px;">A new Quality Assurance evaluation has been submitted with the following details:</p>
      <ul style="margin:8px 0 14px 20px; padding:0;">
        <li><strong>Form:</strong> ${data.QA_FORM_NAME || ""}</li>
        <li><strong>Agent:</strong> ${data.AGENT_NAME || ""} [${
          data.AGENT_ID || ""
        }]</li>
        <li><strong>Score:</strong> ${scoreStr}</li>
        <li><strong>Date:</strong> ${data.EVALUATION_DATE || ""}</li>
      </ul>
      <p style="margin:0 0 8px;">You may review the complete audit at the following link (login required):</p>
      <p style="margin:0 0 16px;">
        <a href="${auditUrl}" style="display:inline-block;text-decoration:none;color:#6f2dbd;font-weight:700;">[View this Audit]</a>
      </p>
      <p style="margin:0 0 16px;">If you have any question let me know</p>
      <p style="margin:0;">Regards,<br/>Quality Analyst Team<br/>Callmax Solutions Dominican Republic</p>
    </div>
  `;

      // ---------- Agent (new format) ----------
      const agentHtml = `
    <div style="font-family: Arial, sans-serif; font-size:14px; color:#333; line-height:1.6;">
      <p style="margin:0 0 10px;">Greetings Agent ${displayName},</p>
      <div style="display:inline-block;background:#6f2dbd;color:#fff;padding:14px 26px;border-radius:12px;font-weight:800;margin:8px 0 16px;min-width:320px;text-align:center;box-shadow:0 2px 0 rgba(0,0,0,0.15);">
        Quality <span style="opacity:0.95">[Evaluation]</span>
      </div>
      <p style="margin:0 0 12px;">
        The QA Team has completed a new Quality Assurance evaluation for your recent interaction:
      </p>
      <ul style="margin:8px 0 16px 20px; padding:0;">
        <li><strong>Form:</strong> ${data.QA_FORM_NAME || ""}</li>
        <li><strong>Agent:</strong> ${data.AGENT_NAME || ""} [${
          data.AGENT_ID || ""
        }]</li>
        <li><strong>Score:</strong> ${scoreStr}</li>
        <li><strong>Date:</strong> ${data.EVALUATION_DATE || ""}</li>
      </ul>
      <p style="margin:0 0 12px;">
        Please contact your <strong>supervisor</strong> to review the evaluation details and go over any feedback or action items.
        If you have any questions, your supervisor will be able to provide clarification.
      </p>

      <p style="margin:0;">Regards,<br/>Quality Analyst Team<br/>Callmax Solutions Dominican Republic</p>
    </div>
  `;

      const html = isAgent ? agentHtml : recipientHtml;

      const info = await transporter.sendMail({
        from: "Quality Analyst Team <noreply@callmaxsolutions.com>",
        to: email, // plain address; we personalize in HTML
        subject: `QA EVAL – ${(data.ACCOUNT || "").toUpperCase()} – ${(
          data.AGENT_NAME || ""
        ).toUpperCase()}`,

        html,
      });

      return {
        success: info?.accepted?.length > 0,
        email,
        name,
        isAgent,
      };
    };

    //to determine which users have received and did not receive the email
    const successfulEmails = [];
    const failedEmails = [];

    // 1) send to recipients (even if same email as agent)
    for (const r of headerRecipients) {
      const result = await sendMail({
        email: r.email,
        name: r.name,
        isAgent: false,
      });

      if (result.success) {
        notifiedRecipients++;
        successfulEmails.push(result.email);
      } else {
        failedEmails.push(result.email);
      }
    }

    // 2) send separately to the agent
    if (agentEmail) {
      const result = await sendMail({
        email: agentEmail.trim().toLowerCase(),
        name: data.AGENT_NAME || null,
        isAgent: true,
      });

      if (result.success) {
        notifiedAgent++;
        successfulEmails.push(result.email);
      } else {
        failedEmails.push(result.email);
      }
    } else {
      console.log("ℹ️ No agent email found from lookup.");
    }

    console.log(
      `✅ Emails sent → recipients=${notifiedRecipients}, agent=${notifiedAgent}`,
    );
    console.log("📬 Emails successfully sent to:", successfulEmails);
    console.log("❌ Failed to send to:", failedEmails);

    const notified = notifiedRecipients + notifiedAgent;

    res.status(200).send({
      message: "QA Audit entry inserted successfully.",
      site: data.SITE,
      id: auditId,
      url: auditUrl,
      notified: successfulEmails.length,
      notifiedRecipients,
      notifiedAgent,
      successfulEmails,
      failedEmails,
      mediaUploaded: !!req.file,
      mediaUrl: data.MEDIA_S3_URL || null,
    });
  } catch (err) {
    console.error("❌ Insert failed:", err);
    res.status(500).send({ error: "Insert failed", details: err.message });
  } finally {
    connection.release();
  }
});

app.get("/api/media/:s3Key", async (req, res) => {
  const { s3Key } = req.params;

  if (!s3Key) {
    return res.status(400).json({ error: "Missing S3 key" });
  }

  const s3Params = {
    Bucket: BUCKET_NAME,
    Key: decodeURIComponent(s3Key), // handle URL-encoded keys
    Expires: 300, // 5 minutes
  };

  try {
    const signedUrl = await s3.getSignedUrlPromise("getObject", s3Params);
    res.json({ url: signedUrl });
  } catch (err) {
    console.error("❌ Failed to generate signed URL:", err);
    res.status(500).json({ error: "Could not generate media access link." });
  }
});

//Get QA Audits
app.get("/api/qaAuditData", async (req, res) => {
  const query = `
    SELECT * 
    FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits 
    WHERE SITE = 'DR' 
    ORDER BY ID DESC;`;

  try {
    const [result] = await db.query(query);
    // console.log("Fetched Data:", result); // Logs the data to the VSCode terminal
    res.json(result);
  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ error: "Database error" });
  }
});

// DELETE /api/audit/:id
app.delete("/api/audit/:id", async (req, res) => {
  const auditId = req.params.id;
  const connection = await db.getConnection();

  try {
    const [result] = await connection.query(
      `DELETE FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits WHERE ID = ?`,
      [auditId],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Audit not found." });
    }

    res.status(200).json({ message: "Audit deleted successfully." });
  } catch (err) {
    console.error("❌ Error deleting audit:", err);
    res.status(500).json({ message: "Failed to delete audit." });
  } finally {
    connection.release();
  }
});

// app.post("/api/update_coaching", async (req, res) => {
//   try {
//     const connection = await db.getConnection();
//     const { auditId, COACHING_REMARKS, COACHED, DATE_COACHED, COACHED_BY } =
//       req.body;

//     if (!auditId) {
//       return res.status(400).send({ error: "Missing audit ID." });
//     }

//     await connection.execute(
//       `UPDATE z_webapp_cmx_qa.db_cmx_qa_audits_data
//        SET COACHING_REMARKS = ?, COACHED = ?, DATE_COACHED = ?, COACHED_BY = ?
//        WHERE ID = ?`,
//       [COACHING_REMARKS, COACHED, DATE_COACHED, COACHED_BY, auditId],
//     );

//     res.status(200).send({ message: "Coaching updated successfully." });
//   } catch (err) {
//     console.error("❌ Coaching update failed:", err);
//     res.status(500).send({ error: "Update failed", details: err.message });
//   }
// });

// app.post("/api/dispute", async (req, res) => {
//   try {
//     const connection = await db.getConnection();
//     const { auditId, DISPUTE_REMARKS, COACHED, DISPUTE_DATE, DISPUTED_BY } =
//       req.body;

//     if (!auditId) {
//       return res.status(400).send({ error: "Missing audit ID." });
//     }

//     // ✅ Update Dispute Info
//     await connection.execute(
//       `UPDATE z_webapp_cmx_qa.db_cmx_qa_audits_data
//        SET DISPUTE_REMARKS = ?, COACHED = ?, DISPUTE_DATE = ?, DISPUTED_BY = ?
//        WHERE ID = ?`,
//       [DISPUTE_REMARKS, COACHED, DISPUTE_DATE, DISPUTED_BY, auditId],
//     );

//     // ✅ Fetch full audit data (so you can use it in the email)
//     const [auditResult] = await connection.execute(
//       `SELECT * FROM z_webapp_cmx_qa.db_cmx_qa_audits_data WHERE ID = ? LIMIT 1`,
//       [auditId],
//     );

//     const data = auditResult[0];

//     if (!data) {
//       return res.status(404).send({ error: "Audit not found." });
//     }

//     // ✅ Count flags (ZTP_01_RESULT to ZTP_06_RESULT === "Flag")
//     const flagCount = [
//       data.ZTP_01_RESULT,
//       data.ZTP_02_RESULT,
//       data.ZTP_03_RESULT,
//       data.ZTP_04_RESULT,
//       data.ZTP_05_RESULT,
//       data.ZTP_06_RESULT,
//     ].filter((val) => val === "Flag").length;

//     // ✅ Fetch emails
//     const [agentEmailResult] = await connection.execute(
//       `SELECT EMAIL FROM z_webapp_central_auth.db_dr_employee_lookup WHERE EMPLOYEEID = ? LIMIT 1`,
//       [data.AGENT_ID],
//     );
//     const [supEmailResult] = await connection.execute(
//       `SELECT EMAIL FROM z_webapp_central_auth.db_dr_employee_lookup WHERE EMPLOYEEID = ? LIMIT 1`,
//       [data.SUPERVISOR_ID],
//     );
//     const [auditorEmailResult] = await connection.execute(
//       `SELECT EMAIL FROM z_webapp_central_auth.db_dr_employee_lookup WHERE EMPLOYEEID = ? LIMIT 1`,
//       [data.EVALUATOR_ID],
//     );

//     const agentEmail = agentEmailResult[0]?.EMAIL || null;
//     const supEmail = supEmailResult[0]?.EMAIL || null;
//     const auditorEmail = auditorEmailResult[0]?.EMAIL || null;

//     // ✅ Send Email
//     await transporter.sendMail({
//       from: "noreply@callmaxsolutions.com",
//       to: auditorEmail,
//       cc: `${supEmail}; ${agentEmail}; jr.lunas@callmaxsolutions.com; rja.enerlan@callmaxsolutions.com; c.ruiz@callmaxsolutions.com`,
//       subject: `Dispute Notification: ${data.EVALUATION_TYPE} - ${data.QA_FORM_NAME} | ${data.AGENT_NAME}`,
//       html: `
//         <div style="font-family: Arial, sans-serif; font-size: 14px; color: #333;">
//           <p>Hi <strong>${data.EVALUATOR}</strong>,</p>

//           <p>A dispute has been raised regarding the <strong>${data.EVALUATION_TYPE}</strong> you conducted for
//           <strong>${data.AGENT_NAME}</strong> on <strong>${data.EVALUATION_DATE}</strong>. Please review the following details:</p>

//           <table style="width: 75%; border-collapse: collapse; margin: 16px 0;">
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Account</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${data.ACCOUNT}</td></tr>
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Line of Business (LOB)</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${data.LOB}</td></tr>
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Task</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${data.TASK}</td></tr>
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>QA Score</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${data.QA_SCORE}% (${data.POINTS_ATTAINED}/${data.POINTS_POSSIBLE})</td></tr>
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Comments</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${data.COMMENTS}</td></tr>
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Flags Detected</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${flagCount}</td></tr>
//             <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Dispute Remarks</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${DISPUTE_REMARKS}</td></tr>
//           </table>

//           <p>You may view and resolve the audit via the QA Portal:</p>
//           <p><a href="https://qa.cmxph.com" style="color: #1a73e8;">https://qa.cmxph.com</a></p>

//           <hr style="margin: 30px 0; border-top: 1px solid #ddd;" />

//           <p style="font-size: 12px; color: #888;">
//             <strong>Confidentiality & Data Privacy Notice:</strong><br />
//             This email and its attachments are confidential. If you received this in error, please notify the sender and delete it.
//           </p>
//         </div>
//       `,
//     });

//     // ✅ Send response after everything
//     res
//       .status(200)
//       .send({ message: "Dispute filed and email sent successfully." });
//   } catch (err) {
//     console.error("❌ Dispute update failed:", err);
//     if (!res.headersSent) {
//       res.status(500).send({ error: "Update failed", details: err.message });
//     }
//   }
// });

// app.post("/api/validDispute", async (req, res) => {
//   try {
//     const connection = await db.getConnection();
//     const { auditId, DISPUTE_DISPO, DISPUTE_VALIDATED_BY, DISPUTE_RESO } =
//       req.body;

//     if (!auditId) {
//       return res.status(400).send({ error: "Missing audit ID." });
//     }

//     // ✅ Update Dispute Info
//     await connection.execute(
//       `UPDATE z_webapp_cmx_qa.db_cmx_qa_audits_data
//        SET COACHED = ?, DISPUTE_VALIDATED_BY = ?, DISPUTE_DISPO = ?
//        WHERE ID = ?`,
//       [DISPUTE_RESO, DISPUTE_VALIDATED_BY, DISPUTE_DISPO, auditId],
//     );

//     // ✅ Fetch full audit data (so you can use it in the email)
//     const [auditResult] = await connection.execute(
//       `SELECT * FROM z_webapp_cmx_qa.db_cmx_qa_audits_data WHERE ID = ? LIMIT 1`,
//       [auditId],
//     );

//     const data = auditResult[0];

//     if (!data) {
//       return res.status(404).send({ error: "Audit not found." });
//     }

//     // ✅ Count flags (ZTP_01_RESULT to ZTP_06_RESULT === "Flag")
//     const flagCount = [
//       data.ZTP_01_RESULT,
//       data.ZTP_02_RESULT,
//       data.ZTP_03_RESULT,
//       data.ZTP_04_RESULT,
//       data.ZTP_05_RESULT,
//       data.ZTP_06_RESULT,
//     ].filter((val) => val === "Flag").length;

//     // ✅ Fetch emails
//     const [agentEmailResult] = await connection.execute(
//       `SELECT EMAIL FROM z_webapp_central_auth.db_dr_employee_lookup WHERE EMPLOYEEID = ? LIMIT 1`,
//       [data.AGENT_ID],
//     );
//     const [supEmailResult] = await connection.execute(
//       `SELECT EMAIL FROM z_webapp_central_auth.db_dr_employee_lookup WHERE EMPLOYEEID = ? LIMIT 1`,
//       [data.SUPERVISOR_ID],
//     );
//     const [auditorEmailResult] = await connection.execute(
//       `SELECT EMAIL FROM z_webapp_central_auth.db_dr_employee_lookup WHERE EMPLOYEEID = ? LIMIT 1`,
//       [data.EVALUATOR_ID],
//     );

//     const agentEmail = agentEmailResult[0]?.EMAIL || null;
//     const supEmail = supEmailResult[0]?.EMAIL || null;
//     const auditorEmail = auditorEmailResult[0]?.EMAIL || null;

//     // ✅ Send Email
//     await transporter.sendMail({
//       from: "noreply@callmaxsolutions.com",
//       to: auditorEmail,
//       cc: `${supEmail}; ${agentEmail}; jr.lunas@callmaxsolutions.com; rja.enerlan@callmaxsolutions.com; c.ruiz@callmaxsolutions.com`,
//       subject: `Dispute Notification: ${data.EVALUATION_TYPE} - ${data.QA_FORM_NAME} | ${data.AGENT_NAME}`,
//       html: `
//       <div style="font-family: Arial, sans-serif; font-size: 14px; color: #333;">
//         <p>Hi <strong>${data.EVALUATOR}</strong>,</p>

//         <p>The dispute raised regarding the <strong>${data.EVALUATION_TYPE}</strong> conducted for
//         <strong>${data.AGENT_NAME}</strong> on <strong>${data.EVALUATION_DATE}</strong> was concluded as ${data.COACHED}.

//         <table style="width: 75%; border-collapse: collapse; margin: 16px 0;">
//           <tr><td style="padding: 10px; border: 1px solid #ccc;"><strong>Disposition Remarks:</strong></td><td style="padding: 10px; border: 1px solid #ccc;">${DISPUTE_DISPO}</td></tr>
//         </table>

//         <p>You may view and resolve the audit via the QA Portal:</p>
//         <p><a href="https://qa.cmxph.com" style="color: #1a73e8;">https://qa.cmxph.com</a></p>

//         <hr style="margin: 30px 0; border-top: 1px solid #ddd;" />

//         <p style="font-size: 12px; color: #888;">
//           <strong>Confidentiality & Data Privacy Notice:</strong><br />
//           This email and its attachments are confidential. If you received this in error, please notify the sender and delete it.
//         </p>
//       </div>
//     `,
//     });

//     // ✅ Send response after everything
//     res
//       .status(200)
//       .send({ message: "Dispute Update and email sent successfully." });
//   } catch (err) {
//     console.error("❌ Dispute update failed:", err);
//     res.status(500).send({ error: "Update failed", details: err.message });
//   }
// });

app.post("/api/audit_status", async (req, res) => {
  try {
    const connection = await db.getConnection();
    const { auditId, STATUS, DISPUTE_REASON } = req.body;

    if (!auditId) {
      return res.status(400).json({ error: "Missing audit ID" });
    }

    const sql = `
      UPDATE 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits
      SET STATUS = ?, DISPUTEREASON = ? 
      WHERE ID = ?
    `;

    await connection.execute(sql, [STATUS, DISPUTE_REASON || "", auditId]);

    res.status(200).json({ message: "Acknowledged successfully." });
  } catch (err) {
    console.error("❌ Acknowledgement failed:", err);
    res.status(500).json({ error: "Acknowledgement update failed" });
  }
});

app.post("/api/dispute_disposition", async (req, res) => {
  try {
    const connection = await db.getConnection();
    const { auditId, STATUS, DISPUTE_DISPOSITION } = req.body;

    if (!auditId) {
      return res.status(400).json({ error: "Missing audit ID" });
    }

    const sql = `
      UPDATE 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits
      SET STATUS = ?, DISPUTEDISPOSITION = ? 
      WHERE ID = ?
    `;

    await connection.execute(sql, [
      STATUS,
      DISPUTE_DISPOSITION || "",
      auditId || "",
    ]);

    res.status(200).json({ message: "Acknowledged successfully." });
  } catch (err) {
    console.error("❌ Acknowledgement failed:", err);
    res.status(500).json({ error: "Acknowledgement update failed" });
  }
});

//Training Request
app.get("/api/trainingRequest", async (req, res) => {
  const query = `
    SELECT * FROM z_webapp_cmx_qa.db_training_requests;
  `;

  try {
    const [result] = await db.query(query);
    res.json(result);
  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ error: "Database error" });
  }
});

app.post("/api/trainingRequest", async (req, res) => {
  try {
    const connection = await db.getConnection();

    const {
      requestor_id,
      requestor_name,
      requestor_email,
      account,
      lob,
      account_manager,
      team_leader,
      training_type,
      target_start_date,
      target_end_date,
      participant_count,
      participants,
      remarks,
      status,
    } = req.body;

    if (
      !requestor_id ||
      !requestor_name ||
      !account ||
      !lob ||
      !training_type
    ) {
      return res.status(400).json({ error: "Missing required fields." });
    }

    const sql = `
      INSERT INTO z_webapp_cmx_qa.db_training_requests (
        request_datetime,
        requestor_id,
        requestor_name,
        requestor_email,
        account,
        lob,
        account_manager,
        team_leader,
        training_type,
        participant_count,
        participants,
        target_start_date,
        target_end_date,
        remarks,
        status
      ) VALUES (
        NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `;

    const values = [
      requestor_id,
      requestor_name,
      requestor_email,
      account,
      lob,
      account_manager,
      team_leader,
      training_type,
      participant_count,
      participants,
      target_start_date
        ? new Date(target_start_date).toISOString().split("T")[0]
        : null,
      target_end_date
        ? new Date(target_end_date).toISOString().split("T")[0]
        : null,
      remarks,
      status,
    ];

    await connection.execute(sql, values);
    res
      .status(201)
      .json({ message: "Training request submitted successfully." });
  } catch (err) {
    console.error("❌ Failed to insert training request:", err);
    res.status(500).json({ error: "Failed to submit training request." });
  }
});

app.get("/api/trainerList", async (req, res) => {
  try {
    const connection = await db.getConnection();

    // Step 1: Get the latest table from b_cmx_daily_employee_roster
    const [tables] = await connection.execute(`
      SELECT TABLE_NAME
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = 'b_cmx_daily_employee_roster'
        AND TABLE_NAME LIKE 'db_cmxph_empinfo_%'
      ORDER BY TABLE_NAME DESC
      LIMIT 1
    `);

    if (!tables.length) {
      return res.status(404).json({ error: "No roster table found." });
    }

    const latestTable = tables[0].TABLE_NAME;

    // Step 2: Use the latest table in the main query
    const sql = `
      SELECT FULLNAME
      FROM b_cmx_daily_employee_roster.${latestTable}
      WHERE (
          LOWER(POSITION) LIKE '%quality%' OR LOWER(POSITION) LIKE '%qt%' OR LOWER(POSITION) LIKE '%quality and training%' OR LOWER(POSITION) LIKE '%quality and trainer%'
      )
      AND EMPLOYEESTATUS IN ('Regular', 'Probationary')
      ORDER BY FULLNAME
    `;

    const [rows] = await connection.execute(sql);
    res.status(200).json(rows);
  } catch (error) {
    console.error("❌ Failed to fetch trainer list:", error);
    res.status(500).json({ error: "Trainer lookup failed" });
  }
});

app.put("/api/trainingRequest/:id", async (req, res) => {
  const { id } = req.params;
  const {
    actual_start_date,
    actual_end_date,
    assigned_trainer,
    status,
    remarks,
  } = req.body;

  if (!id)
    return res.status(400).json({ error: "Missing training request ID" });

  try {
    const connection = await db.getConnection();

    const sql = `
      UPDATE z_webapp_cmx_qa.db_training_requests
      SET
        actual_start_date = ?,
        actual_end_date = ?,
        assigned_trainer = ?,
        status = ?,
        remarks = ?
      WHERE id = ?
    `;

    await connection.execute(sql, [
      actual_start_date,
      actual_end_date,
      assigned_trainer,
      status,
      remarks,
      id,
    ]);

    res.status(200).json({ message: "Update successful" });
  } catch (err) {
    console.error("❌ Update error:", err);
    res.status(500).json({ error: "Update failed" });
  }
});

app.post("/api/register", async (req, res) => {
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
      return res.status(409).json({
        success: false,
        message: "This email is already registered.",
      });
    }

    // ✅ Registration will continue via OTP → don't insert anything yet
    connection.release(); // ✅ STILL RELEASE after successful check

    return res.status(202).json({
      success: true,
      message: "OTP required to complete registration.",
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

app.post("/api/verify-and-complete-registration", async (req, res) => {
  const { firstname, lastname, email, phone_num, middlename = "" } = req.body;

  const connection = await db.getConnection();
  try {
    const [existing] = await connection.query(
      `SELECT email FROM 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr WHERE email = ?`,
      [email],
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Email already registered.",
      });
    }

    const id = uuidv4();
    const created_datetime = new Date();

    await connection.query(
      `INSERT INTO 0000_cmx_appdata_appusers.db_cmx_appusers_qaportal_dr (
        id,
        email,
        phone_num,
        firstname,
        middlename,
        lastname,
        created_datetime
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, email, phone_num, firstname, middlename, lastname, created_datetime],
    );

    // 🔑 Generate token after registration
    const token = jwt.sign(
      {
        email,
        role: "user",
        name: `${firstname} ${lastname}`,
      },
      process.env.JWT_SECRET || "your_fallback_secret",
      {
        expiresIn: "12h",
      },
    );

    return res.status(201).json({
      success: true,
      token, // 🔑 Return token here
      user: {
        email,
        firstname,
        lastname,
        middlename,
        role: "user",
      },
    });
  } catch (err) {
    console.error("❌ Error in /verify-and-complete-registration:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  } finally {
    connection.release();
  }
});

// 🔻 Global error handler (place this at the end of your backend file)
app.use((err, req, res, next) => {
  console.error("❌ Global Error:", err);

  if (err.message === "Unsupported file type") {
    return res.status(400).json({ error: "Unsupported file type" });
  }

  // Other Multer-specific errors
  if (err.name === "MulterError") {
    return res.status(400).json({ error: err.message });
  }

  // Fallback
  return res
    .status(500)
    .json({ error: "Something went wrong", details: err.message });
});

// Start the server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
