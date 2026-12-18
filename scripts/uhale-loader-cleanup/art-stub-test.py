#!/usr/bin/env python3
"""Check on the frame, without changing /system, that the stub library is safe for SystemUI.

Builds the stub and a test double of the firmware's MainLib (art-test/), copies both to a new
directory under /data/local/tmp and runs them with the frame's own dalvikvm, as the shell user:

  case stub     expect "CAUGHT java.lang.UnsatisfiedLinkError" and "RESULT_OK"
                (the stub loads; the missing native method is caught: SystemUI would keep running)
  case missing  expect "RESULT_CRASH"
                (why the library must be replaced, never deleted)

Exit status: 0 both cases as expected, 1 a case failed, 2 usage or host tool error,
3 the test could not run as the shell user (inconclusive).

Needs on the computer: adb, a JDK (javac) and Android build-tools (d8), found through
ANDROID_HOME or ANDROID_SDK_ROOT. Needs one authorized USB ADB connection to the frame.

Usage: art-stub-test.py SONAME [--serial SERIAL] [--keep]
  SONAME  file name of the frame's loader library, for example libeasy.so
"""
import argparse
import importlib.util
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("make_stub_so", HERE / "make-stub-so.py")
make_stub_so = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(make_stub_so)


def find_sdk_tool(name):
    """Newest build-tools copy of NAME (d8), or None."""
    for variable in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        root = os.environ.get(variable)
        if not root:
            continue
        candidates = sorted((Path(root) / "build-tools").glob(f"*/{name}"))
        if candidates:
            return candidates[-1]
    return None


def find_android_jar():
    for variable in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        root = os.environ.get(variable)
        if root:
            jars = sorted((Path(root) / "platforms").glob("android-*/android.jar"))
            if jars:
                return jars[-1]
    return None


def build(workdir, soname):
    """Write the stub and classes.dex into workdir; return their paths."""
    javac, d8 = shutil.which("javac"), find_sdk_tool("d8")
    if not javac or not d8:
        raise RuntimeError("need javac on PATH and d8 under $ANDROID_HOME/build-tools")
    stub = workdir / soname
    stub.write_bytes(make_stub_so.build(soname))
    classes = workdir / "classes"
    classes.mkdir()
    sources = sorted(str(p) for p in (HERE / "art-test").rglob("*.java"))
    subprocess.run([javac, "--release", "8", "-nowarn", "-d", str(classes), *sources], check=True)
    command = [str(d8), "--release", "--min-api", "23", "--output", str(workdir)]
    android_jar = find_android_jar()
    if android_jar:
        command += ["--lib", str(android_jar)]
    subprocess.run(command + sorted(str(p) for p in classes.rglob("*.class")), check=True)
    return stub, workdir / "classes.dex"


class Frame:
    def __init__(self, serial):
        self.base = ["adb", "-s", serial] if serial else ["adb", "-d"]

    def shell(self, command, timeout=180):
        done = subprocess.run(self.base + ["shell", command], capture_output=True, text=True,
                              timeout=timeout, check=False)
        return (done.stdout + done.stderr).replace("\r", "")

    def push(self, local, remote):
        subprocess.run(self.base + ["push", str(local), remote], capture_output=True, check=True)


def run_case(frame, as_root, command):
    if as_root:
        # adbd runs as root on these frames. Run the test as the shell user (uid 2000), so
        # nothing in /data/local/tmp is ever executed with root rights.
        quoted = command.replace("'", "'\\''")
        return frame.shell(f"su 2000 -c '{quoted}'")
    return frame.shell(command)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("soname", help="loader library file name, for example libeasy.so")
    parser.add_argument("--serial", help="adb serial of the frame (default: the one USB device)")
    parser.add_argument("--keep", action="store_true", help="leave the test files on the frame")
    args = parser.parse_args()
    if not shutil.which("adb"):
        sys.stderr.write("error: adb not found\n")
        return 2
    frame = Frame(args.serial)
    with tempfile.TemporaryDirectory() as tmp:
        try:
            stub, dex = build(Path(tmp), args.soname)
        except (RuntimeError, ValueError, subprocess.CalledProcessError) as error:
            sys.stderr.write(f"error: {error}\n")
            return 2
        as_root = frame.shell("id").startswith("uid=0(")
        remote = f"/data/local/tmp/stubtest-{secrets.token_hex(4)}"
        # mkdir without -p fails if the name exists (also as a symlink), so the push below
        # cannot be redirected somewhere else.
        made = frame.shell(f"mkdir {remote} && mkdir {remote}/ad {remote}/ad/dalvik-cache "
                           f"{remote}/ad/dalvik-cache/arm && echo MADE")
        if "MADE" not in made:
            sys.stderr.write(f"error: could not create {remote}: {made.strip()}\n")
            return 2
        result = 2
        try:
            try:
                frame.push(stub, f"{remote}/{stub.name}")
                frame.push(dex, f"{remote}/classes.dex")
            except subprocess.CalledProcessError as error:
                sys.stderr.write(f"error: adb push failed: {error}\n")
                return 2
            if as_root:
                frame.shell(f"chmod 755 {remote} {remote}/ad && chmod 644 {remote}/{stub.name} "
                            f"{remote}/classes.dex && chown -R 2000:2000 {remote}/ad")
            base = f"cd {remote} && ANDROID_DATA={remote}/ad dalvikvm -cp {remote}/classes.dex"
            cases = (
                ("stub", f"{base} -Dstub.path={remote}/{stub.name} StubTest",
                 ("CAUGHT java.lang.UnsatisfiedLinkError", "RESULT_OK")),
                ("missing", f"{base} -Dstub.path={remote}/no_such_lib.so StubTest",
                 ("RESULT_CRASH",)),
            )
            result = 0
            for name, command, expected in cases:
                output = run_case(frame, as_root, command)
                if "RESULT_" not in output:
                    sys.stdout.write(f"--- case {name}: NOT RUN\n{output.strip()}\n")
                    if result == 0:
                        result = 3
                    continue
                passed = all(token in output for token in expected)
                if not passed:
                    result = 1  # a failed case outweighs a case that did not run
                sys.stdout.write(f"--- case {name}: {'PASS' if passed else 'FAIL'}\n"
                                 f"{output.strip()}\n")
        finally:
            if not args.keep:
                frame.shell(f"rm -r {remote}")
    sys.stdout.write({0: "STUB TEST PASSED\n", 1: "STUB TEST FAILED\n"}.get(
        result, "STUB TEST INCONCLUSIVE (could not run as the shell user)\n"))
    return result


if __name__ == "__main__":
    sys.exit(main())
