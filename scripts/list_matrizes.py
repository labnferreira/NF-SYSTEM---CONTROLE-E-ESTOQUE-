import urllib.request
import json

url = "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/admin/matrizes"
anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

req = urllib.request.Request(
    url,
    headers={
        "Authorization": f"Bearer {anon_key}",
        "apikey": anon_key,
        "x-user-role": "admin",
        "x-user-name": "Admin",
        "x-user-email": "admin@lab.com",
    },
    method="GET"
)

try:
    with urllib.request.urlopen(req) as response:
        data = json.loads(response.read().decode('utf-8'))
        print("Status:", response.status)
        matrizes = data.get("matrizes", [])
        print(f"Total de matrizes ({len(matrizes)}):")
        for m in matrizes:
            print(f"  Codigo: {m.get('codigo')} | Slug: {m.get('slug')} | Nome: {m.get('nome')} | Gestor: {m.get('gestorNome')} ({m.get('gestorEmail')})")
except Exception as e:
    print("Erro ao listar matrizes:", e)
