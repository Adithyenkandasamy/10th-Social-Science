#!/usr/bin/env bash
# Stops whatever is listening on the frontend (3000) and backend (8000) ports.
for port in 3000 8000; do
  if fuser -k "${port}/tcp" >/dev/null 2>&1; then
    echo "Stopped port ${port}"
  else
    echo "Nothing of yours to stop on port ${port}"
  fi
done
