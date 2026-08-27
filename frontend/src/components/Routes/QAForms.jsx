import React, { useState, useEffect } from "react";
import Sidebar from "../common/Sidebar.jsx";
import Header from "../common/Header.jsx";
import Footer from "../common/Footer.jsx";
import { SERVER_URL } from "../lib/constants.js";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import Select from "react-select";
import { apiFetch } from "../lib/apiFetch.js";
import { api } from "../lib/axiosInterceptor.js";

const QAForms = ({ user }) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [userid, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [rows, setRows] = useState([]);
  const [qaFormOptions, setQAFormOptions] = useState([]);
  const [selectedForm, setSelectedForm] = useState("");
  const [selectedFormAccount, setSelectedFormAccount] = useState("");
  const [allEmployees, setAllEmployees] = useState([]);
  const [isFormGenerated, setIsFormGenerated] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [employeeName, setEmployeeName] = useState("");
  const [isManualEntry, setIsManualEntry] = useState(false);
  const [formData, setFormData] = useState({});
  const [isFormLocked, setIsFormLocked] = useState(false);
  const [manualSupervisorName, setManualSupervisorName] = useState("");
  const [manualSupervisorId, setManualSupervisorId] = useState(null);
  const [ptsDeductible, setPtsDeductible] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [generatedFormFields, setGeneratedFormFields] = useState([]);
  const [filteredRows, setFilteredRows] = useState([]);
  const [observations, setObservations] = useState({});
  const [qaScore, setQaScore] = useState(0);
  const [pointsPossible, setPointsPossible] = useState(0);
  const [pointsAttained, setPointsAttained] = useState(0);
  const [allSupervisors, setAllSupervisors] = useState([]);
  const [isManualSupervisorEntry, setIsManualSupervisorEntry] = useState(false);
  // const [isGenerateDisabled, setIsGenerateDisabled] = useState(true);

  // top of QAForms component
  const [selectedFormHeader, setSelectedFormHeader] = useState(null);
  const [selectedFormDetails, setSelectedFormDetails] = useState(null);

  const parseRecipients = (s = "") =>
    s
      .split(/\s*;\s*/)
      .map((x) => x.trim())
      .filter(Boolean);

  const groupComponentFields = (flatData) => {
    const grouped = {};

    // Step 1: Handle component titles
    Object.entries(flatData).forEach(([key, value]) => {
      const standardComp = key.match(/^(C\d{3})_COMP$/);
      if (standardComp) {
        const compId = standardComp[1];
        grouped[compId] = { title: value, questions: {} };
      }

      // ✅ Special case: C011_ZTP
      if (key === "C011_ZTP") {
        grouped["C011"] = { title: value, questions: {} };
      }
    });

    // Step 2: Handle questions and deductions
    Object.entries(flatData).forEach(([key, value]) => {
      const qMatch = key.match(/^Q(\d{3})_QUESTION$/);
      const pMatch = key.match(/^Q(\d{3})_PTS_DEDUCTIBLE$/);

      if (qMatch) {
        const qId = `Q${qMatch[1]}`;
        const questionText = value;

        if (typeof questionText === "string") {
          const compPrefixMatch = questionText.match(/^(C\d{3}(?:_ZTP)?) -/); // Matches C011_ZTP
          if (compPrefixMatch) {
            const rawPrefix = compPrefixMatch[1]; // e.g. C011_ZTP
            const compId = rawPrefix.includes("_ZTP") ? "C011" : rawPrefix;

            if (!grouped[compId])
              grouped[compId] = { title: "Untitled Component", questions: {} };
            if (!grouped[compId].questions[qId])
              grouped[compId].questions[qId] = {};

            grouped[compId].questions[qId]["QUESTION"] = questionText.replace(
              `${rawPrefix} - `,
              "",
            );
          }
        }
      }

      if (pMatch) {
        const qId = `Q${pMatch[1]}`;
        Object.entries(grouped).forEach(([compId, compData]) => {
          if (compData.questions[qId]) {
            compData.questions[qId]["PTS_DEDUCTIBLE"] = value;
          }
        });
      }
    });

    return grouped;
  };

  useEffect(() => {
    if (!user) return;

    // ✅ ID
    setUserId(user.email || user.userEmail || "");

    // ✅ NAME (match actual structure)
    const finalName =
      user.fullName ||
      user.NAME ||
      `${user.userFirstname || ""} ${user.userLastname || ""}`.trim() ||
      user.email ||
      user.userEmail ||
      "";

    setUserName(finalName);

    // load data AFTER user is ready
    fetchData();
    fetchEmployees();
    fetchSupervisors();
  }, [user]);

  const fetchData = async () => {
    const toastId = "no-qa-forms-toast";

    try {
      const response = await apiFetch(`${SERVER_URL}/api/qa_form_list`);
      // 🔥 IMPORTANT: handle expired session
      if (!response) return;
      const rawData = await response.json(); // ✅ FIX

      if (!Array.isArray(rawData) || rawData.length === 0) {
        if (!toast.isActive(toastId)) {
          toast.info("No Existing QA Forms", { toastId });
        }
        setRows([]);
        setFilteredRows([]);
        setQAFormOptions([]);
        return;
      }

      // Group rows by QA_FORM_NAME
      const grouped = {};

      rawData.forEach((row) => {
        const formName = row.QA_FORM_NAME;

        if (!grouped[formName]) {
          // inside fetchData → when you build grouped[formName]
          grouped[formName] = {
            QA_FORM_NAME: formName,
            ACCOUNT: row.ACCOUNT,
            LOB: row.LOB,
            TASK: row.TASK,
            CREATED_DATE: row.CREATED_DATE,
            CREATED_BY: row.CREATED_BY,
            STATUS: row.STATUS,
            // ⬇️ thresholds with sensible fallbacks
            GREEN_MIN: row.GREEN_MIN ?? 85,
            YELLOW_MIN: row.YELLOW_MIN ?? 80,
            RED_MAX: row.RED_MAX ?? 70,
            components: {},
          };
        }

        // Extract all component/question keys dynamically
        Object.entries(row).forEach(([key, value]) => {
          if (
            /^(C\d{3}_COMP|Q\d{3}_(QUESTION|PTS_DEDUCTIBLE)|C011_ZTP|ZTP_\d{2}_(QUESTION|PTS_DEDUCTIBLE))$/.test(
              key,
            )
          ) {
            grouped[formName].components[key] = value;
          }
        });
      });

      const finalRows = Object.values(grouped);

      setRows(finalRows);
      setFilteredRows(finalRows);
      setQAFormOptions(finalRows.map((r) => r.QA_FORM_NAME));
    } catch (error) {
      console.error("❌ Error fetching QA form data:", error);
      toast.error("Failed to fetch QA form data.");
    }
  };

  const fetchEmployees = async () => {
    try {
      const res = await apiFetch(`${SERVER_URL}/api/employees`);
      if (!res) return;

      const data = await res.json();

      // 🔥 GUARANTEE ARRAY
      const employees = Array.isArray(data)
        ? data
        : Array.isArray(data.data)
          ? data.data
          : [];

      setAllEmployees(employees);
    } catch (error) {
      console.error("❌ Error fetching employees:", error);
      setAllEmployees([]); // fallback
    }
  };

  const fetchSupervisors = async () => {
    try {
      const res = await apiFetch(`${SERVER_URL}/api/supervisors`);
      if (!res) return;

      const data = await res.json();

      // 🔥 GUARANTEE ARRAY
      const supervisors = Array.isArray(data)
        ? data
        : Array.isArray(data.data)
          ? data.data
          : [];

      setAllSupervisors(supervisors);
    } catch (error) {
      console.error("❌ Error fetching supervisors:", error);
    }
  };

  const handleFormChange = (e) => {
    setIsFormGenerated(false);
    const selectedFormName = e.target.value;
    setSelectedForm(selectedFormName);

    const formMeta = rows.find((row) => row.QA_FORM_NAME === selectedFormName);
    setSelectedFormAccount(formMeta ? formMeta.ACCOUNT : "");

    // reset details
    setSelectedFormHeader(null);
    setSelectedFormDetails(null);
    setSelectedEmployeeId("");
    setEmployeeName("");
    setIsManualEntry(false);
  };

  const handleEmployeeChange = (e) => {
    const selectedValue = e.target.value;

    if (selectedValue === "") {
      // If empty option is selected
      setSelectedEmployeeId("");
      setEmployeeName("");
      setFormData((prev) => ({ ...prev, agentID: "" }));
      setIsManualEntry(false); // optional: revert to dropdown mode
      return;
    }

    if (selectedValue === "other") {
      setIsManualEntry(true);
      setEmployeeName("");
      setSelectedEmployeeId("");
      setFormData((prev) => ({ ...prev, agentID: "" }));
      return;
    }

    setIsManualEntry(false);

    const selectedEmp = allEmployees.find(
      (emp) => emp.employeeId === selectedValue,
    );
    if (selectedEmp) {
      setEmployeeName(selectedEmp.employee_name);
      setSelectedEmployeeId(selectedEmp.employeeId);
      setFormData((prev) => ({ ...prev, agentID: selectedEmp.employeeId }));
    }
  };

  const handleSupervisorChange = (e) => {
    const selectedValue = e.target.value;

    if (selectedValue === "") {
      // Clear supervisor values
      setManualSupervisorName("");
      setManualSupervisorId("");
      setIsManualSupervisorEntry(false); // optional
      return;
    }

    if (selectedValue === "other") {
      setIsManualSupervisorEntry(true);
      setManualSupervisorName("");
      setManualSupervisorId("");
      return;
    }

    setIsManualSupervisorEntry(false);

    const selectedSup = allSupervisors.find(
      (sup) => sup.employeeId === selectedValue,
    );
    if (selectedSup) {
      setManualSupervisorName(selectedSup.employee_name);
      setManualSupervisorId(selectedSup.employeeId);
    }
  };

  const handleGenerateForm = async () => {
    // 1. Require QA Form
    if (!selectedForm) {
      toast.warning("Please select a QA Form first.");
      return;
    }

    // 2. Agent validation (dropdown OR manual)
    if (!isManualEntry) {
      // dropdown mode
      if (!selectedEmployeeId || !employeeName) {
        toast.warning("Please select a valid Agent from the list.");
        return;
      }
    } else {
      // manual mode
      if (!employeeName?.trim() || !selectedEmployeeId?.trim()) {
        toast.warning("Please enter Agent Name and Agent ID.");
        return;
      }
    }

    // 3. Supervisor validation (dropdown OR manual)
    if (!isManualSupervisorEntry) {
      // dropdown mode
      if (!manualSupervisorId || !manualSupervisorName) {
        toast.warning("Please select a valid Supervisor from the list.");
        return;
      }
    } else {
      // manual mode
      if (!manualSupervisorName?.trim() || !manualSupervisorId?.trim()) {
        toast.warning("Please enter Supervisor Name and Supervisor ID.");
        return;
      }
    }

    // 4. Evaluation Type
    if (!formData.evaluationType) {
      toast.warning("Please select an Evaluation Type.");
      return;
    }

    // 5. Load form
    try {
      const res = await apiFetch(
        `${SERVER_URL}/api/qa_form_by_name/${encodeURIComponent(selectedForm)}`,
      );

      if (!res) return; // session expired handled globally

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Failed to load QA form");
      }

      // 🔥 SAFE ACCESS
      setSelectedFormHeader(data?.header || {});
      setSelectedFormDetails(data?.details || {});
      setIsFormGenerated(true);
    } catch (err) {
      console.error("❌ Failed to load form:", err);
      toast.error(err.message || "Failed to load QA form details.");
    }
  };

  // // Auto-clear Agent ID input if user deselects agent
  // useEffect(() => {
  //   if (!selectedEmployeeId && !isManualEntry) {
  //     setFormData((prev) => ({ ...prev, agentID: "" }));
  //   }
  // }, [selectedEmployeeId, isManualEntry]);

  // // Auto-clear Supervisor ID and name if user deselects supervisor
  // useEffect(() => {
  //   if (!manualSupervisorId && !isManualSupervisorEntry) {
  //     setManualSupervisorName("");
  //   }
  // }, [manualSupervisorId, isManualSupervisorEntry]);

  const formatDateForSQL = (date) => {
    const d = new Date(date);
    return d.toISOString().slice(0, 19).replace("T", " ");
  };

  const calculateScore = (groupedData, observations) => {
    let possible = 0;
    let attained = 0;
    let ztpFlagged = false;

    Object.entries(groupedData).forEach(([compKey, compData]) => {
      const isZTP = compKey === "C011";
      Object.entries(compData.questions).forEach(([qKey, qVal]) => {
        const obs = observations[qKey];
        const pts = parseFloat(qVal.PTS_DEDUCTIBLE || 0);

        if (isZTP) {
          if (obs === "Flagged") ztpFlagged = true;
        } else {
          if (obs && obs !== "N/A") {
            possible += pts;
            if (obs === "Met") {
              attained += pts;
            }
          }
        }
      });
    });

    setPointsPossible(possible);
    setPointsAttained(attained);
    setQaScore(ztpFlagged ? 0 : possible ? (attained / possible) * 100 : 0);
  };

  const handleObservationChange = (questionKey, value, groupedData) => {
    setObservations((prev) => {
      const updated = { ...prev, [questionKey]: value };
      calculateScore(groupedData, updated);
      return updated;
    });
  };

  const isSaveDisabled = (() => {
    if (!selectedFormDetails) return true;
    const groupedData = groupComponentFields(selectedFormDetails);

    const hasMissingObservations = Object.values(groupedData).some((comp) =>
      Object.keys(comp.questions).some((qId) => !observations[qId]),
    );

    const isCommentsEmpty =
      !formData.observationComments ||
      formData.observationComments.trim() === "";

    return hasMissingObservations || isCommentsEmpty;
  })();

  const handleFileChange = (e) => {
    const { name, files } = e.target;
    if (files && files.length > 0) {
      setFormData((prevData) => ({
        ...prevData,
        [name]: files[0], // Save the selected file to formData
      }));
    }
  };

  const handleSaveForm = async () => {
    if (!selectedFormDetails || !selectedFormHeader || isSaving) return;

    setIsSaving(true);

    const grouped = groupComponentFields(selectedFormDetails);
    const auditFields = {};
    Object.entries(grouped).forEach(([compKey, compData]) => {
      Object.entries(compData.questions).forEach(([qId, qVal]) => {
        auditFields[`${qId}_RESULT`] = observations[qId] || null;
        auditFields[`${qId}_PTS_DEDUCTIBLE`] =
          observations[qId] === "Met"
            ? qVal.PTS_DEDUCTIBLE
            : observations[qId] === "Not Met"
              ? 0
              : null;
      });
    });

    const auditPayload = {
      QA_FORM_NAME: selectedFormHeader.QA_FORM_NAME,
      ACCOUNT: selectedFormHeader.ACCOUNT,
      LOB: selectedFormHeader.LOB,
      TASK: selectedFormHeader.TASK,
      EVALUATION_DATE: formatDateForSQL(new Date()),
      EVALUATION_TYPE: formData.evaluationType,
      AGENT_ID: selectedEmployeeId,
      AGENT_NAME: employeeName,
      SUPERVISOR_ID: manualSupervisorId || selectedEmp?.supervisorId || "",
      SUPERVISOR_NAME:
        manualSupervisorName || selectedEmp?.supervisorName || "",
      EVALUATOR_NAME: userName,
      POINTS_ATTAINED: pointsAttained,
      POINTS_POSSIBLE: pointsPossible,
      QA_SCORE: qaScore,
      COMMENTS: formData.observationComments || "",
      ...auditFields,
    };

    try {
      const formPayload = new FormData();
      Object.entries(auditPayload).forEach(([key, value]) => {
        formPayload.append(key, value);
      });

      if (formData.media) {
        formPayload.append("media", formData.media); // Add uploaded file
      }

      const { data } = await api.post(
        `${SERVER_URL}/api/save_qa_audit`,
        formPayload,
        {
          withCredentials: true,
          headers: {
            "Content-Type": "multipart/form-data",
          },
        },
      );

      const notifiedRecipients = Number(data.notifiedRecipients || 0);
      const notifiedAgent = Number(data.notifiedAgent || 0);

      const parts = [];

      if (notifiedRecipients > 0) {
        parts.push(`Emailed ${notifiedRecipients} form recipient(s)`);
      } else {
        parts.push("No form recipients configured");
      }

      if (notifiedAgent > 0) {
        parts.push("emailed the agent");
      } else {
        parts.push("agent email not found");
      }

      toast.success(`✅ QA Audit saved. ${parts.join(" and ")}.`);
      resetForm();
    } catch (error) {
      console.error("❌ Save Error:", error);

      if (
        error?.response?.status === 400 &&
        error?.response?.data?.error === "Unsupported file type"
      ) {
        toast.error(
          "Unsupported file type. Please upload an image, video, or audio file.",
        );
      } else {
        toast.error("Failed to save QA Audit.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const resetForm = () => {
    setIsFormGenerated(false);
    setSelectedForm("");
    setSelectedFormAccount("");
    setSelectedEmployeeId("");
    setEmployeeName("");
    setFormData({ evaluationType: "", observationComments: "" });
    setManualSupervisorId("");
    setManualSupervisorName("");
    setQaScore(100);
    setPointsPossible(0);
    setPointsAttained(0);
    setPtsDeductible(0);
    setObservations({});
    setGeneratedFormFields([]);
    setIsManualEntry(false);
    setIsFormLocked(false);
  };

  const showCancelButton = !!(
    selectedForm ||
    selectedEmployeeId ||
    employeeName ||
    manualSupervisorName ||
    manualSupervisorId ||
    formData.evaluationType
  );

  const isGenerateDisabled = (() => {
    if (isFormGenerated) return true;

    if (!selectedForm || !selectedEmployeeId || !formData.evaluationType) {
      return true;
    }

    // If supervisor is manually entered, both name and ID are required
    if (isManualSupervisorEntry) {
      return !(manualSupervisorName && manualSupervisorId);
    }

    // If supervisor is selected from dropdown, still ensure ID and name are set
    return !(manualSupervisorName && manualSupervisorId);
  })();

  const selectedEmp = Array.isArray(allEmployees)
    ? allEmployees.find((emp) => emp.employeeId === selectedEmployeeId)
    : null;

  const getScoreColor = (score, header) => {
    const green = Number(header?.GREEN_MIN ?? 95);
    const yellow = Number(header?.YELLOW_MIN ?? 85);
    const red = Number(header?.RED_MAX ?? 70);

    if (score >= green) return "text-green-700";
    if (score >= yellow) return "text-yellow-600";
    if (score <= red) return "text-red-600";
    // (optional) if there's a gap (e.g. 70–80), pick a neutral
    return "text-orange-500";
  };

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header user={user} pageTitle="QA Forms" />

      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Sidebar */}
        <div className="relative h-full">
          <Sidebar isCollapsed={isSidebarCollapsed} user={user} />
          <button
            className="absolute top-1/2 right-[0px] bg-gray-800 text-white p-2 rounded transform -translate-y-1/2"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          >
            {isSidebarCollapsed ? "❯" : "❮"}
          </button>
        </div>

        <ToastContainer
          position="top-right"
          autoClose={10000}
          hideProgressBar
          closeOnClick={false}
          draggable={false}
          toastClassName={() =>
            "relative bg-white text-[#002f6c] text-left shadow-md px-8 py-7 flex items-center text-sm font-medium border-l-[6px] border-[#002f6c] pl-4"
          }
        />

        {/* Main Content */}
        <div className="flex-1 flex flex-col p-4 overflow-y-auto">
          {/* Page Title */}
          <div className="bg-white p-4 rounded-lg shadow-md mb-4">
            <h1 className="text-2xl font-semibold text-gray-800 text-left">
              Create QA Audit
            </h1>
          </div>
          <div className="flex-1 flex flex-row overflow-visible">
            {/* Form Options */}
            <div className="bg-white p-4 rounded-lg shadow-md mb-4 h-full w-full sm:w-1/3 lg:w-full lg:max-w-[400px] ">
              <div className="space-y-4 justify-start">
                {/* QA Form Dropdown */}
                <div className="w-full">
                  <label
                    htmlFor="qa-form-dropdown"
                    className="block text-sm font-bold text-gray-700 text-left"
                  >
                    Select QA Form:
                  </label>
                  <select
                    id="qa-form-dropdown"
                    value={selectedForm}
                    onChange={handleFormChange}
                    className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
                    disabled={isFormGenerated}
                  >
                    <option value="">-- Select --</option>
                    {qaFormOptions.map((formName, index) => (
                      <option key={index} value={formName}>
                        {formName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Agent Name Dropdown */}
                <div className="w-full">
                  <label
                    htmlFor="employee-select"
                    className="block text-sm font-bold text-gray-700 text-left"
                  >
                    Agent Name:
                  </label>
                  {/*Sorted*/}
                  <select
                    id="employee-select"
                    value={isManualEntry ? "other" : selectedEmployeeId}
                    onChange={handleEmployeeChange}
                    className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
                    disabled={isFormGenerated}
                  >
                    <option value="">-- Select --</option>
                    {(allEmployees || [])
                      .slice()
                      .sort((a, b) =>
                        a.employee_name.localeCompare(b.employee_name),
                      )
                      .map((emp) => (
                        <option key={emp.employeeId} value={emp.employeeId}>
                          {emp.employee_name}
                        </option>
                      ))}
                    <option value="other">Other</option>
                  </select>
                </div>

                {/* Manual Agent Name Input */}
                {isManualEntry && (
                  <div className="w-full">
                    <label className="block text-sm font-bold text-gray-700 text-left">
                      Agent Name:
                    </label>
                    <input
                      type="text"
                      className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2"
                      value={employeeName}
                      onChange={(e) => setEmployeeName(e.target.value)}
                      disabled={isFormGenerated}
                    />
                  </div>
                )}

                {/* Agent ID Field */}
                <div className="w-full ">
                  <label className="block text-sm font-bold text-gray-700 text-left">
                    Agent ID:
                  </label>
                  <input
                    type="text"
                    className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2"
                    value={
                      isManualEntry
                        ? selectedEmployeeId || ""
                        : selectedEmployeeId || ""
                    }
                    onChange={(e) => {
                      if (isManualEntry) setSelectedEmployeeId(e.target.value);
                    }}
                    readOnly={!isManualEntry}
                    disabled={isFormGenerated}
                  />
                </div>

                {/* Supervisor Name Dropdown */}
                <div className="w-full relative">
                  <label
                    htmlFor="supervisor-select"
                    className="block text-sm font-bold text-gray-700 text-left"
                  >
                    Supervisor Name:
                  </label>
                  <select
                    id="supervisor-select"
                    onChange={handleSupervisorChange}
                    value={
                      isManualSupervisorEntry ? "other" : manualSupervisorId
                    }
                    className="block w-full max-w-[515px] border border-gray-300 rounded-md shadow-sm px-3 py-2 text-sm"
                    disabled={isFormGenerated}
                  >
                    <option
                      value=""
                      style={{ padding: "0.5rem", height: "2rem" }}
                    >
                      -- Select --
                    </option>
                    {(allSupervisors || [])
                      .slice()
                      .sort((a, b) =>
                        a.employee_name.localeCompare(b.employee_name),
                      )
                      .map((sup) => (
                        <option key={sup.employeeId} value={sup.employeeId}>
                          {sup.employee_name}
                        </option>
                      ))}
                    <option value="other">Other</option>
                  </select>
                </div>

                {/* Manual Supervisor Name Input */}
                {isManualSupervisorEntry && (
                  <div className="w-full">
                    <label className="block text-sm font-bold text-gray-700 text-left">
                      Supervisor Name:
                    </label>
                    <input
                      type="text"
                      className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2"
                      value={manualSupervisorName}
                      onChange={(e) => setManualSupervisorName(e.target.value)}
                      disabled={isFormGenerated}
                    />
                  </div>
                )}

                {/* Supervisor ID Field */}
                <div className="w-full">
                  <label className="block text-sm font-bold text-gray-700 text-left">
                    Supervisor ID:
                  </label>
                  <input
                    type="text"
                    className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2"
                    value={manualSupervisorId}
                    onChange={(e) => {
                      if (isManualSupervisorEntry) {
                        const value = e.target.value;
                        if (value === "" || /^\d+$/.test(value)) {
                          setManualSupervisorId(value);
                        }
                      }
                    }}
                    readOnly={!isManualSupervisorEntry}
                    disabled={isFormGenerated}
                  />
                </div>

                {/* Evaluation Type Dropdown */}
                <div className="w-full">
                  <label
                    htmlFor="evaluation-type"
                    className="block text-sm font-bold text-gray-700 text-left"
                  >
                    Evaluation Type:
                  </label>
                  <select
                    id="evaluation-type"
                    value={formData.evaluationType || ""}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        evaluationType: e.target.value,
                      }))
                    }
                    className="mt-1 block w-full lg:max-w-[515px] rounded-md border border-gray-300 shadow-sm px-3 py-2 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
                    disabled={isFormGenerated}
                  >
                    <option value="">-- Select --</option>
                    <option value="QA Observation">QA Observation</option>
                    <option value="TL Observation">TL Observation</option>
                    <option value="Nesting">Nesting</option>
                  </select>
                </div>
              </div>

              <div className="flex space-x-4 mt-4">
                <button
                  type="button"
                  onClick={handleGenerateForm}
                  className={`px-4 py-2 text-sm rounded-md transition ${
                    isGenerateDisabled
                      ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                      : "bg-indigo-600 text-white hover:bg-indigo-700"
                  }`}
                  disabled={isGenerateDisabled}
                >
                  Generate Form
                </button>

                {showCancelButton && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsFormGenerated(false);
                      setGeneratedFormFields([]);
                      setSelectedForm("");
                      setSelectedEmployeeId("");
                      setEmployeeName("");
                      setFormData((prev) => ({
                        ...prev,
                        evaluationType: "",
                        agentID: "",
                        observationComments: "",
                      }));
                      setIsManualEntry(false);
                      setQaScore(100);
                      setPointsPossible(0);
                      setPtsDeductible(0);
                      setManualSupervisorId("");
                      setManualSupervisorName("");
                      setIsFormLocked(false);
                      setObservations({});
                    }}
                    className="px-4 py-2 text-sm rounded-md bg-red-400 text-white hover:bg-red-600 transition"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md mb-4 w-full h-full sm:w-2/3 lg:w-2/3 lg:min-w-[80%] ml-4 overflow-y-auto">
              {/* generate qa form here */}
              {isFormGenerated &&
                selectedForm &&
                selectedFormDetails &&
                selectedFormHeader &&
                (() => {
                  const groupedData = groupComponentFields(selectedFormDetails);
                  return (
                    <div className="p-6 mb-4 w-full sm:w-2/3 lg:w-full lg:min-w-[100%] ml-1">
                      {/* Header Info */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-y-2 gap-x-12 text-sm mb-6 text-left">
                        <div>
                          <strong>QA FORM NAME:</strong> {selectedForm}
                        </div>
                        <div>
                          <strong>ACCOUNT:</strong>{" "}
                          {selectedFormHeader.ACCOUNT || "—"}
                        </div>
                        <div>
                          <strong>AGENT NAME:</strong> {employeeName} [
                          {selectedEmployeeId || "—"}]
                        </div>
                        <div>
                          <strong>LOB:</strong> {selectedFormHeader.LOB || "—"}
                        </div>
                        <div>
                          <strong>SUPERVISOR NAME:</strong>{" "}
                          {manualSupervisorName ||
                            selectedEmp?.supervisorName ||
                            "—"}{" "}
                          [
                          {manualSupervisorId ||
                            selectedEmp?.supervisorId ||
                            "—"}
                          ]
                        </div>
                        <div>
                          <strong>TASK:</strong>{" "}
                          {selectedFormHeader.TASK || "—"}
                        </div>
                        <div>
                          <strong>EVALUATOR NAME:</strong> {userName}
                        </div>
                        <div>
                          <strong>EVALUATION DATE:</strong>{" "}
                          {new Date().toLocaleString()}
                        </div>
                        <div>
                          <strong>EVALUATION TYPE:</strong>{" "}
                          {formData.evaluationType || "—"}
                        </div>

                        {/* ✅ Email Recipients */}
                        <div className="md:col-span-2">
                          <strong>EMAIL RECIPIENTS:</strong>
                          {parseRecipients(selectedFormHeader.EMAIL_RECEIPIENT)
                            .length ? (
                            <ul className="mt-1 list-disc list-inside">
                              {parseRecipients(
                                selectedFormHeader.EMAIL_RECEIPIENT,
                              ).map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="ml-1">—</span>
                          )}
                        </div>

                        <div>
                          <strong>QA SCORE: </strong>
                          <span
                            className={`font-bold text-xl ml-2 ${getScoreColor(
                              qaScore,
                              selectedFormHeader,
                            )}`}
                          >
                            {qaScore.toFixed(2)}%
                          </span>
                        </div>
                      </div>

                      {/* QA Table */}
                      <div className="overflow-x-auto w-full">
                        <table className="w-full table-fixed border border-gray-300 text-sm">
                          <thead>
                            <tr className="bg-blue-900 text-white">
                              <th className="text-left px-4 py-2 w-[25%]">
                                Section
                              </th>
                              <th className="text-left px-4 py-2 w-[45%]">
                                Line Item
                              </th>
                              <th className="text-center px-4 py-2 w-[30%]">
                                Observation
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(groupedData).map(
                              ([compKey, compData]) => {
                                const { title, questions } = compData;
                                const qEntries = Object.entries(questions);
                                const isZTP = compKey === "C011";

                                return qEntries.map(([qKey, qVal], idx) => (
                                  <tr
                                    key={`${compKey}-${qKey}`}
                                    className="border-t border-gray-200"
                                  >
                                    {idx === 0 && (
                                      <td
                                        rowSpan={qEntries.length}
                                        className="font-bold px-4 py-2 w-[25%] align-top whitespace-normal break-words"
                                      >
                                        {title}
                                      </td>
                                    )}
                                    <td className="pl-2 pr-8 py-2 w-[40%] break-words whitespace-normal">
                                      {qVal.QUESTION || "—"}
                                    </td>
                                    <td className="text-center px-4 py-2 w-[30%]">
                                      {(isZTP
                                        ? ["Flagged", "N/A"]
                                        : ["Met", "Not Met", "N/A"]
                                      ).map((opt) => (
                                        <label
                                          key={opt}
                                          className="inline-flex items-center mr-6"
                                        >
                                          <input
                                            type="radio"
                                            name={`obs-${qKey}`}
                                            value={opt}
                                            checked={observations[qKey] === opt}
                                            onChange={() =>
                                              handleObservationChange(
                                                qKey,
                                                opt,
                                                groupedData,
                                              )
                                            }
                                            className="mr-1"
                                          />
                                          {opt}
                                        </label>
                                      ))}
                                    </td>
                                  </tr>
                                ));
                              },
                            )}
                          </tbody>
                          <tfoot>
                            <tr className="border-t border-gray-300">
                              <td
                                colSpan={3}
                                className="px-4 py-4 text-left align-top"
                              >
                                <div>
                                  <label
                                    htmlFor="observation-comments"
                                    className="block text-md font-bold text-black mb-1"
                                  >
                                    Observation Comments:
                                  </label>
                                  <textarea
                                    id="observation-comments"
                                    rows={4}
                                    className="w-full border border-gray-300 rounded-md shadow-sm px-3 py-2 text-sm focus:ring-indigo-500 focus:border-indigo-500 resize-none"
                                    placeholder="Enter any additional observations or comments here..."
                                    value={formData.observationComments || ""}
                                    onChange={(e) =>
                                      setFormData((prev) => ({
                                        ...prev,
                                        observationComments: e.target.value,
                                      }))
                                    }
                                    disabled={isFormLocked}
                                  />
                                </div>

                                <div className="mt-4">
                                  <label
                                    htmlFor="file-upload"
                                    className="block text-md font-bold text-black mb-1"
                                  >
                                    Upload File (Video or Audio Only):
                                  </label>
                                  <input
                                    id="file-upload"
                                    type="file"
                                    name="media"
                                    onChange={handleFileChange}
                                    accept="video/*,audio/*"
                                    className="w-full border border-gray-300 rounded-md shadow-sm px-3 py-2 text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                                    disabled={isFormLocked}
                                  />
                                  {formData.media && (
                                    <p className="text-sm text-gray-700 mt-1">
                                      Selected:{" "}
                                      <strong>{formData.media.name}</strong>
                                    </p>
                                  )}
                                  <p className="text-sm text-gray-500 mt-1">
                                    Accepted formats: MP4, WEBM, MP3, WAV
                                  </p>
                                </div>
                              </td>
                            </tr>
                          </tfoot>
                        </table>

                        <div className="mt-6 text-right">
                          <button
                            type="button"
                            className={`px-6 py-2 rounded-md text-white text-sm transition ${
                              isSaving || isSaveDisabled
                                ? "bg-gray-400 cursor-not-allowed"
                                : "bg-green-600 hover:bg-green-700"
                            }`}
                            disabled={isSaving || isSaveDisabled}
                            onClick={handleSaveForm}
                          >
                            {isSaving ? "Saving…" : "Save"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              {!isFormGenerated && (
                <div className="flex items-center justify-center w-full h-full">
                  <p className="text-gray-400 text-lg">
                    Please select a QA Form, Agent, and Evaluation Type to
                    generate the form.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default QAForms;
