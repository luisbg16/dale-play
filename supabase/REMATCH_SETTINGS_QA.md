# Revancha configurable y protección de salida

Base: ca85ef7. No toca GamePage (modo individual), puntuaciones, canciones ni
rutinas existentes de respuestas y reinicio. La nueva función utiliza los
reinicios actuales. No cambia tablas ni políticas RLS.

## Aplicación
1. Aplicar el parche en una rama; ejecutar `node --test tests/*.test.mjs` y
   `npm run build`.
2. En Supabase SQL Editor ejecutar el contenido completo de
   `supabase/migrations/20261224_rematch_settings.sql`. La migración verifica
   las firmas de los reinicios existentes antes de crear la nueva RPC.
   Si falla, no desplegar el frontend.
3. Verificar la función:
   `select to_regprocedure('public.restart_game_with_settings(uuid,uuid,jsonb)') is not null as instalada;`
4. Desplegar rama de prueba en Vercel y probar con dos dispositivos. La función
   es SECURITY INVOKER: utiliza las políticas actuales (el anfitrión ya puede
   actualizar su sala desde la aplicación). No ampliar permisos para corregir
   un error sin revisar las políticas y el modelo de sesión.

## Pruebas reales
- En una nota: iniciar una sala de 5 rondas con dos jugadores. Tocar Individual,
  Con amigos y logo. Debe aparecer aviso. Cancelar conserva ronda, turno,
  contador y puntuación, no pausa el juego.
- Confirmar salir: vuelve a la pantalla elegida, sin borrar jugadores ni salas.
  El aviso protege la navegación superior, no el botón atrás/cierre del navegador.
- Repetir con modo clásico. Fuera de una partida, la navegación no pide permiso.
- Al terminar, ambos jugadores ven resultados. Solo el anfitrión puede iniciar
  revancha rápida o abrir configuración.
- Cambiar rondas, género(s), tiempo para responder y reintentos en En una nota.
  Cancelar no cambia nada. Guardar reinicia en ronda 1 con puntuaciones a cero,
  mismo código, jugadores y modo. Invitados entran automáticamente; comprobar
  género en varias rondas, tiempo y reglas.
- En clásico: repetir con géneros y rondas. No mostrar tiempo/reintentos de En
  una nota, que no son ajustables en clásico.
- Probar doble clic, género con menos de dos canciones y desconexión temporal.
  El error conserva el resultado anterior; otra petición no reinicia una sala
  que ya está jugando.
- Confirmar +1/-1, negativos, reproducción de revelación y modo individual.

## Reversión
Revertir primero el frontend a la revisión anterior. Después, si hace falta,
ejecutar `supabase/rollback/20261224_rematch_settings.sql`, que elimina
exclusivamente la nueva RPC. No revierte partidas que ya se iniciaron.
