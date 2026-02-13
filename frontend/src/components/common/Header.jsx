import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import UserProfileModal from "../common/ProfilePage.jsx";
import profilePlaceholderIcon from "../../assets/profile_placeholder.png";
import cmxLogo from "../../assets/CMX.png";
import logoutIcon from "../../assets/logout_icon.png";
import { SERVER_URL } from "../lib/constants.js";
import "./Header.css";

// Reusable Logout Modal
const LogoutModal = ({ isVisible, onConfirm, onCancel }) => {
  if (!isVisible) return null;

  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Confirm Logout</h2>
        <p>Are you sure you want to log out?</p>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button className="mdlcreate-button" onClick={onConfirm}>
            Logout
          </button>
          <button className="mdlclose-button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

const Header = ({ userName = "User", userid, pageTitle = "Dashboard" }) => {
  const navigate = useNavigate();
  const [isHovered, setIsHovered] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);
  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);
  const [userRole, setUserRole] = useState("");
  const [userId, setUserId] = useState("");

  useEffect(() => {
    // Retrieve stored values from localStorage
    const storedUserRole = localStorage.getItem("role");
    const storedUserId = localStorage.getItem("userid");

    if (storedUserRole) setUserRole(storedUserRole);
    if (storedUserId) setUserId(storedUserId);
  }, []);

  const generateOTP = () => Math.floor(100000 + Math.random() * 900000);

  const formatDateTime = (date) => {
    const options = { hour: "2-digit", minute: "2-digit", second: "2-digit" };
    return date.toLocaleTimeString(undefined, options);
  };

  const handleNavigateWithOTP = async (email) => {
    if (isProcessing) return;

    setIsProcessing(true);
    const otp = generateOTP();
    const now = new Date();
    const expiryDateTime = new Date(now.getTime() + 5 * 60 * 1000);
    const formattedRequestedDateTime = formatDateTime(now);
    const formattedExpiryDateTime = formatDateTime(expiryDateTime);

    try {
      const response = await fetch(`${SERVER_URL}/pwResetOTP`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailAddress: userid,
          otp,
          requestedDateTime: formattedRequestedDateTime,
          expiryDateTime: formattedExpiryDateTime,
        }),
      });

      if (!response.ok)
        throw new Error(`Failed to send OTP: ${response.statusText}`);

      navigate("/OTP-SECURE", {
        state: {
          emailAddress: email,
          otp,
          requestedDateTime: formattedRequestedDateTime,
          expiryDateTime: formattedExpiryDateTime,
        },
      });
    } catch (error) {
      console.error("Error sending OTP:", error);
      alert("Failed to send OTP. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLogout = async () => {
    const loggedInUserId = localStorage.getItem("userid");

    if (!loggedInUserId) {
      alert("User ID not found. Please log in again.");
      return;
    }

    try {
      // ✅ Clear localStorage and navigate to login
      localStorage.clear();
      navigate("/OauthLogin");
    } catch (error) {
      console.error("❌ Logout Error:", error.response?.data || error.message);
      alert(
        `Failed to log out properly: ${
          error.response?.data?.message || error.message
        }`
      );
    }
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!event.target.closest(".user-info-wrapper")) {
        setIsHovered(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  return (
    <header className="dashboard-header">
      <div
        style={{
          display: "flex",
          justifyContent: "flex-start",
          alignItems: "center",
        }}
      >
        <img src={cmxLogo} alt="CMX Logo" className="logo-image " />
        <p
          style={{
            fontSize: "30px",
            marginLeft: "10px",
            paddingTop: "10px",
            fontWeight: "bold",
          }}
        >
          Centralized Training and Quality Portal
        </p>
      </div>
      <div className="header-controls">
        {/* User Info Dropdown */}
        <div className="user-info-wrapper">
          <div
            className="user-info"
            onClick={() => setIsHovered((prev) => !prev)}
          >
            <img
              src={profilePlaceholderIcon}
              alt="Profile Icon"
              className="profile-icon"
              title={`Logged in as ${userRole.toUpperCase()}`}
            />
            <span
              className="user-name"
              title={`Logged in as ${userRole.toUpperCase()}`}
            >
              {userName}
            </span>
          </div>

          {isHovered && (
            <div className="user-options">
              <div className="user-option" onClick={() => setModalOpen(true)}>
                My Profile
              </div>
              <div
                className={`user-option ${isProcessing ? "disabled" : ""}`}
                onClick={() => !isProcessing && handleNavigateWithOTP(userid)}
              >
                {isProcessing ? "Requesting..." : "Change Password"}
              </div>
              <UserProfileModal
                isOpen={isModalOpen}
                onClose={() => setModalOpen(false)}
              />
            </div>
          )}
        </div>

        {/* Logout Button */}
        <button
          className="logout-button"
          title={`Log Out`}
          onClick={() => setIsLogoutModalVisible(true)}
        >
          <img src={logoutIcon} alt="Logout Icon" className="logout-icon" />
        </button>
      </div>

      {/* Logout Modal */}
      <LogoutModal
        isVisible={isLogoutModalVisible}
        onConfirm={handleLogout}
        onCancel={() => setIsLogoutModalVisible(false)}
      />
    </header>
  );
};

export default Header;
