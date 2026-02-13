// src/components/common/Sidebar.js
import React, { useState, useEffect } from "react";
import { NavLink } from "react-router-dom";
import "./Sidebar.css";
import "../../index.css";

const Sidebar = ({ isCollapsed }) => {
  const [showLinks, setShowLinks] = useState(false);
  const [role, setRole] = useState("");

  // useEffect(() => {
  //   const storedRole = localStorage.getItem("USER_ROLE");
  //   setRole(storedRole);
  // }, []);

  useEffect(() => {
    let timer;
    if (!isCollapsed) {
      timer = setTimeout(() => setShowLinks(true), 300);
    } else {
      setShowLinks(false);
    }
    return () => clearTimeout(timer);
  }, [isCollapsed]);

  useEffect(() => {
    const storedRole = localStorage.getItem("USER_ROLE");
    setRole(storedRole);
  }, []);

  if (!role) return null; // Wait for USER_ROLE before rendering

  return (
    <nav className={`sidebar ${isCollapsed ? "collapsed" : ""}`}>
      <div className="sidebar-logo">{/* Add logo or branding */}</div>

      {!isCollapsed && showLinks && (
        <ul className="nav-links">
          <li className="nav-item text-left text-sm">
            <NavLink
              to="/home"
              className={({ isActive }) =>
                `nav-link ${isActive ? "active" : ""}`
              }
            >
              QA Audits
            </NavLink>
          </li>

          {["QA", "TL", "Admin", "Manager"].includes(role) && (
            <li className="nav-item text-left text-sm">
              <NavLink
                to="/qaforms"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                Create QA Audit
              </NavLink>
            </li>
          )}

          {["Admin"].includes(role) && (
            <li className="nav-item text-left text-sm">
              <NavLink
                to="/form-creator"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                Forms Catalog
              </NavLink>
            </li>
          )}

          {["Admin"].includes(role) && (
            <li className="nav-item text-left text-sm">
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                Admin
              </NavLink>
            </li>
          )}
        </ul>
      )}

      <div className="sidebar-footer">
        {!isCollapsed && (
          <div className="flex flex-col items-center justify-center w-full">
            <p className="font-bold text-sm text-center w-11/12">
              CMX DR Centralized QA Portal
            </p>
            <p className="text-xs mt-1 mb-1">Version 5.9.0</p>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Sidebar;
