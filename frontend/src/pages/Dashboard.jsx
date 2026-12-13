import { useEffect, useState } from "react";
import {
  FaPlus,
  FaBell,
  FaBrain,
  FaClock,
  FaCalendarAlt,
  FaCalculator,
  FaPuzzlePiece,
  FaQuestionCircle,
  FaChevronRight,
  FaHistory,
  FaCheckCircle,
} from "react-icons/fa";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";
import { apiClient } from "../api/client";
import AdaptiveChart from "../components/charts/AdaptiveChart";

const statusLabel = {
  true: "Active",
  false: "Inactive",
};

const getCategoryIcon = (category) => {
  switch (category?.toLowerCase()) {
    case "math":
      return FaCalculator;
    case "memory":
      return FaPuzzlePiece;
    case "logic":
    default:
      return FaQuestionCircle;
  }
};

const getDifficultyBadge = (difficulty) => {
  switch (difficulty?.toLowerCase()) {
    case "easy":
    case "beginner":
      return "bg-emerald-50 text-emerald-700";
    case "hard":
    case "expert":
      return "bg-rose-50 text-rose-700";
    case "medium":
    default:
      return "bg-amber-50 text-amber-700";
  }
};

const formatSolvedAt = (iso) => {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
};

export default function Dashboard() {
  const user = useAuthStore((state) => state.user);
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good Morning" : hour < 18 ? "Good Afternoon" : "Good Evening";

  const [alarms, setAlarms] = useState([]);
  const [history, setHistory] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [coachAdvice, setCoachAdvice] = useState([]);

  const fetchDashboardData = async () => {
    try {
      const results = await Promise.allSettled([
        apiClient.get("/alarms"),
        apiClient.get("/performance/history?limit=10"),
        apiClient.get("/coach/notifications"),
        apiClient.get("/coach/advice/my-advice")
      ]);

      const [alarmsRes, historyRes, invitesRes, adviceRes] = results;

      if (alarmsRes.status === "fulfilled") {
        const val = alarmsRes.value?.data;
        setAlarms(Array.isArray(val) ? val : (val?.data || []));
      } else {
        setAlarms([]);
      }

      if (historyRes.status === "fulfilled") {
        const val = historyRes.value?.data;
        setHistory(Array.isArray(val) ? val : (val?.data || []));
      } else {
        setHistory([]);
      }

      if (invitesRes.status === "fulfilled") {
        const val = invitesRes.value?.data;
        setPendingInvites(Array.isArray(val) ? val : (val?.notifications || val?.data || []));
      } else {
        setPendingInvites([]);
      }

      if (adviceRes.status === "fulfilled") {
        const val = adviceRes.value?.data;
        setCoachAdvice(Array.isArray(val) ? val : (val?.data || []));
      } else {
        setCoachAdvice([]);
      }
    } catch (err) {
      console.error("Failed to fetch dashboard data", err);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const handleInviteResponse = async (inviteId, action) => {
    try {
      await apiClient.post(`/coach/invites/${inviteId}/respond`, { action });
      await fetchDashboardData();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to process invitation");
    }
  };

  const handleAcknowledgeAdvice = async (adviceId) => {
    try {
      await apiClient.post(`/coach/advice/${adviceId}/acknowledge`);
      setCoachAdvice((prev) => prev.filter((a) => a.id !== adviceId));
    } catch (err) {
      alert("Failed to acknowledge advice");
    }
  };

  const activeAlarmsCount = alarms.filter((a) => a.is_active).length;
  const nextAlarm = alarms
    .filter((a) => a.is_active)
    .sort((a, b) => a.alarm_time.localeCompare(b.alarm_time))[0];

  const avgSolveTime =
    history.length > 0
      ? (
          history.reduce((sum, h) => sum + (h.time_taken_seconds || 0), 0) /
          history.length
        ).toFixed(1)
      : null;

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 text-slate-800">
      {/* Active Coach Guidance Advice Banner */}
      {coachAdvice.length > 0 && (
        <div className="mb-6 space-y-3">
          {coachAdvice.map((item) => (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-purple-900 via-indigo-900 to-purple-950 text-white shadow-xl border border-purple-700/60"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-500/30 text-purple-200 border border-purple-400/40">
                    💡 Wellness Coach Guidance
                  </span>
                  <span className="text-[11px] text-purple-300 font-medium">
                    From {item.coach_name}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white leading-relaxed pt-1">
                  "{item.message}"
                </p>
              </div>
              <button
                onClick={() => handleAcknowledgeAdvice(item.id)}
                className="px-4 py-2 rounded-xl bg-purple-500 hover:bg-purple-600 text-xs font-bold text-white transition-all shadow-md shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <FaCheckCircle className="w-3.5 h-3.5" /> Acknowledge
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Pending Coach Invitations Banner */}
      {pendingInvites.length > 0 && (
        <div className="mb-6 space-y-3">
          {pendingInvites.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-indigo-900 text-white shadow-lg border border-indigo-700"
            >
              <div>
                <h4 className="font-semibold text-sm text-indigo-100">
                  ⚡ Coaching Invitation Received!
                </h4>
                <p className="text-xs text-indigo-200 mt-0.5">
                  <span className="font-bold text-white">{inv.coach_name || "A Wellness Coach"}</span> ({inv.coach_email}) wants to view your wake & habit analytics to coach you.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => handleInviteResponse(inv.id, "accept")}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-xs font-bold text-white transition-colors"
                >
                  Accept
                </button>
                <button
                  onClick={() => handleInviteResponse(inv.id, "reject")}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-950 hover:bg-rose-900 text-xs font-semibold text-rose-200 transition-colors border border-indigo-700"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}


      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between md:items-end gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">
            {greeting}, {user?.full_name || user?.username || "there"}! 👋
          </h1>
          <p className="text-slate-500 text-sm">
            Manage your cognitive alarms effortlessly.
          </p>
        </div>
        <Link
          to="/alarms"
          className="bg-rose-500 hover:bg-rose-600 text-white px-6 py-2.5 rounded-md font-semibold flex items-center gap-2 transition-colors shadow-sm w-fit"
        >
          <FaPlus /> New Alarm
        </Link>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-8">
        {/* Active Alarms */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Active Alarms
          </p>
          <div className="flex items-end gap-2 mb-2">
            <span className="text-4xl font-bold text-slate-900">
              {activeAlarmsCount}
            </span>
            <span className="text-slate-500 text-sm mb-1">alarms</span>
          </div>
          <p className="text-xs text-slate-500">
            You have {activeAlarmsCount} active alarm
            {activeAlarmsCount !== 1 ? "s" : ""} set
          </p>
          <div className="mt-4 w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center">
            <FaBell className="text-indigo-500" />
          </div>
        </div>

        {/* Challenges Solved */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Challenges Solved
          </p>
          <div className="flex items-end gap-2 mb-2">
            <span className="text-4xl font-bold text-slate-900">
              {history.length}
            </span>
            <span className="text-slate-500 text-sm mb-1">total</span>
          </div>
          <p className="text-xs text-slate-500">
            {avgSolveTime
              ? `Avg solve time: ${avgSolveTime}s`
              : "No solves recorded yet"}
          </p>
          <div className="mt-4 w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center">
            <FaCheckCircle className="text-emerald-500" />
          </div>
        </div>

        <div>
          <AdaptiveChart />
        </div>

        {/* Next Alarm */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Next Alarm
          </p>
          <div className="flex items-end gap-2 mb-2">
            <span className="text-4xl font-bold text-slate-900">
              {nextAlarm ? nextAlarm.alarm_time : "--:--"}
            </span>
          </div>
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <FaClock className="text-amber-500" />
            {nextAlarm ? "Scheduled today" : "No active alarms"}
          </p>
          <div className="mt-4 w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center">
            <FaClock className="text-amber-500" />
          </div>
        </div>
      </div>

      {/* Upcoming Alarms */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 mb-8">
        <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2 mb-5">
          <FaCalendarAlt className="text-slate-400" /> Upcoming Alarms
        </h2>
        <div className="space-y-3">
          {alarms.length > 0 ? (
            alarms.map((alarm) => {
              const Icon = getCategoryIcon(alarm.challenge_category);
              const isActive = alarm.is_active;
              return (
                <div
                  key={alarm.id}
                  className="flex items-center gap-4 p-4 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors group"
                >
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive
                        ? "bg-indigo-50 text-indigo-500"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    <Icon />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900">
                      {alarm.alarm_time}
                    </h4>
                    <p className="text-xs text-slate-500 capitalize">
                      {alarm.challenge_category} Challenge
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                      isActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {statusLabel[isActive]}
                  </span>
                  <FaChevronRight className="text-slate-300 text-xs shrink-0 group-hover:text-slate-500 transition-colors" />
                </div>
              );
            })
          ) : (
            <p className="text-slate-500 text-sm text-center py-6">
              No alarms found.{" "}
              <Link
                to="/alarms"
                className="text-indigo-500 font-semibold hover:underline"
              >
                Create one!
              </Link>
            </p>
          )}
        </div>
      </div>

      {/* Recent Challenge History */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 mb-8">
        <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2 mb-5">
          <FaHistory className="text-slate-400" /> Recent Challenge History
        </h2>
        {history.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
                  <th className="pb-3 pr-4">Date &amp; Time</th>
                  <th className="pb-3 pr-4">Category</th>
                  <th className="pb-3 pr-4">Difficulty</th>
                  <th className="pb-3 pr-4">Time Taken</th>
                  <th className="pb-3">Attempts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {history.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">
                      {formatSolvedAt(entry.solved_at)}
                    </td>
                    <td className="py-3 pr-4 text-slate-800 font-medium capitalize">
                      {entry.category}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${getDifficultyBadge(
                          entry.difficulty,
                        )}`}
                      >
                        {entry.difficulty}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {entry.time_taken_seconds != null
                        ? `${entry.time_taken_seconds}s`
                        : "—"}
                    </td>
                    <td className="py-3 text-slate-600">
                      {entry.attempts ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-slate-500 text-sm text-center py-6">
            No challenge history yet. Solve an alarm challenge to see your
            performance data here.
          </p>
        )}
      </div>

      {/* Footer */}
      <footer className="text-center text-xs text-slate-400 flex items-center justify-center gap-2 py-4">
        <FaBrain className="text-slate-400" />© 2026 Intelligent Cognitive Alarm
        Platform
      </footer>
    </div>
  );
}
