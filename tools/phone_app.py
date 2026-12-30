"""Build Raya's Android app and put it on the phone that is plugged in.

    python tools/phone_app.py                 build, install and pair
    python tools/phone_app.py --build         only build it: android/build/raya.apk
    python tools/phone_app.py --debug         one that can be inspected from this Mac, for testing

Needs Android Studio (for its Java and the Android SDK) and USB debugging on the phone. The app file holds
no address or key: those go straight to the phone, over the cable. See docs/phone-app.md.
"""
from __future__ import annotations

import argparse
import os
import shlex
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from tools.home_cloud_setup import SHARED, STATIC, CLOUD      # noqa: E402

SRC, OUT = ROOT / "android", ROOT / "android" / "build"
APK = OUT / "raya.apk"
SDK = Path(os.environ.get("ANDROID_HOME") or Path.home() / "Library/Android/sdk")
JAVAS = (os.environ.get("JAVA_HOME"), "/Applications/Android Studio.app/Contents/jbr/Contents/Home", "/usr/local/opt/openjdk@17", "/opt/homebrew/opt/openjdk@17")
KEYSTORE = Path.home() / ".android" / "debug.keystore"         # the Mac's own test signature, made by Android Studio


def newest(folder: Path, needs: str) -> Path:
    found = [p for p in folder.glob("*") if (p / needs).exists()]
    if not found:
        sys.exit(f"Nothing usable in {folder}. Open Android Studio once and let it install the Android SDK.")
    return max(found, key=lambda p: [int(n) for n in "".join(c if c.isdigit() else " " for c in p.name).split()])


def java_home() -> Path:
    for j in JAVAS:
        if j and (Path(j) / "bin/javac").exists():
            return Path(j)
    sys.exit("No Java compiler found. Install Android Studio from https://developer.android.com/studio.")


def pages(out: Path) -> None:
    """Every page and file the app shows, the same ones the Mac and the online part serve."""
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(SRC / "assets", out)
    for d in ("home", "raya", "static/img"):
        (out / d).mkdir(parents=True, exist_ok=True)
    for n in ("index.html", "page.js", "page.css", "manifest.webmanifest"):
        shutil.copy(CLOUD / n, out / "home" / n)
    for n in SHARED:
        shutil.copy(STATIC / n, out / "static" / "app" / n)
    for p in (STATIC / "img").glob("*.png"):
        shutil.copy(p, out / "static" / "img" / p.name)
    for n in ("app.html", "login.html", "manifest.webmanifest"):
        shutil.copy(STATIC / n, out / "raya" / n)
    shutil.copy(STATIC / "crypto-js.min.js", out / "raya" / "crypto.js")


