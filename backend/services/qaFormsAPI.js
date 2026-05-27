const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const {
  requireAuth,
  requireRole,
  adminRoles,
} = require("../middleware/authMiddleware");

// ✅ REPLACEMENT for the old component-based save endpoints (C01–C10 and ZTP)
router.post(
  "/qa_forms_table",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

// QA Form Designer
// Designer
router.post(
  "/qa_forms_list",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

// Query: list view should NOT join to forms_table to avoid duplicates
router.get(
  "/qa_form_list",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

router.get(
  "/qa_form_by_name/:qaFormName",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

//Disabled/Enable QA Form
router.put(
  "/qa_form_list/:qaFormName/status",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

//julius- new endpoint for updating recipientlist
router.put(
  "/qa_form_list/updateFormReceipients",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);
//julius-end

module.exports = router;
