import React, { useState, useEffect } from "react";
import UserService from "../service/UserService";
import { SERVER_URL } from "../lib/constants.js";
import axios from "axios";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { apiFetch } from "../lib/apiFetch.js";
import { api } from "../lib/axiosInterceptor.js";

const initialFormData = {
  formName: "",
  account: "",
  lob: "",
  task: "",
  components: [
    { sectionTitle: "", attributes: [{ name: "", points: "" }] }, // C01 as default
  ],
};

const CreateQAFormModal = ({
  isOpen,
  onClose,
  onSuccess,
  userName,
  userId,
  user,
}) => {
  // const [userid, setUserId] = useState("");
  // const [userName, setUserName] = useState("");
  const [accountOptions, setAccountOptions] = useState([]);
  const [lobOptions, setLobOptions] = useState([]);
  const [taskOptions, setTaskOptions] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [selectedLob, setSelectedLob] = useState("");
  const [selectedTask, setSelectedTask] = useState("");
  const [existingFormNames, setExistingFormNames] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recipients, setRecipients] = useState([{ email: "" }]);

  // top of CreateQAFormModal
  const [scoreScale, setScoreScale] = useState({
    greenMin: "", // score >= greenMin → green
    yellowMin: "", // yellowMin ≤ score < greenMin → yellow
    redMax: "", // score ≤ redMax → red
  });

  const parsed = {
    g: scoreScale.greenMin === "" ? null : Number(scoreScale.greenMin),
    y: scoreScale.yellowMin === "" ? null : Number(scoreScale.yellowMin),
    r: scoreScale.redMax === "" ? null : Number(scoreScale.redMax),
  };

  const scaleMissing = parsed.g == null || parsed.y == null || parsed.r == null;

  const scaleLogicBad =
    !scaleMissing &&
    !(
      parsed.r < parsed.y &&
      parsed.y < parsed.g &&
      parsed.g <= 100 &&
      parsed.r >= 0
    );

  // final flag used everywhere (button disable, error text, etc.)
  const isScaleInvalid = scaleMissing || scaleLogicBad;

  const resetForm = () => {
    setFormData(initialFormData);
    setSelectedAccount("");
    setSelectedLob("");
    setSelectedTask("");
    setRecipients([{ email: "" }]); // 👈 reset recipients too
    setScoreScale({ greenMin: "", yellowMin: "", redMax: "" }); // ⬅️ add this
    setIsSubmitting(false);
  };

  // after (emails only)
  const serializeRecipients = (arr) =>
    arr
      .map((r) => (r.email || "").trim())
      .filter(Boolean)
      .join("; ");

  const [formData, setFormData] = useState(initialFormData);

  useEffect(() => {
    if (!isOpen) return;

    const fetchExistingFormNames = async () => {
      try {
        const res = await apiFetch(`${SERVER_URL}/api/qa_form_list?site=DR`);

        // 🔴 session expired → apiFetch already handled it
        if (!res) return;

        const data = await res.json();

        const names = (Array.isArray(data) ? data : []).map((row) =>
          row.QA_FORM_NAME?.toLowerCase()?.trim(),
        );

        setExistingFormNames(names);

        console.log("✅ Existing QA_FORM_NAMEs loaded:", names);
      } catch (error) {
        console.error("❌ Error fetching existing form names:", error);
      }
    };

    fetchExistingFormNames();
  }, [isOpen]);

  const isDuplicateFormName = existingFormNames.includes(
    formData.formName.toLowerCase().trim(),
  );

  // Account, LOB and Task Selection
  const fetchAccountList = async () => {
    try {
      const res = await apiFetch(`${SERVER_URL}/api/accountList`);

      // 🔴 session expired → apiFetch already handled it
      if (!res) return;

      if (!res.ok) throw new Error("Failed to fetch account list");

      const data = await res.json();

      // Extract unique accounts safely
      const uniqueAccounts = [
        ...new Set(
          (Array.isArray(data) ? data : [])
            .map((item) => item.ACCOUNT?.trim())
            .filter(Boolean),
        ),
      ];

      setAccountOptions(uniqueAccounts);
    } catch (error) {
      console.error("❌ Error fetching account data:", error);
      setAccountOptions([]);
    }
  };

  const fetchLobList = async (account) => {
    try {
      const response = await api.get(`${SERVER_URL}/api/lobList`, {
        withCredentials: true,
        params: { account },
      });
      const lobs = response.data
        .map((item) => item.LOB?.trim())
        .filter(Boolean);
      setLobOptions(lobs);
    } catch (error) {
      console.error("Error fetching LOBs:", error);
      setLobOptions([]);
    }
  };

  const fetchTaskList = async (account, lob) => {
    try {
      const response = await api.get(`${SERVER_URL}/api/taskList`, {
        withCredentials: true,
        params: { account, lob },
      });
      const tasks = response.data
        .map((item) => item.TASK?.trim())
        .filter(Boolean);
      setTaskOptions(tasks);
    } catch (error) {
      console.error("Error fetching Tasks:", error);
      setTaskOptions([]);
    }
  };

  // Fetch accounts on component mount
  useEffect(() => {
    if (!isOpen) return;

    const loadAccountData = async () => {
      await fetchAccountList();
    };

    loadAccountData();
  }, [isOpen]);

  useEffect(() => {
    if (selectedAccount) {
      fetchLobList(selectedAccount);
      setSelectedLob("");
      setTaskOptions([]);
      setSelectedTask("");
    }
  }, [selectedAccount]);

  useEffect(() => {
    if (selectedAccount && selectedLob) {
      fetchTaskList(selectedAccount, selectedLob);
      setSelectedTask("");
    }
  }, [selectedAccount, selectedLob]);

  //Forms Section
  const handleChange = (e, componentIndex, attrIndex, field) => {
    const newComponents = [...formData.components];
    const isZTP = newComponents[componentIndex]?.isZTP;

    if (field === "sectionTitle") {
      newComponents[componentIndex].sectionTitle = e.target.value;
    } else {
      // Prevent manual editing of points for ZTP — force 100
      if (field === "points" && isZTP) {
        newComponents[componentIndex].attributes[attrIndex].points = "100";
      } else {
        newComponents[componentIndex].attributes[attrIndex][field] =
          e.target.value;
      }
    }

    setFormData({ ...formData, components: newComponents });
  };

  const addComponent = () => {
    const nonZTPComponents = formData.components.filter((c) => !c.isZTP);
    if (nonZTPComponents.length >= 10) {
      alert("Maximum 10 components allowed.");
      return;
    }

    const ztpComponent = formData.components.find((c) => c.isZTP);
    const newComponent = {
      sectionTitle: "",
      attributes: [{ name: "", points: "" }],
    };

    setFormData({
      ...formData,
      components: ztpComponent
        ? [...nonZTPComponents, newComponent, ztpComponent]
        : [...nonZTPComponents, newComponent],
    });
  };

  const addZTP = () => {
    const hasZTP = formData.components.some((c) => c.isZTP);
    if (hasZTP) {
      alert("Only one ZTP component is allowed.");
      return;
    }

    setFormData({
      ...formData,
      components: [
        ...formData.components,
        {
          sectionTitle: "",
          attributes: [{ name: "", points: "" }],
          isZTP: true,
        },
      ],
    });
  };

  const removeComponent = (index) => {
    const newComponents = formData.components.filter((_, i) => i !== index);
    setFormData({ ...formData, components: newComponents });
  };

  const addAttribute = (componentIndex) => {
    const newComponents = [...formData.components];
    if (newComponents[componentIndex].attributes.length >= 15) {
      alert("Maximum 15 attributes allowed per component.");
      return;
    }
    const isZTP = newComponents[componentIndex].isZTP;
    newComponents[componentIndex].attributes.push({
      name: "",
      points: isZTP ? "100" : "",
    });
    setFormData({ ...formData, components: newComponents });
  };

  const removeAttribute = (componentIndex, attrIndex) => {
    const newComponents = [...formData.components];
    newComponents[componentIndex].attributes.splice(attrIndex, 1);
    setFormData({ ...formData, components: newComponents });
  };

  if (!isOpen) return null;

  const nonZTPComponents = formData.components.filter((c) => !c.isZTP);
  const ztpComponent = formData.components.find((c) => c.isZTP);
  const hasZTP = Boolean(ztpComponent);

  const handleSubmit = async () => {
    const { formName } = formData;
    const createdDate = new Date().toISOString().split("T")[0];

    if (!userName?.trim()) {
      toast.error("❌ User name missing — cannot submit form.");
      return;
    }

    if (!areAllComponentsFilledIncludingZTP()) {
      toast.error(
        "❌ Please fill in all components completely before submitting.",
      );
      return;
    }

    setIsSubmitting(true);

    try {
      // 1️⃣ Save to db_qa_forms_list — still includes account/lob/task
      const res1 = await apiFetch(`${SERVER_URL}/api/qa_forms_list`, {
        method: "POST",
        body: JSON.stringify({
          QA_FORM_NAME: formName,
          ACCOUNT: selectedAccount,
          LOB: selectedLob,
          TASK: selectedTask,
          CREATED_DATE: createdDate,
          CREATED_BY: userName,
          STATUS: "Active",
          EMAIL_RECEIPIENT: serializeRecipients(recipients),
          GREEN_MIN: Number(scoreScale.greenMin),
          YELLOW_MIN: Number(scoreScale.yellowMin),
          RED_MAX: Number(scoreScale.redMax),
        }),
      });

      // 🔴 session expired
      if (!res1) return;

      const data1 = await res1.json();

      if (!res1.ok) {
        throw new Error(data1?.message || "Failed to save QA form list");
      }

      // ✅ Log inserted QA Form info (from frontend perspective)
      console.log("✅ QA Form inserted with values (client-side):");
      console.table({
        QA_FORM_NAME: formName,
        ACCOUNT: selectedAccount || null,
        LOB: selectedLob || null,
        TASK: selectedTask || null,
        CREATED_DATE: createdDate,
        CREATED_BY: userName?.trim(),
        STATUS: "Active",
        SITE: data1.site || "N/A", // 🟩 from backend
        EMAIL_RECEIPIENT: serializeRecipients(recipients),
        GREEN_MIN: Number(scoreScale.greenMin) ?? null,
        YELLOW_MIN: Number(scoreScale.yellowMin) ?? null,
        RED_MAX: Number(scoreScale.redMax) ?? null,
      });

      // 2️⃣ Prepare payload for db_qa_forms_table
      const fullPayload = {
        QA_FORM_NAME: formName,
      };

      // ➕ Section titles: C001_COMP to C010_COMP and C011_ZTP
      let questionIndex = 1;
      formData.components.forEach((component, compIdx) => {
        if (component.isZTP) {
          fullPayload["C011_ZTP"] = component.sectionTitle;

          component.attributes.forEach((attr) => {
            if (questionIndex <= 80) {
              fullPayload[
                `Q${String(questionIndex).padStart(3, "0")}_QUESTION`
              ] = `C011_ZTP - ${attr.name}`;
              fullPayload[
                `Q${String(questionIndex).padStart(3, "0")}_PTS_DEDUCTIBLE`
              ] = parseFloat(attr.points || "100");
              questionIndex++;
            }
          });
        } else {
          const compField = `C${String(compIdx + 1).padStart(3, "0")}_COMP`;
          fullPayload[compField] = component.sectionTitle;

          component.attributes.forEach((attr) => {
            if (questionIndex <= 80) {
              fullPayload[
                `Q${String(questionIndex).padStart(3, "0")}_QUESTION`
              ] = `C${String(compIdx + 1).padStart(3, "0")} - ${attr.name}`;
              fullPayload[
                `Q${String(questionIndex).padStart(3, "0")}_PTS_DEDUCTIBLE`
              ] = parseFloat(attr.points || "0");
              questionIndex++;
            }
          });
        }
      });

      /*
    ========================================
    3️⃣ SAVE TO QA FORMS TABLE
    ========================================
    */
      const res2 = await apiFetch(`${SERVER_URL}/api/qa_forms_table`, {
        method: "POST",
        body: JSON.stringify(fullPayload),
      });

      if (!res2) return;

      const data2 = await res2.json();

      if (!res2.ok) {
        throw new Error(data2?.message || "Failed to save QA form table");
      }

      toast.success("✅ QA Form created successfully!");

      setFormData(initialFormData);
      setSelectedAccount("");
      setSelectedLob("");
      setSelectedTask("");
      setRecipients([{ email: "" }]); // 👈 reset
      onSuccess?.();
    } catch (err) {
      let errorMessage = "❌ Submission failed.\n";

      if (axios.isAxiosError(err)) {
        errorMessage += `\nAxios error:\n`;
        errorMessage += `Message: ${err.message}\n`;
        errorMessage += `Status: ${err.response?.status || "N/A"}\n`;
        errorMessage += `URL: ${err.config?.url || "N/A"}\n`;
        errorMessage += `Response: ${JSON.stringify(err.response?.data, null, 2)}`;
      } else {
        errorMessage += `Unknown error: ${err?.message || err}`;
      }

      alert(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFormValid = () => {
    if (
      !formData.formName.trim() ||
      !selectedAccount ||
      !selectedLob ||
      !selectedTask
    )
      return false;

    // ✅ Recipients check: at least one non-empty, valid email
    const hasValidRecipients = recipients.some((r) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((r.email || "").trim()),
    );
    if (!hasValidRecipients) return false;

    // At least one component must have a non-blank title and at least one valid attribute
    return formData.components.some((component) => {
      const hasTitle = component.sectionTitle.trim() !== "";

      const hasValidAttribute = component.attributes.some((attr) => {
        const nameFilled = attr.name.trim() !== "";
        const pointsFilled = attr.points.toString().trim() !== "";

        // If name is filled, points must also be filled
        return nameFilled && pointsFilled;
      });

      return hasTitle && hasValidAttribute;
    });
  };

  const areAllComponentsFilled = () => {
    return formData.components
      .filter((c) => !c.isZTP) // Only check non-ZTP components
      .every((component) => {
        if (!component.sectionTitle.trim()) return false;

        return component.attributes.every((attr) => {
          return (
            attr.name.trim() !== "" && attr.points.toString().trim() !== ""
          );
        });
      });
  };

  const areAllComponentsFilledIncludingZTP = () => {
    return formData.components.every((component) => {
      if (!component.sectionTitle.trim()) return false;

      return component.attributes.every((attr) => {
        const nameFilled = attr.name.trim() !== "";
        const pointsFilled = component.isZTP
          ? true // ZTP points are hardcoded to 100
          : attr.points.toString().trim() !== "";

        return nameFilled && pointsFilled;
      });
    });
  };

  const isAllComponentsFilled = () => {
    return formData.components.every((component) => {
      if (!component.sectionTitle.trim()) return false;

      return component.attributes.every((attr) => {
        const nameFilled = attr.name.trim() !== "";
        const pointsFilled = component.isZTP
          ? true
          : attr.points.toString().trim() !== "";

        return nameFilled && pointsFilled;
      });
    });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      {isSubmitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
          <div className="flex flex-col items-center justify-center bg-white px-6 py-6 rounded-lg shadow-lg">
            <svg
              className="animate-spin h-10 w-10 text-blue-600 mb-3"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              ></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
              ></path>
            </svg>
            <p className="text-sm text-gray-600 font-medium">
              Saving, please wait...
            </p>
          </div>
        </div>
      )}

      <div className="bg-white w-full max-w-6xl h-[90vh] overflow-y-auto p-6 rounded shadow-xl">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-2xl font-bold">Create New QA Form</h2>
          <button
            className="text-xl"
            onClick={() => {
              resetForm();
              onClose();
            }}
          >
            ✕
          </button>
        </div>

        {/* Form Fields */}
        <div className="grid grid-cols-3 gap-2 mb-6">
          <input
            type="text"
            name="formName"
            placeholder="Form Name *"
            className={`border p-2 col-span-3 w-2/3 border-gray-300 rounded-md focus:ring-2 ${
              isDuplicateFormName ? "ring-red-500" : "focus:ring-gray-400"
            } outline-none`}
            value={formData.formName}
            onChange={(e) =>
              setFormData({
                ...formData,
                formName: e.target.value, // Don't trim yet
              })
            }
            onBlur={(e) =>
              setFormData({
                ...formData,
                formName: e.target.value.trim(), // ✅ Trim on blur
              })
            }
          />
          {isDuplicateFormName && (
            <p className="text-red-500 text-sm mt-1 col-span-3">
              This form name already exists. Please choose another.
            </p>
          )}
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

          <select
            name="selectedTask"
            className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-gray-400 outline-none"
            value={selectedTask}
            onChange={(e) => setSelectedTask(e.target.value)}
            disabled={!selectedLob}
          >
            <option value="">Select a Task</option>
            {taskOptions.map((TASK, index) => (
              <option key={index} value={TASK}>
                {TASK}
              </option>
            ))}
          </select>
        </div>

        {/* Email Recipients */}
        <div className="border p-4 mb-4 rounded">
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-semibold">Email Recipients</h3>
            <button
              type="button"
              className="px-3 py-1 rounded bg-blue-600 text-white text-sm"
              onClick={() => setRecipients((prev) => [...prev, { email: "" }])}
            >
              + Add Recipient
            </button>
          </div>

          <div className="grid grid-cols-12 gap-2 font-bold mb-2">
            <div className="col-span-6">Callmax Email</div>
            <div className="col-span-1"></div>
          </div>

          {recipients.map((r, idx) => {
            const emailValid =
              !r.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email);
            return (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 mb-2 items-center"
              >
                <input
                  type="email"
                  className={`border p-2 col-span-6 ${
                    emailValid ? "" : "border-red-500"
                  }`}
                  placeholder="userid@callmaxsolutions.com"
                  value={r.email}
                  onChange={(e) => {
                    const next = [...recipients];
                    next[idx].email = e.target.value;
                    setRecipients(next);
                  }}
                />
                <button
                  type="button"
                  className="text-red-500 col-span-1"
                  onClick={() =>
                    setRecipients((prev) => prev.filter((_, i) => i !== idx))
                  }
                  title="Remove recipient"
                >
                  🗑️
                </button>
              </div>
            );
          })}
        </div>

        {/* Score Scale */}
        <div className="border p-4 mb-4 rounded">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold">
              Score Scale (Green / Yellow / Red)
            </h3>
          </div>

          <div className="grid grid-cols-12 gap-3">
            {/* Green */}
            <div className="col-span-4 flex flex-col">
              <label className="block text-sm font-medium text-gray-700">
                Green when score ≥
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                className="border p-2 w-full rounded"
                value={scoreScale.greenMin ?? ""}
                placeholder="e.g., 85"
                onChange={(e) =>
                  setScoreScale((s) => ({
                    ...s,
                    greenMin:
                      e.target.value === "" ? "" : Number(e.target.value),
                  }))
                }
              />
              {/* spacer to align with Yellow's helper line */}
              <p className="text-xs invisible select-none">spacer</p>
            </div>

            {/* Yellow */}
            <div className="col-span-4 flex flex-col">
              <label className="block text-sm font-medium text-gray-700">
                Yellow when score ≥
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                className="border p-2 w-full rounded"
                value={scoreScale.yellowMin ?? ""}
                placeholder="e.g., 80"
                onChange={(e) =>
                  setScoreScale((s) => ({
                    ...s,
                    yellowMin:
                      e.target.value === "" ? "" : Number(e.target.value),
                  }))
                }
              />
              <p className="text-xs text-gray-500">
                (and &lt; Green threshold)
              </p>
            </div>

            {/* Red */}
            <div className="col-span-4 flex flex-col">
              <label className="block text-sm font-medium text-gray-700">
                Red when score ≤
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                className="border p-2 w-full rounded"
                value={scoreScale.redMax ?? ""}
                placeholder="e.g., 70"
                onChange={(e) =>
                  setScoreScale((s) => ({
                    ...s,
                    redMax: e.target.value === "" ? "" : Number(e.target.value),
                  }))
                }
              />
              {/* spacer to align with Yellow's helper line */}
              <p className="text-xs invisible select-none">spacer</p>
            </div>
          </div>

          {isScaleInvalid && (
            <p className="text-red-600 text-sm mt-2">
              Invalid scale: must satisfy Red ≤ Yellow &lt; Green (0–100).
            </p>
          )}

          <p className="text-xs text-gray-600 mt-2">
            Example: <span className="text-green-700 font-semibold">Green</span>{" "}
            ≥ 85,
            <span className="text-yellow-600 font-semibold"> Yellow</span>{" "}
            80–&lt;85,
            <span className="text-red-600 font-semibold"> Red</span> ≤ 70.
          </p>
        </div>

        {/* Non-ZTP QA Components */}
        {nonZTPComponents.map((component, componentIndex) => (
          <div
            key={componentIndex}
            className="border p-4 mb-4 rounded relative"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-semibold">QA Section {componentIndex + 1}</h3>
              <button
                onClick={() => removeComponent(componentIndex)}
                className="text-red-600 text-lg"
              >
                🗑️
              </button>
            </div>

            <input
              name="sectionTitle"
              type="text"
              placeholder="Section Title"
              className="border p-2 w-full my-2"
              value={component.sectionTitle}
              onChange={(e) =>
                handleChange(e, componentIndex, null, "sectionTitle")
              }
            />

            <div className="grid grid-cols-12 gap-2 font-bold mb-2">
              <div className="col-span-1">#</div>
              <div className="col-span-8">Attributes / Line Items</div>
              <div className="col-span-2">Points Deductible</div>
              <div className="col-span-1"></div>
            </div>

            {component.attributes.map((attr, attrIndex) => (
              <div
                key={attrIndex}
                className="grid grid-cols-12 gap-2 mb-2 items-center"
              >
                <div className="col-span-1">{attrIndex + 1}</div>
                <input
                  type="text"
                  className="border p-2 col-span-8"
                  placeholder="Attribute"
                  value={attr.name}
                  onChange={(e) =>
                    handleChange(e, componentIndex, attrIndex, "name")
                  }
                />
                <input
                  type="number"
                  className="border p-2 col-span-2"
                  placeholder="Points"
                  value={attr.points}
                  onChange={(e) =>
                    handleChange(e, componentIndex, attrIndex, "points")
                  }
                />
                {component.attributes.length > 1 && (
                  <button
                    onClick={() => removeAttribute(componentIndex, attrIndex)}
                    className="text-red-500 col-span-1"
                  >
                    🗑️
                  </button>
                )}
              </div>
            ))}

            {(() => {
              const lastAttr =
                component.attributes[component.attributes.length - 1];
              const isLastBlank =
                !lastAttr.name?.trim() || !lastAttr.points?.toString().trim();
              const isDisabled =
                component.attributes.length >= 15 || isLastBlank;

              return (
                <button
                  onClick={() => addAttribute(componentIndex)}
                  className={`px-4 py-1 rounded mt-2 text-white ${
                    isDisabled
                      ? "bg-gray-400 cursor-not-allowed"
                      : "bg-blue-600"
                  }`}
                  disabled={isDisabled}
                  title={
                    isLastBlank
                      ? "Please fill in the last attribute before adding more."
                      : ""
                  }
                >
                  + Add Attributes
                </button>
              );
            })()}
          </div>
        ))}

        {/* ZTP Component */}
        {ztpComponent && (
          <div className="border p-4 mb-4 rounded relative">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold">ZTP Component</h3>
              <button
                onClick={() =>
                  removeComponent(formData.components.findIndex((c) => c.isZTP))
                }
                className="text-red-600 text-lg"
              >
                🗑️
              </button>
            </div>

            <input
              type="text"
              placeholder="Section Title"
              className="border p-2 w-full my-2"
              value={ztpComponent.sectionTitle}
              onChange={(e) =>
                handleChange(
                  e,
                  formData.components.findIndex((c) => c.isZTP),
                  null,
                  "sectionTitle",
                )
              }
            />

            <div className="grid grid-cols-10 gap-2 font-bold mb-2">
              <div className="col-span-1">#</div>
              <div className="col-span-8">Attributes</div>
              <div className="col-span-1"></div>
            </div>

            {ztpComponent.attributes.map((attr, attrIndex) => (
              <div
                key={attrIndex}
                className="grid grid-cols-10 gap-2 mb-2 items-center"
              >
                <div className="col-span-1">{attrIndex + 1}</div>
                <input
                  type="text"
                  className="border p-2 col-span-8"
                  placeholder="Attribute"
                  value={attr.name}
                  onChange={(e) =>
                    handleChange(
                      e,
                      formData.components.findIndex((c) => c.isZTP),
                      attrIndex,
                      "name",
                    )
                  }
                />
                {ztpComponent.attributes.length > 1 && (
                  <button
                    onClick={() =>
                      removeAttribute(
                        formData.components.findIndex((c) => c.isZTP),
                        attrIndex,
                      )
                    }
                    className="text-red-500 col-span-1"
                  >
                    🗑️
                  </button>
                )}
              </div>
            ))}

            {(() => {
              const lastZTPAttr =
                ztpComponent.attributes[ztpComponent.attributes.length - 1];
              const isZtpLastBlank = !lastZTPAttr.name?.trim(); // only check name for ZTP
              const isZtpDisabled =
                ztpComponent.attributes.length >= 21 || isZtpLastBlank;
              const ztpIndex = formData.components.findIndex((c) => c.isZTP);

              return (
                <button
                  onClick={() => addAttribute(ztpIndex)}
                  className={`px-4 py-1 rounded mt-2 text-white ${
                    isZtpDisabled
                      ? "bg-gray-400 cursor-not-allowed"
                      : "bg-blue-600"
                  }`}
                  disabled={isZtpDisabled}
                  title={
                    isZtpLastBlank
                      ? "Please complete the last ZTP attribute before adding another."
                      : ""
                  }
                >
                  + Add Attributes
                </button>
              );
            })()}
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex gap-4 mt-4">
          <button
            onClick={addComponent}
            className={`px-4 py-2 rounded text-white ${
              nonZTPComponents.length >= 10 || !areAllComponentsFilled()
                ? "bg-gray-400 cursor-not-allowed"
                : "bg-blue-600"
            }`}
            disabled={
              nonZTPComponents.length >= 10 || !areAllComponentsFilled()
            }
            title={
              !areAllComponentsFilled()
                ? "Please fill all QA sections before adding a new one."
                : ""
            }
          >
            + Add Component
          </button>

          <button
            onClick={addZTP}
            className={`px-4 py-2 rounded text-white ${
              hasZTP ? "bg-gray-400 cursor-not-allowed" : "bg-red-600"
            }`}
            disabled={hasZTP}
          >
            + Add ZTP
          </button>
          <button
            onClick={handleSubmit}
            className={`px-4 py-2 rounded text-white ${
              isDuplicateFormName ||
              isSubmitting ||
              !isFormValid() ||
              isScaleInvalid ||
              !areAllComponentsFilledIncludingZTP()
                ? "bg-gray-400 cursor-not-allowed"
                : "bg-green-600"
            }`}
            disabled={
              isDuplicateFormName ||
              isSubmitting ||
              !isFormValid() ||
              isScaleInvalid ||
              !areAllComponentsFilledIncludingZTP()
            }
          >
            {isSubmitting ? "Saving..." : "Create Form"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CreateQAFormModal;
