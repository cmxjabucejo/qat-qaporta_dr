import React, { useState, useEffect } from "react";
import Sidebar from "../common/Sidebar.jsx";
import Header from "../common/Header.jsx";
import Footer from "../common/Footer.jsx";
import UserService from "../service/UserService";
import { SERVER_URL } from "../lib/constants.js";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { api } from "../lib/axiosInterceptor.js";
import { useCsrfStore } from "../../store/csrfStore.js";

const QAForms = () => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [userid, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [formData, setFormData] = useState({
    account: "",
    lob: "",
    task: "",
    name: "",
    agentName: "",
    agentID: "",
    evaluationType: "",
  });

  const [accountOptions, setAccountOptions] = useState([]);
  const [lobOptions, setLobOptions] = useState([]);
  const [taskOptions, setTaskOptions] = useState([]);

  const [selectedAccount, setSelectedAccount] = useState("");
  const [selectedLob, setSelectedLob] = useState("");
  const [selectedTask, setSelectedTask] = useState("");

  const [employeeName, setEmployeeName] = useState(""); // ✅ Fix: Use an empty string
  const [allEmployees, setAllEmployees] = useState([]); // ✅ Fix: Use an empty array
  const [suggestions, setSuggestions] = useState([]); // ✅ Fix: Use an empty array

  const [evaluationType, setEvaluationType] = useState("");
  const [userPosition, setUserPosition] = useState(""); // ✅ Store position

  const [questions, setQuestions] = useState([]);
  const [responses, setResponses] = useState([]);
  const [comments, setComments] = useState([]);
  const { csrfToken } = useCsrfStore();

  useEffect(() => {
    const storedUserId = localStorage.getItem("userid");
    const storedUserName = localStorage.getItem("name");
    setUserId(storedUserId);
    setUserName(storedUserName);
  }, []);

  const fetchAccountList = async () => {
    try {
      const response = await fetch(`${SERVER_URL}/api/employees/accountList`, {
        credentials: "include",
        headers: {
          "X-CSRF-Token": csrfToken,
        },
      });

      if (!response.ok) {
        throw new Error("Failed to fetch account list");
      }

      const data = await response.json();

      if (!data || Object.keys(data).length === 0) {
        console.warn("⚠️ No account data received.");
        return;
      }

      setAccountOptions(Object.keys(data).sort());
      console.log("✅ Accounts Fetched:", Object.keys(data));

      return data; // Return for reuse
    } catch (error) {
      console.error("❌ Error fetching account data:", error);
    }
  };

  // Fetch LOBs when account changes
  const fetchLobList = async (account) => {
    try {
      if (!account) return;
      const accountData = await fetchAccountList();
      setLobOptions(Object.keys(accountData[account]?.lobs || {}));
      console.log(
        `✅ LOBs for ${account}:`,
        Object.keys(accountData[account]?.lobs || {}),
      );
    } catch (error) {
      console.error("❌ Error fetching LOB data:", error);
    }
  };

  // Fetch Tasks when LOB changes
  const fetchTaskList = async (account, lob) => {
    try {
      if (!account || !lob) return;
      const accountData = await fetchAccountList();
      setTaskOptions(accountData[account]?.lobs[lob] || []);
      console.log(
        `✅ Tasks for ${account} - ${lob}:`,
        accountData[account]?.lobs[lob] || [],
      );
    } catch (error) {
      console.error("❌ Error fetching Task data:", error);
    }
  };

  // Fetch accounts on component mount
  useEffect(() => {
    fetchAccountList();
  }, []);

  // Fetch LOBs when selected account changes
  useEffect(() => {
    fetchLobList(selectedAccount);
  }, [selectedAccount]);

  // Fetch Tasks when selected LOB changes
  useEffect(() => {
    fetchTaskList(selectedAccount, selectedLob);
  }, [selectedLob]);

  // Fetch Employees on Component Mount
  useEffect(() => {
    const fetchEmployees = async () => {
      try {
        console.log("🔍 Fetching employees...");
        const response = await api.get(`${SERVER_URL}/api/employees`, {
          withCredentials: true,
        });

        if (!response.data || response.data.length === 0) {
          console.warn("⚠️ No employees found.");
          return;
        }

        setAllEmployees(response.data); // ✅ Store employees in state
        console.log("✅ Employees Loaded:", response.data.length);
      } catch (error) {
        console.error("❌ Error fetching employees:", error);
      }
    };

    fetchEmployees();
  }, []);

  // Handle Selection from the Suggestions Dropdown
  const handleSelectSuggestion = (employee) => {
    if (!employee || !employee.employee_name) return;

    console.log("✅ Employee Selected:", employee.employee_name);
    setEmployeeName(employee.employee_name);
    setFormData((prev) => ({
      ...prev,
      agentID: employee.employeeId, // ✅ Store EMPLOYEEID
    }));
    setSuggestions([]);

    // Store selected employee ID in localStorage
    localStorage.setItem("selectedEmployeeID", employee.employeeId);
  };

  // Retrieve employee name from localStorage on component mount
  useEffect(() => {
    const storedEmployee = localStorage.getItem("selectedEmployee");
    if (storedEmployee) {
      setEmployeeName(storedEmployee); // ✅ No need to parse
    }
  }, []);

  // Handle Employee Name Input Change & Filter Suggestions
  const handleNameChange = (e) => {
    const value = e.target.value.trim();
    setEmployeeName(value);

    if (value.length > 0) {
      const uniqueNames = new Set();
      const filteredNames = allEmployees
        .filter((emp) => {
          if (
            emp.employee_name &&
            emp.employee_name.toLowerCase().includes(value.toLowerCase())
          ) {
            if (!uniqueNames.has(emp.employee_name)) {
              uniqueNames.add(emp.employee_name);
              return true;
            }
          }
          return false;
        })
        .slice(0, 10); // ✅ Limit suggestions to 10
      setSuggestions(filteredNames);
    } else {
      setSuggestions([]);
    }

    // ✅ If manually entering an employee, agentID must also be set
    setFormData((prev) => ({
      ...prev,
      agentID: prev.agentID || "", // Ensure agentID is not undefined
    }));
  };

  useEffect(() => {
    const fetchLoggedInUserDetails = async () => {
      try {
        const EMPLOYEEID = localStorage.getItem("EMPLOYEEID"); // ✅ Get logged-in user's EMPLOYEEID
        console.log("EMPLOYEEID:", EMPLOYEEID);
        if (!EMPLOYEEID) return;

        const res = await api.get(`${SERVER_URL}/api/userDetails`, {
          withCredentials: true,
          params: { EMPLOYEEID }, // ✅ Use EMPLOYEEID, NOT userID
        });
        console.log("✅ User Details Response:", res.data);
        console.log("SERVER_URL:", SERVER_URL);

        if (res.data.position) {
          setUserPosition(res.data.position);

          // ✅ Set Evaluation Type based on the LOGGED-IN USER'S Position
          if (res.data.position.includes("Team Leader")) {
            setEvaluationType("TL Eval");
          } else if (
            res.data.position.includes("Quality") ||
            res.data.position.includes("Training") ||
            res.data.position.includes("QA Audit")
          ) {
            setEvaluationType("QA Eval");
          } else {
            setEvaluationType(""); // Default if no match
          }

          console.log("✅ Logged-in User Position:", res.data.position);
          console.log("✅ Evaluation Type Set:", evaluationType);
        }
      } catch (error) {
        console.error("❌ Error fetching logged-in user details:", error);
      }
    };

    fetchLoggedInUserDetails();
  }, []); // ✅ Runs once when the component mounts

  useEffect(() => {
    console.log("🚀 Evaluation Type Updated:", evaluationType);
  }, [evaluationType]); // ✅ Logs every time evaluationType changes

  // Fetch Questions when "VIEW" is clicked
  const fetchQuestions = async () => {
    if (!selectedAccount || !selectedLob || !selectedTask) {
      toast.warn(
        "Please select Account, LOB, and Task before fetching questions.",
        {
          style: { whiteSpace: "pre-line" },
          autoClose: false,
        },
      );
      return;
    }

    if (!employeeName.trim()) {
      toast.warn("Employee Name is required.", {
        style: { whiteSpace: "pre-line" },
        autoClose: false,
      });
      return;
    }

    if (!formData.agentID.trim()) {
      toast.warn("Employee ID is required.", {
        style: { whiteSpace: "pre-line" },
        autoClose: false,
      });
      return;
    }

    try {
      console.log("📡 Fetching Questions for:", {
        selectedAccount,
        selectedLob,
        selectedTask,
      });

      const res = await api.get(`${SERVER_URL}/api/qaForms`, {
        withCredentials: true,
        params: {
          account: selectedAccount,
          lob: selectedLob,
          task: selectedTask,
          employeeName: employeeName.trim() || undefined,
        },
      });

      if (!res.data || !Array.isArray(res.data.questions)) {
        throw new Error(
          "Invalid response format. Expected an array of questions.",
        );
      }

      if (
        res.data.employeeStatus &&
        ["Terminated", "Resigned", "End of Contract"].includes(
          res.data.employeeStatus,
        )
      ) {
        toast.warn(
          ` Warning: Employee ${employeeName} is ${res.data.employeeStatus}`,
          {
            style: { whiteSpace: "pre-line" },
            autoClose: false,
          },
        );
      }

      const sortedQuestions = res.data.questions.sort(
        (a, b) => a.question_id - b.question_id,
      );
      setQuestions(sortedQuestions);
      console.log(
        "🔍 Sorted Questions Data (by question_id):",
        sortedQuestions,
      );

      const initialResponses = sortedQuestions.map((q) => ({
        questionId: q.question_id,
        category: q.category,
        answer: "",
        comment: "",
      }));

      setResponses(initialResponses);
      console.log("✅ Responses State Updated:", initialResponses);

      setFormData((prev) => ({
        ...prev,
        agentID: res.data.employeeId || prev.agentID,
      }));
    } catch (error) {
      console.error("❌ Error fetching questions:", error);

      let message = "❌ Failed to fetch QA questions.";

      if (error.response?.data?.error) {
        message += `\n\n${error.response.data.error}`;

        if (error.response.data.details) {
          message +=
            `\n• Account: ${error.response.data.details.account}` +
            `\n• LOB: ${error.response.data.details.lob}` +
            `\n• Task: ${error.response.data.details.task}`;
        }
      } else if (error.message) {
        message += `\n\nReason: ${error.message}`;
      }

      // ✅ Ensure single toast per error
      toast.error(message, {
        style: { whiteSpace: "pre-line" },
        icon: false, // ✅ Removes the default icon
        autoClose: false,
      });

      setQuestions([]);
      setResponses([]);
    }
  };

  // Handle Checkbox Change
  const handleCheckboxChange = (questionId, selectedValue) => {
    setResponses((prevResponses) => {
      return prevResponses.map((r) =>
        r.questionId === questionId
          ? { ...r, answer: selectedValue } // ✅ Set selected value
          : r,
      );
    });

    console.log("✅ Updated Responses:", responses); // Debugging
  };

  // Handle Comment Change
  const handleCommentChange = (questionId, newComment) => {
    setResponses((prevResponses) => {
      const updatedResponses = prevResponses.map((response) =>
        response.questionId === questionId
          ? { ...response, comment: newComment } // ✅ Only update the targeted row
          : response,
      );

      console.log("📝 Updating Question:", questionId);
      console.log("📌 Updated Responses:", updatedResponses);

      return updatedResponses; // ✅ Ensure React re-renders only the specific row
    });
  };

  const submitResponses = async () => {
    // Validation checks
    if (!selectedAccount || !selectedLob || !selectedTask) {
      toast.warn("Please select Account, LOB, and Task before submitting.", {
        style: { whiteSpace: "pre-line" },
        autoClose: 10000,
      });
      return;
    }

    if (!employeeName.trim()) {
      toast.warn("Employee Name is required.", {
        style: { whiteSpace: "pre-line" },
        autoClose: false,
      });
      return;
    }

    if (!formData.agentID.trim()) {
      toast.warn("Employee ID is required.", {
        style: { whiteSpace: "pre-line" },
        autoClose: false,
      });
      return;
    }

    // Ensure all questions have an answer
    const unansweredQuestions = questions.filter((question) => {
      const response = responses.find(
        (r) => r.questionId === question.question_id,
      );
      return !response || !response.answer;
    });

    if (unansweredQuestions.length > 0) {
      toast.error(
        "Please select an answer (Met, Not Met, or N/A) for all questions.",
        {
          style: { whiteSpace: "pre-line" },
          autoClose: false,
        },
      );
      return;
    }

    // Prepare Evaluation Data
    const evalData = {
      accountId: selectedAccount, // ✅ Change this
      account: selectedAccount, // ✅ Also use this string value
      lob: selectedLob,
      task: selectedTask,
      empId: formData.agentID,
      empName: employeeName,
      evaluatorId: localStorage.getItem("EMPLOYEEID"),
      managerId: formData.managerID || null,
    };

    // Prepare Responses: send full objects with answer & comment
    const responseObjects = Array(100).fill(null);
    responses.forEach((response) => {
      if (response.questionId >= 1 && response.questionId <= 100) {
        responseObjects[response.questionId - 1] = {
          answer: response.answer || "",
          comment: response.comment || "",
        };
      }
    });

    const submissionData = {
      ...evalData,
      responses: responseObjects,
    };

    // Debugging Before Submission
    console.log("📤 Submitting Data:", submissionData);

    try {
      const res = await api.post(`${SERVER_URL}/api/qa/save`, submissionData, {
        withCredentials: true,
      });

      if (res.status === 201) {
        toast.success("QA responses submitted successfully!", {
          style: { whiteSpace: "pre-line" },
          autoClose: false,
        });
        resetForm();
      } else {
        toast.error("Something went wrong. Please try again.", {
          style: { whiteSpace: "pre-line" },
          autoClose: false,
        });
      }
    } catch (error) {
      console.error("❌ Error saving responses:", error);
      toast.error("Failed to submit responses.", {
        style: { whiteSpace: "pre-line" },
        autoClose: false,
      });
    }
  };

  // ✅ Reset Form
  const resetForm = () => {
    setFormData({
      account: "",
      lob: "",
      task: "",
      name: "",
      agentName: "",
      agentID: "",
      evaluationType: "",
    });

    setSelectedAccount("");
    setSelectedLob("");
    setSelectedTask("");
    setEmployeeName("");
    setSuggestions([]);
    setResponses([]);
    setQuestions([]);
    setComments([]);
  };

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      {/* Header */}
      <Header userName={userName} userid={userid} pageTitle="QA Forms" />

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="relative h-full">
          <Sidebar isCollapsed={isSidebarCollapsed} />
          <button
            className="absolute top-1/2 right-[-25px] bg-gray-800 text-white p-2 rounded transform -translate-y-1/2"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          >
            {isSidebarCollapsed ? "❯" : "❮"}
          </button>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col p-4 overflow-auto">
          {/* Page Title */}
          <div className="bg-white p-4 rounded-lg shadow-md mb-4">
            <h1 className="text-2xl font-semibold text-gray-800">QA FORMS</h1>
          </div>
          <ToastContainer
            position="top-right"
            autoClose={10000} // ✅ Toasts auto-close after 5 seconds
            hideProgressBar
            closeOnClick={false} // Prevents closing on click
            draggable={false} // Prevents accidental drag dismissal
            toastClassName={() =>
              "relative bg-white text-[#002f6c] text-left shadow-md px-8 py-7 flex items-center text-sm font-medium border-l-[6px] border-[#002f6c] pl-4"
            }
          />

          {/* Form Section */}
          <div className="bg-white p-6 rounded-lg shadow-md mb-6">
            <div
              className={`grid ${
                !employeeName ||
                !allEmployees.some((emp) => emp.employee_name === employeeName)
                  ? "grid-cols-3" // Shows 3 columns when manually entering employee name or if empty
                  : "grid-cols-2" // Shows 2 columns when an employee is selected
              } gap-6`}
            >
              {/* Left Column (Account, LOB, Task) */}
              <div className="flex flex-col gap-4">
                {/* Account Input */}
                <div>
                  <label className="block font-medium text-left text-gray-700">
                    Account
                  </label>
                  <select
                    className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
                    value={selectedAccount}
                    onChange={(e) => {
                      setSelectedAccount(e.target.value);
                      setSelectedLob(""); // Reset LOB when changing account
                      setSelectedTask(""); // Reset Task when changing account
                    }}
                  >
                    <option value="">Select an Account</option>
                    {accountOptions.map((account, index) => (
                      <option key={index} value={account}>
                        {account}
                      </option>
                    ))}
                  </select>
                </div>

                {/* LOB Input */}
                <div>
                  <label className="block font-medium text-left text-gray-700">
                    LOB
                  </label>
                  <select
                    className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
                    value={selectedLob}
                    onChange={(e) => {
                      setSelectedLob(e.target.value);
                      setSelectedTask(""); // Reset Task when changing LOB
                    }}
                    disabled={!selectedAccount}
                  >
                    <option value="">Select a LOB</option>
                    {lobOptions.map((lob, index) => (
                      <option key={index} value={lob}>
                        {lob}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Task Input */}
                <div>
                  <label className="block font-medium text-left text-gray-700">
                    Task
                  </label>
                  <select
                    className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
                    value={selectedTask}
                    onChange={(e) => setSelectedTask(e.target.value)}
                    disabled={!selectedLob}
                  >
                    <option value="">Select a Task</option>
                    {taskOptions.map((task, index) => (
                      <option key={index} value={task}>
                        {task}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Middle Column (Employee Input Fields) */}
              <div className="flex flex-col gap-4">
                {/* Employee Name Input */}
                <div className="relative">
                  <label className="block font-medium text-left text-gray-700">
                    Employee Name
                  </label>
                  <input
                    type="text"
                    className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
                    value={employeeName}
                    onChange={(e) => {
                      const value = e.target.value;
                      setEmployeeName(value);

                      if (value.length > 0) {
                        const filteredNames = allEmployees
                          .filter((emp) =>
                            emp.employee_name
                              .toLowerCase()
                              .includes(value.toLowerCase()),
                          )
                          .slice(0, 10); // ✅ Limit suggestions to 10
                        setSuggestions(filteredNames);
                      } else {
                        setSuggestions([]);
                      }

                      // ✅ If the name is not in the list, reset Employee ID
                      if (
                        !allEmployees.some((emp) => emp.employee_name === value)
                      ) {
                        setFormData((prev) => ({ ...prev, agentID: "" }));
                      }
                    }}
                    autoComplete="off"
                    placeholder="Type or select an employee"
                  />

                  {/* Suggestions Dropdown */}
                  {suggestions.length > 0 && (
                    <ul className="absolute w-full bg-white border border-gray-300 rounded-md mt-1 max-h-40 overflow-y-auto z-10 shadow-md">
                      {suggestions.map((emp, index) => (
                        <li
                          key={index}
                          onMouseDown={() => handleSelectSuggestion(emp)}
                          className="px-4 py-2 cursor-pointer hover:bg-gray-200"
                        >
                          {emp.employee_name}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Employee ID Input - Show only if manually entering the name */}
                {!allEmployees.some(
                  (emp) => emp.employee_name === employeeName,
                ) && (
                  <div>
                    <label className="block font-medium text-left text-gray-700">
                      Employee ID
                    </label>
                    <input
                      type="text"
                      className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
                      value={formData.agentID}
                      onChange={(e) =>
                        setFormData({ ...formData, agentID: e.target.value })
                      }
                      placeholder="Enter Employee ID"
                    />
                  </div>
                )}

                {/* Evaluation Type */}
                <div>
                  <label className="block font-medium text-left text-gray-700">
                    Evaluation Type
                  </label>
                  <input
                    type="text"
                    className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none bg-gray-100"
                    value={evaluationType} // ✅ Automatically set
                    readOnly // ✅ Make field read-only
                  />
                </div>
              </div>

              {/* Right Column (VIEW Button) - Always visible when Employee Name is empty */}
              {(!employeeName ||
                !allEmployees.some(
                  (emp) => emp.employee_name === employeeName,
                )) && (
                <div className="flex flex-col">
                  <button
                    className="bg-blue-600 text-white p-3 mt-6 lg:p-3 lg:text-sm rounded-md shadow-md hover:bg-blue-700 transition"
                    onClick={fetchQuestions}
                  >
                    VIEW
                  </button>
                </div>
              )}
            </div>

            {/* VIEW Button (If Employee is Selected from Dropdown, Keep in the Middle Column) */}
            {employeeName &&
              allEmployees.some(
                (emp) => emp.employee_name === employeeName,
              ) && (
                <div className="mt-4 flex justify-end">
                  <button
                    className="bg-blue-600 text-white p-3 lg:p-3 lg:text-sm rounded-md shadow-md hover:bg-blue-700 transition"
                    onClick={fetchQuestions}
                  >
                    VIEW
                  </button>
                </div>
              )}
          </div>

          {/* Table Section */}
          <div className="overflow-auto max-h-[700px] rounded-lg shadow-md">
            <table className="w-full table-fixed border-separate border-spacing-y-2">
              {/* Table Header */}
              <thead className="sticky top-0 bg-[#002f6c] text-white">
                <tr>
                  <th className="px-6 py-3 text-center w-16 rounded-tl-lg">
                    Q No.
                  </th>
                  <th className="px-6 py-3 text-left w-[300px]">Question</th>
                  <th className="px-6 py-3 text-center w-20">Met</th>
                  <th className="px-6 py-3 text-center w-20">Not Met</th>
                  <th className="px-6 py-3 text-center w-20">N/A</th>
                  <th className="px-6 py-3 text-left w-[250px] rounded-tr-lg">
                    Comments
                  </th>
                </tr>
              </thead>

              {/* Table Body */}
              <tbody>
                {questions.length > 0 ? (
                  questions.map((question, index) => (
                    <tr
                      key={index}
                      className="bg-white shadow-md rounded-lg transition duration-300 hover:bg-blue-100 cursor-pointer"
                    >
                      <td className="px-6 py-3 border-b border-gray-200 text-center rounded-l-lg">
                        Q{index + 1}
                      </td>
                      <td className="px-6 py-3 border-b border-gray-200 text-left">
                        {question.question_text}
                      </td>
                      <td className="px-6 py-3 border-b border-gray-200 text-center">
                        <input
                          type="checkbox"
                          className="w-5 h-5"
                          name={`answer_${question.question_id}`}
                          checked={
                            responses.find(
                              (r) => r.questionId === question.question_id,
                            )?.answer === "Met"
                          }
                          onChange={() =>
                            handleCheckboxChange(question.question_id, "Met")
                          }
                        />
                      </td>
                      <td className="px-6 py-3 border-b border-gray-200 text-center">
                        <input
                          type="checkbox"
                          className="w-5 h-5"
                          name={`answer_${question.question_id}`}
                          checked={
                            responses.find(
                              (r) => r.questionId === question.question_id,
                            )?.answer === "Not Met"
                          }
                          onChange={() =>
                            handleCheckboxChange(
                              question.question_id,
                              "Not Met",
                            )
                          }
                        />
                      </td>
                      <td className="px-6 py-3 border-b border-gray-200 text-center">
                        <input
                          type="checkbox"
                          className="w-5 h-5"
                          name={`answer_${question.question_id}`}
                          checked={
                            responses.find(
                              (r) => r.questionId === question.question_id,
                            )?.answer === "N/A"
                          }
                          onChange={() =>
                            handleCheckboxChange(question.question_id, "N/A")
                          }
                        />
                      </td>

                      <td className="px-6 py-3 border-b border-gray-200 text-left rounded-r-lg">
                        <input
                          type="text"
                          className="w-full px-2 py-1 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
                          value={
                            responses.find(
                              (r) => r.questionId === question.question_id,
                            )?.comment || ""
                          }
                          onChange={(e) =>
                            handleCommentChange(
                              question.question_id,
                              e.target.value,
                            )
                          }
                          placeholder="Enter your comment"
                        />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="6" className="text-center py-3 text-gray-500">
                      No data available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {/* Submit Button Section (below table, above footer) */}
          <div className="flex justify-end mt-2 mr-2">
            <button
              className="bg-blue-600 text-white px-3 lg:px-4 py-2  lg:text-md rounded-md shadow-md hover:bg-blue-700 transition"
              onClick={submitResponses}
            >
              Submit
            </button>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default QAForms;
