package com.icap.mobile.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class AlarmModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    init {
        activeReactContext = reactContext
    }

    override fun getName(): String = "AlarmModule"

    @ReactMethod
    fun scheduleAlarm(alarmId: String, timeStr: String, title: String, category: String, promise: Promise) {
        scheduleAlarmWithDays(alarmId, timeStr, title, category, "", promise)
    }

    @ReactMethod
    fun scheduleAlarmWithDays(
        alarmId: String,
        timeStr: String,
        title: String,
        category: String,
        daysOfWeek: String,
        promise: Promise
    ) {
        try {
            val parts = timeStr.split(":")
            if (parts.size < 2) {
                promise.reject("INVALID_TIME", "Time must be HH:MM format")
                return
            }

            val alarm = StoredAlarm(
                alarmId = alarmId,
                timeStr = timeStr,
                title = title,
                category = category,
                daysOfWeek = daysOfWeek
            )
            AlarmStorage.saveAlarm(reactContext, alarm)
            val scheduled = AlarmStorage.scheduleWithAlarmManager(reactContext, alarm)
            if (!scheduled) {
                promise.reject("EXACT_ALARM_PERMISSION_DENIED", "Exact alarm permission is not granted")
                return
            }

            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SCHEDULE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val alarmManager = reactContext.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                promise.resolve(alarmManager.canScheduleExactAlarms())
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("PERMISSION_CHECK_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun cancelAlarm(alarmId: String, promise: Promise) {
        try {
            AlarmStorage.removeAlarm(reactContext, alarmId)

            val alarmManager = reactContext.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(reactContext, AlarmReceiver::class.java)
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }

            val pendingIntent = PendingIntent.getBroadcast(
                reactContext,
                alarmId.hashCode(),
                intent,
                flags
            )

            alarmManager.cancel(pendingIntent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CANCEL_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopRingtone(promise: Promise) {
        try {
            val serviceIntent = Intent(reactContext, AlarmService::class.java)
            reactContext.stopService(serviceIntent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getPendingAlarm(promise: Promise) {
        try {
            val pending = AlarmStorage.getPendingAlarm(reactContext)
            if (pending == null) {
                promise.resolve(null)
                return
            }
            val map = Arguments.createMap().apply {
                putString("alarm_id", pending.optString("alarm_id", ""))
                putString("title", pending.optString("title", "Alarm Ringing!"))
                putString("category", pending.optString("category", "math"))
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("PENDING_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun clearPendingAlarm(promise: Promise) {
        try {
            AlarmStorage.clearPendingAlarm(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CLEAR_PENDING_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for React Native NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for React Native NativeEventEmitter
    }

    companion object {
        @Volatile
        private var activeReactContext: ReactApplicationContext? = null

        fun emitAlarmTriggered(alarmId: String, title: String, category: String) {
            val ctx = activeReactContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            try {
                val params = Arguments.createMap().apply {
                    putString("alarm_id", alarmId)
                    putString("title", title)
                    putString("category", category)
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("onNativeAlarmTriggered", params)
            } catch (_: Exception) {
            }
        }
    }
}
