"""
Reusable staging/production smoke check for ClariDue.

Usage:
    python backend/scripts/smoke_check.py http://127.0.0.1:8005
    python backend/scripts/smoke_check.py https://api.claridue.com --require-live-llm
"""

import argparse
import sys
import httpx


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke-check a running ClariDue API deployment.")
    parser.add_argument("base_url", help="API base URL (e.g. https://api.claridue.com)")
    parser.add_argument(
        "--require-live-llm",
        action="store_true",
        help="Fail if ai_mode is not 'live_llm' (recommended for production checks).",
    )
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    failures = []

    with httpx.Client(timeout=10.0) as client:
        # 1. /api/health
        r = client.get(f"{base}/api/health")
        if r.status_code != 200:
            failures.append(f"/api/health returned HTTP {r.status_code}")
        else:
            body = r.json()
            print(f"[OK] /api/health -> {body}")
            if args.require_live_llm and body.get("ai_mode") != "live_llm":
                failures.append(f"Expected ai_mode='live_llm', got {body.get('ai_mode')!r}")
            for hdr in ("x-content-type-options", "x-frame-options", "x-request-id"):
                if not r.headers.get(hdr):
                    failures.append(f"Missing expected header: {hdr}")

        # 2. /api/health/live
        live = client.get(f"{base}/api/health/live")
        if live.status_code != 200:
            failures.append(f"/api/health/live returned HTTP {live.status_code}")
        else:
            print(f"[OK] /api/health/live -> {live.json()}")

        # 3. /api/health/ready
        ready = client.get(f"{base}/api/health/ready")
        if ready.status_code != 200:
            failures.append(f"/api/health/ready returned HTTP {ready.status_code} ({ready.text})")
        else:
            print(f"[OK] /api/health/ready -> {ready.json()}")

    if failures:
        print("\nSMOKE CHECK FAILED:")
        for f in failures:
            print(f" - {f}")
        return 1

    print("\nALL SMOKE CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
