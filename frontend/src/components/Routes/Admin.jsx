import React, { useState, useEffect } from "react";
import axios from "axios";
import { SERVER_URL } from "../lib/constants";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import Header from "../common/Header";
import Sidebar from "../common/Sidebar";
import searchIcon from "../../assets/search_symbol.png";
import { apiFetch } from "../lib/apiFetch";
import { api } from "../lib/axiosInterceptor";

const Admin = ({ user }) => {
  const [formData, setFormData] = useState({
    employeeid: "",
    firstname: "",
    middlename: "",
    lastname: "",
    email: "",
    phone_num: "",
    l1_manager_name: "",
    supervisorid: "", // 👈 New Field
    position: "",
    account: "",
    lob: "",
    hiredate: "",
    user_role: "",
    employeestatus: "",
  });

  const [openEmployeeModal, setOpenEmployeeModal] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [employeeList, setEmployeeList] = useState([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredEmployees = employeeList.filter((emp) => {
    const search = searchQuery.toLowerCase();

    return (
      emp.employeeid?.toLowerCase().includes(search) ||
      emp.firstname?.toLowerCase().includes(search) ||
      emp.middlename?.toLowerCase().includes(search) ||
      emp.lastname?.toLowerCase().includes(search) ||
      emp.email?.toLowerCase().includes(search) ||
      emp.phone_num?.toLowerCase().includes(search) ||
      emp.l1_manager_name?.toLowerCase().includes(search) ||
      emp.supervisorid?.toLowerCase().includes(search) ||
      emp.position?.toLowerCase().includes(search) ||
      emp.account?.toLowerCase().includes(search) ||
      emp.lob?.toLowerCase().includes(search) ||
      emp.user_role?.toLowerCase().includes(search) ||
      emp.employeestatus?.toLowerCase().includes(search)
    );
  });

  useEffect(() => {
    if (!user) return;

    const id = user.email || user.userEmail || "";
    const name =
      user.fullName ||
      user.NAME ||
      `${user.userFirstname || ""} ${user.userLastname || ""}`.trim() ||
      user.email ||
      "";

    setUserId(id);
    setUserName(name);

    fetchEmployees();
  }, [user]);

  const fetchEmployees = async () => {
    try {
      const res = await apiFetch(`${SERVER_URL}/api/admin/list-employees`);

      if (!res) return; // session expired handled

      const data = await res.json();

      setEmployeeList(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("❌ Failed to fetch employees:", error);
      toast.error("Failed to load employee list.");
    }
  };

  const handleSearchQueryChange = (e) => {
    setSearchQuery(e.target.value);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  function isEmailAllowed(email, allowedDomains = []) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email)) return false;

    const domain = email.split("@")[1].toLowerCase();

    return allowedDomains.map((d) => d.toLowerCase()).includes(domain);
  }

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email || !formData.firstname || !formData.lastname) {
      toast.error("Email, First Name, and Last Name are required.");
      return;
    }

    if (!isEmailAllowed(formData.email, ["callmaxsolutions.com"])) {
      toast.error("Invalid email. Please use callmax emails only");
      return;
    }

    try {
      const res = await apiFetch(`${SERVER_URL}/api/admin/add-employee`, {
        method: "POST",
        body: JSON.stringify(formData),
      });

      if (!res) return;

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Failed to add employee");
      }

      toast.success("✅ Employee added successfully!");

      setFormData({
        employeeid: "",
        firstname: "",
        middlename: "",
        lastname: "",
        email: "",
        phone_num: "",
        l1_manager_name: "",
        position: "",
        account: "",
        lob: "",
        hiredate: "",
        user_role: "",
        employeestatus: "",
      });

      fetchEmployees(); // refresh table
    } catch (error) {
      // Enhanced error handling
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const data = error.response?.data;

        if (
          status === 409 &&
          data?.error?.toLowerCase().includes("duplicate")
        ) {
          toast.error("❌ This email already exists in the system.");
        } else if (status === 400 && data?.error) {
          toast.error(`❌ ${data.error}`);
        } else {
          console.error("❌ Unexpected Axios error:", error);
          toast.error("❌ Failed to add employee. Please try again.");
        }
      } else {
        console.error("❌ Unknown error occurred:", error);
        toast.error("❌ An unexpected error occurred.");
      }
    }
  };

  const fieldLabelMap = {
    employeeid: "Employee ID",
    firstname: "First Name",
    middlename: "Middle Name",
    lastname: "Last Name",
    email: "Email",
    phone_num: "Phone Number",
    l1_manager_name: "Supervisor",
    supervisorid: "Supervisor ID", // 👈 New
    position: "Position",
    account: "Account",
    lob: "LOB",
    hiredate: "Hire Date",
    user_role: "User Role",
    employeestatus: "Employee Status",
    created_datetime: "Created Date",
  };

  const formFields = [
    "employeeid",
    "firstname",
    "middlename",
    "lastname",
    "email",
    "phone_num",
    "l1_manager_name",
    "supervisorid",
    "position",
    "account",
    "lob",
    "hiredate",
    "user_role",
    "employeestatus",
  ];

  const handleRowDoubleClick = (employee) => {
    setSelectedEmployee({
      ...employee,
      original_email: employee.email, // ⬅️ Add this to track original email
    });
    setIsEditModalOpen(true);
  };

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header user={user} pageTitle="Admin Panel" />
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="relative h-full">
          <Sidebar isCollapsed={isSidebarCollapsed} user={user} />
          <button
            className="absolute top-1/2 right-[-8px] bg-gray-800 text-white p-2 rounded transform -translate-y-1/2 mr-2"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          >
            {isSidebarCollapsed ? "❯" : "❮"}
          </button>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col p-6 overflow-y-auto">
          <ToastContainer />

          {/* Page Title */}
          <div className="bg-white p-4 rounded-lg shadow-md mb-4">
            <h1 className="text-2xl font-semibold text-gray-800">
              Admin Panel
            </h1>
          </div>

          {/* Two Column Layout */}
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Add Employee Form */}
            {openEmployeeModal && (
              <div className="fixed top-0 left-0 w-full h-full bg-black bg-opacity-50 z-50 flex items-center justify-center">
                <div className="h-[80%] w-[90%] lg:w-1/2 max-w-[600px] bg-white p-6 rounded shadow-md overflow-y-scroll">
                  <h2 className="text-xl font-bold mb-4">Add New Employee</h2>
                  <form
                    onSubmit={handleSubmit}
                    className="grid grid-cols-1 gap-4"
                  >
                    {[
                      "employeeid",
                      "firstname",
                      "middlename",
                      "lastname",
                      "email",
                      "phone_num",
                      "l1_manager_name",
                      "supervisorid",
                      "position",
                      "account",
                      "lob",
                      "hiredate",
                      "user_role", // Added here
                      "employeestatus",
                    ].map((field) => (
                      <div key={field}>
                        <label className="block text-sm font-medium text-gray-700 capitalize mb-1">
                          {fieldLabelMap[field] || field}
                          {(field === "email" ||
                            field === "firstname" ||
                            field === "lastname" ||
                            field === "employeeid") && (
                            <span className="text-red-500"> *</span>
                          )}
                        </label>

                        {field === "user_role" ? (
                          <select
                            name="user_role"
                            value={formData.user_role || ""}
                            onChange={handleChange}
                            className="block w-full border border-gray-300 rounded-md px-3 py-2 shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                            required
                          >
                            <option value="">Select Role</option>
                            <option value="Admin">Admin</option>
                            <option value="Manager">Manager</option>
                            <option value="QA">QA</option>
                            <option value="TL">Team Lead</option>
                            <option value="Agent">Agent</option>
                          </select>
                        ) : field === "employeestatus" ? (
                          <select
                            name={field}
                            value={formData[field]}
                            onChange={handleChange}
                            className="block w-full border border-gray-300 rounded-md px-3 py-2 shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                            required
                          >
                            <option value="">Select Status</option>
                            <option value="Regular">Regular</option>
                            <option value="Probationary">Probationary</option>
                          </select>
                        ) : field === "phone_num" ? (
                          <div className="flex items-center border border-gray-300 rounded-md px-3 py-2 bg-white shadow-sm focus-within:ring-2 focus-within:ring-blue-500 w-full">
                            <img
                              src="https://flagcdn.com/w40/do.png"
                              alt="DO Flag"
                              className="w-5 h-5 mr-2"
                            />
                            <span className="mr-2 text-gray-700 text-sm">
                              +1
                            </span>
                            <input
                              type="tel"
                              name="phone_num"
                              value={formData.phone_num}
                              onChange={(e) => {
                                const input = e.target.value.replace(/\D/g, "");
                                if (input.length <= 10) {
                                  setFormData((prev) => ({
                                    ...prev,
                                    phone_num: input,
                                  }));
                                }
                              }}
                              className="flex-1 min-w-0 outline-none text-sm"
                              // placeholder="8091234567"
                              required
                            />
                          </div>
                        ) : (
                          <input
                            type={field === "hiredate" ? "date" : "text"}
                            name={field}
                            value={formData[field]}
                            onChange={handleChange}
                            className="block w-full border border-gray-300 rounded-md px-3 py-2 shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                            required={
                              field === "email" ||
                              field === "firstname" ||
                              field === "lastname" ||
                              field === "employeeid"
                            }
                          />
                        )}
                      </div>
                    ))}
                    <div className="col-span-full text-right space-x-6">
                      <button
                        type="button"
                        className="bg-red-500 text-white px-6 py-2 rounded hover:bg-red-700"
                        onClick={() => setOpenEmployeeModal(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* Employee List Table */}
            <div className="w-full  bg-white p-6 rounded shadow-md overflow-auto">
              <div className="flex items-center justify-between px-6">
                <h2 className="text-xl font-bold mb-3">Employee List</h2>
                <button
                  className="bg-blue-600 rounded px-3 py-2 text-white "
                  onClick={() => setOpenEmployeeModal(true)}
                >
                  Add Employee
                </button>
              </div>

              <input
                type="text"
                placeholder="Search"
                value={searchQuery}
                onChange={handleSearchQueryChange}
                className="flex-1 h-10 px-4 pl-12 mb-3 lg:max-w-2xl border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{
                  backgroundImage: `url(${searchIcon})`,
                  backgroundSize: "16px",
                  backgroundPosition: "10px center",
                  backgroundRepeat: "no-repeat",
                }}
              />

              <div className="max-h-[600px] overflow-y-auto">
                <table className="min-w-full border text-sm">
                  <thead className="bg-gray-200 text-gray-700 sticky top-0 z-[1]">
                    <tr className="bg-blue-900 text-white text-sm">
                      {[
                        "employeeid",
                        "firstname",
                        "middlename",
                        "lastname",
                        "email",
                        "phone_num",
                        "l1_manager_name",
                        "supervisorid",
                        "position",
                        "account",
                        "lob",
                        "hiredate",
                        "user_role", // Display in table
                        "employeestatus",
                      ].map((col) => (
                        <th
                          key={col}
                          className="px-4 py-3 text-left border-b border-gray-200 whitespace-nowrap"
                        >
                          {fieldLabelMap[col]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.length > 0 ? (
                      filteredEmployees.map((emp, index) => (
                        <tr
                          key={index}
                          onDoubleClick={() => handleRowDoubleClick(emp)}
                          className="hover:bg-gray-200 transition cursor-pointer"
                        >
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.employeeid || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.firstname || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.middlename || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.lastname || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.email || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.phone_num || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.l1_manager_name || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.supervisorid || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.position || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.account || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.lob || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.hiredate || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.user_role || "—"}
                          </td>
                          <td className="px-4 py-3 border-b border-gray-200">
                            {emp.employeestatus || "—"}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={14}
                          className="text-center py-4 text-gray-400"
                        >
                          No employees found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Edit Modal */}
            {isEditModalOpen && selectedEmployee && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
                <div className="relative bg-white p-6 rounded shadow-lg w-full max-w-lg max-h-[90vh] overflow-hidden my-8">
                  {/* Close Button */}
                  <button
                    onClick={() => setIsEditModalOpen(false)}
                    className="absolute top-2 right-2 text-gray-500 hover:text-red-600 text-xl font-bold"
                    aria-label="Close"
                  >
                    &times;
                  </button>

                  <h2 className="text-xl font-semibold mb-4">Edit Employee</h2>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();

                      const requiredFields = [
                        "employeeid",
                        "firstname",
                        "lastname",
                        "user_role",
                        "employeestatus",
                      ];
                      const missingFields = requiredFields.filter(
                        (field) => !selectedEmployee[field]?.trim(),
                      );

                      if (missingFields.length > 0) {
                        toast.error(
                          `❌ Please fill in all required fields: ${missingFields
                            .map((f) => fieldLabelMap[f] || f)
                            .join(", ")}`,
                        );
                        return;
                      }

                      try {
                        await api.put(
                          `${SERVER_URL}/api/admin/update-employee`,
                          selectedEmployee,
                          { withCredentials: true },
                        );
                        toast.success("✅ Employee updated successfully");
                        setIsEditModalOpen(false);
                        setSelectedEmployee(null);
                        fetchEmployees();
                      } catch (err) {
                        toast.error("❌ Failed to update employee");
                        console.error(err);
                      }
                    }}
                    className="flex flex-col max-h-[70vh] overflow-y-auto pr-2"
                  >
                    {[
                      "employeeid",
                      "firstname",
                      "middlename",
                      "lastname",
                      "email",
                      "phone_num",
                      "l1_manager_name",
                      "supervisorid",
                      "position",
                      "account",
                      "lob",
                      "hiredate",
                      "user_role",
                      "employeestatus",
                    ].map((key) => (
                      <div key={key} className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 capitalize mb-1">
                          {fieldLabelMap[key] || key}
                          {(key === "employeeid" ||
                            key === "firstname" ||
                            key === "lastname" ||
                            key === "user_role" ||
                            key === "employeestatus") && (
                            <span className="text-red-500"> *</span>
                          )}
                        </label>

                        {key === "email" ? (
                          <input
                            type="email"
                            name="email"
                            value={selectedEmployee[key] || ""}
                            readOnly
                            disabled
                            className="block w-full bg-gray-100 text-gray-500 border border-gray-300 rounded-md px-3 py-2 shadow-sm sm:text-sm cursor-not-allowed"
                          />
                        ) : key === "employeestatus" || key === "user_role" ? (
                          <select
                            name={key}
                            value={selectedEmployee[key] || ""}
                            onChange={(e) =>
                              setSelectedEmployee((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="block w-full border border-gray-300 rounded-md px-3 py-2 shadow-sm sm:text-sm"
                          >
                            {key === "user_role" ? (
                              <>
                                <option value="">Select Role</option>
                                <option value="Admin">Admin</option>
                                <option value="Manager">Manager</option>
                                <option value="QA">QA</option>
                                <option value="TL">Team Lead</option>
                                <option value="Agent">Agent</option>
                              </>
                            ) : (
                              <>
                                <option value="">Select Status</option>
                                <option value="Regular">Regular</option>
                                <option value="Probationary">
                                  Probationary
                                </option>
                                <option value="Maternity">Maternity</option>
                                <option value="Terminated">Terminated</option>
                                <option value="Resigned">Resigned</option>
                                <option value="End of Contract">
                                  End of Contract
                                </option>
                              </>
                            )}
                          </select>
                        ) : (
                          <input
                            type={key === "hiredate" ? "date" : "text"}
                            name={key}
                            value={selectedEmployee[key] || ""}
                            onChange={(e) =>
                              setSelectedEmployee((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="block w-full border border-gray-300 rounded-md px-3 py-2 shadow-sm sm:text-sm"
                          />
                        )}
                      </div>
                    ))}

                    {/* Hidden field: original_email */}
                    <input
                      type="hidden"
                      name="original_email"
                      value={
                        selectedEmployee?.original_email ||
                        selectedEmployee?.email ||
                        ""
                      }
                    />

                    <div className="text-right mt-4">
                      <button
                        type="submit"
                        className="bg-blue-600 text-white py-2 px-4 rounded hover:bg-blue-700"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Admin;
