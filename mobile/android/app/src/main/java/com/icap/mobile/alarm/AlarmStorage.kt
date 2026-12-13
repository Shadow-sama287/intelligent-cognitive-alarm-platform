package com.icap.mobile.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

data class StoredAlarm(
    val alarmId: String,
    val timeStr: String,
    val title: String,
    val category: String,
    val daysOfWeek: String = ""
)

object AlarmStorage {
    private const val PREFS_NAME = "icap_native_alarms_prefs"
    private const val KEY_ALARMS = "scheduled_alarms"
    private const val KEY_PENDING_ALARM = "pending_alarm"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun saveAlarm(context: Context, alarm: StoredAlarm) {
        val current = getAllAlarms(context).filterNot { it.alarmId == alarm.alarmId }.toMutableList()
        current.add(alarm)
        persistList(context, current)
    }

    fun removeAlarm(context: Context, alarmId: String) {
        val updated = getAllAlarms(context).filterNot { it.alarmId == alarmId }
        persistList(context, updated)
    }

    fun getAllAlarms(context: Context): List<StoredAlarm> {
        val raw = prefs(context).getString(KEY_ALARMS, "[]") ?: "[]"
        val result = mutableListOf<StoredAlarm>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                result.add(
                    StoredAlarm(
                        alarmId = obj.optString("alarmId", ""),
                        timeStr = obj.optString("timeStr", "07:00"),
                        title = obj.optString("title", "Alarm Ringing!"),
                        category = obj.optString("category", "math"),
                        daysOfWeek = obj.optString("daysOfWeek", "")
                    )
                )
            }
        } catch (_: Exception) {
        }
        return result.filter { it.alarmId.isNotEmpty() }
    }

    private fun persistList(context: Context, alarms: List<StoredAlarm>) {
        val arr = JSONArray()
        for (a in alarms) {
            val obj = JSONObject().apply {
                put("alarmId", a.alarmId)
                put("timeStr", a.timeStr)
                put("title", a.title)
                put("category", a.category)
                put("daysOfWeek", a.daysOfWeek)
            }
            arr.put(obj)
        }
        prefs(context).edit().putString(KEY_ALARMS, arr.toString()).apply()
    }

    fun setPendingAlarm(context: Context, alarmId: String, title: String, category: String) {
        val obj = JSONObject().apply {
            put("alarm_id", alarmId)
            put("title", title)
            put("category", category)
            put("timestamp", System.currentTimeMillis())
        }
        prefs(context).edit().putString(KEY_PENDING_ALARM, obj.toString()).apply()
    }

    fun getPendingAlarm(context: Context): JSONObject? {
        val raw = prefs(context).getString(KEY_PENDING_ALARM, null) ?: return null
        return try {
            JSONObject(raw)
        } catch (_: Exception) {
            null
        }
    }

    fun clearPendingAlarm(context: Context) {
        prefs(context).edit().remove(KEY_PENDING_ALARM).apply()
    }

    fun computeNextTriggerMillis(timeStr: String, daysOfWeek: String): Long {
        val parts = timeStr.split(":")
        val hours = parts.getOrNull(0)?.toIntOrNull() ?: 7
        val minutes = parts.getOrNull(1)?.toIntOrNull() ?: 0

        val dayMap = mapOf(
            "SUN" to Calendar.SUNDAY,
            "MON" to Calendar.MONDAY,
            "TUE" to Calendar.TUESDAY,
            "WED" to Calendar.WEDNESDAY,
            "THU" to Calendar.THURSDAY,
            "FRI" to Calendar.FRIDAY,
            "SAT" to Calendar.SATURDAY
        )

        val allowedDays = daysOfWeek
            .uppercase()
            .split(",")
            .map { it.trim() }
            .mapNotNull { dayMap[it] }
            .toSet()

        val now = Calendar.getInstance()
        val candidate = Calendar.getInstance().apply {
            timeInMillis = System.currentTimeMillis()
            set(Calendar.HOUR_OF_DAY, hours)
            set(Calendar.MINUTE, minutes)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (!after(now)) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }

        if (allowedDays.isNotEmpty()) {
            var guard = 0
            while (!allowedDays.contains(candidate.get(Calendar.DAY_OF_WEEK)) && guard < 8) {
                candidate.add(Calendar.DAY_OF_YEAR, 1)
                guard++
            }
        }

        return candidate.timeInMillis
    }

    fun scheduleWithAlarmManager(context: Context, alarm: StoredAlarm): Boolean {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
            return false
        }

        val triggerAtMillis = computeNextTriggerMillis(alarm.timeStr, alarm.daysOfWeek)

        val intent = Intent(context, AlarmReceiver::class.java).apply {
            putExtra("alarm_id", alarm.alarmId)
            putExtra("title", alarm.title)
            putExtra("category", alarm.category)
        }

        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            alarm.alarmId.hashCode(),
            intent,
            flags
        )

        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent(context, com.icap.mobile.MainActivity::class.java)

        val showIntent = PendingIntent.getActivity(
            context,
            alarm.alarmId.hashCode(),
            launchIntent,
            flags
        )

        val clockInfo = AlarmManager.AlarmClockInfo(triggerAtMillis, showIntent)
        alarmManager.setAlarmClock(clockInfo, pendingIntent)
        return true
    }
}
