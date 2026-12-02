#!/usr/bin/env bash
# Faux binaire Claude Code pour les tests : vérifie les arguments clés et renvoie du JSON.
prompt=$(cat)
case " $* " in *" -p "*) ;; *) echo '{"is_error":true,"result":"missing -p"}'; exit 1;; esac
if [[ "$prompt" != *"<preuves>"* ]]; then echo '{"is_error":true,"result":"no evidence"}'; exit 1; fi
printf '{"type":"result","subtype":"success","is_error":false,"result":"# Brief de test\\n\\n**En bref** — tout va bien."}'
