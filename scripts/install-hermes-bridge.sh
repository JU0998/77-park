#!/usr/bin/env bash
# Instala a ponte Hermes → Habblaud (~/.hermes/plugins/habblaud_hermes e ~/.hermes/profiles/*/plugins/habblaud_hermes)
# e a habilita no Hermes, em todos os profiles (o gateway multiplexa profiles: cada profile carrega os seus plugins).
# Uso: scripts/install-hermes-bridge.sh          instalar/habilitar
#      scripts/install-hermes-bridge.sh --remove  desabilitar e remover
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$HERE/bridge/habblaud_hermes"
shopt -s nullglob
HERMES="${HERMES_BIN:-hermes}"
command -v "$HERMES" >/dev/null || { echo 'Hermes CLI not found; set HERMES_BIN.' >&2; exit 1; }
[[ -d "$HOME/.hermes" && "${HERMES_HOME:-$HOME/.hermes}" == "$HOME/.hermes" ]] || { echo 'This helper requires the standard Hermes home.' >&2; exit 1; }

# $1 = home do profile (vazio = default), $2 = nome do profile (vazio = default)
install_one() {
  local home="$1" prof="$2"
  local dst="$home/plugins/habblaud_hermes"
  mkdir -p "$(dirname "$dst")"
  rm -rf "$dst"
  cp -R "$SRC" "$dst"
  python3 -m py_compile "$dst/__init__.py"
  if [ -n "$prof" ]; then
    "$HERMES" --profile "$prof" plugins enable habblaud_hermes
  else
    "$HERMES" plugins enable habblaud_hermes
  fi
}

if [ "${1:-}" = "--remove" ]; then
  "$HERMES" plugins disable habblaud_hermes >/dev/null 2>&1 || true
  rm -rf "$HOME/.hermes/plugins/habblaud_hermes"
  for d in "$HOME"/.hermes/profiles/*/; do
    p="$(basename "$d")"
    "$HERMES" --profile "$p" plugins disable habblaud_hermes >/dev/null 2>&1 || true
    rm -rf "$d/plugins/habblaud_hermes"
  done
  echo "habblaud_hermes removido de ~/.hermes (e dos profiles)"
  exit 0
fi

install_one "$HOME/.hermes" ""
echo "instalado/habilitado: default"
for d in "$HOME"/.hermes/profiles/*/; do
  p="$(basename "$d")"
  install_one "${d%/}" "$p"
  echo "instalado/habilitado: $p"
done
echo "Teste: chame uma ferramenta em qualquer profile e veja curl -s http://127.0.0.1:4747/api/snapshot"
