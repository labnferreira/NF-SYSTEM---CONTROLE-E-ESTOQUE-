import urllib.request
import json

anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

urls = [
    "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/financeiro/caixas-diarios",
    "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/caixas-diarios",
    "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/financeiro/caixas-diarios",
    "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/usuarios",
    "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/health"
]

for url in urls:
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {anon_key}",
            "apikey": anon_key,
            "x-user-role": "gestor",
            "x-user-name": "Igor",
            "x-user-email": "labnferreira@gmail.com",
            "x-matriz-slug": "laboratorio-teste",
            "x-matriz-codigo": "8188",
        },
        method="GET"
    )
    try:
        with urllib.request.urlopen(req) as response:
            data = json.loads(response.read().decode('utf-8'))
            print(f"URL: {url} -> Status {response.status}: {str(data)[:200]}")
    except urllib.error.HTTPError as e:
        print(f"URL: {url} -> HTTP {e.code}: {e.read().decode('utf-8')[:200]}")
    except Exception as e:
        print(f"URL: {url} -> Erro: {e}")
