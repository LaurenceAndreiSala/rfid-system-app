"use client";

import React, { useState, useEffect } from "react";
import { createScopedClient } from "../supabaseClient";
import {
  FaCalendarAlt,
  FaChalkboardTeacher,
  FaBook,
  FaFlask,
  FaClipboardCheck,
  FaUsers,
  FaCalendarDay,
  FaCalendarWeek,
  FaCalendar,
  FaClock,
  FaExclamationTriangle,
  FaTimesCircle,
  FaChevronLeft,
  FaChevronRight,
  FaList,
} from "react-icons/fa";

const Dashboard = () => {
  const [logs, setLogs] = useState([]);
  const [cardNumber, setCardNumber] = useState("");
  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showPurposeModal, setShowPurposeModal] = useState(false);
  const [selectedPurpose, setSelectedPurpose] = useState("");
  const [scannedUser, setScannedUser] = useState(null);
  const [pendingScanData, setPendingScanData] = useState(null);
  const [user, setUser] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(false);

  // States for schedule validation modals
  const [showNoScheduleModal, setShowNoScheduleModal] = useState(false);
  const [showNotExactTimeModal, setShowNotExactTimeModal] = useState(false);
  const [showScheduleInfoModal, setShowScheduleInfoModal] = useState(false);
  const [showLateWarningModal, setShowLateWarningModal] = useState(false);
  const [currentScheduleInfo, setCurrentScheduleInfo] = useState(null);

  // Schedule pagination states
  const [schedulePage, setSchedulePage] = useState(0);
  const DAYS_PER_PAGE = 2;

  // New states for sorting and report
  const [timeFilter, setTimeFilter] = useState("all");

  // Pagination for logs
  const [currentPage, setCurrentPage] = useState(0);
  const ITEMS_PER_PAGE = 5;

  const role = sessionStorage.getItem("role") || "instructor";
  const supabase = createScopedClient(role);

  // Purpose options with icons
  const purposeOptions = [
    { value: "lecture", label: "Lecture", icon: <FaChalkboardTeacher /> },
    { value: "exam", label: "Exam", icon: <FaBook /> },
    { value: "quiz", label: "Quiz", icon: <FaClipboardCheck /> },
    { value: "laboratory", label: "Laboratory", icon: <FaFlask /> },
  ];

  // Format time to 12-hour format
  const formatTime = (time) => {
    if (!time) return "";
    const [hours, minutes] = time.split(":");
    const hour = parseInt(hours, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const formattedHour = hour % 12 || 12;
    return `${formattedHour}:${minutes} ${ampm}`;
  };

  // Format date time for display
  const formatDateTime = (isoString) => {
    if (!isoString) return "";
    const date = new Date(isoString);
    return {
      date: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      time: date.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }),
    };
  };

  // Get current time in minutes since midnight
  const getCurrentTimeInMinutes = () => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  };

  // Convert schedule time to minutes
  const timeToMinutes = (timeString) => {
    if (!timeString) return 0;
    const [hours, minutes] = timeString.split(":").map(Number);
    return hours * 60 + minutes;
  };

  // Group schedules by day
  const groupSchedulesByDay = () => {
    const daysOrder = {
      Monday: 1,
      Tuesday: 2,
      Wednesday: 3,
      Thursday: 4,
      Friday: 5,
      Saturday: 6,
      Sunday: 7,
    };

    const grouped = {};

    schedules.forEach((schedule) => {
      if (!grouped[schedule.day_of_week]) {
        grouped[schedule.day_of_week] = [];
      }
      grouped[schedule.day_of_week].push(schedule);
    });

    // Sort days according to order
    return Object.keys(grouped)
      .sort((a, b) => daysOrder[a] - daysOrder[b])
      .map((day) => ({
        day,
        schedules: grouped[day].sort((a, b) =>
          a.start_time.localeCompare(b.start_time),
        ),
      }));
  };

  // Get current day schedule
  const getTodaysSchedule = () => {
    const days = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
    const today = days[new Date().getDay()];
    return schedules.filter((schedule) => schedule.day_of_week === today);
  };

  // Check schedule status (now allows late attendance with 20-minute threshold)
  const checkScheduleStatus = () => {
    const todaysSchedules = getTodaysSchedule();

    // If no schedule today
    if (todaysSchedules.length === 0) {
      return { status: "no-schedule", schedule: null };
    }

    const currentTime = getCurrentTimeInMinutes();

    // Sort schedules by start time
    const sortedSchedules = todaysSchedules.sort((a, b) =>
      a.start_time.localeCompare(b.start_time),
    );

    // Check each schedule
    for (let schedule of sortedSchedules) {
      const scheduleStart = timeToMinutes(schedule.start_time);
      const scheduleEnd = timeToMinutes(schedule.end_time);

      // Check if current time is exactly at the start time (±1 minute tolerance)
      if (Math.abs(currentTime - scheduleStart) <= 1) {
        return {
          status: "exact-time",
          schedule: schedule,
          timeMatch: "start",
        };
      }

      // Check if current time is exactly at the end time (±1 minute tolerance)
      if (Math.abs(currentTime - scheduleEnd) <= 1) {
        return {
          status: "exact-time",
          schedule: schedule,
          timeMatch: "end",
        };
      }

      // Check if we're during class time (after start time, before end time)
      if (currentTime > scheduleStart && currentTime < scheduleEnd) {
        const minutesLate = currentTime - scheduleStart;

        // Check if 20 minutes or more late
        if (minutesLate >= 20) {
          return {
            status: "late-20-plus",
            schedule: schedule,
            minutesLate: minutesLate,
            isLate: true,
          };
        } else {
          // Less than 20 minutes late - treat as on-time for warning purposes
          return {
            status: "on-time-late",
            schedule: schedule,
            minutesLate: minutesLate,
            isLate: false,
          };
        }
      }

      // Check if we're before any schedule
      if (currentTime < scheduleStart) {
        const minutesUntil = scheduleStart - currentTime;
        return {
          status: "before-schedule",
          schedule: schedule,
          minutesUntil: minutesUntil,
        };
      }

      // Check if we're after this schedule but before the next one
      if (currentTime > scheduleEnd) {
        // Find next schedule
        const nextSchedule = sortedSchedules.find(
          (s) => timeToMinutes(s.start_time) > currentTime,
        );
        if (nextSchedule) {
          const minutesUntil =
            timeToMinutes(nextSchedule.start_time) - currentTime;
          return {
            status: "between-schedules",
            schedule: nextSchedule,
            minutesUntil: minutesUntil,
          };
        }
      }
    }

    // If after all schedules today
    const lastSchedule = sortedSchedules[sortedSchedules.length - 1];
    const minutesAfter = currentTime - timeToMinutes(lastSchedule.end_time);
    return {
      status: "after-all",
      schedule: lastSchedule,
      minutesAfter: minutesAfter,
    };
  };

  // Fetch user info and schedules
  useEffect(() => {
    const fetchUserAndSchedules = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user) {
          // Fetch user details
          const { data: userData, error: userError } = await supabase
            .from("users")
            .select("id, first_name, last_name, email, role")
            .eq("id", session.user.id)
            .single();

          if (!userError && userData) {
            setUser(userData);

            // Only fetch schedules if the user is an instructor
            if (role === "instructor") {
              await fetchInstructorSchedules(userData.id);
            }
          } else {
            setUser({
              first_name: "Unknown",
              last_name: "User",
              email: "N/A",
              role: "user",
            });
          }
        } else {
          setUser({
            first_name: "Unknown",
            last_name: "User",
            email: "N/A",
            role: "user",
          });
        }
      } catch (err) {
        console.error("User fetch error:", err);
        setUser({
          first_name: "Unknown",
          last_name: "User",
          email: "N/A",
          role: "user",
        });
      }
    };
    fetchUserAndSchedules();
  }, [supabase, role]);

  // Fetch instructor's schedules
  const fetchInstructorSchedules = async (instructorId) => {
    setIsLoadingSchedules(true);
    try {
      const { data, error } = await supabase
        .from("schedule")
        .select("*")
        .eq("instructor_id", instructorId)
        .order("day_of_week, start_time");

      if (error) {
        console.error("Error fetching schedules:", error);
        setSchedules([]);
      } else {
        setSchedules(data || []);
      }
    } catch (err) {
      console.error("Fetch schedules error:", err);
      setSchedules([]);
    } finally {
      setIsLoadingSchedules(false);
    }
  };

  // Fetch logs from API
  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/rfid-logs");
      if (!res.ok) {
        throw new Error(`API returned non-OK: ${res.status}`);
      }

      const json = await res.json();
      console.log("Fetched logs:", json.logs);
      setLogs(json.logs || []);
    } catch (err) {
      console.error("Fetch logs error:", err);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  // Realtime updates for logs
  useEffect(() => {
    let channel;

    const setupRealtime = async () => {
      try {
        channel = supabase
          .channel("log-updates")
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "log",
            },
            (payload) => {
              console.log("Log table updated:", payload);
              fetchLogs(); // Refresh logs when there's a change
            },
          )
          .subscribe();

        console.log("Realtime subscription established");
      } catch (err) {
        console.error("Error setting up realtime subscription:", err);
      }
    };

    setupRealtime();

    // Cleanup function
    return () => {
      if (channel) {
        supabase.removeChannel(channel);
        console.log("Realtime subscription cleaned up");
      }
    };
  }, [supabase]);

  // Handle scan submission
  const handleScan = async (e) => {
    e.preventDefault();
    if (!cardNumber.trim()) {
      alert("Please enter a card number");
      return;
    }

    setScanning(true);
    try {
      // First scan attempt without purpose
      const res = await fetch("/api/rfid-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ card_number: cardNumber }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `API error: ${res.status}`);
      }

      console.log("Scan response:", data);

      // Check if this is an instructor time-in that requires purpose
      if (data.success && data.requiresPurpose) {
        // Instructor time-in: Check schedule status
        const scheduleStatus = checkScheduleStatus();

        console.log("Schedule status:", scheduleStatus);

        // Handle different schedule statuses
        if (scheduleStatus.status === "no-schedule") {
          setShowNoScheduleModal(true);
          setCardNumber("");
          return;
        }

        // Allow attendance at exact time or during class time
        if (
          scheduleStatus.status === "exact-time" ||
          scheduleStatus.status === "on-time-late" ||
          scheduleStatus.status === "late-20-plus"
        ) {
          console.log("Schedule check passed for instructor time-in");

          if (scheduleStatus.status === "late-20-plus") {
            // Show late warning modal (20+ minutes late)
            setCurrentScheduleInfo(scheduleStatus);
            setPendingScanData({
              cardNumber: cardNumber,
              userData: data.user,
              schedule: scheduleStatus.schedule,
              isLate: true,
              minutesLate: scheduleStatus.minutesLate,
            });
            setShowLateWarningModal(true);
          } else {
            // Exact time or less than 20 minutes late - go directly to purpose modal
            setPendingScanData({
              cardNumber: cardNumber,
              userData: data.user,
              schedule: scheduleStatus.schedule,
              isLate: scheduleStatus.status === "on-time-late",
              minutesLate: scheduleStatus.minutesLate || 0,
            });
            setShowPurposeModal(true);
          }
        } else {
          // Not allowed: before schedule, between schedules, or after all
          setCurrentScheduleInfo(scheduleStatus);
          setShowNotExactTimeModal(true);
          setCardNumber("");
        }
      } else if (data.success) {
        // Regular success flow (student or instructor time-out)
        await fetchLogs();
        setScannedUser({
          ...data.user,
          purpose: data.purpose,
          action: data.action,
        });
        setShowModal(true);
        setTimeout(() => {
          setShowModal(false);
        }, 3000);
        setCardNumber("");
      } else {
        alert(data.error || "Scan failed");
      }
    } catch (err) {
      console.error("Scan error:", err);
      alert("Error scanning: " + err.message);
    } finally {
      setScanning(false);
    }
  };

  // Handle purpose selection and finalize scan
  const handlePurposeSubmit = async () => {
    if (!selectedPurpose) {
      alert("Please select a purpose for your time-in");
      return;
    }

    try {
      // Prepare data for scan with purpose
      const scanData = {
        card_number: pendingScanData.cardNumber,
        purpose: selectedPurpose,
        isPurposeScan: true,
      };

      // Add late information if applicable
      if (pendingScanData.isLate) {
        scanData.isLate = true;
        scanData.minutesLate = pendingScanData.minutesLate;
      }

      // Rescan with purpose and isPurposeScan flag
      const res = await fetch("/api/rfid-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scanData),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `API error: ${res.status}`);
      }

      if (data.success) {
        console.log("Scan with purpose successful:", data);

        // Refresh logs
        await fetchLogs();

        // Show success modal with purpose
        setScannedUser({
          ...data.user,
          purpose: data.purpose,
          action: data.action,
          isLate: data.isLate || false,
        });
        setShowModal(true);

        // Reset states
        setShowPurposeModal(false);
        setSelectedPurpose("");
        setPendingScanData(null);
        setCardNumber("");

        // Auto-hide modal after 3 seconds
        setTimeout(() => {
          setShowModal(false);
        }, 3000);
      } else {
        alert(data.error || "Scan with purpose failed");
      }
    } catch (err) {
      console.error("Purpose submission error:", err);
      alert("Error submitting purpose: " + err.message);
    }
  };

  // Calculate derived values
  const groupedSchedules = groupSchedulesByDay();
  const todaysSchedules = getTodaysSchedule();

  // Schedule pagination logic
  const totalSchedulePages = Math.ceil(groupedSchedules.length / DAYS_PER_PAGE);
  const startDayIndex = schedulePage * DAYS_PER_PAGE;
  const endDayIndex = startDayIndex + DAYS_PER_PAGE;
  const displayedDays = groupedSchedules.slice(startDayIndex, endDayIndex);

  // Handle schedule page changes
  const handleNextSchedulePage = () => {
    if (schedulePage < totalSchedulePages - 1) {
      setSchedulePage(schedulePage + 1);
    }
  };

  const handlePrevSchedulePage = () => {
    if (schedulePage > 0) {
      setSchedulePage(schedulePage - 1);
    }
  };

  // Filter logs based on time filter
  const getFilteredLogs = () => {
    let myLogs = logs.filter((log) => log.user_id === user?.id);

    if (timeFilter === "all") {
      return myLogs;
    }

    const now = new Date();
    const filtered = myLogs.filter((log) => {
      const logDate = new Date(log.time_stamp);

      switch (timeFilter) {
        case "today":
          return logDate.toDateString() === now.toDateString();

        case "week":
          const startOfWeek = new Date(now);
          startOfWeek.setDate(now.getDate() - now.getDay());
          startOfWeek.setHours(0, 0, 0, 0);

          const endOfWeek = new Date(startOfWeek);
          endOfWeek.setDate(startOfWeek.getDate() + 6);
          endOfWeek.setHours(23, 59, 59, 999);

          return logDate >= startOfWeek && logDate <= endOfWeek;

        case "month":
          return (
            logDate.getMonth() === now.getMonth() &&
            logDate.getFullYear() === now.getFullYear()
          );

        case "year":
          return logDate.getFullYear() === now.getFullYear();

        default:
          return true;
      }
    });

    return filtered;
  };

  const filteredLogs = getFilteredLogs();

  // Pagination for logs
  const totalPages = Math.ceil(filteredLogs.length / ITEMS_PER_PAGE);
  const startIndex = currentPage * ITEMS_PER_PAGE;
  const displayedLogs = filteredLogs.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE,
  );

  const handlePageClick = (page) => setCurrentPage(page);
  const handleNext = () =>
    setCurrentPage((p) => Math.min(p + 1, totalPages - 1));
  const handlePrev = () => setCurrentPage((p) => Math.max(p - 1, 0));

  // Time filter buttons with icons
  const timeFilterButtons = [
    { key: "today", label: "Today", icon: <FaCalendarDay /> },
    { key: "week", label: "This Week", icon: <FaCalendarWeek /> },
    { key: "month", label: "This Month", icon: <FaCalendarAlt /> },
    { key: "year", label: "This Year", icon: <FaCalendar /> },
    { key: "all", label: "All Time", icon: <FaCalendar /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6">
        <div className="mb-4 md:mb-0">
          <h1 className="text-3xl font-bold text-[#8A2BE2]">Dashboard</h1>
          <p className="text-gray-600 mt-1">
            Welcome, {user?.first_name} {user?.last_name}
          </p>
        </div>

        <div className="w-full md:w-auto">
          <form
            onSubmit={handleScan}
            className="flex flex-col sm:flex-row items-center gap-3"
          >
            <input
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              placeholder="Scan RFID Card Number..."
              autoFocus
              className="flex-1 border border-[#8A2BE2] rounded-xl px-4 py-2 focus:outline-none focus:ring-2 focus:ring-[#8A2BE2] w-full sm:w-64"
            />
            <button
              type="submit"
              disabled={scanning}
              className="bg-[#8A2BE2] text-white px-5 py-2 rounded-xl hover:bg-[#9b5ded] font-medium transition disabled:bg-gray-400 w-full sm:w-auto"
            >
              {scanning ? "Scanning..." : "Scan"}
            </button>
          </form>
        </div>
      </div>

      {/* Success Modal */}
      {showModal && scannedUser && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8 w-full max-w-[420px] text-center animate-fadeIn mx-4">
            <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-36 md:h-36 mx-auto rounded-full bg-[#8A2BE2] flex items-center justify-center text-white text-2xl sm:text-3xl md:text-4xl font-bold mb-3 md:mb-4">
              {scannedUser.name?.charAt(0) || "U"}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#8A2BE2]">
              {scannedUser.name}
            </h2>
            <p className="text-gray-600 mt-1 text-sm sm:text-base">
              {scannedUser.email}
            </p>
            <p className="text-gray-600 mt-1 text-sm sm:text-base capitalize">
              Role: {scannedUser.role}
            </p>

            {/* Show purpose if available */}
            {scannedUser.purpose && (
              <div className="mt-2 md:mt-3 bg-purple-50 border border-purple-200 rounded-lg px-2 py-1 md:px-3 md:py-2 inline-block">
                <p className="text-purple-700 font-medium text-sm md:text-base">
                  <span className="font-semibold">Purpose:</span>{" "}
                  {scannedUser.purpose}
                </p>
              </div>
            )}

            {/* Show late warning if applicable */}
            {scannedUser.isLate && (
              <div className="mt-2 md:mt-3 bg-yellow-50 border border-yellow-200 rounded-lg px-2 py-1 md:px-3 md:py-2">
                <p className="text-yellow-700 font-medium text-sm md:text-base flex items-center justify-center gap-2">
                  <FaExclamationTriangle />
                  Late Arrival Recorded (20+ minutes)
                </p>
              </div>
            )}

            {/* Show action status */}
            <p className="text-[#9b5ded] mt-3 md:mt-4 font-medium text-base md:text-lg">
              {scannedUser.action === "time-in" ? (
                <span className="flex items-center justify-center gap-2 text-green-600">
                  <svg
                    className="w-4 h-4 sm:w-5 sm:h-5"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Successfully Timed In!
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2 text-red-600">
                  <svg
                    className="w-4 h-4 sm:w-5 sm:h-5"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Successfully Timed Out!
                </span>
              )}
            </p>

            <p className="text-gray-500 mt-1 md:mt-2 text-xs sm:text-sm">
              {scannedUser.action === "time-in"
                ? "Entry recorded"
                : "Exit recorded"}
            </p>

            {/* Show time */}
            <div className="mt-3 md:mt-4 pt-3 md:pt-4 border-t border-gray-200">
              <p className="text-gray-600 text-sm">
                {new Date().toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
              <p className="text-gray-400 text-xs mt-1">
                {new Date().toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* No Schedule for Today Modal */}
      {showNoScheduleModal && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8 w-full max-w-[420px] text-center animate-fadeIn mx-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 mx-auto rounded-full bg-yellow-100 flex items-center justify-center text-yellow-600 text-xl sm:text-2xl md:text-3xl font-bold mb-3 md:mb-4">
              <FaCalendarAlt className="text-2xl sm:text-3xl" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-yellow-600">
              You don't have class for today!
            </h2>
            <p className="text-gray-500 text-xs sm:text-sm mt-1 md:mt-2">
              Please check your teaching schedule!
            </p>
            <button
              onClick={() => setShowNoScheduleModal(false)}
              className="mt-4 md:mt-6 bg-yellow-600 text-white px-4 py-2 sm:px-5 sm:py-2 md:px-6 md:py-2 rounded-xl hover:bg-yellow-700 font-medium transition text-sm sm:text-base"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Late Warning Modal (20+ minutes late) */}
      {showLateWarningModal && currentScheduleInfo && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8 w-full max-w-[500px] text-center animate-fadeIn mx-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 md:w-20 md:h-20 mx-auto rounded-full bg-yellow-100 flex items-center justify-center text-yellow-600 text-2xl sm:text-3xl md:text-4xl font-bold mb-3 md:mb-4">
              <FaExclamationTriangle className="text-3xl sm:text-4xl" />
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-yellow-600">
              You are late!
            </h2>
            <p className="text-gray-600 mt-1 md:mt-2 font-medium text-sm sm:text-base">
              {currentScheduleInfo.minutesLate} minutes late. Please be on time.
            </p>
            <p className="text-gray-600 mt-1 text-sm sm:text-base">
              Your attendance will be recorded as "late" (20+ minutes).
            </p>

            {/* Show current schedule info */}
            {currentScheduleInfo.schedule && (
              <div className="mt-3 md:mt-4 bg-gray-50 rounded-lg p-3 md:p-4">
                <p className="text-gray-700 font-medium mb-2 text-sm sm:text-base">
                  Current Schedule:
                </p>
                <div className="space-y-1 md:space-y-2">
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-sm">Time:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {formatTime(currentScheduleInfo.schedule.start_time)} -{" "}
                      {formatTime(currentScheduleInfo.schedule.end_time)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-sm">Subject:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {currentScheduleInfo.schedule.subject || "Class"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-sm">Room:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {currentScheduleInfo.schedule.room || "Not assigned"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 md:mt-6 flex flex-col sm:flex-row gap-2 sm:gap-3">
              <button
                onClick={() => {
                  setShowLateWarningModal(false);
                  setCurrentScheduleInfo(null);
                  // Proceed to purpose modal
                  setShowPurposeModal(true);
                }}
                className="flex-1 bg-yellow-600 text-white px-4 py-2 sm:px-5 sm:py-2 md:px-6 md:py-2 rounded-xl hover:bg-yellow-700 font-medium transition text-sm sm:text-base"
              >
                Proceed to Time-In
              </button>
              <button
                onClick={() => {
                  setShowLateWarningModal(false);
                  setCurrentScheduleInfo(null);
                  setPendingScanData(null);
                  setCardNumber("");
                }}
                className="flex-1 bg-gray-500 text-white px-4 py-2 sm:px-5 sm:py-2 md:px-6 md:py-2 rounded-xl hover:bg-gray-600 font-medium transition text-sm sm:text-base"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Not at Exact Time Modal (for before schedule, between schedules, or after all) */}
      {showNotExactTimeModal && currentScheduleInfo && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8 w-full max-w-[500px] text-center animate-fadeIn mx-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 mx-auto rounded-full bg-red-100 flex items-center justify-center text-red-600 text-xl sm:text-2xl md:text-3xl font-bold mb-3 md:mb-4">
              <FaTimesCircle className="text-2xl sm:text-3xl" />
            </div>

            {currentScheduleInfo.status === "before-schedule" ? (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-red-600">
                  Too Early! Please wait for your time!
                </h2>
                <p className="text-gray-600 mt-1 text-sm sm:text-base">
                  {currentScheduleInfo.minutesUntil} minutes before to start
                  your class
                </p>
              </>
            ) : currentScheduleInfo.status === "between-schedules" ? (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-red-600">
                  No Class At This Time
                </h2>
                <p className="text-gray-600 mt-2 text-sm sm:text-base">
                  You have no class at this time. The previous class has ended,
                  and the next one is yet to come.
                </p>
                <p className="text-gray-600 mt-1 text-sm sm:text-base">
                  Please wait for {currentScheduleInfo.minutesUntil} minutes for
                  the next class.
                </p>
              </>
            ) : (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-red-600">
                  All Classes Finished
                </h2>
                <p className="text-gray-600 mt-2 text-sm sm:text-base">
                  All your classes for today have ended.
                </p>
                <p className="text-gray-600 mt-1 text-sm sm:text-base">
                  The last class ended {currentScheduleInfo.minutesAfter}{" "}
                  minutes ago.
                </p>
              </>
            )}

            {/* Show current schedule info */}
            {currentScheduleInfo.schedule && (
              <div className="mt-3 md:mt-4 bg-gray-50 rounded-lg p-3 md:p-4">
                <p className="text-gray-700 font-medium mb-2 text-sm sm:text-base">
                  {currentScheduleInfo.status === "before-schedule"
                    ? "Scheduled Time:"
                    : currentScheduleInfo.status === "between-schedules"
                      ? "Next Schedule:"
                      : "Last Schedule Today:"}
                </p>
                <div className="space-y-1 md:space-y-2">
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-sm">Time:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {formatTime(currentScheduleInfo.schedule.start_time)} -{" "}
                      {formatTime(currentScheduleInfo.schedule.end_time)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-sm">Subject:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {currentScheduleInfo.schedule.subject || "Class"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600 text-sm">Room:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {currentScheduleInfo.schedule.room || "Not assigned"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={() => setShowNotExactTimeModal(false)}
              className="mt-4 md:mt-6 bg-red-600 text-white px-4 py-2 sm:px-5 sm:py-2 md:px-6 md:py-2 rounded-xl hover:bg-red-700 font-medium transition text-sm sm:text-base"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Schedule Info Modal */}
      {showScheduleInfoModal && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8 w-full max-w-[600px] animate-fadeIn mx-4 max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl sm:text-2xl font-bold text-[#8A2BE2]">
                My Weekly Schedule
              </h2>
              <button
                onClick={() => setShowScheduleInfoModal(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <FaTimesCircle className="text-xl" />
              </button>
            </div>

            <div className="mb-4">
              <div className="bg-purple-50 border border-purple-200 rounded-lg p-3">
                <p className="text-purple-700 font-medium">Attendance Rules:</p>
                <ul className="text-purple-600 text-sm mt-1 list-disc pl-4">
                  <li>
                    On-time attendance: Within ±1 minute of scheduled start time
                  </li>
                  <li>
                    Late attendance warning: 20 minutes or more after start time
                  </li>
                  <li>
                    No attendance allowed: Before class or between classes
                  </li>
                </ul>
              </div>
            </div>

            {groupedSchedules.length > 0 ? (
              <div className="space-y-4">
                {groupedSchedules.map(({ day, schedules: daySchedules }) => (
                  <div key={day} className="border border-gray-200 rounded-lg">
                    <div className="bg-gray-100 p-3 font-medium text-gray-700">
                      {day}
                    </div>
                    <div className="p-3">
                      {daySchedules.map((schedule, index) => (
                        <div
                          key={schedule.id}
                          className={`p-3 rounded-lg mb-2 ${
                            index === 0
                              ? "bg-blue-50 border border-blue-200"
                              : "bg-gray-50"
                          }`}
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-medium text-gray-800">
                              {schedule.subject || "Class"}
                            </span>
                            <span className="text-sm bg-purple-100 text-purple-800 px-2 py-1 rounded">
                              {formatTime(schedule.start_time)} -{" "}
                              {formatTime(schedule.end_time)}
                            </span>
                          </div>
                          <div className="mt-2 text-sm text-gray-600">
                            Room: {schedule.room || "Not assigned"} | Students:{" "}
                            {schedule.no_of_students || 0}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 border-2 border-dashed border-gray-300 rounded-lg">
                <FaCalendarAlt className="mx-auto text-4xl text-gray-400 mb-3" />
                <p className="text-gray-500 font-medium">
                  No schedule assigned yet
                </p>
              </div>
            )}

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setShowScheduleInfoModal(false)}
                className="bg-[#8A2BE2] text-white px-6 py-2 rounded-xl hover:bg-[#9b5ded] font-medium transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Purpose Selection Modal */}
      {showPurposeModal && pendingScanData && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8 w-full max-w-[500px] animate-fadeIn mx-4">
            <h2 className="text-xl sm:text-2xl font-bold text-[#8A2BE2] mb-2">
              {pendingScanData.isLate && pendingScanData.minutesLate >= 20
                ? "Late Time-In - Select Purpose"
                : "Select Purpose for Time-In"}
            </h2>
            <p className="text-gray-600 mb-4 md:mb-6 text-sm sm:text-base">
              {pendingScanData.isLate && pendingScanData.minutesLate >= 20
                ? `You are ${pendingScanData.minutesLate} minutes late. Please select the purpose of your time-in:`
                : pendingScanData.isLate && pendingScanData.minutesLate < 20
                  ? `You are ${pendingScanData.minutesLate} minutes late. Please select the purpose of your time-in:`
                  : "Please select the purpose of your time-in:"}
            </p>

            {/* Show current schedule info */}
            {pendingScanData.schedule && (
              <div className="mb-3 md:mb-4 bg-purple-50 border border-purple-200 rounded-lg p-2 md:p-3">
                <p className="text-purple-700 font-medium text-sm sm:text-base">
                  {pendingScanData.isLate && pendingScanData.minutesLate >= 20
                    ? "Late Schedule (20+ minutes):"
                    : pendingScanData.isLate && pendingScanData.minutesLate < 20
                      ? "Current Schedule (Less than 20 min late):"
                      : "Current Schedule:"}
                </p>
                <div className="mt-1">
                  <div className="flex justify-between">
                    <span className="text-purple-600 text-sm">Time:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {formatTime(pendingScanData.schedule.start_time)} -{" "}
                      {formatTime(pendingScanData.schedule.end_time)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-purple-600 text-sm">Subject:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {pendingScanData.schedule.subject}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-purple-600 text-sm">Room:</span>
                    <span className="font-medium text-sm sm:text-base">
                      {pendingScanData.schedule.room || "Not assigned"}
                    </span>
                  </div>
                  {pendingScanData.isLate &&
                    pendingScanData.minutesLate >= 20 && (
                      <div className="mt-2 p-2 bg-yellow-50 rounded">
                        <p className="text-yellow-700 text-xs sm:text-sm">
                          This will be recorded as a late arrival (
                          {pendingScanData.minutesLate} minutes late)
                        </p>
                      </div>
                    )}
                  {pendingScanData.isLate &&
                    pendingScanData.minutesLate < 20 && (
                      <div className="mt-2 p-2 bg-blue-50 rounded">
                        <p className="text-blue-700 text-xs sm:text-sm">
                          This will be recorded as on-time arrival (
                          {pendingScanData.minutesLate} minutes late)
                        </p>
                      </div>
                    )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 sm:gap-3 md:gap-4 mb-4 md:mb-6">
              {purposeOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => setSelectedPurpose(option.value)}
                  className={`p-3 sm:p-4 rounded-xl border-2 flex flex-col items-center justify-center transition-all ${
                    selectedPurpose === option.value
                      ? "border-[#8A2BE2] bg-purple-50"
                      : "border-gray-200 hover:border-[#8A2BE2] hover:bg-gray-50"
                  }`}
                >
                  <div className="text-xl sm:text-2xl text-[#8A2BE2] mb-1 sm:mb-2">
                    {option.icon}
                  </div>
                  <span className="font-medium text-gray-800 text-xs sm:text-sm md:text-base">
                    {option.label}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-2 sm:gap-3">
              <button
                onClick={() => {
                  setShowPurposeModal(false);
                  setSelectedPurpose("");
                  setPendingScanData(null);
                }}
                className="px-3 py-1.5 sm:px-4 sm:py-2 text-gray-600 hover:text-gray-800 text-sm sm:text-base"
              >
                Cancel
              </button>
              <button
                onClick={handlePurposeSubmit}
                disabled={!selectedPurpose}
                className="bg-[#8A2BE2] text-white px-4 py-1.5 sm:px-5 sm:py-2 md:px-6 md:py-2 rounded-xl hover:bg-[#9b5ded] disabled:opacity-50 disabled:cursor-not-allowed text-sm sm:text-base"
              >
                {pendingScanData.isLate && pendingScanData.minutesLate >= 20
                  ? "Confirm Late Time-In"
                  : "Confirm Time-In"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-side Layout */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Instructor Schedule Section - Left Column */}
        {role === "instructor" && (
          <div className="lg:w-1/2">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-lg p-4 sm:p-6 h-full">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 sm:mb-6">
                <div className="mb-3 sm:mb-0">
                  <h2 className="text-lg sm:text-xl font-semibold text-[#8A2BE2] flex items-center gap-2">
                    <FaCalendarAlt /> My Teaching Schedule
                  </h2>
                  <p className="text-gray-600 text-xs sm:text-sm mt-1">
                    <span className="text-red-600 font-medium">Rule:</span> Late
                    attendance warning after 20 minutes
                  </p>
                </div>

                {/* Today's Schedule Summary */}
                {todaysSchedules.length > 0 && (
                  <div className="bg-purple-50 border border-purple-200 rounded-lg px-3 py-1.5 sm:px-4 sm:py-2">
                    <p className="text-xs sm:text-sm font-medium text-purple-800">
                      Today's Classes: {todaysSchedules.length}
                    </p>
                    <p className="text-xs text-purple-600">
                      Current time:{" "}
                      {new Date().toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                )}
              </div>

              {isLoadingSchedules ? (
                <div className="text-center py-6 sm:py-8">
                  <div className="inline-block animate-spin rounded-full h-6 w-6 sm:h-8 sm:w-8 border-t-2 border-b-2 border-[#8A2BE2]"></div>
                  <p className="mt-2 text-gray-500 text-sm sm:text-base">
                    Loading schedule...
                  </p>
                </div>
              ) : schedules.length > 0 ? (
                <>
                  {/* Schedule Cards Grid - 2 days per row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    {displayedDays.length > 0 ? (
                      displayedDays.map(({ day, schedules: daySchedules }) => (
                        <div
                          key={day}
                          className="border border-gray-300 rounded-xl p-4 bg-white shadow-sm hover:shadow-md transition-shadow"
                        >
                          {/* Day Header */}
                          <div className="mb-3 pb-2 border-b border-gray-200">
                            <h3 className="text-lg font-bold text-[#8A2BE2] flex items-center gap-2">
                              <FaCalendarDay />
                              {day}
                            </h3>
                            <p className="text-xs text-gray-500 mt-1">
                              {daySchedules.length} class(es) scheduled
                            </p>
                          </div>

                          {/* Day's Schedule Table */}
                          <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-gray-200 text-xs">
                              <thead className="bg-gray-50">
                                <tr>
                                  <th className="px-2 py-1.5 text-left font-medium text-gray-700">
                                    Time
                                  </th>
                                  <th className="px-2 py-1.5 text-left font-medium text-gray-700">
                                    Subject
                                  </th>
                                  <th className="px-2 py-1.5 text-left font-medium text-gray-700">
                                    Room
                                  </th>
                                  <th className="px-2 py-1.5 text-left font-medium text-gray-700">
                                    Students
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="bg-white divide-y divide-gray-200">
                                {daySchedules.map((schedule) => (
                                  <tr
                                    key={schedule.id}
                                    className="hover:bg-gray-50"
                                  >
                                    <td className="px-2 py-1.5">
                                      <div className="font-medium">
                                        {formatTime(schedule.start_time)}
                                      </div>
                                      <div className="text-xs text-red-600 font-semibold mt-0.5">
                                        Late warning after 20 minutes
                                      </div>
                                    </td>
                                    <td className="px-2 py-1.5">
                                      {schedule.subject || "Not specified"}
                                    </td>
                                    <td className="px-2 py-1.5">
                                      {schedule.room || "Not assigned"}
                                    </td>
                                    <td className="px-2 py-1.5">
                                      <div className="flex items-center gap-1">
                                        <span className="text-blue-600">
                                          <FaUsers className="text-xs" />
                                        </span>
                                        <span className="font-semibold text-blue-800">
                                          {schedule.no_of_students || 0}
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Day Summary */}
                          {daySchedules.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-gray-200">
                              <div className="flex justify-between text-xs">
                                <span className="text-gray-600">
                                  Total students:{" "}
                                  <span className="font-bold">
                                    {daySchedules.reduce(
                                      (sum, s) => sum + (s.no_of_students || 0),
                                      0,
                                    )}
                                  </span>
                                </span>
                                <span className="text-gray-600">
                                  Total hours:{" "}
                                  <span className="font-bold">
                                    {daySchedules
                                      .reduce((sum, s) => {
                                        const start = timeToMinutes(
                                          s.start_time,
                                        );
                                        const end = timeToMinutes(s.end_time);
                                        return sum + (end - start) / 60;
                                      }, 0)
                                      .toFixed(1)}
                                    h
                                  </span>
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="col-span-2 text-center py-8 border-2 border-dashed border-gray-300 rounded-lg">
                        <FaCalendarAlt className="mx-auto text-3xl text-gray-400 mb-2" />
                        <p className="text-gray-500 font-medium">
                          No schedules for these days
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Schedule Days Pagination Controls - BOTTOM ONLY */}
                  {groupedSchedules.length > DAYS_PER_PAGE && (
                    <div className="mt-4 flex flex-col sm:flex-row justify-between items-center bg-gray-50 p-3 rounded-lg gap-3">
                      <div className="text-center sm:text-left">
                        <span className="text-sm font-medium text-gray-700">
                          Showing {startDayIndex + 1}-
                          {Math.min(endDayIndex, groupedSchedules.length)} of{" "}
                          {groupedSchedules.length} days
                        </span>
                        <div className="text-xs text-gray-500 mt-1">
                          Page {schedulePage + 1} of {totalSchedulePages}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={handlePrevSchedulePage}
                          disabled={schedulePage === 0}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                            schedulePage === 0
                              ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                              : "bg-[#8A2BE2] text-white hover:bg-[#9b5ded]"
                          }`}
                        >
                          <FaChevronLeft />
                          Previous
                        </button>

                        <div className="flex items-center space-x-1">
                          {Array.from(
                            { length: Math.min(3, totalSchedulePages) },
                            (_, i) => {
                              let pageNum;
                              if (totalSchedulePages <= 3) {
                                pageNum = i;
                              } else if (schedulePage === 0) {
                                pageNum = i;
                              } else if (
                                schedulePage ===
                                totalSchedulePages - 1
                              ) {
                                pageNum = totalSchedulePages - 3 + i;
                              } else {
                                pageNum = schedulePage - 1 + i;
                              }

                              return (
                                <button
                                  key={pageNum}
                                  onClick={() => setSchedulePage(pageNum)}
                                  className={`w-8 h-8 rounded-lg text-sm font-medium transition ${
                                    schedulePage === pageNum
                                      ? "bg-[#8A2BE2] text-white"
                                      : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                                  }`}
                                >
                                  {pageNum + 1}
                                </button>
                              );
                            },
                          )}

                          {totalSchedulePages > 3 && (
                            <span className="text-gray-500 px-1">...</span>
                          )}
                        </div>

                        <button
                          onClick={handleNextSchedulePage}
                          disabled={schedulePage >= totalSchedulePages - 1}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                            schedulePage >= totalSchedulePages - 1
                              ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                              : "bg-[#8A2BE2] text-white hover:bg-[#9b5ded]"
                          }`}
                        >
                          Next
                          <FaChevronRight />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Overall Schedule Summary */}
                  <div className="mt-4 sm:mt-6 pt-4 sm:pt-6 border-t border-gray-200">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3">
                      <h4 className="text-sm font-medium text-gray-700 mb-2 sm:mb-0">
                        Overall Schedule Summary
                      </h4>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <FaList />
                        Total: {groupedSchedules.length} days,{" "}
                        {schedules.length} classes
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 sm:gap-3">
                      <div className="bg-purple-50 px-3 py-2 rounded-lg flex-1 min-w-[120px]">
                        <p className="text-xs text-purple-700">
                          <span className="font-semibold">Total Classes:</span>{" "}
                          {schedules.length}
                        </p>
                      </div>
                      <div className="bg-blue-50 px-3 py-2 rounded-lg flex-1 min-w-[120px]">
                        <p className="text-xs text-blue-700">
                          <span className="font-semibold">Teaching Days:</span>{" "}
                          {groupedSchedules.length}
                        </p>
                      </div>
                      <div className="bg-green-50 px-3 py-2 rounded-lg flex-1 min-w-[120px]">
                        <p className="text-xs text-green-700">
                          <span className="font-semibold">Total Students:</span>{" "}
                          {schedules.reduce(
                            (sum, schedule) =>
                              sum + (schedule.no_of_students || 0),
                            0,
                          )}
                        </p>
                      </div>
                      <div className="bg-yellow-50 px-3 py-2 rounded-lg flex-1 min-w-[120px]">
                        <p className="text-xs text-yellow-700">
                          <span className="font-semibold">
                            Today's Classes:
                          </span>{" "}
                          {todaysSchedules.length}
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-center py-6 sm:py-8 border-2 border-dashed border-gray-300 rounded-lg">
                  <FaCalendarAlt className="mx-auto text-3xl sm:text-4xl text-gray-400 mb-2 sm:mb-3" />
                  <p className="text-gray-500 font-medium text-sm sm:text-base">
                    No schedule assigned yet
                  </p>
                  <p className="text-gray-400 text-xs sm:text-sm mt-1">
                    Please contact the administrator to assign your teaching
                    schedule
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Attendance Logs Section - Right Column */}
        <div className={role === "instructor" ? "lg:w-1/2" : "w-full"}>
          <div className="bg-white border border-gray-200 rounded-2xl shadow-lg p-4 sm:p-6 h-full">
            {/* Header with Time Filter */}
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-4 sm:mb-6">
              <div>
                <div className="py-2 sm:py-3 text-gray-500 font-medium text-base sm:text-lg">
                  My Attendance Record
                  <span className="text-xs sm:text-sm font-normal text-gray-400 ml-2">
                    ({filteredLogs.length} records)
                  </span>
                </div>
              </div>
            </div>

            {/* Sorting Buttons */}
            <div className="mb-4 sm:mb-6">
              <div className="flex flex-wrap gap-1 bg-gray-100 p-1 rounded-lg w-full md:w-auto">
                {timeFilterButtons.map(({ key, label, icon }) => (
                  <button
                    key={key}
                    onClick={() => {
                      setTimeFilter(key);
                      setCurrentPage(0);
                    }}
                    className={`flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-md text-xs sm:text-sm font-medium transition ${
                      timeFilter === key
                        ? "bg-[#8A2BE2] text-white"
                        : "text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {icon}
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="text-center py-6 sm:py-8">
                <div className="inline-block animate-spin rounded-full h-6 w-6 sm:h-8 sm:w-8 border-t-2 border-b-2 border-[#8A2BE2]"></div>
                <p className="mt-2 text-gray-500 text-sm sm:text-base">
                  Loading logs...
                </p>
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="text-center py-6 sm:py-8 border-2 border-dashed border-gray-300 rounded-lg">
                <p className="text-gray-500 font-medium text-sm sm:text-base">
                  No attendance records found
                </p>
                <p className="text-gray-400 text-xs sm:text-sm mt-1">
                  {timeFilter !== "all"
                    ? `No records for ${timeFilterButtons
                        .find((b) => b.key === timeFilter)
                        ?.label.toLowerCase()}. Scan your RFID card to create your first log entry.`
                    : "Scan your RFID card to create your first log entry."}
                </p>
              </div>
            ) : (
              <>
                {/* Logs Table */}
                <div className="overflow-x-auto rounded-lg border border-gray-200 text-xs sm:text-sm">
                  <table className="min-w-full">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-2 py-1.5 sm:px-4 sm:py-3 text-left font-medium text-gray-700">
                          Date
                        </th>
                        <th className="px-2 py-1.5 sm:px-4 sm:py-3 text-left font-medium text-gray-700">
                          Time
                        </th>
                        <th className="px-2 py-1.5 sm:px-4 sm:py-3 text-left font-medium text-gray-700">
                          Action
                        </th>
                        <th className="px-2 py-1.5 sm:px-4 sm:py-3 text-left font-medium text-gray-700">
                          Purpose
                        </th>
                        <th className="px-2 py-1.5 sm:px-4 sm:py-3 text-left font-medium text-gray-700">
                          Card Number
                        </th>
                        <th className="px-2 py-1.5 sm:px-4 sm:py-3 text-left font-medium text-gray-700">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedLogs.map((log) => {
                        const { date, time } = formatDateTime(log.time_stamp);
                        const purpose = log.metadata?.purpose || "Leave";
                        const isLate = log.metadata?.isLate || false;
                        const minutesLate = log.metadata?.minutesLate || 0;

                        // Get purpose icon
                        const purposeConfig = purposeOptions.find(
                          (opt) => opt.value === purpose,
                        );

                        return (
                          <tr key={log.id} className="border-t border-gray-200">
                            <td className="px-2 py-1.5 sm:px-4 sm:py-3 text-gray-700">
                              {date}
                            </td>
                            <td className="px-2 py-1.5 sm:px-4 sm:py-3 text-gray-600">
                              {time}
                            </td>
                            <td className="px-2 py-1.5 sm:px-4 sm-py-3">
                              <span className="font-semibold">
                                {log.action === "time-in"
                                  ? "Time In"
                                  : "Time Out"}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 sm:px-4 sm-py-3">
                              {purposeConfig ? (
                                <div className="flex items-center gap-1 sm:gap-2">
                                  <span className="text-[#8A2BE2]">
                                    {purposeConfig.icon}
                                  </span>
                                  <span>{purposeConfig.label}</span>
                                </div>
                              ) : purpose === "lecture" ? (
                                <div className="flex items-center gap-1 sm:gap-2">
                                  <span>📝</span>
                                  <span>Lecture</span>
                                </div>
                              ) : (
                                purpose
                              )}
                            </td>
                            <td className="px-2 py-1.5 sm:px-4 sm:py-3 text-gray-700 font-mono">
                              {log.rfid_card?.card_number || "N/A"}
                            </td>
                            <td className="px-2 py-1.5 sm:px-4 sm:py-3">
                              {isLate && minutesLate >= 20 ? (
                                <span className="text-yellow-600 font-semibold">
                                  ⚠ Late ({minutesLate}m)
                                </span>
                              ) : isLate && minutesLate < 20 ? (
                                <span className="text-blue-600 font-semibold">
                                  ⏰ On Time ({minutesLate}m late)
                                </span>
                              ) : (
                                <span className="text-green-600 font-semibold">
                                  ☑ On Time
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex flex-col md:flex-row justify-between items-center mt-4 sm:mt-6 p-3 sm:p-4 bg-gray-50 rounded-lg">
                    <div className="mb-2 md:mb-0">
                      <span className="text-gray-600 text-xs sm:text-sm">
                        Showing {startIndex + 1} to{" "}
                        {Math.min(
                          startIndex + ITEMS_PER_PAGE,
                          filteredLogs.length,
                        )}{" "}
                        of {filteredLogs.length} records
                      </span>
                    </div>

                    <div className="flex items-center space-x-1 sm:space-x-2">
                      <button
                        onClick={handlePrev}
                        disabled={currentPage === 0}
                        className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
                          currentPage === 0
                            ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                            : "bg-[#8A2BE2] text-white hover:bg-[#9b5ded]"
                        }`}
                      >
                        Previous
                      </button>

                      <div className="flex items-center space-x-1">
                        {Array.from(
                          { length: Math.min(5, totalPages) },
                          (_, i) => {
                            let pageNum;
                            if (totalPages <= 5) {
                              pageNum = i;
                            } else if (currentPage <= 2) {
                              pageNum = i;
                            } else if (currentPage >= totalPages - 3) {
                              pageNum = totalPages - 5 + i;
                            } else {
                              pageNum = currentPage - 2 + i;
                            }

                            return (
                              <button
                                key={pageNum}
                                onClick={() => handlePageClick(pageNum)}
                                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
                                  currentPage === pageNum
                                    ? "bg-[#8A2BE2] text-white"
                                    : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                                }`}
                              >
                                {pageNum + 1}
                              </button>
                            );
                          },
                        )}

                        {totalPages > 5 && (
                          <span className="text-gray-500 px-1 sm:px-2">
                            ...
                          </span>
                        )}
                      </div>

                      <button
                        onClick={handleNext}
                        disabled={currentPage === totalPages - 1}
                        className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
                          currentPage === totalPages - 1
                            ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                            : "bg-[#8A2BE2] text-white hover:bg-[#9b5ded]"
                        }`}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(-5px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fadeIn {
          animation: fadeIn 0.15s ease-in-out;
        }
      `}</style>
    </div>
  );
};

export default Dashboard;
