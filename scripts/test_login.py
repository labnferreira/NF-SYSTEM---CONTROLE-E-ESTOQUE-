import urllib.request
import json

url = "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/usuarios/login"
anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

payloads = [
    {"login": "8188", "nome": "Igor", "senha": "Igor@123."},
    {"email": "8188", "nome": "Igor", "senha": "Igor@123."},
    {"login": "8188", "senha": "Igor@123."},
]

for p in payloads:
    req = urllib.request.Request(
        url,
        data=json.dumps(p).encode('utf-8'),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {anon_key}",
            "apikey": anon_key,
        },
        method="POST"
    )
    try:
        with urllib.request.urlopen(req) as response:
            res_data = response.read().decode('utf-8')
            print(f"Payload {p} -> SUCESSO ({response.status}): {res_data[:300]}")
    except urllib.error.HTTPError as e:
        err_data = e.read().decode('utf-8')
        print(f"Payload {p} -> HTTP {e.code}: {err_data}")
    except Exception as e:
        print(f"Payload {p} -> Erro: {e}")
