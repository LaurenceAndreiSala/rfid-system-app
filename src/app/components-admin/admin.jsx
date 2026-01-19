"use client";

import React, { useState, useEffect } from "react";
import { FaUsers, FaClipboardList } from "react-icons/fa";
import { motion, AnimatePresence } from "framer-motion";
import AdminLayout from "../components-admin/AdminLayout";
import { supabase } from "../supabaseClient";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

// Subcomponent: Student Management Page
const StudentManagement = ({ onBack }) => (
  <motion.div
    initial={{ opacity: 0, y: 15 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: 15 }}
    transition={{ duration: 0.3 }}
    className="bg-white p-6 rounded-lg shadow-lg"
  >
    <h2 className="text-2xl font-semibold text-gray-800 mb-4">
      👩‍🎓 Student Management
    </h2>
    <p className="text-gray-600 mb-6">
      This is where you can manage student records, attendance, and related
      data.
    </p>
    <button
      onClick={onBack}
      className="px-4 py-2 bg-[#8A2BE2] text-white rounded hover:bg-[#9b5ded] transition"
    >
      ← Back to Dashboard
    </button>
  </motion.div>
);

const AdminDashboard = () => {
  const [activePage, setActivePage] = useState("dashboard");

  // Dashboard stats
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalActivity, setTotalActivity] = useState(0);

  // Logs and chart data
  const [logs, setLogs] = useState([]);
  const [lineData, setLineData] = useState([]);
  const [selectedTimeRange, setSelectedTimeRange] = useState("30"); // "7", "30", "90", "all"
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      setIsLoading(true);
      try {
        // Fetch counts (removed student count)
        const { count: usersCount, error: usersError } = await supabase
          .from("users")
          .select("*", { count: "exact", head: true });
        if (usersError) throw usersError;
        setTotalUsers(usersCount || 0);

        // Calculate date range based on selection
        let startDate = new Date();
        switch (selectedTimeRange) {
          case "7":
            startDate.setDate(startDate.getDate() - 7);
            break;
          case "30":
            startDate.setDate(startDate.getDate() - 30);
            break;
          case "90":
            startDate.setDate(startDate.getDate() - 90);
            break;
          case "all":
            // Get the earliest log date
            const { data: earliestLog } = await supabase
              .from("log")
              .select("time_stamp")
              .order("time_stamp", { ascending: true })
              .limit(1);
            if (earliestLog && earliestLog[0]) {
              startDate = new Date(earliestLog[0].time_stamp);
            } else {
              startDate.setDate(startDate.getDate() - 30); // Default to 30 days if no logs
            }
            break;
          default:
            startDate.setDate(startDate.getDate() - 30);
        }

        const startDateStr = startDate.toISOString().split("T")[0];

        // Fetch logs with time filter
        let query = supabase
          .from("log")
          .select("time_stamp, action")
          .order("time_stamp", { ascending: false });

        if (selectedTimeRange !== "all") {
          query = query.gte("time_stamp", `${startDateStr}T00:00:00`);
        }

        const { data: logsData, error: logsError } = await query;
        if (logsError) throw logsError;
        setTotalActivity(logsData?.length || 0);
        setLogs(logsData || []);

        // Generate daily activity data for the chart
        if (logsData && logsData.length > 0) {
          const today = new Date();
          const endDate = today;

          // Calculate all dates in the range
          const allDates = [];
          const currentDate = new Date(startDate);

          while (currentDate <= endDate) {
            allDates.push(new Date(currentDate));
            currentDate.setDate(currentDate.getDate() + 1);
          }

          // Count logs per day
          const dailyCounts = allDates.map((date) => {
            const dateStr = date.toISOString().split("T")[0];
            const dayLogs = logsData.filter((log) =>
              log.time_stamp.startsWith(dateStr),
            );

            // Count time-ins and time-outs separately
            const timeIns = dayLogs.filter(
              (log) => log.action === "time-in",
            ).length;
            const timeOuts = dayLogs.filter(
              (log) => log.action === "time-out",
            ).length;

            return {
              date: dateStr,
              period: formatChartDate(date, selectedTimeRange),
              total: dayLogs.length,
              timeIn: timeIns,
              timeOut: timeOuts,
              dayOfWeek: date.toLocaleDateString("en-US", { weekday: "short" }),
              fullDate: date.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              }),
            };
          });

          setLineData(dailyCounts);
        } else {
          setLineData([]);
        }
      } catch (err) {
        console.error("Error fetching dashboard data:", err.message);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDashboardData();
  }, [selectedTimeRange]);

  // Format date for chart based on time range
  const formatChartDate = (date, timeRange) => {
    const dateObj = new Date(date);

    switch (timeRange) {
      case "7":
        // For 7 days: Show day name and date
        return dateObj.toLocaleDateString("en-US", {
          weekday: "short",
          day: "numeric",
        });
      case "30":
        // For 30 days: Show date (e.g., Jan 15)
        return dateObj.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        });
      case "90":
        // For 90 days: Show month and week number
        const weekNumber = Math.ceil(dateObj.getDate() / 7);
        return `${dateObj.toLocaleDateString("en-US", {
          month: "short",
        })} W${weekNumber}`;
      case "all":
        // For all time: Show month and year
        return dateObj.toLocaleDateString("en-US", {
          month: "short",
          year: "numeric",
        });
      default:
        return dateObj.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        });
    }
  };

  // Time range options
  const timeRangeOptions = [
    { value: "7", label: "Last 7 Days" },
    { value: "30", label: "Last 30 Days" },
    { value: "90", label: "Last 90 Days" },
    { value: "all", label: "All Time" },
  ];

  // Custom tooltip for the chart
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-3 border border-gray-200 rounded shadow-lg">
          <p className="font-semibold text-gray-800">
            {payload[0]?.payload.fullDate}
          </p>
          <p className="text-sm text-gray-600">
            Day: {payload[0]?.payload.dayOfWeek}
          </p>
          <p className="text-sm">
            <span className="font-medium">Total Activities:</span>{" "}
            {payload[0]?.payload.total}
          </p>
          <p className="text-sm">
            <span className="text-green-600">Time Ins:</span>{" "}
            {payload[0]?.payload.timeIn}
          </p>
          <p className="text-sm">
            <span className="text-red-600">Time Outs:</span>{" "}
            {payload[0]?.payload.timeOut}
          </p>
        </div>
      );
    }
    return null;
  };

  // Card animation variants
  const cardVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: (i) => ({
      opacity: 1,
      y: 0,
      transition: {
        delay: i * 0.1,
        duration: 0.5,
        type: "spring",
        stiffness: 80,
      },
    }),
  };

  return (
    <AdminLayout>
      <div className="flex flex-col h-full bg-gray-100 p-6 overflow-y-auto">
        <AnimatePresence mode="wait">
          {activePage === "dashboard" && (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 15 }}
              transition={{ duration: 0.3 }}
            >
              {/* Overview Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-6 mb-6">
                {[
                  {
                    title: "Total Users",
                    value: totalUsers,
                    icon: <FaUsers className="w-8 h-8 text-white" />,
                    bg: "#9b5ded",
                  },
                  {
                    title: "Total Activity",
                    value: totalActivity,
                    icon: <FaClipboardList className="w-8 h-8 text-white" />,
                    bg: "#b266f2",
                  },
                ].map((card, index) => (
                  <motion.div
                    key={card.title}
                    className="shadow rounded-lg p-4 flex items-center justify-between"
                    style={{ backgroundColor: card.bg }}
                    custom={index}
                    initial="hidden"
                    animate="visible"
                    variants={cardVariants}
                  >
                    <div>
                      <p className="text-white">{card.title}</p>
                      <h2 className="text-2xl font-bold text-white">
                        {card.value}
                      </h2>
                    </div>
                    {card.icon}
                  </motion.div>
                ))}
              </div>

              {/* Line Chart Section */}
              <div className="bg-white shadow rounded-lg p-6 mb-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6">
                  <div className="flex items-center gap-2 mb-4 sm:mb-0">
                    <FaClipboardList className="text-[#9b5ded]" />
                    <h3 className="font-semibold text-gray-700">
                      Daily Activity Overview
                    </h3>
                  </div>

                  {/* Time Range Selector */}
                  <div className="flex flex-wrap gap-2">
                    {timeRangeOptions.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => setSelectedTimeRange(option.value)}
                        className={`px-3 py-1.5 rounded-md text-sm font-medium transition ${
                          selectedTimeRange === option.value
                            ? "bg-[#8A2BE2] text-white"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {isLoading ? (
                  <div className="flex justify-center items-center h-64">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[#8A2BE2]"></div>
                    <p className="ml-3 text-gray-500">Loading chart data...</p>
                  </div>
                ) : lineData.length > 0 ? (
                  <div style={{ width: "100%", height: 400 }}>
                    <ResponsiveContainer>
                      <LineChart
                        data={lineData}
                        margin={{ top: 10, right: 30, left: 0, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis
                          dataKey="period"
                          stroke="#666"
                          angle={-45}
                          textAnchor="end"
                          height={60}
                          interval={0}
                          tick={{ fontSize: 12 }}
                        />
                        <YAxis
                          stroke="#666"
                          label={{
                            value: "Activities",
                            angle: -90,
                            position: "insideLeft",
                            offset: -10,
                            style: { textAnchor: "middle" },
                          }}
                        />
                        <Tooltip content={<CustomTooltip />} />
                        <Line
                          type="monotone"
                          dataKey="total"
                          name="Total Activities"
                          stroke="#8A2BE2"
                          strokeWidth={3}
                          dot={{ r: 4 }}
                          activeDot={{ r: 6 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="timeIn"
                          name="Time In"
                          stroke="#10b981"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="timeOut"
                          name="Time Out"
                          stroke="#ef4444"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="text-center py-12 border-2 border-dashed border-gray-300 rounded-lg">
                    <FaClipboardList className="mx-auto text-4xl text-gray-400 mb-3" />
                    <p className="text-gray-500 font-medium">
                      No activity data available
                    </p>
                    <p className="text-gray-400 text-sm mt-1">
                      No attendance records found for the selected time period
                    </p>
                  </div>
                )}

                {/* Chart Legend */}
                {lineData.length > 0 && (
                  <div className="flex flex-wrap gap-4 mt-6 justify-center">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-[#8A2BE2]"></div>
                      <span className="text-sm text-gray-600">
                        Total Activities
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-green-500"></div>
                      <span className="text-sm text-gray-600">Time In</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-red-500"></div>
                      <span className="text-sm text-gray-600">Time Out</span>
                    </div>
                  </div>
                )}

                {/* Summary Statistics */}
                {lineData.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-gray-200">
                    <div className="bg-purple-50 p-4 rounded-lg">
                      <p className="text-sm text-purple-700 font-medium">
                        Average Daily Activities
                      </p>
                      <p className="text-xl font-bold text-purple-800">
                        {Math.round(
                          lineData.reduce((sum, day) => sum + day.total, 0) /
                            lineData.length,
                        )}
                      </p>
                    </div>
                    <div className="bg-green-50 p-4 rounded-lg">
                      <p className="text-sm text-green-700 font-medium">
                        Total Time Ins
                      </p>
                      <p className="text-xl font-bold text-green-800">
                        {lineData.reduce((sum, day) => sum + day.timeIn, 0)}
                      </p>
                    </div>
                    <div className="bg-red-50 p-4 rounded-lg">
                      <p className="text-sm text-red-700 font-medium">
                        Total Time Outs
                      </p>
                      <p className="text-xl font-bold text-red-800">
                        {lineData.reduce((sum, day) => sum + day.timeOut, 0)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activePage === "studentManagement" && (
            <StudentManagement
              key="studentManagement"
              onBack={() => setActivePage("dashboard")}
            />
          )}
        </AnimatePresence>
      </div>
    </AdminLayout>
  );
};

export default AdminDashboard;
