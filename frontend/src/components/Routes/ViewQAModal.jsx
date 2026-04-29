import React, { Fragment, useEffect, useState } from "react";
import { Dialog, Transition } from "@headlessui/react";
import { SERVER_URL } from "../lib/constants";
import { toast } from "react-toastify";
import { apiFetch } from "../lib/apiFetch";

// Group component fields like C01, C02, ..., ZTP
const groupComponentFields = (flatData) => {
  const grouped = {};

  Object.entries(flatData).forEach(([key, value]) => {
    const compMatch = key.match(/^(C\d{3})_COMP$/); // e.g. C001_COMP
    const ztpMatch = key === "C011_ZTP";

    if (compMatch) {
      const prefix = compMatch[1];
      if (!grouped[prefix]) grouped[prefix] = { title: value };
    } else if (ztpMatch) {
      if (!grouped["C011"]) grouped["C011"] = { title: value };
    } else {
      const qMatch = key.match(/^Q(\d{3})_(QUESTION|PTS_DEDUCTIBLE)$/);
      if (qMatch) {
        const [_, num, type] = qMatch;
        const questionNum = `Q${num}`;
        if (!grouped.__ALL) grouped.__ALL = {};
        if (!grouped.__ALL[questionNum]) grouped.__ALL[questionNum] = {};
        grouped.__ALL[questionNum][type] = value;
      }
    }
  });

  return grouped;
};

// Turn "Name <a@b.com>; c@d.com" into ["Name <a@b.com>", "c@d.com"]
const formatRecipients = (s) =>
  (s || "")
    .split(/\s*;\s*/g)
    .map((x) => x.trim())
    .filter(Boolean);

