const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const { upload, validateUploadedFile } = require("../utils/upload");
const { s3, BUCKET_NAME } = require("../utils/s3");
const { PutObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");

const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const transporter = require("../utils/mailer");
const fs = require("fs");
const {
  requireAuth,
  requireRole,
  managerRoles,
  adminRoles,
} = require("../middleware/authMiddleware");

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

router.get(
  "/audit_by_id/:id",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

router.post(
  "/save_qa_audit",
  requireAuth,
  requireRole(...adminRoles),
  upload.single("media"),
  async (req, res) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction(); // START TRANSACTION
      const data = req.body;

      // 🔼 Upload to S3 if media file exists
      if (req.file) {
        await validateUploadedFile(req.file.path);
        const file = req.file;
        const timestamp = Date.now();
        const uniqueKey = `qa-audits/${timestamp}-${file.originalname}`;

        const s3Params = {
          Bucket: BUCKET_NAME,
          Key: uniqueKey,
          Body: fs.createReadStream(file.path),
          ContentType: file.mimetype,
        };

        try {
          await s3.send(
            new PutObjectCommand({
              Bucket: BUCKET_NAME,
              Key: uniqueKey,
              Body: fs.createReadStream(file.path),
              ContentType: file.mimetype,
            }),
          );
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
          console.warn(
            `⚠️ Agent not found in employee roster: ${data.AGENT_ID}`,
          );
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

      await connection.commit();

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
      try {
        fs.unlinkSync(req.file.path);
        console.log(`🧹 Invalid temp file removed: ${req.file.path}`);
      } catch (cleanupErr) {
        console.warn(
          `⚠️ Failed to remove invalid temp file: ${req.file.path}`,
          cleanupErr.message,
        );
      }
      console.error("❌ Insert failed:", err);
      res.status(500).send({ error: "Insert failed", details: err.message });
    } finally {
      connection.release();
    }
  },
);

router.get(
  "/media/:s3Key",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
      const command = new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: decodeURIComponent(s3Key),
      });

      const signedUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
      res.json({ url: signedUrl });
    } catch (err) {
      console.error("❌ Failed to generate signed URL:", err);
      res.status(500).json({ error: "Could not generate media access link." });
    }
  },
);

//Get QA Audits
router.get("/qaAuditData", requireAuth, async (req, res) => {
  const isadmin = adminRoles.includes(req.session.user.userLevel);
  let query = "";
  if (isadmin) {
    query = `
    SELECT * 
    FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits 
    WHERE SITE = 'DR' 
    ORDER BY ID DESC;`;
  } else {
    query = `
    SELECT * 
    FROM 1004_cmx_appdata_qaportal_database_dr.db_cmxdr_qa_audits 
    WHERE SITE = 'DR' AND TRIM(AGENT_ID)=?
    ORDER BY ID DESC;`;
  }

  try {
    const [result] = await db.query(
      query,
      isadmin ? [] : [req.session.user.empId.trim()],
    );
    // console.log("Fetched Data:", result); // Logs the data to the VSCode terminal
    res.json(result);
  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ error: "Database error" });
  }
});

// DELETE /api/audit/:id
router.delete(
  "/audit/:id",
  requireAuth,
  requireRole(...managerRoles),
  async (req, res) => {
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
  },
);

router.post(
  "/audit_status",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

router.post(
  "/dispute_disposition",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

module.exports = router;
