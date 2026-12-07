package com.wesbos.homehq;

import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Opt-in BOOT_COMPLETED launch for frames that must retain their vendor Home app. The kiosk
 * already retries its saved URL if Wi-Fi is late, so the receiver does not wait for a network,
 * start a service, or hold an asynchronous broadcast. Disabled by default in the manifest.
 * Also re-arms wireless ADB at every boot when that opt-in is set (see
 * MainActivity.rearmWirelessAdb), which is the point of this receiver on firmware that keeps
 * its own Home app but resets adb_wifi_enabled.
 */
public class BootReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
    MainActivity.rearmWirelessAdb(context);
    ControlServer.start(context);
    // The framework clears adb_wifi_enabled again once it sees Wi-Fi is still down during boot,
    // so keep rewriting for the first minute. goAsync only buys ~10s of guaranteed runtime, but
    // the kiosk process normally lives on and each write is a no-op once the flag holds.
    final PendingResult pending = goAsync();
    final Context app = context.getApplicationContext();
    new Thread(() -> {
      try {
        for (int i = 0; i < 6; i++) {
          Thread.sleep(10000);
          MainActivity.rearmWirelessAdb(app);
        }
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      } finally {
        pending.finish();
      }
    }).start();
    try {
      context.startActivity(new Intent(context, MainActivity.class)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
      Log.i(MainActivity.TAG, "Boot completed: opening the kiosk");
    } catch (ActivityNotFoundException | SecurityException e) {
      // Leave the vendor Home visible if the kiosk cannot start. Never change the default Home.
      Log.w(MainActivity.TAG, "Boot completed: kiosk launch unavailable");
    }
  }
}
