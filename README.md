# nglobal
App Don Pedro

## Embarques USA

La captura importa el Excel, solicita las cinco fotos y confirma el embarque, sus partidas y un solo despacho de Operaciones USA en una sola transacción. El folio del despacho tiene el formato `EMB-000001`, con seis dígitos. Las fotos quedan en el bucket privado `usa-embarques-evidencias`. Para consultarlas, abre el despacho y usa **Evidencias del embarque → Ver fotos**.

Para probar la entrega:

1. En Supabase de pruebas, verifica el esquema que usan `usa_embarques`, `usa_embarques_detalle` y `usa_shipment_reports`. Aplica las migraciones de Embarques pendientes en orden: `202611240001_finalizar_embarque_usa.sql`, `202611240002_folio_embarque_usa_seis_digitos.sql`, `202611250001_celular_operador_embarque_usa.sql` y `202611300001_tive_embarques.sql`.
2. Usa una cuenta operativa con rol asignado en `app_metadata.role`. El rol definido solo en `user_metadata` no concede permisos para finalizar ni para leer evidencias.
3. Importa el Excel en el paso 1 y verifica los datos de salida y el celular. Revisa los productos y las tarimas en el paso 2, adjunta las cinco fotos y confirma. Abre Operaciones USA, busca el folio y verifica que aparezca un solo despacho, que cuadren sus cajas y que se puedan abrir las fotos después de recargar.
4. Ejecuta `npm ci`, `npm run test:embarques` y `npm run build`. Para las pruebas SQL, ejecuta `tests/sql/embarques-schema.sql`, las migraciones de Embarques en orden y `tests/sql/embarques-finalize.sql` sobre una base PostgreSQL vacía dedicada a pruebas.

### Integración con Tive

Cada captura registra un tramo terrestre, marítimo o aéreo. Selecciona el origen y el destino entre las ubicaciones guardadas de Tive. Una plantilla de un solo tramo puede completar la modalidad y las ubicaciones identificadas. Si el catálogo de ubicaciones no está disponible, puedes capturar los IDs manualmente. Para marítimo agrega el contenedor y para aéreo agrega el AWB. Usa el folio EMB para localizar el envío en Tive y **Operaciones USA → Detalle → Tive** para ver su estado y alertas.

1. En los secretos de Edge Functions del entorno de pruebas configura `TIVE_ACCOUNT_ID`, `TIVE_CLIENT_ID`, `TIVE_CLIENT_SECRET`, `TIVE_WORKER_SECRET` y `TIVE_ALERT_WEBHOOK_SECRET`. Usa secretos distintos para el trabajo programado y el webhook. Configura los perfiles de alerta por modalidad con `TIVE_ALERT_PRESET_IDS_ROAD`, `TIVE_ALERT_PRESET_IDS_OCEAN` y `TIVE_ALERT_PRESET_IDS_AIR`, separados por comas, de acuerdo con la cuenta.
2. Despliega las funciones `tive-envios` y `tive-alertas` en ese proyecto. Cada una verifica su propio encabezado secreto y recibe llamadas externas a Supabase Auth. Deshabilita la verificación JWT del gateway para estas dos funciones al desplegarlas, sin cambiar la configuración del webhook anterior.
3. Crea un trabajo de Supabase Cron que haga POST a `/functions/v1/tive-envios` cada minuto. Usa el secreto guardado en Vault para el encabezado `x-ng-tive-worker`. El trabajo toma los despachos pendientes y guarda el identificador devuelto por Tive. Si el resultado de una creación es incierto, busca el folio en las siguientes ejecuciones sin repetir la creación.
4. En Tive crea un webhook de **All Alert Notifications** con el formato JSON predeterminado. Usa `/functions/v1/tive-alertas` y agrega el encabezado `x-ng-tive-alertas` con el secreto de ese entorno. Verifica que los perfiles realmente tengan las alertas de temperatura, desvío y parada correspondientes a cada tramo. El registro de alertas de este flujo funciona con WhatsApp en pausa.
5. Despliega `tive-catalogos` en el mismo proyecto. La función valida la sesión con Supabase Auth y comprueba `app_metadata.role`. Si la despliegas con `--no-verify-jwt`, esa validación se realiza dentro de la función. Revisa que `EDGE_ALLOWED_ORIGINS` incluya los orígenes de la app de ese entorno. Para pruebas locales agrega `http://localhost:3000` y `http://127.0.0.1:3000` a la lista existente, separada por comas.
