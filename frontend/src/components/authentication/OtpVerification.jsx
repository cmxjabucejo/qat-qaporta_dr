// src/components/authentication/OtpVerification.jsx
import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { SERVER_URL } from "../lib/constants";
import pkg from "../../../package.json";
import { apiFetch } from "../lib/apiFetch";
import UserService from "../service/UserService";
import { getCSRFToken } from "../service/CSRFService";
import { useCsrfStore } from "../../store/csrfStore";

const OtpVerification = () => {
  const otpRef = useRef(null);
  const location = useLocation();
  const APP_VERSION = pkg.version;

  const [enteredOtp, setEnteredOtp] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [emailAddress, setEmailAddress] = useState("");

  const [timeLeft, setTimeLeft] = useState(0);
  const [isExpired, setIsExpired] = useState(false);

  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [resendDots, setResendDots] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const pendingUserData = JSON.parse(localStorage.getItem("pendingUserData"));
  const flow = localStorage.getItem("pendingFlow") || "login";

  /*
  ========================================
  ⏱ FORMAT
  ========================================
  */
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  /*
  ========================================
  🔁 INIT SESSION
  ========================================
  */
  useEffect(() => {
    const email =
      location.state?.emailAddress || localStorage.getItem("pendingEmail");

    const challengeId = localStorage.getItem("pendingChallengeId");
    const expiry = localStorage.getItem("pendingExpiryAt");

    if (!email || !challengeId || !expiry) {
      setError("Session expired. Please request a new OTP.");
      return;
    }

    setEmailAddress(email);

    const expiryTime = new Date(expiry).getTime();

    const interval = setInterval(() => {
      const diff = Math.floor((expiryTime - Date.now()) / 1000);

      if (diff <= 0) {
        setTimeLeft(0);
        setIsExpired(true);
        clearInterval(interval);
      } else {
        setTimeLeft(diff);
      }
    }, 1000);

    // 🔥 cooldown restore
    const cooldownStart = localStorage.getItem("otpCooldownStart");
    if (cooldownStart) {
      const elapsed = Math.floor((Date.now() - cooldownStart) / 1000);
      const remaining = 60 - elapsed;
      if (remaining > 0) setResendCooldown(remaining);
    }

    setTimeout(() => otpRef.current?.focus(), 100);

    return () => clearInterval(interval);
  }, [location.state]);

  /*
  ========================================
  🔐 VERIFY OTP (SESSION-BASED)
  ========================================
  */
  const handleVerifyOtp = async () => {
    setError("");
    setSuccess("");

    if (isExpired) {
      return setError("OTP has expired. Please request a new one.");
    }

    const challengeId = localStorage.getItem("pendingChallengeId");

    if (!challengeId) {
      return setError("Session expired. Please login again.");
    }

    if (!enteredOtp || enteredOtp.length !== 6) {
      return setError("Enter a valid 6-digit OTP.");
    }

    if (isVerifying) return; // 🔒 prevent double click

    setIsVerifying(true);

    try {
      const endpoint =
        flow === "register" ? "/api/verifyOTP-register" : "/api/verifyOTP";

      const res = await apiFetch(`${SERVER_URL}${endpoint}`, {
        method: "POST",
        body: JSON.stringify({
          challengeId,
          otp: enteredOtp,
          ...(flow === "register" ? pendingUserData : {}), // ✅ only send for register
        }),
      });

      if (!res) return;

      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message || "Invalid OTP.");
        return;
      }

      const csrfToken = await getCSRFToken();
      useCsrfStore.getState().setCsrfToken(csrfToken);
      setSuccess("OTP verified successfully!");

      // ✅ SAVE USER LOCALLY (UI PURPOSE)
      UserService.loginUser({
        empId: data.user?.userid,
        userId: data.user?.userid,
        email: data.user?.userEmail,
        firstname: data.user?.firstName,
        lastname: data.user?.lastName,
        userLevel: data.user?.userLevel,
        userStatus: data.user?.userStatus,
      });

      // ✅ CLEANUP
      localStorage.removeItem("pendingChallengeId");
      localStorage.removeItem("pendingEmail");
      localStorage.removeItem("pendingExpiryAt");
      localStorage.removeItem("otpCooldownStart");
      localStorage.removeItem("pendingFlow"); // ✅ ADD
      localStorage.removeItem("pendingUserData"); // ✅ ADD

      // 🔥 IMPORTANT: force reload to sync session cookie
      setTimeout(() => {
        const params = new URLSearchParams(location.search);

        let redirectPath =
          location.state?.redirectPath || params.get("redirect") || "/home";

        // 🔥 REMOVE forceLogin to prevent infinite logout loop
        if (redirectPath.includes("forceLogin=1")) {
          redirectPath = redirectPath.replace(/(\?|&)forceLogin=1/, "");
        }

        window.location.href = redirectPath;
      }, 400);
    } catch (err) {
      console.error(err);
      setError("Verification failed.");
    } finally {
      setIsVerifying(false);
    }
  };

  /*
  ========================================
  🔁 RESEND OTP
  ========================================
  */
  const handleResendOtp = async () => {
    if (isResending || resendCooldown > 0) return;

    setError("");
    setSuccess("");
    setIsResending(true);

    const email = localStorage.getItem("pendingEmail");

    if (!email) {
      setError("Session expired. Please restart login.");
      setIsResending(false);
      return;
    }

    try {
      const res = await apiFetch(`${SERVER_URL}/api/sendOTP`, {
        method: "POST",
        body: JSON.stringify({ emailAddress: email }),
      });

      if (!res) return;

      const data = await res.json();

      if (!res.ok || !data.success) {
        return setError(data.message || "Failed to resend OTP.");
      }

      setEnteredOtp("");

      localStorage.setItem("pendingChallengeId", data.challengeId);
      localStorage.setItem("pendingExpiryAt", data.expiresAt);
      localStorage.setItem("otpCooldownStart", Date.now());

      const expiryTime = new Date(data.expiresAt).getTime();
      setTimeLeft(Math.floor((expiryTime - Date.now()) / 1000));
      setIsExpired(false);

      setResendCooldown(60);
      setSuccess("New OTP sent.");

      setTimeout(() => otpRef.current?.focus(), 150);
    } catch (err) {
      console.error(err);
      setError("Could not resend OTP.");
    } finally {
      setIsResending(false);
    }
  };

  /*
  ========================================
  ⏳ COOLDOWN
  ========================================
  */
  useEffect(() => {
    if (resendCooldown <= 0) return;

    const interval = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [resendCooldown]);

  /*
  ========================================
  UI
  ========================================
  */
  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-[#061326]">
      <div className="bg-white/10 border border-white/30 backdrop-blur-lg text-white px-10 py-7 rounded-xl w-full max-w-md">
        <h2 className="text-lg font-bold text-center mb-2">QA Portal</h2>
        <p className="text-sm text-white/80 text-center mb-6">
          {`If the request is valid, an OTP will be sent to ${emailAddress}`}
          <br />
        </p>
        <p className="text-sm text-white/80 text-center mb-6">
          Enter the one-time code below
          <br />
        </p>

        <input
          ref={otpRef}
          type="text"
          maxLength={6}
          value={enteredOtp}
          onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ""))}
          className="w-full text-center text-lg tracking-[0.6em] bg-white/10 border px-3 py-3 rounded"
          placeholder="● ● ● ● ● ●"
        />

        <div className="text-center mt-3 text-sm">
          {isExpired ? (
            resendCooldown > 0 ? (
              <span>Resend in {formatTime(resendCooldown)}</span>
            ) : (
              <button onClick={handleResendOtp}>
                {isResending ? `Resending${resendDots}` : "Request new OTP"}
              </button>
            )
          ) : (
            <span className="text-yellow-300">
              Expires in {formatTime(timeLeft)}
            </span>
          )}
        </div>

        {error && <p className="text-red-400 mt-2">{error}</p>}
        {success && <p className="text-green-400 mt-2">{success}</p>}

        <button
          onClick={handleVerifyOtp}
          disabled={isExpired || isVerifying}
          className={`w-full mt-4 py-2 rounded ${
            isExpired || isVerifying
              ? "bg-gray-400 cursor-not-allowed"
              : "bg-[#0084a4]"
          }`}
        >
          {isVerifying ? "Verifying..." : "Verify OTP"}
        </button>
      </div>

      <div className="absolute bottom-2 text-xs text-white">
        © 2025 QA Portal v{APP_VERSION}
      </div>
    </div>
  );
};

export default OtpVerification;