const ViewQAModal = ({ isOpen, onClose, formHeader, formDetails }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [recipients, setRecipients] = useState([]);

  useEffect(() => {
    if (formHeader?.EMAIL_RECEIPIENT) {
      setRecipients(formatRecipients(formHeader?.EMAIL_RECEIPIENT));
    }
  }, [formHeader?.EMAIL_RECEIPIENT]);

  if (!formHeader || !formDetails) return null;

  const groupedData = groupComponentFields(formDetails);

  const toggleStatusHandler = async () => {
    const isCurrentlyDisabled = formHeader.STATUS === "Disabled";
    const nextStatus = isCurrentlyDisabled ? "Active" : "Disabled";

    const confirm = window.confirm(
      `Are you sure you want to ${
        isCurrentlyDisabled ? "enable" : "disable"
      } this form?`,
    );
    if (!confirm) return;

    try {
      const res = await apiFetch(
        `${SERVER_URL}/api/qa_form_list/${encodeURIComponent(
          formHeader.QA_FORM_NAME,
        )}/status`,
        {
          method: "PUT",
          body: JSON.stringify({ status: nextStatus }),
        },
      );

      if (!res) return; // session expired handled globally

      const data = await res.json();

      if (res.ok) {
        onClose();
      } else {
        alert(`❌ Failed: ${data.message || "Update failed"}`);
      }
    } catch (err) {
      console.error("❌ Error updating status:", err);
      alert("Something went wrong.");
    }
  };

  // const recipients = formatRecipients(formHeader.EMAIL_RECEIPIENT);

  const handleEditReceipients = async () => {
    const joinedReceipients = recipients.join(";");
    console.log(joinedReceipients);

    try {
      const res = await apiFetch(
        `${SERVER_URL}/api/qa_form_list/updateFormReceipients`,
        {
          method: "PUT",
          body: JSON.stringify({
            QA_FORM_NAME: formHeader.QA_FORM_NAME,
            EMAIL_RECEIPIENT: joinedReceipients,
          }),
        },
      );

      if (!res) return;

      const data = await res.json();

      if (res.ok) {
        toast.success("✅ QA Form updated successfully!");
        setIsEditing(false);
      } else {
        alert(`❌ Failed: ${data.message || "Update failed"}`);
      }
    } catch (err) {
      console.error("❌ Error updating status:", err);
      alert("Something went wrong.");
    }
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black bg-opacity-25" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-5xl transform overflow-hidden rounded-xl bg-white p-6 text-left align-middle shadow-xl transition-all">
                <Dialog.Title className="text-xl font-bold text-gray-900 mb-4">
                  QA Form: {formHeader.QA_FORM_NAME || "—"}
                </Dialog.Title>

                {/* Header Info */}
                <div className="grid grid-cols-2 gap-y-2 gap-x-12 text-sm mb-6">
                  <div>
                    <strong>Account:</strong> {formHeader.ACCOUNT || "—"}
                  </div>
                  <div>
                    <strong>LOB:</strong> {formHeader.LOB || "—"}
                  </div>
                  <div>
                    <strong>Task:</strong> {formHeader.TASK || "—"}
                  </div>
                  <div>
                    <strong>Created Date:</strong>{" "}
                    {formHeader.CREATED_DATE
                      ? new Date(formHeader.CREATED_DATE).toLocaleDateString()
                      : "—"}
                  </div>
                  <div>
                    <strong>Created By:</strong> {formHeader.CREATED_BY || "—"}
                  </div>
                  <div>
                    <strong>Status:</strong> {formHeader.STATUS || "—"}
                  </div>

                  {/* ✅ Recipients */}
                  <div className="col-span-2">
                    <div className="flex items-end space-x-3">
                      <strong className="mr-32">Recipients:</strong>{" "}
                      <p
                        className="text-blue-900 underline cursor-pointer font-semibold"
                        onClick={() => {
                          setIsEditing(!isEditing);
                        }}
                      >
                        {isEditing ? "Cancel" : "Edit"}
                      </p>
                      {isEditing && (
                        <>
                          <button
                            type="button"
                            className="px-3 py-1 rounded bg-blue-600 text-white text-sm"
                            onClick={() => {
                              handleEditReceipients();
                            }}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="px-3 py-1 rounded bg-blue-500 text-white text-sm"
                            onClick={() =>
                              setRecipients((prev) => [...prev, null])
                            }
                          >
                            +
                          </button>
                        </>
                      )}
                    </div>
                    {recipients.length ? (
                      isEditing ? (
                        <ul className="mt-1 list-disc list-inside text-sm whitespace-pre-wrap break-words space-y-1">
                          {recipients.map((r, i) => (
                            <li key={i} className="w-full flex">
                              <div className="flex w-full space-x-2">
                                <input
                                  className="px-1 py-1 border border-black w-[25%] rounded-md"
                                  key={i}
                                  defaultValue={r}
                                  placeholder="name@example.com"
                                  onChange={(e) => {
                                    setRecipients((prev) => {
                                      const newRecipients = [...prev]; // copy array to avoid mutation
                                      newRecipients[i] = e.target.value;
                                      return newRecipients;
                                    });
                                  }}
                                />
                                <button
                                  className="bg-red-600 px-3 py-1 rounded-md text-white"
                                  onClick={() => {
                                    setRecipients((prev) =>
                                      prev.filter(
                                        (prev_item, _id) => _id !== i,
                                      ),
                                    );
                                  }}
                                >
                                  Delete
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <ul className="mt-1 list-disc list-inside text-sm whitespace-pre-wrap break-words">
                          {recipients.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )
                    ) : (
                      <div className="mt-1">—</div>
                    )}
                  </div>

                  <div className="col-span-2">
                    <strong>Score Scale:</strong>
                    <div className="mt-1 flex flex-wrap gap-4 text-sm">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-green-600" />
                        <span>≥ {formHeader.GREEN_MIN ?? 85}%</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-yellow-500" />
                        <span>
                          {formHeader.YELLOW_MIN ?? 80}% – &lt;
                          {formHeader.GREEN_MIN ?? 85}%
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-red-600" />
                        <span>≤ {formHeader.RED_MAX ?? 70}%</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* QA Sections Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border border-gray-300 text-sm">
                    <thead>
                      <tr className="bg-blue-900 text-white">
                        <th className="text-left px-4 py-2 w-1/3">Section</th>
                        <th className="text-left px-4 py-2 w-1/2">Line Item</th>
                        <th className="text-center px-4 py-2 w-1/3">
                          Pts Deduction
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(groupedData)
                        .filter(([key]) => key !== "__ALL")
                        .map(([compKey, compMeta]) => {
                          const compTitle =
                            compMeta.title || "Untitled Component";
                          const isZTP = compKey === "C011";
                          const matchPrefix = isZTP ? "C011_ZTP" : compKey;

                          const matchingQuestions = Object.entries(
                            groupedData.__ALL || {},
                          )
                            .filter(([_, qData]) =>
                              (qData.QUESTION || "").startsWith(
                                `${matchPrefix} -`,
                              ),
                            )
                            .map(([_, qData]) => ({
                              question: (qData.QUESTION || "").replace(
                                `${matchPrefix} -`,
                                "",
                              ),
                              deduction:
                                qData.PTS_DEDUCTIBLE || (isZTP ? "100" : "—"),
                            }));

                          if (matchingQuestions.length === 0) return null;

                          return (
                            <React.Fragment key={compKey}>
                              {matchingQuestions.map((row, idx) => (
                                <tr
                                  key={`${compKey}-${idx}`}
                                  className="border-t border-gray-200"
                                >
                                  {idx === 0 && (
                                    <td
                                      rowSpan={matchingQuestions.length}
                                      className="font-bold px-4 py-2 align-top whitespace-nowrap"
                                    >
                                      {compTitle}
                                    </td>
                                  )}
                                  <td className="px-4 py-2">{row.question}</td>
                                  <td className="text-center px-4 py-2">
                                    {row.deduction}
                                  </td>
                                </tr>
                              ))}
                            </React.Fragment>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-6 text-right">
                  <button
                    className={`mr-3 px-4 py-2 rounded-lg text-white ${
                      formHeader.STATUS === "Disabled"
                        ? "bg-green-600 hover:bg-green-700"
                        : "bg-red-600 hover:bg-red-700"
                    }`}
                    onClick={toggleStatusHandler}
                  >
                    {formHeader.STATUS === "Disabled"
                      ? "Enable Form"
                      : "Disable Form"}
                  </button>
                  <button
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                    onClick={onClose}
                  >
                    Close
                  </button>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
};

export default ViewQAModal;
