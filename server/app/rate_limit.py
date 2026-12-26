from __future__ import annotations

import time
from collections import defaultdict, deque


class SlidingWindowRateLimiter:
    """In-memory per-device sliding-window rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, device_id: str, now: float | None = None) -> bool:
        """Return True if the device is within the allowed request budget."""
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds
        bucket = self._hits[device_id]

        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= self.max_requests:
            return False

        bucket.append(current)
        return True
