#!/usr/bin/env bash
# Publica o último commit na VPS: envia o código por SSH e reconstrói a API.
# Uso (no computador, na raiz do repositório):  VPS=root@IP bash infra/publicar.sh
# Chave SSH: ~/.ssh/shift_match_vps (ou defina CHAVE=caminho).
set -euo pipefail
: "${VPS:?defina VPS, ex.: VPS=root@123.45.67.89}"
CHAVE="${CHAVE:-$HOME/.ssh/shift_match_vps}"
SSH=(ssh -i "$CHAVE" -o StrictHostKeyChecking=accept-new "$VPS")
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain)" ] || echo "Aviso: há alterações não commitadas; vai só o último commit."

echo "== Enviando $(git log --oneline -1)"
# core.autocrlf=false: no Windows, sem isso os arquivos iriam com fim de linha \r\n para o Linux
git -c core.autocrlf=false archive --format=tar HEAD | "${SSH[@]}" 'mkdir -p /opt/shift-match && tar -x -C /opt/shift-match'

echo "== Reconstruindo"
"${SSH[@]}" 'cd /opt/shift-match && test -f .env || { echo "Falta /opt/shift-match/.env (modelo: backend/.env.example)"; exit 1; }
  cd infra && docker compose up -d --build && docker image prune -f >/dev/null'
echo "== Conferindo"
"${SSH[@]}" 'sleep 5; docker exec shift-match-api-1 python -c "import urllib.request; print(urllib.request.urlopen(\"http://127.0.0.1:8001/api/health\").read().decode())"'
echo "Pronto."
