import urllib.request
import json

anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

url = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b?select=key,value&limit=10"

req = urllib.request.Request(
    url,
    headers={
        "Authorization": f"Bearer {anon_key}",
        "apikey": anon_key,
    },
    method="GET"
)

try:
    with urllib.request.urlopen(req) as response:
        data = json.loads(response.read().decode('utf-8'))
        print("Status:", response.status)
        print("Total rows:", len(data))
        for row in data:
            print(f"Key: {row.get('key')}")
except urllib.error.HTTPError as e:
    print(f"HTTP {e.code}: {e.read().decode('utf-8')}")
except Exception as e:
    print("Erro:", e)
