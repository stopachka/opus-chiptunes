"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { id, lookup } from "@instantdb/react";
import { useSearchParams } from "next/navigation";
import db from "../lib/db";

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const OCTAVES = [3, 4, 5, 6];
const CHANNELS = ["Square", "Triangle", "Noise"];
const GRID_SIZE = 16;
const NOTE_DURATION = 150;

function Login() {
  const [sentEmail, setSentEmail] = useState("");

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4">
      <div className="bg-gray-900 border-2 border-cyan-400 p-8 max-w-md w-full shadow-[0_0_20px_rgba(0,255,255,0.5)]">
        {!sentEmail ? (
          <EmailStep onSendEmail={setSentEmail} />
        ) : (
          <CodeStep sentEmail={sentEmail} />
        )}
      </div>
    </div>
  );
}

function EmailStep({ onSendEmail }: { onSendEmail: (email: string) => void }) {
  const [email, setEmail] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSendEmail(email);
    db.auth.sendMagicCode({ email }).catch((err) => {
      alert("Error: " + err.body?.message);
      onSendEmail("");
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-cyan-400 mb-2 font-mono animate-pulse">
          OPUS CHIPTUNES
        </h1>
        <p className="text-green-400 text-sm font-mono">
          8-bit music composer v1.0
        </p>
      </div>

      <div className="space-y-4">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full bg-black border-2 border-green-400 text-green-400 px-4 py-2 font-mono focus:outline-none focus:border-cyan-400 focus:shadow-[0_0_10px_rgba(0,255,255,0.5)]"
          placeholder="ENTER EMAIL"
          required
          autoFocus
        />
        <button
          type="submit"
          className="w-full bg-cyan-400 text-black font-bold py-2 px-4 font-mono hover:bg-cyan-300 active:bg-white transition-colors border-2 border-black"
        >
          [SEND CODE]
        </button>
      </div>
    </form>
  );
}

function CodeStep({ sentEmail }: { sentEmail: string }) {
  const [code, setCode] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    db.auth.signInWithMagicCode({ email: sentEmail, code }).catch((err) => {
      setCode("");
      alert("Error: " + err.body?.message);
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-cyan-400 mb-2 font-mono">
          VERIFICATION
        </h2>
        <p className="text-green-400 text-sm font-mono">
          Code sent to: {sentEmail}
        </p>
      </div>

      <div className="space-y-4">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full bg-black border-2 border-green-400 text-green-400 px-4 py-2 font-mono focus:outline-none focus:border-cyan-400 focus:shadow-[0_0_10px_rgba(0,255,255,0.5)]"
          placeholder="ENTER CODE"
          required
          autoFocus
        />
        <button
          type="submit"
          className="w-full bg-cyan-400 text-black font-bold py-2 px-4 font-mono hover:bg-cyan-300 active:bg-white transition-colors border-2 border-black"
        >
          [VERIFY]
        </button>
      </div>
    </form>
  );
}

function useProfile() {
  const user = db.useUser();
  const { data, isLoading } = db.useQuery({
    profiles: { $: { where: { "user.id": user.id } } },
  });
  return { profile: data?.profiles?.[0], isLoading };
}

function EnsureProfile({ children }: { children: React.ReactNode }) {
  const user = db.useUser();
  const { profile, isLoading } = useProfile();

  useEffect(() => {
    if (!isLoading && !profile) {
      db.transact(
        db.tx.profiles[user.id]
          .update({
            username: `User${Math.floor(Math.random() * 9999)}`,
            createdAt: Date.now(),
          })
          .link({ user: user.id })
      );
    }
  }, [isLoading, profile, user.id]);

  if (isLoading || !profile) return null;
  return <>{children}</>;
}

function ChiptuneComposer() {
  const user = db.useUser();
  const { profile } = useProfile();
  const searchParams = useSearchParams();
  const sharedSongId = searchParams.get("song");
  const [selectedChannel, setSelectedChannel] = useState(0);
  const [selectedOctave, setSelectedOctave] = useState(4);
  const [tempo, setTempo] = useState(120);
  const [grid, setGrid] = useState<boolean[][][]>(() =>
    Array(CHANNELS.length)
      .fill(null)
      .map(() =>
        Array(NOTES.length * OCTAVES.length)
          .fill(null)
          .map(() => Array(GRID_SIZE).fill(false))
      )
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(-1);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const { data: songsData } = db.useQuery({
    songs: {
      $: {
        where: { "author.user.id": user.id },
        order: { createdAt: "desc" },
      },
    },
  });

  const { data: publicSongsData } = db.useQuery({
    songs: {
      $: {
        where: { isPublic: true },
        order: { createdAt: "desc" },
      },
      author: {},
    },
  });

  const { data: sharedSongData } = db.useQuery(
    sharedSongId
      ? {
          songs: {
            $: {
              where: { id: sharedSongId, isPublic: true },
            },
            author: {},
          },
        }
      : {}
  );

  const mySongs = songsData?.songs || [];
  const publicSongs = publicSongsData?.songs || [];

  useEffect(() => {
    audioContext.current = new (window.AudioContext ||
      (window as any).webkitAudioContext)();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      audioContext.current?.close();
    };
  }, []);

  useEffect(() => {
    if (sharedSongData?.songs?.[0]) {
      loadSong(sharedSongData.songs[0]);
    }
  }, [sharedSongData]);

  const playNote = useCallback((frequency: number, channel: number) => {
    if (!audioContext.current) return;

    const ctx = audioContext.current;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (channel === 0) oscillator.type = "square";
    else if (channel === 1) oscillator.type = "triangle";
    else oscillator.type = "sawtooth";

    oscillator.frequency.value = frequency;
    gainNode.gain.value = 0.1;
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.15);
  }, []);

  const getNoteFrequency = (noteIndex: number) => {
    const baseFreq = 440;
    const a4Index = NOTES.indexOf("A") + 4 * NOTES.length;
    const semitoneOffset = noteIndex - a4Index;
    return baseFreq * Math.pow(2, semitoneOffset / 12);
  };

  const play = useCallback(() => {
    if (!audioContext.current) return;

    let beat = 0;
    const beatDuration = (60 / tempo) * 250;

    intervalRef.current = setInterval(() => {
      setCurrentBeat(beat);

      for (let channel = 0; channel < CHANNELS.length; channel++) {
        for (let note = 0; note < NOTES.length * OCTAVES.length; note++) {
          if (grid[channel][note][beat]) {
            playNote(getNoteFrequency(note), channel);
          }
        }
      }

      beat = (beat + 1) % GRID_SIZE;
      if (beat === 0 && !isPlaying) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        setCurrentBeat(-1);
      }
    }, beatDuration);
  }, [grid, tempo, isPlaying, playNote]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      if (intervalRef.current) clearInterval(intervalRef.current);
      setCurrentBeat(-1);
    } else {
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    if (isPlaying) {
      play();
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isPlaying, play]);

  const toggleCell = (channel: number, note: number, beat: number) => {
    const newGrid = [...grid];
    newGrid[channel][note][beat] = !newGrid[channel][note][beat];
    setGrid(newGrid);
  };

  const clearGrid = () => {
    setGrid(
      Array(CHANNELS.length)
        .fill(null)
        .map(() =>
          Array(NOTES.length * OCTAVES.length)
            .fill(null)
            .map(() => Array(GRID_SIZE).fill(false))
        )
    );
  };

  const saveSong = (title: string, isPublic: boolean) => {
    const notes: any[] = [];
    grid.forEach((channel, channelIndex) => {
      channel.forEach((noteRow, noteIndex) => {
        noteRow.forEach((active, beatIndex) => {
          if (active) {
            notes.push({
              time: beatIndex,
              pitch: noteIndex,
              duration: NOTE_DURATION,
              channel: channelIndex,
            });
          }
        });
      });
    });

    db.transact(
      db.tx.songs[id()]
        .update({
          title,
          tempo,
          notes,
          isPublic,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })
        .link({ author: profile?.id })
    );
  };

  const loadSong = (song: any) => {
    const newGrid = Array(CHANNELS.length)
      .fill(null)
      .map(() =>
        Array(NOTES.length * OCTAVES.length)
          .fill(null)
          .map(() => Array(GRID_SIZE).fill(false))
      );

    song.notes.forEach((note: any) => {
      newGrid[note.channel][note.pitch][note.time] = true;
    });

    setGrid(newGrid);
    setTempo(song.tempo);
  };

  const deleteSong = (songId: string) => {
    db.transact(db.tx.songs[songId].delete());
  };

  const copyShareLink = (songId: string) => {
    const url = `${window.location.origin}?song=${songId}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(songId);
    setTimeout(() => setCopiedLink(null), 2000);
  };

  return (
    <div className="min-h-screen bg-black text-green-400 p-4 font-mono">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8 flex justify-between items-center">
          <h1 className="text-4xl font-bold text-cyan-400 animate-pulse">
            OPUS CHIPTUNES
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-green-400">{profile?.username}</span>
            <button
              onClick={() => db.auth.signOut()}
              className="px-4 py-1 border border-red-500 text-red-500 hover:bg-red-500 hover:text-black"
            >
              [LOGOUT]
            </button>
          </div>
        </header>

        {sharedSongData?.songs?.[0] && (
          <div className="mb-4 p-3 bg-gray-900 border border-purple-500 text-purple-400">
            <span className="text-sm">
              Loaded shared song: "{sharedSongData.songs[0].title}" by{" "}
              {sharedSongData.songs[0].author?.username}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-gray-900 border-2 border-cyan-400 p-4">
              <div className="flex gap-4 mb-4 flex-wrap">
                <button
                  onClick={togglePlay}
                  className={`px-6 py-2 font-bold border-2 ${
                    isPlaying
                      ? "bg-red-500 border-red-700 text-black"
                      : "bg-green-500 border-green-700 text-black"
                  }`}
                >
                  {isPlaying ? "[STOP]" : "[PLAY]"}
                </button>
                <button
                  onClick={clearGrid}
                  className="px-6 py-2 bg-yellow-500 text-black font-bold border-2 border-yellow-700"
                >
                  [CLEAR]
                </button>
                <label className="flex items-center gap-2">
                  <span>BPM:</span>
                  <input
                    type="number"
                    value={tempo}
                    onChange={(e) => setTempo(Number(e.target.value))}
                    min="60"
                    max="200"
                    className="w-20 bg-black border border-green-400 px-2 py-1"
                  />
                </label>
                <SaveDialog onSave={saveSong} />
              </div>

              <div className="flex gap-2 mb-4">
                {CHANNELS.map((channel, idx) => (
                  <button
                    key={channel}
                    onClick={() => setSelectedChannel(idx)}
                    className={`px-4 py-1 border ${
                      selectedChannel === idx
                        ? "bg-cyan-400 text-black border-cyan-400"
                        : "border-gray-600 text-gray-400"
                    }`}
                  >
                    {channel}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto">
                <div className="grid grid-cols-[100px_repeat(16,30px)] gap-0">
                  <div className="border border-gray-700"></div>
                  {Array.from({ length: GRID_SIZE }).map((_, i) => (
                    <div
                      key={i}
                      className={`text-center text-xs border border-gray-700 ${
                        currentBeat === i ? "bg-cyan-900" : ""
                      }`}
                    >
                      {i + 1}
                    </div>
                  ))}

                  {OCTAVES.slice()
                    .reverse()
                    .flatMap((octave) =>
                      NOTES.slice()
                        .reverse()
                        .map((note) => {
                          const noteIndex =
                            (octave - 3) * NOTES.length +
                            NOTES.indexOf(note);
                          return (
                            <React.Fragment key={`${note}${octave}`}>
                              <div className="text-xs border border-gray-700 px-2 py-1">
                                {note}
                                {octave}
                              </div>
                              {Array.from({ length: GRID_SIZE }).map((_, beat) => (
                                <button
                                  key={beat}
                                  onClick={() =>
                                    toggleCell(selectedChannel, noteIndex, beat)
                                  }
                                  className={`w-full h-7 border border-gray-700 ${
                                    grid[selectedChannel][noteIndex][beat]
                                      ? selectedChannel === 0
                                        ? "bg-red-500"
                                        : selectedChannel === 1
                                        ? "bg-blue-500"
                                        : "bg-yellow-500"
                                      : currentBeat === beat
                                      ? "bg-gray-800"
                                      : "bg-black hover:bg-gray-900"
                                  }`}
                                />
                              ))}
                            </React.Fragment>
                          );
                        })
                    )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-gray-900 border-2 border-cyan-400 p-4">
              <h2 className="text-xl font-bold mb-4 text-cyan-400">MY SONGS</h2>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {mySongs.map((song) => (
                  <div
                    key={song.id}
                    className="flex items-center justify-between p-2 border border-gray-700 hover:border-green-400"
                  >
                    <button
                      onClick={() => loadSong(song)}
                      className="flex-1 text-left"
                    >
                      <div className="text-sm">{song.title}</div>
                      {song.isPublic && (
                        <span className="text-xs text-cyan-400">[PUBLIC]</span>
                      )}
                    </button>
                    <div className="flex gap-1">
                      {song.isPublic && (
                        <button
                          onClick={() => copyShareLink(song.id)}
                          className={`px-2 text-xs ${
                            copiedLink === song.id
                              ? "text-green-400"
                              : "text-cyan-400 hover:text-cyan-300"
                          }`}
                        >
                          {copiedLink === song.id ? "COPIED!" : "SHARE"}
                        </button>
                      )}
                      <button
                        onClick={() => deleteSong(song.id)}
                        className="text-red-500 px-2"
                      >
                        X
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-gray-900 border-2 border-cyan-400 p-4">
              <h2 className="text-xl font-bold mb-4 text-cyan-400">
                PUBLIC SONGS
              </h2>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {publicSongs.map((song) => (
                  <div
                    key={song.id}
                    className="p-2 border border-gray-700 hover:border-green-400"
                  >
                    <button
                      onClick={() => loadSong(song)}
                      className="w-full text-left"
                    >
                      <div className="text-sm">{song.title}</div>
                      <div className="text-xs text-gray-500">
                        by {song.author?.username}
                      </div>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SaveDialog({ onSave }: { onSave: (title: string, isPublic: boolean) => void }) {
  const [showDialog, setShowDialog] = useState(false);
  const [title, setTitle] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  const handleSave = () => {
    if (title.trim()) {
      onSave(title, isPublic);
      setTitle("");
      setIsPublic(false);
      setShowDialog(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setShowDialog(true)}
        className="px-6 py-2 bg-purple-500 text-black font-bold border-2 border-purple-700"
      >
        [SAVE]
      </button>

      {showDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 border-2 border-cyan-400 p-6 max-w-md w-full">
            <h3 className="text-xl font-bold text-cyan-400 mb-4">SAVE SONG</h3>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-black border border-green-400 text-green-400 px-3 py-2 mb-4"
              placeholder="Song title..."
              autoFocus
            />
            <label className="flex items-center gap-2 mb-4 text-green-400">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="w-4 h-4"
              />
              <span>Make public</span>
            </label>
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                className="flex-1 bg-green-500 text-black font-bold py-2"
              >
                [SAVE]
              </button>
              <button
                onClick={() => setShowDialog(false)}
                className="flex-1 bg-red-500 text-black font-bold py-2"
              >
                [CANCEL]
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function PublicSongPlayer() {
  const searchParams = useSearchParams();
  const sharedSongId = searchParams.get("song");
  const [tempo, setTempo] = useState(120);
  const [grid, setGrid] = useState<boolean[][][]>(() =>
    Array(CHANNELS.length)
      .fill(null)
      .map(() =>
        Array(NOTES.length * OCTAVES.length)
          .fill(null)
          .map(() => Array(GRID_SIZE).fill(false))
      )
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(-1);
  const audioContext = useRef<AudioContext | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const { data: sharedSongData, isLoading } = db.useQuery(
    sharedSongId
      ? {
          songs: {
            $: {
              where: { id: sharedSongId, isPublic: true },
            },
            author: {},
          },
        }
      : {}
  );

  const sharedSong = sharedSongData?.songs?.[0];

  useEffect(() => {
    audioContext.current = new (window.AudioContext ||
      (window as any).webkitAudioContext)();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      audioContext.current?.close();
    };
  }, []);

  useEffect(() => {
    if (sharedSong) {
      loadSong(sharedSong);
    }
  }, [sharedSong]);

  const playNote = useCallback((frequency: number, channel: number) => {
    if (!audioContext.current) return;

    const ctx = audioContext.current;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (channel === 0) oscillator.type = "square";
    else if (channel === 1) oscillator.type = "triangle";
    else oscillator.type = "sawtooth";

    oscillator.frequency.value = frequency;
    gainNode.gain.value = 0.1;
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.15);
  }, []);

  const getNoteFrequency = (noteIndex: number) => {
    const baseFreq = 440;
    const a4Index = NOTES.indexOf("A") + 4 * NOTES.length;
    const semitoneOffset = noteIndex - a4Index;
    return baseFreq * Math.pow(2, semitoneOffset / 12);
  };

  const play = useCallback(() => {
    if (!audioContext.current) return;

    let beat = 0;
    const beatDuration = (60 / tempo) * 250;

    intervalRef.current = setInterval(() => {
      setCurrentBeat(beat);

      for (let channel = 0; channel < CHANNELS.length; channel++) {
        for (let note = 0; note < NOTES.length * OCTAVES.length; note++) {
          if (grid[channel][note][beat]) {
            playNote(getNoteFrequency(note), channel);
          }
        }
      }

      beat = (beat + 1) % GRID_SIZE;
      if (beat === 0 && !isPlaying) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        setCurrentBeat(-1);
      }
    }, beatDuration);
  }, [grid, tempo, isPlaying, playNote]);

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      if (intervalRef.current) clearInterval(intervalRef.current);
      setCurrentBeat(-1);
    } else {
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    if (isPlaying) {
      play();
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isPlaying, play]);

  const loadSong = (song: any) => {
    const newGrid = Array(CHANNELS.length)
      .fill(null)
      .map(() =>
        Array(NOTES.length * OCTAVES.length)
          .fill(null)
          .map(() => Array(GRID_SIZE).fill(false))
      );

    song.notes.forEach((note: any) => {
      newGrid[note.channel][note.pitch][note.time] = true;
    });

    setGrid(newGrid);
    setTempo(song.tempo);
  };

  if (!sharedSongId) {
    return <Login />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-cyan-400 font-mono animate-pulse">LOADING...</div>
      </div>
    );
  }

  if (!sharedSong) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="bg-gray-900 border-2 border-red-500 p-8 max-w-md w-full">
          <h2 className="text-xl font-bold text-red-500 mb-4 font-mono">
            SONG NOT FOUND
          </h2>
          <p className="text-green-400 text-sm font-mono mb-4">
            This song may be private or doesn't exist.
          </p>
          <a
            href="/"
            className="block w-full bg-cyan-400 text-black font-bold py-2 px-4 font-mono hover:bg-cyan-300 text-center"
          >
            [GO TO APP]
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-green-400 p-4 font-mono">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8 flex justify-between items-center">
          <h1 className="text-4xl font-bold text-cyan-400 animate-pulse">
            OPUS CHIPTUNES
          </h1>
          <a
            href="/"
            className="px-4 py-1 border border-cyan-400 text-cyan-400 hover:bg-cyan-400 hover:text-black"
          >
            [CREATE YOUR OWN]
          </a>
        </header>

        <div className="mb-4 p-3 bg-gray-900 border border-purple-500">
          <div className="text-purple-400 font-bold mb-1">
            {sharedSong.title}
          </div>
          <div className="text-sm text-gray-400">
            by {sharedSong.author?.username} • BPM: {tempo}
          </div>
        </div>

        <div className="bg-gray-900 border-2 border-cyan-400 p-4">
          <div className="flex gap-4 mb-4">
            <button
              onClick={togglePlay}
              className={`px-6 py-2 font-bold border-2 ${
                isPlaying
                  ? "bg-red-500 border-red-700 text-black"
                  : "bg-green-500 border-green-700 text-black"
              }`}
            >
              {isPlaying ? "[STOP]" : "[PLAY]"}
            </button>
            <div className="flex items-center gap-2 text-gray-400">
              <span>Playback only • Sign in to create & save songs</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="grid grid-cols-[100px_repeat(16,30px)] gap-0">
              <div className="border border-gray-700"></div>
              {Array.from({ length: GRID_SIZE }).map((_, i) => (
                <div
                  key={i}
                  className={`text-center text-xs border border-gray-700 ${
                    currentBeat === i ? "bg-cyan-900" : ""
                  }`}
                >
                  {i + 1}
                </div>
              ))}

              {OCTAVES.slice()
                .reverse()
                .flatMap((octave) =>
                  NOTES.slice()
                    .reverse()
                    .map((note) => {
                      const noteIndex =
                        (octave - 3) * NOTES.length + NOTES.indexOf(note);
                      return (
                        <React.Fragment key={`${note}${octave}`}>
                          <div className="text-xs border border-gray-700 px-2 py-1">
                            {note}
                            {octave}
                          </div>
                          {Array.from({ length: GRID_SIZE }).map((_, beat) => (
                            <div
                              key={beat}
                              className={`w-full h-7 border border-gray-700 ${
                                grid[0][noteIndex][beat] ||
                                grid[1][noteIndex][beat] ||
                                grid[2][noteIndex][beat]
                                  ? grid[0][noteIndex][beat]
                                    ? "bg-red-500"
                                    : grid[1][noteIndex][beat]
                                    ? "bg-blue-500"
                                    : "bg-yellow-500"
                                  : currentBeat === beat
                                  ? "bg-gray-800"
                                  : "bg-black"
                              }`}
                            />
                          ))}
                        </React.Fragment>
                      );
                    })
                )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AppContent() {
  const searchParams = useSearchParams();
  const sharedSongId = searchParams.get("song");

  return (
    <>
      {sharedSongId ? (
        <PublicSongPlayer />
      ) : (
        <>
          <db.SignedIn>
            <EnsureProfile>
              <ChiptuneComposer />
            </EnsureProfile>
          </db.SignedIn>
          <db.SignedOut>
            <Login />
          </db.SignedOut>
        </>
      )}
    </>
  );
}

export default function App() {
  return (
    <React.Suspense fallback={
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-cyan-400 font-mono animate-pulse">LOADING...</div>
      </div>
    }>
      <AppContent />
    </React.Suspense>
  );
}
