"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  FaUserPlus,
  FaEdit,
  FaTrash,
  FaTimes,
  FaSearch,
  FaCalendar,
  FaChevronLeft,
  FaChevronRight,
  FaCheckCircle,
  FaUser,
} from "react-icons/fa";
import { supabase } from "../supabaseClient";

const InstructorManagement = () => {
  const [instructors, setInstructors] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filteredInstructors, setFilteredInstructors] = useState([]);
  const [selectedInstructor, setSelectedInstructor] = useState(null);
  const [schedules, setSchedules] = useState([]);

  // Pagination for schedules
  const [currentPage, setCurrentPage] = useState(1);
  const [schedulesPerPage] = useState(2);
  const [totalPages, setTotalPages] = useState(1);

  // Success modal state
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  // Delete confirmation modal state for schedules
  const [isDeleteScheduleModalOpen, setIsDeleteScheduleModalOpen] =
    useState(false);
  const [scheduleToDelete, setScheduleToDelete] = useState(null);

  // Delete confirmation modal state for instructors
  const [isDeleteInstructorModalOpen, setIsDeleteInstructorModalOpen] =
    useState(false);
  const [instructorToDelete, setInstructorToDelete] = useState(null);

  const [newInstructor, setNewInstructor] = useState({
    first_name: "",
    last_name: "",
    email: "",
    contact_number: "",
    rfid_card: "",
    password: "",
  });

  const [editInstructor, setEditInstructor] = useState({
    id: "",
    first_name: "",
    last_name: "",
    email: "",
    contact_number: "",
    rfid_card: "",
  });

  const [newSchedule, setNewSchedule] = useState({
    instructor_id: "",
    day_of_week: "Monday",
    start_time: "08:00",
    end_time: "09:00",
    subject: "",
    room: "",
    no_of_students: 0,
  });

  const [scheduleError, setScheduleError] = useState("");

  // Use refs for realtime subscriptions
  const selectedInstructorRef = useRef(selectedInstructor);
  const isScheduleModalOpenRef = useRef(isScheduleModalOpen);

  // Update refs when state changes
  useEffect(() => {
    selectedInstructorRef.current = selectedInstructor;
    isScheduleModalOpenRef.current = isScheduleModalOpen;
  }, [selectedInstructor, isScheduleModalOpen]);

  useEffect(() => {
    fetchInstructors();
  }, []);

  // Setup realtime subscriptions - FIXED: No dependencies
  useEffect(() => {
    // Setup realtime subscription for instructors
    const instructorChannel = supabase
      .channel("instructor-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "users",
          filter: "role=eq.instructor",
        },
        (payload) => {
          console.log("Instructor table updated:", payload);
          fetchInstructors();
        },
      )
      .subscribe();

    // Setup realtime subscription for schedules
    const scheduleChannel = supabase
      .channel("schedule-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "schedule",
        },
        (payload) => {
          console.log("Schedule table updated:", payload);
          // Refresh schedules if we have a selected instructor
          if (selectedInstructorRef.current && isScheduleModalOpenRef.current) {
            fetchSchedules(selectedInstructorRef.current.id);
          }
          // Always refresh instructors to update schedule counts
          fetchInstructors();
        },
      )
      .subscribe();

    // Setup realtime subscription for RFID cards
    const rfidChannel = supabase
      .channel("rfid-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rfid_card",
        },
        (payload) => {
          console.log("RFID table updated:", payload);
          fetchInstructors();
        },
      )
      .subscribe();

    // Cleanup function
    return () => {
      supabase.removeChannel(instructorChannel);
      supabase.removeChannel(scheduleChannel);
      supabase.removeChannel(rfidChannel);
    };
  }, []); // Empty dependency array - FIXED

  useEffect(() => {
    const filtered = instructors.filter((inst) =>
      `${inst.first_name} ${inst.last_name} ${inst.email} ${inst.contact_number}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase()),
    );
    setFilteredInstructors(filtered);
  }, [searchQuery, instructors]);

  // Update pagination when schedules change
  useEffect(() => {
    if (schedules.length > 0) {
      const totalPages = Math.ceil(schedules.length / schedulesPerPage);
      setTotalPages(totalPages);
      // Reset to page 1 if current page exceeds total pages
      if (currentPage > totalPages) {
        setCurrentPage(1);
      }
    } else {
      setTotalPages(1);
      setCurrentPage(1);
    }
  }, [schedules, schedulesPerPage]);

  // Get current schedules for pagination
  const getCurrentSchedules = () => {
    const indexOfLastSchedule = currentPage * schedulesPerPage;
    const indexOfFirstSchedule = indexOfLastSchedule - schedulesPerPage;
    return schedules.slice(indexOfFirstSchedule, indexOfLastSchedule);
  };

  // Helper function to add one hour to a time string
  const addOneHour = (timeString) => {
    const [hours, minutes] = timeString.split(":").map(Number);
    let newHours = hours + 1;
    if (newHours >= 24) {
      newHours = 23;
      return "23:59";
    }
    return `${newHours.toString().padStart(2, "0")}:${minutes
      .toString()
      .padStart(2, "0")}`;
  };

  const fetchInstructors = async () => {
    const { data, error } = await supabase
      .from("users")
      .select(
        `
        *,
        rfid_card (
          card_number
        ),
        schedule (
          id,
          day_of_week,
          start_time,
          end_time,
          subject
        )
      `,
      )
      .eq("role", "instructor")
      .order("created_at", { ascending: false });

    if (!error) {
      setInstructors(data || []);
    }
  };

  const fetchSchedules = async (instructorId) => {
    const { data, error } = await supabase
      .from("schedule")
      .select("*")
      .eq("instructor_id", instructorId)
      .order("day_of_week, start_time");

    if (!error) {
      setSchedules(data || []);
    }
  };

  // Get schedule count and display for each instructor
  const getScheduleDisplay = (instructor) => {
    if (!instructor.schedule || instructor.schedule.length === 0) {
      return "No schedule";
    }
    const count = instructor.schedule.length;
    const firstSchedule = instructor.schedule[0];
    const day = firstSchedule.day_of_week;
    const time = `${firstSchedule.start_time} - ${firstSchedule.end_time}`;

    return (
      <div className="flex flex-col">
        <span className="text-sm font-medium">{count} schedule(s)</span>
        <span className="text-xs text-gray-500">
          {day}: {time}
        </span>
        {firstSchedule.subject && (
          <span className="text-xs text-gray-500">{firstSchedule.subject}</span>
        )}
      </div>
    );
  };

  // ADD INSTRUCTOR FUNCTION
  const handleAddInstructor = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Create auth user
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: newInstructor.email,
        password: newInstructor.password,
        options: {
          data: {
            first_name: newInstructor.first_name,
            last_name: newInstructor.last_name,
            contact_number: newInstructor.contact_number,
            role: "instructor",
          },
        },
      });

      if (authError) {
        alert(authError.message);
        setLoading(false);
        return;
      }

      if (!authData?.user?.id) {
        alert("User creation failed.");
        setLoading(false);
        return;
      }

      const instructorId = authData.user.id;

      // Insert into users table
      const { error: dbError } = await supabase.from("users").insert([
        {
          id: instructorId,
          email: newInstructor.email,
          first_name: newInstructor.first_name,
          last_name: newInstructor.last_name,
          full_name: `${newInstructor.first_name} ${newInstructor.last_name}`,
          contact_number: newInstructor.contact_number,
          role: "instructor",
        },
      ]);

      if (dbError) {
        alert("Failed to save instructor in users table: " + dbError.message);
        setLoading(false);
        return;
      }

      // Insert RFID card if provided
      if (newInstructor.rfid_card.trim()) {
        const { error: rfidError } = await supabase.from("rfid_card").insert([
          {
            card_number: newInstructor.rfid_card,
            users_id: instructorId,
          },
        ]);

        if (rfidError) {
          alert(
            "Note: Instructor added but RFID card registration failed: " +
              rfidError.message,
          );
        }
      }

      // Show success modal
      setSuccessMessage("Instructor added successfully!");
      setIsSuccessModalOpen(true);
      setIsModalOpen(false);

      setNewInstructor({
        first_name: "",
        last_name: "",
        email: "",
        contact_number: "",
        rfid_card: "",
        password: "",
      });

      // Auto close success modal after 3 seconds
      setTimeout(() => {
        setIsSuccessModalOpen(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      alert("Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  // EDIT INSTRUCTOR FUNCTION
  const handleEditInstructor = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Update user in users table
      const { error: userError } = await supabase
        .from("users")
        .update({
          first_name: editInstructor.first_name,
          last_name: editInstructor.last_name,
          full_name: `${editInstructor.first_name} ${editInstructor.last_name}`,
          email: editInstructor.email,
          contact_number: editInstructor.contact_number,
        })
        .eq("id", editInstructor.id);

      if (userError) {
        alert("Failed to update instructor: " + userError.message);
        setLoading(false);
        return;
      }

      // Update RFID card
      if (editInstructor.rfid_card.trim()) {
        // Check if RFID card already exists for this user
        const { data: existingRfid } = await supabase
          .from("rfid_card")
          .select("*")
          .eq("users_id", editInstructor.id)
          .single();

        if (existingRfid) {
          // Update existing RFID card
          const { error: rfidUpdateError } = await supabase
            .from("rfid_card")
            .update({ card_number: editInstructor.rfid_card })
            .eq("users_id", editInstructor.id);

          if (rfidUpdateError) {
            alert("Failed to update RFID card: " + rfidUpdateError.message);
          }
        } else {
          // Insert new RFID card
          const { error: rfidInsertError } = await supabase
            .from("rfid_card")
            .insert([
              {
                card_number: editInstructor.rfid_card,
                users_id: editInstructor.id,
              },
            ]);

          if (rfidInsertError) {
            alert("Failed to add RFID card: " + rfidInsertError.message);
          }
        }
      } else {
        // Remove RFID card if empty
        const { error: rfidDeleteError } = await supabase
          .from("rfid_card")
          .delete()
          .eq("users_id", editInstructor.id);

        if (rfidDeleteError) {
          console.log("No RFID card to remove or error:", rfidDeleteError);
        }
      }

      // Show success modal
      setSuccessMessage("Instructor updated successfully!");
      setIsSuccessModalOpen(true);
      setIsEditModalOpen(false);

      // Auto close success modal after 3 seconds
      setTimeout(() => {
        setIsSuccessModalOpen(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      alert("Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  // Open delete instructor confirmation modal
  const openDeleteInstructorModal = (instructor) => {
    setInstructorToDelete(instructor);
    setIsDeleteInstructorModalOpen(true);
  };

  // Close delete instructor confirmation modal
  const closeDeleteInstructorModal = () => {
    setInstructorToDelete(null);
    setIsDeleteInstructorModalOpen(false);
  };

  // DELETE INSTRUCTOR FUNCTION
  const handleDeleteInstructorConfirm = async () => {
    if (!instructorToDelete) return;

    setLoading(true);

    try {
      // First, delete associated RFID card
      const { error: rfidError } = await supabase
        .from("rfid_card")
        .delete()
        .eq("users_id", instructorToDelete.id);

      if (rfidError) {
        console.log("Error deleting RFID card:", rfidError);
      }

      // Delete associated schedules
      const { error: scheduleError } = await supabase
        .from("schedule")
        .delete()
        .eq("instructor_id", instructorToDelete.id);

      if (scheduleError) {
        console.log("Error deleting schedules:", scheduleError);
      }

      // Delete from users table
      const { error: userError } = await supabase
        .from("users")
        .delete()
        .eq("id", instructorToDelete.id);

      if (userError) {
        alert("Failed to delete instructor: " + userError.message);
        setLoading(false);
        return;
      }

      // Show success modal
      setSuccessMessage("Instructor deleted successfully!");
      setIsSuccessModalOpen(true);

      // Auto close success modal after 3 seconds
      setTimeout(() => {
        setIsSuccessModalOpen(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      alert("Something went wrong while deleting the instructor.");
    } finally {
      setLoading(false);
      closeDeleteInstructorModal();
    }
  };

  // OPEN EDIT MODAL FUNCTION
  const openEditModal = (instructor) => {
    setEditInstructor({
      id: instructor.id,
      first_name: instructor.first_name || "",
      last_name: instructor.last_name || "",
      email: instructor.email || "",
      contact_number: instructor.contact_number || "",
      rfid_card: instructor.rfid_card?.[0]?.card_number || "",
    });
    setIsEditModalOpen(true);
  };

  // VALIDATE SCHEDULE TIME FUNCTION
  const validateScheduleTime = (startTime, endTime) => {
    const [startHour, startMinute] = startTime.split(":").map(Number);
    const [endHour, endMinute] = endTime.split(":").map(Number);

    // Convert to total minutes for comparison
    const startTotal = startHour * 60 + startMinute;
    const endTotal = endHour * 60 + endMinute;

    // Check if end time is at least 30 minutes after start time
    if (endTotal <= startTotal) {
      return "End time must be after start time";
    }

    if (endTotal - startTotal < 30) {
      return "Schedule must be at least 30 minutes long";
    }

    // Check if within reasonable hours (6 AM to 10 PM)
    if (startTotal < 360 || endTotal > 1320) {
      return "Schedule must be between 6:00 AM and 10:00 PM";
    }

    return "";
  };

  // HANDLE ASSIGN SCHEDULE FUNCTION - FIXED VERSION
  const handleAssignSchedule = async (e) => {
    e.preventDefault();
    setLoading(true);
    setScheduleError("");

    // Validate time range
    const timeError = validateScheduleTime(
      newSchedule.start_time,
      newSchedule.end_time,
    );
    if (timeError) {
      setScheduleError(timeError);
      setLoading(false);
      return;
    }

    try {
      const scheduleData = {
        instructor_id: newSchedule.instructor_id,
        day_of_week: newSchedule.day_of_week,
        start_time: newSchedule.start_time,
        end_time: newSchedule.end_time,
        subject: newSchedule.subject || null,
        room: newSchedule.room || null,
        no_of_students: newSchedule.no_of_students || 0,
      };

      const { error } = await supabase.from("schedule").insert([scheduleData]);

      if (error) {
        // Handle specific constraint violations
        if (error.message.includes("schedule_time_check")) {
          setScheduleError(
            "Invalid time range. Please ensure end time is after start time and schedule duration is reasonable.",
          );
        } else if (error.message.includes("unique")) {
          setScheduleError(
            "A schedule already exists for this instructor at this time.",
          );
        } else {
          setScheduleError("Failed to assign schedule: " + error.message);
        }
        setLoading(false);
        return;
      }

      // Show success modal
      setSuccessMessage("Schedule assigned successfully!");
      setIsSuccessModalOpen(true);

      // Reset form with safe default times
      setNewSchedule({
        instructor_id: newSchedule.instructor_id,
        day_of_week: "Monday",
        start_time: "08:00",
        end_time: "09:00", // Changed from 17:00 to 09:00 to ensure end > start
        subject: "",
        room: "",
        no_of_students: 0,
      });
      setScheduleError("");

      // Auto close success modal after 3 seconds
      setTimeout(() => {
        setIsSuccessModalOpen(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      setScheduleError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const openScheduleModal = (instructor) => {
    setSelectedInstructor(instructor);
    setNewSchedule({
      instructor_id: instructor.id,
      day_of_week: "Monday",
      start_time: "08:00",
      end_time: "09:00", // Changed from 17:00 to 09:00
      subject: "",
      room: "",
      no_of_students: 0,
    });
    setScheduleError("");
    fetchSchedules(instructor.id);
    setIsScheduleModalOpen(true);
    setCurrentPage(1); // Reset to first page when opening modal
  };

  // Open delete confirmation modal for schedule
  const openDeleteScheduleModal = (schedule) => {
    setScheduleToDelete(schedule);
    setIsDeleteScheduleModalOpen(true);
  };

  // Close delete confirmation modal
  const closeDeleteScheduleModal = () => {
    setScheduleToDelete(null);
    setIsDeleteScheduleModalOpen(false);
  };

  // Handle schedule deletion after confirmation
  const handleDeleteScheduleConfirm = async () => {
    if (!scheduleToDelete) return;

    const { error } = await supabase
      .from("schedule")
      .delete()
      .eq("id", scheduleToDelete.id);

    if (error) {
      alert("Failed to delete schedule: " + error.message);
    } else {
      // Show success modal
      setSuccessMessage("Schedule deleted successfully!");
      setIsSuccessModalOpen(true);

      // Auto close success modal after 3 seconds
      setTimeout(() => {
        setIsSuccessModalOpen(false);
      }, 3000);
    }

    closeDeleteScheduleModal();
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

  const closeScheduleModal = () => {
    setIsScheduleModalOpen(false);
    setCurrentPage(1);
    setSchedules([]);
    setScheduleError("");
  };

  // Close success modal manually (user can still click outside to close)
  const closeSuccessModal = () => {
    setIsSuccessModalOpen(false);
  };

  return (
    <div className="p-6 text-black">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Instructor Management</h1>
          <p className="text-sm text-gray-500">
            Manage instructor profiles and information
          </p>
        </div>

        <div className="flex gap-3 mt-4 md:mt-0">
          <div className="relative">
            <FaSearch className="absolute left-3 top-2.5 text-gray-400" />
            <input
              className="border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm"
              placeholder="Search instructor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 bg-[#8A2BE2] text-white px-4 py-2 rounded-xl hover:bg-[#9b5ded] transition"
          >
            <FaUserPlus /> Add Instructor
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto bg-white rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left">Instructor</th>
              <th className="px-6 py-3 text-left">Contact</th>
              <th className="px-6 py-3 text-left">RFID Card</th>
              <th className="px-6 py-3 text-left">Role</th>
              <th className="px-6 py-3 text-left">Schedule</th>
              <th className="px-6 py-3 text-center">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredInstructors.map((inst) => (
              <tr key={inst.id} className="border-t hover:bg-gray-50">
                <td className="px-6 py-4 font-semibold">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center text-purple-700 font-semibold">
                      {inst.first_name?.charAt(0)}
                      {inst.last_name?.charAt(0)}
                    </div>
                    <div>
                      <div className="font-semibold">
                        {inst.first_name} {inst.last_name}
                      </div>
                      <div className="text-xs text-gray-500">
                        ID: {inst.id.substring(0, 8)}...
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="font-medium">{inst.email}</div>
                  <div className="text-xs text-gray-500">
                    {inst.contact_number || "No contact"}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2">
                    {inst.rfid_card?.[0]?.card_number ? (
                      <>
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span className="font-medium">
                          {inst.rfid_card[0].card_number}
                        </span>
                      </>
                    ) : (
                      <span className="text-gray-400 italic">Not assigned</span>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                    <span className="capitalize">Instructor</span>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex flex-col">
                    {getScheduleDisplay(inst)}
                    <button
                      onClick={() => openScheduleModal(inst)}
                      className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800 mt-1"
                    >
                      <FaCalendar className="text-xs" /> Manage Schedule
                    </button>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex gap-2 justify-center">
                    <button
                      onClick={() => openEditModal(inst)}
                      className="p-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                      title="Edit Instructor"
                    >
                      <FaEdit />
                    </button>
                    <button
                      onClick={() => openDeleteInstructorModal(inst)}
                      className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                      title="Delete Instructor"
                      disabled={loading}
                    >
                      <FaTrash />
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            {filteredInstructors.length === 0 && (
              <tr>
                <td colSpan="6" className="text-center py-8 text-gray-500">
                  <div className="flex flex-col items-center justify-center">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-3">
                      <FaUserPlus className="text-2xl text-gray-400" />
                    </div>
                    <p className="text-gray-600 font-medium">
                      No instructors found
                    </p>
                    <p className="text-gray-400 text-sm mt-1">
                      {searchQuery
                        ? "Try a different search term"
                        : "Add your first instructor to get started"}
                    </p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Success Modal - Auto-closes after 3 seconds */}
      {isSuccessModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[100]">
          <div className="bg-white rounded-2xl p-8 w-full max-w-md relative animate-fadeIn">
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
            </div>
          </div>
        </div>
      )}

      {/* Delete Instructor Confirmation Modal */}
      {isDeleteInstructorModalOpen && instructorToDelete && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[120]">
          <div className="bg-white rounded-2xl p-8 w-full max-w-md relative animate-fadeIn">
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
                Do you want to delete this instructor?
              </p>

              {/* Instructor details */}
              <div className="bg-gray-50 p-4 rounded-lg mb-6">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center text-purple-700 font-semibold text-lg">
                    {instructorToDelete.first_name?.charAt(0)}
                    {instructorToDelete.last_name?.charAt(0)}
                  </div>
                  <div className="text-left">
                    <p className="font-medium text-gray-800">
                      {instructorToDelete.first_name}{" "}
                      {instructorToDelete.last_name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {instructorToDelete.email}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-left">
                  <div>
                    <p className="text-xs text-gray-500">Contact</p>
                    <p className="text-sm font-medium">
                      {instructorToDelete.contact_number || "Not provided"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">RFID Card</p>
                    <p className="text-sm font-medium">
                      {instructorToDelete.rfid_card?.[0]?.card_number ||
                        "Not assigned"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Schedules</p>
                    <p className="text-sm font-medium">
                      {instructorToDelete.schedule?.length || 0} schedule(s)
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Role</p>
                    <p className="text-sm font-medium">Instructor</p>
                  </div>
                </div>

                <div className="mt-4 p-3 bg-red-50 rounded-lg">
                  <p className="text-sm text-red-600 font-medium">
                    ⚠️ Warning: This action cannot be undone!
                  </p>
                  <p className="text-xs text-red-500 mt-1">
                    All associated schedules and RFID cards will be deleted.
                  </p>
                </div>
              </div>

              <div className="flex justify-center gap-3">
                <button
                  onClick={closeDeleteInstructorModal}
                  className="px-5 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteInstructorConfirm}
                  className="px-5 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition text-sm font-medium flex items-center gap-2"
                >
                  <FaTrash className="text-sm" />
                  Yes, Delete Instructor
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Schedule Confirmation Modal */}
      {isDeleteScheduleModalOpen && scheduleToDelete && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[110]">
          <div className="bg-white rounded-2xl p-8 w-full max-w-md relative animate-fadeIn">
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
                Do you want to delete this schedule?
              </p>

              {/* Schedule details */}
              <div className="bg-gray-50 p-4 rounded-lg mb-6 text-left">
                <p className="font-medium text-gray-800 mb-1">
                  {scheduleToDelete.day_of_week} • {scheduleToDelete.start_time}{" "}
                  - {scheduleToDelete.end_time}
                </p>
                {scheduleToDelete.subject && (
                  <p className="text-sm text-gray-600 mb-1">
                    <span className="font-medium">Subject:</span>{" "}
                    {scheduleToDelete.subject}
                  </p>
                )}
                {scheduleToDelete.room && (
                  <p className="text-sm text-gray-600">
                    <span className="font-medium">Room:</span>{" "}
                    {scheduleToDelete.room}
                  </p>
                )}
                {scheduleToDelete.no_of_students > 0 && (
                  <p className="text-sm text-gray-600">
                    <span className="font-medium">Students:</span>{" "}
                    {scheduleToDelete.no_of_students}
                  </p>
                )}
              </div>

              <div className="flex justify-center gap-3">
                <button
                  onClick={closeDeleteScheduleModal}
                  className="px-5 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteScheduleConfirm}
                  className="px-5 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition text-sm font-medium flex items-center gap-2"
                >
                  <FaTrash className="text-sm" />
                  Yes, Delete Schedule
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Instructor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-8 w-full max-w-2xl relative">
            <FaTimes
              className="absolute top-4 right-4 cursor-pointer text-gray-500 hover:text-gray-700"
              onClick={() => setIsModalOpen(false)}
            />

            <h2 className="text-xl font-semibold mb-6">Add New Instructor</h2>

            <form
              onSubmit={handleAddInstructor}
              className="grid grid-cols-1 md:grid-cols-2 gap-6"
            >
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  First Name *
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter first name"
                  value={newInstructor.first_name}
                  onChange={(e) =>
                    setNewInstructor({
                      ...newInstructor,
                      first_name: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Last Name *
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter last name"
                  value={newInstructor.last_name}
                  onChange={(e) =>
                    setNewInstructor({
                      ...newInstructor,
                      last_name: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter email address"
                  value={newInstructor.email}
                  onChange={(e) =>
                    setNewInstructor({
                      ...newInstructor,
                      email: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Contact Number *
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter contact number"
                  value={newInstructor.contact_number}
                  onChange={(e) =>
                    setNewInstructor({
                      ...newInstructor,
                      contact_number: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  RFID Card Number (Optional)
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter RFID card number"
                  value={newInstructor.rfid_card}
                  onChange={(e) =>
                    setNewInstructor({
                      ...newInstructor,
                      rfid_card: e.target.value,
                    })
                  }
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Password *
                </label>
                <input
                  type="password"
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter password (min. 6 characters)"
                  value={newInstructor.password}
                  onChange={(e) =>
                    setNewInstructor({
                      ...newInstructor,
                      password: e.target.value,
                    })
                  }
                  required
                  minLength="6"
                />
              </div>

              <div className="md:col-span-2 flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 bg-gray-200 rounded-lg hover:bg-gray-300 transition font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 bg-[#8A2BE2] text-white rounded-lg hover:bg-[#9b5ded] transition font-medium disabled:opacity-50"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Adding...
                    </span>
                  ) : (
                    "Add Instructor"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Instructor Modal */}
      {isEditModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-8 w-full max-w-2xl relative">
            <FaTimes
              className="absolute top-4 right-4 cursor-pointer text-gray-500 hover:text-gray-700"
              onClick={() => setIsEditModalOpen(false)}
            />

            <h2 className="text-xl font-semibold mb-6">Edit Instructor</h2>

            <form
              onSubmit={handleEditInstructor}
              className="grid grid-cols-1 md:grid-cols-2 gap-6"
            >
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  First Name *
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter first name"
                  value={editInstructor.first_name}
                  onChange={(e) =>
                    setEditInstructor({
                      ...editInstructor,
                      first_name: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Last Name *
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter last name"
                  value={editInstructor.last_name}
                  onChange={(e) =>
                    setEditInstructor({
                      ...editInstructor,
                      last_name: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter email address"
                  value={editInstructor.email}
                  onChange={(e) =>
                    setEditInstructor({
                      ...editInstructor,
                      email: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Contact Number *
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter contact number"
                  value={editInstructor.contact_number}
                  onChange={(e) =>
                    setEditInstructor({
                      ...editInstructor,
                      contact_number: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  RFID Card Number (Optional)
                </label>
                <input
                  className="w-full border border-gray-300 px-3 py-2 rounded-lg text-black"
                  placeholder="Enter RFID card number"
                  value={editInstructor.rfid_card}
                  onChange={(e) =>
                    setEditInstructor({
                      ...editInstructor,
                      rfid_card: e.target.value,
                    })
                  }
                />
              </div>

              <div className="md:col-span-2 text-sm text-gray-500 bg-yellow-50 p-3 rounded-lg">
                <p className="font-medium">Note:</p>
                <p>
                  Password cannot be changed here. Use the authentication system
                  to reset password.
                </p>
              </div>

              <div className="md:col-span-2 flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-5 py-2.5 bg-gray-200 rounded-lg hover:bg-gray-300 transition font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 bg-[#8A2BE2] text-white rounded-lg hover:bg-[#9b5ded] transition font-medium disabled:opacity-50"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Updating...
                    </span>
                  ) : (
                    "Update Instructor"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule Assignment Modal */}
      {isScheduleModalOpen && selectedInstructor && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-8 w-full max-w-4xl relative max-h-[90vh] overflow-y-auto">
            <FaTimes
              className="absolute top-4 right-4 cursor-pointer text-gray-500 hover:text-gray-700"
              onClick={closeScheduleModal}
            />

            <h2 className="text-xl font-semibold mb-2">
              Schedule for {selectedInstructor.first_name}{" "}
              {selectedInstructor.last_name}
            </h2>
            <p className="text-gray-500 text-sm mb-6">
              Assign teaching schedule
            </p>

            {/* Existing Schedules with Pagination */}
            <div className="mb-8">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-medium text-lg">Current Schedules</h3>
                {schedules.length > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <button
                      onClick={goToPreviousPage}
                      disabled={currentPage === 1}
                      className={`p-2 rounded-full ${
                        currentPage === 1
                          ? "text-gray-300 cursor-not-allowed"
                          : "text-gray-600 hover:bg-gray-100"
                      }`}
                    >
                      <FaChevronLeft />
                    </button>
                    <span className="font-medium text-sm">
                      Page {currentPage} of {totalPages}
                    </span>
                    <button
                      onClick={goToNextPage}
                      disabled={currentPage === totalPages}
                      className={`p-2 rounded-full ${
                        currentPage === totalPages
                          ? "text-gray-300 cursor-not-allowed"
                          : "text-gray-600 hover:bg-gray-100"
                      }`}
                    >
                      <FaChevronRight />
                    </button>
                  </div>
                )}
              </div>

              {schedules.length > 0 ? (
                <div className="space-y-3">
                  {getCurrentSchedules().map((schedule) => (
                    <div
                      key={schedule.id}
                      className="border rounded-lg p-3 bg-gray-50 hover:bg-gray-100 transition-colors"
                    >
                      <div className="flex justify-between items-start">
                        <div className="w-full">
                          <div className="flex justify-between items-start mb-1">
                            <div className="flex items-center gap-3">
                              <span className="font-medium text-sm bg-purple-100 text-purple-800 px-2 py-1 rounded">
                                {schedule.day_of_week}
                              </span>
                              <span className="text-sm text-gray-700 font-medium">
                                {schedule.start_time} - {schedule.end_time}
                              </span>
                            </div>
                            <button
                              onClick={() => openDeleteScheduleModal(schedule)}
                              className="text-red-500 hover:text-red-700 p-1 text-sm"
                              title="Delete Schedule"
                            >
                              <FaTrash />
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-2 mt-2">
                            {schedule.subject && (
                              <div className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded">
                                <span className="font-medium">Subject:</span>{" "}
                                {schedule.subject}
                              </div>
                            )}
                            {schedule.room && (
                              <div className="text-xs bg-green-50 text-green-700 px-2 py-1 rounded">
                                <span className="font-medium">Room:</span>{" "}
                                {schedule.room}
                              </div>
                            )}
                            {schedule.no_of_students > 0 && (
                              <div className="text-xs bg-amber-50 text-amber-700 px-2 py-1 rounded">
                                <span className="font-medium">Students:</span>{" "}
                                {schedule.no_of_students}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-gray-500 text-center py-4 bg-gray-50 rounded-lg">
                  No schedules assigned yet.
                </p>
              )}
            </div>

            {/* Add New Schedule Form */}
            <div className="border-t pt-6">
              <h3 className="font-medium text-lg mb-4">Assign New Schedule</h3>
              {scheduleError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-red-600 text-sm">{scheduleError}</p>
                </div>
              )}
              <form
                onSubmit={handleAssignSchedule}
                className="grid grid-cols-1 md:grid-cols-2 gap-3"
              >
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Day of Week
                  </label>
                  <select
                    className="border border-gray-300 px-3 py-2 rounded-lg text-black w-full text-sm"
                    value={newSchedule.day_of_week}
                    onChange={(e) =>
                      setNewSchedule({
                        ...newSchedule,
                        day_of_week: e.target.value,
                      })
                    }
                    required
                  >
                    <option value="Monday">Monday</option>
                    <option value="Tuesday">Tuesday</option>
                    <option value="Wednesday">Wednesday</option>
                    <option value="Thursday">Thursday</option>
                    <option value="Friday">Friday</option>
                    <option value="Saturday">Saturday</option>
                    <option value="Sunday">Sunday</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Start Time
                  </label>
                  <input
                    type="time"
                    className="border border-gray-300 px-3 py-2 rounded-lg text-black w-full text-sm"
                    value={newSchedule.start_time}
                    onChange={(e) => {
                      const newStartTime = e.target.value;
                      setNewSchedule({
                        ...newSchedule,
                        start_time: newStartTime,
                        // Auto-adjust end time if it's before or equal to start time
                        end_time:
                          newStartTime >= newSchedule.end_time
                            ? addOneHour(newStartTime)
                            : newSchedule.end_time,
                      });
                      setScheduleError("");
                    }}
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    End Time
                  </label>
                  <input
                    type="time"
                    className={`border px-3 py-2 rounded-lg text-black w-full text-sm ${
                      newSchedule.end_time <= newSchedule.start_time
                        ? "border-red-500 bg-red-50"
                        : "border-gray-300"
                    }`}
                    value={newSchedule.end_time}
                    onChange={(e) => {
                      const newEndTime = e.target.value;
                      setNewSchedule({
                        ...newSchedule,
                        end_time: newEndTime,
                      });
                      setScheduleError("");
                    }}
                    required
                  />
                  {newSchedule.end_time <= newSchedule.start_time && (
                    <p className="text-red-500 text-xs mt-1">
                      End time must be after start time
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Subject (Optional)
                  </label>
                  <input
                    className="border border-gray-300 px-3 py-2 rounded-lg text-black w-full text-sm"
                    placeholder="Enter subject"
                    value={newSchedule.subject}
                    onChange={(e) =>
                      setNewSchedule({
                        ...newSchedule,
                        subject: e.target.value,
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Room Number (Optional)
                  </label>
                  <input
                    className="border border-gray-300 px-3 py-2 rounded-lg text-black w-full text-sm"
                    placeholder="Enter room number"
                    value={newSchedule.room}
                    onChange={(e) =>
                      setNewSchedule({
                        ...newSchedule,
                        room: e.target.value,
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Number of Students
                  </label>
                  <input
                    type="number"
                    className="border border-gray-300 px-3 py-2 rounded-lg text-black w-full text-sm"
                    placeholder="Enter number of students"
                    value={newSchedule.no_of_students}
                    onChange={(e) =>
                      setNewSchedule({
                        ...newSchedule,
                        no_of_students: parseInt(e.target.value) || 0,
                      })
                    }
                    min="0"
                    required
                  />
                </div>

                <div className="md:col-span-2 flex justify-end gap-3 pt-4 mt-2">
                  <button
                    type="button"
                    onClick={closeScheduleModal}
                    className="px-4 py-2 bg-gray-200 rounded-lg hover:bg-gray-300 transition text-sm"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={
                      loading || newSchedule.end_time <= newSchedule.start_time
                    }
                    className="px-5 py-2 bg-[#8A2BE2] text-white rounded-lg hover:bg-[#9b5ded] transition disabled:opacity-50 text-sm"
                  >
                    {loading ? "Assigning..." : "Assign Schedule"}
                  </button>
                </div>
              </form>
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
    </div>
  );
};

export default InstructorManagement;
