#!/usr/bin/env python3
"""Copy the relay's ranked record from the Commonserver to this machine.

The record only grows. If the source no longer starts with the existing copy,
one of them is damaged: the copy is kept and the run fails.
"""
import os
from pathlib import Path
import subprocess
import sys

READ = ["ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10",
        "--", "commonserver", "sudo", "-n", "docker", "exec", "manabrew-commonserver-relay",
        "cat", "/var/manabrew/authority/ranked/ranked.jsonl"]


def store(data, target):
    data = data[:data.rfind(b"\n") + 1]  # like the relay, ignore an unfinished last line
    known = target.read_bytes() if target.exists() else b""
    if not data.startswith(known):
        raise SystemExit(
            f"Ranked record does not continue the copy, kept {target} "
            f"({len(known)} bytes); source has {len(data)} bytes"
        )
    if data == known:
        return
    fresh = target.with_name(target.name + ".tmp")
    with fresh.open("wb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(fresh, target)
    directory = os.open(target.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


if __name__ == "__main__":
    store(subprocess.run(READ, check=True, stdout=subprocess.PIPE, timeout=60).stdout,
          Path(sys.argv[1]))
