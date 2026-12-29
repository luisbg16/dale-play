import GameDialog from '../components/GameDialog'
import { TurnTimer, SkipVote, LiveRanking, FinalPodium, useAnswerViewport } from '../components/OneNoteUx'
import { queuePosition } from '../lib/oneNoteUx.mjs'
import { observeTimeouts } from '../lib/oneNoteTimeoutFeedback.mjs'
import { useGameExitGuard } from '../lib/gameExitGuard'
import RematchActions, { useRematchSync } from '../components/RematchActions'
import './OneNoteScorePenalty.css'
import { createPortal } from 'react-dom'

import {
  useEffect,
  useRef,
  useState
} from 'react'

import {
  useNavigate,
  useParams
} from 'react-router-dom'

import {
  Play,
  Pause,
  Search,
  ArrowRight,
  CircleHelp,
  X
} from 'lucide-react'

import {
  supabase
} from '../lib/supabase'

import {
  loadSpotifyIframeApi
} from '../lib/spotifyIframe'


const REVEAL_PLAY_SECONDS = 10

const LISTEN_LEVELS = [
  { duration: 5, label: '5s' },
  { duration: 10, label: '10s' },
  { duration: 15, label: '15s' },
  { duration: 20, label: '20s' },
  { duration: 30, label: '30s' }
]


function normalizeText(value = '') {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}


function searchLibrary(
  library,
  search
) {
  const needle =
    normalizeText(search)


  if (!needle) {
    return []
  }


  return library
    .map(song => {
      const title =
        normalizeText(song.title)

      const artist =
        normalizeText(song.artist)

      const combined =
        `${title} ${artist}`


      let score = 0


      if (title === needle) {
        score = 100
      } else if (
        title.startsWith(needle)
      ) {
        score = 90
      } else if (
        artist.startsWith(needle)
      ) {
        score = 80
      } else if (
        title.includes(needle)
      ) {
        score = 70
      } else if (
        artist.includes(needle)
      ) {
        score = 60
      } else if (
        combined.includes(needle)
      ) {
        score = 50
      }


      return {
        song,
        score
      }
    })
    .filter(
      item =>
        item.score > 0
    )
    .sort(
      (a, b) =>
        b.score - a.score
    )
    .slice(0, 12)
    .map(
      item =>
        item.song
    )
}


function isMobileLikeDevice() {
  if (
    typeof window === 'undefined'
  ) {
    return false
  }


  return Boolean(
    window.matchMedia?.(
      '(pointer: coarse)'
    )?.matches ||
    navigator.maxTouchPoints > 0
  )
}


function PlaybackTimeline({
  levels,
  currentIndex,
  isPlaying
}) {
  const maxDuration =
    levels[levels.length - 1].duration

  const currentDuration =
    levels[
      Math.min(
        Math.max(currentIndex, 0),
        levels.length - 1
      )
    ]?.duration || 0

  const [elapsed, setElapsed] =
    useState(0)

  useEffect(() => {
    setElapsed(0)

    if (!isPlaying) {
      return
    }

    const startedAt =
      performance.now()

    const updateProgress = () => {
      const seconds =
        (performance.now() - startedAt) /
        1000

      setElapsed(
        Math.min(
          currentDuration,
          seconds
        )
      )
    }

    updateProgress()

    const interval =
      setInterval(
        updateProgress,
        50
      )

    return () => {
      clearInterval(interval)
    }
  }, [
    isPlaying,
    currentIndex,
    currentDuration
  ])

  const progress =
    Math.min(
      100,
      Math.max(
        0,
        (elapsed / maxDuration) * 100
      )
    )

  return (
    <div
      aria-hidden="true"
      style={{
        width: 'min(520px, 88vw)',
        margin: '12px auto 5px',
        position: 'relative',
        height: 12
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 5,
          height: 3,
          borderRadius: 999,
          background: 'rgba(255,255,255,.12)',
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            width: `${progress}%`,
            height: '100%',
            borderRadius: 999,
            background: '#ff8a42',
            transition: 'width .05s linear'
          }}
        />
      </div>

      {levels
        .slice(0, -1)
        .map(level => {
          const left =
            (level.duration / maxDuration) * 100

          return (
            <span
              key={level.duration}
              style={{
                position: 'absolute',
                left: `${left}%`,
                top: 2,
                width: 1,
                height: 9,
                background: 'rgba(255,255,255,.38)',
                transform: 'translateX(-.5px)',
                borderRadius: 1
              }}
            />
          )
        })}

      <span
        style={{
          position: 'absolute',
          right: 0,
          top: 2,
          width: 1,
          height: 9,
          background: 'rgba(255,255,255,.38)',
          borderRadius: 1
        }}
      />
    </div>
  )
}


