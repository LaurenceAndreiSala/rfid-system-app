"use client";
import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import {
  FaTrash,
  FaChevronLeft,
  FaChevronRight,
  FaCheckCircle,
  FaTimes,
} from "react-icons/fa";

const InstructorAttendanceView = () => {
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [timeFilter, setTimeFilter] = useState("all");
  const [generatingReport, setGeneratingReport] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [recordsPerPage] = useState(10);
  const [totalPages, setTotalPages] = useState(1);

  // Delete modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Success modal state
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  // Fetch all attendance logs from the database
  useEffect(() => {
    fetchAttendanceLogs();
  }, []);

  // Update total pages when filtered attendance changes
  useEffect(() => {
    const filtered = filterAttendanceByTime();
    const searchFiltered = filterAttendanceBySearch(filtered);
    const total = searchFiltered.length;
    const totalPages = Math.ceil(total / recordsPerPage);
    setTotalPages(totalPages > 0 ? totalPages : 1);

    // Reset to page 1 if current page exceeds total pages
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [attendance, timeFilter, searchTerm]);

  // Auto close success modal after 3 seconds
  useEffect(() => {
    if (isSuccessModalOpen) {
      const timer = setTimeout(() => {
        setIsSuccessModalOpen(false);
      }, 3000);

      return () => clearTimeout(timer);
    }
  }, [isSuccessModalOpen]);

  const fetchAttendanceLogs = async () => {
    try {
      setLoading(true);

      // Fetch logs data with user information
      const { data: logs, error: logsError } = await supabase
        .from("log")
        .select(
          `
          *,
          rfid_card (
            card_number,
            users_id
          ),
          users!log_user_id_fkey (
            id,
            first_name,
            last_name,
            email,
            role
          )
        `,
        )
        .order("time_stamp", { ascending: false });

      if (logsError) {
        throw logsError;
      }

      // Get all log IDs first
      const logIds = logs.map((log) => log.id);

      // Fetch schedules where log_id matches any of our log IDs
      const { data: schedules, error: schedulesError } = await supabase
        .from("schedule")
        .select("*")
        .in("log_id", logIds)
        .order("start_time", { ascending: true });

      if (schedulesError) {
        throw schedulesError;
      }

      // Also fetch all schedules for instructors to have fallback data
      const { data: allSchedules, error: allSchedulesError } = await supabase
        .from("schedule")
        .select("*")
        .order("start_time", { ascending: true });

      if (allSchedulesError) {
        console.error("Error fetching all schedules:", allSchedulesError);
      }

      // Process logs and combine with schedule data
      const processedLogs = await processLogs(
        logs,
        schedules,
        allSchedules || [],
      );
      setAttendance(processedLogs);
    } catch (err) {
      console.error("Error fetching attendance logs:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const processLogs = async (logs, schedules, allSchedules) => {
    // Create maps for schedule lookup
    const scheduleByLogIdMap = {};

    // Map schedules by log_id for direct lookup
    schedules.forEach((schedule) => {
      if (schedule.log_id) {
        scheduleByLogIdMap[schedule.log_id] = schedule;
      }
    });

    // Group logs by user and date
    const groupedByUserDate = {};

    logs.forEach((log) => {
      if (!log.users) return;

      const date = new Date(log.time_stamp).toISOString().split("T")[0];
      const userId = log.user_id;
      const key = `${userId}_${date}`;

      if (!groupedByUserDate[key]) {
        groupedByUserDate[key] = {
          user_id: userId,
          date: date,
          logs: [],
          user: log.users,
        };
      }

      groupedByUserDate[key].logs.push(log);
    });

    // Process each group to find time-in/time-out pairs
    const processed = [];

    for (const key in groupedByUserDate) {
      const group = groupedByUserDate[key];
      const userLogs = group.logs.sort(
        (a, b) => new Date(a.time_stamp) - new Date(b.time_stamp),
      );

      // Find time-in and time-out pairs
      const timeIns = userLogs.filter((log) => log.action === "time-in");
      const timeOuts = userLogs.filter((log) => log.action === "time-out");

      // For each time-in, try to find a matching time-out
      timeIns.forEach((timeInLog, index) => {
        const timeOutLog = timeOuts[index] || null;

        // Get schedule information from scheduleByLogIdMap
        let scheduleInfo = scheduleByLogIdMap[timeInLog.id] || {};

        // If no direct schedule found, try to match by instructor and time
        if (!scheduleInfo.id && timeInLog.user_id) {
          const logDate = new Date(timeInLog.time_stamp);
          const dayOfWeek = logDate.toLocaleDateString("en-US", {
            weekday: "long",
          });
          const timeOnly = logDate.toTimeString().split(" ")[0].substring(0, 5);

          // Try to find schedule for this instructor on this day around this time
          const potentialSchedules = allSchedules.filter(
            (schedule) =>
              schedule.instructor_id === timeInLog.user_id &&
              schedule.day_of_week === dayOfWeek,
          );

          if (potentialSchedules.length > 0) {
            // Find schedule with closest start time
            scheduleInfo = potentialSchedules.reduce((closest, current) => {
              const currentTime = current.start_time;
              const currentDiff = Math.abs(
                new Date(`2000-01-01T${currentTime}`) -
                  new Date(`2000-01-01T${timeOnly}:00`),
              );
              const closestDiff = closest
                ? Math.abs(
                    new Date(`2000-01-01T${closest.start_time}`) -
                      new Date(`2000-01-01T${timeOnly}:00`),
                  )
                : Infinity;

              return currentDiff < closestDiff ? current : closest;
            });
          }
        }

        // Extract schedule data with fallbacks
        const subject = scheduleInfo.subject || "N/A";
        const room = scheduleInfo.room || "N/A";
        const noOfStudents = scheduleInfo.no_of_students || 0;
        const startTime = scheduleInfo.start_time || null;
        const endTime = scheduleInfo.end_time || null;
        const dayOfWeek =
          scheduleInfo.day_of_week ||
          new Date(timeInLog.time_stamp).toLocaleDateString("en-US", {
            weekday: "long",
          });

        // Get purpose from log or metadata or default
        let purpose = "General";
        if (timeInLog.purpose) {
          purpose = timeInLog.purpose;
        } else if (timeInLog.metadata && timeInLog.metadata.purpose) {
          purpose = timeInLog.metadata.purpose;
        }

        // Calculate time-in remarks
        let timeInRemarks = "";
        let timeOutRemarks = "";

        // Calculate time-in remarks with Early in, On time, or Late
        if (startTime && timeInLog) {
          const scheduledStart = new Date(`2000-01-01T${startTime}`);
          const actualStart = new Date(timeInLog.time_stamp);
          const scheduledStartTime = new Date(actualStart);
          scheduledStartTime.setHours(
            scheduledStart.getHours(),
            scheduledStart.getMinutes(),
            scheduledStart.getSeconds(),
          );

          const diffMinutes = (actualStart - scheduledStartTime) / (1000 * 60);

          if (diffMinutes < -10) {
            // Early in by more than 10 minutes
            timeInRemarks = `Early in (${Math.round(
              Math.abs(diffMinutes),
            )} mins)`;
          } else if (diffMinutes >= -10 && diffMinutes <= 10) {
            // Within 10 minutes of scheduled time (early by less than 10 mins or late by less than 10 mins)
            timeInRemarks = "On time";
          } else {
            // Late by more than 10 minutes
            timeInRemarks = `Late (${Math.round(diffMinutes)} mins)`;
          }
        } else {
          timeInRemarks = "On time";
        }

        // Calculate time-out remarks
        if (timeOutLog) {
          if (endTime) {
            const scheduledEnd = new Date(`2000-01-01T${endTime}`);
            const actualEnd = new Date(timeOutLog.time_stamp);
            const scheduledEndTime = new Date(actualEnd);
            scheduledEndTime.setHours(
              scheduledEnd.getHours(),
              scheduledEnd.getMinutes(),
              scheduledEnd.getSeconds(),
            );

            const earlyMinutes = (scheduledEndTime - actualEnd) / (1000 * 60);

            if (earlyMinutes > 0) {
              timeOutRemarks = `Early leave (${Math.round(earlyMinutes)} mins)`;
            } else {
              timeOutRemarks = "Leave";
            }
          } else {
            timeOutRemarks = "Leave";
          }
        } else {
          // No time-out recorded
          timeOutRemarks = "No time-out";
        }

        // Check if time-in matches the scheduled day
        if (scheduleInfo.day_of_week && timeInLog.time_stamp) {
          const logDay = new Date(timeInLog.time_stamp).toLocaleDateString(
            "en-US",
            { weekday: "long" },
          );
          if (logDay !== scheduleInfo.day_of_week) {
            timeInRemarks = "Wrong day";
          }
        }

        processed.push({
          id: timeInLog.id,
          date: group.date,
          instructor: `${group.user?.first_name || "Unknown"} ${
            group.user?.last_name || ""
          }`,
          instructorEmail: group.user?.email || "N/A",
          subjectCode: subject,
          purpose: purpose.charAt(0).toUpperCase() + purpose.slice(1),
          time_in: timeInLog.time_stamp,
          time_out: timeOutLog?.time_stamp || null,
          time_in_remarks: timeInRemarks,
          time_out_remarks: timeOutRemarks,
          numberOfStudents: noOfStudents,
          scheduledStart: startTime,
          scheduledEnd: endTime,
          room: room,
          dayOfWeek: dayOfWeek,
          cardNumber: timeInLog.rfid_card?.card_number || "N/A",
          action: timeInLog.action,
          schedule_id: scheduleInfo.id,
          metadata: timeInLog.metadata,
          issue_at: timeInLog.issue_at,
          consent: timeInLog.consent,
          log_type: timeInLog.action,
        });
      });

      // Handle any time-outs without matching time-ins
      if (timeIns.length === 0 && timeOuts.length > 0) {
        timeOuts.forEach((timeOutLog) => {
          // Get schedule information from scheduleByLogIdMap
          let scheduleInfo = scheduleByLogIdMap[timeOutLog.id] || {};

          // If no direct schedule found, try to match by instructor and time
          if (!scheduleInfo.id && timeOutLog.user_id) {
            const logDate = new Date(timeOutLog.time_stamp);
            const dayOfWeek = logDate.toLocaleDateString("en-US", {
              weekday: "long",
            });
            const timeOnly = logDate
              .toTimeString()
              .split(" ")[0]
              .substring(0, 5);

            // Try to find schedule for this instructor on this day around this time
            const potentialSchedules = allSchedules.filter(
              (schedule) =>
                schedule.instructor_id === timeOutLog.user_id &&
                schedule.day_of_week === dayOfWeek,
            );

            if (potentialSchedules.length > 0) {
              // Find schedule with closest end time
              scheduleInfo = potentialSchedules.reduce((closest, current) => {
                const currentTime = current.end_time;
                const currentDiff = Math.abs(
                  new Date(`2000-01-01T${currentTime}`) -
                    new Date(`2000-01-01T${timeOnly}:00`),
                );
                const closestDiff = closest
                  ? Math.abs(
                      new Date(`2000-01-01T${closest.end_time}`) -
                        new Date(`2000-01-01T${timeOnly}:00`),
                    )
                  : Infinity;

                return currentDiff < closestDiff ? current : closest;
              });
            }
          }

          // Extract schedule data with fallbacks
          const subject = scheduleInfo.subject || "N/A";
          const room = scheduleInfo.room || "N/A";
          const noOfStudents = scheduleInfo.no_of_students || 0;
          const startTime = scheduleInfo.start_time || null;
          const endTime = scheduleInfo.end_time || null;
          const dayOfWeek =
            scheduleInfo.day_of_week ||
            new Date(timeOutLog.time_stamp).toLocaleDateString("en-US", {
              weekday: "long",
            });

          // Get purpose
          let purpose = "General";
          if (timeOutLog.purpose) {
            purpose = timeOutLog.purpose;
          } else if (timeOutLog.metadata && timeOutLog.metadata.purpose) {
            purpose = timeOutLog.metadata.purpose;
          }

          // Calculate remarks for time-out only
          let timeInRemarks = "No matching time-in";
          let timeOutRemarks = "";

          if (endTime) {
            const scheduledEnd = new Date(`2000-01-01T${endTime}`);
            const actualEnd = new Date(timeOutLog.time_stamp);
            const scheduledEndTime = new Date(actualEnd);
            scheduledEndTime.setHours(
              scheduledEnd.getHours(),
              scheduledEnd.getMinutes(),
              scheduledEnd.getSeconds(),
            );

            const earlyMinutes = (scheduledEndTime - actualEnd) / (1000 * 60);

            if (earlyMinutes > 0) {
              timeOutRemarks = `Early leave (${Math.round(earlyMinutes)} mins)`;
            } else {
              timeOutRemarks = "Leave";
            }
          } else {
            timeOutRemarks = "Leave";
          }

          processed.push({
            id: timeOutLog.id,
            date: group.date,
            instructor: `${group.user?.first_name || "Unknown"} ${
              group.user?.last_name || ""
            }`,
            instructorEmail: group.user?.email || "N/A",
            subjectCode: subject,
            purpose: purpose.charAt(0).toUpperCase() + purpose.slice(1),
            time_in: null,
            time_out: timeOutLog.time_stamp,
            time_in_remarks: timeInRemarks,
            time_out_remarks: timeOutRemarks,
            numberOfStudents: noOfStudents,
            scheduledStart: startTime,
            scheduledEnd: endTime,
            room: room,
            dayOfWeek: dayOfWeek,
            cardNumber: timeOutLog.rfid_card?.card_number || "N/A",
            action: timeOutLog.action,
            schedule_id: scheduleInfo.id,
            metadata: timeOutLog.metadata,
            issue_at: timeOutLog.issue_at,
            consent: timeOutLog.consent,
            log_type: timeOutLog.action,
          });
        });
      }
    }

    return processed.sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  // Filter attendance based on time period
  const filterAttendanceByTime = () => {
    const today = new Date().toISOString().split("T")[0];
    const now = new Date();

    switch (timeFilter) {
      case "today":
        return attendance.filter((record) => record.date === today);

      case "week": {
        // Get start of week (Monday)
        const startOfWeek = new Date(now);
        const day = now.getDay();
        const diff = now.getDate() - day + (day === 0 ? -6 : 1);
        startOfWeek.setDate(diff);
        startOfWeek.setHours(0, 0, 0, 0);
        const startDate = startOfWeek.toISOString().split("T")[0];

        return attendance.filter(
          (record) => record.date >= startDate && record.date <= today,
        );
      }

      case "month": {
        // Get start of month
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const startDate = startOfMonth.toISOString().split("T")[0];

        return attendance.filter(
          (record) => record.date >= startDate && record.date <= today,
        );
      }

      case "year": {
        // Get start of year
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        const startDate = startOfYear.toISOString().split("T")[0];

        return attendance.filter(
          (record) => record.date >= startDate && record.date <= today,
        );
      }

      case "all":
      default:
        return attendance;
    }
  };

  // Filter attendance based on search term (instructor name only)
  const filterAttendanceBySearch = (timeFiltered) => {
    if (!searchTerm.trim()) return timeFiltered;

    const lowerSearchTerm = searchTerm.toLowerCase().trim();

    return timeFiltered.filter((record) => {
      // Search only by instructor name
      return record.instructor.toLowerCase().includes(lowerSearchTerm);
    });
  };

  const timeFilteredAttendance = filterAttendanceByTime();
  const filteredAttendance = filterAttendanceBySearch(timeFilteredAttendance);

  // Get current page records for pagination
  const getCurrentPageRecords = () => {
    const indexOfLastRecord = currentPage * recordsPerPage;
    const indexOfFirstRecord = indexOfLastRecord - recordsPerPage;
    return filteredAttendance.slice(indexOfFirstRecord, indexOfLastRecord);
  };

  // Pagination functions
  const goToNextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const goToPreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const goToPage = (pageNumber) => {
    if (pageNumber >= 1 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  // Open delete confirmation modal
  const openDeleteModal = (record) => {
    setRecordToDelete(record);
    setIsDeleteModalOpen(true);
  };

  // Close delete confirmation modal
  const closeDeleteModal = () => {
    setRecordToDelete(null);
    setIsDeleteModalOpen(false);
  };

  // Close success modal manually
  const closeSuccessModal = () => {
    setIsSuccessModalOpen(false);
  };

  // Handle delete confirmation
  const handleDeleteConfirm = async () => {
    if (!recordToDelete) return;

    setDeleting(true);
    try {
      // Delete the log record from the database
      const { error } = await supabase
        .from("log")
        .delete()
        .eq("id", recordToDelete.id);

      if (error) {
        throw error;
      }

      // Show success modal
      setSuccessMessage("Attendance record deleted successfully!");
      setIsSuccessModalOpen(true);

      // Close the delete confirmation modal
      closeDeleteModal();

      // Refresh the attendance data
      fetchAttendanceLogs();
    } catch (err) {
      console.error("Error deleting record:", err);
      alert("Failed to delete record: " + err.message);
    } finally {
      setDeleting(false);
    }
  };

  // Function to generate PDF report with name/date fields and without generation date
  const generatePDFReport = async () => {
    if (filteredAttendance.length === 0) {
      alert("No data to generate report!");
      return;
    }

    setGeneratingReport(true);

    try {
      const { default: jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");

      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      // Header with fields for Name and Date
      doc.setFontSize(20);
      doc.setTextColor(138, 43, 226);
      doc.text("Instructor Attendance Report", pageWidth / 2, 20, {
        align: "center",
      });

      // Add Name and Date fields on the left side
      doc.setFontSize(12);
      doc.setTextColor(0, 0, 0);

      // Name field
      doc.text("Name: ___________________________", 20, 35);

      // Date field
      doc.text("Date: ___________________________", 20, 42);

      // Prepare table data
      const tableData = filteredAttendance.map((record, index) => [
        index + 1,
        formatDateForPDF(record.date),
        record.dayOfWeek.substring(0, 3),
        record.instructor,
        record.subjectCode,
        record.room,
        formatTimeForPDF(record.scheduledStart),
        formatTimeForPDF(record.scheduledEnd),
        formatTimeForPDF(record.time_in),
        formatTimeForPDF(record.time_out),
        record.purpose || "General",
        record.time_in_remarks || "",
        record.time_out_remarks || "",
        record.numberOfStudents > 0
          ? record.numberOfStudents.toString()
          : "N/A",
      ]);

      // Table headers
      const headers = [
        [
          "#",
          "Date",
          "Day",
          "Instructor",
          "Subject",
          "Room",
          "Sched Start",
          "Sched End",
          "Time In",
          "Time Out",
          "Purpose",
          "Time-in Remarks",
          "Time-out Remarks",
          "Students",
        ],
      ];

      // Calculate column widths
      const columnStyles = {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: 15, halign: "center" },
        2: { cellWidth: 10, halign: "center" },
        3: { cellWidth: 22, halign: "left" },
        4: { cellWidth: 20, halign: "left" },
        5: { cellWidth: 12, halign: "center" },
        6: { cellWidth: 15, halign: "center" },
        7: { cellWidth: 15, halign: "center" },
        8: { cellWidth: 15, halign: "center" },
        9: { cellWidth: 15, halign: "center" },
        10: { cellWidth: 18, halign: "left" },
        11: { cellWidth: 22, halign: "left" },
        12: { cellWidth: 22, halign: "left" },
        13: { cellWidth: 12, halign: "center" },
      };

      const totalWidth = Object.values(columnStyles).reduce(
        (sum, style) => sum + style.cellWidth,
        0,
      );

      const leftMargin = (pageWidth - totalWidth) / 2;

      // Add table - startY is 50 (below the name/date fields)
      autoTable(doc, {
        head: headers,
        body: tableData,
        startY: 50,
        headStyles: {
          fillColor: [138, 43, 226],
          textColor: [255, 255, 255],
          fontSize: 8,
          fontStyle: "bold",
          halign: "center",
        },
        bodyStyles: {
          fontSize: 7,
          textColor: [0, 0, 0],
          valign: "middle",
        },
        alternateRowStyles: {
          fillColor: [245, 245, 245],
        },
        columnStyles: columnStyles,
        margin: { left: leftMargin, right: leftMargin },
        tableWidth: totalWidth,
        theme: "grid",
        styles: {
          overflow: "linebreak",
          cellPadding: 2,
          lineColor: [200, 200, 200],
          lineWidth: 0.1,
        },
        didDrawPage: function (data) {
          // Footer
          doc.setFontSize(8);
          doc.setTextColor(128, 128, 128);
          doc.text(
            `Page ${doc.internal.getNumberOfPages()}`,
            pageWidth / 2,
            pageHeight - 10,
            { align: "center" },
          );
        },
      });

      // Generate filename
      let filename = "instructor_attendance";
      if (timeFilter !== "all") {
        filename += `_${timeFilter}`;
      }
      if (searchTerm.trim()) {
        filename += `_search_${searchTerm
          .replace(/\s+/g, "_")
          .substring(0, 20)}`;
      }
      const now = new Date();
      filename += `_${now.getFullYear()}_${(now.getMonth() + 1)
        .toString()
        .padStart(2, "0")}_${now.getDate().toString().padStart(2, "0")}.pdf`;

      doc.save(filename);
    } catch (error) {
      console.error("Error generating PDF:", error);
      alert(
        "Error generating PDF report. Please make sure jspdf and jspdf-autotable are installed. Try: npm install jspdf jspdf-autotable",
      );
    } finally {
      setGeneratingReport(false);
    }
  };

  // Helper functions for PDF formatting
  const formatDateForPDF = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString + "T00:00:00");
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const formatTimeForPDF = (timeString) => {
    if (!timeString) return "—";

    if (typeof timeString === "string" && timeString.includes("T")) {
      const date = new Date(timeString);
      if (isNaN(date.getTime())) return "—";
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } else {
      const [hours, minutes] = timeString.split(":");
      const date = new Date();
      date.setHours(parseInt(hours || 0), parseInt(minutes || 0), 0);
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    }
  };

  // Format time for display
  const formatTime = (timeString) => {
    if (!timeString) return "—";

    if (typeof timeString === "string" && timeString.includes("T")) {
      const date = new Date(timeString);
      if (isNaN(date.getTime())) return "—";
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } else {
      const [hours, minutes] = timeString.split(":");
      const date = new Date();
      date.setHours(parseInt(hours || 0), parseInt(minutes || 0), 0);
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    }
  };

  // Format date for display
  const formatDate = (dateString) => {
    if (!dateString) return "—";
    return new Date(dateString + "T00:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  // Format datetime for display
  const formatDateTime = (dateTimeString) => {
    if (!dateTimeString) return "—";
    const date = new Date(dateTimeString);
    if (isNaN(date.getTime())) return "—";
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  // Format day of week with color coding
  const getDayColor = (day) => {
    switch (day) {
      case "Monday":
        return "bg-blue-50 text-blue-800 text-xs";
      case "Tuesday":
        return "bg-green-50 text-green-800 text-xs";
      case "Wednesday":
        return "bg-yellow-50 text-yellow-800 text-xs";
      case "Thursday":
        return "bg-purple-50 text-purple-800 text-xs";
      case "Friday":
        return "bg-red-50 text-red-800 text-xs";
      case "Saturday":
        return "bg-orange-50 text-orange-800 text-xs";
      case "Sunday":
        return "bg-gray-50 text-gray-800 text-xs";
      default:
        return "bg-gray-50 text-gray-800 text-xs";
    }
  };

  // Get time-in remarks color
  const getTimeInRemarksColor = (remarks) => {
    if (!remarks || typeof remarks !== "string")
      return "bg-gray-100 text-gray-800 text-xs";
    if (remarks.includes("Early in"))
      return "bg-cyan-100 text-cyan-800 text-xs";
    if (remarks.includes("Late")) return "bg-red-100 text-red-800 text-xs";
    if (remarks.includes("Wrong day"))
      return "bg-pink-100 text-pink-800 text-xs";
    if (remarks.includes("No matching"))
      return "bg-yellow-100 text-yellow-800 text-xs";
    if (remarks === "On time") return "bg-green-100 text-green-800 text-xs";
    return "bg-gray-100 text-gray-800 text-xs";
  };

  // Get time-out remarks color
  const getTimeOutRemarksColor = (remarks) => {
    if (!remarks || typeof remarks !== "string")
      return "bg-gray-100 text-gray-800 text-xs";
    if (remarks.includes("Early leave"))
      return "bg-orange-100 text-orange-800 text-xs";
    if (remarks === "Leave") return "bg-blue-100 text-blue-800 text-xs";
    if (remarks === "No time-out")
      return "bg-yellow-100 text-yellow-800 text-xs";
    return "bg-gray-100 text-gray-800 text-xs";
  };

  // Get purpose color
  const getPurposeColor = (purpose) => {
    if (!purpose) return "bg-gray-100 text-gray-800 text-xs";
    switch (purpose.toLowerCase()) {
      case "lecture":
        return "bg-blue-100 text-blue-800 text-xs";
      case "exam":
        return "bg-red-100 text-red-800 text-xs";
      case "quiz":
        return "bg-yellow-100 text-yellow-800 text-xs";
      case "laboratory":
        return "bg-green-100 text-green-800 text-xs";
      case "consultation":
        return "bg-purple-100 text-purple-800 text-xs";
      default:
        return "bg-gray-100 text-gray-800 text-xs";
    }
  };

  // Get active button style
  const getButtonStyle = (buttonType) => {
    return timeFilter === buttonType
      ? "bg-[#8A2BE2] text-white shadow"
      : "bg-gray-100 text-gray-700 hover:bg-gray-200";
  };

  // Clear search
  const clearSearch = () => {
    setSearchTerm("");
  };

  if (loading) {
    return (
      <section className="min-h-screen bg-gradient-to-br from-purple-50 via-purple-100 to-purple-200 p-4">
        <div className="max-w-full mx-auto bg-white p-4 md:p-6 rounded-xl shadow border border-[#8A2BE2]">
          <div className="flex justify-center items-center h-48">
            <div className="text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[#8A2BE2]"></div>
              <p className="mt-3 text-sm text-gray-600">
                Loading attendance data...
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="min-h-screen bg-gradient-to-br from-purple-50 via-purple-100 to-purple-200 p-4">
        <div className="max-w-full mx-auto bg-white p-4 md:p-6 rounded-xl shadow border border-[#8A2BE2]">
          <div className="text-center text-red-600">
            <h2 className="text-lg font-semibold mb-2">Error Loading Data</h2>
            <p className="mb-3 text-sm">{error}</p>
            <button
              onClick={fetchAttendanceLogs}
              className="mt-3 px-3 py-1.5 text-sm bg-[#8A2BE2] text-white rounded hover:bg-[#9b5ded] transition"
            >
              Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-screen bg-gradient-to-br from-purple-50 via-purple-100 to-purple-200 p-2 sm:p-4">
      <div className="max-w-full mx-auto bg-white p-3 sm:p-4 md:p-6 rounded-xl shadow border border-[#8A2BE2]">
        <h1 className="text-lg sm:text-xl font-bold mb-4 text-center text-[#8A2BE2]">
          Instructor Attendance Records
        </h1>

        {/* Time Filter Buttons */}
        <div className="mb-4">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setTimeFilter("today")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition ${getButtonStyle(
                "today",
              )}`}
            >
              Today
            </button>
            <button
              onClick={() => setTimeFilter("week")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition ${getButtonStyle(
                "week",
              )}`}
            >
              This Week
            </button>
            <button
              onClick={() => setTimeFilter("month")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition ${getButtonStyle(
                "month",
              )}`}
            >
              This Month
            </button>
            <button
              onClick={() => setTimeFilter("year")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition ${getButtonStyle(
                "year",
              )}`}
            >
              This Year
            </button>
            <button
              onClick={() => setTimeFilter("all")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition ${getButtonStyle(
                "all",
              )}`}
            >
              All Time
            </button>
          </div>
        </div>

        {/* Search Bar (LEFT) and Generate Report Button (RIGHT) */}
        <div className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          {/* Search Input - LEFT SIDE */}
          <div className="w-full sm:w-auto mb-4 sm:mb-0 text-black">
            <div className="relative max-w-md">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search by instructor name..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A2BE2] focus:border-transparent"
                />
                <svg
                  className="absolute left-3 top-2.5 h-5 w-5 text-gray-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                {searchTerm && (
                  <button
                    onClick={clearSearch}
                    className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600"
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Generate Report Button - RIGHT SIDE */}
          <div className="w-full sm:w-auto">
            <button
              onClick={generatePDFReport}
              disabled={generatingReport || filteredAttendance.length === 0}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              {generatingReport ? "Generating..." : "Generate Report"}
            </button>
          </div>
        </div>

        {/* Search Results Info */}
        {searchTerm && (
          <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex justify-between items-center">
              <div>
                <span className="text-sm text-blue-800">
                  Search results for instructor name: "
                  <strong>{searchTerm}</strong>" -{" "}
                  <strong>{filteredAttendance.length}</strong> records found
                </span>
              </div>
              <button
                onClick={clearSearch}
                className="text-sm text-blue-600 hover:text-blue-800 underline"
              >
                Clear search
              </button>
            </div>
          </div>
        )}

        {/* Attendance Table */}
        <div className="overflow-x-auto rounded-lg border border-[#8A2BE2]">
          <div className="min-w-full">
            <table className="w-full border-collapse text-xs sm:text-sm text-black">
              <thead className="bg-[#E0CFFF]">
                <tr>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    #
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Date
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Day
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Instructor
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Subject
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Room
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Scheduled
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Time In
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Time Out
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Purpose
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Time-in Remarks
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Time-out Remarks
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Students
                  </th>
                  <th className="border border-[#8A2BE2] px-2 py-1.5 text-left">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {getCurrentPageRecords().length === 0 ? (
                  <tr>
                    <td
                      colSpan="14"
                      className="text-center py-6 text-gray-500 italic text-sm"
                    >
                      {searchTerm
                        ? `No attendance records found for instructor name: "${searchTerm}".`
                        : timeFilter !== "all"
                          ? `No attendance records found for ${
                              timeFilter === "today"
                                ? "today"
                                : timeFilter === "week"
                                  ? "this week"
                                  : timeFilter === "month"
                                    ? "this month"
                                    : "this year"
                            }.`
                          : "No attendance records found."}
                    </td>
                  </tr>
                ) : (
                  getCurrentPageRecords().map((record, index) => (
                    <tr
                      key={record.id}
                      className="hover:bg-purple-50 transition-colors"
                    >
                      <td className="border border-[#8A2BE2] px-2 py-1.5 text-center">
                        {(currentPage - 1) * recordsPerPage + index + 1}
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1.5 whitespace-nowrap">
                        {formatDate(record.date)}
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <span
                          className={`px-1.5 py-0.5 rounded ${getDayColor(
                            record.dayOfWeek,
                          )}`}
                        >
                          {record.dayOfWeek.substring(0, 3)}
                        </span>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <div>
                          <div className="font-medium truncate max-w-[120px]">
                            {record.instructor.split(" ")[0]}
                          </div>
                          <div className="text-xs text-gray-500 truncate max-w-[120px]">
                            {record.subjectCode}
                          </div>
                        </div>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <div className="truncate max-w-[100px]">
                          {record.subjectCode}
                        </div>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-xs ${
                            record.room === "N/A"
                              ? "bg-gray-100 text-gray-500 italic"
                              : "bg-blue-50 text-blue-800 border border-blue-200"
                          }`}
                        >
                          {record.room}
                        </span>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        {record.scheduledStart && record.scheduledEnd ? (
                          <div>
                            <div className="font-medium whitespace-nowrap">
                              {formatTime(record.scheduledStart)}
                            </div>
                            <div className="text-xs text-gray-500 whitespace-nowrap">
                              {formatTime(record.scheduledEnd)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-xs">
                            N/A
                          </span>
                        )}
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1 whitespace-nowrap">
                        {record.time_in ? (
                          <div>
                            <div className="font-medium">
                              {formatTime(record.time_in)}
                            </div>
                            <div className="text-xs text-gray-500">
                              {new Date(record.time_in).toLocaleDateString(
                                "en-US",
                                { month: "short", day: "numeric" },
                              )}
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1 whitespace-nowrap">
                        {record.time_out ? (
                          <div>
                            <div className="font-medium">
                              {formatTime(record.time_out)}
                            </div>
                            <div className="text-xs text-gray-500">
                              {new Date(record.time_out).toLocaleDateString(
                                "en-US",
                                { month: "short", day: "numeric" },
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-amber-600 italic text-xs">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <span
                          className={`px-1.5 py-0.5 rounded ${getPurposeColor(
                            record.purpose,
                          )}`}
                        >
                          {record.purpose || "General"}
                        </span>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <span
                          className={`px-1.5 py-0.5 rounded ${getTimeInRemarksColor(
                            record.time_in_remarks,
                          )}`}
                        >
                          {record.time_in_remarks || "—"}
                        </span>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1">
                        <span
                          className={`px-1.5 py-0.5 rounded ${getTimeOutRemarksColor(
                            record.time_out_remarks,
                          )}`}
                        >
                          {record.time_out_remarks || "—"}
                        </span>
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1 text-center">
                        {record.numberOfStudents > 0 ? (
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-green-50 text-green-800 font-semibold border border-green-200 text-xs">
                            {record.numberOfStudents}
                          </span>
                        ) : record.numberOfStudents === 0 ? (
                          <span className="text-gray-400 italic text-xs">
                            0
                          </span>
                        ) : (
                          <span className="text-gray-400 italic text-xs">
                            N/A
                          </span>
                        )}
                      </td>
                      <td className="border border-[#8A2BE2] px-2 py-1 text-center">
                        <button
                          onClick={() => openDeleteModal(record)}
                          className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                          title="Delete record"
                        >
                          <FaTrash className="text-sm" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pagination Controls */}
        {filteredAttendance.length > recordsPerPage && (
          <div className="mt-4 flex flex-col sm:flex-row justify-between items-center gap-3">
            <div className="text-xs text-gray-600">
              Showing {(currentPage - 1) * recordsPerPage + 1} to{" "}
              {Math.min(
                currentPage * recordsPerPage,
                filteredAttendance.length,
              )}{" "}
              of {filteredAttendance.length} records
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={goToPreviousPage}
                disabled={currentPage === 1}
                className={`p-2 rounded-lg ${
                  currentPage === 1
                    ? "text-gray-300 cursor-not-allowed"
                    : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                <FaChevronLeft />
              </button>

              {/* Page numbers */}
              <div className="flex gap-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  let pageNum;
                  if (totalPages <= 5) {
                    pageNum = i + 1;
                  } else if (currentPage <= 3) {
                    pageNum = i + 1;
                  } else if (currentPage >= totalPages - 2) {
                    pageNum = totalPages - 4 + i;
                  } else {
                    pageNum = currentPage - 2 + i;
                  }

                  return (
                    <button
                      key={pageNum}
                      onClick={() => goToPage(pageNum)}
                      className={`w-8 h-8 rounded-lg text-sm font-medium ${
                        currentPage === pageNum
                          ? "bg-[#8A2BE2] text-white"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={goToNextPage}
                disabled={currentPage === totalPages}
                className={`p-2 rounded-lg ${
                  currentPage === totalPages
                    ? "text-gray-300 cursor-not-allowed"
                    : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                <FaChevronRight />
              </button>
            </div>

            <div className="text-xs text-gray-500">
              Page {currentPage} of {totalPages}
            </div>
          </div>
        )}

        {/* Table Footer */}
        <div className="mt-3 flex flex-col sm:flex-row justify-between items-center text-xs text-gray-600 gap-2">
          <div>
            Showing {getCurrentPageRecords().length} of{" "}
            {filteredAttendance.length} records
            {timeFilter !== "all" && (
              <span>
                {" "}
                for{" "}
                {timeFilter === "today"
                  ? "today"
                  : timeFilter === "week"
                    ? "this week"
                    : timeFilter === "month"
                      ? "this month"
                      : "this year"}
              </span>
            )}
            {searchTerm && (
              <span>
                {" "}
                matching instructor name: "<strong>{searchTerm}</strong>"
              </span>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={fetchAttendanceLogs}
              className="flex items-center gap-1 px-3 py-1.5 text-sm bg-[#8A2BE2] text-white rounded hover:bg-[#9b5ded] transition"
            >
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              Refresh
            </button>
          </div>
        </div>

        {/* Mobile View Summary */}
        <div className="mt-4 block sm:hidden">
          <div className="text-xs text-gray-500 mb-2">
            <p>Tip: Scroll horizontally to view all columns</p>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && recordToDelete && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[120]">
          <div className="bg-white rounded-2xl p-8 w-full max-w-md relative">
            <FaTimes
              className="absolute top-4 right-4 cursor-pointer text-gray-500 hover:text-gray-700"
              onClick={closeDeleteModal}
            />

            <div className="text-center">
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center">
                  <FaTrash className="text-3xl text-red-600" />
                </div>
              </div>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">
                Are you sure?
              </h3>
              <p className="text-gray-600 mb-4">
                Do you want to delete this attendance record?
              </p>

              {/* Record details */}
              <div className="bg-gray-50 p-4 rounded-lg mb-6 text-left">
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <p className="text-xs text-gray-500">Date</p>
                    <p className="text-sm font-medium">
                      {formatDate(recordToDelete.date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Instructor</p>
                    <p className="text-sm font-medium">
                      {recordToDelete.instructor}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Time In</p>
                    <p className="text-sm font-medium">
                      {formatTime(recordToDelete.time_in) || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Time Out</p>
                    <p className="text-sm font-medium">
                      {formatTime(recordToDelete.time_out) || "—"}
                    </p>
                  </div>
                </div>

                <div className="mt-3 p-3 bg-red-50 rounded-lg">
                  <p className="text-sm text-red-600 font-medium">
                    ⚠️ Warning: This action cannot be undone!
                  </p>
                  <p className="text-xs text-red-500 mt-1">
                    This attendance record will be permanently deleted.
                  </p>
                </div>
              </div>

              <div className="flex justify-center gap-3">
                <button
                  onClick={closeDeleteModal}
                  className="px-5 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition text-sm font-medium"
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteConfirm}
                  className="px-5 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition text-sm font-medium flex items-center gap-2"
                  disabled={deleting}
                >
                  {deleting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Deleting...
                    </>
                  ) : (
                    <>
                      <FaTrash className="text-sm" />
                      Yes, Delete
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success Modal */}
      {isSuccessModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[130]">
          <div className="bg-white rounded-2xl p-8 w-full max-w-md relative">
            <div className="text-center">
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
                  <FaCheckCircle className="text-3xl text-green-600" />
                </div>
              </div>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">
                Success!
              </h3>
              <p className="text-gray-600 mb-6">{successMessage}</p>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-green-600 h-2 rounded-full animate-progress"
                  style={{ animationDuration: "3s" }}
                ></div>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                This modal will close automatically in 3 seconds
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Add CSS animations */}
      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: scale(0.95);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        @keyframes progress {
          from {
            width: 0%;
          }
          to {
            width: 100%;
          }
        }

        .animate-fadeIn {
          animation: fadeIn 0.3s ease-out;
        }

        .animate-progress {
          animation: progress 3s linear forwards;
        }
      `}</style>
    </section>
  );
};

export default InstructorAttendanceView;
