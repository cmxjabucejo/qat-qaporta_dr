import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../common/Sidebar.jsx";
import Header from "../common/Header.jsx";
import Footer from "../common/Footer.jsx";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { SERVER_URL } from "../lib/constants.js";
import searchIcon from "../../assets/search_symbol.png";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import EditTrainingModal from "./EditTrainingModal.jsx";
import NewTrainingRequestModal from "./NewTrainingRequestModal";
import { api } from "../lib/axiosInterceptor.js";

const TrainingPage = (user) => {
  const navigate = useNavigate();
  const [userid, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [rows, setRows] = useState([]);
  const [filteredRows, setFilteredRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState([null, null]);
  const [selectedRow, setSelectedRow] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [startDate, endDate] = dateRange;

  useEffect(() => {
    const storedUserId = localStorage.getItem("userid");
    const storedUserName = localStorage.getItem("name");

    setUserId(storedUserId);
    setUserName(storedUserName);
  }, []);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const response = await api.get(`${SERVER_URL}/api/trainingRequest`, {
        withCredentials: true,
      });
      if (Array.isArray(response.data)) {
        setRows(response.data);
      } else {
        console.error("Unexpected API response:", response.data);
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const filterData = (
    sourceRows = rows,
    search = searchQuery,
    start = startDate,
    end = endDate,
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
        if (!row.request_datetime) return false;
        const reqDate = new Date(row.request_datetime);
        const reqDateOnly = new Date(
          reqDate.getFullYear(),
          reqDate.getMonth(),
          reqDate.getDate(),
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
        return reqDateOnly >= fromDate && reqDateOnly <= toDate;
      });
    }

    setFilteredRows(filtered);
    setLoading(false);
  };

  useEffect(() => {
    if (rows.length > 0) {
      filterData(rows, searchQuery, startDate, endDate);
    }
  }, [rows, searchQuery, startDate, endDate]);

  const handleSearchQueryChange = (e) => {
    const value = e.target.value;
    setSearchQuery(value);
  };

  const handleDateRangeChange = (update) => {
    setDateRange(update);
  };

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header
        userName={userName}
        userid={userid}
        pageTitle="Training Requests"
      />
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
        <div className="flex-1 flex flex-col p-4 overflow-auto">
          {/* Page Header */}
          <div className="bg-white p-4 rounded-lg shadow-md mb-4 flex items-center justify-between">
            <h1 className="text-2xl font-semibold text-gray-800">
              CMX Training Requests
            </h1>
          </div>

          <ToastContainer />

          {/* Filters */}
          <div className="flex items-center w-2/3 gap-4 mb-4">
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

            <DatePicker
              selectsRange
              startDate={startDate}
              endDate={endDate}
              onChange={handleDateRangeChange}
              className="h-10 px-4 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholderText="Filter by Request Date"
              dateFormat="yyyy-MM-dd"
              isClearable
            />

            <button
              className="px-4 text-sm h-9 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
              onClick={() => {
                setSearchQuery("");
                setDateRange([null, null]);
                setFilteredRows(rows);
              }}
            >
              View All
            </button>

            <button
              className="px-4 text-sm h-9 bg-green-600 text-white rounded-lg hover:bg-green-700 transition"
              onClick={() => setIsNewModalOpen(true)}
            >
              New Training Request
            </button>
          </div>

          {/* Table */}
          <div className="overflow-auto bg-white shadow-md rounded-lg">
            <table className="min-w-full border-collapse">
              <thead>
                <tr className="bg-blue-900 text-white text-sm">
                  {[
                    "Request Date",
                    "Requestor Name",
                    "Account",
                    "Training Type",
                    "Total Participant/s",
                    "Target Start",
                    "Target End",
                    "Trainer Assigned",
                    "Actual Start",
                    "Actual End",
                    "Status",
                  ].map((header, index) => (
                    <th
                      key={index}
                      className="px-4 py-3 border-b border-gray-200 text-left"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length > 0 ? (
                  filteredRows.map((row, index) => (
                    <tr
                      key={index}
                      className="hover:bg-gray-100 text-sm cursor-pointer"
                      onDoubleClick={() => {
                        setSelectedRow(row);
                        setIsEditModalOpen(true);
                      }}
                    >
                      <td className="px-4 py-3 border-b">
                        {new Date(row.request_datetime).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 border-b">
                        {row.requestor_name}
                      </td>
                      <td className="px-4 py-3 border-b">{row.account}</td>
                      <td className="px-4 py-3 border-b">
                        {row.training_type}
                      </td>
                      <td className="px-4 py-3 border-b text-center">
                        {row.participant_count}
                      </td>
                      <td className="px-4 py-3 border-b">
                        {new Date(row.target_start_date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 border-b">
                        {new Date(row.target_end_date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 border-b">
                        {row.assigned_trainer}
                      </td>
                      <td className="px-4 py-3 border-b">
                        {row.actual_start_date
                          ? new Date(row.actual_start_date).toLocaleDateString()
                          : ""}
                      </td>
                      <td className="px-4 py-3 border-b">
                        {row.actual_end_date
                          ? new Date(row.actual_end_date).toLocaleDateString()
                          : ""}
                      </td>
                      <td className="px-4 py-3 border-b text-center">
                        {row.status}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="15" className="text-center py-4 text-gray-500">
                      No training requests found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <NewTrainingRequestModal
        open={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onSave={() => {
          fetchData();
          setIsNewModalOpen(false);
        }}
      />

      <EditTrainingModal
        open={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        trainingData={selectedRow}
        onSave={() => {
          fetchData();
          setIsEditModalOpen(false);
        }}
      />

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

export default TrainingPage;
