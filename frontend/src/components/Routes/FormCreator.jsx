import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../common/Sidebar.jsx";
import Header from "../common/Header.jsx";
import Footer from "../common/Footer.jsx";
import axios from "axios";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { SERVER_URL } from "../lib/constants.js";
import { apiFetch } from "../lib/apiFetch.js";
import searchIcon from "../../assets/search_symbol.png";
import downloadIcon from "../../assets/download_icon.png";
import CreateQAFormModal from "./CreateQAFormModal";
import ViewQAModal from "./ViewQAModal";

const FormCreator = ({ user }) => {
  const navigate = useNavigate();
  const [userid, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [rows, setRows] = useState([]);
  const [filteredRows, setFilteredRows] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [selectedFormHeader, setSelectedFormHeader] = useState(null);
  const [selectedFormDetails, setSelectedFormDetails] = useState(null);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);

  const tableRef = useRef(null);

  // 👇 centralize headers so colSpan stays in sync
  const columns = [
    "QA Form Name",
    "Account",
    "LOB",
    "Task",
    "Created Date",
    "Created By",
    "Status",
    "Recipients",
    "Score Scale",
  ];

  const fetchData = async () => {
    const toastId = "no-qa-forms-toast";

    try {
      const res = await apiFetch(`${SERVER_URL}/api/qa_form_list?site=DR`);

      // 🔴 session expired → apiFetch already handled redirect
      if (!res) return;

      const rawData = await res.json();

      if (!Array.isArray(rawData) || rawData.length === 0) {
        if (!toast.isActive(toastId)) {
          toast.info("No Existing QA Forms", { toastId });
        }
        setRows([]);
        setFilteredRows([]);
        return;
      }

      const dedupByFormName = (arr) => {
        const m = new Map();
        arr.forEach((r) => {
          if (!m.has(r.QA_FORM_NAME)) m.set(r.QA_FORM_NAME, r);
        });
        return [...m.values()];
      };

      const mappedRows = rawData.map((row) => ({
        ...row,
        QA_FORM_NAME: row.QA_FORM_NAME ?? "",
        ACCOUNT: row.ACCOUNT ?? "",
        LOB: row.LOB ?? "",
        TASK: row.TASK ?? "",
        CREATED_DATE: row.CREATED_DATE ?? null,
        CREATED_BY: row.CREATED_BY ?? "",
        STATUS: row.STATUS ?? "",
        EMAIL_RECEIPIENT: row.EMAIL_RECEIPIENT ?? "",
        GREEN_MIN: row.GREEN_MIN ?? 85,
        YELLOW_MIN: row.YELLOW_MIN ?? 80,
        RED_MAX: row.RED_MAX ?? 70,
      }));

      const deduped = dedupByFormName(mappedRows);

      setRows(deduped);
      setFilteredRows(deduped);

      console.log("✅ QA Forms loaded:", deduped.length);
    } catch (error) {
      console.error("❌ Error fetching QA forms:", error);
      toast.error("Failed to fetch QA forms");
    }
  };

  // useEffect(() => {
  //   fetchData();

  //   const storedUserId = localStorage.getItem("userid");
  //   const storedUserName = localStorage.getItem("name");
  //   setUserId(storedUserId);
  //   setUserName(storedUserName);
  // }, []);

  useEffect(() => {
    if (!user) return;

    console.log("✅ FormCreator USER:", user);

    // ✅ ID
    setUserId(user.email || user.userEmail || "");

    // ✅ NAME (match your real structure)
    const finalName =
      user.fullName ||
      user.NAME ||
      `${user.userFirstname || ""} ${user.userLastname || ""}`.trim() ||
      user.email ||
      "";

    setUserName(finalName);

    console.log("🔥 FormCreator NAME:", finalName);

    // fetch data AFTER user is ready
    fetchData();
  }, [user]);

  const handleSearchQueryChange = (e) => {
    const query = e.target.value.toLowerCase();
    setSearchQuery(query);
    const filtered = rows.filter(
      (row) =>
        (row.QA_FORM_NAME || "").toLowerCase().includes(query) ||
        (row.ACCOUNT || "").toLowerCase().includes(query) ||
        (row.LOB || "").toLowerCase().includes(query) ||
        (row.TASK || "").toLowerCase().includes(query) ||
        (row.CREATED_BY || "").toLowerCase().includes(query) ||
        (row.STATUS || "").toLowerCase().includes(query) ||
        (row.EMAIL_RECEIPIENT || "").toLowerCase().includes(query) ||
        (row.GREEN_MIN ?? "").toString().includes(query) ||
        (row.YELLOW_MIN ?? "").toString().includes(query) ||
        (row.RED_MAX ?? "").toString().includes(query),
    );
    setFilteredRows(filtered);
  };

  const handleRowDoubleClick = async (qaFormName) => {
    try {
      const res = await apiFetch(
        `${SERVER_URL}/api/qa_form_by_name/${encodeURIComponent(qaFormName)}`,
      );

      // 🔴 session expired → apiFetch already handled it
      if (!res) return;

      const data = await res.json();

      // backend returns { header, details }
      setSelectedFormHeader(data.header);
      setSelectedFormDetails(data.details);
      setIsViewModalOpen(true);
    } catch (err) {
      console.error("❌ Failed to load full form details:", err);
      toast.error("Failed to load form details.");
    }
  };

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header userName={userName} userid={userid} pageTitle="Dashboard" />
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
          <div className="bg-white p-4 rounded-lg shadow-md mb-4 flex items-center justify-between">
            <h1 className="text-2xl font-semibold text-gray-800">
              QA Forms Catalog
            </h1>
          </div>

          <ToastContainer />

          {/* Search & Actions */}
          <div className="flex items-center gap-4 mb-4">
            <input
              type="text"
              placeholder="Search"
              value={searchQuery}
              onChange={handleSearchQueryChange}
              className="flex-1 h-10 px-4 pl-12 lg:max-w-2xl border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{
                backgroundImage: `url(${searchIcon})`,
                backgroundSize: "16px",
                backgroundPosition: "10px center",
                backgroundRepeat: "no-repeat",
              }}
            />
            <button
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
              onClick={() => {
                setSearchQuery("");
                setFilteredRows(rows);
              }}
            >
              View All
            </button>
            <button
              className="px-4 py-2 justify-end bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
              onClick={() => setShowModal(true)}
            >
              Create New QA Form
            </button>
            <CreateQAFormModal
              isOpen={showModal}
              onClose={() => setShowModal(false)}
              onSuccess={() => {
                setShowModal(false); // close modal
                // 👇 wait for modal state to settle
                setTimeout(() => {
                  fetchData();
                }, 0); // refresh form list
              }}
              userName={userName} // ✅ Pass down explicitly
              userId={userid} // (optional, for future use)
            />
          </div>

          {/* QA Forms Table */}
          <div className="overflow-auto bg-white shadow-md rounded-lg">
            <table className="min-w-full border-collapse">
              <thead>
                <tr className="bg-blue-900 text-white">
                  {columns.map((header, index) => (
                    <th
                      key={index}
                      className="px-4 py-3 text-center text-sm border-b border-gray-200"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length > 0 ? (
                  filteredRows.map((row, index) => {
                    // ⬇️ define thresholds per row
                    const g = Number(row.GREEN_MIN ?? 85);
                    const y = Number(row.YELLOW_MIN ?? 80);
                    const r = Number(row.RED_MAX ?? 70);

                    return (
                      <tr
                        key={index}
                        className="hover:bg-gray-200 transition cursor-pointer"
                        onDoubleClick={() =>
                          handleRowDoubleClick(row.QA_FORM_NAME)
                        }
                      >
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.QA_FORM_NAME || "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.ACCOUNT || "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.LOB || "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.TASK || "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.CREATED_DATE
                            ? new Date(row.CREATED_DATE).toLocaleDateString(
                                "en-US",
                                {
                                  year: "numeric",
                                  month: "2-digit",
                                  day: "2-digit",
                                },
                              )
                            : "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.CREATED_BY || "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm">
                          {row.STATUS || "—"}
                        </td>
                        <td className="px-4 py-3 border-b border-gray-200 text-sm whitespace-pre-wrap break-words max-w-[420px]">
                          {row.EMAIL_RECEIPIENT || "—"}
                        </td>
                        {/* ⬇️ NEW: Score Scale cell */}
                        <td className="px-4 py-3 border-b border-gray-200 text-xs text-left">
                          <div className="space-y-0.5 leading-tight">
                            <div>
                              <span className="font-semibold text-green-700">
                                Green
                              </span>{" "}
                              ≥ {g}%
                            </div>
                            <div>
                              <span className="font-semibold text-yellow-600">
                                Yellow
                              </span>{" "}
                              {y}% – &lt;{g}%
                            </div>
                            <div>
                              <span className="font-semibold text-red-600">
                                Red
                              </span>{" "}
                              ≤ {r}%
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={columns.length} // ⬅️ dynamic colSpan
                      className="text-center py-3 text-gray-500 text-sm"
                    >
                      No QA form data available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* View Modal */}
      <ViewQAModal
        isOpen={isViewModalOpen}
        onClose={() => {
          setIsViewModalOpen(false);
          setSelectedFormHeader(null);
          setSelectedFormDetails([]);
          fetchData(); // 🔄 Refresh the list
        }}
        formHeader={selectedFormHeader}
        formDetails={selectedFormDetails}
      />

      <Footer />
    </div>
  );
};

export default FormCreator;
