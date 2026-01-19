"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabaseInstructor as supabase } from "../supabaseClient";
import Header from "../components-instructor/Header";
import Dashboard from "../components-instructor/Dashboard";

export default function InstructorDashboard() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session) {
          router.replace("/");
          return;
        }

        const { data, error } = await supabase
          .from("users")
          .select("id, first_name, last_name, email, role")
          .eq("id", session.user.id)
          .maybeSingle();

        if (error || !data || data.role !== "instructor") {
          router.replace("/");
          return;
        }

        setUser(data);
      } catch (err) {
        router.replace("/");
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, [router]);

  if (loading) {
    return <p className="p-6">Loading...</p>;
  }

  if (!user) {
    return <p className="p-6 text-red-500">User not authorized.</p>;
  }

  return (
    <div className="min-h-screen bg-white text-black">
      <Header currentView="dashboard" setSidebarOpen={() => {}} />

      <main className="p-6 pt-4">
        <div className="grid grid-cols-1 lg:grid-cols-1 gap-8 mt-8">
          <Dashboard user={user} />
        </div>
      </main>
    </div>
  );
}
