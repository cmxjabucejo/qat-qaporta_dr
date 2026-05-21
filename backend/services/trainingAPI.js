const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const {
  requireAuth,
  requireRole,
  adminRoles,
} = require("../middleware/authMiddleware");

//Training Request
router.get(
  "/trainingRequest",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

router.post(
  "/trainingRequest",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

router.get(
  "/trainerList",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

router.put(
  "/trainingRequest/:id",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

module.exports = router;