def build(debug: bool = False) -> Path:
    java, tools = java_home(), newest(SDK / "build-tools", "aapt2")
    android = newest(SDK / "platforms", "android.jar") / "android.jar"
    env = {**os.environ, "JAVA_HOME": str(java), "PATH": f"{java / 'bin'}:{os.environ['PATH']}"}

    def run(*cmd) -> None:
        r = subprocess.run([str(c) for c in cmd], env=env, capture_output=True, text=True)
        if r.returncode:
            sys.exit(f"{Path(str(cmd[0])).name} failed:\n{(r.stdout + r.stderr)[-3000:]}")

    shutil.rmtree(OUT, ignore_errors=True)
    (OUT / "classes").mkdir(parents=True)
    pages(OUT / "assets")
    run(tools / "aapt2", "compile", "--dir", SRC / "res", "-o", OUT / "res.zip")
    count = subprocess.run(["git", "rev-list", "--count", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip() or "1"
    run(tools / "aapt2", "link", "-o", OUT / "raw.apk", "-I", android, "--manifest", SRC / "AndroidManifest.xml", "-A", OUT / "assets",
        "--version-code", count, "--version-name", f"1.{count}", *(["--debug-mode"] if debug else []), OUT / "res.zip")
    run(java / "bin/javac", "-source", "11", "-target", "11", "-Xlint:-options", "-classpath", android, "-d", OUT / "classes", *sorted(SRC.glob("src/**/*.java")))
    run(tools / "d8", "--release", "--min-api", "29", "--lib", android, "--output", OUT, *sorted((OUT / "classes").rglob("*.class")))
    with zipfile.ZipFile(OUT / "raw.apk", "a", zipfile.ZIP_DEFLATED) as z:
        z.write(OUT / "classes.dex", "classes.dex")
    run(tools / "zipalign", "-f", "4", OUT / "raw.apk", OUT / "aligned.apk")
    if not KEYSTORE.exists():
        KEYSTORE.parent.mkdir(exist_ok=True)
        run(java / "bin/keytool", "-genkeypair", "-keystore", KEYSTORE, "-storepass", "android", "-alias", "androiddebugkey", "-keypass", "android",
            "-keyalg", "RSA", "-validity", "10000", "-dname", "CN=Android Debug,O=Android,C=US")
    run(tools / "apksigner", "sign", "--ks", KEYSTORE, "--ks-pass", "pass:android", "--out", APK, OUT / "aligned.apk")
    return APK


def adb(*args: str, **k) -> subprocess.CompletedProcess:
    return subprocess.run([str(SDK / "platform-tools/adb"), *args], capture_output=True, text=True, **k)


def phone() -> str:
    seen = [ln.split("\t") for ln in adb("devices").stdout.splitlines() if "\t" in ln and not ln.startswith("emulator")]
    if len(seen) != 1:
        sys.exit("Plug in one phone, with USB debugging on." if not seen else "More than one phone is plugged in. Leave only one.")
    if seen[0][1] != "device":
        sys.exit("Unlock the phone and allow USB debugging, then run this again.")
    return seen[0][0]


def pair(serial: str, home: str = "", key: str = "", mac: str | None = None) -> bool:
    """Typed into the phone's own shell, so the key is never on a command line or in a log on this Mac."""
    cmd = ["am", "start", "-W", "-n", "app.raya/.Pair"]
    for name, value in (("home", home), ("key", key), ("mac", mac)):
        if value is not None and (value or name == "mac"):
            cmd += ["--es", name, value]
    r = adb("-s", serial, "shell", input=" ".join(shlex.quote(c) for c in cmd) + "\nexit\n", timeout=30)
    return r.returncode == 0 and "Error" not in r.stdout + r.stderr


def mac_link() -> str | None:
    """Where Raya answers through Tailscale, if that is set up."""
    from dashboard import tailnet
    t = tailnet.status()
    if t.state != "ready":
        return None
    cfg = tailnet._serve_config()
    return next((tailnet._url(t.host, p) for p in tailnet.SERVE_PORTS if tailnet._handlers(cfg, t.host, p)), None)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--build", action="store_true")
    p.add_argument("--debug", action="store_true")
    a = p.parse_args()
    serial = "" if a.build else phone()
    print(f"Built {build(a.debug).relative_to(ROOT)}, {APK.stat().st_size // 1024} KB")
    if a.build:
        sys.exit()
    r = adb("-s", serial, "install", "-r", str(APK), timeout=120)
    if "Success" not in r.stdout:
        sys.exit("The phone didn't install it: " + (r.stdout + r.stderr).strip()[-300:])
    from home.hub import Hub
    cloud = Hub()._read().get("cloud") or {}
    link = mac_link()
    ok = pair(serial, cloud.get("url", ""), cloud.get("key", ""), link)
    print("Installed. Raya is open on the phone." if ok else "Installed, but the phone wasn't paired. Unlock it and run this again.")
    if not cloud:
        print("Home isn't online yet: run tools/home_cloud_setup.py, then this again.")
    if not link:
        print("The Raya tab needs Tailscale and Always available on this Mac first; then run this again.")
