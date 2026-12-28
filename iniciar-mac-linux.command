#!/bin/sh
# Arranca un servidor local que solo responde a este ordenador.
cd "$(dirname "$0")" || exit 1
URL="http://localhost:4747/"
abrir() {
  if [ "$(uname)" = "Darwin" ]; then open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"
  else xdg-open "$URL" >/dev/null 2>&1; fi
}
if curl -s -o /dev/null "$URL"; then echo "English Lab ya estaba en marcha."; abrir; exit 0; fi
(sleep 1; abrir) &
echo "English Lab funciona en $URL"
echo "Deja esta ventana abierta mientras estudias. Para salir, ciérrala."
# En Mac, python3 solo es fiable si están instaladas las herramientas de Apple; si no, se usa Ruby.
if command -v python3 >/dev/null 2>&1 && { [ "$(uname)" != "Darwin" ] || xcode-select -p >/dev/null 2>&1; }; then
  exec python3 -m http.server 4747 --bind 127.0.0.1
elif command -v ruby >/dev/null 2>&1; then
  exec ruby -run -e httpd . -p 4747 -b 127.0.0.1
else
  echo "Necesitas Python 3: https://www.python.org/downloads/"
fi
