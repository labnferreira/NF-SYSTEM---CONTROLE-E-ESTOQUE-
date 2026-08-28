import urllib.request
import json

url = "https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/financeiro/caixas-diarios"
anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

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
        print("Status:", response.status)
        items = data.get("items", [])
        excluidos = data.get("excluidos", [])
        print(f"Total de caixas diários existentes ({len(items)}):")
        for it in items[:5]:
            print("  ", it)
        print(f"Total de excluídos: {len(excluidos)}")
except Exception as e:
    print("Erro ao listar caixas:", e)
