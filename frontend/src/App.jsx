// src/App.jsx
import React, { useEffect, useState, useCallback } from "react";
import { Routes, Route, Navigate, useLocation, Outlet } from "react-router-dom";

import "./App.css";

import ProfilePage from "./components/common/ProfilePage";
import AccessDenied from "./components/common/AccessDenied";

import Home from "./components/Routes/Home";
import QAForms from "./components/Routes/QAForms";
import FormCreator from "./components/Routes/FormCreator";
import AuditDetailsPage from "./components/Routes/AuditDetailsPage";
import Admin from "./components/Routes/Admin";

import OauthLogin from "./components/authentication/OauthLogin";
import Register from "./components/authentication/Register";
import OtpVerification from "./components/authentication/OtpVerification";

import SessionExpiredModal from "./components/common/SessionExpiredModal";
import SessionWarningModal from "./components/common/SessionWarningModal";

import useUnifiedSessionTimer from "./components/lib/useUnifiedSessionTimer";
import { SERVER_URL } from "./components/lib/constants";
import { useCsrfStore } from "./store/csrfStore";
import { getCSRFToken } from "./components/service/CSRFService";

/*
========================================
🔐 AUTH GUARD
========================================
*/
function RequireAuth({ isAuthed }) {
  const location = useLocation();

  if (isAuthed === null) {
    return (
      <div className="flex items-center justify-center h-screen">
        Checking session...
      </div>
    );
  }

  if (isAuthed === false) {
    return (
      <Navigate
        to="/OauthLogin"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  return <Outlet />;
}

/*
========================================
🔐 ROLE GUARD
========================================
*/
function RequireRole({ user, allowed }) {
  if (!user || !allowed.includes(user.userLevel)) {
    return <AccessDenied />;
  }

  return <Outlet />;
}

/*
========================================
🔁 REDIRECT IF ALREADY LOGGED IN
========================================
*/
function RedirectIfAuthenticated({ isAuthed, children }) {
  const location = useLocation();

  const from = location.state?.from || "/home";

  return isAuthed === true ? <Navigate to={from} replace /> : children;
}

/*
========================================
🚀 MAIN APP
========================================
*/

export default function App() {
  const location = useLocation();

  const [isAuthed, setIsAuthed] = useState(null);
  const [user, setUser] = useState(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const { csrfToken } = useCsrfStore();

  /*
  ========================================
  🔒 FORCE LOGOUT
  ========================================
  */
  const handleExpire = useCallback(async () => {
    try {
      await fetch(`${SERVER_URL}/api/logout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "X-CSRF-Token": csrfToken,
        },
      });
      useCsrfStore().getState().clearCsrfToken();
    } catch (e) {}

    setSessionExpired(true);
    setIsAuthed(false);
    setUser(null);
  }, []);

  /*
  ========================================
  🔍 SESSION CHECK (BASED ON CMS LOGIC)
  ========================================
  */
  /*
========================================
🔍 SESSION CHECK
========================================
*/
  useEffect(() => {
    const publicPaths = ["/", "/OauthLogin", "/Register", "/OtpVerification"];
    const isPublicPath = publicPaths.includes(location.pathname);

    // ✅ DO NOT CHECK SESSION ON PUBLIC PAGES
    // This prevents GET /api/session 401 while still logging in
    if (isPublicPath) {
      setUser(null);
      setIsAuthed(false);
      setSessionExpired(false);
      return;
    }

    const checkSession = async () => {
      try {
        const res = await fetch(`${SERVER_URL}/api/session`, {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: {
            "X-CSRF-Token": csrfToken,
          },
        });

        if (res.status === 401) {
          setUser(null);
          setIsAuthed(false);
          return;
        }

        if (!res.ok) {
          throw new Error("Session request failed");
        }

        const data = await res.json();

        if (data.success && data.user) {
          setUser(data.user);
          setIsAuthed(true);
          const csrfToken = await getCSRFToken();
          useCsrfStore.getState().setCsrfToken(csrfToken);
        } else {
          setUser(null);
          setIsAuthed(false);
        }
      } catch (err) {
        console.error("Session check failed:", err);
        setUser(null);
        setIsAuthed(false);
      }
    };

    checkSession();
  }, [location.pathname]);

  /*
  ========================================
  🔔 GLOBAL SESSION EVENT
  ========================================
  */
  useEffect(() => {
    const handler = () => handleExpire();

    window.addEventListener("session-expired", handler);
    return () => window.removeEventListener("session-expired", handler);
  }, [handleExpire]);

  /*
  ========================================
  ⏳ SESSION TIMER
  ========================================
  */
  const { showWarning, formattedTime, resetSession } = useUnifiedSessionTimer(
    isAuthed ? handleExpire : null,
  );

  /*
  ========================================
  ⏳ LOADING
  ========================================
  */
  if (isAuthed === null) {
    return (
      <div className="flex items-center justify-center h-screen">
        Loading...
      </div>
    );
  }

  /*
  ========================================
  🚀 ROUTES
  ========================================
  */
  return (
    <>
      <Routes>
        {/* PUBLIC */}
        <Route
          path="/"
          element={
            <RedirectIfAuthenticated isAuthed={isAuthed}>
              <OauthLogin />
            </RedirectIfAuthenticated>
          }
        />

        <Route
          path="/OauthLogin"
          element={
            <RedirectIfAuthenticated isAuthed={isAuthed}>
              <OauthLogin />
            </RedirectIfAuthenticated>
          }
        />

        <Route path="/Register" element={<Register />} />
        <Route path="/OtpVerification" element={<OtpVerification />} />

        {/* PROTECTED */}
        <Route element={<RequireAuth isAuthed={isAuthed} />}>
          <Route path="/home" element={<Home user={user} />} />
          <Route path="/profile" element={<ProfilePage user={user} />} />

          <Route
            path="/qa/audits/:id"
            element={<AuditDetailsPage user={user} />}
          />

          {/* QA + TL + Manager */}
          <Route
            element={
              <RequireRole
                user={user}
                allowed={["QA", "TL", "Manager", "Admin"]}
              />
            }
          >
            <Route path="/qaforms" element={<QAForms user={user} />} />
          </Route>

          {/* ADMIN */}
          <Route
            element={
              <RequireRole
                user={user}
                allowed={["Admin", "QA Admin", "Super Admin", "Manager", "TL"]}
              />
            }
          >
            <Route path="/form-creator" element={<FormCreator user={user} />} />
          </Route>
          <Route
            element={
              <RequireRole user={user} allowed={["Admin", "Super Admin"]} />
            }
          >
            <Route path="/admin" element={<Admin user={user} />} />
          </Route>
        </Route>

        {/* FALLBACK */}
        <Route path="*" element={<Navigate to="/OauthLogin" replace />} />
      </Routes>

      {/* SESSION UI */}
      <SessionExpiredModal
        show={sessionExpired}
        onLogin={() => (window.location.href = "/OauthLogin")}
      />

      <SessionWarningModal
        show={showWarning && !sessionExpired}
        timeLeft={formattedTime}
        onStayActive={resetSession}
      />
    </>
  );
}
