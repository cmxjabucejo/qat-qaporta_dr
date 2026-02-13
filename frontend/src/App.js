// src/App.jsx
import React from "react";
import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";

import "./App.css";
import ProfilePage from "./components/common/ProfilePage";
import UserService from "./components/service/UserService";
import AccessDenied from "./components/common/AccessDenied";
import NavigationButtons from "./components/common/NavigationButtons";
import Home from "./components/Routes/Home";
import QAForms from "./components/Routes/QAForms";
import FormCreator from "./components/Routes/FormCreator";
import TrainingPage from "./components/Routes/TrainingPage";
import AuditDetailsPage from "./components/Routes/AuditDetailsPage";
import RequireAuth from "./components/common/RequireAuth";
import Admin from "./components/Routes/Admin";
import OauthLogin from "./components/authentication/OauthLogin";
import Register from "./components/authentication/Register";
import OtpVerification from "./components/authentication/OtpVerification";

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAuthenticated = UserService.isAuthenticated();

  return (
    <div className="flex flex-col min-h-screen bg-gray-100">
      <div className="flex-grow">
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<OauthLogin />} />
          <Route path="/OauthLogin" element={<OauthLogin />} />
          <Route path="/Register" element={<Register />} />
          <Route path="/OtpVerification" element={<OtpVerification />} />

          {/* Authenticated Routes */}
          <Route
            path="/profile"
            element={
              isAuthenticated ? (
                <ProfilePage />
              ) : (
                <Navigate to="/OauthLogin" replace />
              )
            }
          />
          {/* <Route
            path="/navigation-buttons"
            element={
              isAuthenticated ? (
                <NavigationButtons />
              ) : (
                <Navigate to="/OauthLogin" replace />
              )
            }
          /> */}

          <Route
            path="/home"
            element={
              isAuthenticated ? <Home /> : <Navigate to="/OauthLogin" replace />
            }
          />

          <Route
            path="/qa/audits/:id"
            element={
              <RequireAuth>
                <AuditDetailsPage />
              </RequireAuth>
            }
          />

          <Route
            path="/qaforms"
            element={
              isAuthenticated &&
              UserService.hasRole(["QA", "TL", "Admin", "Manager"]) ? (
                <QAForms />
              ) : (
                <AccessDenied />
              )
            }
          />

          <Route
            path="/form-creator"
            element={
              isAuthenticated && UserService.hasRole(["Admin"]) ? (
                <FormCreator />
              ) : (
                <AccessDenied />
              )
            }
          />

          <Route
            path="/admin"
            element={
              isAuthenticated && UserService.hasRole(["Admin"]) ? (
                <Admin />
              ) : (
                <AccessDenied />
              )
            }
          />

          {/* <Route
            path="/training"
            element={
              isAuthenticated && UserService.hasRole(["Admin", "Manager"]) ? (
                <TrainingPage />
              ) : (
                <AccessDenied />
              )
            }
          /> */}
        </Routes>
      </div>
    </div>
  );
}

export default App;
