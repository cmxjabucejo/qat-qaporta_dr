const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

// POST /api/admin/add-employee
router.post(
  "/add-employee",
  requireAuth,
  requireRole("Admin", "QA Admin", "Super Admin"),
  async (req, res) => {
    const isEmailAllowed = (email, allowedDomains = []) => {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!emailRegex.test(email)) return false;

      const domain = email.split("@")[1].toLowerCase();

      return allowedDomains.map((d) => d.toLowerCase()).includes(domain);
    };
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

    if (!isEmailAllowed(email, ["callmaxsolutions.com"])) {
      return res
        .status(400)
        .json({ error: "Invalid email. Please use callmax emails only" });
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
  },
);

router.put(
  "/update-employee",
  requireAuth,
  requireRole("Admin", "QA Admin", "Super Admin"),
  async (req, res) => {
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
  },
);

module.exports = router;
