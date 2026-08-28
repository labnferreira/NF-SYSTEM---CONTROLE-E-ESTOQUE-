import urllib.request
import json

anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

url = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b?key=ilike.*laboratorio-teste*&select=key,value&limit=50"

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
        print("Total rows for laboratorio-teste:", len(data))
        for row in data:
            val_str = str(row.get('value'))
            if len(val_str) > 100:
                val_str = val_str[:100] + "..."
            print(f"Key: {row.get('key')} -> {val_str}")
except Exception as e:
    print("Erro:", e)
