import urllib.request
import json

ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
TENANT_PREFIX = "tenant:laboratorio-teste"

# Count 2024
url_2024 = f"{REST_URL}?key=ilike.{TENANT_PREFIX}:financeiro:caixa_diario:cx-2024*&select=key"
req_2024 = urllib.request.Request(url_2024, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY, "Prefer": "count=exact"})
with urllib.request.urlopen(req_2024) as resp:
    count_2024 = resp.headers.get("Content-Range", "").split("/")[-1]
    print(f"Total gravado no Supabase 2024: {count_2024}")

# Count 2025
url_2025 = f"{REST_URL}?key=ilike.{TENANT_PREFIX}:financeiro:caixa_diario:cx-2025*&select=key"
req_2025 = urllib.request.Request(url_2025, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY, "Prefer": "count=exact"})
with urllib.request.urlopen(req_2025) as resp:
    count_2025 = resp.headers.get("Content-Range", "").split("/")[-1]
    print(f"Total gravado no Supabase 2025: {count_2025}")

# Count 2026
url_2026 = f"{REST_URL}?key=ilike.{TENANT_PREFIX}:financeiro:caixa_diario:cx-2026*&select=key"
req_2026 = urllib.request.Request(url_2026, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY, "Prefer": "count=exact"})
with urllib.request.urlopen(req_2026) as resp:
    count_2026 = resp.headers.get("Content-Range", "").split("/")[-1]
    print(f"Total gravado no Supabase 2026: {count_2026}")

# Total
url_all = f"{REST_URL}?key=ilike.{TENANT_PREFIX}:financeiro:caixa_diario:*&select=key"
req_all = urllib.request.Request(url_all, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY, "Prefer": "count=exact"})
with urllib.request.urlopen(req_all) as resp:
    count_all = resp.headers.get("Content-Range", "").split("/")[-1]
    print(f"TOTAL GERAL GRAVADO NO BANCO (MATRIZ 8188): {count_all}")
