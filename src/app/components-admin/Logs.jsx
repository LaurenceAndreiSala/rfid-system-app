"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

// ✅ Initialize Supabase
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export default function InstructorLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLogs, setTotalLogs] = useState(0);
  const logsPerPage = 10;

  const formatTime = (ts) =>
    ts ? new Date(ts).toLocaleString("en-PH", { hour12: true }) : "N/A";

  const fetchLogs = async (page = 1) => {
    setLoading(true);
    try {
      // Calculate offset for pagination
      const offset = (page - 1) * logsPerPage;

      // First, get all logs with their basic data
      const {
        data: logData,
        error: logError,
        count,
      } = await supabase
        .from("log")
        .select(
          `
          id,
          time_stamp,
          action,
          rfid_card_id,
          user_id
        `,
          { count: "exact" }
        )
        .order("time_stamp", { ascending: false })
        .range(offset, offset + logsPerPage - 1);

      if (logError) {
        console.error("Error fetching logs:", logError);
        return;
      }

      if (logData && count !== null) {
        // Calculate total pages
        const total = Math.ceil(count / logsPerPage);
        setTotalPages(total);
        setTotalLogs(count);

        // Get unique user_ids to fetch user details
        const userIds = [
          ...new Set(logData.map((log) => log.user_id).filter(Boolean)),
        ];
        const rfidIds = [
          ...new Set(logData.map((log) => log.rfid_card_id).filter(Boolean)),
        ];

        // Fetch related data in parallel
        const [usersResponse, rfidResponse] = await Promise.all([
          userIds.length > 0
            ? supabase
                .from("users")
                .select("id, first_name, last_name, role")
                .in("id", userIds)
            : Promise.resolve({ data: [], error: null }),

          rfidIds.length > 0
            ? supabase
                .from("rfid_card")
                .select("id, card_number")
                .in("id", rfidIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

        // Create lookup maps
        const usersMap = new Map();
        const rfidMap = new Map();

        if (usersResponse.data) {
          usersResponse.data.forEach((user) => {
            usersMap.set(user.id, user);
          });
        }

        if (rfidResponse.data) {
          rfidResponse.data.forEach((rfid) => {
            rfidMap.set(rfid.id, rfid);
          });
        }

        // Combine the data
        const enrichedLogs = logData
          .map((log) => {
            const user = usersMap.get(log.user_id);
            const rfid = rfidMap.get(log.rfid_card_id);

            // Filter for instructors only
            if (user && user.role === "instructor") {
              return {
                ...log,
                users: user,
                rfid_card: rfid,
              };
            }
            return null;
          })
          .filter((log) => log !== null); // Remove non-instructor logs

        setLogs(enrichedLogs);
        setCurrentPage(page);
      }
    } catch (error) {
      console.error("Fetch error:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs(1);

    // ✅ Realtime updates - simplified version
    const channel = supabase
      .channel("public:log")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "log" },
        async (payload) => {
          try {
            // Fetch the new log with all related data
            const { data: newLog, error } = await supabase
              .from("log")
              .select(
                `
                id,
                time_stamp,
                action,
                rfid_card_id,
                user_id
              `
              )
              .eq("id", payload.new.id)
              .single();

            if (error || !newLog) return;

            // Fetch related data for this specific log
            const [userResponse, rfidResponse] = await Promise.all([
              newLog.user_id
                ? supabase
                    .from("users")
                    .select("id, first_name, last_name, role")
                    .eq("id", newLog.user_id)
                    .single()
                : Promise.resolve({ data: null, error: null }),

              newLog.rfid_card_id
                ? supabase
                    .from("rfid_card")
                    .select("id, card_number")
                    .eq("id", newLog.rfid_card_id)
                    .single()
                : Promise.resolve({ data: null, error: null }),
            ]);

            const user = userResponse.data;

            // Only add if it's an instructor
            if (user && user.role === "instructor") {
              const enrichedLog = {
                ...newLog,
                users: user,
                rfid_card: rfidResponse.data,
              };

              // Update total count and refetch current page
              setTotalLogs((prev) => prev + 1);
              setTotalPages(Math.ceil((totalLogs + 1) / logsPerPage));

              // If we're on page 1, add the new log at the top
              if (currentPage === 1) {
                setLogs((prev) => {
                  const newLogs = [enrichedLog, ...prev];
                  // Keep only 10 logs on page 1
                  if (newLogs.length > logsPerPage) {
                    return newLogs.slice(0, logsPerPage);
                  }
                  return newLogs;
                });
              }
            }
          } catch (error) {
            console.error("Realtime update error:", error);
          }
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [currentPage]);

  // Handle next page
  const handleNextPage = () => {
    if (currentPage < totalPages) {
      fetchLogs(currentPage + 1);
    }
  };

  // Handle previous page
  const handlePrevPage = () => {
    if (currentPage > 1) {
      fetchLogs(currentPage - 1);
    }
  };

  // ✅ PDF Report
  const generatePDFReport = async () => {
    try {
      setLoading(true);
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Fetch all logs for the month
      const { data: logData, error: logError } = await supabase
        .from("log")
        .select(
          `
          id,
          time_stamp,
          action,
          rfid_card_id,
          user_id
        `
        )
        .gte("time_stamp", firstDay.toISOString())
        .lte("time_stamp", lastDay.toISOString())
        .order("time_stamp", { ascending: false });

      if (logError) {
        console.error("Error fetching logs for PDF:", logError);
        alert("Error generating report. Please try again.");
        return;
      }

      // Get unique IDs and fetch related data
      const userIds = [
        ...new Set(logData.map((log) => log.user_id).filter(Boolean)),
      ];
      const rfidIds = [
        ...new Set(logData.map((log) => log.rfid_card_id).filter(Boolean)),
      ];

      const [usersResponse, rfidResponse] = await Promise.all([
        userIds.length > 0
          ? supabase
              .from("users")
              .select("id, first_name, last_name, role")
              .in("id", userIds)
          : Promise.resolve({ data: [], error: null }),

        rfidIds.length > 0
          ? supabase
              .from("rfid_card")
              .select("id, card_number")
              .in("id", rfidIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      // Create lookup maps
      const usersMap = new Map();
      const rfidMap = new Map();

      if (usersResponse.data) {
        usersResponse.data.forEach((user) => {
          usersMap.set(user.id, user);
        });
      }

      if (rfidResponse.data) {
        rfidResponse.data.forEach((rfid) => {
          rfidMap.set(rfid.id, rfid);
        });
      }

      // Filter for instructor logs only
      const instructorLogs = logData.filter((log) => {
        const user = usersMap.get(log.user_id);
        return user && user.role === "instructor";
      });

      if (instructorLogs.length === 0) {
        alert("No instructor logs found for the selected period.");
        return;
      }

      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text("Instructor Activity Logs Report", 10, 15);
      doc.setFontSize(10);
      doc.text(
        `Report Period: ${firstDay.toLocaleDateString(
          "en-PH"
        )} - ${lastDay.toLocaleDateString("en-PH")}`,
        10,
        22
      );
      doc.text(`Generated: ${new Date().toLocaleString("en-PH")}`, 10, 28);
      doc.text(`Total Logs: ${instructorLogs.length}`, 10, 34);

      const rows = instructorLogs.map((log) => {
        const user = usersMap.get(log.user_id);
        const rfid = rfidMap.get(log.rfid_card_id);

        return [
          formatTime(log.time_stamp),
          user ? `${user.first_name} ${user.last_name}` : "Unknown",
          rfid ? rfid.card_number : "N/A",
          log.action || "N/A",
        ];
      });

      autoTable(doc, {
        head: [["Log Timestamp", "Instructor", "RFID", "Action"]],
        body: rows,
        startY: 40,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [107, 33, 168], textColor: 255 },
        columnStyles: {
          0: { cellWidth: 40 },
          1: { cellWidth: 40 },
          2: { cellWidth: 30 },
          3: { cellWidth: 30 },
        },
      });

      doc.save(
        `Instructor_Activity_Logs_${
          now.getMonth() + 1
        }_${now.getFullYear()}.pdf`
      );
    } catch (error) {
      console.error("PDF generation error:", error);
      alert("Error generating PDF report.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 min-h-screen bg-gradient-to-br from-purple-50 via-purple-100 to-purple-200">
      <div className="max-w-7xl mx-auto bg-white p-6 rounded-2xl shadow-lg border border-[#6b21a8]">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#6b21a8]">
              Instructor Activity Logs
            </h1>
            <p className="text-gray-600 mt-1">
              Real-time tracking of instructor RFID scans and activities
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => fetchLogs(1)}
              className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700 transition flex items-center gap-2"
            >
              🔄 Refresh
            </button>
            <button
              onClick={generatePDFReport}
              disabled={loading}
              className="px-4 py-2 bg-[#6b21a8] text-white rounded hover:bg-[#581ca0] transition flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
                  Generating...
                </>
              ) : (
                "📄 Generate Report"
              )}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-10">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#6b21a8] mx-auto"></div>
            <p className="mt-4 text-gray-600">Loading logs...</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-[#6b21a8] text-sm">
              <thead className="bg-[#6b21a8] text-white">
                <tr>
                  <th className="p-3 border border-white/20">Timestamp</th>
                  <th className="p-3 border border-white/20">Instructor</th>
                  <th className="p-3 border border-white/20">RFID Card</th>
                  <th className="p-3 border border-white/20">Action</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan="4"
                      className="text-center p-6 text-gray-500 italic"
                    >
                      No instructor logs found
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr
                      key={log.id}
                      className="hover:bg-purple-50 transition-colors"
                    >
                      <td className="p-3 border border-gray-200 text-gray-800">
                        <div className="font-medium">
                          {formatTime(log.time_stamp)}
                        </div>
                      </td>
                      <td className="p-3 border border-gray-200">
                        {log.users ? (
                          <>
                            <div className="font-medium text-gray-800">
                              {log.users.first_name} {log.users.last_name}
                            </div>
                            <div className="text-xs text-gray-500"></div>
                          </>
                        ) : (
                          <div className="text-gray-500">Unknown User</div>
                        )}
                      </td>
                      <td className="p-3 border border-gray-200">
                        {log.rfid_card ? (
                          <>
                            <div className="font-mono text-gray-700">
                              {log.rfid_card.card_number}
                            </div>
                            <div className="text-xs text-gray-500"></div>
                          </>
                        ) : (
                          <div className="text-gray-500">N/A</div>
                        )}
                      </td>
                      <td className="p-3 border border-gray-200">
                        <span
                          className={`px-2 py-1 rounded text-xs font-semibold ${
                            log.action === "scan"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-gray-100 text-gray-800"
                          }`}
                        >
                          {log.action || "Unknown"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* Pagination Controls */}
            <div className="mt-4 flex flex-col sm:flex-row justify-between items-center gap-4">
              <div className="text-sm text-gray-600">
                Showing {(currentPage - 1) * logsPerPage + 1} to{" "}
                {Math.min(currentPage * logsPerPage, totalLogs)} of {totalLogs}{" "}
                logs
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrevPage}
                  disabled={currentPage === 1 || loading}
                  className={`px-3 py-1 rounded flex items-center gap-1 ${
                    currentPage === 1 || loading
                      ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  ← Previous
                </button>

                <div className="flex items-center gap-1">
                  <span className="px-3 py-1 bg-[#6b21a8] text-white rounded">
                    {currentPage}
                  </span>
                  <span className="text-gray-600">of {totalPages}</span>
                </div>

                <button
                  onClick={handleNextPage}
                  disabled={currentPage === totalPages || loading}
                  className={`px-3 py-1 rounded flex items-center gap-1 ${
                    currentPage === totalPages || loading
                      ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Next →
                </button>
              </div>

              <div className="text-xs text-gray-500">
                {logs.length > 0
                  ? "Logs update in real-time when new entries are added"
                  : ""}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
