"""Full offline validation of reviewed data and the exact release artifacts.

Run python snapshot.py --refresh separately, then review its diff before release.
--quick omits browser tests for local iteration and cannot attest a release.
"""

import argparse
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed

from snapshot import ROOT, SNAPSHOT, json_bytes, verify_snapshot
from verify_artifacts import validation_inputs, verify_artifacts


def run(commands, env):
    """Run one group in order. Output is captured so parallel groups stay readable."""
    output = []
    for command in commands:
        result = subprocess.run(
            command, cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
        )
        output += [("$ " + " ".join(map(str, command)) + "\n").encode(), result.stdout, b"\n"]
        if result.returncode:
            return False, b"".join(output)
    return True, b"".join(output)


def run_groups(groups, env):
    """Groups share no outputs, so they run together. Every group is reported."""
    passed = True
    with ThreadPoolExecutor(max_workers=len(groups)) as pool:
        for future in as_completed([pool.submit(run, group, env) for group in groups]):
            ok, output = future.result()
            # Raw bytes: a Windows console encoding cannot represent every test name.
            sys.stdout.buffer.write(output)
            sys.stdout.buffer.flush()
            passed = passed and ok
    if not passed:
        raise SystemExit("Validation failed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", action="store_true")
    parser.add_argument("--quick", action="store_true")
    args = parser.parse_args()
    if args.release and args.quick:
        parser.error("Release validation cannot skip browser tests")
    verify_snapshot()
    reports = ROOT / "reports"
    reports.mkdir(exist_ok=True)
    (reports / "release-validation.json").unlink(missing_ok=True)
    env = dict(os.environ, PSU_DATA_FILE=str(SNAPSHOT))
    # The browser tests need the finished build; nothing else does.
    build = [
        [sys.executable, "generate_userscript.py", "--data", str(SNAPSHOT)],
        [sys.executable, "build_extension.py"],
        ["node", "--check", "psutier.user.js"],
    ]
    if not args.quick:
        build.append(["node", "tools/check.cjs", "--browser"])
    groups = [
        [["node", "tools/check.cjs"]],
        [["uvx", "ruff@0.17.6", "check", "."]],
        [[sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"]],
        build,
    ]
    run_groups(groups, env)
    report = verify_artifacts()
    report["checks"] = [command for group in groups for command in group]
    report["releaseValidated"] = not args.quick
    report["validationInputs"] = validation_inputs()
    (reports / "release-validation.json").write_bytes(json_bytes(report))
    print(json.dumps(report, indent=2))
    print("All requested checks passed.")


if __name__ == "__main__":
    main()