export default function OneNoteGamePage() {
  const { code } =
    useParams()

  const navigate =
    useNavigate()


  /*
  =====================================
  DATOS
  =====================================
  */

  const [room, setRoom] =
    useState(null)

  useGameExitGuard(room?.status === 'playing')
  useRematchSync(room)

  const [player, setPlayer] =
    useState(null)

  const [players, setPlayers] =
    useState([])
  const [finalBuzzes, setFinalBuzzes] = useState(null)
  const [showEmergencySkip, setShowEmergencySkip] = useState(false)
  const votePendingRef = useRef(false)
  const answerModalRef = useRef(null)

  const [scoreFeedback, setScoreFeedback] =
    useState({ sequence: 0, delta: 0 })

  const submittingAnswerRef =
    useRef(false)

  const [songs, setSongs] =
    useState([])

  const [song, setSong] =
    useState(null)

  const [buzzSnapshot, setBuzzSnapshot] = useState(null)
  const timeoutFeedbackRef = useRef(null)
  const buzzes = buzzSnapshot?.rows || []


  /*
  =====================================
  BUSCADOR
  =====================================
  */

  const [query, setQuery] =
    useState('')

  const [
    selectedGuess,
    setSelectedGuess
  ] = useState(null)

  const [
    searchResults,
    setSearchResults
  ] = useState([])


  /*
  =====================================
  SPOTIFY
  =====================================
  */

  const [
    isPlaying,
    setIsPlaying
  ] = useState(false)

  const [
    spotifyReady,
    setSpotifyReady
  ] = useState(false)

  const [
    needsFirstPlayTap,
    setNeedsFirstPlayTap
  ] = useState(false)


  const iframeApiRef =
    useRef(null)

  const controllerRef =
    useRef(null)

  const stopTimerRef =
    useRef(null)

  const autoPlayKeyRef =
    useRef(null)

  const revealKeyRef =
    useRef(null)

  const spotifyPreparingRef =
    useRef(false)

  const firstPlayFallbackTimerRef =
    useRef(null)

  const playbackStartedRef =
    useRef(false)


  /*
  =====================================
  SONIDO COUNTDOWN
  =====================================
  */

  const countdownAudioRef =
    useRef(null)

  const lastCountdownSoundRef =
    useRef(null)


  /*
  =====================================
  COUNTDOWN DE RONDA
  =====================================
  */

  const [
    countdown,
    setCountdown
  ] = useState(0)

  const [
    roundReady,
    setRoundReady
  ] = useState(false)


  /*
  =====================================
  TIMER PARA RESPONDER
  =====================================
  */

  const [
    answerCountdown,
    setAnswerCountdown
  ] = useState(0)

  const serverOffsetRef =
    useRef(0)

  const timeoutRunningRef =
    useRef(false)


  /*
  =====================================
  ACCIONES
  =====================================
  */

  const [
    buzzing,
    setBuzzing
  ] = useState(false)

  const [
    submitting,
    setSubmitting
  ] = useState(false)

  const [
    skippingSong,
    setSkippingSong
  ] = useState(false)


  /*
  =====================================
  RESULTADOS
  =====================================
  */

  const [
    loadingFinalResults,
    setLoadingFinalResults
  ] = useState(false)

  const finishingRef =
    useRef(false)


  const [message, setMessage] =
    useState('')

  const [
    showHowTo,
    setShowHowTo
  ] = useState(false)


  /*
  =====================================
  DERIVADOS
  =====================================
  */

  const listenLevel =
    Number(
      room?.one_note_level || 0
    )


  const currentListen =
    LISTEN_LEVELS[
      listenLevel
    ] || LISTEN_LEVELS[0]


  const activePlayer =
    players.find(
      item =>
        item.id ===
        room?.one_note_active_player_id
    )


  const winnerPlayer =
    players.find(
      item =>
        item.id ===
        room?.one_note_winner_player_id
    )


  const roundFinished =
    Boolean(
      room?.one_note_winner_player_id ||
      room?.one_note_result
    )


  const isMyTurn =
    room?.one_note_active_player_id ===
    player?.player_id


  const currentRoundBuzzes =
    buzzes.filter(
      item =>
        Number(
          item.round_number
        ) ===
        Number(
          room?.current_round
        )
    )


  const currentLevelBuzzes =
    currentRoundBuzzes.filter(
      item =>
        Number(
          item.listen_level
        ) ===
        listenLevel
    )


  const myCurrentBuzz =
    currentLevelBuzzes.find(
      item =>
        item.player_id ===
        player?.player_id
    )


  const failedThisListen =
    myCurrentBuzz?.status ===
    'wrong'


  const failedThisSong =
    currentRoundBuzzes.some(
      item =>
        item.player_id ===
          player?.player_id &&
        item.status ===
          'wrong'
    )


  const queuedThisListen =
    myCurrentBuzz?.status ===
    'queued'


  const mySkipVote = Boolean(
    player?.player_id &&
    (room?.one_note_skip_votes || []).includes(player.player_id)
  )

  const canBuzz =
    Boolean(
      room &&
      player &&
      room.status === 'playing' &&
      roundReady &&
      !roundFinished &&
      !isMyTurn &&
      !myCurrentBuzz &&
      !mySkipVote &&
      !skippingSong &&
      (
        room.allow_retries ||
        !failedThisSong
      )
    )


  const orderBuzzes =
    (
      room?.allow_retries
        ? currentLevelBuzzes
        : currentRoundBuzzes.filter(
            item =>
              item.status ===
                'queued' ||
              item.status ===
                'answering' ||
              item.status ===
                'wrong'
          )
    )
      .filter(
        item =>
          item.status !==
          'expired'
      )
      .sort(
        (a, b) =>
          new Date(
            a.created_at
          ) -
          new Date(
            b.created_at
          )
      )


  const myQueuePosition = queuePosition(currentLevelBuzzes, player?.player_id)
  const voteBlocked = !room || room.status !== 'playing' || !roundReady || buzzing ||
    roundFinished || Boolean(room.one_note_active_player_id) ||
    currentLevelBuzzes.some(item => item.status === 'queued' || item.status === 'answering')
  const myTimeout = currentRoundBuzzes.some(item =>
    item.player_id === player?.player_id && item.status === 'wrong' &&
    item.timed_out_at && (!room?.allow_retries || Number(item.listen_level) === listenLevel))

  useAnswerViewport(Boolean(isMyTurn && roundReady && !roundFinished), answerModalRef)

  useEffect(() => {
    setShowEmergencySkip(false)
  }, [room?.current_round, room?.current_song_id, room?.one_note_active_player_id, roundFinished])

  useEffect(() => {
    if (!isMyTurn || !room?.one_note_turn_started_at || roundFinished) return
    try { navigator.vibrate?.(60) } catch { /* Not available on every browser. */ }
  }, [isMyTurn, room?.one_note_turn_started_at, roundFinished])

  useEffect(() => {
    if (room?.status !== 'finished' || !room?.id) return
    let cancelled = false
    setFinalBuzzes(null)
    async function loadFinalStats() {
      // Only own attempts, in pages so long matches do not truncate counts.
      if (!player?.player_id) return
      const rows = []
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from('room_buzzes')
          .select('id, player_id, status, timed_out_at')
          .eq('room_id', room.id).eq('player_id', player.player_id)
          .order('id').range(offset, offset + 499)
        if (cancelled || error) return
        rows.push(...(data || []))
        if (!data || data.length < 500) break
      }
      if (!cancelled) setFinalBuzzes(rows)
    }
    loadFinalStats().catch(console.warn)
    return () => { cancelled = true }
  }, [room?.id, room?.status, player?.player_id])

  /*
  =====================================
  SONIDO DEL COUNTDOWN
  =====================================
  */

  function playCountdownSound(
    number
  ) {
    try {
      const AudioContextClass =
        window.AudioContext ||
        window.webkitAudioContext


      if (!AudioContextClass) {
        return
      }


      if (
        !countdownAudioRef.current
      ) {
        countdownAudioRef.current =
          new AudioContextClass()
      }


      const audioContext =
        countdownAudioRef.current


      if (
        audioContext.state ===
        'suspended'
      ) {
        audioContext
          .resume()
          .catch(() => {})
      }


      const oscillator =
        audioContext
          .createOscillator()


      const gain =
        audioContext
          .createGain()


      oscillator.type =
        'sine'


      oscillator.frequency.value =
        number === 1
          ? 720
          : 540


      gain.gain.setValueAtTime(
        0.035,
        audioContext.currentTime
      )


      gain.gain.exponentialRampToValueAtTime(
        0.001,
        audioContext.currentTime +
        0.09
      )


      oscillator.connect(
        gain
      )


      gain.connect(
        audioContext.destination
      )


      oscillator.start()


      oscillator.stop(
        audioContext.currentTime +
        0.09
      )

    } catch (error) {
      console.warn(
        'No se pudo reproducir el sonido del countdown',
        error
      )
    }
  }


  /*
  =====================================
  INICIO
  =====================================
  */

  useEffect(() => {
    loadInitial()

    syncServerClock()


    loadSpotifyIframeApi()
      .then(api => {
        iframeApiRef.current =
          api
      })
      .catch(error => {
        console.error(error)
      })


    const clockInterval =
      setInterval(
        syncServerClock,
        60000
      )


    return () => {
      clearInterval(
        clockInterval
      )

      clearTimeout(
        stopTimerRef.current
      )

      clearTimeout(
        firstPlayFallbackTimerRef.current
      )


      try {
        controllerRef.current
          ?.destroy?.()
      } catch {
        // nada
      }


      try {
        countdownAudioRef.current
          ?.close?.()
      } catch {
        // nada
      }
    }
  }, [
    code
  ])


  /*
  =====================================
  RELOJ DEL SERVIDOR
  =====================================
  */

  async function syncServerClock() {
    const started =
      Date.now()


    const {
      data,
      error
    } =
      await supabase
        .rpc(
          'get_server_time'
        )


    const finished =
      Date.now()


    if (
      error ||
      !data
    ) {
      return
    }


    const midpoint =
      started +
      (
        finished -
        started
      ) / 2


    serverOffsetRef.current =
      new Date(
        data
      ).getTime() -
      midpoint
  }


  function serverNow() {
    return (
      Date.now() +
      serverOffsetRef.current
    )
  }


  /*
  =====================================
  CARGA INICIAL
  =====================================
  */

  async function loadInitial() {
    const {
      data: roomData,
      error
    } =
      await supabase
        .from('rooms')
        .select('*')
        .eq(
          'code',
          code
        )
        .single()


    if (
      error ||
      !roomData
    ) {
      setMessage(
        'No encontré esta sala.'
      )

      return
    }


    const session =
      sessionStorage.getItem(
        `daleplay-room-${code}`
      )


    if (!session) {
      setMessage(
        'No estás registrado.'
      )

      return
    }


    let playerSession


    try {
      playerSession =
        JSON.parse(
          session
        )
    } catch {
      setMessage(
        'No pude recuperar tu sesión.'
      )

      return
    }


    setPlayer(
      playerSession
    )


    if (
      roomData.status ===
      'finished'
    ) {
      setLoadingFinalResults(
        true
      )


      const {
        data: finalPlayers,
        error: finalPlayersError
      } =
        await supabase
          .from('room_players')
          .select('*')
          .eq(
            'room_id',
            roomData.id
          )
          .order(
            'score',
            {
              ascending: false
            }
          )


      if (
        !finalPlayersError
      ) {
        setPlayers(
          finalPlayers || []
        )
      }


      await loadSongs(
        roomData.genres
      )


      setRoom(
        roomData
      )


      setLoadingFinalResults(
        false
      )


      return
    }


    setRoom(
      roomData
    )


    await Promise.all([
      loadPlayers(
        roomData.id
      ),

      loadSongs(
        roomData.genres
      ),

      loadBuzzes(
        roomData.id,
        roomData.current_round
      )
    ])


    if (
      roomData.current_song_id
    ) {
      await loadSong(
        roomData.current_song_id
      )
    }
  }


  /*
  =====================================
  REFRESH SALA
  =====================================
  */

  async function refreshRoom() {
    if (!room?.id) {
      return null
    }


    const {
      data,
      error
    } =
      await supabase
        .from('rooms')
        .select('*')
        .eq(
          'id',
          room.id
        )
        .single()


    if (
      !error &&
      data
    ) {
      setRoom(
        data
      )

      return data
    }


    return null
  }


  /*
  =====================================
  JUGADORES
  =====================================
  */

  async function loadPlayers(
    roomId
  ) {
    const {
      data,
      error
    } =
      await supabase
        .from('room_players')
        .select('*')
        .eq(
          'room_id',
          roomId
        )
        .order(
          'score',
          {
            ascending: false
          }
        )


    if (error) {
      console.error(error)

      return []
    }


    setPlayers(
      data || []
    )


    return data || []
  }


  /*
  =====================================
  CANCIONES
  =====================================
  */

  async function loadSongs(
    allowedGenres = null
  ) {
    const {
      data,
      error
    } =
      await supabase
        .from('songs')
        .select(
          'id, title, artist, spotify_id, album_image_url, genre'
        )
        .eq(
          'active',
          true
        )


    if (error) {
      console.error(error)

      return []
    }


    const genres =
      Array.isArray(
        allowedGenres
      )
        ? allowedGenres
        : []


    const cleanSongs =
      (data || [])
        .filter(
          item =>
            Boolean(
              item.spotify_id
            ) &&
            (
              !genres.length ||
              genres.includes(
                item.genre
              )
            )
        )


    setSongs(
      cleanSongs
    )


    return cleanSongs
  }


  async function loadSong(
    songId
  ) {
    if (!songId) {
      return
    }


    const {
      data,
      error
    } =
      await supabase
        .from('songs')
        .select('*')
        .eq(
          'id',
          songId
        )
        .single()


    if (error) {
      console.error(error)

      return
    }


    setSong(
      data
    )
  }


  /*
  =====================================
  BUZZES
  =====================================
  */

  async function loadBuzzes(
    roomId,
    roundNumber
  ) {
    if (!roundNumber) {
      return
    }


    const {
      data,
      error
    } =
      await supabase
        .from('room_buzzes')
        .select('*')
        .eq(
          'room_id',
          roomId
        )
        .eq(
          'round_number',
          roundNumber
        )
        .order(
          'created_at',
          {
            ascending: true
          }
        )


    if (error) {
      console.error(error)

      return
    }


    setBuzzSnapshot({
      roomId,
      roundNumber,
      rows: data || []
    })
  }


  /*
  =====================================
  COUNTDOWN 3...2...1
  =====================================
  */

  useEffect(() => {
    if (
      !room?.round_started_at ||
      room.status !== 'playing' ||
      roundFinished
    ) {
      setCountdown(0)
      setRoundReady(false)

      return
    }


    const updateCountdown = () => {
      const startTime =
        new Date(
          room.round_started_at
        ).getTime()


      const remainingMs =
        startTime -
        serverNow()


      if (
        remainingMs <= 0
      ) {
        setCountdown(0)
        setRoundReady(true)

        return
      }


      setCountdown(
        Math.min(
          Math.ceil(
            remainingMs /
            1000
          ),
          3
        )
      )


      setRoundReady(false)
    }


    updateCountdown()


    const interval =
      setInterval(
        updateCountdown,
        100
      )


    return () => {
      clearInterval(
        interval
      )
    }
  }, [
    room?.round_started_at,
    room?.current_round,
    room?.status,
    roundFinished
  ])


  /*
  =====================================
  BEEP DEL 3...2...1
  =====================================
  */

  useEffect(() => {
    if (
      !player ||
      room?.status !==
        'playing' ||
      roundFinished ||
      countdown <= 0
    ) {
      return
    }


    const key =
      `${room?.current_round}:${countdown}`


    if (
      lastCountdownSoundRef.current ===
      key
    ) {
      return
    }


    lastCountdownSoundRef.current =
      key


    playCountdownSound(
      countdown
    )

  }, [
    countdown,
    room?.current_round,
    room?.status,
    roundFinished,
    player?.player_id
  ])


  /*
  =====================================
  SPOTIFY
  =====================================
  */

  useEffect(() => {
    if (
      !song?.spotify_id ||
      !player?.is_host ||
      room?.status !== 'playing'
    ) {
      return
    }


    let cancelled =
      false


    async function initializeSpotify() {
      await prepareSpotify(
        song.spotify_id
      )


      if (
        !cancelled &&
        !controllerRef.current
      ) {
        setTimeout(
          () => {
            if (
              !cancelled &&
              !controllerRef.current
            ) {
              prepareSpotify(
                song.spotify_id
              )
            }
          },
          250
        )
      }
    }


    initializeSpotify()


    return () => {
      cancelled =
        true
    }

  }, [
    song?.spotify_id,
    player?.is_host,
    room?.status
  ])


  async function prepareSpotify(
    spotifyId
  ) {
    if (
      !spotifyId ||
      spotifyPreparingRef.current
    ) {
      return
    }


    spotifyPreparingRef.current =
      true


    try {
      const api =
        iframeApiRef.current ||
        await loadSpotifyIframeApi()


      iframeApiRef.current =
        api


      const uri =
        `spotify:track:${spotifyId}`


      setSpotifyReady(
        false
      )


      if (
        controllerRef.current
      ) {
        controllerRef.current
          .loadEntity(
            uri,
            false,
            0
          )


        setTimeout(
          () => {
            setSpotifyReady(
              true
            )
          },
          450
        )


        return
      }


      let element =
        null


      for (
        let attempt = 0;
        attempt < 10;
        attempt += 1
      ) {
        element =
          document.getElementById(
            'one-note-spotify'
          )


        if (element) {
          break
        }


        await new Promise(
          resolve =>
            setTimeout(
              resolve,
              60
            )
        )
      }


      if (!element) {
        return
      }


      api.createController(
        element,
        {
          width: '100%',
          height: 80,
          uri
        },
        controller => {
          controllerRef.current =
            controller


          controller.addListener(
            'ready',
            () => {
              setSpotifyReady(
                true
              )
            }
          )


          controller.addListener(
            'playback_update',
            event => {
              const data =
                event?.data


              if (!data) {
                return
              }


              const actuallyPlaying =
                data.isPaused === false


              if (
                actuallyPlaying
              ) {
                playbackStartedRef.current =
                  true


                setIsPlaying(
                  true
                )


                setNeedsFirstPlayTap(
                  false
                )


                clearTimeout(
                  firstPlayFallbackTimerRef.current
                )
              } else {
                setIsPlaying(
                  false
                )
              }
            }
          )
        }
      )


    } catch (error) {
      console.error(
        error
      )

    } finally {
      spotifyPreparingRef.current =
        false
    }
  }


  /*
  =====================================
  REPRODUCCIÓN
  =====================================
  */

  function playDuration(
    seconds,
    options = {}
  ) {
    const {
      firstPlay = false,
      reveal = false
    } = options


    if (
      !player?.is_host ||
      !controllerRef.current ||
      !spotifyReady ||
      (reveal ? !roundFinished : roundFinished)
    ) {
      return false
    }


    clearTimeout(
      stopTimerRef.current
    )


    try {
      if (firstPlay) {
        controllerRef.current
          .play()
      } else {
        controllerRef.current
          .restart()
      }


      setIsPlaying(
        true
      )


      stopTimerRef.current =
        setTimeout(
          () => {
            controllerRef.current
              ?.pause()


            setIsPlaying(
              false
            )
          },
          seconds * 1000
        )


      return true

    } catch (error) {
      console.error(error)


      setIsPlaying(
        false
      )


      return false
    }
  }


  function playFragment() {
    if (
      listenLevel === 0 &&
      needsFirstPlayTap
    ) {
      manualFirstPlay()

      return
    }


    playDuration(
      currentListen.duration
    )
  }


  function stopFragment() {
    clearTimeout(
      stopTimerRef.current
    )


    controllerRef.current
      ?.pause()


    setIsPlaying(
      false
    )
  }


  /*
  =====================================
  CANCIÓN REVELADA — SOLO EL HOST
  =====================================
  */

  function playRevealSong() {
    if (
      !player?.is_host ||
      room?.status !== 'playing' ||
      !roundFinished ||
      !spotifyReady ||
      !controllerRef.current ||
      song?.id !== room.current_song_id
    ) {
      return false
    }

    clearTimeout(firstPlayFallbackTimerRef.current)
    setNeedsFirstPlayTap(false)

    const firstPlay = !playbackStartedRef.current

    // El mismo controlador de la ronda: no se añade otra fuente de audio.
    stopFragment()
    playbackStartedRef.current = false

    const attempted = playDuration(REVEAL_PLAY_SECONDS, {
      firstPlay,
      reveal: true
    })

    if (attempted) {
      // Si el navegador exige un gesto, dejamos disponible el botón manual.
      firstPlayFallbackTimerRef.current = setTimeout(() => {
        if (!playbackStartedRef.current) {
          setIsPlaying(false)
        }
      }, 900)
    }

    return attempted
  }


  useEffect(() => {
    if (
      !player?.is_host ||
      room?.status !== 'playing' ||
      !roundFinished
    ) {
      if (revealKeyRef.current !== null) {
        clearTimeout(firstPlayFallbackTimerRef.current)
        stopFragment()
        revealKeyRef.current = null
      }
      return
    }

    if (
      !spotifyReady ||
      !song?.id ||
      song.id !== room.current_song_id
    ) {
      return
    }

    const key = `${room.id}:${room.current_round}:${room.current_song_id}:${room.round_started_at}`

    if (revealKeyRef.current === key) {
      return
    }

    // Realtime y el polling pueden traer el mismo resultado repetidamente.
    revealKeyRef.current = key
    playRevealSong()
  }, [
    player?.is_host,
    room?.status,
    room?.id,
    room?.current_round,
    room?.current_song_id,
    room?.round_started_at,
    roundFinished,
    spotifyReady,
    song?.id
  ])


  /*
  =====================================
  PRIMER PLAY AUTOMÁTICO
  =====================================
  */

  useEffect(() => {
    if (
      !player?.is_host ||
      !roundReady ||
      !spotifyReady ||
      roundFinished ||
      !room?.current_round
    ) {
      return
    }


    const key =
      `${room.current_round}:0`


    if (
      autoPlayKeyRef.current ===
      key
    ) {
      return
    }


    autoPlayKeyRef.current =
      key


    clearTimeout(
      firstPlayFallbackTimerRef.current
    )


    playbackStartedRef.current =
      false


    setNeedsFirstPlayTap(
      false
    )


    const attempted =
      playDuration(
        LISTEN_LEVELS[0]
          .duration,
        {
          firstPlay: true
        }
      )


    if (
      attempted &&
      isMobileLikeDevice()
    ) {
      firstPlayFallbackTimerRef.current =
        setTimeout(
          () => {
            if (
              !playbackStartedRef.current
            ) {
              clearTimeout(
                stopTimerRef.current
              )


              setIsPlaying(
                false
              )


              setNeedsFirstPlayTap(
                true
              )
            }
          },
          900
        )
    }

  }, [
    player?.is_host,
    roundReady,
    spotifyReady,
    room?.current_round,
    roundFinished
  ])


  /*
  =====================================
  FALLBACK MÓVIL
  =====================================
  */

  function manualFirstPlay() {
    if (
      !player?.is_host ||
      !controllerRef.current ||
      !spotifyReady ||
      roundFinished
    ) {
      return
    }


    clearTimeout(
      firstPlayFallbackTimerRef.current
    )


    playbackStartedRef.current =
      false


    setNeedsFirstPlayTap(
      false
    )


    try {
      controllerRef.current
        .play()


      setIsPlaying(
        true
      )


      clearTimeout(
        stopTimerRef.current
      )


      stopTimerRef.current =
        setTimeout(
          () => {
            controllerRef.current
              ?.pause()


            setIsPlaying(
              false
            )
          },
          LISTEN_LEVELS[0]
            .duration * 1000
        )

    } catch (error) {
      console.error(error)


      setIsPlaying(
        false
      )


      setNeedsFirstPlayTap(
        true
      )
    }
  }


  /*
  =====================================
  PARAR AL RESPONDER
  =====================================
  */

  useEffect(() => {
    if (
      player?.is_host &&
      room?.one_note_active_player_id
    ) {
      stopFragment()
    }
  }, [
    room?.one_note_active_player_id,
    player?.is_host
  ])


  /*
  =====================================
  TIMER PARA RESPONDER
  =====================================
  */

  useEffect(() => {
    if (
      !room?.one_note_active_player_id ||
      !room?.one_note_turn_started_at ||
      roundFinished
    ) {
      setAnswerCountdown(0)

      timeoutRunningRef.current =
        false

      return
    }


    const updateTimer = () => {
      const startedAt =
        new Date(
          room.one_note_turn_started_at
        ).getTime()


      const seconds =
        Number(
          room.one_note_answer_seconds ||
          10
        )


      const endTime =
        startedAt +
        seconds *
        1000


      const remaining =
        Math.max(
          0,
          Math.ceil(
            (
              endTime -
              serverNow()
            ) / 1000
          )
        )


      setAnswerCountdown(
        remaining
      )


      if (
        remaining <= 0 &&
        player?.is_host &&
        !timeoutRunningRef.current
      ) {
        timeoutRunningRef.current =
          true


        timeoutActivePlayer(
          room.one_note_active_player_id
        )
      }
    }


    timeoutRunningRef.current =
      false


    updateTimer()


    const interval =
      setInterval(
        updateTimer,
        150
      )


    return () => {
      clearInterval(
        interval
      )
    }
  }, [
    room?.one_note_active_player_id,
    room?.one_note_turn_started_at,
    room?.one_note_answer_seconds,
    roundFinished,
    player?.is_host
  ])


  async function timeoutActivePlayer(
    activePlayerId
  ) {
    const {
      error
    } =
      await supabase
        .rpc(
          'one_note_timeout_turn_checked',
          {
            p_room_id:
              room.id,

            p_player_id:
              activePlayerId,

            p_round_number:
              room.current_round,

            p_turn_started_at:
              room.one_note_turn_started_at
          }
        )


    if (error) {
      console.error(error)
    }


    await Promise.all([
      refreshRoom(),

      loadBuzzes(
        room.id,
        room.current_round
      ),

      loadPlayers(room.id)
    ])


    timeoutRunningRef.current =
      false
  }


  /*
  =====================================
  REALTIME
  =====================================
  */

  useEffect(() => {
    if (!room?.id) {
      return
    }


    const roomId =
      room.id


    const channel =
      supabase
        .channel(
          `one-note-${roomId}`
        )


        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'rooms',
            filter:
              `id=eq.${roomId}`
          },
          async payload => {
            const updated =
              payload.new


            const songChanged =
              updated.current_song_id !==
              room.current_song_id


            const roundChanged =
              Number(
                updated.current_round
              ) !==
              Number(
                room.current_round
              )


            if (
              updated.status ===
              'finished'
            ) {
              if (
                player?.is_host &&
                finishingRef.current
              ) {
                return
              }


              stopFragment()


              setLoadingFinalResults(
                true
              )


              const {
                data: finalPlayers,
                error: finalPlayersError
              } =
                await supabase
                  .from('room_players')
                  .select('*')
                  .eq(
                    'room_id',
                    updated.id
                  )
                  .order(
                    'score',
                    {
                      ascending: false
                    }
                  )


              if (
                !finalPlayersError
              ) {
                setPlayers(
                  finalPlayers || []
                )
              }


              setRoom(
                updated
              )


              setLoadingFinalResults(
                false
              )


              return
            }


            setRoom(
              updated
            )


            if (
              songChanged &&
              updated.current_song_id
            ) {
              await loadSong(
                updated.current_song_id
              )
            }


            if (
              roundChanged
            ) {
              autoPlayKeyRef.current =
                null


              playbackStartedRef.current =
                false


              lastCountdownSoundRef.current =
                null


              setNeedsFirstPlayTap(
                false
              )


              clearTimeout(
                firstPlayFallbackTimerRef.current
              )


              setQuery('')
              setSelectedGuess(null)
              setSearchResults([])
              setMessage('')


              await loadBuzzes(
                updated.id,
                updated.current_round
              )
            }


            if (
              updated.one_note_winner_player_id ||
              updated.one_note_result
            ) {
              await Promise.all([
                loadPlayers(
                  updated.id
                ),

                loadBuzzes(
                  updated.id,
                  updated.current_round
                )
              ])
            }
          }
        )


        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_buzzes',
            filter:
              `room_id=eq.${roomId}`
          },
          async () => {
            await Promise.all([
              loadBuzzes(
                roomId,
                room.current_round
              ),

              refreshRoom()
            ])
          }
        )


        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_players',
            filter:
              `room_id=eq.${roomId}`
          },
          () => {
            loadPlayers(
              roomId
            )
          }
        )


        .subscribe()


    return () => {
      supabase.removeChannel(
        channel
      )
    }
  }, [
    room?.id,
    room?.current_round,
    room?.current_song_id,
    player?.is_host
  ])


  /*
  =====================================
  SINCRONIZACIÓN DE RESPALDO
  =====================================
  */

  useEffect(() => {
    if (
      !room?.id ||
      !room?.current_round ||
      room?.status === 'finished'
    ) {
      return
    }


    const syncInterval =
      setInterval(
        async () => {
          if (
            player?.is_host &&
            finishingRef.current
          ) {
            return
          }


          const {
            data: freshRoom,
            error
          } =
            await supabase
              .from('rooms')
              .select('*')
              .eq(
                'id',
                room.id
              )
              .single()


          if (
            error ||
            !freshRoom
          ) {
            return
          }


          if (
            freshRoom.status ===
            'finished'
          ) {
            setLoadingFinalResults(
              true
            )


            const {
              data: finalPlayers,
              error: finalPlayersError
            } =
              await supabase
                .from('room_players')
                .select('*')
                .eq(
                  'room_id',
                  freshRoom.id
                )
                .order(
                  'score',
                  {
                    ascending: false
                  }
                )


            if (
              !finalPlayersError
            ) {
              setPlayers(
                finalPlayers || []
              )
            }


            setRoom(
              freshRoom
            )


            setLoadingFinalResults(
              false
            )


            return
          }


          const oldSong =
            room.current_song_id


          setRoom(
            freshRoom
          )


          if (
            freshRoom.current_song_id &&
            freshRoom.current_song_id !==
              oldSong
          ) {
            await loadSong(
              freshRoom.current_song_id
            )
          }


          await Promise.all([
            loadBuzzes(
              freshRoom.id,
              freshRoom.current_round
            ),

            loadPlayers(
              freshRoom.id
            )
          ])
        },
        1000
      )


    return () => {
      clearInterval(
        syncInterval
      )
    }
  }, [
    room?.id,
    room?.current_round,
    room?.current_song_id,
    room?.status,
    player?.is_host
  ])


  /*
  =====================================
  ADIVINAR
  =====================================
  */

  async function buzz() {
    if (
      !canBuzz ||
      buzzing ||
      votePendingRef.current
    ) {
      return
    }


    setBuzzing(
      true
    )

    setMessage('')


    try {
      const {
        data,
        error
      } =
        await supabase
          .rpc(
            'one_note_buzz',
            {
              p_room_id:
                room.id,

              p_player_id:
                player.player_id,

              p_round_number:
                room.current_round,

              p_listen_level:
                listenLevel
            }
          )


      if (error) {
        throw error
      }


      await Promise.all([
        loadBuzzes(
          room.id,
          room.current_round
        ),

        refreshRoom()
      ])


      if (
        data &&
        Number(data) > 1
      ) {
        setMessage(
          `Entraste #${data}`
        )
      }


    } catch (error) {
      console.error(error)


      setMessage(
        error.message ||
        'No se pudo registrar tu intento.'
      )

    } finally {
      setBuzzing(
        false
      )
    }
  }


  /*
  =====================================
  BUSCADOR
  =====================================
  */

  useEffect(() => {
    if (
      !isMyTurn ||
      selectedGuess ||
      query.trim().length < 2
    ) {
      setSearchResults([])

      return
    }


    setSearchResults(
      searchLibrary(
        songs,
        query
      )
    )
  }, [
    query,
    isMyTurn,
    songs,
    selectedGuess
  ])


  function selectGuess(
    item
  ) {
    setSelectedGuess(
      item
    )


    setQuery(
      `${item.title} — ${item.artist}`
    )


    setSearchResults([])
  }


  /*
  =====================================
  RESPONDER
  =====================================
  */

  async function submitAnswer() {
    if (
      !isMyTurn ||
      !selectedGuess?.spotify_id ||
      !room?.one_note_turn_started_at ||
      answerCountdown <= 0 ||
      submitting ||
      submittingAnswerRef.current
    ) {
      return
    }


    submittingAnswerRef.current = true

    setSubmitting(
      true
    )

    setMessage('')


    try {
      const {
        data,
        error
      } =
        await supabase
          .rpc(
            'one_note_submit_answer_checked',
            {
              p_room_id:
                room.id,

              p_player_id:
                player.player_id,

              p_spotify_id:
                selectedGuess.spotify_id,

              p_round_number:
                room.current_round,

              p_turn_started_at:
                room.one_note_turn_started_at
            }
          )


      if (error) {
        throw error
      }


      const result = Array.isArray(data) ? data[0] : data

      if (typeof result?.correct === 'boolean') {
        setScoreFeedback(current => ({
          sequence: current.sequence + 1,
          delta: result.correct ? 1 : -1
        }))
      }

      setQuery('')
      setSelectedGuess(null)
      setSearchResults([])


      await Promise.all([
        loadBuzzes(
          room.id,
          room.current_round
        ),

        refreshRoom(),

        loadPlayers(
          room.id
        )
      ])


    } catch (error) {
      console.error(error)


      setMessage(
        error.message ||
        'No se pudo enviar la respuesta.'
      )

    } finally {
      submittingAnswerRef.current = false
      setSubmitting(
        false
      )
    }
  }


  /*
  =====================================
  ESCUCHAR MÁS
  =====================================
  */

  async function hearMore() {
    if (
      !player?.is_host ||
      roundFinished ||
      room.one_note_active_player_id
    ) {
      return
    }


    stopFragment()

    setMessage('')


    setNeedsFirstPlayTap(
      false
    )


    clearTimeout(
      firstPlayFallbackTimerRef.current
    )


    const {
      data,
      error
    } =
      await supabase
        .rpc(
          'one_note_hear_more',
          {
            p_room_id:
              room.id,

            p_host_player_id:
              player.player_id
          }
        )


    if (error) {
      setMessage(
        error.message
      )

      return
    }


    const nextLevel =
      Number(data)


    await Promise.all([
      refreshRoom(),

      loadBuzzes(
        room.id,
        room.current_round
      )
    ])


    if (
      LISTEN_LEVELS[
        nextLevel
      ]
    ) {
      playDuration(
        LISTEN_LEVELS[
          nextLevel
        ].duration
      )
    }
  }


  /*
  =====================================
  SALTAR
  =====================================
  */

  async function submitSkipVote(vote) {
    if (voteBlocked || votePendingRef.current || !player?.player_id) return
    votePendingRef.current = true
    setSkippingSong(true)
    setMessage('')
    try {
      const { error } = await supabase.rpc('one_note_vote_skip', {
        p_room_id: room.id,
        p_player_id: player.player_id,
        p_round_number: room.current_round,
        p_song_id: room.current_song_id,
        p_vote: vote
      })
      if (error) throw error
      // Update only our confirmed vote immediately, even if the refresh is delayed.
      setRoom(current => {
        if (!current || current.id !== room.id ||
          current.current_round !== room.current_round ||
          current.current_song_id !== room.current_song_id ||
          current.status !== 'playing' || current.one_note_result ||
          current.one_note_winner_player_id) return current
        const votes = new Set(current.one_note_skip_votes || [])
        if (vote) votes.add(player.player_id)
        else votes.delete(player.player_id)
        return { ...current, one_note_skip_votes: [...votes] }
      })
      await refreshRoom()
    } catch (error) {
      setMessage(error.message || 'No se pudo registrar el voto.')
    } finally {
      votePendingRef.current = false
      setSkippingSong(false)
    }
  }

  async function skipSong() {
    if (!player?.is_host || voteBlocked || votePendingRef.current) return
    votePendingRef.current = true
    setSkippingSong(true)
    setMessage('')
    setShowEmergencySkip(false)
    try {
      const { error } = await supabase.rpc('one_note_skip_emergency_checked', {
        p_room_id: room.id,
        p_host_player_id: player.player_id,
        p_round_number: room.current_round,
        p_song_id: room.current_song_id
      })
      if (error) throw error
      await Promise.all([refreshRoom(), loadBuzzes(room.id, room.current_round)])
    } catch (error) {
      setMessage(error.message || 'No se pudo saltar la canción.')
    } finally {
      votePendingRef.current = false
      setSkippingSong(false)
    }
  }


  /*
  =====================================
  SIGUIENTE RONDA / RESULTADOS
  =====================================
  */

  async function nextRound() {
    if (
      !player?.is_host
    ) {
      return
    }


    stopFragment()


    setNeedsFirstPlayTap(
      false
    )


    clearTimeout(
      firstPlayFallbackTimerRef.current
    )


    /*
    =====================================
    ÚLTIMA RONDA

    FIX DEFINITIVO QUE YA PROBAMOS:

    Cambiamos finished y luego
    recargamos automáticamente.

    Así el host entra limpio
    al ranking y no queda negro.
    =====================================
    */

    if (
      room.current_round >=
      room.total_rounds
    ) {
      if (
        finishingRef.current
      ) {
        return
      }


      finishingRef.current =
        true

      setMessage('')


      try {
        const {
          error
        } =
          await supabase
            .from('rooms')
            .update({
              status:
                'finished',

              current_song_id:
                null,

              one_note_turn_started_at:
                null,

              one_note_active_player_id:
                null
            })
            .eq(
              'id',
              room.id
            )


        if (error) {
          throw error
        }


        setTimeout(
          () => {
            window.location.reload()
          },
          150
        )


      } catch (error) {
        console.error(
          'Error terminando partida:',
          error
        )


        finishingRef.current =
          false


        setMessage(
          error.message ||
          'No se pudieron cargar los resultados.'
        )
      }


      return
    }


    /*
    =====================================
    SIGUIENTE RONDA NORMAL
    =====================================
    */

    const candidates =
      songs.filter(
        item =>
          item.id !==
          room.current_song_id
      )


    if (!candidates.length) {
      setMessage(
        'No hay canciones disponibles.'
      )

      return
    }


    const nextSong =
      candidates[
        Math.floor(
          Math.random() *
          candidates.length
        )
      ]


    autoPlayKeyRef.current =
      null


    playbackStartedRef.current =
      false


    lastCountdownSoundRef.current =
      null


    const {
      error
    } =
      await supabase
        .from('rooms')
        .update({
          current_round:
            room.current_round + 1,

          current_song_id:
            nextSong.id,

          one_note_level:
            0,

          one_note_active_player_id:
            null,

          one_note_winner_player_id:
            null,

          one_note_turn_started_at:
            null,

          one_note_result:
            null
        })
        .eq(
          'id',
          room.id
        )


    if (error) {
      setMessage(
        error.message
      )
    }
  }


  /*
  =====================================
  JUGAR DE NUEVO
  =====================================
  */



  // Timeout penalties originate in the server's buzz update, not the local
  // countdown. This works for host and guests and deduplicates Realtime/polling.
  useEffect(() => {
    if (room?.status !== 'playing' || !player?.player_id) return

    const observed = observeTimeouts(timeoutFeedbackRef.current, buzzSnapshot, {
      roomId: room.id,
      roundNumber: room.current_round,
      playerId: player.player_id
    })
    timeoutFeedbackRef.current = observed.state

    if (observed.penalties > 0) {
      setScoreFeedback(current => ({
        sequence: current.sequence + observed.penalties,
        delta: -1
      }))
    }
  }, [buzzSnapshot, room?.id, room?.current_round, room?.status, player?.player_id])

  useEffect(() => {
    if (room?.status !== 'playing') {
      setScoreFeedback(current => current.delta === 0 ? current : { ...current, delta: 0 })
    }
  }, [room?.status])


  /*
  =====================================
  LOADING INICIAL
  =====================================
  */

  if (
    !room ||
    !player
  ) {
    return (
      <section className="one-note-game">

        <div className="solo-loading">
          {message ||
            'Cargando...'}
        </div>

      </section>
    )
  }


  /*
  =====================================
  PREPARANDO RESULTADOS
  =====================================
  */

  if (
    loadingFinalResults
  ) {
    return (
      <section className="one-note-game">

        <div className="one-note-result">

          <span>
            EN UNA NOTA
          </span>


          <h1>
            Preparando resultados...
          </h1>


          <p className="muted">
            Un momento...
          </p>

        </div>

      </section>
    )
  }


  /*
  =====================================
  RESULTADO FINAL
  =====================================
  */

  if (
    room.status ===
    'finished'
  ) {
    const ranking =
      [...players]
        .sort(
          (a, b) =>
            b.score -
            a.score
        )


    if (
      !ranking.length
    ) {
      return (
        <section className="one-note-game">

          <div className="one-note-result">

            <span>
              EN UNA NOTA
            </span>

            <h1>
              Preparando resultados...
            </h1>

          </div>

        </section>
      )
    }


    return (
      <section className="one-note-game">

        <div className="one-note-result">

          <span>
            EN UNA NOTA
          </span>


          <h1>
            Resultado final
          </h1>


          <FinalPodium players={ranking} playerId={player.player_id} buzzes={finalBuzzes} />

          <div className="one-note-ranking">

            {ranking.map(
              (
                item,
                index
              ) => (

                <div
                  key={item.id}
                >

                  <span>
                    #{ranking.findIndex(entry => Number(entry.score ?? 0) === Number(item.score ?? 0)) + 1}
                  </span>


                  <strong>
                    {item.player_name}
                  </strong>


                  <b>
                    {item.score}
                  </b>

                </div>

              )
            )}

          </div>


          {player.is_host ? (
            <RematchActions room={room} player={player} />
          ) : (
            <p className="muted">Esperando al anfitrión...</p>
          )}


          <button
            className="secondary"
            onClick={
              () =>
                navigate(
                  '/salas'
                )
            }
          >
            Salir
          </button>


          {message && (

            <div className="message">
              {message}
            </div>

          )}

        </div>

      </section>
    )
  }


  /*
  =====================================
  JUEGO
  =====================================
  */

  return (
    <section className="one-note-game">

      {scoreFeedback.delta !== 0 && createPortal(
        <div className="one-note-penalty-layer">
          <div
            key={scoreFeedback.sequence}
            className={`one-note-score-feedback ${scoreFeedback.delta > 0 ? 'is-correct' : 'is-wrong'}`}
            role="status"
            aria-label={scoreFeedback.delta > 0 ? 'Ganaste un punto' : 'Perdiste un punto'}
            onAnimationEnd={event => {
              if (event.target !== event.currentTarget) return
              setScoreFeedback(current => current.sequence === scoreFeedback.sequence
                ? { ...current, delta: 0 }
                : current)
            }}
          >
            <span>{scoreFeedback.delta > 0 ? '+1' : '−1'}</span>
          </div>
        </div>,
        document.body
      )}

      {showHowTo && (

        <div
          onClick={
            () =>
              setShowHowTo(false)
          }
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 500,
            background: 'rgba(0,0,0,.72)',
            display: 'grid',
            placeItems: 'center',
            padding: 20
          }}
        >

          <div
            onClick={
              event =>
                event.stopPropagation()
            }
            style={{
              width: 'min(440px, 100%)',
              background: '#151517',
              border: '1px solid rgba(255,255,255,.1)',
              borderRadius: 22,
              padding: 24,
              boxShadow: '0 24px 70px rgba(0,0,0,.55)'
            }}
          >

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 16
              }}
            >

              <h2 style={{ margin: 0 }}>
                Cómo jugar
              </h2>

              <button
                type="button"
                onClick={
                  () =>
                    setShowHowTo(false)
                }
                aria-label="Cerrar"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'inherit',
                  opacity: 0.65,
                  padding: 4,
                  display: 'inline-flex',
                  cursor: 'pointer'
                }}
              >
                <X size={20} />
              </button>

            </div>


            <p
              className="muted"
              style={{
                lineHeight: 1.6,
                marginBottom: 0
              }}
            >
              Una sola pantalla reproduce la canción.
              Cuando creas saberla, toca Adivinar para
              entrar en la fila. Al llegar tu turno,
              busca y envía la canción antes de que
              termine el tiempo. Cada acierto suma 1 punto
              y cada respuesta incorrecta resta 1 punto.
              Tu marcador puede quedar en negativo.
            </p>

          </div>

        </div>

      )}


      {player.is_host && (

        <div className="spotify-hidden-player">

          <div
            id="one-note-spotify"
          />

        </div>

      )}


      <div className="one-note-header">

        <div>

          <span>
            Sala {room.code}
          </span>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >

            <h1>
              En una nota
            </h1>

            <button
              type="button"
              onClick={
                () =>
                  setShowHowTo(true)
              }
              aria-label="Cómo jugar"
              title="Cómo jugar"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                opacity: 0.62,
                padding: 3,
                display: 'inline-flex',
                cursor: 'pointer'
              }}
            >
              <CircleHelp size={19} />
            </button>

          </div>

        </div>


        <div className="one-note-score-meta">
          <span>Ronda {room.current_round}/{room.total_rounds}</span>
          <strong className="one-note-own-score">
            {players.find(item => item.id === player.player_id)?.score ?? 0} pts
          </strong>
        </div>

      </div>


      {room.one_note_active_player_id && !isMyTurn && !roundFinished && roundReady && (
        <TurnTimer remaining={answerCountdown} duration={room.one_note_answer_seconds}
          name={activePlayer?.player_name} position={myQueuePosition} />
      )}

      {/*
      =====================================
      RESULTADO DE RONDA
      =====================================
      */}

      {roundFinished ? (

        <div className="one-note-winner-card">


          <span>

            {winnerPlayer
              ? `${winnerPlayer.player_name} adivinó`
              : room.one_note_result === 'skipped'
                ? 'Canción saltada'
                : 'Nadie la adivinó'}

          </span>


          {song?.album_image_url && (

            <img
              src={
                song.album_image_url
              }
              alt=""
            />

          )}


          <h2>
            {song?.title}
          </h2>


          <p>
            {song?.artist}
          </p>


          {winnerPlayer ? (

            <strong>
              +1 punto
            </strong>

          ) : (

            <small className="one-note-no-points">
              Sin aciertos esta ronda
            </small>

          )}


          {player.is_host && (
            <button
              type="button"
              className="secondary one-note-reveal-play"
              disabled={!spotifyReady || song?.id !== room.current_song_id}
              onClick={() => {
                if (isPlaying) {
                  clearTimeout(firstPlayFallbackTimerRef.current)
                  stopFragment()
                } else {
                  playRevealSong()
                }
              }}
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
              {isPlaying ? 'Pausar canción' : 'Escuchar canción'}
            </button>
          )}

          {player.is_host ? (

            <button
              className="primary"
              onClick={
                nextRound
              }
            >

              <ArrowRight
                size={18}
              />


              {room.current_round >=
              room.total_rounds
                ? 'Ver resultados'
                : 'Siguiente ronda'}

            </button>

          ) : (

            <p className="muted">
              Esperando al host...
            </p>

          )}

        </div>


      ) : !roundReady ? (

        /*
        =====================================
        3...2...1
        =====================================
        */

        <div className="one-note-countdown">

          <span>
            PREPÁRENSE
          </span>


          <strong>
            {countdown || 1}
          </strong>

        </div>


      ) : (

        <>


          {/*
          =====================================
          NIVELES
          =====================================
          */}

          <div className="one-note-progress">

            {LISTEN_LEVELS.map(
              (
                item,
                index
              ) => (

                <div
                  key={
                    item.duration
                  }
                  className={
                    index ===
                    listenLevel
                      ? 'active'
                      : index <
                        listenLevel
                        ? 'used'
                        : ''
                  }
                >

                  {item.label}

                </div>

              )
            )}

          </div>


          <PlaybackTimeline
            levels={LISTEN_LEVELS}
            currentIndex={listenLevel}
            isPlaying={isPlaying}
          />


          {/*
          =====================================
          HOST
          =====================================
          */}

          {player.is_host && (

            <div className="one-note-host">


              {needsFirstPlayTap ? (

                <button
                  className="one-note-play one-note-first-play"
                  onClick={
                    manualFirstPlay
                  }
                  disabled={
                    !spotifyReady
                  }
                  title="Tocar para escuchar"
                >

                  <Play
                    size={48}
                    fill="currentColor"
                  />

                </button>

              ) : (

                <button
                  className="one-note-play"
                  onClick={
                    isPlaying
                      ? stopFragment
                      : playFragment
                  }
                  disabled={
                    !spotifyReady ||
                    !roundReady
                  }
                  title={
                    isPlaying
                      ? 'Pausar'
                      : 'Repetir fragmento'
                  }
                >

                  {isPlaying ? (

                    <Pause
                      size={48}
                      fill="currentColor"
                    />

                  ) : (

                    <Play
                      size={48}
                      fill="currentColor"
                    />

                  )}

                </button>

              )}


              {needsFirstPlayTap ? (

                <strong className="one-note-first-play-label">
                  Tocar para escuchar
                </strong>

              ) : (

                <span>
                  {currentListen.duration}s
                </span>

              )}


              <div className="one-note-host-actions">

                {listenLevel < 4 && (

                  <button
                    className="secondary one-note-hear-more"
                    onClick={
                      hearMore
                    }
                    disabled={
                      Boolean(
                        room.one_note_active_player_id
                      )
                    }
                  >
                    Escuchar más
                  </button>

                )}




              </div>

            </div>

          )}


          {/*
          =====================================
          ADIVINAR / ESTADOS
          =====================================
          */}

          {!isMyTurn && (

            <div className="one-note-player-action">


              {failedThisListen &&
                room.allow_retries ? (

                <div className="one-note-failed-state">

                  <strong>
                    {myTimeout ? 'Tiempo agotado · −1' : 'Fallaste · −1'}
                  </strong>

                  <span>
                    Esperando la siguiente escucha...
                  </span>

                </div>


              ) : failedThisSong &&
                !room.allow_retries ? (

                <div className="one-note-failed-state">

                  <strong>
                    {myTimeout ? 'Tiempo agotado · −1' : 'Fallaste esta canción · −1'}
                  </strong>

                  <span>
                    Esperando la siguiente ronda...
                  </span>

                </div>


              ) : queuedThisListen ? (

                <div className="one-note-wait-state">

                  <strong>
                    Estás en la fila
                  </strong>

                  <span>
                    {myQueuePosition ? `Tu posición en la fila: #${myQueuePosition}` : 'Esperando tu turno...'}
                  </span>

                </div>


              ) : (

                <button
                  className="one-note-buzz"
                  aria-label={mySkipVote ? 'Adivinar: retira tu voto para responder' : undefined}
                  onClick={
                    buzz
                  }
                  disabled={
                    !canBuzz ||
                    buzzing
                  }
                >

                  {buzzing
                    ? 'Entrando...'
                    : 'Adivinar'}

                </button>

              )}

            </div>

          )}


          {!isMyTurn && (
            <SkipVote players={players} votes={room.one_note_skip_votes || []}
              playerId={player.player_id} disabled={voteBlocked} busy={skippingSong}
              onVote={submitSkipVote} isHost={player.is_host}
              onEmergency={() => setShowEmergencySkip(true)} />
          )}

          {showEmergencySkip && !roundFinished && (
            <GameDialog title="¿Saltar por desconexión?" onClose={() => setShowEmergencySkip(false)}>
              <p>Usa esta opción solo si un jugador ya no está conectado. Se revelará la canción sin dar puntos.</p>
              <div className="dp-dialog-actions">
                <button type="button" className="primary" autoFocus onClick={() => setShowEmergencySkip(false)}>Cancelar</button>
                <button type="button" className="dp-danger" disabled={voteBlocked || skippingSong}
                  onClick={skipSong}>Saltar canción</button>
              </div>
            </GameDialog>
          )}

          {/*
          =====================================
          RESPONDER
          =====================================
          */}

          {isMyTurn && (

            <div className="one-note-answer dp-answer-v3" ref={answerModalRef} role="dialog"
              aria-label="Responder canción">

              <TurnTimer own remaining={answerCountdown} duration={room.one_note_answer_seconds} />

              <div className="autocomplete">

                <div className={`one-note-search ${selectedGuess ? 'is-selected' : ''}`}>

                  <Search
                    size={19}
                  />


                  <input
                    value={query}
                    placeholder="Busca una canción..."
                    aria-label="Busca una canción"
                    autoComplete="off"
                    autoFocus
                    onChange={
                      event => {
                        setQuery(
                          event.target.value
                        )

                        setSelectedGuess(
                          null
                        )
                      }
                    }
                  />

                </div>


                {selectedGuess && <div className="dp-selected-song">
                  <strong>{selectedGuess.title}</strong>
                  <small>{selectedGuess.artist} · Seleccionada</small>
                </div>}
                {!selectedGuess && query.trim().length >= 2 && !searchResults.length &&
                  <p className="dp-search-hint">No encontramos coincidencias.</p>}

                {searchResults.length > 0 && (

                  <div className="suggestions spotify-game-results">

                    {searchResults.map(
                      item => (

                        <button
                          key={item.id}
                          type="button"
                          onClick={
                            () =>
                              selectGuess(
                                item
                              )
                          }
                        >

                          {item.album_image_url && (

                            <img
                              src={
                                item.album_image_url
                              }
                              alt=""
                            />

                          )}


                          <span className="guess-track-info">

                            <b>
                              {item.title}
                            </b>

                            <small>
                              {item.artist}
                            </small>

                          </span>

                        </button>

                      )
                    )}

                  </div>

                )}

              </div>


              <button
                className="primary dp-answer-submit"
                onClick={
                  submitAnswer
                }
                disabled={
                  !selectedGuess ||
                  submitting ||
                  answerCountdown <= 0
                }
              >

                {submitting
                  ? 'Comprobando...'
                  : 'Responder'}

              </button>

            </div>

          )}


          {/*
          =====================================
          ORDEN
          =====================================
          */}

          <div className="one-note-queue">

            <h3>
              Orden
            </h3>


            {!orderBuzzes.length && (

              <p className="muted one-note-empty-order">
                Nadie ha intentado todavía.
              </p>

            )}


            {orderBuzzes.map(
              (
                item,
                index
              ) => {
                const queuePlayer =
                  players.find(
                    playerItem =>
                      playerItem.id ===
                      item.player_id
                  )


                return (

                  <div
                    key={item.id}
                    className={
                      `one-note-order-row ${
                        item.status ===
                        'wrong'
                          ? 'wrong'
                          : ''
                      } ${
                        item.status ===
                        'answering'
                          ? 'answering'
                          : ''
                      }`
                    }
                  >

                    <span>
                      #{index + 1}
                    </span>


                    <strong>
                      {queuePlayer
                        ?.player_name ||
                        'Jugador'}
                    </strong>


                    {item.status ===
                      'answering' && (

                      <i />

                    )}

                  </div>

                )
              }
            )}

          </div>


          {message && (

            <div className="message">
              {message}
            </div>

          )}

        </>

      )}


      <LiveRanking players={players} playerId={player.player_id} />


    </section>
  )
}
