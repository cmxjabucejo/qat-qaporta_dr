import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../common/Sidebar.jsx";
import Header from "../common/Header.jsx";
import Footer from "../common/Footer.jsx";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { SERVER_URL } from "../lib/constants.js";
import searchIcon from "../../assets/search_symbol.png";
import AuditViewModal from "./AuditViewModal.jsx";
import UserService from "../service/UserService";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { apiFetch } from "../lib/apiFetch";

const Home = ({ user }) => {
  const navigate = useNavigate();
  const [userid, setUserId] = useState("");
  const [empid, setEmpId] = useState("");
  const [userName, setUserName] = useState("");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [rows, setRows] = useState([]);
  const [filteredRows, setFilteredRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [formTemplates, setFormTemplates] = useState([]);
  const [selectedAudit, setSelectedAudit] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState([null, null]);
  const [showOnlyMyAudits, setShowOnlyMyAudits] = useState(false);
  const [startDate, endDate] = dateRange;
  const [formNameOptions, setFormNameOptions] = useState([]);
  const [formNameFilter, setFormNameFilter] = useState(""); // "" = All Forms
  const [formNameQuery, setFormNameQuery] = useState(""); // free-typed query
  const userRole = UserService.getCurrentUser()?.user_access_level;

  // inside Home component:
  const pollRef = useRef(null);

  const norm = (v) => (v ?? "").toString().trim().toLowerCase();

  // normalize for matching: lower, trim, collapse punctuation/spaces
  const normLoose = (v) =>
    (v ?? "")
      .toString()
      .toLowerCase()
      .trim()
      .replace(/[\s._\-\/]+/g, " "); // "v1", "2.1", "2025" remain searchable

  useEffect(() => {
    const loadSession = async () => {
      try {
        const res = await apiFetch(`${SERVER_URL}/api/session`);

        if (!res) return;

        const data = await res.json();

        if (data.success && data.user) {
          const u = data.user;
          console.log("u", u);

          setUserId(u.email || u.userEmail);
          setUserName(u.NAME || u.fullName);
          setEmpId(u.EMPLOYEEID || u.empId);

          // 🔥 fetch audits after session is confirmed
          fetchData(false);
        }
      } catch (err) {
        console.error("Session load error:", err);
      }
    };

    loadSession();
  }, []);

  // replace your fetchData with this
  // 🔥 SESSION-BASED FETCH (uses apiFetch)
  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);

    try {
      const res = await apiFetch(`${SERVER_URL}/api/qaAuditData`);

      // 🔴 if session expired → apiFetch already triggered logout
      if (!res) return;

      const data = await res.json();

      if (Array.isArray(data)) {
        console.log(`🔄 Server returned ${data.length} audit row(s).`);

        setRows(data);

        // ✅ reapply filters
        filterData(
          data,
          searchQuery,
          startDate,
          endDate,
          showOnlyMyAudits,
          formNameQuery,
        );
      } else {
        console.error("Unexpected API response:", data);

        setRows([]);

        filterData(
          [],
          searchQuery,
          startDate,
          endDate,
          showOnlyMyAudits,
          formNameQuery,
        );
      }
    } catch (error) {
      console.error("❌ Error fetching data:", error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  //For the form name filter
  // Build Form Name options from the audits you already fetched
  useEffect(() => {
    const seen = new Set();
    const names = [];
    (rows || []).forEach((r) => {
      const raw = (r?.QA_FORM_NAME ?? "").toString().trim();
      const key = raw.toLowerCase();
      if (raw && !seen.has(key)) {
        seen.add(key);
        names.push(raw);
      }
    });
    names.sort((a, b) => a.localeCompare(b));
    setFormNameOptions(names);
  }, [rows]);

  const normalizeName = (name) =>
    (name ?? "").toString().toLowerCase().trim().replace(/\s+/g, " ");

  const getFirstAndLastName = (name) => {
    const parts = normalizeName(name).split(" ").filter(Boolean);

    if (parts.length === 0) return "";

    if (parts.length === 1) return parts[0];

    return `${parts[0]} ${parts[parts.length - 1]}`;
  };

  const filterData = (
    sourceRows = rows,
    search = searchQuery,
    start = startDate,
    end = endDate,
    onlyMine = showOnlyMyAudits,
    formQuery = formNameQuery,
  ) => {
    let filtered = sourceRows;

    if (search) {
      filtered = filtered.filter((row) =>
        Object.values(row).some((val) =>
          val?.toString().toLowerCase().includes(search.toLowerCase()),
        ),
      );
    }

    if (start && end) {
      filtered = filtered.filter((row) => {
        if (!row.EVALUATION_DATE) return false;
        const evalDate = new Date(row.EVALUATION_DATE);
        const evalDateOnly = new Date(
          evalDate.getFullYear(),
          evalDate.getMonth(),
          evalDate.getDate(),
        );
        const fromDate = new Date(
          start.getFullYear(),
          start.getMonth(),
          start.getDate(),
        );
        const toDate = new Date(
          end.getFullYear(),
          end.getMonth(),
          end.getDate(),
        );
        return evalDateOnly >= fromDate && evalDateOnly <= toDate;
      });
    }

    // 🔎 form name partial search (handles "2.1", "v1", "2025", etc.)
    if (formQuery) {
      const q = normLoose(formQuery);
      filtered = filtered.filter((row) =>
        normLoose(row.QA_FORM_NAME).includes(q),
      );
    }

    // const hasQARole = UserService.getQARole() === "true";
    // const hasQAAdminRole = UserService.getQAAdminRole() === "true";

    // if (hasQARole || hasQAAdminRole) {
    //   if (onlyMine) {
    //     filtered = filtered.filter(
    //       (row) => row.EVALUATOR_NAME?.trim() === userName?.trim()
    //     );
    //   }
    // } else {
    //   if (empid) {
    //     filtered = filtered.filter(
    //       (row) =>
    //         row.AGENT_ID !== undefined &&
    //         empid !== undefined &&
    //         row.AGENT_ID.toString().trim() === empid.toString().trim()
    //     );
    //   } else {
    //     filtered = [];
    //   }
    // }

    const userRole = UserService.getCurrentUser()?.user_access_level;

    if (["Admin", "QA", "Manager", "TL"].includes(userRole)) {
      if (onlyMine) {
        const localNameKey = getFirstAndLastName(userName);

        filtered = filtered.filter((row) => {
          const rowNameKey = getFirstAndLastName(row.EVALUATOR_NAME);
          return rowNameKey === localNameKey;
        });
      }
    } else {
      if (empid) {
        filtered = filtered.filter(
          (row) =>
            row.AGENT_ID !== undefined &&
            empid !== undefined &&
            row.AGENT_ID.toString().trim() === empid.toString().trim(),
        );
      } else {
        filtered = [];
      }
    }

    console.log(`📊 Displaying ${filtered.length} row(s) in the table.`);
    setFilteredRows(filtered);
    setLoading(false);
  };

  useEffect(() => {
    filterData(
      rows,
      searchQuery,
      startDate,
      endDate,
      showOnlyMyAudits,
      formNameQuery,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, searchQuery, startDate, endDate, showOnlyMyAudits, formNameQuery]);

  const handleCheckboxChange = (e) => {
    const checked = e.target.checked;
    setShowOnlyMyAudits(checked);
  };

  const handleSearchQueryChange = (e) => {
    const value = e.target.value;
    setSearchQuery(value);
  };

  const handleDateRangeChange = (update) => {
    setDateRange(update);
  };

  const handleRowDoubleClick = (row) => {
    setLoading(true);
    const { ID, QA_FORM_NAME } = row;
    if (ID && QA_FORM_NAME) {
      setSelectedAudit({ ID, QA_FORM_NAME });
      setShowModal(true);
    } else {
      console.error("Missing ID or QA_FORM_NAME:", { ID, QA_FORM_NAME });
    }
    setLoading(false);
  };

  const selectedTemplate = formTemplates.find(
    (form) => form.QA_FORM_NAME === selectedAudit?.QA_FORM_NAME,
  );

  // add near other handlers in Home
  const handleDownloadExcel = async () => {
    const ExcelJS = (await import("exceljs")).default;

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Audits");

    // Define columns
    worksheet.columns = [
      { header: "QA Form", key: "qaForm", width: 40 },
      { header: "Evaluation Date", key: "evaluationDate", width: 20 },
      { header: "Evaluation Type", key: "evaluationType", width: 20 },
      { header: "Auditor", key: "auditor", width: 30 },
      { header: "Supervisor", key: "supervisor", width: 30 },
      { header: "Agent", key: "agent", width: 30 },
      { header: "QA Score", key: "qaScore", width: 15 },
      { header: "Status", key: "status", width: 15 },
    ];

    // Header styling
    worksheet.getRow(1).font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
    };

    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "4D68AA" },
    };

    worksheet.getRow(1).alignment = {
      vertical: "middle",
      horizontal: "center",
    };

    // Add data rows
    filteredRows.forEach((r) => {
      worksheet.addRow({
        qaForm: r.QA_FORM_NAME ?? "",
        evaluationDate: r.EVALUATION_DATE
          ? new Date(r.EVALUATION_DATE).toISOString().split("T")[0]
          : "",
        evaluationType: r.EVALUATION_TYPE ?? "",
        auditor: r.EVALUATOR_NAME ?? "",
        supervisor: r.SUPERVISOR_NAME ?? "",
        agent: r.AGENT_NAME ?? "",
        qaScore:
          r.QA_SCORE !== undefined && r.QA_SCORE !== null
            ? Number(r.QA_SCORE)
            : "",
        status: r.STATUS ?? "",
      });
    });

    // Add borders to all cells
    worksheet.eachRow((row) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };
      });
    });

    // Generate file
    const buffer = await workbook.xlsx.writeBuffer();

    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;

    const today = new Date().toISOString().slice(0, 10);
    a.download = `cmx-audits-${today}.xlsx`;

    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header pageTitle="Dashboard" />
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="relative h-full">
          <Sidebar isCollapsed={isSidebarCollapsed} />
          <button
            className="absolute top-1/2 right-[-8px] bg-gray-800 text-white p-2 rounded transform -translate-y-1/2 mr-2"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          >
            {isSidebarCollapsed ? "❯" : "❮"}
          </button>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col p-4 overflow-auto">
          {/* Page Header */}
          <div className="bg-white p-4 rounded-lg shadow-md mb-4 flex items-center justify-between">
            <h1 className="text-2xl font-semibold text-gray-800">
              CMX Quality Audits
            </h1>
          </div>

          <ToastContainer />

          {/* Search & File Upload Section */}
          <div className="flex items-center w-2/3 gap-4 mb-4">
            {/* Search box */}
            <input
              type="text"
              placeholder="Search"
              value={searchQuery}
              onChange={handleSearchQueryChange}
              className="flex-1 h-10 w-[100px] px-4 pl-12 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{
                backgroundImage: `url(${searchIcon})`,
                backgroundSize: "16px",
                backgroundPosition: "10px center",
                backgroundRepeat: "no-repeat",
              }}
            />

            {/* Date filter */}
            <DatePicker
              selectsRange
              startDate={startDate}
              endDate={endDate}
              onChange={handleDateRangeChange}
              className="h-10 px-4 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholderText="Filter by Evaluation Date"
              dateFormat="yyyy-MM-dd"
              isClearable
            />

            <select
              value={formNameQuery || ""} // ← bind to formNameQuery
              onChange={(e) => {
                const v = e.target.value;
                // set the form filter ("" = all)
                setFormNameQuery(v === "__ALL__" ? "" : v);

                // IMPORTANT: ensure filtering comes from the full dataset,
                // not intersected with other filters
                setSearchQuery(""); // clear free-text search
                setDateRange([null, null]); // clear date filter
                // (optional) keep "Show only my Audits" as-is; remove this next
                // line if you want it to also reset:
                // setShowOnlyMyAudits(false);
              }}
              className="h-10 px-3 border border-gray-300 rounded-lg shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-[220px]"
              title="Filter by QA Form Name"
            >
              {/* placeholder */}
              <option value="" disabled hidden>
                Filter by QA Form Name
              </option>
              {/* clear option */}
              <option value="__ALL__">All Forms</option>

              {formNameOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            {["Admin", "QA", "Manager", "TL"].includes(userRole) && (
              <label className="flex items-center text-sm gap-2">
                <input
                  type="checkbox"
                  checked={showOnlyMyAudits}
                  onChange={handleCheckboxChange}
                  className="form-checkbox h-4 w-4 text-blue-600"
                />
                Show only my Audits
              </label>
            )}

            {["Admin", "QA", "Manager", "TL"].includes(userRole) && (
              <button
                className="
      inline-flex flex-none items-center justify-center
      px-4 py-2 h-9 min-w-[96px]
      text-sm font-medium whitespace-nowrap
      rounded-lg bg-blue-600 text-white hover:bg-blue-700
      focus:outline-none focus:ring-2 focus:ring-offset-1
    "
                onClick={() => {
                  setSearchQuery("");
                  setDateRange([null, null]);
                  setShowOnlyMyAudits(false);
                  setFormNameQuery("");
                }}
              >
                View All
              </button>
            )}

            {/* 
            {(UserService.getQAAdminRole() === "true" ||
              UserService.getQARole() === "true") && (
              <button
                className="
        inline-flex flex-none items-center justify-center
        px-4 py-2 h-9 min-w-[120px]
        text-sm font-medium whitespace-nowrap
        rounded-lg bg-green-600 text-white hover:bg-green-700
        focus:outline-none focus:ring-2 focus:ring-offset-1
      "
                onClick={handleDownloadExcel}
                title="Download the currently filtered rows as Excel"
              >
                Download (.xlsx)
              </button>
            )} */}
          </div>

          {/* Table Section */}
          <div className="overflow-auto bg-white shadow-md rounded-lg">
            <table className="min-w-full border-collapse">
              {/* Table Header */}
              <thead>
                <tr className="bg-blue-900 text-white text-sm">
                  {[
                    "QA Form",
                    "Evaluation Date",
                    "Evaluation Type",
                    "Auditor",
                    "Supervisor",
                    "Agent",
                    "QA Score",
                    "Status",
                  ].map((header, index) => (
                    <th
                      key={index}
                      className={`px-4 py-3 border-b border-gray-200 ${
                        header === "QA Score" ? "text-center" : "text-left"
                      }`}
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>

              {/* Table Body */}
              <tbody>
                {filteredRows.length > 0 ? (
                  filteredRows.map((row, index) => (
                    <tr
                      key={index}
                      className="hover:bg-gray-200 transition text-sm cursor-pointer"
                      onDoubleClick={() => handleRowDoubleClick(row)}
                    >
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.QA_FORM_NAME || "—"}
                      </td>
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.EVALUATION_DATE
                          ? new Date(row.EVALUATION_DATE).toLocaleDateString(
                              "en-US",
                              {
                                year: "numeric",
                                month: "2-digit",
                                day: "2-digit",
                              },
                            )
                          : "—"}
                      </td>
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.EVALUATION_TYPE || "—"}
                      </td>
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.EVALUATOR_NAME || "—"}
                      </td>
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.SUPERVISOR_NAME || "—"}
                      </td>
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.AGENT_NAME || "—"}
                      </td>
                      <td
                        className={`px-4 py-3 border-b border-gray-200 text-center font-semibold ${
                          row.QA_SCORE >= 95
                            ? "text-green-700"
                            : row.QA_SCORE >= 85
                              ? "text-yellow-600"
                              : "text-red-600"
                        }`}
                      >
                        {row.QA_SCORE !== undefined && row.QA_SCORE !== null
                          ? `${parseFloat(row.QA_SCORE).toFixed(2)}%`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 border-b border-gray-200 text-left">
                        {row.STATUS || "—"}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="10" className="text-center py-3 text-gray-500">
                      No data available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showModal && selectedAudit?.ID && selectedAudit?.QA_FORM_NAME && (
        <AuditViewModal
          audit={selectedAudit}
          onClose={() => {
            fetchData();
            setShowModal(false);
          }}
        />
      )}

      {/* Progress Modal */}
      {loading && (
        <div className="progressModal-overlay">
          <div className="progressModal-content">
            <div className="progressModal-spinner"></div>
            <p>Loading, please wait...</p>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
};

export default Home;
