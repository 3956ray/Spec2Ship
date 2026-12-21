#!/usr/bin/env python3
"""Run the reader's CLI and retain the command, output and exit status."""
import json
from pathlib import Path
import subprocess
import tempfile

SKILL = Path(__file__).resolve().parents[1]
ROOT = SKILL.parents[2]
EXECUTOR = "me1hjgw84q08gy9h09kuwl6nds5h92ggvj70w5rq7"


def drive(directory, name, *args, expected=0):
    command = ["node", "src/cli.ts", *args]
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=15)
    record = dict(command=command, stdout=result.stdout, stderr=result.stderr, exit=result.returncode)
    (directory / (name + ".json")).write_text(json.dumps(record, indent=2), encoding="utf-8")
    if result.returncode != expected:
        raise RuntimeError(f"{name}: exit {result.returncode}, expected {expected}: {result.stderr}")
    return result.stdout


def main():
    evidence = SKILL / "evidence"
    evidence.mkdir(exist_ok=True)
    directory = Path(tempfile.mkdtemp(prefix="cli-", dir=evidence))
    print(f"Evidence: {directory}", flush=True)
    doctor = json.loads(drive(directory, "doctor", "--dataset", "testnet", "--address", EXECUTOR))
    event, = doctor["observations"]
    assert doctor["network"] == "mechain_400-1" and doctor["throughHeight"] == 5488828
    assert event["received"]["amount"] == "5000000" and event["grant"]["remainingAllowance"] == "10000000"
    assert event["authorization"] == "within_observed_grant"
    assert event["fulfillment"]["reason"] == "missing_accepted_instruction"

    args = ["--dataset", "demo"]
    wallet = json.loads(drive(directory, "address", *args, "--address", "wallet-b"))
    raw = drive(directory, "identity", *args, "--me-id", "id-b")
    subject = json.loads(raw)
    assert [r["id"] for r in wallet["observations"]] == ["before-binding", "payment-1"]
    assert [r["id"] for r in subject["observations"]] == ["payment-1", "payment-2"]
    first, second = subject["observations"]
    assert first["source"] == wallet["observations"][1]["source"] and first["bindingSource"]
    assert [r["fulfillment"]["status"] for r in [first, second]] == ["completed", "failed"]
    assert subject["summary"]["eligibleTasks"] == 2 and subject["summary"]["grade"] == "unrated"
    assert raw == drive(directory, "replay", *args, "--me-id", "id-b")
    recipient = json.loads(drive(directory, "recipient", *args, "--address", "wallet-c"))
    assert recipient["observations"] == []
    drive(directory, "unknown", *args, "--me-id", "unknown", expected=1)
    drive(directory, "ambiguous-query", *args, "--me-id", "id-b", "--address", "wallet-b", expected=1)
    print("PASS P1, P2")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without Python optimization so verification assertions are enabled")
    main()
