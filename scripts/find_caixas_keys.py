import urllib.request
import json

anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

url = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b?key=ilike.*laboratorio-teste*caixa*&select=key,value&limit=50"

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
        print("Total caixas existentes para laboratorio-teste:", len(data))
        for row in data:
            print("Key:", row.get('key'))
            print("Value:", json.dumps(row.get('value'), indent=2, ensure_ascii=False))
except Exception as e:
    print("Erro:", e)
