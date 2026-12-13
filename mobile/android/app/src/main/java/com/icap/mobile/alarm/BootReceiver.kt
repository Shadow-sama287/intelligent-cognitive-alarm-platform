package com.icap.mobile.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_LOCKED_BOOT_COMPLETED) {
            val savedAlarms = AlarmStorage.getAllAlarms(context)
            for (alarm in savedAlarms) {
                try {
                    AlarmStorage.scheduleWithAlarmManager(context, alarm)
                } catch (e: Exception) {
                    e.printStackTrace()
                }
            }
        }
    }
}
