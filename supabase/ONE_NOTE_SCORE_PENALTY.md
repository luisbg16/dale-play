# En una nota — penalización por respuesta incorrecta

## Alcance
- Acierto: +1 (existente). Respuesta incorrecta enviada: −1, incluso con score negativo.
- Pulsar Adivinar para entrar en cola, dejar vencer el turno, escuchar más, saltar, reiniciar, y los otros modos no tienen una nueva penalización.
- Se conservan los turnos, cola, configuración de reintentos, resultado de la ronda y clasificación actual. El desempate no se modifica.
- El marcador personal y la animación local de −1 utilizan la respuesta confirmada por Supabase; el score compartido sigue sincronizándose con Realtime.

## Despliegue (no ejecutar durante partidas activas)
1. En una base de QA, inspeccionar el tipo y restricciones de room_players.score; comprobar que admita enteros negativos. Si hay una restricción de no negatividad, detenerse y revisarla antes de cambiarla porque la tabla también se usa en otros modos.
2. Guardar la definición actual de one_note_submit_answer y verificar que coincida con la versión suministrada para este cambio.
3. Aplicar `supabase/migrations/20261223_one_note_score_penalty.sql`. La firma anterior de la RPC sigue funcionando; la nueva RPC comprueba el número de ronda y el instante del turno bajo el bloqueo de sala.
4. Probar el frontend de la rama en QA conectada a esa base. La rama no debe utilizar producción para pruebas.
5. Después de aprobar pruebas, programar la migración y el despliegue de frontend juntos sin partidas en curso. Actualizar las pestañas abiertas para que todos utilicen la versión nueva. La firma anterior también aplica la penalización cuando se realiza la migración, pero los clientes antiguos no muestran la animación ni envían el identificador de turno.
6. Para revertir: revertir primero el frontend y ejecutar `supabase/rollback/20261223_one_note_score_penalty.sql`. No se recalculan las puntuaciones históricas.

## Verificación previa de solo lectura
```sql
SELECT column_name, data_type, column_default, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'room_players'
AND column_name = 'score';

SELECT conname, pg_get_constraintdef(oid) AS definicion
FROM pg_constraint
WHERE conrelid = 'public.room_players'::regclass;
```

## Pruebas funcionales pendientes en QA
- Dos clientes en una sala En una nota: fallo 0 → −1; segundo fallo permitido por las reglas de turno → −2; acierto → −1.
- Una animación por respuesta incorrecta confirmada, únicamente en el dispositivo que pierde el punto; verificar móvil y escritorio.
- Doble clic, petición repetida, petición de turno anterior, fuera de plazo, ID vacío: no descuentan más de una vez.
- Vencimiento de turno sin enviar respuesta: no descuenta. Entrar en cola, escuchar más y saltar: no descuentan.
- Cola de jugadores: el siguiente toma el turno tras un fallo, con y sin reintentos; se conservan las condiciones de cierre por nadie acertó.
- Final con todos negativos: gana el mayor score (−2 antes de −5). Al reiniciar todos vuelven a 0.
- Comprobar actualización Realtime en los clientes y resultados finales.
- Regresión de individual y multijugador clásico sin cambios.

## Verificación local
`node --test tests/one-note-penalty.test.mjs` usa respuestas simuladas de Supabase para validar el envío, bloqueo de doble clic, animación y orden numérico; no sustituye las pruebas SQL ni de navegador.
