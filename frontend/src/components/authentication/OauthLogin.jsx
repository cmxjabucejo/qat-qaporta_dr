import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { SERVER_URL } from "../lib/constants";
import logo from "../../assets/cmxlogo-removebg-preview.png";
import UserService from "../service/UserService";
import pkg from "../../../package.json";

const OauthLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const APP_VERSION = pkg.version;

  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [isSending, setIsSending] = useState(false);

  const params = new URLSearchParams(location.search);

  const redirectPath =
    location.state?.from || params.get("redirect") || "/home";
  /*
  ========================================
  🔐 SEND OTP (SESSION-BASED)
  ========================================
  */
  const handleManualOtpLogin = async () => {
    setError("");

    // 🔥 ADD THIS
    localStorage.removeItem("pendingFlow");
    localStorage.removeItem("pendingUserData");

    if (!email) {
      setError("Please enter your email address.");
      return;
    }

    setIsSending(true);

    try {
      /*
      ========================================
      🔍 CHECK EMAIL
      ========================================
      */
      const checkRes = await fetch(`${SERVER_URL}/api/check-email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // ✅ REQUIRED FOR SESSION
        body: JSON.stringify({ email }),
      });

      const checkData = await checkRes.json();

      if (!checkRes.ok || !checkData.success) {
        setError(checkData.error || "Email is not registered.");
        return;
      }

      const user = checkData.user || {};

      /*
      ========================================
      🟡 STORE PENDING USER
      ========================================
      */
      UserService.setPendingUser({
        email,
        firstname: user.firstname || "",
        lastname: user.lastname || "",
      });

      localStorage.setItem("pendingEmail", email);

      /*
      ========================================
      🔐 SEND OTP
      ========================================
      */
      const otpRes = await fetch(`${SERVER_URL}/api/sendOTP`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // ✅ REQUIRED
        body: JSON.stringify({
          emailAddress: email,
        }),
      });

      const result = await otpRes.json();

      if (!otpRes.ok || !result.success) {
        setError(result.message || "Failed to send OTP.");
        return;
      }

      /*
      ========================================
      💾 STORE OTP DATA
      ========================================
      */
      localStorage.setItem("pendingChallengeId", result.challengeId);
      localStorage.setItem("pendingExpiryAt", result.expiresAt);
      localStorage.setItem("otpCooldownStart", Date.now());

      /*
      ========================================
      🚀 NAVIGATE TO OTP PAGE
      ========================================
      */
      navigate(
        `/OtpVerification?redirect=${encodeURIComponent(redirectPath)}`,
        {
          state: {
            emailAddress: email,
            redirectPath,
          },
        },
      );
    } catch (err) {
      console.error("OTP login error:", err);
      setError("An error occurred. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  /*
  ========================================
  UI
  ========================================
  */
  return (
    <div className="flex justify-center items-center min-h-screen bg-linear-gradient px-4">
      <div className="bg-white p-8 md:p-10 rounded-lg shadow-xl w-full max-w-lg text-center">
        <img src={logo} alt="Callmax Logo" className="w-24 mx-auto mb-6" />

        <h2 className="text-2xl font-bold text-gray-800 mb-2">
          Centralized DR QA Portal
        </h2>

        <span className="text-sm text-gray-600">v{APP_VERSION}</span>

        <div className="mb-6 text-left mt-4">
          <label className="text-sm text-gray-700 mb-1 block">Email</label>

          <input
            type="email"
            placeholder="Enter your registered email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleManualOtpLogin()}
            className="w-full border rounded px-3 py-2 mb-3"
          />

          <button
            onClick={handleManualOtpLogin}
            disabled={isSending}
            className="w-full bg-[#162950] hover:bg-[#1c365f] text-white py-2 rounded"
          >
            {isSending ? "Sending OTP..." : "Login with OTP"}
          </button>
        </div>

        <div className="text-sm text-center mt-4">
          Don’t have an account?{" "}
          <span
            className="text-blue-600 hover:underline cursor-pointer"
            onClick={() => navigate("/Register")}
          >
            Register here
          </span>
        </div>

        {error && <p className="text-red-600 text-sm mt-4">{error}</p>}
      </div>
    </div>
  );
};

export default OauthLogin;
