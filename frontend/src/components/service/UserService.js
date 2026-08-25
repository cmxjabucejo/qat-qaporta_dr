// src/service/UserService.js
import { useCsrfStore } from "../../store/csrfStore";
import { SERVER_URL } from "../lib/constants";

/*
========================================
🎯 ROLE CONSTANTS (DR VERSION)
========================================
*/
export const USER_ROLES = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  QA: "QA",
  TL: "TL",
  AGENT: "Agent",
  USER: "User",
};

class UserService {
  static BASE_URL = SERVER_URL;

  /*
  ========================================
  🔐 AUTH CHECK (SESSION-BASED ONLY)
  ========================================
  */
  static isAuthenticated() {
    const user = this.getCurrentUser();
    return !!user?.userId; // or email, empId, etc.
  }

  /*
  ========================================
  🟡 PENDING USER (OTP FLOW)
  ========================================
  */
  static setPendingUser(user) {
    if (user) {
      localStorage.setItem("pendingUser", JSON.stringify(user));
    }
  }

  static getPendingUser() {
    const raw = localStorage.getItem("pendingUser");
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  static clearPendingUser() {
    localStorage.removeItem("pendingUser");
    localStorage.removeItem("pendingChallengeId");
    localStorage.removeItem("pendingEmail");
    localStorage.removeItem("pendingExpiryAt");
  }

  /*
  ========================================
  🔓 LOGIN (STORE USER UI DATA)
  ========================================
  */
  static loginUser({
    empId,
    userId,
    email,
    firstname = "",
    lastname = "",
    userLevel = "",
    userStatus = "",
  }) {
    const finalId = userId || (email ? `manual_${email}` : undefined);

    localStorage.setItem("empId", empId || "");
    localStorage.setItem("userId", finalId || "");
    localStorage.setItem("userEmail", email || "");
    localStorage.setItem("userFirstname", firstname || "");
    localStorage.setItem("userLastname", lastname || "");

    localStorage.setItem("user_access_level", userLevel || "");
    localStorage.setItem("user_status", userStatus || "");

    this.clearPendingUser();

    return finalId;
  }

  /*
  ========================================
  👤 GET CURRENT USER (UI ONLY)
  ========================================
  */
  static getCurrentUser() {
    return {
      empId: localStorage.getItem("empId"),
      userId: localStorage.getItem("userId"),
      email: localStorage.getItem("userEmail"),
      firstname: localStorage.getItem("userFirstname"),
      lastname: localStorage.getItem("userLastname"),
      user_access_level: localStorage.getItem("user_access_level") || "",
      user_status: localStorage.getItem("user_status") || "",
    };
  }

  /*
========================================
🚪 LOGOUT (SESSION + CLIENT CLEANUP)
========================================
*/
  static async logout() {
    try {
      const res = await fetch(`${this.BASE_URL}/api/logout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "X-CSRF-Token": useCsrfStore.getState().csrfToken,
        },
      });

      // Optional debug
      if (!res.ok) {
        console.warn("Logout API responded with non-OK status:", res.status);
      }
    } catch (err) {
      console.error("❌ Logout API failed:", err);
    } finally {
      // 🔥 ALWAYS clear client state even if API fails
      localStorage.removeItem("empId");
      localStorage.removeItem("userId");
      localStorage.removeItem("userEmail");
      localStorage.removeItem("userFirstname");
      localStorage.removeItem("userLastname");
      localStorage.removeItem("user_access_level");
      localStorage.removeItem("user_status");
      localStorage.clear();

      this.clearPendingUser();
    }
  }

  /*
  ========================================
  🔐 ROLE HELPERS (DR VERSION)
  ========================================
  */

  static getRole() {
    return localStorage.getItem("user_access_level") || "";
  }

  static hasRole(allowedRoles = []) {
    const role = this.getRole();
    return allowedRoles.includes(role);
  }

  /*
  ========================================
  🎯 ROLE GROUP HELPERS (UPDATED)
  ========================================
  */

  // QA-level access
  static isQAGroup() {
    const role = this.getRole();
    return [
      USER_ROLES.QA,
      USER_ROLES.TL,
      USER_ROLES.MANAGER,
      USER_ROLES.ADMIN,
    ].includes(role);
  }

  // Admin-level access
  static isAdmin() {
    const role = this.getRole();
    return role === USER_ROLES.ADMIN;
  }

  // Manager+
  static isManagerUp() {
    const role = this.getRole();
    return [USER_ROLES.MANAGER, USER_ROLES.ADMIN].includes(role);
  }

  // Agent only
  static isAgent() {
    const role = this.getRole();
    return role === USER_ROLES.AGENT;
  }
}

export default UserService;
