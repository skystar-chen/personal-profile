import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

interface AudioPlayerProps {
  url: string;
  title: string;
}

const KEYBOARD_STEP_SECONDS = 5;

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0:00';
  }
  const total = Math.floor(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8.2 5.4c0-.9 1-1.5 1.8-1L18.6 11c.7.4.7 1.5 0 1.9L10 19.6c-.8.5-1.8-.1-1.8-1V5.4z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="7" y="5" width="3.6" height="14" rx="1.4" />
      <rect x="13.4" y="5" width="3.6" height="14" rx="1.4" />
    </svg>
  );
}

function VolumeIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="M15.8 9.6l4.4 4.8m0-4.8l-4.4 4.8" />
      ) : (
        <>
          <path d="M15.2 9.2a3.8 3.8 0 0 1 0 5.6" />
          <path d="M17.8 6.8a7.4 7.4 0 0 1 0 10.4" />
        </>
      )}
    </svg>
  );
}

/** 聊天消息内置音频播放器：自绘天蓝毛玻璃播放条，支持进度拖动、静音与键盘操作 */
const AudioPlayer = ({ url, title }: AudioPlayerProps) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const syncTime = (): void => {
      if (scrubbingRef.current) {
        return;
      }
      setCurrentTime(audio.currentTime);
    };
    const syncDuration = (): void => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    const syncBuffered = (): void => {
      const ranges = audio.buffered;
      const end = ranges.length > 0 ? ranges.end(ranges.length - 1) : 0;
      setBufferedEnd(end);
    };
    const handlePlay = (): void => setPlaying(true);
    const handlePause = (): void => setPlaying(false);
    const handleEnded = (): void => {
      setPlaying(false);
      setCurrentTime(audio.duration || 0);
    };
    const handleVolumeChange = (): void => setMuted(audio.muted);

    audio.addEventListener('timeupdate', syncTime);
    audio.addEventListener('seeking', syncTime);
    audio.addEventListener('seeked', syncTime);
    audio.addEventListener('loadedmetadata', syncDuration);
    audio.addEventListener('durationchange', syncDuration);
    audio.addEventListener('progress', syncBuffered);
    audio.addEventListener('loadedmetadata', syncBuffered);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('volumechange', handleVolumeChange);
    return () => {
      audio.removeEventListener('timeupdate', syncTime);
      audio.removeEventListener('seeking', syncTime);
      audio.removeEventListener('seeked', syncTime);
      audio.removeEventListener('loadedmetadata', syncDuration);
      audio.removeEventListener('durationchange', syncDuration);
      audio.removeEventListener('progress', syncBuffered);
      audio.removeEventListener('loadedmetadata', syncBuffered);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('volumechange', handleVolumeChange);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (audio.paused) {
      if (audio.ended || (duration > 0 && audio.currentTime >= duration - 0.05)) {
        audio.currentTime = 0;
        setCurrentTime(0);
      }
      // 同一时刻只播放一条消息里的音频，避免多条语音互相叠加
      document.querySelectorAll<HTMLAudioElement>('.chat-audio-source').forEach((other) => {
        if (other !== audio && !other.paused) {
          other.pause();
        }
      });
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, [duration]);

  const seekTo = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const max = Number.isFinite(audio.duration) ? audio.duration : 0;
    const next = Math.min(Math.max(time, 0), max);
    audio.currentTime = next;
    setCurrentTime(next);
  }, []);

  const timeFromPointer = useCallback(
    (clientX: number): number => {
      const rect = progressRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || duration <= 0) {
        return 0;
      }
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return ratio * duration;
    },
    [duration]
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (duration <= 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbingRef.current = true;
    setScrubbing(true);
    setScrubTime(timeFromPointer(event.clientX));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!scrubbingRef.current) {
      return;
    }
    setScrubTime(timeFromPointer(event.clientX));
  };

  const finishScrub = (event: PointerEvent<HTMLDivElement>, commit: boolean): void => {
    if (!scrubbingRef.current) {
      return;
    }
    const time = timeFromPointer(event.clientX);
    scrubbingRef.current = false;
    setScrubbing(false);
    setScrubTime(null);
    if (commit) {
      seekTo(time);
    }
  };

  const handleProgressKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (duration <= 0) {
      return;
    }
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        next = currentTime - KEYBOARD_STEP_SECONDS;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        next = currentTime + KEYBOARD_STEP_SECONDS;
        break;
      case 'PageDown':
        next = currentTime - KEYBOARD_STEP_SECONDS * 3;
        break;
      case 'PageUp':
        next = currentTime + KEYBOARD_STEP_SECONDS * 3;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = duration;
        break;
      default:
        return;
    }
    event.preventDefault();
    seekTo(next);
  };

  const toggleMute = (): void => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    audio.muted = !audio.muted;
    setMuted(audio.muted);
  };

  const displayedTime = scrubTime ?? currentTime;
  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const bufferedPercent =
    duration > 0 ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  return (
    <div className={`chat-audio-card${playing ? ' is-playing' : ''}`}>
      <audio ref={audioRef} className="chat-audio-source" src={url} preload="metadata" />
      <button
        type="button"
        className="chat-audio-toggle"
        onClick={togglePlay}
        aria-label={playing ? `暂停 ${title}` : `播放 ${title}`}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="chat-audio-main">
        <div className="chat-audio-title">{title}</div>
        <div className="chat-audio-row">
          <div
            ref={progressRef}
            className={`chat-audio-progress${scrubbing ? ' is-scrubbing' : ''}`}
            role="slider"
            tabIndex={0}
            aria-label="播放进度"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(displayedTime)}
            aria-valuetext={`${formatTime(displayedTime)} / ${formatTime(duration)}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => finishScrub(event, true)}
            onPointerCancel={(event) => finishScrub(event, false)}
            onKeyDown={handleProgressKeyDown}
          >
            <span className="chat-audio-track" aria-hidden>
              <span className="chat-audio-buffer" style={{ width: `${bufferedPercent}%` }} />
              <span className="chat-audio-fill" style={{ width: `${progressPercent}%` }} />
            </span>
            <span
              className="chat-audio-thumb"
              style={{ left: `${progressPercent}%` }}
              aria-hidden
            />
          </div>
          <span className="chat-audio-time" aria-hidden>
            <b>{formatTime(displayedTime)}</b>
            <span className="chat-audio-total">
              {' / '}
              {duration > 0 ? formatTime(duration) : '--:--'}
            </span>
          </span>
        </div>
      </div>
      <button
        type="button"
        className={`chat-audio-mute${muted ? ' is-muted' : ''}`}
        onClick={toggleMute}
        aria-label={muted ? '取消静音' : '静音'}
        aria-pressed={muted}
      >
        <VolumeIcon muted={muted} />
      </button>
    </div>
  );
};

export default AudioPlayer;
