package com.wesbos.homehq;

import android.app.admin.DeviceAdminReceiver;

/**
 * Presence-only DeviceAdminReceiver so the kiosk can be promoted to Device Owner from adb:
 *   adb shell dpm set-device-owner com.wesbos.homehq/.AdminReceiver
 * Works only while the device has no Android accounts (app accounts like AiMOR pairing do not
 * count). Once it lands, FrameControl's owner-gated calls (reboot, package suspend, Wi-Fi radio,
 * lock-task, status bar, time) all go live and ControlServer's /caps reports deviceOwner true.
 * Remove before uninstalling the app: adb shell dpm remove-active-admin com.wesbos.homehq/.AdminReceiver
 * (or the app must first call clearDeviceOwnerApp on itself).
 */
public class AdminReceiver extends DeviceAdminReceiver {
}
