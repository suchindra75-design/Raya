# Raya on Android

One app with two tabs: **Home**, which switches things in the house and works with the Mac off, and **Raya**,
which talks to Raya on the Mac.

## Put it on your phone

1. Install [Android Studio](https://developer.android.com/studio) and open it once, so it installs the Android SDK.
2. On the phone, turn on Developer options and USB debugging, and plug it into the Mac.
3. In Raya's folder:

   ```bash
   python tools/phone_app.py
   ```

It builds `android/build/raya.apk`, installs it and pairs the phone over the cable. Run it again after changing
Raya; the phone stays paired. Android 10 or newer.

- **Home** needs [`tools/home_cloud_setup.py`](home-control.md) to have been run first.
- **Raya** needs Tailscale on both and *Always available* on the Mac ([how](phone-remote.md)). Run the command again
  afterwards. The first time, the tab asks for a code: in Raya on the Mac, Settings, Remote, *Show pairing code*.

## What is in it

The app holds copies of the pages in `dashboard/static` and `cloud`, so a new look arrives with a new build. Only
what the pages say and hear goes over the network.

- The app file has no address and no key in it. Both go to the phone over the cable, and only a computer you have
  allowed USB debugging for can set them; other apps on the phone can't.
- Connections are encrypted. The app is left out of phone backups, because its sign-in opens your house.
- It asks for the microphone the first time you tap Talk, and stops listening when you leave the tab.
- It is signed with this Mac's own test key, so it is for your phone, not for the Play Store.

Lost the phone? `python tools/home_cloud_setup.py --new-phone-key` signs every phone out of Home, and in Raya,
Settings, Remote, *Forget all phones* signs them out of Raya.
