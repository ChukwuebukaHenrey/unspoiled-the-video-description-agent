#!/usr/bin/python3
"""Operate Unspoiled solely via AT-SPI in an isolated Linux desktop.

Needs Xorg's dummy driver, dbus-run-session, PyGObject, AT-SPI and Chromium.
This checks the OS accessibility API. It does not run a speech synthesizer.
"""
import os
import secrets
import signal
import subprocess as sp
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from gi.repository import Gio, GLib

DISPLAY_CONFIG = """Section "ServerFlags"
 Option "AutoAddDevices" "false"
 Option "AutoAddGPU" "false"
 Option "DontVTSwitch" "true"
EndSection
Section "Device"
 Identifier "DummyDevice"
 Driver "dummy"
 VideoRam 128000
EndSection
Section "Monitor"
 Identifier "DummyMonitor"
 HorizSync 28-100
 VertRefresh 48-75
 Modeline "1280x800" 83.50 1280 1352 1480 1680 800 803 809 831 -hsync +vsync
EndSection
Section "Screen"
 Identifier "DummyScreen"
 Device "DummyDevice"
 Monitor "DummyMonitor"
 DefaultDepth 24
 SubSection "Display"
  Depth 24
  Modes "1280x800"
 EndSubSection
EndSection
"""
ROOT = ("org.a11y.atspi.Registry", "/org/a11y/atspi/accessible/root")
ACCESS = "org.a11y.atspi.Accessible"
PROPERTIES = "org.freedesktop.DBus.Properties"
CHECKED = 1 << 4  # ATSPI_STATE_CHECKED in the first 32-bit state word


@contextmanager
def running(args):
    with sp.Popen(args, start_new_session=True, stdout=sp.DEVNULL, stderr=sp.DEVNULL) as process:
        try:
            yield process
        finally:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
                try:
                    process.wait(5)
                except sp.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL)


def isolated_desktop():
    script = str(Path(__file__).resolve())
    display = next(f":{n}" for n in range(106, 156)
                   if not Path(f"/tmp/.X11-unix/X{n}").exists()
                   and not Path(f"/tmp/.X{n}-lock").exists())
    with tempfile.TemporaryDirectory(prefix="unspoiled-atspi-") as tmp:
        os.chdir(tmp)
        os.environ.update(DISPLAY=display, XAUTHORITY=tmp+"/auth", XDG_RUNTIME_DIR=tmp,
                          XDG_CONFIG_HOME=tmp, XDG_CACHE_HOME=tmp, GSETTINGS_BACKEND="memory",
                          GTK_A11Y="atspi", NO_AT_BRIDGE="0", GNOME_ACCESSIBILITY="1",
                          ACCESSIBILITY_ENABLED="1", LANG="C.UTF-8")
        os.environ.pop("AT_SPI_BUS_ADDRESS", None)
        Path("auth").touch(mode=0o600)
        sp.run(["xauth", "add", display, ".", secrets.token_hex(16)], check=True)
        Path("dummy.conf").write_text(DISPLAY_CONFIG)
        with running(["/usr/lib/xorg/Xorg", display, "-nolisten", "tcp", "-auth", tmp+"/auth",
                      "-config", tmp+"/dummy.conf", "-logfile", tmp+"/Xorg.log", "-noreset"]) as server:
            for _ in range(60):
                if server.poll() is not None:
                    raise RuntimeError("Private Xorg failed. Check that the dummy driver is installed.")
                if sp.run(["xdpyinfo"], stdout=sp.DEVNULL, stderr=sp.DEVNULL).returncode == 0:
                    break
                time.sleep(.1)
            else:
                raise TimeoutError("Private display did not start")
            sp.run(["dbus-run-session", "--", sys.executable, script, "--private"], check=True)


def call(bus, ref, interface, method, signature="", *args):
    value = GLib.Variant(signature, args) if signature else None
    response = bus.call_sync(*ref, interface, method, value, None,
                             Gio.DBusCallFlags.NONE, 2500, None).unpack()
    return response[0] if response else None


def connect():
    session = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    service = ("org.a11y.Bus", "/org/a11y/bus")
    # Enable the bridge only in the throwaway session, before Chrome starts.
    for key in ("IsEnabled", "ScreenReaderEnabled"):
        call(session, service, PROPERTIES, "Set", "(ssv)", "org.a11y.Status", key, GLib.Variant("b", True))
    address = call(session, service, "org.a11y.Bus", "GetAddress")
    os.environ["AT_SPI_BUS_ADDRESS"] = address
    flags = Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION
    bus = Gio.DBusConnection.new_for_address_sync(address, flags, None, None)
    call(bus, ROOT, ACCESS, "GetChildren")
    return bus


def exercise(bus):
    def find(label):
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            pending = [ROOT]
            try:
                while pending:
                    ref = pending.pop()
                    if call(bus, ref, PROPERTIES, "Get", "(ss)", ACCESS, "Name") == label:
                        return ref
                    pending.extend(reversed(call(bus, ref, ACCESS, "GetChildren")))
            except GLib.Error:
                # Navigating can invalidate every reference in the previous document.
                pass
            time.sleep(.15)
        raise AssertionError(f"Could not reach {label!r} through AT-SPI")

    def activate(label):
        ref = find(label)
        role = call(bus, ref, ACCESS, "GetRoleName")
        if not call(bus, ref, "org.a11y.atspi.Action", "DoAction", "(i)", 0):
            raise AssertionError(f"AT-SPI rejected {role} {label!r}")
        print(role, label, flush=True)
        time.sleep(.45)
        return ref

    def check_player(suffix, paused, resume):
        if activate("Play from beginning"+suffix) != find(paused):
            raise AssertionError("Play did not expose Pause on the same control")
        if activate(paused) != find(resume):
            raise AssertionError("Pause did not expose Resume on the same control")

    def toggle(label, expected):
        def checked(ref):
            return bool(call(bus, ref, ACCESS, "GetState")[0] & CHECKED)
        before = checked(find(label))
        after = checked(activate(label))
        if before == after or after != expected:
            raise AssertionError(f"Unexpected {label} switch states {before} → {after}")
        print(f"Checked {before} → {after}", flush=True)

    activate("Skip to the described scene")
    activate("Skip to film playback")
    check_player("", "Pause film", "Resume film")
    toggle("Audio description", False)
    toggle("Audio description", True)
    activate("Hear the agent before editing")
    activate("By the fire")
    check_player(", By the fire", "Pause, By the fire", "Resume, By the fire")
    toggle("Voice only, By the fire", True)
    print("Linux AT-SPI navigation, playback and switch states passed.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--private"] and Path.cwd().name.startswith("unspoiled-atspi-"):
        url = os.environ.get("APP_URL", "http://127.0.0.1:3000")
        if urlsplit(url).hostname not in ("127.0.0.1", "localhost", "::1") or urlsplit(url).scheme != "http":
            raise ValueError("Use the loopback test server")
        connection = connect()
        with running([os.environ.get("CHROMIUM", "/usr/bin/chromium"), "--mute-audio",
                      "--no-first-run", "--disable-dev-shm-usage", "--disable-gpu", "--noerrdialogs",
                      "--disable-background-networking", "--no-default-browser-check",
                      "--force-renderer-accessibility=complete", "--user-data-dir="+os.getcwd()+"/profile",
                      "--app="+url]):
            exercise(connection)
    else:
        isolated_desktop()
