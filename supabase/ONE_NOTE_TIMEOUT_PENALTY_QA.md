# En una nota: penalización por agotar el tiempo

Base: 4f6b921. El envío de respuestas acertadas e incorrectas, los modos
individual y clásico y las reglas de reintento quedan intactos.

## Instalación
1. Aplicar el parche en una rama, ejecutar `node --test tests/*.test.mjs` y `npm run build`.
2. Terminar las partidas actuales. En SQL Editor ejecutar el archivo
   `supabase/migrations/20261224_one_note_timeout_penalty.sql`.
   Agrega una columna nullable a room_buzzes y una RPC que reutiliza la
   función original; no modifica ni borra datos previos.
3. Verificar:
   ```sql
   select
     to_regprocedure('public.one_note_timeout_turn_checked(uuid,uuid,integer,timestamp with time zone)') is not null as funcion_instalada,
     exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'room_buzzes'
         and column_name = 'timed_out_at'
     ) as evento_instalado;
   ```
4. Desplegar la rama Preview. Abrir la nueva versión en anfitrión e invitados.
   Las pestañas viejas aún llaman la RPC original sin penalización, por lo que
   no deben mezclarse versiones ni probarse en salas de partidas activas.
5. Tras validar, desplegar main. Todos deben recargar la app.

## Pruebas en dos dispositivos
- Jugador A toca Adivinar, espera turno y no responde: 0 → -1 y animación
  roja únicamente en su dispositivo. No resta a quienes esperan en cola.
- Repetir sin reintentos y con reintentos. Con reintentos, volver a agotar
  el tiempo en otro nivel: -1 → -2.
- Enviar una canción incorrecta: resta -1 una vez y muestra la animación
  existente. Acertar: suma +1. No tocar Adivinar: no cambia puntuación.
- Probar que el siguiente jugador en cola recibe su turno normalmente.
- Agotar el tiempo como anfitrión y como invitado. Actualizar/reconectar:
  no debe repetirse la animación de un vencimiento histórico.
- Comprobar que una nueva partida de la misma sala reinicia puntuaciones
  y que el modo individual y clásico mantienen sus reglas.
- Comprobar con pocos segundos restantes y conexiones lentas que una
  respuesta y un timeout simultáneos no causan dos descuentos.

## Reversión
Primero revertir el frontend. La migración de rollback elimina solo la
nueva RPC; conserva el registro nullable timed_out_at para no perder datos.
No reintegra puntos de partidas ya disputadas.
