package com.wesbos.homehq;

import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;
import android.util.Log;

/**
 * Alarms for the optional night schedule (see MainActivity.applyNightFlag). At the start of the
 * night the kiosk stops holding the screen on; at the end it wakes the screen and holds it on
 * again. Either way the kiosk is brought forward, which re-reads the schedule and sets the next
 * alarm.
 */
public class NightReceiver extends BroadcastReceiver {
  static final String ACTION_START = "com.wesbos.homehq.NIGHT_START";
  static final String ACTION_END = "com.wesbos.homehq.NIGHT_END";

  @Override
  public void onReceive(Context context, Intent intent) {
    String action = intent == null ? null : intent.getAction();
    if (!ACTION_START.equals(action) && !ACTION_END.equals(action)) return;
    if (ACTION_END.equals(action)) {
      // SCREEN_BRIGHT_WAKE_LOCK is deprecated but is still the way to turn the screen on from a
      // receiver on API 23. The kiosk window's keep-screen-on flag takes over once it resumes.
      PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
      @SuppressWarnings("deprecation")
      PowerManager.WakeLock wake = pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK
          | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE, "homehq:night-end");
      wake.acquire(10 * 1000);
    }
    try {
      context.startActivity(new Intent(context, MainActivity.class)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
      Log.i(MainActivity.TAG, ACTION_END.equals(action) ? "Night over: waking the screen" : "Night: screen may sleep");
    } catch (ActivityNotFoundException | SecurityException e) {
      Log.w(MainActivity.TAG, "Night schedule: kiosk launch unavailable");
    }
  }
}
