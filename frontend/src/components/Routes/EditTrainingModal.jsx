import React, { useState, useEffect } from "react";
import { SERVER_URL } from "../lib/constants";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { api } from "../lib/axiosInterceptor";

const EditTrainingModal = ({ open, onClose, trainingData, onSave }) => {
  const [formData, setFormData] = useState({});
  const [newRemark, setNewRemark] = useState("");
  const [trainerList, setTrainerList] = useState([]);
  const isTrainingAdmin = localStorage.getItem("CMX_TRAINING_ADMIN") === "true";

  useEffect(() => {
    if (open && trainingData) {
      setFormData({ ...trainingData });
      setNewRemark("");
    }
  }, [open, trainingData]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  useEffect(() => {
    const fetchTrainerList = async () => {
      try {
        const response = await api.get(`${SERVER_URL}/api/trainerList`, {
          withCredentials: true,
        });
        setTrainerList(response.data || []);
      } catch (err) {
        console.error("❌ Failed to fetch trainer list", err);
      }
    };

    if (open) {
      fetchTrainerList();
    }
  }, [open]);

  const handleSave = async () => {
    const timestamp = new Date().toLocaleString();
    const name = localStorage.getItem("name") || "User";

    const appendedRemarks = newRemark.trim()
      ? `${
          formData.remarks || ""
        }\n======= ${timestamp}  ||  ${name} =======\n${newRemark.trim()}`
      : formData.remarks;

    const payload = {
      ...formData,
      actual_start_date: formData.actual_start_date
        ? new Date(formData.actual_start_date).toISOString().split("T")[0]
        : null,
      actual_end_date: formData.actual_end_date
        ? new Date(formData.actual_end_date).toISOString().split("T")[0]
        : null,
      remarks: appendedRemarks,
    };

    try {
      await api.put(
        `${SERVER_URL}/api/trainingRequest/${formData.id}`,
        payload,
      );
      toast.success("Training request updated successfully.");
      onSave();
      onClose();
    } catch (err) {
      console.error("❌ Failed to update training request", err);
      toast.error("Update failed.");
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex justify-center items-center">
      <div className="bg-white p-6 rounded-lg shadow-md w-full max-w-3xl max-h-[95%] overflow-auto">
        <h2 className="text-xl font-semibold mb-4">Edit Training Request</h2>

        <div className="grid grid-cols-2 gap-4">
          {[
            { label: "Requestor Name", name: "requestor_name" },
            { label: "Requestor Email", name: "requestor_email" },
            { label: "Account", name: "account" },
            { label: "LOB", name: "lob" },
            { label: "Training Type", name: "training_type" },
            { label: "__BLANK__" }, // insert blank
            { label: "Account Manager", name: "account_manager" },
            { label: "Team Leader", name: "team_leader" },
            { label: "Target Start Date", name: "target_start_date" },
            { label: "Target End Date", name: "target_end_date" },
          ].map((field, idx) =>
            field.label === "__BLANK__" ? (
              <div key={idx}></div>
            ) : (
              <div key={idx}>
                <label className="block text-sm font-medium mb-1">
                  {field.label}
                </label>
                <input
                  type="text"
                  name={field.name}
                  value={
                    (field.name === "target_start_date" ||
                      field.name === "target_end_date") &&
                    formData[field.name]
                      ? new Date(formData[field.name]).toLocaleDateString(
                          "en-US",
                        )
                      : formData[field.name] || ""
                  }
                  disabled
                  className="w-full border border-gray-300 px-3 py-2 rounded bg-gray-100"
                />
              </div>
            ),
          )}

          <div className="col-span-2">
            <label className="block text-sm font-medium mb-1">
              Participants
            </label>
            <textarea
              value={formData.participants || ""}
              disabled
              className="w-full border border-gray-300 px-3 py-2 rounded bg-gray-100 h-24 resize-none overflow-auto"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Assigned Trainer
            </label>
            <select
              name="assigned_trainer"
              value={formData.assigned_trainer || ""}
              onChange={handleChange}
              className={`w-full border border-gray-300 px-3 py-2 rounded ${
                !isTrainingAdmin ? "bg-gray-200" : ""
              }`}
              disabled={!isTrainingAdmin}
            >
              <option value="">Select Trainer</option>
              {trainerList.map((trainer, idx) => (
                <option key={idx} value={trainer.FULLNAME}>
                  {trainer.FULLNAME}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Status</label>
            <select
              name="status"
              value={formData.status || ""}
              onChange={handleChange}
              className={`w-full border border-gray-300 px-3 py-2 rounded ${
                !isTrainingAdmin ? "bg-gray-200" : ""
              }`}
              disabled={!isTrainingAdmin}
            >
              <option value="Pending">Pending</option>
              <option value="Ongoing">Ongoing</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Actual Start Date
            </label>
            <input
              type="date"
              name="actual_start_date"
              value={
                formData.actual_start_date &&
                !isNaN(new Date(formData.actual_start_date))
                  ? new Date(formData.actual_start_date)
                      .toISOString()
                      .split("T")[0]
                  : ""
              }
              onChange={handleChange}
              className={`w-full border border-gray-300 px-3 py-2 rounded ${
                !isTrainingAdmin ? "bg-gray-100" : ""
              }`}
              disabled={!isTrainingAdmin}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Actual End Date
            </label>
            <input
              type="date"
              name="actual_end_date"
              value={
                formData.actual_end_date &&
                !isNaN(new Date(formData.actual_end_date))
                  ? new Date(formData.actual_end_date)
                      .toISOString()
                      .split("T")[0]
                  : ""
              }
              onChange={handleChange}
              className={`w-full border border-gray-300 px-3 py-2 rounded ${
                !isTrainingAdmin ? "bg-gray-100" : ""
              }`}
              disabled={!isTrainingAdmin}
            />
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium mb-1">
              Existing Remarks
            </label>
            <textarea
              value={formData.remarks || ""}
              readOnly
              className="w-full border border-gray-300 px-3 py-2 rounded bg-gray-100 h-24 resize-none overflow-auto"
            />
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium mb-1">
              Add New Remark
            </label>
            <textarea
              value={newRemark}
              onChange={(e) => setNewRemark(e.target.value)}
              className="w-full border border-gray-300 px-3 py-2 rounded h-24 resize-none overflow-auto"
              placeholder="Add your remarks here..."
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
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
            onClick={handleSave}
          >
            Save Changes
          </button>
        </div>

        <ToastContainer />
      </div>
    </div>
  );
};

export default EditTrainingModal;
