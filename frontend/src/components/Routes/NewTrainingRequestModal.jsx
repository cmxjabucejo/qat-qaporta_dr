import React, { useState, useEffect } from "react";
import { SERVER_URL } from "../lib/constants.js";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { api } from "../lib/axiosInterceptor.js";
import { useCsrfStore } from "../../store/csrfStore.js";

const NewTrainingRequestModal = ({ open, onClose, onSave }) => {
  const { csrfToken } = useCsrfStore();
  const [accountOptions, setAccountOptions] = useState([]);
  const [lobOptions, setLobOptions] = useState([]);
  const [taskOptions, setTaskOptions] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [selectedLob, setSelectedLob] = useState("");
  const [selectedTask, setSelectedTask] = useState("");

  const [formData, setFormData] = useState({
    requestor_id: localStorage.getItem("EMPLOYEEID"),
    requestor_name: localStorage.getItem("name"),
    requestor_email: localStorage.getItem("userid"),
    account: "",
    lob: "",
    account_manager: "",
    team_leader: "",
    training_type: "",
    target_start_date: "",
    target_end_date: "",
    participant_count: "",
    participants: "",
    remarks: "",
    status: "Pending",
  });

  const isSubmitDisabled = !(
    formData.requestor_id &&
    formData.requestor_name &&
    selectedAccount &&
    selectedLob &&
    formData.training_type &&
    formData.target_start_date &&
    formData.target_end_date &&
    formData.participants.trim()
  );

  const participantCount = formData.participants
    ? formData.participants.split("\n").filter((line) => line.trim() !== "")
        .length
    : 0;

  //Account, LOB and Task Selection
  const fetchAccountList = async () => {
    try {
      const response = await fetch(`${SERVER_URL}/api/accountList`, {
        credentials: "include",
        headers: {
          "X-CSRF-Token": csrfToken,
        },
      });
      if (!response.ok) throw new Error("Failed to fetch account list");

      const data = await response.json();
      const uniqueAccountsMap = new Map();

      data.forEach((item) => {
        const account = item.ACCOUNT?.trim();
        const lob = item.LOB?.trim();
        const task = item.TASK?.trim();
        const accountKey = account?.toLowerCase();

        // 🛑 Skip if account is null or contains "TEST"/"FLOAT"
        if (!account || /test|float/i.test(account)) return;

        if (!uniqueAccountsMap.has(accountKey)) {
          uniqueAccountsMap.set(accountKey, {
            ACCOUNT: account,
            lobs: {},
          });
        }

        if (lob) {
          if (!uniqueAccountsMap.get(accountKey).lobs[lob]) {
            uniqueAccountsMap.get(accountKey).lobs[lob] = [];
          }
          if (
            task &&
            !uniqueAccountsMap.get(accountKey).lobs[lob].includes(task)
          ) {
            uniqueAccountsMap.get(accountKey).lobs[lob].push(task);
          }
        }
      });

      // ✅ Convert to object, sorted by ACCOUNT
      const sortedAccountObj = Object.fromEntries(
        [...uniqueAccountsMap.entries()].sort((a, b) =>
          a[1].ACCOUNT.toLowerCase().localeCompare(b[1].ACCOUNT.toLowerCase()),
        ),
      );

      // Set accountOptions for dropdown
      setAccountOptions(
        Object.values(sortedAccountObj).map((item) => item.ACCOUNT),
      );

      return sortedAccountObj;
    } catch (error) {
      console.error("Error fetching account data:", error);
      return {};
    }
  };

  const fetchLobList = async (account) => {
    try {
      if (!account) return;
      const accountData = await fetchAccountList();
      const lobs = Object.keys(accountData[account.toLowerCase()]?.lobs || {});
      setLobOptions(
        lobs.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
      );
    } catch (error) {
      console.error("Error fetching LOB data:", error);
    }
  };

  const fetchTaskList = async (account, lob) => {
    try {
      if (!account || !lob) return;
      const accountData = await fetchAccountList();
      const tasks = accountData[account.toLowerCase()]?.lobs[lob] || [];
      setTaskOptions(
        tasks.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
      );
    } catch (error) {
      console.error("Error fetching Task data:", error);
    }
  };

  useEffect(() => {
    if (open) {
      setFormData({
        requestor_id: localStorage.getItem("EMPLOYEEID"),
        requestor_name: localStorage.getItem("name"),
        requestor_email: localStorage.getItem("userid"),
        account: "",
        lob: "",
        account_manager: "",
        team_leader: "",
        training_type: "",
        target_start_date: "",
        target_end_date: "",
        participant_count: "",
        participants: "",
        remarks: "",
        status: "Pending",
      });
      setSelectedAccount("");
      setSelectedLob("");
      setSelectedTask("");
    }
  }, [open]);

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

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async () => {
    const payload = {
      requestor_id: formData.requestor_id,
      requestor_name: formData.requestor_name,
      account: selectedAccount,
      lob: selectedLob,
      account_manager: formData.account_manager,
      team_leader: formData.team_leader,
      training_type: formData.training_type,
      target_start_date: formData.target_start_date
        ? new Date(formData.target_start_date).toISOString().split("T")[0]
        : null,
      target_end_date: formData.target_end_date
        ? new Date(formData.target_end_date).toISOString().split("T")[0]
        : null,
      participant_count: formData.participants
        ? formData.participants.split("\n").filter((p) => p.trim() !== "")
            .length
        : 0,
      participants: formData.participants,
      remarks: formData.remarks,
      status: formData.status || "Pending",
    };

    try {
      await api.post(`${SERVER_URL}/api/trainingRequest`, payload, {
        withCredentials: true,
      });
      toast.success("Training request submitted successfully.");
      onSave();
      onClose();
    } catch (err) {
      console.error("❌ Failed to submit training request:", err);
      toast.error("Submission failed.");
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex justify-center items-center">
      <div className="bg-white p-6 rounded-lg shadow-md w-full max-w-2xl">
        <h2 className="text-xl font-semibold mb-4">New Training Request</h2>

        <div className="flex flex-col w-full space-y-2 mb-4">
          <div className="w-full">
            <label className="block text-sm font-medium">
              Requestor Name: {formData.requestor_name}
            </label>
          </div>
          <div className="w-full">
            <label className="block text-sm font-medium">
              Requestor Email: {formData.requestor_email}
            </label>
          </div>
          <div className="w-full">
            <label className="block text-sm font-medium">
              Request Date: {new Date().toLocaleDateString()}
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Account</label>
            <select
              name="selectedAccount"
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

          <div>
            <label className="block text-sm font-medium mb-1">LOB</label>
            <select
              name="selectedLob"
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
              value={selectedLob}
              onChange={(e) => {
                setSelectedLob(e.target.value);
                setSelectedTask(""); // Reset Task when changing LOB
              }}
              disabled={!selectedAccount}
            >
              <option value="">Select a LOB</option>
              {lobOptions.map((LOB, index) => (
                <option key={index} value={LOB}>
                  {LOB}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Training Type
            </label>
            <select
              name="training_type"
              value={formData.training_type}
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
              onChange={handleChange}
            >
              <option value="" diabled>
                Select Type of Training
              </option>
              <option value="New Account">New Account</option>
              <option value="New Hire">New Hire</option>
              <option value="Refresher">Refresher</option>
              <option value="RRT Certification">RRT Certification</option>
              <option value="TL Certification">TL Certification</option>
              <option value="Soft Skills">Soft Skills</option>
            </select>
          </div>
          <div></div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Account Manager
            </label>
            <input
              type="text"
              name="account_manager"
              value={formData.account_manager}
              onChange={handleChange}
              className="w-full border border-gray-300 px-3 py-2 rounded"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Team Leader
            </label>
            <input
              type="text"
              name="team_leader"
              value={formData.team_leader}
              onChange={handleChange}
              className="w-full border border-gray-300 px-3 py-2 rounded"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Target Start Date
            </label>
            <input
              type="date"
              name="target_start_date"
              value={formData.target_start_date || ""}
              onChange={handleChange}
              className="w-full border border-gray-300 px-3 py-2 rounded"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Target End Date
            </label>
            <input
              type="date"
              name="target_end_date"
              value={formData.target_end_date || ""}
              onChange={handleChange}
              className="w-full border border-gray-300 px-3 py-2 rounded"
            />
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium mb-1">
              Participants (Enter one participant per line)
            </label>
            <textarea
              name="participants"
              value={formData.participants}
              onChange={handleChange}
              className="w-full border border-gray-300 px-3 py-2 rounded h-32"
            />
            <p className="text-sm text-gray-900 mt-1">
              Total Participants:{" "}
              <span className="font-semibold">{participantCount}</span>
            </p>
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium mb-1">Remarks</label>
            <textarea
              name="remarks"
              value={formData.remarks}
              onChange={handleChange}
              className="w-full border border-gray-300 px-3 py-2 rounded h-20"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <button
            className="px-4 py-2 bg-gray-300 rounded hover:bg-gray-400"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className={`px-4 py-2 rounded text-white ${
              isSubmitDisabled
                ? "bg-gray-400 cursor-not-allowed"
                : "bg-green-600 hover:bg-green-700"
            }`}
            onClick={handleSubmit}
            disabled={isSubmitDisabled}
          >
            Submit
          </button>
        </div>

        <ToastContainer />
      </div>
    </div>
  );
};

export default NewTrainingRequestModal;
