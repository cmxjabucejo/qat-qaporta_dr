import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import UserProfileModal from "../common/ProfilePage.jsx";
import profilePlaceholderIcon from "../../assets/profile_placeholder.png";
import cmxLogo from "../../assets/CMX.png";
import logoutIcon from "../../assets/logout_icon.png";
import { SERVER_URL } from "../lib/constants.js";
import "./Header.css";
import UserService from "../service/UserService.js";
import { useCsrfStore } from "../../store/csrfStore.js";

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

const Header = ({ pageTitle = "Dashboard" }) => {
  const navigate = useNavigate();
  const [isHovered, setIsHovered] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);
  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);
  const { csrfToken } = useCsrfStore();
  // const [userRole, setUserRole] = useState("");
  // const [userId, setUserId] = useState("");

  const [user, setUser] = useState({
    name: "User",
    email: "",
    role: "",
  });

  // useEffect(() => {
  //   // Retrieve stored values from localStorage
  //   const storedUserRole = localStorage.getItem("role");
  //   const storedUserId = localStorage.getItem("userid");

  //   if (storedUserRole) setUserRole(storedUserRole);
  //   if (storedUserId) setUserId(storedUserId);
  // }, []);

  /*
  ========================================
  👤 LOAD USER FROM SESSION STORAGE
  ========================================
  */
  useEffect(() => {
    const currentUser = UserService.getCurrentUser();

    if (currentUser) {
      const fullName = `${currentUser.firstname || ""} ${
        currentUser.lastname || ""
      }`.trim();

      setUser({
        name: fullName || "User",
        email: currentUser.email,
        role: currentUser.user_access_level || "User",
      });
    }
  }, []);

  /*
  ========================================
  🔐 CHANGE PASSWORD (OTP)
  ========================================
  */
  const handleNavigateWithOTP = async () => {
    if (isProcessing) return;

    setIsProcessing(true);

    try {
      const res = await fetch(`${SERVER_URL}/api/sendOTP`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({
          emailAddress: user.email,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to send OTP");
      }

      // store challenge
      localStorage.setItem("pendingChallengeId", data.challengeId);
      localStorage.setItem("pendingEmail", user.email);
      localStorage.setItem("pendingExpiryAt", data.expiresAt);

      navigate("/OtpVerification", {
        state: { emailAddress: user.email },
      });
    } catch (err) {
      console.error("OTP error:", err);
      alert("Failed to send OTP.");
    } finally {
      setIsProcessing(false);
    }
  };

  /*
  ========================================
  🚪 LOGOUT (SESSION DESTROY)
  ========================================
  */
  const handleLogout = async () => {
    try {
      await fetch(`${SERVER_URL}/api/logout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "X-CSRF-Token": csrfToken,
        },
      });

      UserService.logout(); // clear localStorage
      useCsrfStore.getState().clearCsrfToken();

      navigate("/OauthLogin");
    } catch (err) {
      console.error("❌ Logout Error:", err);
      alert("Logout failed.");
    }
  };

  /*
  ========================================
  🖱 CLICK OUTSIDE
  ========================================
  */
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!event.target.closest(".user-info-wrapper")) {
        setIsHovered(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  /*
  ========================================
  UI
  ========================================
  */

  /*
========================================
UI (SESSION-BASED)
========================================
*/

  return (
    <header className="dashboard-header">
      <div
        style={{
          display: "flex",
          justifyContent: "flex-start",
          alignItems: "center",
        }}
      >
        <img src={cmxLogo} alt="CMX Logo" className="logo-image" />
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
        {/* =========================
          👤 USER DROPDOWN
      ========================= */}
        <div className="user-info-wrapper">
          <div
            className="user-info"
            onClick={() => setIsHovered((prev) => !prev)}
          >
            <img
              src={profilePlaceholderIcon}
              alt="Profile Icon"
              className="profile-icon"
              title={`Logged in as ${user.role?.toUpperCase() || "USER"}`}
            />

            <span
              className="user-name"
              title={`Logged in as ${user.role?.toUpperCase() || "USER"}`}
            >
              {user.name || "User"}
            </span>
          </div>

          {isHovered && (
            <div className="user-options">
              <div className="user-option" onClick={() => setModalOpen(true)}>
                My Profile
              </div>

              <div
                className={`user-option ${isProcessing ? "disabled" : ""}`}
                onClick={() => !isProcessing && handleNavigateWithOTP()}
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

        {/* =========================
          🚪 LOGOUT BUTTON
      ========================= */}
        <button
          className="logout-button"
          title="Log Out"
          onClick={() => setIsLogoutModalVisible(true)}
        >
          <img src={logoutIcon} alt="Logout Icon" className="logout-icon" />
        </button>
      </div>

      {/* =========================
        🔴 LOGOUT MODAL
    ========================= */}
      <LogoutModal
        isVisible={isLogoutModalVisible}
        onConfirm={handleLogout}
        onCancel={() => setIsLogoutModalVisible(false)}
      />
    </header>
  );
};

export default Header;
