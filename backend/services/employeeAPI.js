const express = require("express");
const router = express.Router();
const db = require("../config/dbconfig");
const {
  requireAuth,
  requireRole,
  adminRoles,
} = require("../middleware/authMiddleware");

// Example: Express route to fetch all users
router.get(
  "/admin/list-employees",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

// ✅ GET /api/employees - Active Agents from Employee Roster
router.get(
  "/employees",
  requireAuth,
  requireRole(...adminRoles),
  async (req, res) => {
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
  },
);

// ✅ GET /api/supervisors - All supervisors based on unique l1_manager_name + supervisorid
router.get("/supervisors", requireAuth, async (req, res) => {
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

module.exports = router;
