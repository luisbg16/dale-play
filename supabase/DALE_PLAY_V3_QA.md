# Dale Play 3.0 — UX y voto para saltar

Base: 689b6fe. El modo individual no se modifica. En clásico se unifican
controles y búsqueda; en En una nota se añade la UX de turnos, votación,
respuesta, marcador y resultados. No se cambian las reglas de puntuación,
duración de escuchas, orden de la cola, reintentos o reproducción existente.

## Instalación
1. Aplicar el parche en una rama y ejecutar `node --test tests/*.test.mjs`
   y `npm run build`.
2. Terminar partidas actuales antes de instalar y no mezclar clientes viejos
   y nuevos. Ejecutar en Supabase el archivo
   `supabase/migrations/20261228_one_note_skip_votes.sql`.
3. Verificar la instalación:
   ```sql
   SELECT
     to_regprocedure('public.one_note_vote_skip(uuid,uuid,integer,uuid,boolean)') IS NOT NULL AS voto,
     to_regprocedure('public.one_note_skip_emergency_checked(uuid,uuid,integer,uuid)') IS NOT NULL AS emergencia,
     EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='rooms'
       AND column_name='one_note_skip_votes') AS columna,
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.rooms'::regclass
       AND tgname='one_note_reset_skip_votes' AND NOT tgisinternal) AS reinicio;
   ```
4. Subir la rama a Vercel Preview. Probar desde anfitrión y al menos un
   invitado. Solo tras validar integrar main. No ejecutar SQL de rollback
   sin restaurar primero el frontend.

## QA con 2–4 jugadores
- Individual: los controles se conservan tal como estaban.
- Clásico: mismo play circular, búsqueda y botones. Buscar y seleccionar,
  corregir una selección y enviar la respuesta. Probar móvil y escritorio.
- En una nota: tocar Adivinar; los demás jugadores ven reloj sticky arriba
  indicando quién responde. El jugador activo lo ve dentro del modal, no
  duplicado. Comprobar color a 5s y 3s y contador con 10/15/20/30s.
- En iOS y Android abrir teclado, buscar, desplazarse entre resultados y
  pulsar Responder; comprobar que el panel se adapta al viewport. Probar con
  nombres largos y pantallas pequeñas. Vibración solo si el navegador admite.
- En cola: comprobar posición real de espera. Al agotar tiempo o fallar, -1
  y su animación habitual. Acierto +1. Nadie más recibe penalización.
- Voto: 1/3 no salta; retirar vuelve a 0/3; doble clic no duplica.
  Todos los miembros registrados, incluido host, deben votar. Con unanimidad
  se muestra canción saltada y se conserva la revelación existente; el host
  puede continuar a siguiente ronda igual que antes. No resta puntos.
- Voto bloqueado con turnos o cola activa; el servidor también lo impide.
  Tras turno terminado permite votar. Votos persistentes durante escuchas
  de la misma canción, se limpian en ronda nueva/revancha.
- Un jugador desconectado sigue registrado: host puede usar la opción de
  emergencia con confirmación y sin turnos pendientes. No intenta adivinar
  presencia por red, ya que la sesión actual no la registra de forma fiable.
- Clasificación: probar todos negativos, cambios de posición y empate.
  Podio muestra empate; stats personales cuentan aciertos, respuestas erradas
  y timeouts a partir de intentos registrados en esta partida.
- Revancha rápida/configurada: mismo código, puntuaciones y votos a cero.
- Salida accidental conserva el aviso anterior. No modificar Supabase si hay
  partidas en curso; los clientes antiguos aún conservan el salto directo
  anterior hasta recargar la página.

## Limitaciones de validación local
Pruebas unitarias y comprobaciones estáticas de SQL no sustituyen prueba de
RPC en Supabase ni verificación visual en móviles. Las nuevas RPC siguen el
modelo de sesión por ID de jugador del juego, sin rediseñar su autenticación.
No se agregan datos de canciones ni se cambia el reproductor.
