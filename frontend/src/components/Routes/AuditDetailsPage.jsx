import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import axios from "axios";
import Header from "../common/Header.jsx";
import Footer from "../common/Footer.jsx";
import Sidebar from "../common/Sidebar.jsx";
import { SERVER_URL } from "../lib/constants.js";
import UserService from "../service/UserService";
import { apiFetch } from "../lib/apiFetch.js";

const fallbackScale = { GREEN_MIN: 85, YELLOW_MIN: 80, RED_MAX: 70 };

const scoreClass = (score, scale) => {
  const g = Number(scale?.GREEN_MIN ?? fallbackScale.GREEN_MIN);
  const y = Number(scale?.YELLOW_MIN ?? fallbackScale.YELLOW_MIN);
  const r = Number(scale?.RED_MAX ?? fallbackScale.RED_MAX);

  if (Number.isFinite(score) === false) return "text-gray-700";
  if (score >= g) return "text-green-700";
  if (score <= r) return "text-red-600";
  if (score >= y && score < g) return "text-yellow-600";
  return "text-gray-700";
};

const parseFormDetails = (details = {}) => {
  // Create lookup: Qnnn => { QUESTION, PTS_DEDUCTIBLE }
  const map = {};
  Object.entries(details).forEach(([k, v]) => {
    const m = k.match(/^Q(\d{3})_(QUESTION|PTS_DEDUCTIBLE)$/);
    if (!m) return;
    const qid = `Q${m[1]}`;
    map[qid] = map[qid] || {};
    map[qid][m[2]] = v;
  });
  return map;
};

const AuditDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [userName, setUserName] = useState(localStorage.getItem("name") || "");
  const [userid, setUserId] = useState(localStorage.getItem("userid") || "");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [loading, setLoading] = useState(true);
  const [audit, setAudit] = useState(null);
  const [formHeader, setFormHeader] = useState(null);
  const [formDetails, setFormDetails] = useState(null);
  const [error, setError] = useState("");

  const [auditDetails, setAuditDetails] = useState(null);
  const [signedMediaUrl, setSignedMediaUrl] = useState("");
  const [showImageZoom, setShowImageZoom] = useState(false);

  const forceLogin =
    new URLSearchParams(location.search).get("forceLogin") === "1";

  /*
  ========================================
  🔐 FORCE LOGIN FOR DIRECT AUDIT LINKS
  ========================================
  */
  useEffect(() => {
    if (!forceLogin) return;

    const enforceLogin = async () => {
      try {
        await UserService.logout();
      } catch (err) {
        console.error("Force logout failed:", err);
      }

      navigate("/OauthLogin", {
        replace: true,
        state: {
          from: location.pathname + location.search,
        },
      });
    };

    enforceLogin();
  }, [forceLogin, location.pathname, location.search, navigate]);

  /*
  ========================================
  📦 LOAD AUDIT DATA
  ========================================
  */
  useEffect(() => {
    if (forceLogin) return; // ✅ IMPORTANT: prevents audit from loading

    let alive = true;

    const load = async () => {
      try {
        setLoading(true);
        setError("");

        const auditRes = await apiFetch(
          `${SERVER_URL}/api/audit_by_id/${encodeURIComponent(id)}`,
        );

        if (!auditRes) return;

        const auditData = await auditRes.json();

        if (!auditRes.ok) {
          throw new Error(auditData?.message || "Failed to fetch audit");
        }

        if (!alive) return;
        setAudit(auditData);

        if (auditData?.MEDIA_S3_KEY) {
          try {
            const mediaRes = await apiFetch(
              `${SERVER_URL}/api/media/${encodeURIComponent(
                auditData.MEDIA_S3_KEY,
              )}`,
            );

            if (!mediaRes) return;

            const mediaData = await mediaRes.json();

            if (mediaRes.ok) {
              setSignedMediaUrl(mediaData?.url || "");
            }
          } catch (err) {
            console.error("❌ Failed to fetch media:", err);
            setSignedMediaUrl("");
          }
        }

        if (auditData?.QA_FORM_NAME) {
          const formRes = await apiFetch(
            `${SERVER_URL}/api/qa_form_by_name/${encodeURIComponent(
              auditData.QA_FORM_NAME,
            )}`,
          );

          if (!formRes) return;

          const formData = await formRes.json();

          if (!formRes.ok) {
            throw new Error(formData?.message || "Failed to fetch form");
          }

          if (!alive) return;

          setFormHeader(formData?.header || {});
          setFormDetails(formData?.details || {});
        }
      } catch (err) {
        console.error("❌ Failed to load audit:", err);
        setError(
          err?.message ||
            "Failed to load audit. It may not exist or you have no access.",
        );
      } finally {
        if (alive) setLoading(false);
      }
    };

    load();

    return () => {
      alive = false;
    };
  }, [id, forceLogin]);

  const qLookup = useMemo(
    () => parseFormDetails(formDetails || {}),
    [formDetails],
  );

  // Build table rows from any Qxxx fields present in audit
  const questionRows = useMemo(() => {
    if (!audit) return [];
    const rows = [];
    Object.keys(audit)
      .filter((k) => /^Q\d{3}_RESULT$/.test(k))
      .sort() // Q001, Q002, ...
      .forEach((resKey) => {
        const qid = resKey.slice(0, 4); // "Q001"
        const result = audit[resKey];
        const credit = audit[`${qid}_PTS_DEDUCTIBLE`]; // per your save payload
        const meta = qLookup[qid] || {};
        rows.push({
          qid,
          question: (meta.QUESTION || "").replace(/^C\d{3}(?:_ZTP)? -\s*/, ""),
          result: result || "—",
          possible: meta.PTS_DEDUCTIBLE ?? "—",
          credit: credit ?? "—",
        });
      });
    return rows;
  }, [audit, qLookup]);

  const thresholds = {
    GREEN_MIN: formHeader?.GREEN_MIN ?? fallbackScale.GREEN_MIN,
    YELLOW_MIN: formHeader?.YELLOW_MIN ?? fallbackScale.YELLOW_MIN,
    RED_MAX: formHeader?.RED_MAX ?? fallbackScale.RED_MAX,
  };

  const ztpFlags = useMemo(() => {
    if (!audit) return 0;
    // count any *ZTP* result that equals "Flagged"
    return Object.entries(audit).filter(
      ([k, v]) => /^Q\d{3}_RESULT$/.test(k) && String(v) === "Flagged",
    ).length;
  }, [audit]);

  if (loading) {
    return (
      <div className="flex flex-col h-screen bg-gray-100">
        <Header userName={userName} userid={userid} pageTitle="Audit Details" />
        <div className="flex-1 flex items-center justify-center text-gray-600">
          Loading...
        </div>
        <Footer />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col h-screen bg-gray-100">
        <Header userName={userName} userid={userid} pageTitle="Audit Details" />
        <div className="flex-1 flex flex-col items-center justify-center">
          <p className="text-red-600 mb-4">{error}</p>
          <button
            className="px-4 py-2 bg-blue-600 text-white rounded"
            onClick={() => navigate(-1)}
          >
            Go Back
          </button>
        </div>
        <Footer />
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="flex flex-col h-screen bg-gray-100">
        <Header userName={userName} userid={userid} pageTitle="Audit Details" />
        <div className="flex-1 flex items-center justify-center text-gray-600">
          Audit not found.
        </div>
        <Footer />
      </div>
    );
  }

  const score = Number(audit.QA_SCORE ?? 0);
  const pointsLine =
    Number.isFinite(audit.POINTS_ATTAINED) &&
    Number.isFinite(audit.POINTS_POSSIBLE)
      ? `(${audit.POINTS_ATTAINED}/${audit.POINTS_POSSIBLE})`
      : "";

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header userName={userName} userid={userid} pageTitle="Audit Details" />
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="relative h-full">
          {/* <Sidebar isCollapsed={isSidebarCollapsed} /> */}
          <button
            className="absolute top-1/2 right-[-8px] bg-gray-800 text-white p-2 rounded transform -translate-y-1/2 mr-2"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          >
            {isSidebarCollapsed ? "❯" : "❮"}
          </button>
        </div>

        {/* Main */}
        <div className="flex-1 p-4 overflow-auto">
          <div className="bg-white p-5 rounded shadow">
            <div className="flex items-center justify-between mb-4">
              <h1 className="text-xl font-semibold">
                {audit.QA_FORM_NAME || "QA Audit"}
              </h1>
            </div>

            {/* Header info */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-y-2 gap-x-12 text-sm mb-6">
              <div>
                <strong>Account:</strong> {audit.ACCOUNT || "—"}
              </div>
              <div>
                <strong>LOB:</strong> {audit.LOB || "—"}
              </div>
              <div>
                <strong>Task:</strong> {audit.TASK || "—"}
              </div>
              <div>
                <strong>Evaluation Date:</strong>{" "}
                {audit.EVALUATION_DATE
                  ? new Date(audit.EVALUATION_DATE).toLocaleString()
                  : "—"}
              </div>
              <div>
                <strong>Agent:</strong> {audit.AGENT_NAME} [{audit.AGENT_ID}]
              </div>
              <div>
                <strong>Supervisor:</strong> {audit.SUPERVISOR_NAME || "—"}{" "}
                {audit.SUPERVISOR_ID ? `[${audit.SUPERVISOR_ID}]` : ""}
              </div>
              <div>
                <strong>Evaluator:</strong> {audit.EVALUATOR_NAME || "—"}
              </div>
              <div>
                <strong>Evaluation Type:</strong> {audit.EVALUATION_TYPE || "—"}
              </div>

              {/* Score */}
              <div className="md:col-span-2 mt-2">
                <strong>QA Score:</strong>{" "}
                <span
                  className={`font-bold text-xl ml-2 ${scoreClass(
                    score,
                    formHeader,
                  )}`}
                >
                  {Number.isFinite(score) ? `${score.toFixed(2)}%` : "—"}
                </span>{" "}
                <span className="text-gray-600 text-sm">{pointsLine}</span>
                {ztpFlags > 0 && (
                  <span className="ml-3 text-red-600 font-semibold">
                    {ztpFlags} flag{ztpFlags > 1 ? "s" : ""} detected
                  </span>
                )}
              </div>

              {/* Scale */}
              <div className="md:col-span-2 text-sm text-gray-700 mt-1">
                <strong>Score Scale:</strong>{" "}
                <span className="text-green-700 font-semibold">
                  Green ≥ {thresholds.GREEN_MIN}%
                </span>
                ,{" "}
                <span className="text-yellow-600 font-semibold">
                  Yellow {thresholds.YELLOW_MIN}%–&lt;{thresholds.GREEN_MIN}%
                </span>
                ,{" "}
                <span className="text-red-600 font-semibold">
                  Red ≤ {thresholds.RED_MAX}%
                </span>
              </div>
            </div>

            {/* Comments */}
            {audit.COMMENTS && (
              <div className="mb-6">
                <div className="font-semibold mb-1">Comments:</div>
                <div className="p-3 rounded border bg-gray-50 whitespace-pre-wrap break-words">
                  {audit.COMMENTS}
                </div>
              </div>
            )}

            {/* Uploaded Media Section */}
            {signedMediaUrl ? (
              <div style={{ marginTop: "1.5rem", marginBottom: "1.5rem" }}>
                <label
                  style={{
                    fontWeight: "bold",
                    display: "block",
                    marginBottom: "0.5rem",
                  }}
                >
                  Uploaded Media:
                </label>

                {audit?.MEDIA_FILE_TYPE?.startsWith("audio/") ? (
                  <audio
                    controls
                    style={{ width: "100%", marginTop: "10px" }}
                    src={signedMediaUrl}
                  >
                    Your browser does not support the audio tag.
                  </audio>
                ) : audit?.MEDIA_FILE_TYPE?.startsWith("video/") ? (
                  <video
                    controls
                    style={{
                      width: "100%",
                      maxHeight: "400px",
                      marginTop: "10px",
                      borderRadius: "6px",
                    }}
                    src={signedMediaUrl}
                  >
                    Your browser does not support the video tag.
                  </video>
                ) : (
                  <div style={{ marginTop: "10px" }}>
                    <a
                      href={signedMediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 underline text-sm"
                    >
                      View Uploaded File
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  marginTop: "1.5rem",
                  padding: "12px",
                  border: "1px dashed #ccc",
                  borderRadius: "6px",
                  color: "#999",
                  textAlign: "center",
                }}
              >
                No media uploaded for this audit.
              </div>
            )}

            {/* Question table */}
            <div className="overflow-x-auto">
              {(() => {
                const visibleRows = questionRows.filter((r) => {
                  const val = String(r.result ?? "").trim();
                  return val && val !== "—" && val !== "N/A";
                });

                return (
                  <table className="w-full border border-gray-300 text-sm">
                    <thead>
                      <tr className="bg-blue-900 text-white">
                        <th className="text-left px-4 py-2 w-[60%]">
                          Line Item
                        </th>
                        <th className="text-center px-4 py-2">Result</th>
                        <th className="text-center px-4 py-2">Credit</th>
                        <th className="text-center px-4 py-2">Possible</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.length ? (
                        visibleRows.map((row) => (
                          <tr
                            key={row.qid}
                            className="border-t border-gray-200"
                          >
                            <td className="px-4 py-2 break-words">
                              {row.question || row.qid}
                            </td>
                            <td className="text-center px-4 py-2">
                              {row.result}
                            </td>
                            <td className="text-center px-4 py-2">
                              {row.credit}
                            </td>
                            <td className="text-center px-4 py-2">
                              {row.possible}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan={4}
                            className="text-center text-gray-500 py-3"
                          >
                            No itemized results available.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default AuditDetailsPage;
