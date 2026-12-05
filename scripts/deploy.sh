#!/bin/bash
set -euo pipefail

# Deploy de nutri-app en la VPS (estándar OPS-002).
# La app corre como app-nutri-app.service (usuario deploy-nutri-app) desde
# /srv/apps/nutri-app/current. El deploy unificado hace fetch de origin/main,
# compila como el usuario de servicio, crea un release nuevo, reinicia la unidad,
# verifica salud y hace rollback automático si falla.
#
# Uso (en la VPS, como root): bash /root/deploy_nutri.sh
#   equivalente a: /usr/local/sbin/app-deploy nutri-app

exec /usr/local/sbin/app-deploy nutri-app "$@"
